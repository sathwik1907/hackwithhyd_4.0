from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.schemas import IncidentCreate, IncidentUpdate, AnalyzeRequest, ResolveRequest
from backend.services import incident_service, investigation_service, memory_learning_service

router = APIRouter(prefix="/api/incidents", tags=["incidents"])


@router.post("", status_code=status.HTTP_201_CREATED)
def create_incident(payload: IncidentCreate, db: Session = Depends(get_db)):
    return incident_service.create_incident(db, payload)


@router.get("")
def list_incidents(
    q: Optional[str] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    service: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    environment: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
):
    items = incident_service.list_incidents(
        db,
        q=q,
        severity=severity,
        service=service,
        status=status_filter,
        environment=environment,
        limit=limit,
    )
    return {"incidents": items, "total": len(items)}


@router.get("/{incident_id}")
def get_incident(incident_id: str, db: Session = Depends(get_db)):
    item = incident_service.get_incident_detail(db, incident_id)
    if not item:
        raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")
    return item


@router.patch("/{incident_id}")
def update_incident(incident_id: str, payload: IncidentUpdate, db: Session = Depends(get_db)):
    item = incident_service.update_incident(db, incident_id, payload)
    if not item:
        raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")
    return item


@router.post("/{incident_id}/analyze")
def analyze_incident(
    incident_id: str,
    payload: Optional[AnalyzeRequest] = None,
    db: Session = Depends(get_db),
):
    req = payload or AnalyzeRequest()
    result = investigation_service.run_investigation_pipeline(
        db,
        incident_id=incident_id,
        use_hindsight=req.use_hindsight,
        additional_context=req.additional_context,
    )
    if not result:
        raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")
    return result


@router.post("/{incident_id}/resolve")
def resolve_incident(
    incident_id: str,
    payload: ResolveRequest,
    db: Session = Depends(get_db),
):
    result = memory_learning_service.resolve_and_learn(db, incident_id=incident_id, payload=payload)
    if not result:
        raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")
    return result
