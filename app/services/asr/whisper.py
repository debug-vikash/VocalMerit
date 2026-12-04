import threading

from faster_whisper import WhisperModel

from app.config import settings
from app.services.asr.base import ASRResult, Word


class WhisperASR:
    """Local, free speech-to-text using faster-whisper."""

    def __init__(self):
        self._model: WhisperModel | None = None
        self._load_lock = threading.Lock()

    def load(self) -> WhisperModel:
        """Load the Whisper model once and reuse it across requests."""
        if self._model is None:
            with self._load_lock:
                if self._model is None:
                    self._model = WhisperModel(
                        settings.whisper_model,
                        device=settings.whisper_device,
                        compute_type=settings.whisper_compute_type,
                    )
        return self._model

    def transcribe(self, audio_path: str, language: str | None = None) -> ASRResult:
        model = self.load()
        # language=None lets Whisper auto-detect. Passing a hint (e.g. "en", "hi")
        # often helps with accented or code-mixed speech.
        segments, info = model.transcribe(
            audio_path,
            language=language,
            word_timestamps=True,
            vad_filter=True,  # skips silence
            beam_size=5,
        )
        words: list[Word] = []
        parts: list[str] = []
        for seg in segments:  # generator: decoding happens here
            parts.append(seg.text.strip())
            for w in seg.words or []:
                words.append(Word(text=w.word.strip(), probability=w.probability))

        avg = sum(w.probability for w in words) / len(words) if words else 0.0
        duration = round(float(getattr(info, "duration", 0.0) or 0.0), 2)
        return ASRResult(
            text=" ".join(parts).strip(),
            language=info.language or "en",
            words=words,
            avg_confidence=avg,
            model_name=f"faster-whisper/{settings.whisper_model}",
            duration=duration,
        )


_asr = WhisperASR()


def get_asr() -> WhisperASR:
    return _asr
