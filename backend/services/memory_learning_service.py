import json
from datetime import datetime, timezone
from typing import Any, Dict, Optional
from sqlalchemy.orm import Session

from backend.models import Incident, Investigation, Resolution, Runbook, ActivityLog
from backend.schemas import ResolveRequest
from backend.services.hindsight_service import hindsight_service
from backend.services.incident_service import serialize_resolution


def resolve_and_learn(db: Session, incident_id: str, payload: ResolveRequest) -> Optional[Dict[str, Any]]:
    inc = db.query(Incident).filter(Incident.id == incident_id).first()
    if not inc:
        return None

    latest_inv = (
        db.query(Investigation)
        .filter(Investigation.incident_id == inc.id)
        .order_by(Investigation.created_at.desc(), Investigation.id.desc())
        .first()
    )

    actual_root_cause = (
        payload.actual_root_cause.strip()
        or (latest_inv.primary_root_cause if latest_inv else "")
        or f"Issue in {inc.service}"
    )
    recommended_resolution = payload.recommended_resolution.strip()
    if not recommended_resolution and latest_inv:
        steps = json.loads(latest_inv.recommended_steps_json or "[]")
        recommended_resolution = "; ".join(
            f"{s.get('title', '')}: {s.get('description', '')}" for s in steps[:3]
        )

    actual_resolution = (
        payload.actual_resolution.strip()
        or payload.engineer_feedback.strip()
        or recommended_resolution
        or "Applied verified remediation steps."
    )

    # Retain in Hindsight persistent memory bank
    retain_result = {"retained": False, "operation_id": None, "memory_code": None, "error": None}
    if payload.store_in_memory:
        retain_result = hindsight_service.retain_incident_memory(
            db=db,
            incident_id=inc.id,
            title=inc.title,
            service=inc.service,
            environment=inc.environment,
            error_logs=inc.error_logs,
            actual_root_cause=actual_root_cause,
            recommended_resolution=recommended_resolution,
            actual_resolution=actual_resolution,
            success=payload.success,
            engineer_feedback=payload.engineer_feedback,
            lessons_learned=payload.lessons_learned,
            is_synthetic=inc.is_synthetic,
        )

    res = Resolution(
        incident_id=inc.id,
        actual_root_cause=actual_root_cause,
        recommended_resolution=recommended_resolution,
        actual_resolution=actual_resolution,
        success=payload.success,
        engineer_feedback=payload.engineer_feedback,
        lessons_learned=payload.lessons_learned,
        hindsight_retained=bool(retain_result.get("retained", False)),
        hindsight_operation_id=retain_result.get("operation_id"),
        hindsight_error=retain_result.get("error"),
    )
    db.add(res)

    now = datetime.now(timezone.utc)
    if payload.success:
        inc.status = "Resolved"
        inc.resolved_at = now
        if inc.created_at:
            created = inc.created_at if inc.created_at.tzinfo else inc.created_at.replace(tzinfo=timezone.utc)
            inc.mttr_minutes = round(max(1.0, (now - created).total_seconds() / 60.0), 1)
    else:
        inc.status = "Investigating"

    # Promote successful real resolutions to AI-Generated Runbook if none matches title
    if payload.success:
        existing_rb = (
            db.query(Runbook)
            .filter(Runbook.service == inc.service, Runbook.title == f"{inc.title} Recovery")
            .first()
        )
        if not existing_rb:
            rb_count = db.query(Runbook).count()
            cmd = ""
            if latest_inv:
                for st in json.loads(latest_inv.recommended_steps_json or "[]"):
                    if st.get("command"):
                        cmd = st["command"]
                        break
            db.add(
                Runbook(
                    id=f"RB-{rb_count + 1:03d}",
                    title=f"{inc.title} Recovery",
                    service=inc.service,
                    source="AI",
                    success_rate=95,
                    usage_count=1,
                    last_used="Just now",
                    problem=inc.description or inc.title,
                    root_cause=actual_root_cause,
                    command=cmd or actual_resolution[:220],
                    validation=(latest_inv.verification_instructions if latest_inv else "Verify service metrics normalize."),
                    destructive=True,
                    is_synthetic=False,
                )
            )
        else:
            existing_rb.usage_count += 1
            existing_rb.last_used = "Just now"

    db.add(
        ActivityLog(
            incident_id=inc.id,
            event_type="resolution_recorded",
            title=f"{inc.id}: Resolution marked {'Successful' if payload.success else 'Failed'}",
            detail=(
                f"Hindsight memory {'retained (' + str(retain_result.get('memory_code')) + ')' if retain_result.get('retained') else 'not stored: ' + str(retain_result.get('error'))}."
            ),
            severity="success" if payload.success else "warning",
        )
    )

    db.commit()
    db.refresh(res)

    out = serialize_resolution(res)
    out["hindsight_result"] = retain_result
    out["incident_status"] = inc.status
    return out
