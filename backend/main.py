import logging
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, Depends, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session

from backend.config import get_settings, BASE_DIR
from backend.database import init_db, get_db
from backend.models import Incident, Resolution, MemoryOperation
from backend.schemas import DemoAuthRequest
from backend.seed import seed_database
from backend.services.incident_service import serialize_incident, _rel_time
from backend.routes import health, dashboard, incidents, memory, runbooks, analytics, demo, assistant

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("resolve.iq")

STATIC_DIR = Path(__file__).resolve().parent / "static"

# Map Stitch relative HTML routes directly to the untouched Stitch code.html files
STITCH_PAGE_MAP = {
    "/landing/LandingPage.html": BASE_DIR / "landing_page" / "code.html",
    "/login/LoginDemoAccess.html": BASE_DIR / "login_demo_access" / "code.html",
    "/dashboard/MainDashboard.html": BASE_DIR / "main_dashboard" / "code.html",
    "/incidents/IncidentManagement.html": BASE_DIR / "incident_management" / "code.html",
    "/investigate-new/NewIncidentInvestigation.html": BASE_DIR / "new_incident_investigation" / "code.html",
    "/investigation-workspace/AIInvestigationWorkspace.html": BASE_DIR / "ai_investigation_workspace" / "code.html",
    "/memory-center/HindsightMemoryCenter.html": BASE_DIR / "hindsight_memory_center" / "code.html",
    "/runbooks/RunbooksLibrary.html": BASE_DIR / "runbooks_resolution_library" / "code.html",
    "/history/IncidentHistory.html": BASE_DIR / "incident_history" / "code.html",
    "/analytics/AnalyticsInsights.html": BASE_DIR / "analytics_learning_insights" / "code.html",
    "/settings/Settings.html": BASE_DIR / "settings" / "code.html",
    "/ai-assistant/AIAssistant.html": BASE_DIR / "ai_assistant" / "code.html",
}


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    summary = seed_database(retain_in_hindsight=True)
    logger.info("resolve.iq AI initialized: %s", summary)
    yield


settings = get_settings()
app = FastAPI(
    title="resolve.iq AI — Think Faster. Resolve Smarter.",
    description="FastAPI + Groq + Hindsight persistent memory backend for resolve.iq AI.",
    version="2.0.0",
    lifespan=lifespan,
)

origins = [o.strip() for o in settings.cors_origins.split(",")] if settings.cors_origins else ["*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount shared static JS client
STATIC_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

# Include API routers
app.include_router(health.router)
app.include_router(dashboard.router)
app.include_router(incidents.router)
app.include_router(memory.router)
app.include_router(runbooks.router)
app.include_router(analytics.router)
app.include_router(demo.router)
app.include_router(assistant.router)


@app.post("/api/auth/login", tags=["auth"])
@app.post("/api/auth/demo", tags=["auth"])
def demo_auth(payload: Optional[DemoAuthRequest] = None):
    email = (payload.email if payload and payload.email else "arjun.mehta@resolveiq.ai")
    return {
        "authenticated": True,
        "mode": "hackathon_demo",
        "user": {
            "name": "Arjun Mehta",
            "initials": "AM",
            "role": "Principal SRE",
            "email": email,
        },
    }


@app.get("/api/history", tags=["history"])
def incident_history(q: Optional[str] = Query(default=None), db: Session = Depends(get_db)):
    query = db.query(Incident).filter(Incident.status == "Resolved")
    if q:
        like = f"%{q.strip()}%"
        query = query.filter(
            (Incident.id.ilike(like))
            | (Incident.title.ilike(like))
            | (Incident.service.ilike(like))
            | (Incident.category.ilike(like))
        )
    rows = query.order_by(Incident.resolved_at.desc(), Incident.created_at.desc()).all()
    history_items = []
    for inc in rows:
        data = serialize_incident(db, inc, include_details=True)
        related = [
            r.id
            for r in db.query(Incident)
            .filter(Incident.service == inc.service, Incident.id != inc.id)
            .limit(3)
            .all()
        ]
        data["related_incidents"] = related
        history_items.append(data)
    return {"history": history_items, "total": len(history_items)}


@app.get("/api/search", tags=["search"])
def global_search(q: str = Query(default=""), db: Session = Depends(get_db)):
    term = q.strip()
    if not term:
        return {"incidents": [], "memories": []}
    like = f"%{term}%"
    incs = (
        db.query(Incident)
        .filter((Incident.id.ilike(like)) | (Incident.title.ilike(like)) | (Incident.service.ilike(like)))
        .limit(5)
        .all()
    )
    mems = (
        db.query(MemoryOperation)
        .filter(
            MemoryOperation.operation_type == "retain",
            (MemoryOperation.incident_id.ilike(like))
            | (MemoryOperation.root_cause.ilike(like))
            | (MemoryOperation.service.ilike(like)),
        )
        .limit(5)
        .all()
    )
    return {
        "incidents": [{"id": i.id, "title": i.title, "service": i.service, "severity": i.severity} for i in incs],
        "memories": [
            {"memory_code": m.memory_code, "incident_id": m.incident_id, "service": m.service, "root_cause": m.root_cause}
            for m in mems
        ],
    }


def _render_stitch_html(file_path: Path) -> HTMLResponse:
    html = file_path.read_text(encoding="utf-8")
    # Inject our Liquid Glass theme stylesheet & API hydration script if not already present
    if "/static/app.js" not in html:
        injection = '<script src="/static/app.js" defer></script>\n</body>'
        if "</body>" in html:
            html = html.replace("</body>", injection, 1)
        else:
            html += f"\n{injection}"
    return HTMLResponse(content=html)


@app.get("/", include_in_schema=False)
def root_redirect():
    return RedirectResponse(url="/landing/LandingPage.html")


@app.get("/landing/LandingPage.html", include_in_schema=False)
@app.get("/LandingPage.html", include_in_schema=False)
def page_landing():
    return _render_stitch_html(STITCH_PAGE_MAP["/landing/LandingPage.html"])


@app.get("/login/LoginDemoAccess.html", include_in_schema=False)
def page_login():
    return _render_stitch_html(STITCH_PAGE_MAP["/login/LoginDemoAccess.html"])


@app.get("/dashboard/MainDashboard.html", include_in_schema=False)
def page_dashboard():
    return _render_stitch_html(STITCH_PAGE_MAP["/dashboard/MainDashboard.html"])


@app.get("/incidents/IncidentManagement.html", include_in_schema=False)
def page_incidents():
    return _render_stitch_html(STITCH_PAGE_MAP["/incidents/IncidentManagement.html"])


@app.get("/investigate-new/NewIncidentInvestigation.html", include_in_schema=False)
def page_new_investigation():
    return _render_stitch_html(STITCH_PAGE_MAP["/investigate-new/NewIncidentInvestigation.html"])


@app.get("/investigation-workspace/AIInvestigationWorkspace.html", include_in_schema=False)
def page_workspace():
    return _render_stitch_html(STITCH_PAGE_MAP["/investigation-workspace/AIInvestigationWorkspace.html"])


@app.get("/memory-center/HindsightMemoryCenter.html", include_in_schema=False)
def page_memory_center():
    return _render_stitch_html(STITCH_PAGE_MAP["/memory-center/HindsightMemoryCenter.html"])


@app.get("/runbooks/RunbooksLibrary.html", include_in_schema=False)
def page_runbooks():
    return _render_stitch_html(STITCH_PAGE_MAP["/runbooks/RunbooksLibrary.html"])


@app.get("/history/IncidentHistory.html", include_in_schema=False)
def page_history():
    return _render_stitch_html(STITCH_PAGE_MAP["/history/IncidentHistory.html"])


@app.get("/analytics/AnalyticsInsights.html", include_in_schema=False)
def page_analytics():
    return _render_stitch_html(STITCH_PAGE_MAP["/analytics/AnalyticsInsights.html"])


@app.get("/settings/Settings.html", include_in_schema=False)
def page_settings():
    return _render_stitch_html(STITCH_PAGE_MAP["/settings/Settings.html"])


@app.get("/ai-assistant", include_in_schema=False)
@app.get("/ai-assistant/AIAssistant.html", include_in_schema=False)
def page_ai_assistant():
    return _render_stitch_html(STITCH_PAGE_MAP["/ai-assistant/AIAssistant.html"])
