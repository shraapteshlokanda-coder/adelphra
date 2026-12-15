from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.config import settings
from app.db import get_db
from app.models import PushSubscription, User
from app.push import push_enabled, send_push_batch

router = APIRouter(tags=["push"])


class SubKeys(BaseModel):
    p256dh: str
    auth: str


class SubscribeIn(BaseModel):
    endpoint: str
    keys: SubKeys


class UnsubscribeIn(BaseModel):
    endpoint: str


@router.get("/push/public-key")
def get_public_key():
    return {"enabled": push_enabled(), "public_key": settings.vapid_public_key}


@router.post("/push/subscribe")
def subscribe(body: SubscribeIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    sub = db.query(PushSubscription).filter(PushSubscription.endpoint == body.endpoint).first()
    if sub:
        sub.user_id = user.id
        sub.p256dh = body.keys.p256dh
        sub.auth = body.keys.auth
    else:
        db.add(
            PushSubscription(
                user_id=user.id,
                endpoint=body.endpoint,
                p256dh=body.keys.p256dh,
                auth=body.keys.auth,
            )
        )
    db.commit()
    return {"subscribed": True}


@router.post("/push/unsubscribe")
def unsubscribe(body: UnsubscribeIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.query(PushSubscription).filter(
        PushSubscription.endpoint == body.endpoint, PushSubscription.user_id == user.id
    ).delete(synchronize_session=False)
    db.commit()
    return {"subscribed": False}


@router.post("/push/test")
def send_test(user: User = Depends(get_current_user)):
    if not push_enabled():
        raise HTTPException(status_code=400, detail="Push is not configured on the server")
    send_push_batch([([user.id], "Adelphra test", "Push notifications are working 🎉", "/app")])
    return {"sent": True}