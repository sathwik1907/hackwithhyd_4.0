from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import Runbook
from backend.schemas import RunbookCreate

router = APIRouter(prefix="/api/runbooks", tags=["runbooks"])


def _serialize_runbook(rb: Runbook):
    return {
        "id": rb.id,
        "title": rb.title,
        "service": rb.service,
        "source": rb.source,
        "success_rate": rb.success_rate,
        "usage_count": rb.usage_count,
        "last_used": rb.last_used,
        "problem": rb.problem,
        "root_cause": rb.root_cause,
        "command": rb.command,
        "validation": rb.validation,
        "destructive": rb.destructive,
        "is_synthetic": rb.is_synthetic,
    }


@router.get("")
def list_runbooks(
    q: Optional[str] = Query(default=None),
    service: Optional[str] = Query(default=None),
    source: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    query = db.query(Runbook)
    if service and service.lower() != "all":
        query = query.filter(Runbook.service.ilike(f"%{service}%"))
    if source and source.lower() != "all":
        query = query.filter(Runbook.source == source)
    if q:
        like = f"%{q.strip()}%"
        query = query.filter(
            (Runbook.title.ilike(like))
            | (Runbook.problem.ilike(like))
            | (Runbook.root_cause.ilike(like))
            | (Runbook.service.ilike(like))
        )
    rows = query.order_by(Runbook.usage_count.desc()).all()
    return {"runbooks": [_serialize_runbook(r) for r in rows]}


@router.get("/{runbook_id}")
def get_runbook(runbook_id: str, db: Session = Depends(get_db)):
    rb = db.query(Runbook).filter(Runbook.id == runbook_id).first()
    if not rb:
        raise HTTPException(status_code=404, detail=f"Runbook {runbook_id} not found")
    return _serialize_runbook(rb)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_runbook(payload: RunbookCreate, db: Session = Depends(get_db)):
    count = db.query(Runbook).count()
    rb = Runbook(
        id=f"RB-{count + 1:03d}",
        title=payload.title.strip(),
        service=payload.service.strip(),
        source=payload.source.strip() or "Verified",
        success_rate=95,
        usage_count=1,
        last_used="Just now",
        problem=payload.problem.strip(),
        root_cause=payload.root_cause.strip(),
        command=payload.command.strip(),
        validation=payload.validation.strip(),
        destructive=payload.destructive,
        is_synthetic=False,
    )
    db.add(rb)
    db.commit()
    db.refresh(rb)
    return _serialize_runbook(rb)
