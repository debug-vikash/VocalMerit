import asyncio
import logging
import os
import tempfile
from pathlib import Path

from fastapi import UploadFile

from app.services.asr.whisper import get_asr

log = logging.getLogger(__name__)

MAX_AUDIO_SIZE_BYTES = 15 * 1024 * 1024  # 15 MB
CHUNK_SIZE_BYTES = 64 * 1024

ALLOWED_AUDIO_EXTENSIONS = {".wav", ".mp3", ".m4a", ".webm", ".ogg", ".flac", ".mp4"}

MIME_TO_EXTENSION = {
    "audio/webm": ".webm",
    "video/webm": ".webm",
    "audio/ogg": ".ogg",
    "application/ogg": ".ogg",
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
    "audio/wave": ".wav",
    "audio/mpeg": ".mp3",
    "audio/mp3": ".mp3",
    "audio/mp4": ".mp4",
    "audio/x-m4a": ".m4a",
    "audio/m4a": ".m4a",
    "audio/flac": ".flac",
    "audio/x-flac": ".flac",
}

_asr_gate = asyncio.Semaphore(1)


class TranscriptionValidationError(Exception):
    """Raised when an uploaded audio file or request fails validation."""

    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class TranscriptionProcessingError(Exception):
    """Raised when Whisper fails to process a valid-looking audio file."""

    def __init__(self, message: str = "Failed to transcribe audio."):
        super().__init__(message)
        self.message = message


def _normalize_mime(content_type: str | None) -> str:
    if not content_type:
        return ""
    return content_type.split(";", 1)[0].strip().lower()


def resolve_audio_extension(filename: str | None, content_type: str | None) -> str:
    """Validate audio extension / MIME type and return the temp file suffix."""
    mime = _normalize_mime(content_type)
    ext = Path(filename or "").suffix.lower()

    if mime and mime != "application/octet-stream" and mime not in MIME_TO_EXTENSION:
        raise TranscriptionValidationError(
            f"Unsupported audio MIME type '{mime}'. Allowed types: webm, ogg, wav, mp3, m4a, flac, mp4."
        )

    if ext and ext not in ALLOWED_AUDIO_EXTENSIONS:
        raise TranscriptionValidationError(
            f"Unsupported audio file extension '{ext}'. Allowed extensions: {', '.join(sorted(ALLOWED_AUDIO_EXTENSIONS))}."
        )

    if ext:
        return ext
    if mime in MIME_TO_EXTENSION:
        return MIME_TO_EXTENSION[mime]

    raise TranscriptionValidationError(
        "Unable to determine audio format. Provide a supported audio file extension or MIME type."
    )


async def transcribe_uploaded_audio(audio: UploadFile, question_id: str) -> dict:
    """Validate, temporarily store, transcribe with Whisper, and clean up audio."""
    cleaned_question_id = (question_id or "").strip()
    if not cleaned_question_id:
        raise TranscriptionValidationError("question_id is required.")

    if audio is None:
        raise TranscriptionValidationError("Audio file is required.")

    ext = resolve_audio_extension(audio.filename, audio.content_type)

    tmp_path: str | None = None
    total_bytes = 0

    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=ext) as tmp_file:
            tmp_path = tmp_file.name
            while True:
                chunk = await audio.read(CHUNK_SIZE_BYTES)
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > MAX_AUDIO_SIZE_BYTES:
                    raise TranscriptionValidationError(
                        "Audio file exceeds the 15 MB maximum upload size.",
                        status_code=413,
                    )
                tmp_file.write(chunk)

        if total_bytes == 0:
            raise TranscriptionValidationError("Uploaded audio file is empty.")

        try:
            async with _asr_gate:
                result = await asyncio.to_thread(get_asr().transcribe, tmp_path)
        except (ValueError, EOFError) as exc:
            log.warning("Invalid audio uploaded for question %s: %s", cleaned_question_id, exc)
            raise TranscriptionValidationError(
                "Invalid or corrupted audio file. Please record again."
            ) from exc
        except Exception as exc:
            err_name = type(exc).__name__.lower()
            err_msg = str(exc).lower()
            if "invalid data" in err_msg or "ffmpeg" in err_name or "av" in type(exc).__module__:
                log.warning("Corrupted audio stream for question %s: %s", cleaned_question_id, exc)
                raise TranscriptionValidationError(
                    "Invalid or unreadable audio file. Please record again."
                ) from exc
            log.exception("Unexpected Whisper transcription failure for question %s", cleaned_question_id)
            raise TranscriptionProcessingError(
                "Speech-to-text transcription failed. Please try again."
            ) from exc

        return {
            "success": True,
            "question_id": cleaned_question_id,
            "transcript": result.text,
            "language": result.language,
            "duration": result.duration,
        }
    finally:
        await audio.close()
        if tmp_path:
            try:
                os.remove(tmp_path)
            except FileNotFoundError:
                pass
            except OSError:
                log.warning("Failed to delete temporary audio file: %s", tmp_path)
