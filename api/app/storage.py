import uuid
from pathlib import Path

from fastapi import HTTPException, UploadFile

UPLOAD_ROOT = Path("uploads")
MAX_BYTES = 10 * 1024 * 1024  # 10 MB
ALLOWED_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "application/pdf": ".pdf",
}


async def save_upload(file: UploadFile, folder: str) -> tuple[str, str]:
    mime = (file.content_type or "").lower()
    if mime not in ALLOWED_TYPES:
        raise HTTPException(status_code=400, detail=f"Unsupported file type: {mime}")

    data = await file.read()
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds 10 MB limit")

    ext = ALLOWED_TYPES[mime]
    key = f"{folder}/{uuid.uuid4().hex}{ext}"
    dest = UPLOAD_ROOT / key
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
    return key, mime


def resolve_local_path(key: str) -> Path:
    path = (UPLOAD_ROOT / key).resolve()
    if not str(path).startswith(str(UPLOAD_ROOT.resolve())) or not path.exists():
        raise HTTPException(status_code=404, detail="File not found")
    return path