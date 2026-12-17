import json
from typing import Any, Dict, Optional
from sqlalchemy.orm import Session

from backend.models import Incident, Investigation, ActivityLog
from backend.services.ai_service import ai_service
from backend.services.hindsight_service import hindsight_service
from backend.services.incident_service import serialize_investigation


def run_investigation_pipeline(
    db: Session,
    incident_id: str,
    use_hindsight: bool = True,
    additional_context: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    # STEP 1: Receive incident from SQLite
    inc = db.query(Incident).filter(Incident.id == incident_id).first()
    if not inc:
        return None

    inc_dict = {
        "id": inc.id,
        "title": inc.title,
        "description": inc.description,
        "service": inc.service,
        "environment": inc.environment,
        "severity": inc.severity,
        "error_logs": inc.error_logs,
    }

    # STEP 2: Analyze incoming incident & logs with Groq
    triage = ai_service.initial_triage(
        title=inc.title,
        service=inc.service,
        environment=inc.environment,
        severity=inc.severity,
        description=inc.description,
        error_logs=inc.error_logs,
    )

    # STEP 3: Recall historical knowledge from Hindsight persistent memory bank
    recalled_memories = []
    recall_meta = {"source": "skipped", "latency_ms": 0, "error": None}
    reflect_summary = ""

    if use_hindsight:
        search_query = (
            triage.get("hindsight_search_query")
            or f"{inc.service} {inc.title} {(inc.error_logs or '')[:250]}"
        )
        recall_resp = hindsight_service.recall_memories(
            db=db,
            query=search_query,
            incident_id=inc.id,
            service=inc.service,
            max_tokens=2048,
        )
        recalled_memories = recall_resp.get("results", [])
        recall_meta = {
            "source": recall_resp.get("source"),
            "latency_ms": recall_resp.get("latency_ms", 0),
            "error": recall_resp.get("error"),
        }

        if recalled_memories:
            reflect_resp = hindsight_service.reflect_memories(
                db=db,
                query=(
                    f"Based on past incidents for {inc.service} and symptoms '{inc.title}', "
                    "what root causes and resolutions succeeded, and which failed fixes should be avoided?"
                ),
                context=f"Investigating {inc.id}: {inc.description}",
                incident_id=inc.id,
                service=inc.service,
            )
            reflect_summary = reflect_resp.get("text", "")

    # STEP 4 & 5: Context-aware reasoning & structured resolution plan via Groq
    diagnosis = ai_service.context_aware_diagnosis(
        incident=inc_dict,
        triage=triage,
        recalled_memories=recalled_memories,
        reflect_summary=reflect_summary,
        additional_context=additional_context,
    )

    # Assemble 6 chronological stages matching UI
    stages = [
        {
            "step": 1,
            "label": "1. Analyzing incoming logs",
            "status": "completed",
            "detail": f"Extracted {len(triage.get('symptoms', []))} symptom(s) via Groq triage.",
        },
        {
            "step": 2,
            "label": "2. Identifying affected services",
            "status": "completed",
            "detail": ", ".join(triage.get("affected_infrastructure", [inc.service])[:4]),
        },
        {
            "step": 3,
            "label": "3. Searching Hindsight memory",
            "status": "completed" if use_hindsight and recall_meta["source"] == "hindsight" else "warning",
            "detail": (
                f"Recalled {len(recalled_memories)} historical memory item(s) ({recall_meta['latency_ms']}ms)."
                if use_hindsight and not recall_meta["error"]
                else f"Hindsight recall: {recall_meta.get('error') or 'skipped'}"
            ),
        },
        {
            "step": 4,
            "label": "4. Comparing historical incidents",
            "status": "completed",
            "detail": (
                f"Matched {len(diagnosis.get('historical_matches', []))} historical incident(s)."
                if recalled_memories
                else "No prior matches in memory bank yet."
            ),
        },
        {
            "step": 5,
            "label": "5. Identifying possible root causes",
            "status": "completed",
            "detail": f"Confidence: {diagnosis.get('confidence', 'Medium')}",
        },
        {
            "step": 6,
            "label": "6. Generating recommendations",
            "status": "completed",
            "detail": f"Generated {len(diagnosis.get('recommended_steps', []))} prioritized resolution steps.",
        },
    ]

    steps = diagnosis.get("recommended_steps", [])
    for idx, st in enumerate(steps):
        if "completed" not in st:
            st["completed"] = idx == 0

    # STEP 6: Store investigation in SQLite
    inv = Investigation(
        incident_id=inc.id,
        incident_summary=diagnosis.get("incident_summary", ""),
        stages_json=json.dumps(stages),
        primary_root_cause=diagnosis.get("primary_root_cause", ""),
        supporting_evidence=diagnosis.get("supporting_evidence", ""),
        alternative_causes_json=json.dumps(diagnosis.get("alternative_causes", [])),
        confidence=diagnosis.get("confidence", "Medium"),
        immediate_mitigation=diagnosis.get("immediate_mitigation", ""),
        recommended_steps_json=json.dumps(steps),
        verification_instructions=diagnosis.get("verification_instructions", ""),
        prevention_recommendations=diagnosis.get("prevention_recommendations", ""),
        historical_matches_json=json.dumps(diagnosis.get("historical_matches", [])),
        prior_successful_resolutions_json=json.dumps(diagnosis.get("prior_successful_resolutions", [])),
        prior_unsuccessful_resolutions_json=json.dumps(diagnosis.get("prior_unsuccessful_resolutions", [])),
        hindsight_used=bool(use_hindsight and recall_meta["source"] == "hindsight"),
        hindsight_reflect_summary=reflect_summary,
        model_used=diagnosis.get("model_used", ""),
    )
    db.add(inv)
    if diagnosis.get("category"):
        inc.category = diagnosis["category"][:120]
    db.add(
        ActivityLog(
            incident_id=inc.id,
            event_type="ai_investigation_completed",
            title=f"{inc.id}: AI investigation completed",
            detail=(
                f"Root cause ({inv.confidence}): {inv.primary_root_cause[:180]}. "
                f"Hindsight matches: {len(recalled_memories)}."
            ),
            severity="info",
        )
    )
    db.commit()
    db.refresh(inv)

    # STEP 7: Return structured JSON
    result = serialize_investigation(inv)
    result["recall_meta"] = recall_meta
    result["recalled_memories_raw"] = recalled_memories
    result["triage"] = triage
    return result
