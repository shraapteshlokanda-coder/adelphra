from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import PM_ROLES, get_current_user, require_membership
from app.db import get_db
from app.models import BpCheckIn, GmCheckIn, Membership, Organization, RoutineSettings, User
from app.storage import resolve_local_path, save_upload

router = APIRouter(tags=["routines"])


class SettingsIn(BaseModel):
    gm_cutoff_minute: int = Field(ge=0, lt=1440)
    gm_code_word: str = Field(default="", max_length=80)
    bp_start_minute: int = Field(ge=0, lt=1440)
    bp_end_minute: int = Field(gt=0, le=1440)


class GmIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)


def _get_settings(org_id: str, db: Session) -> RoutineSettings:
    s = db.get(RoutineSettings, org_id)
    if not s:
        s = RoutineSettings(org_id=org_id)
        db.add(s)
        db.commit()
        db.refresh(s)
    return s


def _org_local_now(org_id: str, db: Session) -> tuple[str, int]:
    """Returns (day_key 'YYYY-MM-DD', minute_of_day) in the chapter's timezone."""
    org = db.get(Organization, org_id)
    tz = ZoneInfo(org.timezone if org and org.timezone else "UTC")
    local = datetime.now(tz)
    return local.date().isoformat(), local.hour * 60 + local.minute


def _member_names(org_id: str, db: Session) -> dict[str, str]:
    rows = db.query(Membership).filter(Membership.org_id == org_id).all()
    return {m.user_id: (m.user.name or m.user.email) for m in rows}


def _settings_out(s: RoutineSettings, include_code_word: bool) -> dict:
    return {
        "gm_cutoff_minute": s.gm_cutoff_minute,
        "gm_code_word": s.gm_code_word if include_code_word else None,
        "gm_code_word_required": bool(s.gm_code_word),
        "bp_start_minute": s.bp_start_minute,
        "bp_end_minute": s.bp_end_minute,
    }


@router.get("/orgs/{org_id}/routines/settings")
def get_routine_settings(org_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    m = require_membership(org_id, user, db)
    return _settings_out(_get_settings(org_id, db), include_code_word=m.role in PM_ROLES)


@router.put("/orgs/{org_id}/routines/settings")
def update_routine_settings(
    org_id: str,
    body: SettingsIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db, roles=PM_ROLES)
    if body.bp_end_minute <= body.bp_start_minute:
        raise HTTPException(status_code=400, detail="BP window end must be after start")
    s = _get_settings(org_id, db)
    s.gm_cutoff_minute = body.gm_cutoff_minute
    s.gm_code_word = body.gm_code_word.strip()
    s.bp_start_minute = body.bp_start_minute
    s.bp_end_minute = body.bp_end_minute
    db.commit()
    return _settings_out(s, include_code_word=True)


@router.get("/orgs/{org_id}/routines/today")
def my_routines_today(org_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    m = require_membership(org_id, user, db)
    s = _get_settings(org_id, db)
    day_key, minute = _org_local_now(org_id, db)

    gm = db.query(GmCheckIn).filter_by(org_id=org_id, user_id=user.id, day_key=day_key).first()
    bp = db.query(BpCheckIn).filter_by(org_id=org_id, user_id=user.id, day_key=day_key).first()

    return {
        "day_key": day_key,
        "now_minute": minute,
        "settings": _settings_out(s, include_code_word=m.role in PM_ROLES),
        "gm": {"submitted": True, "on_time": gm.on_time, "message": gm.message} if gm else {"submitted": False},
        "bp": {"submitted": True, "on_time": bp.on_time, "note": bp.note} if bp else {"submitted": False},
        "bp_window_open": s.bp_start_minute <= minute <= s.bp_end_minute,
    }


@router.post("/orgs/{org_id}/gm", status_code=status.HTTP_201_CREATED)
def submit_gm(org_id: str, body: GmIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require_membership(org_id, user, db)
    s = _get_settings(org_id, db)
    day_key, minute = _org_local_now(org_id, db)

    if db.query(GmCheckIn).filter_by(org_id=org_id, user_id=user.id, day_key=day_key).first():
        raise HTTPException(status_code=400, detail="You already sent your GM today")

    code_ok = (not s.gm_code_word) or (s.gm_code_word.lower() in body.message.lower())
    gm = GmCheckIn(
        org_id=org_id,
        user_id=user.id,
        day_key=day_key,
        message=body.message.strip(),
        on_time=minute <= s.gm_cutoff_minute,
        code_word_matched=code_ok,
    )
    db.add(gm)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="You already sent your GM today")
    return {"id": gm.id, "on_time": gm.on_time, "code_word_matched": gm.code_word_matched}


@router.get("/orgs/{org_id}/gm/inbox")
def gm_inbox(
    org_id: str,
    day: str | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db, roles=PM_ROLES)
    day_key = day or _org_local_now(org_id, db)[0]
    names = _member_names(org_id, db)
    rows = (
        db.query(GmCheckIn)
        .filter(GmCheckIn.org_id == org_id, GmCheckIn.day_key == day_key)
        .order_by(GmCheckIn.submitted_at.asc())
        .all()
    )
    submitted_ids = {r.user_id for r in rows}
    return {
        "day_key": day_key,
        "checkins": [
            {
                "id": r.id,
                "user_id": r.user_id,
                "user_name": names.get(r.user_id, "Unknown"),
                "message": r.message,
                "on_time": r.on_time,
                "code_word_matched": r.code_word_matched,
                "submitted_at": r.submitted_at,
            }
            for r in rows
        ],
        "missing": [name for uid, name in names.items() if uid not in submitted_ids],
    }


@router.post("/orgs/{org_id}/bp", status_code=status.HTTP_201_CREATED)
async def submit_bp(
    org_id: str,
    file: UploadFile = File(...),
    note: str = Form(default=""),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db)
    s = _get_settings(org_id, db)
    day_key, minute = _org_local_now(org_id, db)

    if db.query(BpCheckIn).filter_by(org_id=org_id, user_id=user.id, day_key=day_key).first():
        raise HTTPException(status_code=400, detail="You already submitted your BP check-in today")
    if minute < s.bp_start_minute:
        raise HTTPException(status_code=400, detail="The BP check-in window hasn't opened yet")

    key, mime = await save_upload(file, folder=f"bp/{org_id}")
    if not mime.startswith("image/"):
        raise HTTPException(status_code=400, detail="BP check-in must be a photo")

    bp = BpCheckIn(
        org_id=org_id,
        user_id=user.id,
        day_key=day_key,
        note=note.strip(),
        file_path=key,
        file_mime=mime,
        on_time=minute <= s.bp_end_minute,
    )
    db.add(bp)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="You already submitted your BP check-in today")
    return {"id": bp.id, "on_time": bp.on_time}


@router.get("/orgs/{org_id}/bp/grid")
def bp_grid(
    org_id: str,
    day: str | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db, roles=PM_ROLES)
    day_key = day or _org_local_now(org_id, db)[0]
    names = _member_names(org_id, db)
    rows = (
        db.query(BpCheckIn)
        .filter(BpCheckIn.org_id == org_id, BpCheckIn.day_key == day_key)
        .order_by(BpCheckIn.submitted_at.asc())
        .all()
    )
    submitted_ids = {r.user_id for r in rows}
    return {
        "day_key": day_key,
        "checkins": [
            {
                "id": r.id,
                "user_name": names.get(r.user_id, "Unknown"),
                "note": r.note,
                "on_time": r.on_time,
                "submitted_at": r.submitted_at,
            }
            for r in rows
        ],
        "missing": [name for uid, name in names.items() if uid not in submitted_ids],
    }


@router.get("/bp/{checkin_id}/file")
def get_bp_file(checkin_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    bp = db.get(BpCheckIn, checkin_id)
    if not bp:
        raise HTTPException(status_code=404, detail="Not found")
    m = require_membership(bp.org_id, user, db)
    if bp.user_id != user.id and m.role not in PM_ROLES:
        raise HTTPException(status_code=404, detail="Not found")
    return FileResponse(resolve_local_path(bp.file_path), media_type=bp.file_mime)