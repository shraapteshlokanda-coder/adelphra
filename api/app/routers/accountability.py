from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import PM_ROLES, get_current_user, require_membership
from app.db import get_db
from app.models import AccountabilityEntry, CoffeeChat, ExcuseRequest, Membership, User
from app.notify import notify
from app.storage import resolve_local_path, save_upload

router = APIRouter(tags=["accountability"])

VALID_CATEGORIES = {"note", "strike", "shoutout"}


class ExcuseReviewIn(BaseModel):
    decision: str  # "approved" | "denied"
    note: str = Field(default="", max_length=1000)


class AccountabilityIn(BaseModel):
    user_id: str
    category: str = "note"
    points_delta: int = Field(default=0, ge=-100, le=100)
    reason: str = Field(min_length=1, max_length=1000)


def _member_names(org_id: str, db: Session) -> dict[str, str]:
    rows = db.query(Membership).filter(Membership.org_id == org_id).all()
    return {m.user_id: (m.user.name or m.user.email) for m in rows}


async def _optional_upload(file: UploadFile | None, folder: str) -> tuple[str | None, str | None]:
    if file is None or not file.filename:
        return None, None
    return await save_upload(file, folder=folder)


# ---------- Coffee chats ----------

@router.post("/orgs/{org_id}/coffee-chats", status_code=status.HTTP_201_CREATED)
async def log_coffee_chat(
    org_id: str,
    partner_name: str = Form(...),
    chat_date: str = Form(...),
    notes: str = Form(default=""),
    file: UploadFile | None = File(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db)
    if not partner_name.strip():
        raise HTTPException(status_code=400, detail="Partner name is required")
    key, mime = await _optional_upload(file, f"coffee/{org_id}")
    chat = CoffeeChat(
        org_id=org_id,
        user_id=user.id,
        partner_name=partner_name.strip(),
        chat_date=chat_date,
        notes=notes.strip(),
        file_path=key,
        file_mime=mime,
    )
    db.add(chat)
    db.commit()
    return {"id": chat.id}


@router.get("/orgs/{org_id}/coffee-chats")
def list_coffee_chats(org_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    m = require_membership(org_id, user, db)
    q = db.query(CoffeeChat).filter(CoffeeChat.org_id == org_id)
    if m.role not in PM_ROLES:
        q = q.filter(CoffeeChat.user_id == user.id)
    names = _member_names(org_id, db)
    return [
        {
            "id": c.id,
            "user_name": names.get(c.user_id, "Unknown"),
            "partner_name": c.partner_name,
            "chat_date": c.chat_date,
            "notes": c.notes,
            "has_file": c.file_path is not None,
            "created_at": c.created_at,
        }
        for c in q.order_by(CoffeeChat.created_at.desc()).all()
    ]


@router.get("/coffee-chats/{chat_id}/file")
def get_coffee_file(chat_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    c = db.get(CoffeeChat, chat_id)
    if not c or not c.file_path:
        raise HTTPException(status_code=404, detail="Not found")
    m = require_membership(c.org_id, user, db)
    if c.user_id != user.id and m.role not in PM_ROLES:
        raise HTTPException(status_code=404, detail="Not found")
    return FileResponse(resolve_local_path(c.file_path), media_type=c.file_mime)


# ---------- Excused absences ----------

@router.post("/orgs/{org_id}/excuses", status_code=status.HTTP_201_CREATED)
async def request_excuse(
    org_id: str,
    event_label: str = Form(...),
    reason: str = Form(...),
    file: UploadFile | None = File(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db)
    if not event_label.strip() or not reason.strip():
        raise HTTPException(status_code=400, detail="Event and reason are required")
    key, mime = await _optional_upload(file, f"excuses/{org_id}")
    ex = ExcuseRequest(
        org_id=org_id,
        user_id=user.id,
        event_label=event_label.strip(),
        reason=reason.strip(),
        file_path=key,
        file_mime=mime,
    )
    db.add(ex)
    db.commit()
    return {"id": ex.id, "status": ex.status}


@router.get("/orgs/{org_id}/excuses")
def list_excuses(org_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    m = require_membership(org_id, user, db)
    q = db.query(ExcuseRequest).filter(ExcuseRequest.org_id == org_id)
    if m.role not in PM_ROLES:
        q = q.filter(ExcuseRequest.user_id == user.id)
    names = _member_names(org_id, db)
    return [
        {
            "id": e.id,
            "user_name": names.get(e.user_id, "Unknown"),
            "event_label": e.event_label,
            "reason": e.reason,
            "status": e.status,
            "reviewer_note": e.reviewer_note,
            "has_file": e.file_path is not None,
            "created_at": e.created_at,
        }
        for e in q.order_by(ExcuseRequest.created_at.desc()).all()
    ]


@router.post("/excuses/{excuse_id}/review")
def review_excuse(
    excuse_id: str,
    body: ExcuseReviewIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ex = db.get(ExcuseRequest, excuse_id)
    if not ex:
        raise HTTPException(status_code=404, detail="Not found")
    require_membership(ex.org_id, user, db, roles=PM_ROLES)
    if body.decision not in {"approved", "denied"}:
        raise HTTPException(status_code=400, detail="Decision must be approved or denied")
    ex.status = body.decision
    ex.reviewer_note = body.note.strip()
    ex.reviewed_by_id = user.id
    notify(
        db,
        ex.org_id,
        [ex.user_id],
        "excuse_reviewed",
        f"Excuse {ex.status}: {ex.event_label}",
        body=ex.reviewer_note,
        link_tab="accountability",
    )
    db.commit()
    return {"id": ex.id, "status": ex.status}


@router.get("/excuses/{excuse_id}/file")
def get_excuse_file(excuse_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ex = db.get(ExcuseRequest, excuse_id)
    if not ex or not ex.file_path:
        raise HTTPException(status_code=404, detail="Not found")
    m = require_membership(ex.org_id, user, db)
    if ex.user_id != user.id and m.role not in PM_ROLES:
        raise HTTPException(status_code=404, detail="Not found")
    return FileResponse(resolve_local_path(ex.file_path), media_type=ex.file_mime)


# ---------- Accountability log & points ----------

@router.post("/orgs/{org_id}/accountability", status_code=status.HTTP_201_CREATED)
def add_accountability_entry(
    org_id: str,
    body: AccountabilityIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db, roles=PM_ROLES)
    if body.category not in VALID_CATEGORIES:
        raise HTTPException(status_code=400, detail="Category must be note, strike, or shoutout")
    target = db.query(Membership).filter_by(org_id=org_id, user_id=body.user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Member not found in this chapter")
    entry = AccountabilityEntry(
        org_id=org_id,
        user_id=body.user_id,
        created_by_id=user.id,
        category=body.category,
        points_delta=body.points_delta,
        reason=body.reason.strip(),
    )
    db.add(entry)
    notify(
        db,
        org_id,
        [body.user_id],
        "accountability",
        f"{body.category.capitalize()} ({body.points_delta:+d} pts)",
        body=entry.reason,
        link_tab="accountability",
    )
    db.commit()
    return {"id": entry.id}


@router.get("/orgs/{org_id}/accountability")
def list_accountability(org_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    m = require_membership(org_id, user, db)
    q = db.query(AccountabilityEntry).filter(AccountabilityEntry.org_id == org_id)
    if m.role not in PM_ROLES:
        q = q.filter(AccountabilityEntry.user_id == user.id)
    names = _member_names(org_id, db)
    return [
        {
            "id": e.id,
            "user_name": names.get(e.user_id, "Unknown"),
            "created_by": names.get(e.created_by_id, "Unknown"),
            "category": e.category,
            "points_delta": e.points_delta,
            "reason": e.reason,
            "created_at": e.created_at,
        }
        for e in q.order_by(AccountabilityEntry.created_at.desc()).all()
    ]


@router.get("/orgs/{org_id}/points")
def points_leaderboard(org_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require_membership(org_id, user, db)
    names = _member_names(org_id, db)
    totals = {uid: 0 for uid in names}
    for e in db.query(AccountabilityEntry).filter(AccountabilityEntry.org_id == org_id).all():
        totals[e.user_id] = totals.get(e.user_id, 0) + e.points_delta
    board = [{"user_id": uid, "name": names.get(uid, "Unknown"), "points": pts} for uid, pts in totals.items()]
    return sorted(board, key=lambda r: r["points"], reverse=True)