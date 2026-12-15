import tempfile
import uuid
from pathlib import Path

import httpx
from fastapi import HTTPException, UploadFile

from app.config import settings

UPLOAD_ROOT = Path("uploads")  # local dev storage
CACHE_ROOT = Path(tempfile.gettempdir()) / "adelphra-files"  # local copies of Supabase files
MAX_BYTES = 10 * 1024 * 1024  # 10 MB
ALLOWED_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "application/pdf": ".pdf",
}


def _use_supabase() -> bool:
    return settings.storage_backend == "supabase"


def _supabase_headers() -> dict[str, str]:
    key = settings.supabase_service_key
    if not settings.supabase_url or not key:
        raise HTTPException(status_code=500, detail="Supabase Storage is not configured")
    headers = {"apikey": key}
    # Legacy service_role keys are JWTs and also go in Authorization; new sb_secret_ keys don't.
    if not key.startswith("sb_"):
        headers["Authorization"] = f"Bearer {key}"
    return headers


def _object_url(key: str) -> str:
    return f"{settings.supabase_url.rstrip('/')}/storage/v1/object/{settings.supabase_bucket}/{key}"


def _safe_path(root: Path, key: str) -> Path:
    path = (root / key).resolve()
    if not str(path).startswith(str(root.resolve())):
        raise HTTPException(status_code=404, detail="File not found")
    return path


async def save_upload(file: UploadFile, folder: str) -> tuple[str, str]:
    mime = (file.content_type or "").lower()
    if mime not in ALLOWED_TYPES:
        raise HTTPException(status_code=400, detail=f"Unsupported file type: {mime}")

    data = await file.read()
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds 10 MB limit")

    key = f"{folder}/{uuid.uuid4().hex}{ALLOWED_TYPES[mime]}"

    if _use_supabase():
        async with httpx.AsyncClient(timeout=30) as client:
            res = await client.post(
                _object_url(key),
                content=data,
                headers={**_supabase_headers(), "Content-Type": mime, "x-upsert": "false"},
            )
        if res.status_code >= 300:
            raise HTTPException(status_code=502, detail="Upload to storage failed")
        return key, mime

    dest = _safe_path(UPLOAD_ROOT, key)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
    return key, mime


def resolve_local_path(key: str) -> Path:
    """Returns a local file path for FileResponse. In Supabase mode the file is downloaded once and cached."""
    if not _use_supabase():
        path = _safe_path(UPLOAD_ROOT, key)
        if not path.exists():
            raise HTTPException(status_code=404, detail="File not found")
        return path

    cached = _safe_path(CACHE_ROOT, key)
    if cached.exists():
        return cached

    res = httpx.get(_object_url(key), headers=_supabase_headers(), timeout=30)
    if res.status_code == 404 or res.status_code == 400:
        raise HTTPException(status_code=404, detail="File not found")
    if res.status_code >= 300:
        raise HTTPException(status_code=502, detail="Could not fetch file from storage")
    cached.parent.mkdir(parents=True, exist_ok=True)
    cached.write_bytes(res.content)
    return cached