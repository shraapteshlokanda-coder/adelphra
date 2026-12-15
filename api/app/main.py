from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routers import orgs, tasks
from app.routers import orgs, schedule, study, tasks
from app.routers import accountability, orgs, routines, schedule, study, tasks
from app.routers import accountability, notifications, orgs, routines, schedule, study, tasks
from app.routers import accountability, notifications, orgs, push, routines, schedule, study, tasks

app = FastAPI(title="Adelphra API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(orgs.router)
app.include_router(tasks.router)
app.include_router(schedule.router)
app.include_router(study.router)
app.include_router(routines.router)
app.include_router(accountability.router)
app.include_router(notifications.router)
app.include_router(push.router)


@app.get("/health")
def health():
    return {"status": "ok", "env": settings.env}

