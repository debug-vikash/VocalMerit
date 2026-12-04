import asyncio
import json

import httpx

from app.config import settings
from app.services.scoring.base import CriterionScore, ScoringInput, ScoringResult
from app.services.scoring.ollama_scorer import SYSTEM_PROMPT, _norm

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"

EVALUATION_SYSTEM_PROMPT = """You are a fair, accent-blind technical interview evaluator.
Compare the candidate's speech-to-text transcript against the trusted reference answer and key concepts.

Scoring Rubric (Total = 100 points):
1. correctness (0-40): Technical accuracy of the explanation.
2. completeness (0-30): Coverage of key concepts and important details.
3. conceptual_understanding (0-20): Depth of understanding of why/how things work.
4. answer_structure (0-10): Clarity and logical organization of the answer.

Evaluation Rules:
- Accept semantically correct alternative explanations; do NOT require exact wording.
- The input is an automatic speech transcript. Ignore grammar mistakes, filler words, odd phrasing, or ASR artifacts that reflect accent, dialect, or non-native English. Never penalize pronunciation, fluency, or speaking style.
- Do NOT reward unnecessarily long or repetitive answers; focus on technical substance.
- Never invent evidence. Every item in "evidence_quotes" must be an EXACT substring copied verbatim from the candidate's transcript.
- List any important technical concepts from the reference/key_concepts that were missed in "missing_concepts".
- Keep feedback concise, constructive, and evidence-based.

Respond with valid JSON ONLY in this exact format:
{
  "correctness": 35,
  "completeness": 25,
  "conceptual_understanding": 16,
  "answer_structure": 8,
  "strengths": ["..."],
  "missing_concepts": ["..."],
  "evidence_quotes": ["..."],
  "improvement_suggestion": "...",
  "overall_feedback": "..."
}"""


class GroqEvaluationError(Exception):
    """Base error for Groq evaluation failures."""

    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class GroqConfigError(GroqEvaluationError):
    def __init__(self, message: str = "GROQ_API_KEY is not configured on the server."):
        super().__init__(message, status_code=503)


class GroqAuthError(GroqEvaluationError):
    def __init__(self, message: str = "Groq API authentication failed. Check GROQ_API_KEY."):
        super().__init__(message, status_code=502)


class GroqRateLimitError(GroqEvaluationError):
    def __init__(self, message: str = "Groq API rate limit exceeded. Please retry shortly."):
        super().__init__(message, status_code=429)


class GroqTimeoutError(GroqEvaluationError):
    def __init__(self, message: str = "Groq API request timed out. Please retry."):
        super().__init__(message, status_code=504)


class GroqResponseError(GroqEvaluationError):
    def __init__(self, message: str = "Received an invalid response from Groq."):
        super().__init__(message, status_code=502)


def _clamp_int(value, min_val: int, max_val: int) -> int:
    if isinstance(value, bool):
        raise ValueError("Boolean is not a valid score")
    return max(min_val, min(max_val, int(round(float(value)))))


def _clean_str_list(value) -> list[str]:
    if not isinstance(value, list):
        return []
    return [str(item).strip() for item in value if str(item).strip()]


class GroqScorer:
    """Scores answers with a hosted model on Groq (fast, has a free plan).
    Only the question, reference data, criteria and TEXT transcript are sent. Never audio."""

    async def _post_chat_completion(self, payload: dict) -> dict:
        if not settings.groq_api_key or not settings.groq_api_key.strip():
            raise GroqConfigError("GROQ_API_KEY is missing. Add it to your .env file.")

        headers = {"Authorization": f"Bearer {settings.groq_api_key.strip()}"}
        resp: httpx.Response | None = None

        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(120.0, connect=10.0)) as client:
                for attempt in range(4):
                    resp = await client.post(GROQ_URL, json=payload, headers=headers)
                    if resp.status_code != 429:
                        break
                    if attempt == 3:
                        raise GroqRateLimitError()
                    try:
                        wait = float(resp.headers.get("retry-after", 2))
                    except ValueError:
                        wait = 2.0
                    await asyncio.sleep(min(max(wait, 0.0), 15.0))
        except httpx.TimeoutException as exc:
            raise GroqTimeoutError() from exc
        except httpx.RequestError as exc:
            raise GroqEvaluationError(
                f"Failed to reach Groq API: {type(exc).__name__}", status_code=502
            ) from exc

        assert resp is not None
        if resp.status_code in (401, 403):
            raise GroqAuthError()
        if resp.status_code == 429:
            raise GroqRateLimitError()
        if resp.status_code >= 400:
            raise GroqEvaluationError(
                f"Groq API error ({resp.status_code}).", status_code=502
            )

        try:
            body = resp.json()
            content = body["choices"][0]["message"]["content"]
            parsed = json.loads(content)
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise GroqResponseError("Groq returned malformed JSON evaluation output.") from exc

        if not isinstance(parsed, dict):
            raise GroqResponseError("Groq evaluation output must be a JSON object.")
        return parsed

    async def evaluate_answer(
        self,
        *,
        question_id: str,
        question: str,
        reference_answer: str,
        key_concepts: list[str],
        transcript: str,
    ) -> dict:
        """Evaluate a student's transcript against trusted reference data out of 100."""
        cleaned_transcript = (transcript or "").strip()
        if len(cleaned_transcript.split()) < 5:
            return {
                "question_id": question_id,
                "total_score": 0,
                "correctness": 0,
                "completeness": 0,
                "conceptual_understanding": 0,
                "answer_structure": 0,
                "strengths": [],
                "missing_concepts": list(key_concepts),
                "evidence_quotes": [],
                "improvement_suggestion": "Provide a complete explanation covering the core concepts asked in the question.",
                "overall_feedback": "Your response was too short or empty to evaluate. Try explaining the key concepts clearly.",
                "reference_answer": reference_answer,
            }

        user_prompt = (
            f"Question: {question}\n"
            f"Reference Answer: {reference_answer}\n"
            f"Key Concepts: {', '.join(key_concepts) if key_concepts else 'N/A'}\n\n"
            f"Student Transcript:\n{cleaned_transcript}"
        )

        payload = {
            "model": settings.groq_model,
            "temperature": 0,
            "max_completion_tokens": 1500,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": EVALUATION_SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
        }
        if settings.groq_model.startswith("openai/gpt-oss"):
            payload["reasoning_effort"] = "low"

        raw = await self._post_chat_completion(payload)

        try:
            correctness = _clamp_int(raw["correctness"], 0, 40)
            completeness = _clamp_int(raw["completeness"], 0, 30)
            conceptual_understanding = _clamp_int(raw["conceptual_understanding"], 0, 20)
            answer_structure = _clamp_int(raw["answer_structure"], 0, 10)
        except (KeyError, TypeError, ValueError) as exc:
            raise GroqResponseError("Groq response is missing required score fields.") from exc

        total_score = correctness + completeness + conceptual_understanding + answer_structure

        transcript_norm = _norm(cleaned_transcript)
        raw_quotes = _clean_str_list(raw.get("evidence_quotes"))
        verified_quotes = [q for q in raw_quotes if _norm(q) in transcript_norm]

        return {
            "question_id": question_id,
            "total_score": total_score,
            "correctness": correctness,
            "completeness": completeness,
            "conceptual_understanding": conceptual_understanding,
            "answer_structure": answer_structure,
            "strengths": _clean_str_list(raw.get("strengths")),
            "missing_concepts": _clean_str_list(raw.get("missing_concepts")),
            "evidence_quotes": verified_quotes,
            "improvement_suggestion": str(raw.get("improvement_suggestion") or "").strip()
            or "Review the missing concepts and include a concrete example.",
            "overall_feedback": str(raw.get("overall_feedback") or "").strip()
            or "Evaluation completed based on the submitted transcript.",
            "reference_answer": reference_answer,
        }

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

        raw = await self._post_chat_completion(payload)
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