from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import InterviewAnswer, InterviewEvaluation, InterviewSession
from app.services.question_bank import get_question_by_id


async def get_owned_session(
    db: AsyncSession,
    session_id: int,
    user_id: int,
    *,
    with_answers: bool = False,
) -> InterviewSession:
    """Fetch a session owned by user_id, or raise 404."""
    stmt = select(InterviewSession).where(
        InterviewSession.id == session_id,
        InterviewSession.user_id == user_id,
    )
    if with_answers:
        stmt = stmt.options(
            selectinload(InterviewSession.answers).selectinload(InterviewAnswer.evaluation)
        )
    sess = (await db.execute(stmt)).scalars().first()
    if not sess:
        raise HTTPException(status_code=404, detail="Interview session not found.")
    return sess


async def get_owned_answer(
    db: AsyncSession,
    session_id: int,
    answer_id: int,
    user_id: int,
) -> InterviewAnswer:
    """Fetch an answer belonging to a session owned by user_id, or raise 404."""
    stmt = (
        select(InterviewAnswer)
        .join(InterviewSession, InterviewAnswer.session_id == InterviewSession.id)
        .options(selectinload(InterviewAnswer.evaluation))
        .where(
            InterviewAnswer.id == answer_id,
            InterviewAnswer.session_id == session_id,
            InterviewSession.user_id == user_id,
        )
    )
    answer = (await db.execute(stmt)).scalars().first()
    if not answer:
        raise HTTPException(status_code=404, detail="Interview answer not found.")
    return answer


def serialize_evaluation(ev: InterviewEvaluation, question_id: str) -> dict:
    question_item = get_question_by_id(question_id)
    return {
        "id": ev.id,
        "answer_id": ev.answer_id,
        "total_score": ev.total_score,
        "correctness": ev.correctness,
        "completeness": ev.completeness,
        "conceptual_understanding": ev.conceptual_understanding,
        "answer_structure": ev.answer_structure,
        "strengths": ev.strengths or [],
        "missing_concepts": ev.missing_concepts or [],
        "suggestions": ev.suggestions,
        "evaluation_feedback": ev.evaluation_feedback,
        "reference_answer": question_item.get("reference_answer") if question_item else None,
        "created_at": ev.created_at,
    }


def serialize_answer(ans: InterviewAnswer) -> dict:
    return {
        "id": ans.id,
        "session_id": ans.session_id,
        "question_id": ans.question_id,
        "question_text": ans.question_text,
        "topic": ans.topic,
        "transcript": ans.transcript,
        "is_skipped": ans.is_skipped,
        "created_at": ans.created_at,
        "evaluation": serialize_evaluation(ans.evaluation, ans.question_id)
        if ans.evaluation
        else None,
    }


def serialize_session_detail(sess: InterviewSession) -> dict:
    return {
        "id": sess.id,
        "user_id": sess.user_id,
        "category": sess.category,
        "stream": sess.stream,
        "subjects": sess.subjects or [],
        "difficulty": sess.difficulty,
        "mode": sess.mode,
        "status": sess.status,
        "total_questions": sess.total_questions,
        "created_at": sess.created_at,
        "completed_at": sess.completed_at,
        "answers": [serialize_answer(ans) for ans in sess.answers],
    }


async def list_user_sessions(
    db: AsyncSession,
    user_id: int,
    limit: int = 20,
    offset: int = 0,
) -> dict:
    total = (
        await db.execute(
            select(func.count(InterviewSession.id)).where(
                InterviewSession.user_id == user_id
            )
        )
    ).scalar_one()

    stmt = (
        select(InterviewSession)
        .options(
            selectinload(InterviewSession.answers).selectinload(InterviewAnswer.evaluation)
        )
        .where(InterviewSession.user_id == user_id)
        .order_by(InterviewSession.created_at.desc(), InterviewSession.id.desc())
        .limit(limit)
        .offset(offset)
    )
    sessions = (await db.execute(stmt)).scalars().all()

    summaries = []
    for sess in sessions:
        answered = [a for a in sess.answers if not a.is_skipped]
        scores = [a.evaluation.total_score for a in answered if a.evaluation is not None]
        avg_score = round(sum(scores) / len(scores), 1) if scores else None
        summaries.append(
            {
                "id": sess.id,
                "user_id": sess.user_id,
                "category": sess.category,
                "stream": sess.stream,
                "subjects": sess.subjects or [],
                "difficulty": sess.difficulty,
                "mode": sess.mode,
                "status": sess.status,
                "total_questions": sess.total_questions,
                "created_at": sess.created_at,
                "completed_at": sess.completed_at,
                "answered_count": len(answered),
                "average_score": avg_score,
            }
        )

    return {
        "sessions": summaries,
        "total": total,
        "limit": limit,
        "offset": offset,
    }


async def complete_owned_session(
    db: AsyncSession,
    session_id: int,
    user_id: int,
) -> InterviewSession:
    sess = await get_owned_session(db, session_id, user_id)
    if sess.status != "completed":
        sess.status = "completed"
        sess.completed_at = datetime.now(timezone.utc)
        await db.commit()
        await db.refresh(sess)
    return sess
