import secrets
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import PM_ROLES, get_current_user, require_membership
from app.db import get_db
from app.models import (
    Assignment,
    CaptureToken,
    Membership,
    Submission,
    Task,
    TaskTemplate,
    User,
    utcnow,
)
from app.notify import notify
from app.storage import resolve_local_path, save_upload

router = APIRouter(tags=["tasks"])

VALID_PRIORITIES = {"low", "medium", "high"}
VALID_PROOF_TYPES = {"any", "text", "photo", "camera", "none"}


class CreateTaskIn(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    description: str = ""
    category: str = "general"
    priority: str = "medium"
    proof_type: str = "any"
    estimated_minutes: int | None = Field(default=None, ge=1)
    due_at: datetime | None = None
    is_open: bool = False
    assignee_ids: list[str] = Field(default_factory=list)


class ReviewIn(BaseModel):
    decision: str  # "approved" | "needs_revision"
    feedback: str = ""


class CreateTemplateIn(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    description: str = ""
    category: str = "general"
    priority: str = "medium"
    proof_type: str = "any"
    estimated_minutes: int | None = Field(default=None, ge=1)
    recurrence: str = "weekly"  # "daily" | "weekly"
    due_time_local: str = "23:59"
    weekday: int | None = Field(default=None, ge=0, le=6)


@router.post("/orgs/{org_id}/tasks", status_code=status.HTTP_201_CREATED)
def create_task(
    org_id: str,
    body: CreateTaskIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db, roles=PM_ROLES)
    if body.priority not in VALID_PRIORITIES:
        raise HTTPException(status_code=400, detail="Invalid priority")
    if body.proof_type not in VALID_PROOF_TYPES:
        raise HTTPException(status_code=400, detail="Invalid proof_type")

    task = Task(
        org_id=org_id,
        title=body.title.strip(),
        description=body.description.strip(),
        category=body.category.strip() or "general",
        priority=body.priority,
        proof_type=body.proof_type,
        estimated_minutes=body.estimated_minutes,
        due_at=body.due_at,
        is_open=body.is_open,
        created_by=user.id,
    )
    db.add(task)
    db.flush()

    if body.assignee_ids:
        valid_ids = {
            m.user_id
            for m in db.query(Membership)
            .filter(Membership.org_id == org_id, Membership.user_id.in_(body.assignee_ids))
            .all()
        }
        for uid in valid_ids:
            db.add(Assignment(task_id=task.id, user_id=uid))
        notify(db, org_id, valid_ids, "task_assigned", f"New task: {task.title}", link_tab="tasks")

    db.commit()
    db.refresh(task)
    return {"id": task.id, "title": task.title, "is_open": task.is_open}


@router.get("/orgs/{org_id}/tasks")
def list_tasks(
    org_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    membership = require_membership(org_id, user, db)
    is_pm = membership.role in PM_ROLES

    tasks = (
        db.query(Task)
        .filter(Task.org_id == org_id, Task.deleted_at.is_(None))
        .order_by(Task.created_at.desc())
        .all()
    )

    result = []
    for t in tasks:
        my_assignment = next((a for a in t.assignments if a.user_id == user.id), None)
        if not is_pm and not my_assignment and not t.is_open:
            continue

        latest_feedback = ""
        if my_assignment and my_assignment.submissions:
            latest = sorted(my_assignment.submissions, key=lambda s: s.submitted_at)[-1]
            latest_feedback = latest.feedback

        item = {
            "id": t.id,
            "title": t.title,
            "description": t.description,
            "category": t.category,
            "priority": t.priority,
            "proof_type": t.proof_type,
            "estimated_minutes": t.estimated_minutes,
            "due_at": t.due_at,
            "is_open": t.is_open,
            "my_assignment": (
                {
                    "id": my_assignment.id,
                    "status": my_assignment.status,
                    "feedback": latest_feedback,
                }
                if my_assignment
                else None
            ),
        }
        if is_pm:
            item["assignments"] = [
                {
                    "id": a.id,
                    "user_id": a.user_id,
                    "user_name": a.user.name,
                    "status": a.status,
                }
                for a in t.assignments
            ]
        result.append(item)
    return result


@router.delete("/orgs/{org_id}/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(
    org_id: str,
    task_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db, roles=PM_ROLES)
    task = db.query(Task).filter(Task.id == task_id, Task.org_id == org_id, Task.deleted_at.is_(None)).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    task.deleted_at = utcnow()
    db.commit()


@router.post("/orgs/{org_id}/tasks/{task_id}/claim")
def claim_task(
    org_id: str,
    task_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db)
    task = db.query(Task).filter(Task.id == task_id, Task.org_id == org_id, Task.deleted_at.is_(None)).first()
    if not task or not task.is_open:
        raise HTTPException(status_code=404, detail="Open task not found")

    existing = db.query(Assignment).filter(Assignment.task_id == task.id, Assignment.user_id == user.id).first()
    if existing:
        return {"assignment_id": existing.id, "status": existing.status}

    assignment = Assignment(task_id=task.id, user_id=user.id, status="in_progress")
    db.add(assignment)
    db.commit()
    db.refresh(assignment)
    return {"assignment_id": assignment.id, "status": assignment.status}


@router.post("/assignments/{assignment_id}/start")
def start_assignment(
    assignment_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    assignment = db.query(Assignment).filter(Assignment.id == assignment_id, Assignment.user_id == user.id).first()
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")
    require_membership(assignment.task.org_id, user, db)
    if assignment.status in {"not_started", "needs_revision"}:
        assignment.status = "in_progress"
        db.commit()
    return {"id": assignment.id, "status": assignment.status}


@router.post("/assignments/{assignment_id}/capture-token")
def create_capture_token(
    assignment_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    assignment = db.query(Assignment).filter(Assignment.id == assignment_id, Assignment.user_id == user.id).first()
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")
    require_membership(assignment.task.org_id, user, db)

    ct = CaptureToken(
        assignment_id=assignment.id,
        user_id=user.id,
        token=secrets.token_urlsafe(24),
        expires_at=utcnow() + timedelta(minutes=10),
    )
    db.add(ct)
    db.commit()
    return {"token": ct.token, "expires_at": ct.expires_at}


@router.post("/assignments/{assignment_id}/submissions", status_code=status.HTTP_201_CREATED)
async def submit_assignment(
    assignment_id: str,
    note: str = Form(""),
    capture_token: str = Form(""),
    file: UploadFile | None = File(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    assignment = db.query(Assignment).filter(Assignment.id == assignment_id, Assignment.user_id == user.id).first()
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")
    task = assignment.task
    require_membership(task.org_id, user, db)

    note_clean = note.strip()
    proof = task.proof_type

    if proof == "text" and not note_clean:
        raise HTTPException(status_code=400, detail="Text proof is required")
    if proof in {"photo", "camera"} and file is None:
        raise HTTPException(status_code=400, detail="Photo proof is required")
    if proof == "any" and not note_clean and file is None:
        raise HTTPException(status_code=400, detail="Provide a note or file as proof")

    capture_method = "none"
    if proof == "camera":
        ct = (
            db.query(CaptureToken)
            .filter(
                CaptureToken.token == capture_token,
                CaptureToken.assignment_id == assignment.id,
                CaptureToken.user_id == user.id,
                CaptureToken.used_at.is_(None),
            )
            .first()
        )
        if not ct or ct.expires_at < utcnow():
            raise HTTPException(status_code=400, detail="Valid camera capture token required")
        ct.used_at = utcnow()
        capture_method = "camera"

    file_key, file_mime = None, None
    if file is not None:
        file_key, file_mime = await save_upload(file, folder=f"tasks/{task.org_id}")
        if proof in {"photo", "camera"} and not file_mime.startswith("image/"):
            raise HTTPException(status_code=400, detail="Only image uploads are allowed for photo proof")
        if capture_method == "none":
            capture_method = "upload"
    elif note_clean:
        capture_method = "text"

    sub = Submission(
        assignment_id=assignment.id,
        submitted_by=user.id,
        note=note_clean,
        file_key=file_key,
        file_mime=file_mime,
        capture_method=capture_method,
    )
    assignment.status = "submitted"
    db.add(sub)
    db.commit()
    db.refresh(sub)
    return {"id": sub.id, "assignment_status": assignment.status}


@router.get("/orgs/{org_id}/review")
def list_review_queue(
    org_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db, roles=PM_ROLES)
    subs = (
        db.query(Submission)
        .join(Assignment)
        .join(Task)
        .filter(Task.org_id == org_id, Submission.review_status == "pending")
        .order_by(Submission.submitted_at.asc())
        .all()
    )
    return [
        {
            "id": s.id,
            "assignment_id": s.assignment_id,
            "task_title": s.assignment.task.title,
            "member_name": s.assignment.user.name,
            "member_email": s.assignment.user.email,
            "note": s.note,
            "has_file": s.file_key is not None,
            "file_mime": s.file_mime,
            "capture_method": s.capture_method,
            "submitted_at": s.submitted_at,
        }
        for s in subs
    ]


@router.post("/submissions/{submission_id}/review")
def review_submission(
    submission_id: str,
    body: ReviewIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if body.decision not in {"approved", "needs_revision"}:
        raise HTTPException(status_code=400, detail="Decision must be 'approved' or 'needs_revision'")
    sub = db.query(Submission).filter(Submission.id == submission_id).first()
    if not sub:
        raise HTTPException(status_code=404, detail="Submission not found")

    require_membership(sub.assignment.task.org_id, user, db, roles=PM_ROLES)
    sub.review_status = body.decision
    sub.reviewed_by = user.id
    sub.reviewed_at = utcnow()
    sub.feedback = body.feedback.strip()
    sub.assignment.status = body.decision
    notify(
        db,
        sub.assignment.task.org_id,
        [sub.assignment.user_id],
        "task_reviewed",
        f"{'Approved' if body.decision == 'approved' else 'Revision requested'}: {sub.assignment.task.title}",
        body=sub.feedback,
        link_tab="tasks",
    )
    db.commit()
    return {"id": sub.id, "status": sub.review_status}


@router.get("/submissions/{submission_id}/file")
def get_submission_file(
    submission_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sub = db.query(Submission).filter(Submission.id == submission_id).first()
    if not sub or not sub.file_key:
        raise HTTPException(status_code=404, detail="File not found")

    membership = require_membership(sub.assignment.task.org_id, user, db)
    if membership.role not in PM_ROLES and sub.submitted_by != user.id:
        raise HTTPException(status_code=403, detail="Not allowed to view this file")

    path = resolve_local_path(sub.file_key)
    return FileResponse(path, media_type=sub.file_mime or "application/octet-stream")


@router.post("/orgs/{org_id}/task-templates", status_code=status.HTTP_201_CREATED)
def create_task_template(
    org_id: str,
    body: CreateTemplateIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db, roles=PM_ROLES)
    if body.recurrence not in {"daily", "weekly"}:
        raise HTTPException(status_code=400, detail="Recurrence must be daily or weekly")
    tpl = TaskTemplate(
        org_id=org_id,
        title=body.title.strip(),
        description=body.description.strip(),
        category=body.category.strip() or "general",
        priority=body.priority,
        proof_type=body.proof_type,
        estimated_minutes=body.estimated_minutes,
        recurrence=body.recurrence,
        due_time_local=body.due_time_local,
        weekday=body.weekday,
        created_by=user.id,
    )
    db.add(tpl)
    db.commit()
    db.refresh(tpl)
    return {"id": tpl.id, "title": tpl.title, "recurrence": tpl.recurrence}


@router.get("/orgs/{org_id}/task-templates")
def list_task_templates(
    org_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_membership(org_id, user, db, roles=PM_ROLES)
    rows = db.query(TaskTemplate).filter(TaskTemplate.org_id == org_id).all()
    return [
        {
            "id": r.id,
            "title": r.title,
            "recurrence": r.recurrence,
            "due_time_local": r.due_time_local,
            "weekday": r.weekday,
            "proof_type": r.proof_type,
            "active": r.active,
        }
        for r in rows
    ]