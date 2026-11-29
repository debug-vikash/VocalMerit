from pydantic import BaseModel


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
