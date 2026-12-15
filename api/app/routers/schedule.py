from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.notify import notify, org_member_ids
from app.auth import PM_ROLES, get_current_user, require_membership
from app.db import get_db
from app.engine.scheduling import MemberWindow, find_best_slots
from app.models import AvailabilityRule, Event, EventRsvp, Membership, User

router = APIRouter(tags=["schedule"])

VALID_EVENT_TYPES = {"meeting", "social", "study", "other"}
VALID_RSVPS = {"yes", "maybe", "no"}


class WindowIn(BaseModel):
    weekday: int = Field(ge=0, le=6)
    start_minute: int = Field(ge=0, lt=1440)
    end_minute: int = Field(gt=0, le=1440)


class CreateEventIn(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    description: str = ""
    location: str = ""
    event_type: str = "meeting"
    starts_at: datetime
    ends_at: datetime
    quorum_count: int | None = Field(default=None, ge=1)


class RsvpIn(BaseModel):
    status: str  # "yes" | "maybe" | "no"


@router.get("/availability/me")
def get_my_availability(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(AvailabilityRule)
        .filter(AvailabilityRule.user_id == user.id)
        .order_by(AvailabilityRule.weekday, AvailabilityRule.start_minute)
        .all()
    )
    return [
        {"id": r.id, "weekday": r.weekday, "start_minute": r.start_minute, "end_minute": r.end_minute}
        for r in rows
    ]


@router.put("/availability/me")
def replace_my_availability(
    windows: list[WindowIn],
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    for w in windows:
        if w.end_minute <= w.start_minute:
            raise HTTPException(status_code=400, detail="end_minute must be after start_minute")

    db.query(AvailabilityRule).filter(AvailabilityRule.user_id == user.id).delete()
    for w in windows:
        db.add(
            AvailabilityRule(
                user_id=user.id,
                weekday=w.weekday,
                start_minute=w.start_minute,
                end_minute=w.end_minute,
            )
        )
    db.commit()
    return {"saved": len(windows)}


@router.get("/orgs/{org_id}/best-times")
def get_best_times(
    org_id: str,
    duration_minutes: int = Query(default=60, ge=15, le=240),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db)
    memberships = db.query(Membership).filter(Membership.org_id == org_id).all()
    members = [(m.user_id, m.user.name or m.user.email) for m in memberships]
    member_ids = [uid for uid, _ in members]
    name_map = dict(members)

    rules = (
        db.query(AvailabilityRule)
        .filter(AvailabilityRule.user_id.in_(member_ids))
        .all()
    )
    windows = [
        MemberWindow(
            user_id=r.user_id,
            user_name=name_map[r.user_id],
            weekday=r.weekday,
            start_minute=r.start_minute,
            end_minute=r.end_minute,
        )
        for r in rules
    ]
    return find_best_slots(members, windows, duration_minutes=duration_minutes)


@router.post("/orgs/{org_id}/events", status_code=status.HTTP_201_CREATED)
def create_event(
    org_id: str,
    body: CreateEventIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db, roles=PM_ROLES)
    if body.event_type not in VALID_EVENT_TYPES:
        raise HTTPException(status_code=400, detail="Invalid event_type")
    if body.ends_at <= body.starts_at:
        raise HTTPException(status_code=400, detail="ends_at must be after starts_at")

    ev = Event(
        org_id=org_id,
        title=body.title.strip(),
        description=body.description.strip(),
        location=body.location.strip(),
        event_type=body.event_type,
        starts_at=body.starts_at,
        ends_at=body.ends_at,
        quorum_count=body.quorum_count,
        created_by=user.id,
    )
    db.add(ev)
    notify(
        db,
        org_id,
        org_member_ids(db, org_id),
        "event_created",
        f"New event: {ev.title}",
        body=ev.location,
        link_tab="schedule",
        exclude_user_id=user.id,
    )
    db.commit()
    db.refresh(ev)
    return {"id": ev.id, "title": ev.title}


@router.get("/orgs/{org_id}/events")
def list_events(
    org_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db)
    events = (
        db.query(Event)
        .filter(Event.org_id == org_id)
        .order_by(Event.starts_at.asc())
        .all()
    )
    result = []
    for ev in events:
        yes_count = sum(1 for r in ev.rsvps if r.status == "yes")
        my_rsvp = next((r.status for r in ev.rsvps if r.user_id == user.id), None)
        result.append(
            {
                "id": ev.id,
                "title": ev.title,
                "description": ev.description,
                "location": ev.location,
                "event_type": ev.event_type,
                "starts_at": ev.starts_at,
                "ends_at": ev.ends_at,
                "quorum_count": ev.quorum_count,
                "yes_count": yes_count,
                "quorum_met": ev.quorum_count is not None and yes_count >= ev.quorum_count,
                "my_rsvp": my_rsvp,
                "rsvps": [
                    {"user_id": r.user_id, "user_name": r.user.name, "status": r.status}
                    for r in ev.rsvps
                ],
            }
        )
    return result


@router.post("/orgs/{org_id}/events/{event_id}/rsvp")
def rsvp_event(
    org_id: str,
    event_id: str,
    body: RsvpIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db)
    if body.status not in VALID_RSVPS:
        raise HTTPException(status_code=400, detail="Status must be yes, maybe, or no")
    ev = db.query(Event).filter(Event.id == event_id, Event.org_id == org_id).first()
    if not ev:
        raise HTTPException(status_code=404, detail="Event not found")

    existing = (
        db.query(EventRsvp)
        .filter(EventRsvp.event_id == event_id, EventRsvp.user_id == user.id)
        .first()
    )
    if existing:
        existing.status = body.status
    else:
        db.add(EventRsvp(event_id=event_id, user_id=user.id, status=body.status))
    db.commit()
    return {"event_id": event_id, "status": body.status}


@router.delete("/orgs/{org_id}/events/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_event(
    org_id: str,
    event_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db, roles=PM_ROLES)
    ev = db.query(Event).filter(Event.id == event_id, Event.org_id == org_id).first()
    if not ev:
        raise HTTPException(status_code=404, detail="Event not found")
    db.delete(ev)
    db.commit()