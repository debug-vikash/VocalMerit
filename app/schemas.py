import re
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

_EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class QuestionIn(BaseModel):
    text: str
    criteria: list[str] = ["Correctness", "Depth", "Structure", "Examples"]


class InterviewIn(BaseModel):
    role: str
    questions: list[QuestionIn]


class TranscriptOut(BaseModel):
    status: str
    language: str | None
    text: str | None
    low_confidence_words: list | None
    avg_confidence: float | None


class TranscriptEdit(BaseModel):
    text: str


class QuestionPublicOut(BaseModel):
    id: str
    stream: str
    subject: str
    topic: str
    difficulty: str
    question: str


class QuestionBankOut(BaseModel):
    questions: list[QuestionPublicOut]
    total: int


class TranscribeOut(BaseModel):
    success: bool
    question_id: str
    transcript: str
    language: str
    duration: float


class EvaluateIn(BaseModel):
    question_id: str
    transcript: str


class EvaluateOut(BaseModel):
    question_id: str
    total_score: int
    correctness: int
    completeness: int
    conceptual_understanding: int
    answer_structure: int
    strengths: list[str]
    missing_concepts: list[str]
    evidence_quotes: list[str] = []
    improvement_suggestion: str
    overall_feedback: str
    reference_answer: str | None = None


def _validate_full_name(value: str) -> str:
    cleaned = re.sub(r"\s+", " ", (value or "").strip())
    if len(cleaned) < 2 or len(cleaned) > 120:
        raise ValueError("Full name must be between 2 and 120 characters.")
    return cleaned


def _validate_email(value: str) -> str:
    cleaned = (value or "").strip().lower()
    if len(cleaned) > 255 or not _EMAIL_REGEX.match(cleaned):
        raise ValueError("Enter a valid email address.")
    return cleaned


class RegisterIn(BaseModel):
    full_name: str
    email: str
    password: str

    @field_validator("full_name")
    @classmethod
    def check_full_name(cls, v: str) -> str:
        return _validate_full_name(v)

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return _validate_email(v)

    @field_validator("password")
    @classmethod
    def check_password(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("Password cannot be empty or whitespace.")
        if len(v) < 8 or len(v) > 128:
            raise ValueError("Password must be between 8 and 128 characters.")
        if not any(ch.isalpha() for ch in v) or not any(ch.isdigit() for ch in v):
            raise ValueError("Password must include at least one letter and one number.")
        return v


class LoginIn(BaseModel):
    email: str
    password: str

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return _validate_email(v)

    @field_validator("password")
    @classmethod
    def check_password(cls, v: str) -> str:
        if not v:
            raise ValueError("Password is required.")
        return v


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: str
    is_active: bool
    created_at: datetime
    updated_at: datetime


class AuthTokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class UserUpdateIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str

    @field_validator("full_name")
    @classmethod
    def check_full_name(cls, v: str) -> str:
        return _validate_full_name(v)


class SessionCreateIn(BaseModel):
    category: str = "Technical"
    stream: str = "Computer Science"
    subjects: list[str] = Field(default_factory=list)
    difficulty: str = "Medium"
    mode: str = "Voice interview"
    total_questions: int = Field(ge=1, le=50)


class SessionAnswerIn(BaseModel):
    question_id: str
    transcript: str = ""
    is_skipped: bool = False

    @field_validator("question_id")
    @classmethod
    def check_question_id(cls, v: str) -> str:
        cleaned = (v or "").strip()
        if not cleaned:
            raise ValueError("question_id is required.")
        return cleaned


class InterviewEvaluationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    answer_id: int
    total_score: int
    correctness: int
    completeness: int
    conceptual_understanding: int
    answer_structure: int
    strengths: list[str]
    missing_concepts: list[str]
    suggestions: str
    evaluation_feedback: str
    reference_answer: str | None = None
    created_at: datetime


class InterviewAnswerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    session_id: int
    question_id: str
    question_text: str
    topic: str | None = None
    transcript: str
    is_skipped: bool
    created_at: datetime
    evaluation: InterviewEvaluationOut | None = None


class InterviewSessionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    category: str
    stream: str
    subjects: list[str]
    difficulty: str
    mode: str
    status: str
    total_questions: int
    created_at: datetime
    completed_at: datetime | None = None


class InterviewSessionSummaryOut(InterviewSessionOut):
    answered_count: int = 0
    average_score: float | None = None


class InterviewSessionListOut(BaseModel):
    sessions: list[InterviewSessionSummaryOut]
    total: int
    limit: int
    offset: int


class InterviewSessionDetailOut(InterviewSessionOut):
    answers: list[InterviewAnswerOut] = Field(default_factory=list)


class SubjectSummaryOut(BaseModel):
    subject: str
    average_score: float
    evaluated_answers: int
    sessions_count: int
    status: str


class DashboardAnalyticsOut(BaseModel):
    total_completed_interviews: int
    total_in_progress_interviews: int
    completed_this_week: int
    average_score: float | None = None
    best_score: float | None = None
    recent_sessions: list[InterviewSessionSummaryOut] = Field(default_factory=list)
    subject_summary: list[SubjectSummaryOut] = Field(default_factory=list)


class ScoreTrendPointOut(BaseModel):
    session_id: int
    date: datetime
    category: str
    subjects: list[str] = Field(default_factory=list)
    average_score: float
    evaluated_count: int


class SubjectPerformanceOut(BaseModel):
    subject: str
    average_score: float
    evaluated_answers: int
    sessions_count: int


class TopicMasteryOut(BaseModel):
    topic: str
    average_score: float
    evaluated_answers: int
    status: str


class RubricAveragesOut(BaseModel):
    correctness: float
    completeness: float
    conceptual_understanding: float
    answer_structure: float


class PerformanceAnalyticsOut(BaseModel):
    total_completed_interviews: int
    total_evaluated_answers: int
    score_trends: list[ScoreTrendPointOut] = Field(default_factory=list)
    subject_performance: list[SubjectPerformanceOut] = Field(default_factory=list)
    topic_mastery: list[TopicMasteryOut] = Field(default_factory=list)
    rubric_averages: RubricAveragesOut | None = None
