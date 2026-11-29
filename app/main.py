import shutil
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi.responses import FileResponse
from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import schemas
from app.config import settings
from app.db import Base, engine, get_session
from app.models import Answer, Interview, Question, Score
from app.pipeline import run_scoring, run_transcription


@asynccontextmanager
async def lifespan(app: FastAPI):
    Path(settings.upload_dir).mkdir(parents=True, exist_ok=True)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield


app = FastAPI(title="Accent-blind Interview Platform", lifespan=lifespan)

ALLOWED_AUDIO = {".wav", ".mp3", ".m4a", ".webm", ".ogg", ".flac", ".mp4"}


@app.post("/interviews")
async def create_interview(body: schemas.InterviewIn, s: AsyncSession = Depends(get_session)):
    interview = Interview(role=body.role)
    s.add(interview)
    await s.flush()
    questions = [
        Question(interview_id=interview.id, text=q.text, criteria=q.criteria)
        for q in body.questions
    ]
    s.add_all(questions)
    await s.commit()
    return {"interview_id": interview.id, "question_ids": [q.id for q in questions]}


@app.post("/questions/{question_id}/answers")
async def create_answer(question_id: int, s: AsyncSession = Depends(get_session)):
    if not await s.get(Question, question_id):
        raise HTTPException(404, "Question not found")
    answer = Answer(question_id=question_id)
    s.add(answer)
    await s.commit()
    return {"answer_id": answer.id}


@app.post("/answers/{answer_id}/audio")
async def upload_audio(
    answer_id: int,
    file: UploadFile,
    bg: BackgroundTasks,
    language: str | None = None,  # optional hint like "en" or "hi"
    s: AsyncSession = Depends(get_session),
):
    answer = await s.get(Answer, answer_id)
    if not answer:
        raise HTTPException(404, "Answer not found")
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_AUDIO:
        raise HTTPException(400, f"Unsupported audio type. Use one of {sorted(ALLOWED_AUDIO)}")

    path = Path(settings.upload_dir) / f"{uuid.uuid4().hex}{ext}"
    with path.open("wb") as out:
        shutil.copyfileobj(file.file, out)

    answer.audio_path = str(path)
    answer.language = language
    answer.status = "transcribing"
    await s.commit()
    bg.add_task(run_transcription, answer_id)
    return {"status": "transcribing"}


@app.get("/answers/{answer_id}/transcript", response_model=schemas.TranscriptOut)
async def get_transcript(answer_id: int, s: AsyncSession = Depends(get_session)):
    a = await s.get(Answer, answer_id)
    if not a:
        raise HTTPException(404, "Answer not found")
    return schemas.TranscriptOut(
        status=a.status,
        language=a.language,
        text=a.edited_text or a.cleaned_text,
        low_confidence_words=a.low_conf_words,
        avg_confidence=a.avg_confidence,
    )


@app.patch("/answers/{answer_id}/transcript")
async def edit_transcript(
    answer_id: int, body: schemas.TranscriptEdit, s: AsyncSession = Depends(get_session)
):
    a = await s.get(Answer, answer_id)
    if not a:
        raise HTTPException(404, "Answer not found")
    if a.status not in ("ready_for_review", "needs_review"):
        raise HTTPException(409, f"Cannot edit transcript while status is '{a.status}'")
    a.edited_text = body.text
    await s.commit()
    return {"status": a.status}


@app.post("/answers/{answer_id}/submit")
async def submit_answer(
    answer_id: int, bg: BackgroundTasks, s: AsyncSession = Depends(get_session)
):
    a = await s.get(Answer, answer_id)
    if not a:
        raise HTTPException(404, "Answer not found")
    if a.status not in ("ready_for_review", "needs_review"):
        raise HTTPException(409, f"Cannot submit while status is '{a.status}'")
    a.status = "scoring"
    await s.commit()
    bg.add_task(run_scoring, answer_id)
    return {"status": "scoring"}


@app.get("/answers/{answer_id}/score")
async def get_score(answer_id: int, s: AsyncSession = Depends(get_session)):
    row = (
        await s.execute(select(Score).where(Score.answer_id == answer_id).order_by(Score.id.desc()))
    ).scalars().first()
    if not row:
        raise HTTPException(404, "No score yet")
    return {
        "criteria_scores": row.criteria_scores,
        "needs_human_review": row.needs_review,
        "llm_model": row.llm_model,
        "rubric_version": row.rubric_version,
    }


STATIC_DIR = Path(__file__).parent / "static"


@app.get("/", include_in_schema=False)
async def home():
    return FileResponse(STATIC_DIR / "index.html")
