from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.services import analytics_service

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


@router.get("/overview")
def analytics_overview(db: Session = Depends(get_db)):
    return analytics_service.get_analytics_overview(db)


@router.get("/incidents-over-time")
def incidents_over_time(db: Session = Depends(get_db)):
    return analytics_service.get_incidents_over_time(db)


@router.get("/severity-distribution")
def severity_distribution(db: Session = Depends(get_db)):
    return analytics_service.get_severity_distribution(db)


@router.get("/root-causes")
def root_causes(db: Session = Depends(get_db)):
    return analytics_service.get_root_causes_breakdown(db)


@router.get("/resolution-performance")
def resolution_performance(db: Session = Depends(get_db)):
    return analytics_service.get_resolution_performance(db)


@router.get("/learning-progress")
def learning_progress(db: Session = Depends(get_db)):
    return analytics_service.get_learning_progress(db)
