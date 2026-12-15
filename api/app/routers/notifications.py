from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.auth import get_current_user, require_membership
from app.db import get_db
from app.models import Notification, User, utcnow

router = APIRouter(tags=["notifications"])


@router.get("/orgs/{org_id}/notifications")
def list_notifications(org_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require_membership(org_id, user, db)
    rows = (
        db.query(Notification)
        .filter(Notification.org_id == org_id, Notification.user_id == user.id)
        .order_by(Notification.created_at.desc())
        .limit(50)
        .all()
    )
    return {
        "unread_count": sum(1 for n in rows if n.read_at is None),
        "items": [
            {
                "id": n.id,
                "kind": n.kind,
                "title": n.title,
                "body": n.body,
                "link_tab": n.link_tab,
                "read": n.read_at is not None,
                "created_at": n.created_at,
            }
            for n in rows
        ],
    }


@router.post("/notifications/{notification_id}/read")
def mark_read(notification_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    n = db.query(Notification).filter(Notification.id == notification_id, Notification.user_id == user.id).first()
    if not n:
        raise HTTPException(status_code=404, detail="Not found")
    if n.read_at is None:
        n.read_at = utcnow()
        db.commit()
    return {"id": n.id, "read": True}


@router.post("/orgs/{org_id}/notifications/read-all")
def mark_all_read(org_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require_membership(org_id, user, db)
    now = utcnow()
    count = (
        db.query(Notification)
        .filter(Notification.org_id == org_id, Notification.user_id == user.id, Notification.read_at.is_(None))
        .update({Notification.read_at: now}, synchronize_session=False)
    )
    db.commit()
    return {"marked": count}