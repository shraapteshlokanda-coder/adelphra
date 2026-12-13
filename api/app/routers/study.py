from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import PM_ROLES, get_current_user, require_membership
from app.db import get_db
from app.models import (
    StudyCheckIn,
    StudyRoom,
    StudyRoomMessage,
    StudyRoomParticipant,
    StudySession,
    User,
    utcnow,
)
from app.storage import save_upload

router = APIRouter(tags=["study"])


class StartStudyIn(BaseModel):
    subject: str = Field(default="General", max_length=120)


class CreateRoomIn(BaseModel):
    title: str = Field(default="Chapter Study Room", max_length=120)
    location: str = Field(default="", max_length=160)
    quorum_min: int = Field(default=3, ge=1, le=50)


class RoomMessageIn(BaseModel):
    body: str = Field(min_length=1, max_length=1000)


def _elapsed_seconds(s: StudySession) -> int:
    if s.ended_at or s.paused_at:
        return s.accumulated_seconds
    delta = int((utcnow() - s.started_at).total_seconds())
    return s.accumulated_seconds + max(0, delta)


@router.get("/orgs/{org_id}/study/me")
def get_my_study(
    org_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db)
    sessions = (
        db.query(StudySession)
        .filter(StudySession.org_id == org_id, StudySession.user_id == user.id)
        .order_by(StudySession.started_at.desc())
        .limit(20)
        .all()
    )
    active = next((s for s in sessions if s.ended_at is None), None)
    total_seconds = sum(_elapsed_seconds(s) for s in sessions)
    return {
        "total_minutes": round(total_seconds / 60, 1),
        "active": (
            {
                "id": active.id,
                "subject": active.subject,
                "paused": active.paused_at is not None,
                "elapsed_seconds": _elapsed_seconds(active),
                "started_at": active.started_at,
            }
            if active
            else None
        ),
        "history": [
            {
                "id": s.id,
                "subject": s.subject,
                "minutes": round(s.accumulated_seconds / 60, 1),
                "ended_at": s.ended_at,
            }
            for s in sessions
            if s.ended_at is not None
        ],
    }


@router.post("/orgs/{org_id}/study/start", status_code=status.HTTP_201_CREATED)
def start_study(
    org_id: str,
    body: StartStudyIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db)
    active = (
        db.query(StudySession)
        .filter(StudySession.org_id == org_id, StudySession.user_id == user.id, StudySession.ended_at.is_(None))
        .first()
    )
    if active:
        raise HTTPException(status_code=400, detail="You already have an active study session")

    s = StudySession(org_id=org_id, user_id=user.id, subject=body.subject.strip() or "General")
    db.add(s)
    db.commit()
    db.refresh(s)
    return {"id": s.id, "subject": s.subject}


@router.post("/study/{session_id}/pause")
def pause_study(session_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    s = db.query(StudySession).filter(StudySession.id == session_id, StudySession.user_id == user.id).first()
    if not s or s.ended_at is not None:
        raise HTTPException(status_code=404, detail="Active session not found")
    if s.paused_at is None:
        now = utcnow()
        s.accumulated_seconds += max(0, int((now - s.started_at).total_seconds()))
        s.paused_at = now
        db.commit()
    return {"id": s.id, "paused": True, "elapsed_seconds": s.accumulated_seconds}


@router.post("/study/{session_id}/resume")
def resume_study(session_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    s = db.query(StudySession).filter(StudySession.id == session_id, StudySession.user_id == user.id).first()
    if not s or s.ended_at is not None:
        raise HTTPException(status_code=404, detail="Active session not found")
    if s.paused_at is not None:
        s.started_at = utcnow()
        s.paused_at = None
        db.commit()
    return {"id": s.id, "paused": False, "elapsed_seconds": s.accumulated_seconds}


@router.post("/study/{session_id}/end")
def end_study(session_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    s = db.query(StudySession).filter(StudySession.id == session_id, StudySession.user_id == user.id).first()
    if not s or s.ended_at is not None:
        raise HTTPException(status_code=404, detail="Active session not found")
    now = utcnow()
    if s.paused_at is None:
        s.accumulated_seconds += max(0, int((now - s.started_at).total_seconds()))
    s.ended_at = now
    db.commit()
    return {"id": s.id, "minutes": round(s.accumulated_seconds / 60, 1)}


@router.get("/orgs/{org_id}/study/room")
def get_active_room(
    org_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db)
    room = (
        db.query(StudyRoom)
        .filter(StudyRoom.org_id == org_id, StudyRoom.ended_at.is_(None))
        .order_by(StudyRoom.started_at.desc())
        .first()
    )
    if not room:
        return {"room": None}

    participants = (
        db.query(StudyRoomParticipant)
        .filter(StudyRoomParticipant.room_id == room.id, StudyRoomParticipant.left_at.is_(None))
        .all()
    )
    messages = (
        db.query(StudyRoomMessage)
        .filter(StudyRoomMessage.room_id == room.id)
        .order_by(StudyRoomMessage.created_at.asc())
        .limit(100)
        .all()
    )
    checkins_count = db.query(StudyCheckIn).filter(StudyCheckIn.room_id == room.id).count()
    joined = any(p.user_id == user.id for p in participants)

    return {
        "room": {
            "id": room.id,
            "title": room.title,
            "location": room.location,
            "quorum_min": room.quorum_min,
            "quorum_met": len(participants) >= room.quorum_min,
            "joined": joined,
            "checkins_count": checkins_count,
            "participants": [{"user_id": p.user_id, "name": p.user.name} for p in participants],
            "messages": [
                {"id": m.id, "user_name": m.user.name, "body": m.body, "created_at": m.created_at}
                for m in messages
            ],
        }
    }


@router.post("/orgs/{org_id}/study/room", status_code=status.HTTP_201_CREATED)
def open_study_room(
    org_id: str,
    body: CreateRoomIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db)
    existing = db.query(StudyRoom).filter(StudyRoom.org_id == org_id, StudyRoom.ended_at.is_(None)).first()
    if existing:
        raise HTTPException(status_code=400, detail="A study room is already open")

    room = StudyRoom(
        org_id=org_id,
        title=body.title.strip() or "Chapter Study Room",
        location=body.location.strip(),
        quorum_min=body.quorum_min,
        created_by=user.id,
    )
    db.add(room)
    db.flush()
    db.add(StudyRoomParticipant(room_id=room.id, user_id=user.id))
    db.commit()
    return {"id": room.id, "title": room.title}


@router.post("/study/rooms/{room_id}/join")
def join_study_room(room_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    room = db.query(StudyRoom).filter(StudyRoom.id == room_id, StudyRoom.ended_at.is_(None)).first()
    if not room:
        raise HTTPException(status_code=404, detail="Active study room not found")
    require_membership(room.org_id, user, db)

    p = (
        db.query(StudyRoomParticipant)
        .filter(StudyRoomParticipant.room_id == room.id, StudyRoomParticipant.user_id == user.id)
        .first()
    )
    if p:
        p.left_at = None
        p.last_seen_at = utcnow()
    else:
        db.add(StudyRoomParticipant(room_id=room.id, user_id=user.id))
    db.commit()
    return {"joined": True}


@router.post("/study/rooms/{room_id}/leave")
def leave_study_room(room_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    p = (
        db.query(StudyRoomParticipant)
        .filter(StudyRoomParticipant.room_id == room_id, StudyRoomParticipant.user_id == user.id)
        .first()
    )
    if p:
        p.left_at = utcnow()
        db.commit()
    return {"joined": False}


@router.post("/study/rooms/{room_id}/end")
def end_study_room(room_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    room = db.query(StudyRoom).filter(StudyRoom.id == room_id, StudyRoom.ended_at.is_(None)).first()
    if not room:
        raise HTTPException(status_code=404, detail="Active study room not found")
    m = require_membership(room.org_id, user, db)
    if room.created_by != user.id and m.role not in PM_ROLES:
        raise HTTPException(status_code=403, detail="Only the host or a PM/Admin can end the room")
    room.ended_at = utcnow()
    db.commit()
    return {"ended": True}


@router.post("/study/rooms/{room_id}/messages", status_code=status.HTTP_201_CREATED)
def post_room_message(
    room_id: str,
    body: RoomMessageIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    room = db.query(StudyRoom).filter(StudyRoom.id == room_id, StudyRoom.ended_at.is_(None)).first()
    if not room:
        raise HTTPException(status_code=404, detail="Active study room not found")
    require_membership(room.org_id, user, db)

    msg = StudyRoomMessage(room_id=room.id, user_id=user.id, body=body.body.strip())
    db.add(msg)
    db.commit()
    return {"id": msg.id}


@router.post("/study/rooms/{room_id}/checkins", status_code=status.HTTP_201_CREATED)
async def upload_study_checkin(
    room_id: str,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    room = db.query(StudyRoom).filter(StudyRoom.id == room_id, StudyRoom.ended_at.is_(None)).first()
    if not room:
        raise HTTPException(status_code=404, detail="Active study room not found")
    require_membership(room.org_id, user, db)

    key, mime = await save_upload(file, folder=f"study/{room.org_id}")
    if not mime.startswith("image/"):
        raise HTTPException(status_code=400, detail="Check-in must be an image")
    ci = StudyCheckIn(room_id=room.id, user_id=user.id, file_key=key, file_mime=mime)
    db.add(ci)
    db.commit()
    return {"id": ci.id}