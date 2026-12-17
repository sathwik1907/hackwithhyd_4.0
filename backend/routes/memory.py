from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import Incident, MemoryOperation, Resolution
from backend.services.hindsight_service import hindsight_service
from backend.services.incident_service import _dt_iso, _rel_time

router = APIRouter(prefix="/api/memory", tags=["memory"])


@router.get("/connection")
def memory_connection():
    return hindsight_service.check_connection()


@router.get("/stats")
def memory_stats(db: Session = Depends(get_db)):
    conn = hindsight_service.check_connection()
    retained_ops = (
        db.query(MemoryOperation)
        .filter(MemoryOperation.operation_type == "retain", MemoryOperation.success == True)
        .all()
    )
    recall_ops = (
        db.query(MemoryOperation)
        .filter(MemoryOperation.operation_type == "recall", MemoryOperation.success == True)
        .all()
    )
    successful_resolutions = db.query(Resolution).filter(Resolution.success == True).count()
    failed_resolutions = db.query(Resolution).filter(Resolution.success == False).count()
    unique_incidents = len({op.incident_id for op in retained_ops if op.incident_id})

    return {
        "bank_id": conn.get("bank_id"),
        "connected": conn.get("connected"),
        "hindsight_total_memories": conn.get("total_memories"),
        "retained_memories_count": len(retained_ops),
        "incidents_remembered": unique_incidents,
        "successful_resolutions": successful_resolutions,
        "failed_resolutions": failed_resolutions,
        "recall_operations_count": len(recall_ops),
        "source": "hindsight_api_and_operation_log",
        "error": conn.get("error"),
    }


@router.get("/search")
def memory_search(
    q: str = Query(default="", description="Search query for Hindsight memory recall"),
    limit: int = Query(default=15, ge=1, le=50),
    db: Session = Depends(get_db),
):
    query_text = q.strip()
    if not query_text:
        # Return recent memories from Hindsight list_memories + local operation records
        listed = hindsight_service.list_bank_memories(limit=limit)
        ops = (
            db.query(MemoryOperation)
            .filter(MemoryOperation.operation_type == "retain", MemoryOperation.success == True)
            .order_by(MemoryOperation.created_at.desc())
            .limit(limit)
            .all()
        )
        records = [
            {
                "memory_code": op.memory_code,
                "incident_id": op.incident_id,
                "service": op.service,
                "root_cause": op.root_cause,
                "resolution": op.resolution,
                "outcome": op.outcome,
                "is_synthetic": op.is_synthetic,
                "stored_relative": _rel_time(op.created_at),
                "source": op.source,
            }
            for op in ops
        ]
        return {
            "query": "",
            "results": records,
            "hindsight_bank_items": listed.get("items", []),
            "source": "hindsight_bank" if not listed.get("error") else "operation_log",
            "error": listed.get("error"),
        }

    recall_resp = hindsight_service.recall_memories(
        db=db,
        query=query_text,
        max_tokens=3072,
        record_operation=True,
    )
    results = recall_resp.get("results", [])[:limit]
    return {
        "query": query_text,
        "results": results,
        "total": len(results),
        "source": recall_resp.get("source"),
        "latency_ms": recall_resp.get("latency_ms"),
        "error": recall_resp.get("error"),
    }


@router.get("/activity")
def memory_activity(
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    ops = db.query(MemoryOperation).order_by(MemoryOperation.created_at.desc()).limit(limit).all()
    return {
        "operations": [
            {
                "id": op.id,
                "memory_code": op.memory_code,
                "operation_type": op.operation_type,
                "incident_id": op.incident_id,
                "service": op.service,
                "query_or_summary": op.query_or_summary,
                "root_cause": op.root_cause,
                "resolution": op.resolution,
                "outcome": op.outcome,
                "results_count": op.results_count,
                "success": op.success,
                "source": op.source,
                "latency_ms": op.latency_ms,
                "error_message": op.error_message,
                "is_synthetic": op.is_synthetic,
                "created_at": _dt_iso(op.created_at),
                "created_relative": _rel_time(op.created_at),
            }
            for op in ops
        ]
    }


@router.get("/recall/{incident_id}")
def memory_recall_for_incident(incident_id: str, db: Session = Depends(get_db)):
    inc = db.query(Incident).filter(Incident.id == incident_id).first()
    if not inc:
        raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")
    query = f"{inc.service} {inc.title} {inc.description} {(inc.error_logs or '')[:300]}"
    recall_resp = hindsight_service.recall_memories(
        db=db,
        query=query,
        incident_id=inc.id,
        service=inc.service,
        record_operation=True,
    )
    return {
        "incident_id": inc.id,
        "query": query[:250],
        "matches": recall_resp.get("results", []),
        "source": recall_resp.get("source"),
        "latency_ms": recall_resp.get("latency_ms"),
        "error": recall_resp.get("error"),
    }
