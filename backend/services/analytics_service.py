from collections import Counter
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from backend.models import Incident, Investigation, Resolution, Runbook, ActivityLog, MemoryOperation
from backend.services.hindsight_service import hindsight_service
from backend.services.ai_service import ai_service
from backend.services.incident_service import _dt_iso, _rel_time, serialize_incident


def get_dashboard_stats(db: Session, environment: Optional[str] = None) -> Dict[str, Any]:
    inc_q = db.query(Incident)
    if environment and environment.lower() != "all":
        inc_q = inc_q.filter(Incident.environment == environment)
    incidents = inc_q.all()

    active = [i for i in incidents if i.status != "Resolved"]
    resolved = [i for i in incidents if i.status == "Resolved"]
    critical_active = sum(1 for i in active if i.severity == "Critical")
    high_active = sum(1 for i in active if i.severity == "High")

    mttrs = [i.mttr_minutes for i in resolved if i.mttr_minutes is not None]
    avg_mttr_min = round(sum(mttrs) / len(mttrs), 1) if mttrs else 0.0
    mttr_mins_int = int(avg_mttr_min)
    mttr_secs_int = int(round((avg_mttr_min - mttr_mins_int) * 60))

    total_retains = db.query(MemoryOperation).filter(MemoryOperation.operation_type == "retain", MemoryOperation.success == True).count()
    total_recalls = db.query(MemoryOperation).filter(MemoryOperation.operation_type == "recall", MemoryOperation.success == True).count()
    recalled_hits = (
        db.query(MemoryOperation)
        .filter(MemoryOperation.operation_type == "recall", MemoryOperation.results_count > 0)
        .count()
    )
    recall_rate = round((recalled_hits / total_recalls) * 100, 1) if total_recalls else 0.0

    ai_assisted = (
        db.query(Investigation)
        .join(Incident, Investigation.incident_id == Incident.id)
        .filter(Incident.status == "Resolved")
        .distinct(Investigation.incident_id)
        .count()
    )
    ai_assisted_pct = round((ai_assisted / len(resolved)) * 100) if resolved else 0

    # Latest active or most recent investigation insight
    latest_inv = db.query(Investigation).order_by(Investigation.created_at.desc()).first()
    latest_inc = (
        db.query(Incident).filter(Incident.id == latest_inv.incident_id).first()
        if latest_inv
        else None
    )

    last_mem = (
        db.query(MemoryOperation)
        .filter(MemoryOperation.operation_type == "retain", MemoryOperation.success == True)
        .order_by(MemoryOperation.created_at.desc())
        .first()
    )

    return {
        "active_incidents": len(active),
        "critical_active": critical_active,
        "high_active": high_active,
        "resolved_incidents": len(resolved),
        "ai_assisted_pct": ai_assisted_pct,
        "avg_mttr_minutes": avg_mttr_min,
        "avg_mttr_formatted": f"{mttr_mins_int}m {mttr_secs_int:02d}s" if resolved else "N/A",
        "memories_stored": total_retains,
        "memories_recalled": total_recalls,
        "recall_hit_rate_pct": recall_rate,
        "last_memory_update": (
            f"{_rel_time(last_mem.created_at)} ({last_mem.incident_id})" if last_mem else "No memories stored yet"
        ),
        "latest_insight": {
            "incident_id": latest_inc.id if latest_inc else None,
            "incident_title": latest_inc.title if latest_inc else None,
            "primary_root_cause": latest_inv.primary_root_cause if latest_inv else None,
            "immediate_mitigation": latest_inv.immediate_mitigation if latest_inv else None,
            "hindsight_used": latest_inv.hindsight_used if latest_inv else False,
        },
        "health": {
            "groq": ai_service.check_connection().get("connected", False),
            "hindsight": hindsight_service.check_connection().get("connected", False),
        },
    }


def get_dashboard_activity(db: Session, limit: int = 12) -> List[Dict[str, Any]]:
    logs = db.query(ActivityLog).order_by(ActivityLog.created_at.desc()).limit(limit).all()
    return [
        {
            "id": log.id,
            "incident_id": log.incident_id,
            "event_type": log.event_type,
            "title": log.title,
            "detail": log.detail,
            "severity": log.severity,
            "created_at": _dt_iso(log.created_at),
            "created_relative": _rel_time(log.created_at),
        }
        for log in logs
    ]


def get_dashboard_services(db: Session, environment: Optional[str] = None) -> List[Dict[str, Any]]:
    q = db.query(Incident)
    if environment and environment.lower() != "all":
        q = q.filter(Incident.environment == environment)
    incidents = q.all()

    by_svc: Dict[str, List[Incident]] = {}
    for inc in incidents:
        by_svc.setdefault(inc.service, []).append(inc)

    services_out = []
    for svc, items in sorted(by_svc.items()):
        open_items = [i for i in items if i.status != "Resolved"]
        if any(i.severity == "Critical" for i in open_items):
            health = "Critical"
        elif open_items:
            health = "Degraded"
        else:
            health = "Healthy"
        services_out.append({
            "service": svc,
            "health": health,
            "open_incidents": len(open_items),
            "total_incidents": len(items),
        })
    return services_out


def get_analytics_overview(db: Session) -> Dict[str, Any]:
    incidents = db.query(Incident).all()
    resolutions = db.query(Resolution).all()
    retains = db.query(MemoryOperation).filter(MemoryOperation.operation_type == "retain", MemoryOperation.success == True).count()
    recalls = db.query(MemoryOperation).filter(MemoryOperation.operation_type == "recall", MemoryOperation.success == True).count()

    resolved_count = sum(1 for i in incidents if i.status == "Resolved")
    successful_res = sum(1 for r in resolutions if r.success)
    failed_res = sum(1 for r in resolutions if not r.success)
    effectiveness = round((successful_res / len(resolutions)) * 100, 1) if resolutions else 0.0

    mttrs = [i.mttr_minutes for i in incidents if i.mttr_minutes is not None]
    avg_mttr = round(sum(mttrs) / len(mttrs), 1) if mttrs else 0.0

    return {
        "total_incidents": len(incidents),
        "resolved_incidents": resolved_count,
        "incidents_learned": retains,
        "successful_fixes_remembered": successful_res,
        "failed_fixes_remembered": failed_res,
        "historical_recalls": recalls,
        "resolution_effectiveness_pct": effectiveness,
        "avg_mttr_minutes": avg_mttr,
    }


def get_incidents_over_time(db: Session) -> Dict[str, Any]:
    incidents = db.query(Incident).order_by(Incident.created_at.asc()).all()
    # Group sequentially into buckets or by incident sequence for trend visibility
    points = []
    for idx, inc in enumerate(incidents, start=1):
        points.append({
            "label": inc.id,
            "index": idx,
            "mttr_minutes": inc.mttr_minutes or 0.0,
            "severity": inc.severity,
            "status": inc.status,
            "is_synthetic": inc.is_synthetic,
        })
    return {"series": points}


def get_severity_distribution(db: Session) -> Dict[str, Any]:
    incidents = db.query(Incident).all()
    counts = Counter(i.severity for i in incidents)
    return {
        "distribution": [
            {"severity": sev, "count": counts.get(sev, 0)}
            for sev in ["Critical", "High", "Medium", "Low"]
        ]
    }


def get_root_causes_breakdown(db: Session) -> Dict[str, Any]:
    incidents = db.query(Incident).all()
    total = len(incidents) or 1
    counts = Counter((i.service, i.category) for i in incidents)
    breakdown = []
    for (service, category), count in counts.most_common(6):
        breakdown.append({
            "service": service,
            "category": category,
            "count": count,
            "percentage": round((count / total) * 100),
        })
    return {"root_causes": breakdown}


def get_resolution_performance(db: Session) -> Dict[str, Any]:
    resolutions = db.query(Resolution).all()
    invs = db.query(Investigation).all()
    with_hindsight = [i for i in invs if i.hindsight_used]
    without_hindsight = [i for i in invs if not i.hindsight_used]
    return {
        "total_resolutions": len(resolutions),
        "successful_resolutions": sum(1 for r in resolutions if r.success),
        "failed_resolutions": sum(1 for r in resolutions if not r.success),
        "hindsight_retained_count": sum(1 for r in resolutions if r.hindsight_retained),
        "investigations_with_hindsight": len(with_hindsight),
        "investigations_without_hindsight": len(without_hindsight),
    }


def get_learning_progress(db: Session) -> Dict[str, Any]:
    retains = db.query(MemoryOperation).filter(MemoryOperation.operation_type == "retain", MemoryOperation.success == True).count()
    recalls = db.query(MemoryOperation).filter(MemoryOperation.operation_type == "recall", MemoryOperation.success == True).count()
    hits = db.query(MemoryOperation).filter(MemoryOperation.operation_type == "recall", MemoryOperation.results_count > 0).count()
    hit_pct = round((hits / recalls) * 100) if recalls else 0
    return {
        "memories_retained": retains,
        "recall_operations": recalls,
        "recall_hits": hits,
        "current_recall_accuracy_pct": hit_pct,
        "milestones": [
            {"label": "Cold Start Baseline", "pct": 0 if retains == 0 else min(100, 40)},
            {"label": f"Seeded Knowledge ({min(retains, 8)} incidents)", "pct": min(100, retains * 9) if retains else 0},
            {"label": f"Current ({retains} Memories Retained)", "pct": hit_pct},
        ],
    }
