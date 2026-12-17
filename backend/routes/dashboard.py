from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.services import analytics_service

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("/stats")
def dashboard_stats(
    environment: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    return analytics_service.get_dashboard_stats(db, environment=environment)


@router.get("/activity")
def dashboard_activity(
    limit: int = Query(default=12, ge=1, le=50),
    db: Session = Depends(get_db),
):
    return {"activity": analytics_service.get_dashboard_activity(db, limit=limit)}


@router.get("/services")
def dashboard_services(
    environment: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    return {"services": analytics_service.get_dashboard_services(db, environment=environment)}
