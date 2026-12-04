import io
import math
import os
import struct
import subprocess
import tempfile
import unittest
import wave
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app
from app.services.asr.whisper import get_asr


def _generate_spoken_wav(path: str, text: str = "Java is an object oriented programming language.") -> bool:
    """Generate a real spoken WAV file on Windows using System.Speech."""
    ps_script = (
        "Add-Type -AssemblyName System.Speech; "
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        f"$s.SetOutputToWaveFile('{path}'); "
        f"$s.Speak('{text}'); "
        "$s.Dispose()"
    )
    try:
        res = subprocess.run(
            ["powershell", "-NoProfile", "-Command", ps_script],
            capture_output=True,
            text=True,
            timeout=15,
        )
        return res.returncode == 0 and Path(path).exists() and Path(path).stat().st_size > 1000
    except Exception:
        return False


def _generate_tone_wav(path: str, duration_sec: float = 1.5, sample_rate: int = 16000) -> None:
    """Fallback valid PCM WAV generator using stdlib only."""
    num_frames = int(duration_sec * sample_rate)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        frames = bytearray()
        for i in range(num_frames):
            sample = int(8000 * math.sin(2 * math.pi * 440 * i / sample_rate))
            frames.extend(struct.pack("<h", sample))
        wf.writeframes(bytes(frames))


class TranscribeApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._client_cm = TestClient(app)
        cls.client = cls._client_cm.__enter__()

    @classmethod
    def tearDownClass(cls):
        cls._client_cm.__exit__(None, None, None)

    def test_whisper_model_loaded_once_on_startup(self):
        asr = get_asr()
        self.assertIsNotNone(asr._model)
        first_model_id = id(asr._model)
        asr.load()
        self.assertEqual(id(asr._model), first_model_id)

    def test_transcribe_real_audio_and_temp_cleanup(self):
        with tempfile.NamedTemporaryFile(delete=False, suffix=".wav") as tmp:
            wav_path = tmp.name

        try:
            has_speech = _generate_spoken_wav(wav_path)
            if not has_speech:
                _generate_tone_wav(wav_path)

            temp_dir = Path(tempfile.gettempdir())
            before_wavs = set(temp_dir.glob("tmp*.wav"))

            with open(wav_path, "rb") as audio_file:
                response = self.client.post(
                    "/api/transcribe",
                    data={"question_id": "java-01"},
                    files={"audio": ("answer.wav", audio_file, "audio/wav")},
                )

            self.assertEqual(response.status_code, 200, response.text)
            payload = response.json()
            self.assertTrue(payload["success"])
            self.assertEqual(payload["question_id"], "java-01")
            self.assertIsInstance(payload["transcript"], str)
            self.assertTrue(payload["language"])
            self.assertGreater(payload["duration"], 0.5)
            if has_speech:
                self.assertIn("java", payload["transcript"].lower())

            after_wavs = set(temp_dir.glob("tmp*.wav"))
            self.assertEqual(before_wavs, after_wavs)
        finally:
            if os.path.exists(wav_path):
                os.remove(wav_path)

    def test_reject_empty_audio_file(self):
        response = self.client.post(
            "/api/transcribe",
            data={"question_id": "java-01"},
            files={"audio": ("empty.webm", io.BytesIO(b""), "audio/webm")},
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("empty", response.json()["detail"].lower())

    def test_reject_unsupported_extension_and_mime(self):
        response = self.client.post(
            "/api/transcribe",
            data={"question_id": "java-01"},
            files={"audio": ("notes.txt", io.BytesIO(b"hello"), "text/plain")},
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("unsupported", response.json()["detail"].lower())

    def test_reject_oversized_file(self):
        with patch("app.services.transcription.MAX_AUDIO_SIZE_BYTES", 1024):
            response = self.client.post(
                "/api/transcribe",
                data={"question_id": "java-01"},
                files={"audio": ("big.webm", io.BytesIO(b"0" * 2048), "audio/webm")},
            )
        self.assertEqual(response.status_code, 413)
        self.assertIn("15 mb", response.json()["detail"].lower())

    def test_reject_corrupted_audio_and_cleanup_temp_file(self):
        temp_dir = Path(tempfile.gettempdir())
        before_webms = set(temp_dir.glob("tmp*.webm"))

        response = self.client.post(
            "/api/transcribe",
            data={"question_id": "java-01"},
            files={"audio": ("corrupt.webm", io.BytesIO(b"not-real-audio-data"), "audio/webm")},
        )
        self.assertEqual(response.status_code, 400)

        after_webms = set(temp_dir.glob("tmp*.webm"))
        self.assertEqual(before_webms, after_webms)


if __name__ == "__main__":
    unittest.main()
