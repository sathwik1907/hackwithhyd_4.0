import json
import time
import logging
from typing import Any, Dict, List, Optional
from hindsight_client import Hindsight
from sqlalchemy.orm import Session

from backend.config import get_settings
from backend.models import MemoryOperation

logger = logging.getLogger(__name__)


class HindsightService:
    def __init__(self):
        self._bank_ensured = False

    def _get_client(self) -> Optional[Hindsight]:
        settings = get_settings()
        if not settings.has_hindsight_key:
            return None
        return Hindsight(
            base_url=settings.hindsight_base_url,
            api_key=settings.hindsight_api_key,
            timeout=25.0,
        )

    def ensure_bank(self) -> Dict[str, Any]:
        settings = get_settings()
        if not settings.has_hindsight_key:
            return {"ok": False, "error": "HINDSIGHT_API_KEY is not configured."}
        if self._bank_ensured:
            return {"ok": True, "bank_id": settings.hindsight_bank_id}

        client = self._get_client()
        try:
            client.create_bank(
                bank_id=settings.hindsight_bank_id,
                name="resolve.iq AI Incident Memory",
                mission=(
                    "Persistent SRE operational memory bank storing production incidents, "
                    "stack traces, root causes, verified fixes, failed mitigation attempts, "
                    "and post-incident lessons learned."
                ),
            )
            self._bank_ensured = True
            return {"ok": True, "bank_id": settings.hindsight_bank_id}
        except Exception as exc:
            msg = str(exc)
            # If bank already exists (409/already exists), still mark ensured
            if "already" in msg.lower() or "409" in msg:
                self._bank_ensured = True
                return {"ok": True, "bank_id": settings.hindsight_bank_id}
            logger.warning("Hindsight ensure_bank failed: %s", msg)
            return {"ok": False, "error": msg}
        finally:
            try:
                client.close()
            except Exception:
                pass

    def check_connection(self) -> Dict[str, Any]:
        settings = get_settings()
        if not settings.has_hindsight_key:
            return {
                "connected": False,
                "configured": False,
                "bank_id": settings.hindsight_bank_id,
                "base_url": settings.hindsight_base_url,
                "total_memories": None,
                "error": "HINDSIGHT_API_KEY is missing in environment.",
            }
        client = self._get_client()
        try:
            self.ensure_bank()
            listed = client.list_memories(bank_id=settings.hindsight_bank_id, limit=1)
            total = getattr(listed, "total", None)
            return {
                "connected": True,
                "configured": True,
                "bank_id": settings.hindsight_bank_id,
                "base_url": settings.hindsight_base_url,
                "total_memories": total,
                "error": None,
            }
        except Exception as exc:
            return {
                "connected": False,
                "configured": True,
                "bank_id": settings.hindsight_bank_id,
                "base_url": settings.hindsight_base_url,
                "total_memories": None,
                "error": str(exc)[:300],
            }
        finally:
            try:
                client.close()
            except Exception:
                pass

    def _next_memory_code(self, db: Session) -> str:
        count = db.query(MemoryOperation).count()
        return f"MEM-{1001 + count}"

    def retain_incident_memory(
        self,
        db: Session,
        incident_id: str,
        title: str,
        service: str,
        environment: str,
        error_logs: str,
        actual_root_cause: str,
        recommended_resolution: str,
        actual_resolution: str,
        success: bool,
        engineer_feedback: str = "",
        lessons_learned: str = "",
        is_synthetic: bool = False,
    ) -> Dict[str, Any]:
        settings = get_settings()
        outcome_label = "Succeeded" if success else "Failed"
        mem_code = self._next_memory_code(db)
        start = time.monotonic()

        content = (
            f"Incident ID: {incident_id}\n"
            f"Record Type: {'Synthetic Demonstration Incident' if is_synthetic else 'Production Incident Resolution'}\n"
            f"Title: {title}\n"
            f"Service: {service}\n"
            f"Environment: {environment}\n"
            f"Outcome: {outcome_label}\n"
            f"Actual Root Cause: {actual_root_cause}\n"
            f"Recommended Resolution: {recommended_resolution}\n"
            f"Actual Resolution Applied: {actual_resolution}\n"
            f"Engineer Feedback: {engineer_feedback}\n"
            f"Lessons Learned: {lessons_learned}\n"
            f"Error Log Snippet:\n{(error_logs or '')[:800]}"
        )

        metadata = {
            "incident_id": str(incident_id),
            "title": str(title)[:200],
            "service": str(service)[:120],
            "environment": str(environment)[:64],
            "root_cause": str(actual_root_cause)[:300],
            "resolution": str(actual_resolution)[:300],
            "outcome": outcome_label,
            "is_synthetic": "true" if is_synthetic else "false",
        }
        tags = [
            f"service:{service.lower().replace(' ', '-')}",
            f"outcome:{outcome_label.lower()}",
            f"env:{environment.lower()}",
        ]
        if is_synthetic:
            tags.append("synthetic-demo")

        if not settings.has_hindsight_key:
            err = "HINDSIGHT_API_KEY is not configured."
            op = MemoryOperation(
                memory_code=mem_code,
                operation_type="retain",
                incident_id=incident_id,
                service=service,
                query_or_summary=title,
                root_cause=actual_root_cause,
                resolution=actual_resolution,
                outcome=outcome_label,
                results_count=0,
                success=False,
                source="hindsight",
                latency_ms=int((time.monotonic() - start) * 1000),
                error_message=err,
                is_synthetic=is_synthetic,
            )
            db.add(op)
            db.commit()
            return {"retained": False, "operation_id": None, "memory_code": mem_code, "error": err}

        client = self._get_client()
        try:
            self.ensure_bank()
            resp = client.retain(
                bank_id=settings.hindsight_bank_id,
                content=content,
                context=f"SRE incident resolution for {service} ({incident_id}) - {outcome_label}",
                document_id=f"{incident_id}-{outcome_label.lower()}",
                metadata=metadata,
                tags=tags,
            )
            latency_ms = int((time.monotonic() - start) * 1000)
            ok = bool(getattr(resp, "success", False))
            op_id = getattr(resp, "operation_id", None) or (
                (getattr(resp, "operation_ids", None) or [None])[0]
            )
            op = MemoryOperation(
                memory_code=mem_code,
                operation_type="retain",
                incident_id=incident_id,
                service=service,
                query_or_summary=title,
                root_cause=actual_root_cause,
                resolution=actual_resolution,
                outcome=outcome_label,
                results_count=int(getattr(resp, "items_count", 1) or 1),
                success=ok,
                source="hindsight",
                latency_ms=latency_ms,
                error_message=None if ok else "Hindsight retain returned success=False",
                is_synthetic=is_synthetic,
            )
            db.add(op)
            db.commit()
            return {
                "retained": ok,
                "operation_id": op_id,
                "memory_code": mem_code,
                "latency_ms": latency_ms,
                "error": None if ok else "Hindsight retain did not confirm success.",
            }
        except Exception as exc:
            latency_ms = int((time.monotonic() - start) * 1000)
            err = str(exc)[:400]
            logger.error("Hindsight retain failed for %s: %s", incident_id, err)
            op = MemoryOperation(
                memory_code=mem_code,
                operation_type="retain",
                incident_id=incident_id,
                service=service,
                query_or_summary=title,
                root_cause=actual_root_cause,
                resolution=actual_resolution,
                outcome=outcome_label,
                results_count=0,
                success=False,
                source="hindsight",
                latency_ms=latency_ms,
                error_message=err,
                is_synthetic=is_synthetic,
            )
            db.add(op)
            db.commit()
            return {"retained": False, "operation_id": None, "memory_code": mem_code, "error": err}
        finally:
            try:
                client.close()
            except Exception:
                pass

    def _parse_recall_item(self, item: Any) -> Dict[str, Any]:
        text = getattr(item, "text", "") or ""
        meta = getattr(item, "metadata", None) or {}
        tags = getattr(item, "tags", None) or []
        doc_id = getattr(item, "document_id", None) or ""
        scores = getattr(item, "scores", None) or {}

        # Extract incident_id from metadata, document_id, or text
        inc_id = meta.get("incident_id") or ""
        if not inc_id and doc_id:
            inc_id = doc_id.split("-succeeded")[0].split("-failed")[0]
        if not inc_id:
            for line in text.splitlines():
                if "INC-" in line:
                    for token in line.replace(":", " ").replace(",", " ").split():
                        if token.startswith("INC-"):
                            inc_id = token.strip(".)]")
                            break
                if inc_id:
                    break

        outcome = meta.get("outcome") or ""
        if not outcome:
            if "outcome:failed" in tags or "Failed" in text or "unsuccessful" in text.lower():
                outcome = "Failed"
            elif "outcome:succeeded" in tags or "Succeeded" in text or "success" in text.lower():
                outcome = "Succeeded"
            else:
                outcome = "Recorded"

        score_val = None
        if isinstance(scores, dict) and scores:
            numeric_scores = [v for v in scores.values() if isinstance(v, (int, float))]
            if numeric_scores:
                score_val = round(max(numeric_scores), 3)

        return {
            "id": getattr(item, "id", None),
            "incident_id": inc_id or "HINDSIGHT-MEM",
            "title": meta.get("title") or getattr(item, "context", None) or "Historical Incident Memory",
            "service": meta.get("service") or "",
            "root_cause": meta.get("root_cause") or text[:220],
            "resolution": meta.get("resolution") or text,
            "outcome": outcome,
            "text": text,
            "context": getattr(item, "context", None) or "",
            "tags": tags,
            "score": score_val,
            "is_synthetic": meta.get("is_synthetic") == "true" or "synthetic-demo" in tags,
            "mentioned_at": str(getattr(item, "mentioned_at", "") or ""),
        }

    def recall_memories(
        self,
        db: Session,
        query: str,
        incident_id: Optional[str] = None,
        service: Optional[str] = None,
        max_tokens: int = 2048,
        record_operation: bool = True,
    ) -> Dict[str, Any]:
        settings = get_settings()
        mem_code = self._next_memory_code(db)
        start = time.monotonic()

        if not settings.has_hindsight_key:
            err = "HINDSIGHT_API_KEY is not configured."
            if record_operation:
                db.add(
                    MemoryOperation(
                        memory_code=mem_code,
                        operation_type="recall",
                        incident_id=incident_id,
                        service=service,
                        query_or_summary=query[:400],
                        outcome="Unavailable",
                        results_count=0,
                        success=False,
                        source="hindsight",
                        latency_ms=0,
                        error_message=err,
                    )
                )
                db.commit()
            return {"results": [], "source": "unavailable", "latency_ms": 0, "error": err}

        client = self._get_client()
        try:
            self.ensure_bank()
            resp = client.recall(
                bank_id=settings.hindsight_bank_id,
                query=query,
                max_tokens=max_tokens,
                budget="mid",
            )
            latency_ms = int((time.monotonic() - start) * 1000)
            raw_items = getattr(resp, "results", None) or []
            parsed = [self._parse_recall_item(item) for item in raw_items]

            # Exclude the exact same incident ID if recalling during its own investigation
            # and deduplicate multi-fact units by incident_id (preserving order)
            deduped = []
            seen_ids = set()
            for p in parsed:
                inc_key = p.get("incident_id")
                if incident_id and inc_key == incident_id:
                    continue
                if inc_key and inc_key != "HINDSIGHT-MEM":
                    if inc_key in seen_ids:
                        continue
                    seen_ids.add(inc_key)
                    deduped.append(p)
            # Only append unattributed fragments if fewer than 3 incident-tagged matches exist
            if len(deduped) < 3:
                for p in parsed:
                    if p.get("incident_id") == "HINDSIGHT-MEM" and len(deduped) < 5:
                        deduped.append(p)
            parsed = deduped

            if record_operation:
                db.add(
                    MemoryOperation(
                        memory_code=mem_code,
                        operation_type="recall",
                        incident_id=incident_id,
                        service=service,
                        query_or_summary=query[:400],
                        outcome="Recalled" if parsed else "No Match",
                        results_count=len(parsed),
                        success=True,
                        source="hindsight",
                        latency_ms=latency_ms,
                        raw_results_json=json.dumps(parsed[:5]),
                    )
                )
                db.commit()

            return {
                "results": parsed,
                "source": "hindsight",
                "latency_ms": latency_ms,
                "error": None,
            }
        except Exception as exc:
            latency_ms = int((time.monotonic() - start) * 1000)
            err = str(exc)[:400]
            logger.error("Hindsight recall failed: %s", err)
            if record_operation:
                db.add(
                    MemoryOperation(
                        memory_code=mem_code,
                        operation_type="recall",
                        incident_id=incident_id,
                        service=service,
                        query_or_summary=query[:400],
                        outcome="Error",
                        results_count=0,
                        success=False,
                        source="hindsight",
                        latency_ms=latency_ms,
                        error_message=err,
                    )
                )
                db.commit()
            return {"results": [], "source": "error", "latency_ms": latency_ms, "error": err}
        finally:
            try:
                client.close()
            except Exception:
                pass

    def reflect_memories(
        self,
        db: Session,
        query: str,
        context: Optional[str] = None,
        incident_id: Optional[str] = None,
        service: Optional[str] = None,
    ) -> Dict[str, Any]:
        settings = get_settings()
        if not settings.has_hindsight_key:
            return {"text": "", "source": "unavailable", "error": "HINDSIGHT_API_KEY not configured."}

        mem_code = self._next_memory_code(db)
        start = time.monotonic()
        client = self._get_client()
        try:
            self.ensure_bank()
            resp = client.reflect(
                bank_id=settings.hindsight_bank_id,
                query=query,
                budget="low",
                context=context,
            )
            latency_ms = int((time.monotonic() - start) * 1000)
            text = getattr(resp, "text", "") or ""
            db.add(
                MemoryOperation(
                    memory_code=mem_code,
                    operation_type="reflect",
                    incident_id=incident_id,
                    service=service,
                    query_or_summary=query[:400],
                    outcome="Reflected",
                    results_count=1 if text else 0,
                    success=True,
                    source="hindsight",
                    latency_ms=latency_ms,
                )
            )
            db.commit()
            return {"text": text, "source": "hindsight", "latency_ms": latency_ms, "error": None}
        except Exception as exc:
            latency_ms = int((time.monotonic() - start) * 1000)
            err = str(exc)[:400]
            logger.warning("Hindsight reflect failed: %s", err)
            db.add(
                MemoryOperation(
                    memory_code=mem_code,
                    operation_type="reflect",
                    incident_id=incident_id,
                    service=service,
                    query_or_summary=query[:400],
                    outcome="Error",
                    results_count=0,
                    success=False,
                    source="hindsight",
                    latency_ms=latency_ms,
                    error_message=err,
                )
            )
            db.commit()
            return {"text": "", "source": "error", "latency_ms": latency_ms, "error": err}
        finally:
            try:
                client.close()
            except Exception:
                pass

    def list_bank_memories(self, limit: int = 50, search_query: Optional[str] = None) -> Dict[str, Any]:
        settings = get_settings()
        if not settings.has_hindsight_key:
            return {"items": [], "total": 0, "error": "HINDSIGHT_API_KEY not configured."}
        client = self._get_client()
        try:
            self.ensure_bank()
            resp = client.list_memories(
                bank_id=settings.hindsight_bank_id,
                search_query=search_query or None,
                limit=limit,
            )
            items = getattr(resp, "items", None) or []
            total = getattr(resp, "total", len(items))
            parsed = []
            for it in items:
                meta = getattr(it, "metadata", None) or {}
                parsed.append({
                    "id": getattr(it, "id", ""),
                    "text": getattr(it, "text", ""),
                    "type": getattr(it, "type", ""),
                    "context": getattr(it, "context", ""),
                    "document_id": getattr(it, "document_id", ""),
                    "metadata": meta,
                    "tags": getattr(it, "tags", None) or [],
                    "mentioned_at": str(getattr(it, "mentioned_at", "") or ""),
                })
            return {"items": parsed, "total": total, "error": None}
        except Exception as exc:
            return {"items": [], "total": 0, "error": str(exc)[:300]}
        finally:
            try:
                client.close()
            except Exception:
                pass


hindsight_service = HindsightService()
