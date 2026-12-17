from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Text, Boolean, Float, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from backend.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class Incident(Base):
    __tablename__ = "incidents"

    id = Column(String(32), primary_key=True, index=True)
    title = Column(String(255), nullable=False)
    description = Column(Text, default="", nullable=False)
    service = Column(String(120), nullable=False, index=True)
    environment = Column(String(64), default="Production", nullable=False)
    severity = Column(String(32), default="High", nullable=False, index=True)
    status = Column(String(32), default="Investigating", nullable=False, index=True)
    error_logs = Column(Text, default="", nullable=False)
    assigned_to = Column(String(120), default="Arjun Mehta", nullable=False)
    category = Column(String(120), default="General", nullable=False)
    mttr_minutes = Column(Float, nullable=True)
    is_synthetic = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    resolved_at = Column(DateTime(timezone=True), nullable=True)

    investigations = relationship("Investigation", back_populates="incident", cascade="all, delete-orphan")
    resolutions = relationship("Resolution", back_populates="incident", cascade="all, delete-orphan")


class Investigation(Base):
    __tablename__ = "investigations"

    id = Column(Integer, primary_key=True, autoincrement=True)
    incident_id = Column(String(32), ForeignKey("incidents.id"), nullable=False, index=True)
    incident_summary = Column(Text, default="", nullable=False)
    stages_json = Column(Text, default="[]", nullable=False)
    primary_root_cause = Column(Text, default="", nullable=False)
    supporting_evidence = Column(Text, default="", nullable=False)
    alternative_causes_json = Column(Text, default="[]", nullable=False)
    confidence = Column(String(32), default="Medium", nullable=False)
    immediate_mitigation = Column(Text, default="", nullable=False)
    recommended_steps_json = Column(Text, default="[]", nullable=False)
    verification_instructions = Column(Text, default="", nullable=False)
    prevention_recommendations = Column(Text, default="", nullable=False)
    historical_matches_json = Column(Text, default="[]", nullable=False)
    prior_successful_resolutions_json = Column(Text, default="[]", nullable=False)
    prior_unsuccessful_resolutions_json = Column(Text, default="[]", nullable=False)
    hindsight_used = Column(Boolean, default=False, nullable=False)
    hindsight_reflect_summary = Column(Text, default="", nullable=False)
    model_used = Column(String(120), default="", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    incident = relationship("Incident", back_populates="investigations")


class Resolution(Base):
    __tablename__ = "resolutions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    incident_id = Column(String(32), ForeignKey("incidents.id"), nullable=False, index=True)
    actual_root_cause = Column(Text, default="", nullable=False)
    recommended_resolution = Column(Text, default="", nullable=False)
    actual_resolution = Column(Text, default="", nullable=False)
    success = Column(Boolean, default=True, nullable=False)
    engineer_feedback = Column(Text, default="", nullable=False)
    lessons_learned = Column(Text, default="", nullable=False)
    hindsight_retained = Column(Boolean, default=False, nullable=False)
    hindsight_operation_id = Column(String(120), nullable=True)
    hindsight_error = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    incident = relationship("Incident", back_populates="resolutions")


class Runbook(Base):
    __tablename__ = "runbooks"

    id = Column(String(32), primary_key=True, index=True)
    title = Column(String(255), nullable=False)
    service = Column(String(120), nullable=False, index=True)
    source = Column(String(32), default="Verified", nullable=False)
    success_rate = Column(Integer, default=90, nullable=False)
    usage_count = Column(Integer, default=1, nullable=False)
    last_used = Column(String(64), default="Recently", nullable=False)
    problem = Column(Text, default="", nullable=False)
    root_cause = Column(Text, default="", nullable=False)
    command = Column(Text, default="", nullable=False)
    validation = Column(Text, default="", nullable=False)
    destructive = Column(Boolean, default=False, nullable=False)
    is_synthetic = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class ActivityLog(Base):
    __tablename__ = "activity_logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    incident_id = Column(String(32), nullable=True, index=True)
    event_type = Column(String(64), nullable=False)
    title = Column(String(255), nullable=False)
    detail = Column(Text, default="", nullable=False)
    severity = Column(String(32), default="info", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class MemoryOperation(Base):
    __tablename__ = "memory_operations"

    id = Column(Integer, primary_key=True, autoincrement=True)
    memory_code = Column(String(32), nullable=False, index=True)
    operation_type = Column(String(32), nullable=False, index=True)  # retain, recall, reflect
    incident_id = Column(String(32), nullable=True, index=True)
    service = Column(String(120), nullable=True)
    query_or_summary = Column(Text, default="", nullable=False)
    root_cause = Column(Text, nullable=True)
    resolution = Column(Text, nullable=True)
    outcome = Column(String(32), nullable=True)
    results_count = Column(Integer, default=0, nullable=False)
    success = Column(Boolean, default=True, nullable=False)
    source = Column(String(32), default="hindsight", nullable=False)
    latency_ms = Column(Integer, nullable=True)
    error_message = Column(Text, nullable=True)
    raw_results_json = Column(Text, nullable=True)
    is_synthetic = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class AssistantConversation(Base):
    __tablename__ = "assistant_conversations"

    id = Column(String(64), primary_key=True, index=True)
    title = Column(String(255), default="New Conversation", nullable=False)
    incident_id = Column(String(32), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    messages = relationship(
        "AssistantMessage",
        back_populates="conversation",
        cascade="all, delete-orphan",
        order_by="AssistantMessage.created_at.asc()",
    )


class AssistantMessage(Base):
    __tablename__ = "assistant_messages"

    id = Column(Integer, primary_key=True, autoincrement=True)
    conversation_id = Column(String(64), ForeignKey("assistant_conversations.id"), nullable=False, index=True)
    role = Column(String(16), nullable=False)  # user | assistant
    content = Column(Text, nullable=False)
    referenced_incidents_json = Column(Text, default="[]", nullable=False)
    source = Column(String(64), default="", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    conversation = relationship("AssistantConversation", back_populates="messages")
