from functools import lru_cache

import jwt
from fastapi import Depends, HTTPException, Request, status
from jwt import PyJWKClient
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.models import Membership, User

PM_ROLES = {"pm", "admin"}


@lru_cache(maxsize=1)
def _jwks_client(supabase_url: str) -> PyJWKClient:
    return PyJWKClient(f"{supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json")


def _decode_supabase_token(token: str) -> dict:
    try:
        header = jwt.get_unverified_header(token)
        alg = header.get("alg", "HS256")
        if alg == "HS256":
            if not settings.supabase_jwt_secret:
                raise HTTPException(status_code=500, detail="SUPABASE_JWT_SECRET not configured")
            return jwt.decode(
                token,
                settings.supabase_jwt_secret,
                algorithms=["HS256"],
                audience="authenticated",
            )
        if not settings.supabase_url:
            raise HTTPException(status_code=500, detail="SUPABASE_URL not configured")
        signing_key = _jwks_client(settings.supabase_url).get_signing_key_from_jwt(token)
        return jwt.decode(
            token,
            signing_key.key,
            algorithms=[alg],
            audience="authenticated",
        )
    except jwt.PyJWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    # Local dev shortcut (never active in prod)
    demo_email = request.headers.get("X-Demo-User")
    if settings.env == "dev" and settings.demo_auth and demo_email:
        email = demo_email.strip().lower()
        user = db.query(User).filter(User.email == email).first()
        if not user:
            user = User(email=email, name=email.split("@")[0].title())
            db.add(user)
            db.commit()
            db.refresh(user)
        return user

    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing bearer token")

    payload = _decode_supabase_token(auth_header.removeprefix("Bearer ").strip())
    sub = payload.get("sub")
    email = (payload.get("email") or "").strip().lower()
    if not sub or not email:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token missing user claims")

    user = db.query(User).filter((User.supabase_id == sub) | (User.email == email)).first()
    if not user:
        meta = payload.get("user_metadata") or {}
        user = User(
            supabase_id=sub,
            email=email,
            name=meta.get("full_name") or meta.get("name") or email.split("@")[0],
            avatar_url=meta.get("avatar_url"),
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    elif not user.supabase_id:
        user.supabase_id = sub
        db.commit()
    return user


def require_membership(
    org_id: str,
    user: User,
    db: Session,
    roles: set[str] | None = None,
) -> Membership:
    membership = (
        db.query(Membership)
        .filter(Membership.org_id == org_id, Membership.user_id == user.id)
        .first()
    )
    # 404 hides org existence from uninvited users
    if not membership:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found")
    if roles and membership.role not in roles:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")
    return membership