import asyncio
import json

import httpx

from app.config import settings
from app.services.scoring.base import CriterionScore, ScoringInput, ScoringResult
from app.services.scoring.ollama_scorer import SYSTEM_PROMPT, _norm

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"


class GroqScorer:
    """Scores answers with a hosted model on Groq (fast, has a free plan).
    Only the question, criteria and TEXT transcript are sent. Never audio."""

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

        if not settings.groq_api_key:
            raise RuntimeError("GROQ_API_KEY is missing. Add it to your .env file.")

        user_prompt = (
            f"Question: {data.question}\n"
            f"Criteria: {', '.join(data.criteria)}\n\n"
            f"Transcript:\n{data.final_transcript}"
        )
        payload = {
            "model": settings.groq_model,
            "temperature": 0,
            "max_completion_tokens": 1500,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
        }
        if settings.groq_model.startswith("openai/gpt-oss"):
            payload["reasoning_effort"] = "low"  # faster, uses fewer tokens

        headers = {"Authorization": f"Bearer {settings.groq_api_key}"}
        async with httpx.AsyncClient(timeout=httpx.Timeout(120.0, connect=10.0)) as client:
            for _ in range(4):  # retry politely if we hit the free-plan rate limit
                resp = await client.post(GROQ_URL, json=payload, headers=headers)
                if resp.status_code != 429:
                    break
                try:
                    wait = float(resp.headers.get("retry-after", 10))
                except ValueError:
                    wait = 10.0
                await asyncio.sleep(min(wait, 60))
        if resp.status_code >= 400:
            raise RuntimeError(f"Groq error {resp.status_code}: {resp.text[:300]}")

        raw = json.loads(resp.json()["choices"][0]["message"]["content"])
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

        missing = {c.lower() for c in data.criteria} - {s.criterion.lower() for s in scores}
        needs_review = bool(missing) or any(
            s.score > 1 and not s.evidence_verified for s in scores
        )
        return ScoringResult(
            scores=scores, needs_review=needs_review, llm_model=f"groq/{settings.groq_model}"
        )