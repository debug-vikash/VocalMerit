import json
from functools import lru_cache
from pathlib import Path

QUESTION_BANK_PATH = Path(__file__).resolve().parent.parent / "data" / "question_bank.json"


@lru_cache(maxsize=1)
def load_question_bank() -> list[dict]:
    with QUESTION_BANK_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


def query_questions(
    stream: str | None = None,
    subject: str | None = None,
    difficulty: str | None = None,
    limit: int = 10,
) -> list[dict]:
    """Filter the backend question bank without exposing reference answers."""
    questions = load_question_bank()

    stream_norm = stream.strip().lower() if stream else None
    difficulty_norm = difficulty.strip().lower() if difficulty else None

    subject_set: set[str] | None = None
    if subject:
        parsed = {part.strip().lower() for part in subject.split(",") if part.strip()}
        if parsed:
            subject_set = parsed

    results: list[dict] = []
    for item in questions:
        if stream_norm and item.get("stream", "").lower() != stream_norm:
            continue
        if subject_set and item.get("subject", "").lower() not in subject_set:
            continue
        if difficulty_norm and item.get("difficulty", "").lower() != difficulty_norm:
            continue

        results.append(
            {
                "id": item["id"],
                "stream": item["stream"],
                "subject": item["subject"],
                "topic": item["topic"],
                "difficulty": item["difficulty"],
                "question": item["question"],
            }
        )
        if len(results) >= limit:
            break

    return results


def get_question_by_id(question_id: str) -> dict | None:
    """Retrieve a full question record (including trusted reference data) by ID."""
    target = (question_id or "").strip()
    if not target:
        return None
    for item in load_question_bank():
        if item.get("id") == target:
            return item
    return None
