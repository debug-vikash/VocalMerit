from dataclasses import dataclass, field
from typing import Protocol


@dataclass
class Word:
    text: str
    probability: float


@dataclass
class ASRResult:
    text: str
    language: str
    words: list[Word] = field(default_factory=list)
    avg_confidence: float = 0.0
    model_name: str = ""
    duration: float = 0.0


class ASRService(Protocol):
    def transcribe(self, audio_path: str, language: str | None = None) -> ASRResult: ...
