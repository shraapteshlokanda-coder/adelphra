import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import PM_ROLES, get_current_user, require_membership
from app.db import get_db
from app.models import Invitation, Membership, Organization, User, utcnow

router = APIRouter(tags=["orgs"])

VALID_ROLES = {"member", "pm", "admin"}


class CreateOrgIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    timezone: str = "America/New_York"
    member_label: str = "Brother"
    pm_label: str = "PM"


class CreateInviteIn(BaseModel):
    role: str = "member"
    max_uses: int | None = Field(default=None, ge=1)
    expires_in_hours: int | None = Field(default=168, ge=1)  # 7 days default


class UpdateRoleIn(BaseModel):
    role: str


@router.get("/me")
def get_me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    memberships = (
        db.query(Membership)
        .filter(Membership.user_id == user.id)
        .all()
    )
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "avatar_url": user.avatar_url,
        "memberships": [
            {
                "org_id": m.org_id,
                "org_name": m.org.name,
                "role": m.role,
                "timezone": m.org.timezone,
                "member_label": m.org.member_label,
                "pm_label": m.org.pm_label,
            }
            for m in memberships
        ],
    }


@router.post("/orgs", status_code=status.HTTP_201_CREATED)
def create_org(
    body: CreateOrgIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org = Organization(
        name=body.name.strip(),
        timezone=body.timezone,
        member_label=body.member_label,
        pm_label=body.pm_label,
        created_by=user.id,
    )
    db.add(org)
    db.flush()
    db.add(Membership(org_id=org.id, user_id=user.id, role="admin"))
    db.commit()
    db.refresh(org)
    return {"id": org.id, "name": org.name, "timezone": org.timezone, "role": "admin"}


@router.get("/orgs/{org_id}/members")
def list_members(
    org_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db)
    rows = db.query(Membership).filter(Membership.org_id == org_id).all()
    return [
        {
            "user_id": m.user_id,
            "name": m.user.name,
            "email": m.user.email,
            "role": m.role,
            "joined_at": m.joined_at,
        }
        for m in rows
    ]


@router.patch("/orgs/{org_id}/members/{target_user_id}")
def update_member_role(
    org_id: str,
    target_user_id: str,
    body: UpdateRoleIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db, roles=PM_ROLES)
    if body.role not in VALID_ROLES:
        raise HTTPException(status_code=400, detail="Invalid role")
    target = (
        db.query(Membership)
        .filter(Membership.org_id == org_id, Membership.user_id == target_user_id)
        .first()
    )
    if not target:
        raise HTTPException(status_code=404, detail="Member not found")
    target.role = body.role
    db.commit()
    return {"user_id": target.user_id, "role": target.role}


@router.post("/orgs/{org_id}/invites", status_code=status.HTTP_201_CREATED)
def create_invite(
    org_id: str,
    body: CreateInviteIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db, roles=PM_ROLES)
    if body.role not in VALID_ROLES:
        raise HTTPException(status_code=400, detail="Invalid role")
    expires_at = utcnow() + timedelta(hours=body.expires_in_hours) if body.expires_in_hours else None
    inv = Invitation(
        org_id=org_id,
        code=secrets.token_urlsafe(8),
        role=body.role,
        created_by=user.id,
        max_uses=body.max_uses,
        expires_at=expires_at,
    )
    db.add(inv)
    db.commit()
    db.refresh(inv)
    return {
        "id": inv.id,
        "code": inv.code,
        "role": inv.role,
        "max_uses": inv.max_uses,
        "expires_at": inv.expires_at,
    }


@router.get("/orgs/{org_id}/invites")
def list_invites(
    org_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db, roles=PM_ROLES)
    rows = (
        db.query(Invitation)
        .filter(Invitation.org_id == org_id, Invitation.revoked_at.is_(None))
        .all()
    )
    return [
        {
            "id": i.id,
            "code": i.code,
            "role": i.role,
            "uses_count": i.uses_count,
            "max_uses": i.max_uses,
            "expires_at": i.expires_at,
        }
        for i in rows
    ]


@router.delete("/orgs/{org_id}/invites/{invite_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_invite(
    org_id: str,
    invite_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db, roles=PM_ROLES)
    inv = (
        db.query(Invitation)
        .filter(Invitation.id == invite_id, Invitation.org_id == org_id)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=404, detail="Invite not found")
    inv.revoked_at = utcnow()
    db.commit()


def _valid_invite(code: str, db: Session) -> Invitation:
    inv = db.query(Invitation).filter(Invitation.code == code).first()
    if not inv or inv.revoked_at is not None:
        raise HTTPException(status_code=404, detail="Invite not found or revoked")
    if inv.expires_at and inv.expires_at < utcnow():
        raise HTTPException(status_code=410, detail="Invite expired")
    if inv.max_uses is not None and inv.uses_count >= inv.max_uses:
        raise HTTPException(status_code=410, detail="Invite usage limit reached")
    return inv


@router.get("/invites/{code}")
def preview_invite(code: str, db: Session = Depends(get_db)):
    inv = _valid_invite(code, db)
    return {"org_name": inv.org.name, "role": inv.role}


@router.post("/invites/{code}/accept")
def accept_invite(
    code: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inv = _valid_invite(code, db)
    existing = (
        db.query(Membership)
        .filter(Membership.org_id == inv.org_id, Membership.user_id == user.id)
        .first()
    )
    if existing:
        return {"org_id": inv.org_id, "role": existing.role, "already_member": True}

    db.add(Membership(org_id=inv.org_id, user_id=user.id, role=inv.role))
    inv.uses_count += 1
    db.commit()
    return {"org_id": inv.org_id, "role": inv.role, "already_member": False}