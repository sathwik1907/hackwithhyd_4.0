from typing import List, Optional, Any
from pydantic import BaseModel, Field


class IncidentCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=255)
    description: str = ""
    service: str = Field(..., min_length=1, max_length=120)
    environment: str = "Production"
    severity: str = "High"
    error_logs: str = ""
    assigned_to: str = "Arjun Mehta"
    use_hindsight: bool = True


class IncidentUpdate(BaseModel):
    status: Optional[str] = None
    severity: Optional[str] = None
    assigned_to: Optional[str] = None
    notes: Optional[str] = None
    step_index: Optional[int] = None
    step_completed: Optional[bool] = None


class AnalyzeRequest(BaseModel):
    use_hindsight: bool = True
    additional_context: Optional[str] = None


class ResolveRequest(BaseModel):
    actual_root_cause: str = ""
    recommended_resolution: str = ""
    actual_resolution: str = ""
    success: bool = True
    engineer_feedback: str = ""
    lessons_learned: str = ""
    store_in_memory: bool = True


class RunbookCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=255)
    service: str = Field(..., min_length=1, max_length=120)
    source: str = "Verified"
    problem: str
    root_cause: str
    command: str
    validation: str = ""
    destructive: bool = False


class DemoComparisonRequest(BaseModel):
    incident_id: Optional[str] = None
    title: Optional[str] = None
    service: Optional[str] = None
    environment: str = "Production"
    severity: str = "Critical"
    description: Optional[str] = None
    error_logs: Optional[str] = None


class DemoAuthRequest(BaseModel):
    email: Optional[str] = None
    password: Optional[str] = None
    mode: str = "demo"
