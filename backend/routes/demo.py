from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import Incident
from backend.schemas import DemoComparisonRequest
from backend.services.ai_service import ai_service
from backend.services.hindsight_service import hindsight_service

router = APIRouter(prefix="/api/demo", tags=["demo"])


@router.post("/memory-comparison")
def memory_comparison(payload: DemoComparisonRequest, db: Session = Depends(get_db)):
    if payload.incident_id:
        inc = db.query(Incident).filter(Incident.id == payload.incident_id).first()
        if not inc:
            raise HTTPException(status_code=404, detail=f"Incident {payload.incident_id} not found")
        inc_dict = {
            "id": inc.id,
            "title": inc.title,
            "service": inc.service,
            "environment": inc.environment,
            "severity": inc.severity,
            "description": inc.description,
            "error_logs": inc.error_logs,
        }
    else:
        inc_dict = {
            "id": "DEMO-PREVIEW",
            "title": payload.title or "Database Connection Timeout in Production Checkout",
            "service": payload.service or "PostgreSQL",
            "environment": payload.environment or "Production",
            "severity": payload.severity or "Critical",
            "description": payload.description or "Production checkout queries timing out with 504 errors during traffic burst.",
            "error_logs": payload.error_logs or (
                "ERROR: Connection timeout\nService: PostgreSQL\n"
                "Connection pool exhausted (100/100 active)\nFailed to acquire database connection"
            ),
        }

    # 1. WITHOUT HINDSIGHT: Groq alone, zero historical context
    without_hindsight = ai_service.stateless_baseline_diagnosis(inc_dict)

    # 2. WITH HINDSIGHT: Recall from persistent memory bank + Reflect + Context-aware Groq diagnosis
    query = f"{inc_dict['service']} {inc_dict['title']} {(inc_dict['error_logs'] or '')[:250]}"
    recall_resp = hindsight_service.recall_memories(
        db=db,
        query=query,
        incident_id=inc_dict["id"] if inc_dict["id"] != "DEMO-PREVIEW" else None,
        service=inc_dict["service"],
        max_tokens=2048,
        record_operation=True,
    )
    recalled = recall_resp.get("results", [])
    hindsight_available = recall_resp.get("source") == "hindsight" and not recall_resp.get("error")

    reflect_summary = ""
    if hindsight_available and recalled:
        reflect_resp = hindsight_service.reflect_memories(
            db=db,
            query=f"Summarize proven fixes and failed fixes relevant to {inc_dict['service']} {inc_dict['title']}",
            context=inc_dict["description"],
            service=inc_dict["service"],
        )
        reflect_summary = reflect_resp.get("text", "")

    triage_stub = {
        "probable_root_cause": without_hindsight.get("suspected_root_cause", ""),
        "alternative_causes": [],
        "symptoms": [inc_dict["title"]],
    }
    with_hindsight = ai_service.context_aware_diagnosis(
        incident=inc_dict,
        triage=triage_stub,
        recalled_memories=recalled,
        reflect_summary=reflect_summary,
    )

    previous_successful = [m for m in recalled if m.get("outcome") == "Succeeded"]
    previous_failed = [m for m in recalled if m.get("outcome") == "Failed"]

    return {
        "incident": {
            "id": inc_dict["id"],
            "title": inc_dict["title"],
            "service": inc_dict["service"],
            "environment": inc_dict["environment"],
        },
        "memory_utilization_status": (
            "hindsight_connected"
            if hindsight_available
            else f"fallback_demonstration ({recall_resp.get('error') or 'Hindsight unavailable'})"
        ),
        "is_fallback_demonstration": not hindsight_available,
        "without_hindsight": without_hindsight,
        "with_hindsight": {
            "primary_root_cause": with_hindsight.get("primary_root_cause"),
            "confidence": with_hindsight.get("confidence"),
            "supporting_evidence": with_hindsight.get("supporting_evidence"),
            "recommended_steps": with_hindsight.get("recommended_steps", []),
            "historical_matches": with_hindsight.get("historical_matches", []),
            "prior_successful_resolutions": with_hindsight.get("prior_successful_resolutions", []),
            "prior_unsuccessful_resolutions": with_hindsight.get("prior_unsuccessful_resolutions", []),
            "hindsight_reflect_summary": reflect_summary,
            "model_used": with_hindsight.get("model_used"),
        },
        "recalled_memories": recalled,
        "previous_successful_fixes": previous_successful,
        "previous_failed_fixes": previous_failed,
        "comparison_summary": {
            "memories_retrieved_count": len(recalled),
            "root_cause_without_memory": without_hindsight.get("suspected_root_cause"),
            "root_cause_with_memory": with_hindsight.get("primary_root_cause"),
            "historical_matches_cited": [m.get("incident_id") for m in with_hindsight.get("historical_matches", [])],
        },
    }
