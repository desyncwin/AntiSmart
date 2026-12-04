from datetime import datetime, timezone
from typing import Optional, List
from sqlalchemy import String, Integer, Float, Text, DateTime, ForeignKey, Boolean
from sqlalchemy.orm import Mapped, mapped_column
from pydantic import BaseModel, ConfigDict, Field, field_validator

from database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class AdminUser(Base):
    __tablename__ = "admin_users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    username: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(128), nullable=False)
    role: Mapped[str] = mapped_column(String(32), default="admin")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Issue(Base):
    __tablename__ = "issues"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    ticket_code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    ai_summary: Mapped[str] = mapped_column(String(500), nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    priority: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="new", index=True)
    department: Mapped[str] = mapped_column(String(200), nullable=False)
    ai_confidence: Mapped[float] = mapped_column(Float, nullable=False, default=0.92)
    ai_provider: Mapped[str] = mapped_column(String(48), nullable=False, default="local-hybrid-nlp")
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    duplicate_of_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("issues.id"), nullable=True)
    duplicate_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    address: Mapped[str] = mapped_column(String(255), nullable=False)
    district: Mapped[str] = mapped_column(String(120), nullable=False, default="Центр")
    photo_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    reporter_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    reporter_contact: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    admin_comment: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    upvotes: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


# --- Validation helpers ---

def _clean_text(val: Optional[str]) -> Optional[str]:
    if val is None:
        return None
    # Remove null bytes and non-printable control chars except newline/tab
    cleaned = "".join(ch for ch in val if ch in ("\n", "\r", "\t") or ord(ch) >= 32)
    return cleaned.strip()


# --- Pydantic Schemas ---

class DuplicateCandidate(BaseModel):
    id: int
    ticket_code: str
    ai_summary: str
    category: str
    priority: str
    status: str
    address: str
    distance_meters: int
    similarity: float


class AIAnalyzeRequest(BaseModel):
    description: str = Field(..., min_length=3, max_length=3000)
    latitude: Optional[float] = Field(default=None, ge=43.0, le=47.0)
    longitude: Optional[float] = Field(default=None, ge=61.0, le=68.5)
    lang: str = Field(default="ru", pattern="^(ru|kz)$")

    @field_validator("description")
    @classmethod
    def clean_desc(cls, v: str) -> str:
        cleaned = _clean_text(v) or ""
        if len(cleaned) < 3:
            raise ValueError("Text is too short")
        return cleaned


class AIAnalyzeResponse(BaseModel):
    category: str
    priority: str
    ai_summary: str
    department: str
    department_kz: str
    confidence: float
    provider: str
    is_llm: bool
    fallback_used: bool = False
    fallback_reason: Optional[str] = None
    detected_language: str
    reasoning: List[str]
    duplicates: List[DuplicateCandidate] = []


class IssueCreateRequest(BaseModel):
    description: str = Field(..., min_length=5, max_length=3000)
    latitude: float = Field(..., ge=43.0, le=47.0)
    longitude: float = Field(..., ge=61.0, le=68.5)
    address: str = Field(..., min_length=3, max_length=255)
    district: Optional[str] = Field(default="Центр", max_length=120)
    photo_base64: Optional[str] = Field(default=None, max_length=12_000_000)
    photo_url: Optional[str] = Field(default=None, max_length=300)
    reporter_name: Optional[str] = Field(default=None, max_length=120)
    reporter_contact: Optional[str] = Field(default=None, max_length=120)
    lang: str = Field(default="ru", pattern="^(ru|kz)$")

    @field_validator("description", "address", "district", "reporter_name", "reporter_contact")
    @classmethod
    def sanitize_strings(cls, v: Optional[str]) -> Optional[str]:
        return _clean_text(v)


class IssueAdminUpdateRequest(BaseModel):
    status: Optional[str] = None
    priority: Optional[str] = None
    category: Optional[str] = None
    department: Optional[str] = Field(default=None, max_length=200)
    admin_comment: Optional[str] = Field(default=None, max_length=2000)

    @field_validator("department", "admin_comment")
    @classmethod
    def sanitize_admin_fields(cls, v: Optional[str]) -> Optional[str]:
        return _clean_text(v)


class IssueResponse(BaseModel):
    id: int
    ticket_code: str
    description: str
    ai_summary: str
    category: str
    priority: str
    status: str
    department: str
    ai_confidence: float
    ai_provider: str
    is_demo: bool = False
    duplicate_of_id: Optional[int] = None
    duplicate_of_code: Optional[str] = None
    duplicate_score: float = 0.0
    latitude: float
    longitude: float
    address: str
    district: str
    photo_url: Optional[str] = None
    reporter_name: Optional[str] = None
    reporter_contact: Optional[str] = None
    admin_comment: Optional[str] = None
    upvotes: int
    created_at: datetime
    updated_at: datetime
    resolved_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=64)
    password: str = Field(..., min_length=1, max_length=128)


class LoginResponse(BaseModel):
    token: str
    username: str
    full_name: str
    role: str
    expires_at: datetime
