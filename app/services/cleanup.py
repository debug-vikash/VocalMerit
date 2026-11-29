import re

# Only unambiguous filler sounds. We deliberately do NOT strip words like
# "like" or "you know", which can carry meaning.
_FILLERS = re.compile(r"\b(u+m+|u+h+|e+r+m*|a+h+m+|h+m+)\b[,.]?", re.IGNORECASE)


def clean_transcript(text: str) -> str:
    text = _FILLERS.sub("", text)
    text = re.sub(r"\s+", " ", text)
    text = re.sub(r"\s+([,.!?])", r"\1", text)
    return text.strip()
