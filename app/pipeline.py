"""Background jobs. Each function opens its own DB session so it can later be
moved to Arq/Celery unchanged."""
import asyncio
import logging
import os

from app.config import settings
from app.db import SessionLocal
from app.models import Answer, Question, Score
from app.services.asr.whisper import get_asr
from app.services.cleanup import clean_transcript
from app.services.scoring.base import ScoringInput
from app.services.scoring.groq_scorer import GroqScorer

log = logging.getLogger(__name__)

# Whisper on CPU: transcribe one answer at a time so the computer is not overloaded.
_asr_gate = asyncio.Semaphore(1)


async def run_transcription(answer_id: int) -> None:
    async with SessionLocal() as s:
        a = await s.get(Answer, answer_id)
        a.status = "transcribing"
        await s.commit()
        try:
            # Whisper is CPU-bound and blocking: keep it off the event loop.
            async with _asr_gate:
                res = await asyncio.to_thread(get_asr().transcribe, a.audio_path, a.language)
        except Exception:
            log.exception("transcription failed")
            a.status = "failed"
            await s.commit()
            return

        a.raw_text = res.text
        a.cleaned_text = clean_transcript(res.text)
        a.language = res.language
        a.avg_confidence = res.avg_confidence
        a.asr_model = res.model_name
        a.low_conf_words = [
            {"word": w.text, "confidence": round(w.probability, 2)}
            for w in res.words
            if w.probability < settings.low_word_confidence
        ]
        a.status = (
            "needs_review"
            if res.avg_confidence < settings.min_avg_confidence
            else "ready_for_review"
        )
        await s.commit()


async def run_scoring(answer_id: int) -> None:
    async with SessionLocal() as s:
        a = await s.get(Answer, answer_id)
        q = await s.get(Question, a.question_id)
        # Hard boundary: only the candidate-approved text reaches the scorer.
        data = ScoringInput(
            question=q.text,
            criteria=q.criteria,
            rubric_version=q.rubric_version,
            final_transcript=a.edited_text or a.cleaned_text or "",
        )
        try:
            result = await GroqScorer().score(data)
        except Exception:
            log.exception("scoring failed")
            a.status = "failed"
            await s.commit()
            return

        s.add(
            Score(
                answer_id=a.id,
                criteria_scores=[c.model_dump() for c in result.scores],
                needs_review=result.needs_review,
                llm_model=result.llm_model,
                rubric_version=q.rubric_version,
            )
        )
        a.status = "scored"
        await s.commit()

        # Privacy: delete the audio recording now that scoring is done
        if a.audio_path:
            try:
                os.remove(a.audio_path)
                a.audio_path = None
            except FileNotFoundError:
                a.audio_path = None
            except OSError:
                log.exception("could not delete audio file")
            await s.commit()