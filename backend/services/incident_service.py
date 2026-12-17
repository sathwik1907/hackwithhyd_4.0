import json
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from backend.models import Incident, Investigation, Resolution, ActivityLog
from backend.schemas import IncidentCreate, IncidentUpdate


def _dt_iso(dt: Optional[datetime]) -> Optional[str]:
    if not dt:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


def _rel_time(dt: Optional[datetime]) -> str:
    if not dt:
        return "just now"
    now = datetime.now(timezone.utc)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    secs = max(0, int((now - dt).total_seconds()))
    if secs < 60:
        return f"{secs}s ago"
    mins = secs // 60
    if mins < 60:
        return f"{mins}m ago"
    hrs = mins // 60
    if hrs < 24:
        return f"{hrs}h ago"
    days = hrs // 24
    return f"{days}d ago"


def serialize_investigation(inv: Optional[Investigation]) -> Optional[Dict[str, Any]]:
    if not inv:
        return None
    return {
        "id": inv.id,
        "incident_id": inv.incident_id,
        "incident_summary": inv.incident_summary,
        "stages": json.loads(inv.stages_json or "[]"),
        "primary_root_cause": inv.primary_root_cause,
        "supporting_evidence": inv.supporting_evidence,
        "alternative_causes": json.loads(inv.alternative_causes_json or "[]"),
        "confidence": inv.confidence,
        "immediate_mitigation": inv.immediate_mitigation,
        "recommended_steps": json.loads(inv.recommended_steps_json or "[]"),
        "verification_instructions": inv.verification_instructions,
        "prevention_recommendations": inv.prevention_recommendations,
        "historical_matches": json.loads(inv.historical_matches_json or "[]"),
        "prior_successful_resolutions": json.loads(inv.prior_successful_resolutions_json or "[]"),
        "prior_unsuccessful_resolutions": json.loads(inv.prior_unsuccessful_resolutions_json or "[]"),
        "hindsight_used": inv.hindsight_used,
        "hindsight_reflect_summary": inv.hindsight_reflect_summary,
        "model_used": inv.model_used,
        "created_at": _dt_iso(inv.created_at),
    }


def serialize_resolution(res: Optional[Resolution]) -> Optional[Dict[str, Any]]:
    if not res:
        return None
    return {
        "id": res.id,
        "incident_id": res.incident_id,
        "actual_root_cause": res.actual_root_cause,
        "recommended_resolution": res.recommended_resolution,
        "actual_resolution": res.actual_resolution,
        "success": res.success,
        "engineer_feedback": res.engineer_feedback,
        "lessons_learned": res.lessons_learned,
        "hindsight_retained": res.hindsight_retained,
        "hindsight_operation_id": res.hindsight_operation_id,
        "hindsight_error": res.hindsight_error,
        "created_at": _dt_iso(res.created_at),
    }


def serialize_incident(db: Session, inc: Incident, include_details: bool = False) -> Dict[str, Any]:
    latest_inv = (
        db.query(Investigation)
        .filter(Investigation.incident_id == inc.id)
        .order_by(Investigation.created_at.desc(), Investigation.id.desc())
        .first()
    )
    latest_res = (
        db.query(Resolution)
        .filter(Resolution.incident_id == inc.id)
        .order_by(Resolution.created_at.desc(), Resolution.id.desc())
        .first()
    )
    data = {
        "id": inc.id,
        "title": inc.title,
        "description": inc.description,
        "service": inc.service,
        "environment": inc.environment,
        "severity": inc.severity,
        "status": inc.status,
        "error_logs": inc.error_logs,
        "assigned_to": inc.assigned_to,
        "category": inc.category,
        "mttr_minutes": inc.mttr_minutes,
        "is_synthetic": inc.is_synthetic,
        "created_at": _dt_iso(inc.created_at),
        "created_relative": _rel_time(inc.created_at),
        "resolved_at": _dt_iso(inc.resolved_at),
        "has_investigation": latest_inv is not None,
        "has_resolution": latest_res is not None,
    }
    if include_details:
        data["latest_investigation"] = serialize_investigation(latest_inv)
        data["latest_resolution"] = serialize_resolution(latest_res)
    return data


def _next_incident_id(db: Session) -> str:
    year = datetime.now(timezone.utc).year
    existing = db.query(Incident.id).all()
    max_num = 0
    prefix = f"INC-{year}-"
    for (inc_id,) in existing:
        if inc_id.startswith(prefix):
            try:
                num = int(inc_id.replace(prefix, ""))
                if num > max_num:
                    max_num = num
            except ValueError:
                pass
    return f"{prefix}{max_num + 1:03d}"


def create_incident(db: Session, payload: IncidentCreate) -> Dict[str, Any]:
    # Double-submit guard: return existing incident if exact same payload submitted within 15 seconds
    cutoff = datetime.now(timezone.utc) - timedelta(seconds=15)
    recent = (
        db.query(Incident)
        .filter(
            Incident.title == payload.title.strip(),
            Incident.service == payload.service.strip(),
            Incident.error_logs == payload.error_logs,
        )
        .order_by(Incident.created_at.desc())
        .first()
    )
    if recent and recent.created_at:
        created = recent.created_at
        if created.tzinfo is None:
            created = created.replace(tzinfo=timezone.utc)
        if created >= cutoff:
            result = serialize_incident(db, recent, include_details=True)
            result["deduplicated"] = True
            return result

    inc_id = _next_incident_id(db)
    inc = Incident(
        id=inc_id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        service=payload.service.strip(),
        environment=payload.environment.strip() or "Production",
        severity=payload.severity.strip() or "High",
        status="Investigating",
        error_logs=payload.error_logs,
        assigned_to=payload.assigned_to.strip() or "Arjun Mehta",
        category=f"{payload.service.strip()} / Triage",
        is_synthetic=False,
    )
    db.add(inc)
    db.add(
        ActivityLog(
            incident_id=inc_id,
            event_type="incident_created",
            title=f"{inc_id}: {inc.title}",
            detail=f"Reported on {inc.service} ({inc.environment}) with {inc.severity} severity.",
            severity="critical" if inc.severity == "Critical" else "warning",
        )
    )
    db.commit()
    db.refresh(inc)
    result = serialize_incident(db, inc, include_details=True)
    result["deduplicated"] = False
    return result


def list_incidents(
    db: Session,
    q: Optional[str] = None,
    severity: Optional[str] = None,
    service: Optional[str] = None,
    status: Optional[str] = None,
    environment: Optional[str] = None,
    limit: int = 100,
) -> List[Dict[str, Any]]:
    query = db.query(Incident)
    if severity and severity.lower() != "all":
        query = query.filter(Incident.severity == severity)
    if service and service.lower() != "all":
        query = query.filter(Incident.service.ilike(f"%{service}%"))
    if status and status.lower() != "all":
        query = query.filter(Incident.status == status)
    if environment and environment.lower() != "all":
        query = query.filter(Incident.environment == environment)
    if q:
        like = f"%{q.strip()}%"
        query = query.filter(
            (Incident.id.ilike(like))
            | (Incident.title.ilike(like))
            | (Incident.service.ilike(like))
            | (Incident.description.ilike(like))
        )
    rows = query.order_by(Incident.created_at.desc()).limit(limit).all()
    return [serialize_incident(db, row, include_details=False) for row in rows]


def get_incident_detail(db: Session, incident_id: str) -> Optional[Dict[str, Any]]:
    inc = db.query(Incident).filter(Incident.id == incident_id).first()
    if not inc:
        return None
    return serialize_incident(db, inc, include_details=True)


def update_incident(db: Session, incident_id: str, payload: IncidentUpdate) -> Optional[Dict[str, Any]]:
    inc = db.query(Incident).filter(Incident.id == incident_id).first()
    if not inc:
        return None

    if payload.status:
        inc.status = payload.status
        if payload.status == "Resolved" and not inc.resolved_at:
            inc.resolved_at = datetime.now(timezone.utc)
            if inc.created_at:
                created = inc.created_at if inc.created_at.tzinfo else inc.created_at.replace(tzinfo=timezone.utc)
                inc.mttr_minutes = round(max(1.0, (inc.resolved_at - created).total_seconds() / 60.0), 1)
    if payload.severity:
        inc.severity = payload.severity
    if payload.assigned_to:
        inc.assigned_to = payload.assigned_to

    if payload.step_index is not None and payload.step_completed is not None:
        latest_inv = (
            db.query(Investigation)
            .filter(Investigation.incident_id == inc.id)
            .order_by(Investigation.created_at.desc(), Investigation.id.desc())
            .first()
        )
        if latest_inv:
            steps = json.loads(latest_inv.recommended_steps_json or "[]")
            if 0 <= payload.step_index < len(steps):
                steps[payload.step_index]["completed"] = bool(payload.step_completed)
                latest_inv.recommended_steps_json = json.dumps(steps)

    if payload.notes:
        db.add(
            ActivityLog(
                incident_id=inc.id,
                event_type="incident_note",
                title=f"{inc.id}: Status updated to {inc.status}",
                detail=payload.notes.strip(),
                severity="info",
            )
        )

    db.commit()
    db.refresh(inc)
    return serialize_incident(db, inc, include_details=True)
