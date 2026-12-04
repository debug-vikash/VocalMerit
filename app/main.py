import asyncio
import shutil
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi import BackgroundTasks, Depends, FastAPI, File, Form, HTTPException, Query, UploadFile
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app import schemas
from app.config import settings
from app.db import Base, engine, get_session
from app.models import (
    Answer,
    Interview,
    InterviewAnswer,
    InterviewEvaluation,
    InterviewSession,
    Question,
    Score,
    User,
)
from app.pipeline import run_scoring, run_transcription
from app.services.analytics import (
    get_dashboard_analytics,
    get_performance_analytics,
)
from app.services.asr.whisper import get_asr
from app.services.auth import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.services.question_bank import get_question_by_id, query_questions
from app.services.scoring.groq_scorer import GroqEvaluationError, GroqScorer
from app.services.sessions import (
    complete_owned_session,
    get_owned_answer,
    get_owned_session,
    list_user_sessions,
    serialize_answer,
    serialize_evaluation,
    serialize_session_detail,
)
from app.services.transcription import (
    TranscriptionProcessingError,
    TranscriptionValidationError,
    transcribe_uploaded_audio,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    Path(settings.upload_dir).mkdir(parents=True, exist_ok=True)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    await asyncio.to_thread(get_asr().load)
    yield


app = FastAPI(title="Accent-blind Interview Platform", lifespan=lifespan)

ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5174",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "Accept"],
)

ALLOWED_AUDIO = {".wav", ".mp3", ".m4a", ".webm", ".ogg", ".flac", ".mp4"}


@app.get("/api/health")
async def health_check():
    return {"status": "ok", "service": "MockMate Backend"}


@app.post("/api/auth/register", response_model=schemas.AuthTokenOut, status_code=201)
async def register_user(body: schemas.RegisterIn, s: AsyncSession = Depends(get_session)):
    existing = (
        await s.execute(select(User).where(User.email == body.email))
    ).scalars().first()
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    user = User(
        full_name=body.full_name,
        email=body.email,
        hashed_password=hash_password(body.password),
    )
    s.add(user)
    try:
        await s.commit()
    except IntegrityError as exc:
        await s.rollback()
        raise HTTPException(
            status_code=409, detail="An account with this email already exists."
        ) from exc
    await s.refresh(user)

    token = create_access_token(user.id)
    return {"access_token": token, "token_type": "bearer", "user": user}


@app.post("/api/auth/login", response_model=schemas.AuthTokenOut)
async def login_user(body: schemas.LoginIn, s: AsyncSession = Depends(get_session)):
    user = (
        await s.execute(select(User).where(User.email == body.email))
    ).scalars().first()
    if not user or not verify_password(body.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="User account is inactive.")

    token = create_access_token(user.id)
    return {"access_token": token, "token_type": "bearer", "user": user}


@app.get("/api/auth/me", response_model=schemas.UserOut)
async def read_current_user(current_user: User = Depends(get_current_user)):
    return current_user


@app.patch("/api/users/me", response_model=schemas.UserOut)
async def update_current_user(
    body: schemas.UserUpdateIn,
    current_user: User = Depends(get_current_user),
    s: AsyncSession = Depends(get_session),
):
    current_user.full_name = body.full_name
    await s.commit()
    await s.refresh(current_user)
    return current_user


@app.get("/api/questions", response_model=schemas.QuestionBankOut)
async def get_questions(
    stream: str | None = Query(default=None),
    subject: str | None = Query(default=None),
    difficulty: str | None = Query(default=None),
    limit: int = Query(default=10, ge=1, le=50),
):
    items = query_questions(
        stream=stream,
        subject=subject,
        difficulty=difficulty,
        limit=limit,
    )
    return {"questions": items, "total": len(items)}


@app.post("/api/transcribe", response_model=schemas.TranscribeOut)
async def transcribe_audio(
    audio: UploadFile = File(...),
    question_id: str = Form(...),
):
    try:
        return await transcribe_uploaded_audio(audio=audio, question_id=question_id)
    except TranscriptionValidationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    except TranscriptionProcessingError as exc:
        raise HTTPException(status_code=500, detail=exc.message) from exc


@app.post("/api/evaluate", response_model=schemas.EvaluateOut)
async def evaluate_answer(body: schemas.EvaluateIn):
    question_id = (body.question_id or "").strip()
    if not question_id:
        raise HTTPException(status_code=400, detail="question_id is required.")

    question_item = get_question_by_id(question_id)
    if not question_item:
        raise HTTPException(status_code=404, detail=f"Question '{question_id}' not found.")

    scorer = GroqScorer()
    try:
        return await scorer.evaluate_answer(
            question_id=question_item["id"],
            question=question_item["question"],
            reference_answer=question_item.get("reference_answer", ""),
            key_concepts=question_item.get("key_concepts", []),
            transcript=body.transcript,
        )
    except GroqEvaluationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@app.post("/api/sessions", response_model=schemas.InterviewSessionOut, status_code=201)
async def create_interview_session(
    body: schemas.SessionCreateIn,
    current_user: User = Depends(get_current_user),
    s: AsyncSession = Depends(get_session),
):
    sess = InterviewSession(
        user_id=current_user.id,
        category=body.category,
        stream=body.stream,
        subjects=body.subjects,
        difficulty=body.difficulty,
        mode=body.mode,
        total_questions=body.total_questions,
        status="in_progress",
    )
    s.add(sess)
    await s.commit()
    await s.refresh(sess)
    return sess


@app.get("/api/sessions", response_model=schemas.InterviewSessionListOut)
async def get_user_sessions(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    s: AsyncSession = Depends(get_session),
):
    return await list_user_sessions(s, current_user.id, limit=limit, offset=offset)


@app.get("/api/sessions/{session_id}", response_model=schemas.InterviewSessionDetailOut)
async def get_session_detail(
    session_id: int,
    current_user: User = Depends(get_current_user),
    s: AsyncSession = Depends(get_session),
):
    sess = await get_owned_session(s, session_id, current_user.id, with_answers=True)
    return serialize_session_detail(sess)


@app.post(
    "/api/sessions/{session_id}/answers",
    response_model=schemas.InterviewAnswerOut,
    status_code=201,
)
async def save_session_answer(
    session_id: int,
    body: schemas.SessionAnswerIn,
    current_user: User = Depends(get_current_user),
    s: AsyncSession = Depends(get_session),
):
    await get_owned_session(s, session_id, current_user.id)

    question_item = get_question_by_id(body.question_id)
    if not question_item:
        raise HTTPException(
            status_code=404, detail=f"Question '{body.question_id}' not found."
        )

    existing = (
        await s.execute(
            select(InterviewAnswer).where(
                InterviewAnswer.session_id == session_id,
                InterviewAnswer.question_id == question_item["id"],
            )
        )
    ).scalars().first()

    if existing:
        existing.transcript = body.transcript
        existing.is_skipped = body.is_skipped
        existing.question_text = question_item["question"]
        existing.topic = question_item.get("topic")
        await s.commit()
        await s.refresh(existing)
        ans = await get_owned_answer(s, session_id, existing.id, current_user.id)
        return serialize_answer(ans)

    ans = InterviewAnswer(
        session_id=session_id,
        question_id=question_item["id"],
        question_text=question_item["question"],
        topic=question_item.get("topic"),
        transcript=body.transcript,
        is_skipped=body.is_skipped,
    )
    s.add(ans)
    await s.commit()
    ans = await get_owned_answer(s, session_id, ans.id, current_user.id)
    return serialize_answer(ans)


@app.post(
    "/api/sessions/{session_id}/answers/{answer_id}/evaluate",
    response_model=schemas.InterviewEvaluationOut,
)
async def evaluate_and_persist_answer(
    session_id: int,
    answer_id: int,
    current_user: User = Depends(get_current_user),
    s: AsyncSession = Depends(get_session),
):
    ans = await get_owned_answer(s, session_id, answer_id, current_user.id)

    if ans.evaluation is not None:
        return serialize_evaluation(ans.evaluation, ans.question_id)

    question_item = get_question_by_id(ans.question_id)
    if not question_item:
        raise HTTPException(
            status_code=404, detail=f"Question '{ans.question_id}' not found."
        )

    scorer = GroqScorer()
    try:
        result = await scorer.evaluate_answer(
            question_id=question_item["id"],
            question=question_item["question"],
            reference_answer=question_item.get("reference_answer", ""),
            key_concepts=question_item.get("key_concepts", []),
            transcript=ans.transcript,
        )
    except GroqEvaluationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    ev = InterviewEvaluation(
        answer_id=ans.id,
        total_score=result["total_score"],
        correctness=result["correctness"],
        completeness=result["completeness"],
        conceptual_understanding=result["conceptual_understanding"],
        answer_structure=result["answer_structure"],
        strengths=result["strengths"],
        missing_concepts=result["missing_concepts"],
        suggestions=result["improvement_suggestion"],
        evaluation_feedback=result["overall_feedback"],
    )
    s.add(ev)
    try:
        await s.commit()
    except IntegrityError:
        await s.rollback()
        refreshed = await get_owned_answer(s, session_id, answer_id, current_user.id)
        if refreshed.evaluation is not None:
            return serialize_evaluation(refreshed.evaluation, refreshed.question_id)
        raise

    await s.refresh(ev)
    return serialize_evaluation(ev, ans.question_id)


@app.patch("/api/sessions/{session_id}/complete", response_model=schemas.InterviewSessionOut)
async def complete_interview_session(
    session_id: int,
    current_user: User = Depends(get_current_user),
    s: AsyncSession = Depends(get_session),
):
    return await complete_owned_session(s, session_id, current_user.id)


@app.get("/api/analytics/dashboard", response_model=schemas.DashboardAnalyticsOut)
async def read_dashboard_analytics(
    current_user: User = Depends(get_current_user),
    s: AsyncSession = Depends(get_session),
):
    return await get_dashboard_analytics(s, current_user.id)


@app.get("/api/analytics/performance", response_model=schemas.PerformanceAnalyticsOut)
async def read_performance_analytics(
    current_user: User = Depends(get_current_user),
    s: AsyncSession = Depends(get_session),
):
    return await get_performance_analytics(s, current_user.id)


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
