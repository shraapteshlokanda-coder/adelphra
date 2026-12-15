import json
import logging

from pywebpush import WebPushException, webpush

from app.config import settings
from app.db import SessionLocal
from app.models import PushSubscription

log = logging.getLogger(__name__)


def push_enabled() -> bool:
    return bool(settings.vapid_public_key and settings.vapid_private_key)


def send_push_batch(batch: list[tuple[list[str], str, str, str]]) -> None:
    """Runs in a background thread with its own DB session."""
    if not push_enabled():
        return
    db = SessionLocal()
    try:
        for user_ids, title, body, url in batch:
            subs = db.query(PushSubscription).filter(PushSubscription.user_id.in_(user_ids)).all()
            payload = json.dumps({"title": title, "body": body, "url": url})
            for sub in subs:
                try:
                    webpush(
                        subscription_info={
                            "endpoint": sub.endpoint,
                            "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
                        },
                        data=payload,
                        vapid_private_key=settings.vapid_private_key,
                        vapid_claims={"sub": settings.vapid_subject},
                        ttl=60 * 60 * 24,
                    )
                except WebPushException as exc:
                    status = exc.response.status_code if exc.response is not None else None
                    if status in (404, 410):
                        db.delete(sub)  # browser unsubscribed or expired
                    else:
                        log.warning("Push failed (%s): %s", status, exc)
        db.commit()
    except Exception:
        log.exception("Push batch failed")
        db.rollback()
    finally:
        db.close()