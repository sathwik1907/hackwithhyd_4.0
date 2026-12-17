from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend.config import get_settings
from backend.database import get_db
from backend.services.ai_service import ai_service
from backend.services.hindsight_service import hindsight_service

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health")
def health_check(force: bool = False, db: Session = Depends(get_db)):
    settings = get_settings()
    sqlite_ok = False
    sqlite_error = None
    try:
        db.execute(text("SELECT 1"))
        sqlite_ok = True
    except Exception as exc:
        sqlite_error = str(exc)

    groq_status = ai_service.check_connection(force=force)
    hindsight_status = hindsight_service.check_connection()

    return {
        "status": "ok" if sqlite_ok else "degraded",
        "sqlite": {"connected": sqlite_ok, "error": sqlite_error},
        "groq": groq_status,
        "hindsight": hindsight_status,
        "config": {
            "groq_model": settings.groq_model,
            "hindsight_base_url": settings.hindsight_base_url,
            "hindsight_bank_id": settings.hindsight_bank_id,
            "api_base_url": f"http://localhost:{settings.app_port}/api",
        },
    }
