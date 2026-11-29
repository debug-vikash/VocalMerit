from pydantic import BaseModel, ConfigDict


class ScoringInput(BaseModel):
    """The ONLY thing the scorer may see. extra='forbid' means an audio path,
    candidate name, or demographic field raises an error instead of leaking in."""

    model_config = ConfigDict(extra="forbid")

    question: str
    criteria: list[str]
    rubric_version: int
    final_transcript: str


class CriterionScore(BaseModel):
    criterion: str
    score: int  # 1-5
    evidence_quote: str
    evidence_verified: bool = False


class ScoringResult(BaseModel):
    scores: list[CriterionScore]
    needs_review: bool
    llm_model: str
