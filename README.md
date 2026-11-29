# Accent-blind Interview Backend (100% free stack)

Whisper (local) -> transcript cleanup -> candidate review -> local LLM scoring.
The scorer only ever receives the approved text, never audio or identity.

## Setup
```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env

# Free local LLM for scoring
# install Ollama from https://ollama.com, then:
ollama pull llama3.1:8b        # needs ~8 GB RAM; use llama3.2:3b on weaker machines

uvicorn app.main:app --reload
```
Open http://localhost:8000/docs to try the API.
The first transcription downloads the Whisper model (one time).

## Flow
1. POST /interviews            -> question_ids
2. POST /questions/{id}/answers -> answer_id
3. POST /answers/{id}/audio     (optional ?language=en|hi|...)
4. GET  /answers/{id}/transcript   (poll until ready_for_review / needs_review)
5. PATCH /answers/{id}/transcript  (candidate fixes ASR mistakes)
6. POST /answers/{id}/submit
7. GET  /answers/{id}/score
