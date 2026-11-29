import json
import re

import httpx

from app.config import settings
from app.services.scoring.base import CriterionScore, ScoringInput, ScoringResult

SYSTEM_PROMPT = """You are a fair interview evaluator. You score ONLY the content
of a candidate's answer, using the criteria given.

Rules:
- The text is an automatic speech transcript. Ignore grammar mistakes, odd
  word choices, filler, spelling oddities, and anything that could reflect
  accent, dialect, or non-native English. Never penalise them.
- Do not score fluency, confidence, or style of speaking.
- If the candidate's meaning is clear, give credit for it.
- For every criterion give a score from 1 (poor) to 5 (excellent) and an
  evidence_quote copied EXACTLY from the transcript that supports the score.
  If nothing supports it, use an empty string and score 1.

Respond with JSON only:
{"scores": [{"criterion": "...", "score": 3, "evidence_quote": "..."}]}"""


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", s.lower()).strip(" .,!?\"'")


class OllamaScorer:
    async def score(self, data: ScoringInput) -> ScoringResult:
                # Empty or near-empty answer: give 0 and skip the AI
        if len(data.final_transcript.split()) < 5:
            return ScoringResult(
                scores=[
                    CriterionScore(criterion=c, score=0, evidence_quote="", evidence_verified=True)
                    for c in data.criteria
                ],
                needs_review=True,
                llm_model="skipped-empty-answer",
            )
        user_prompt = (
            f"Question: {data.question}\n"
            f"Criteria: {', '.join(data.criteria)}\n\n"
            f"Transcript:\n{data.final_transcript}"
        )
        async with httpx.AsyncClient(timeout=300) as client:
            resp = await client.post(
                f"{settings.ollama_url}/api/chat",
                json={
                    "model": settings.ollama_model,
                    "stream": False,
                    "format": "json",
                    "options": {"temperature": 0},
                    "messages": [
                        {"role": "system", "content": SYSTEM_PROMPT},
                        {"role": "user", "content": user_prompt},
                    ],
                },
            )
            resp.raise_for_status()

        raw = json.loads(resp.json()["message"]["content"])
        transcript_norm = _norm(data.final_transcript)

        scores: list[CriterionScore] = []
        for item in raw.get("scores", []):
            quote = str(item.get("evidence_quote", ""))
            verified = bool(quote) and _norm(quote) in transcript_norm
            scores.append(
                CriterionScore(
                    criterion=str(item.get("criterion", "")),
                    score=max(1, min(5, int(item.get("score", 1)))),
                    evidence_quote=quote,
                    evidence_verified=verified,
                )
            )

        # Flag for human review if any score above 1 lacks verifiable evidence,
        # or if the model skipped criteria.
        missing = {c.lower() for c in data.criteria} - {s.criterion.lower() for s in scores}
        needs_review = bool(missing) or any(
            s.score > 1 and not s.evidence_verified for s in scores
        )
        return ScoringResult(
            scores=scores, needs_review=needs_review, llm_model=settings.ollama_model
        )
