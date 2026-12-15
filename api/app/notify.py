import threading
from collections.abc import Iterable

from sqlalchemy import event
from sqlalchemy.orm import Session

from app.models import Membership, Notification


def notify(
    db: Session,
    org_id: str,
    user_ids: Iterable[str],
    kind: str,
    title: str,
    body: str = "",
    link_tab: str = "",
    exclude_user_id: str | None = None,
) -> None:
    targets = [uid for uid in set(user_ids) if uid != exclude_user_id]
    for uid in targets:
        db.add(
            Notification(
                org_id=org_id,
                user_id=uid,
                kind=kind,
                title=title[:200],
                body=body,
                link_tab=link_tab,
            )
        )
    if targets:
        # Phone pushes are queued here and only sent after the router's db.commit() succeeds.
        url = f"/app?tab={link_tab}" if link_tab else "/app"
        db.info.setdefault("pending_push", []).append((targets, title[:200], body[:300], url))


def org_member_ids(db: Session, org_id: str) -> list[str]:
    return [m.user_id for m in db.query(Membership).filter(Membership.org_id == org_id).all()]


@event.listens_for(Session, "after_commit")
def _send_pending_pushes(session: Session) -> None:
    pending = session.info.pop("pending_push", None)
    if not pending:
        return
    from app.push import send_push_batch

    threading.Thread(target=send_push_batch, args=(pending,), daemon=True).start()


@event.listens_for(Session, "after_rollback")
def _drop_pending_pushes(session: Session) -> None:
    session.info.pop("pending_push", None)