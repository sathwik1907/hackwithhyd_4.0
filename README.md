# resolve.iq AI — Think Faster. Resolve Smarter.

> Built for **HackWithHyderabad 4.0** — An enterprise Site Reliability Engineering (SRE) command center powered by **Groq** (`openai/gpt-oss-120b`) and **Hindsight Persistent Memory** (`retain`, `recall`, `reflect`).

**Core Idea:** *Your incidents have a history. Your AI should remember it.*
Instead of diagnosing every outage from scratch like a stateless chatbot, resolve.iq AI remembers past incidents, root causes, verified fixes, and failed mitigations—getting smarter with every resolved incident.

---

## Features

**resolve.iq AI** (Apple Sequoia / iOS Liquid Glass UI) investigates production outages using Groq (`openai/gpt-oss-120b`) and Hindsight persistent memory (`retain`, `recall`, `reflect`), and includes a floating macOS/iOS AI Assistant (`POST /api/assistant/chat`).
- **Continuous Memory Learning:** Resolving an incident (successful or failed) records engineer feedback and lessons learned into Hindsight via `retain()`, strengthening future recall.
- **Before vs. After Memory Comparison Demo:** Side-by-side live comparison (`POST /api/demo/memory-comparison`) contrasting stateless Groq diagnosis (*Without Hindsight*) against memory-informed diagnosis (*With Hindsight*).
- **Hindsight Memory Center:** Real-time memory bank connectivity, operation tracking (`retain` / `recall` / `reflect`), and semantic memory search.
- **Runbooks & Incident History:** Verified + AI-synthesized runbooks (auto-promoted from successful resolutions) and searchable resolved incident repository.
- **Analytics & Learning Insights:** Database-backed MTTR, severity distribution, root-cause breakdown, and memory recall accuracy metrics.
- **Safety Guardrails:** Read-only assistant mode (never auto-executes production commands), explicit `Approval Required` flags for destructive operations, and untrusted-log prompt-injection isolation.

---

## Architecture

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                    Stitch HTML5 + Tailwind Frontend                     │
│  Landing • Login • Dashboard • Incidents • Investigate • Workspace      │
│  Memory Center • Runbooks • History • Analytics • Settings              │
│                (Hydrated via /static/app.js REST Client)                │
└──────────────────────────────────┬──────────────────────────────────────┘
                                   │ HTTP / JSON (/api/*)
┌──────────────────────────────────▼──────────────────────────────────────┐
│                         FastAPI Backend (backend/)                      │
│  Routes: health, dashboard, incidents, memory, runbooks, analytics, demo│
│  Services:                                                              │
│   ├── ai_service.py            ──► Groq API (openai/gpt-oss-120b)       │
│   ├── hindsight_service.py     ──► Hindsight SDK (retain/recall/reflect)│
│   ├── investigation_service.py ──► 7-step AI + Memory orchestration     │
│   ├── memory_learning_service  ──► Resolution retention & runbook sync  │
│   └── analytics_service.py     ──► SQLite metrics & breakdowns          │
└──────────────────────────────────┬──────────────────────────────────────┘
                                   │ SQLAlchemy
┌──────────────────────────────────▼──────────────────────────────────────┐
│                        SQLite (resonance.db)                            │
│  incidents • investigations • resolutions • runbooks • activity_logs    │
│  memory_operations                                                      │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Technology Stack

- **Frontend:** Static HTML5 + Tailwind CSS (CDN) + Geist / Geist Mono + Material Symbols + Vanilla JS (`/static/app.js`), preserving the Google Stitch design system.
- **Backend:** Python 3.12, FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2.x, SQLite.
- **AI Reasoning:** Groq API (`openai/gpt-oss-120b`, structured JSON mode).
- **Persistent AI Memory:** Official `hindsight-client` Python SDK (`https://api.hindsight.vectorize.io`, bank: `resonance-incidents`).

---

## Environment Setup

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Fill in your credentials in `.env`:
   ```env
   GROQ_API_KEY=your_groq_api_key_here
   GROQ_MODEL=openai/gpt-oss-120b

   HINDSIGHT_API_KEY=your_hindsight_api_key_here
   HINDSIGHT_BASE_URL=https://api.hindsight.vectorize.io
   HINDSIGHT_BANK_ID=resonance-incidents

   DATABASE_URL=sqlite:///./resonance.db
   ```

---

## Installation & Running

```bash
# 1. Create and activate a Python 3.11+ virtual environment
python3.12 -m venv .venv
source .venv/bin/activate

# 2. Install backend dependencies
pip install -r backend/requirements.txt

# 3. (Optional) Pre-seed SQLite and Hindsight with 8 synthetic baseline incidents
python -m backend.seed

# 4. Start the FastAPI server (serves both APIs and the Stitch frontend)
uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
```

### URLs
- **Application UI (Landing Page):** `http://localhost:8000/`
- **Command Center Dashboard:** `http://localhost:8000/dashboard/MainDashboard.html`
- **Hindsight Memory Center:** `http://localhost:8000/memory-center/HindsightMemoryCenter.html`
- **Interactive API Docs (Swagger):** `http://localhost:8000/docs`

---

## Key API Endpoints

| Category | Endpoints |
|---|---|
| **Health** | `GET /api/health` |
| **Dashboard** | `GET /api/dashboard/stats`, `GET /api/dashboard/activity`, `GET /api/dashboard/services` |
| **Incidents** | `POST /api/incidents`, `GET /api/incidents`, `GET /api/incidents/{id}`, `PATCH /api/incidents/{id}`, `POST /api/incidents/{id}/analyze`, `POST /api/incidents/{id}/resolve` |
| **Memory** | `GET /api/memory/stats`, `GET /api/memory/search`, `GET /api/memory/activity`, `GET /api/memory/connection`, `GET /api/memory/recall/{incident_id}` |
| **Runbooks** | `GET /api/runbooks`, `GET /api/runbooks/{id}`, `POST /api/runbooks` |
| **Analytics** | `GET /api/analytics/overview`, `GET /api/analytics/incidents-over-time`, `GET /api/analytics/severity-distribution`, `GET /api/analytics/root-causes`, `GET /api/analytics/resolution-performance`, `GET /api/analytics/learning-progress` |
| **Demo** | `POST /api/demo/memory-comparison` |
| **History & Search** | `GET /api/history`, `GET /api/search`, `POST /api/auth/demo` |

---

## How Hindsight & Groq Work Together

1. **Groq Initial Triage:** Extracts structured symptoms, affected infrastructure, and an optimized search query from untrusted incident logs.
2. **Hindsight `recall()` & `reflect()`:** Searches the `resonance-incidents` memory bank across semantic, keyword, entity, and temporal dimensions to retrieve matching past outages—including both **successful fixes** and **failed mitigation attempts**.
3. **Groq Context-Aware Reasoning:** Combines live logs + recalled Hindsight memories to generate a grounded Root Cause Analysis and 4 prioritized steps.
4. **Hindsight `retain()`:** When the engineer marks a resolution successful or failed with feedback, resolve.iq AI confirms retention in Hindsight before recording it in SQLite, continuously improving future investigations.

---

## Hackathon Demo Workflow

1. Open `http://localhost:8000/` and click **Launch Command Center** (or **One-Click Demo Access**).
2. Navigate to **Investigate** (`/investigate-new/NewIncidentInvestigation.html`) and submit a PostgreSQL connection timeout incident with error logs.
3. Observe the **AI Investigation Workspace** (`/investigation-workspace/AIInvestigationWorkspace.html`): Groq analyzes the logs while Hindsight recalls historical matches (`INC-2025-842`, etc.).
4. Click **Without vs With Hindsight** to show judges the live before-and-after comparison.
5. Click **Mark Resolution Successful**, enter resolution details and lessons learned, and save—confirming live Hindsight `retain()`.
6. Submit a second similar PostgreSQL connection timeout incident and watch Hindsight immediately recall your newly stored resolution.
# hackwithhyd_4.0
