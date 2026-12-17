import json
import logging
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from backend.database import SessionLocal, init_db
from backend.models import Incident, Investigation, Resolution, Runbook, ActivityLog, MemoryOperation
from backend.services.hindsight_service import hindsight_service

logger = logging.getLogger(__name__)


SYNTHETIC_INCIDENTS = [
    {
        "id": "INC-2025-842",
        "title": "PostgreSQL Connection Pool Exhaustion",
        "description": "Checkout service returned 504 timeouts after PgBouncer active client connections hit 100/100.",
        "service": "PostgreSQL",
        "environment": "Production",
        "severity": "Critical",
        "status": "Resolved",
        "assigned_to": "Arjun Mehta",
        "category": "Database / Connection Pool",
        "mttr_minutes": 14.0,
        "days_ago": 12,
        "error_logs": (
            "ERROR: Connection timeout\n"
            "Service: PostgreSQL (checkout-db-01)\n"
            "PgBouncer: cl_active=100, cl_waiting=47, max_client_conn=100\n"
            "FATAL: remaining connection slots are reserved for non-replication superuser connections"
        ),
        "root_cause": "PgBouncer max_client_conn saturated at 100 due to unclosed idle-in-transaction sessions during checkout traffic bursts.",
        "recommended_resolution": "Terminate idle-in-transaction sessions > 60s and raise PgBouncer max_client_conn to 500.",
        "actual_resolution": "Raised PgBouncer max_client_conn to 500, set idle_in_transaction_session_timeout=30000ms, and terminated stale idle backends.",
        "success": True,
        "feedback": "Verified cl_waiting dropped to 0 within 90 seconds and checkout p99 returned below 170ms.",
        "lessons_learned": "Enforce idle_in_transaction_session_timeout at PostgreSQL role level and alert when PgBouncer pool utilization exceeds 75%.",
    },
    {
        "id": "INC-2025-835",
        "title": "Redis Cache Memory Overflow",
        "description": "Session writes failed with OOM errors when Redis Cluster memory hit maxmemory limit.",
        "service": "Redis Cluster",
        "environment": "Production",
        "severity": "High",
        "status": "Resolved",
        "assigned_to": "Priya Sharma",
        "category": "Caching / Memory",
        "mttr_minutes": 11.0,
        "days_ago": 10,
        "error_logs": (
            "OOM command not allowed when used memory > 'maxmemory'\n"
            "Service: Redis Cluster (session-redis-02)\n"
            "used_memory_rss: 15.98GB / maxmemory: 16GB\n"
            "Eviction policy: noeviction"
        ),
        "root_cause": "Session keys were written without TTL under noeviction policy, exhausting 16GB maxmemory.",
        "recommended_resolution": "Switch maxmemory-policy to volatile-lru and enforce 24h TTL on session keys.",
        "actual_resolution": "Applied CONFIG SET maxmemory-policy volatile-lru and deployed session service patch setting EX=86400 on session keys.",
        "success": True,
        "feedback": "Memory utilization stabilized at 61% without dropping active authenticated sessions.",
        "lessons_learned": "Never leave production Redis caches on noeviction without key TTL enforcement in CI checks.",
    },
    {
        "id": "INC-2025-819",
        "title": "Payment API Latency",
        "description": "Payment authorization p99 latency spiked to 4.8s with intermittent 504 errors on Stripe webhook callbacks.",
        "service": "Payment Gateway",
        "environment": "Production",
        "severity": "High",
        "status": "Resolved",
        "assigned_to": "Priya Sharma",
        "category": "Network / Rate Limiting",
        "mttr_minutes": 19.0,
        "days_ago": 8,
        "error_logs": (
            "504 Gateway Timeout upstream timed out (110: Connection timed out)\n"
            "Service: Payment Gateway (stripe-webhook-worker:8443)\n"
            "HTTP 429 Too Many Requests from upstream processor; retry queue depth=1840"
        ),
        "root_cause": "Aggressive synchronous retries triggered a retry storm against Stripe webhook workers during transient rate limiting.",
        "recommended_resolution": "Enable exponential backoff with jitter and activate circuit breaker on payment webhook consumers.",
        "actual_resolution": "Enabled exponential backoff (base 500ms, max 30s) and tripped circuit breaker to drain backlog asynchronously.",
        "success": True,
        "feedback": "Retry queue drained in 7 minutes; p99 latency recovered to 145ms.",
        "lessons_learned": "All external payment webhooks must use jittered backoff and bounded concurrency.",
    },
    {
        "id": "INC-2025-798",
        "title": "Kubernetes Pod CrashLoopBackOff",
        "description": "Invoice worker pods entered CrashLoopBackOff every 4 minutes after batch PDF generation job.",
        "service": "Kubernetes",
        "environment": "Production",
        "severity": "High",
        "status": "Resolved",
        "assigned_to": "Rohan Kapoor",
        "category": "Kubernetes / Compute",
        "mttr_minutes": 16.0,
        "days_ago": 6,
        "error_logs": (
            "Back-off restarting failed container invoice-worker in pod invoice-worker-7c9f8b-x2k9p\n"
            "Last State: Terminated, Reason: OOMKilled, Exit Code: 137\n"
            "Memory usage reached 512Mi container limit during large report batch"
        ),
        "root_cause": "Worker container memory limit (512Mi) was insufficient for unbounded batch PDF buffering.",
        "recommended_resolution": "Stream PDF buffers per item and raise worker memory limit to 1Gi with HPA.",
        "actual_resolution": "Rolled back batch concurrency flag, bumped deployment memory limit to 1Gi, and verified Running 1/1 status.",
        "success": True,
        "feedback": "Zero pod restarts over 24 hours post-fix.",
        "lessons_learned": "Load-test batch worker memory profiles before increasing batch size.",
    },
    {
        "id": "INC-2025-745",
        "title": "Authentication Service Failure",
        "description": "OAuth2 token verification failed across API Gateway routes with JWKS signature validation errors.",
        "service": "Auth OAuth2",
        "environment": "Production",
        "severity": "Critical",
        "status": "Resolved",
        "assigned_to": "Rohan Kapoor",
        "category": "Auth / Identity",
        "mttr_minutes": 13.0,
        "days_ago": 5,
        "error_logs": (
            "JWTVerificationError: unable to find matching key for kid='auth-2025-q4'\n"
            "Service: Auth OAuth2\n"
            "HTTP 401 Unauthorized spike: 412 req/s on /v1/orders and /v1/checkout"
        ),
        "root_cause": "API Gateway cached stale JWKS public keys after scheduled Auth OAuth2 key rotation.",
        "recommended_resolution": "Purge gateway JWKS cache and enable automatic cache refresh on unknown kid.",
        "actual_resolution": "Flushed JWKS Redis cache key and deployed gateway config to refresh JWKS on kid miss.",
        "success": True,
        "feedback": "401 rate dropped from 38% to 0.02% immediately after JWKS refresh.",
        "lessons_learned": "Publish new JWKS keys 24h before signing cutover and enable kid-miss refresh.",
    },
    {
        "id": "INC-2025-712",
        "title": "Nginx Gateway Timeout",
        "description": "Edge Nginx ingress returned 504 Gateway Timeout on checkout API routes under normal traffic.",
        "service": "API Gateway",
        "environment": "Production",
        "severity": "High",
        "status": "Resolved",
        "assigned_to": "Arjun Mehta",
        "category": "Network / Gateway",
        "mttr_minutes": 12.0,
        "days_ago": 4,
        "error_logs": (
            "upstream timed out (110: Connection timed out) while reading response header from upstream\n"
            "Service: API Gateway (nginx-ingress)\n"
            "upstream: http://10.42.3.18:8080/api/v2/checkout, proxy_read_timeout=5s"
        ),
        "root_cause": "Ingress keepalive timeout and proxy_read_timeout (5s) were lower than upstream checkout p99 under load.",
        "recommended_resolution": "Align upstream keepalive_timeout and raise proxy_read_timeout to 15000ms.",
        "actual_resolution": "Updated deployment UPSTREAM_TIMEOUT=15000ms and aligned Nginx keepalive_requests=1000.",
        "success": True,
        "feedback": "504 errors cleared across all edge nodes.",
        "lessons_learned": "Keep ingress proxy timeouts strictly higher than downstream service SLA budgets.",
    },
    {
        "id": "INC-2025-688",
        "title": "Failed Production Deployment",
        "description": "Canary release v2.14.0 caused immediate 500 error spike on order creation endpoint.",
        "service": "Kubernetes",
        "environment": "Production",
        "severity": "Critical",
        "status": "Resolved",
        "assigned_to": "Arjun Mehta",
        "category": "Deployment / Regression",
        "mttr_minutes": 9.0,
        "days_ago": 3,
        "error_logs": (
            "psycopg2.errors.UndefinedColumn: column orders.tax_region_code does not exist\n"
            "Service: Kubernetes (checkout-api v2.14.0)\n"
            "HTTP 500 rate jumped to 24.6% 90s after rollout"
        ),
        "root_cause": "Release v2.14.0 deployed ORM schema query before database migration ran.",
        "recommended_resolution": "Roll back deployment checkout-api to previous revision immediately.",
        "actual_resolution": "Initial pod restart failed to clear 500s; executed kubectl rollout undo deployment/checkout-api to v2.13.4.",
        "success": False,
        "feedback": "Note: Pod restart alone failed completely because the container image still expected the unmigrated column; full rollout undo was required.",
        "lessons_learned": "Never restart pods to fix schema-mismatch regressions; perform immediate deployment rollback and enforce expand-and-contract migrations.",
    },
    {
        "id": "INC-2025-611",
        "title": "Database CPU Saturation",
        "description": "Primary PostgreSQL CPU hit 98% due to sequential scans on unindexed order_events table.",
        "service": "PostgreSQL",
        "environment": "Production",
        "severity": "Critical",
        "status": "Resolved",
        "assigned_to": "Priya Sharma",
        "category": "Database / Query Performance",
        "mttr_minutes": 18.0,
        "days_ago": 2,
        "error_logs": (
            "CPU utilization: 98.4% on checkout-db-01\n"
            "pg_stat_statements: SELECT * FROM order_events WHERE tenant_id=$1 AND created_at > $2 (mean_exec_time=3420ms)\n"
            "Active connection wait queue climbing; lock contention observed"
        ),
        "root_cause": "Missing composite index on order_events(tenant_id, created_at) triggered parallel sequential scans under traffic.",
        "recommended_resolution": "Create index CONCURRENTLY on order_events(tenant_id, created_at) and terminate runaway analytical queries.",
        "actual_resolution": "Created composite index CONCURRENTLY and cancelled top slow queries from reporting worker.",
        "success": True,
        "feedback": "DB CPU dropped from 98% to 29% immediately after index build completed.",
        "lessons_learned": "Require EXPLAIN ANALYZE checks in PR reviews for new queries against multi-million-row tables.",
    },
]

ACTIVE_DEMO_INCIDENT = {
    "id": "INC-2026-001",
    "title": "Database Connection Timeout",
    "description": "Checkout API requests are failing with 504 Gateway Timeout following a traffic spike. Database connection pool appears saturated.",
    "service": "PostgreSQL",
    "environment": "Production",
    "severity": "Critical",
    "status": "Investigating",
    "assigned_to": "Arjun Mehta",
    "category": "Database / Connection Pool",
    "error_logs": (
        "ERROR: Connection timeout\n"
        "Service: PostgreSQL\n"
        "Environment: Production\n"
        "Connection pool exhausted\n"
        "Failed to acquire database connection\n"
        "Request latency exceeded threshold"
    ),
}

SYNTHETIC_RUNBOOKS = [
    {
        "id": "RB-001",
        "title": "PostgreSQL Connection Pool Recovery",
        "service": "PostgreSQL",
        "source": "Verified",
        "success_rate": 96,
        "usage_count": 42,
        "last_used": "2h ago",
        "problem": "Connection pool exhaustion causing 504 errors.",
        "root_cause": "Idle transactions holding PgBouncer pool slots.",
        "command": "psql -c \"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE state='idle in transaction' AND now() - state_change > interval '60 seconds';\"",
        "validation": "Confirm PgBouncer cl_waiting = 0 and checkout latency < 180ms.",
        "destructive": True,
    },
    {
        "id": "RB-002",
        "title": "Redis Cache Recovery",
        "service": "Redis Cluster",
        "source": "Verified",
        "success_rate": 93,
        "usage_count": 29,
        "last_used": "1d ago",
        "problem": "OOM errors when used_memory exceeds maxmemory.",
        "root_cause": "Keys written without TTL under noeviction policy.",
        "command": "redis-cli CONFIG SET maxmemory-policy volatile-lru",
        "validation": "Verify used_memory_rss drops below 75% and cache hit ratio > 90%.",
        "destructive": True,
    },
    {
        "id": "RB-003",
        "title": "Kubernetes Pod Restart",
        "service": "Kubernetes",
        "source": "AI",
        "success_rate": 88,
        "usage_count": 18,
        "last_used": "3d ago",
        "problem": "CrashLoopBackOff or memory leak in worker pods.",
        "root_cause": "Heap exhaustion after batch job.",
        "command": "kubectl rollout restart deployment/payment-worker -n prod",
        "validation": "Check kubectl get pods shows Running 1/1 with 0 restarts.",
        "destructive": True,
    },
    {
        "id": "RB-004",
        "title": "API Gateway Timeout Resolution",
        "service": "API Gateway",
        "source": "Verified",
        "success_rate": 91,
        "usage_count": 24,
        "last_used": "4d ago",
        "problem": "Upstream 504 timeouts on payment routes.",
        "root_cause": "Keepalive pool and upstream timeout mismatch.",
        "command": "kubectl set env deploy/api-gw UPSTREAM_TIMEOUT=15000ms",
        "validation": "Confirm 5xx rate returns to < 0.05% across edge nodes.",
        "destructive": True,
    },
    {
        "id": "RB-005",
        "title": "Failed Deployment Rollback",
        "service": "Kubernetes",
        "source": "AI",
        "success_rate": 95,
        "usage_count": 15,
        "last_used": "5d ago",
        "problem": "Immediate error spike following canary rollout.",
        "root_cause": "Breaking schema or config regression in latest image tag.",
        "command": "kubectl rollout undo deployment/checkout-api -n prod && kubectl rollout status deployment/checkout-api -n prod",
        "validation": "Confirm HTTP 500 rate drops below 0.1% and pods run previous stable tag.",
        "destructive": True,
    },
]


def seed_database(retain_in_hindsight: bool = True) -> dict:
    init_db()
    db: Session = SessionLocal()
    now = datetime.now(timezone.utc)
    created_incidents = 0
    retained_hindsight = 0

    try:
        # 1. Seed Runbooks idempotently
        for rb_data in SYNTHETIC_RUNBOOKS:
            if not db.query(Runbook).filter(Runbook.id == rb_data["id"]).first():
                db.add(Runbook(**rb_data, is_synthetic=True))

        # 2. Seed 8 historical synthetic incidents + resolutions
        for item in SYNTHETIC_INCIDENTS:
            inc = db.query(Incident).filter(Incident.id == item["id"]).first()
            created_ts = now - timedelta(days=item["days_ago"])
            resolved_ts = created_ts + timedelta(minutes=item["mttr_minutes"])
            if not inc:
                inc = Incident(
                    id=item["id"],
                    title=item["title"],
                    description=item["description"],
                    service=item["service"],
                    environment=item["environment"],
                    severity=item["severity"],
                    status=item["status"],
                    error_logs=item["error_logs"],
                    assigned_to=item["assigned_to"],
                    category=item["category"],
                    mttr_minutes=item["mttr_minutes"],
                    is_synthetic=True,
                    created_at=created_ts,
                    resolved_at=resolved_ts,
                )
                db.add(inc)
                db.flush()
                created_incidents += 1

                # Seed Investigation snapshot for historical incident
                db.add(
                    Investigation(
                        incident_id=inc.id,
                        incident_summary=f"[Synthetic Demo] {item['description']}",
                        stages_json=json.dumps([
                            {"step": 1, "label": "1. Analyzing incoming logs", "status": "completed", "detail": "Log pattern extracted."},
                            {"step": 2, "label": "2. Identifying affected services", "status": "completed", "detail": item["service"]},
                            {"step": 3, "label": "3. Searching Hindsight memory", "status": "completed", "detail": "Synthetic historical baseline"},
                            {"step": 4, "label": "4. Comparing historical incidents", "status": "completed", "detail": "Baseline comparison complete"},
                            {"step": 5, "label": "5. Identifying possible root causes", "status": "completed", "detail": item["category"]},
                            {"step": 6, "label": "6. Generating recommendations", "status": "completed", "detail": "Resolution recorded"},
                        ]),
                        primary_root_cause=item["root_cause"],
                        supporting_evidence=f"Synthetic historical log trace on {item['service']}.",
                        alternative_causes_json=json.dumps([]),
                        confidence="High",
                        immediate_mitigation=item["recommended_resolution"],
                        recommended_steps_json=json.dumps([
                            {"step_number": 1, "category": "Recommended Fix", "title": "Applied Resolution", "description": item["actual_resolution"], "command": "", "destructive": True, "requires_approval": True, "completed": True}
                        ]),
                        verification_instructions=item["feedback"],
                        prevention_recommendations=item["lessons_learned"],
                        historical_matches_json=json.dumps([]),
                        prior_successful_resolutions_json=json.dumps([item["actual_resolution"]] if item["success"] else []),
                        prior_unsuccessful_resolutions_json=json.dumps([item["feedback"]] if not item["success"] else []),
                        hindsight_used=True,
                        model_used="synthetic-seed",
                        created_at=created_ts + timedelta(minutes=2),
                    )
                )

                # Check if already retained in local MemoryOperation log
                existing_op = (
                    db.query(MemoryOperation)
                    .filter(
                        MemoryOperation.incident_id == inc.id,
                        MemoryOperation.operation_type == "retain",
                        MemoryOperation.success == True,
                    )
                    .first()
                )
                ret_info = {"retained": False, "operation_id": None, "error": None}
                if retain_in_hindsight and not existing_op:
                    ret_info = hindsight_service.retain_incident_memory(
                        db=db,
                        incident_id=inc.id,
                        title=inc.title,
                        service=inc.service,
                        environment=inc.environment,
                        error_logs=inc.error_logs,
                        actual_root_cause=item["root_cause"],
                        recommended_resolution=item["recommended_resolution"],
                        actual_resolution=item["actual_resolution"],
                        success=item["success"],
                        engineer_feedback=item["feedback"],
                        lessons_learned=item["lessons_learned"],
                        is_synthetic=True,
                    )
                    if ret_info.get("retained"):
                        retained_hindsight += 1

                db.add(
                    Resolution(
                        incident_id=inc.id,
                        actual_root_cause=item["root_cause"],
                        recommended_resolution=item["recommended_resolution"],
                        actual_resolution=item["actual_resolution"],
                        success=item["success"],
                        engineer_feedback=item["feedback"],
                        lessons_learned=item["lessons_learned"],
                        hindsight_retained=bool(ret_info.get("retained", False)),
                        hindsight_operation_id=ret_info.get("operation_id"),
                        hindsight_error=ret_info.get("error"),
                        created_at=resolved_ts,
                    )
                )

        # 3. Seed one active demo incident (INC-2026-001) so the Live Incident Feed has an active triage item
        if not db.query(Incident).filter(Incident.id == ACTIVE_DEMO_INCIDENT["id"]).first():
            db.add(
                Incident(
                    id=ACTIVE_DEMO_INCIDENT["id"],
                    title=ACTIVE_DEMO_INCIDENT["title"],
                    description=ACTIVE_DEMO_INCIDENT["description"],
                    service=ACTIVE_DEMO_INCIDENT["service"],
                    environment=ACTIVE_DEMO_INCIDENT["environment"],
                    severity=ACTIVE_DEMO_INCIDENT["severity"],
                    status=ACTIVE_DEMO_INCIDENT["status"],
                    error_logs=ACTIVE_DEMO_INCIDENT["error_logs"],
                    assigned_to=ACTIVE_DEMO_INCIDENT["assigned_to"],
                    category=ACTIVE_DEMO_INCIDENT["category"],
                    is_synthetic=True,
                    created_at=now - timedelta(minutes=18),
                )
            )
            db.add(
                ActivityLog(
                    incident_id=ACTIVE_DEMO_INCIDENT["id"],
                    event_type="incident_created",
                    title="INC-2026-001: Database Connection Timeout (Synthetic Demo)",
                    detail="Active demonstration incident ready for AI Investigation.",
                    severity="critical",
                    created_at=now - timedelta(minutes=18),
                )
            )

        db.commit()
        return {
            "seeded_incidents": created_incidents,
            "retained_to_hindsight": retained_hindsight,
            "total_incidents": db.query(Incident).count(),
            "total_runbooks": db.query(Runbook).count(),
        }
    finally:
        db.close()


if __name__ == "__main__":
    summary = seed_database(retain_in_hindsight=True)
    print("Seed complete:", summary)
