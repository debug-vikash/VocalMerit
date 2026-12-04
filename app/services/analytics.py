from collections import defaultdict
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import InterviewAnswer, InterviewSession
from app.services.question_bank import get_question_by_id


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _resolve_answer_subject(ans: InterviewAnswer, sess: InterviewSession) -> str:
    question_item = get_question_by_id(ans.question_id)
    if question_item and question_item.get("subject"):
        return str(question_item["subject"])
    if sess.subjects and len(sess.subjects) == 1:
        return str(sess.subjects[0])
    return sess.category or "General"


def _status_for_score(avg: float) -> str:
    if avg >= 80:
        return "Strong"
    if avg >= 60:
        return "Good"
    return "Needs improvement"


def _mastery_for_score(avg: float) -> str:
    if avg >= 80:
        return "Strong"
    if avg >= 60:
        return "Developing"
    return "Needs practice"


async def _fetch_user_sessions(db: AsyncSession, user_id: int) -> list[InterviewSession]:
    stmt = (
        select(InterviewSession)
        .options(
            selectinload(InterviewSession.answers).selectinload(InterviewAnswer.evaluation)
        )
        .where(InterviewSession.user_id == user_id)
        .order_by(InterviewSession.created_at.desc(), InterviewSession.id.desc())
    )
    return list((await db.execute(stmt)).scalars().all())


def _session_evaluated_answers(sess: InterviewSession) -> list[InterviewAnswer]:
    return [a for a in sess.answers if not a.is_skipped and a.evaluation is not None]


def _session_average_score(sess: InterviewSession) -> float | None:
    evaluated = _session_evaluated_answers(sess)
    if not evaluated:
        return None
    return round(sum(a.evaluation.total_score for a in evaluated) / len(evaluated), 1)


async def get_dashboard_analytics(db: AsyncSession, user_id: int) -> dict:
    sessions = await _fetch_user_sessions(db, user_id)
    now = datetime.now(timezone.utc)
    week_ago = now - timedelta(days=7)

    total_completed = 0
    total_in_progress = 0
    completed_this_week = 0
    scored_session_scores: list[float] = []

    subject_scores: dict[str, list[int]] = defaultdict(list)
    subject_sessions: dict[str, set[int]] = defaultdict(set)

    for sess in sessions:
        if sess.status == "completed":
            total_completed += 1
            ref_dt = _ensure_utc(sess.completed_at or sess.created_at)
            if ref_dt and ref_dt >= week_ago:
                completed_this_week += 1
        elif sess.status == "in_progress":
            total_in_progress += 1

        sess_score = _session_average_score(sess)
        if sess_score is not None:
            scored_session_scores.append(sess_score)

        for ans in _session_evaluated_answers(sess):
            subj = _resolve_answer_subject(ans, sess)
            subject_scores[subj].append(ans.evaluation.total_score)
            subject_sessions[subj].add(sess.id)

    average_score = (
        round(sum(scored_session_scores) / len(scored_session_scores), 1)
        if scored_session_scores
        else None
    )
    best_score = (
        round(max(scored_session_scores), 1) if scored_session_scores else None
    )

    recent_sessions = []
    for sess in sessions[:5]:
        answered = [a for a in sess.answers if not a.is_skipped]
        recent_sessions.append(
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
                "average_score": _session_average_score(sess),
            }
        )

    subject_summary = []
    for subj, scores in subject_scores.items():
        avg = round(sum(scores) / len(scores), 1)
        subject_summary.append(
            {
                "subject": subj,
                "average_score": avg,
                "evaluated_answers": len(scores),
                "sessions_count": len(subject_sessions[subj]),
                "status": _status_for_score(avg),
            }
        )
    subject_summary.sort(key=lambda item: (item["average_score"], item["subject"]))

    return {
        "total_completed_interviews": total_completed,
        "total_in_progress_interviews": total_in_progress,
        "completed_this_week": completed_this_week,
        "average_score": average_score,
        "best_score": best_score,
        "recent_sessions": recent_sessions,
        "subject_summary": subject_summary,
    }


async def get_performance_analytics(db: AsyncSession, user_id: int) -> dict:
    sessions = await _fetch_user_sessions(db, user_id)
    chronological = list(reversed(sessions))

    total_completed = sum(1 for s in sessions if s.status == "completed")
    evaluated_all: list[tuple[InterviewAnswer, InterviewSession]] = []
    score_trends = []

    for sess in chronological:
        evaluated = _session_evaluated_answers(sess)
        if evaluated:
            avg = round(sum(a.evaluation.total_score for a in evaluated) / len(evaluated), 1)
            score_trends.append(
                {
                    "session_id": sess.id,
                    "date": sess.completed_at or sess.created_at,
                    "category": sess.category,
                    "subjects": sess.subjects or [],
                    "average_score": avg,
                    "evaluated_count": len(evaluated),
                }
            )
            for ans in evaluated:
                evaluated_all.append((ans, sess))

    subject_scores: dict[str, list[int]] = defaultdict(list)
    subject_sessions: dict[str, set[int]] = defaultdict(set)
    topic_scores: dict[str, list[int]] = defaultdict(list)

    for ans, sess in evaluated_all:
        subj = _resolve_answer_subject(ans, sess)
        subject_scores[subj].append(ans.evaluation.total_score)
        subject_sessions[subj].add(sess.id)

        topic = (ans.topic or "").strip()
        if topic:
            topic_scores[topic].append(ans.evaluation.total_score)

    subject_performance = []
    for subj, scores in subject_scores.items():
        subject_performance.append(
            {
                "subject": subj,
                "average_score": round(sum(scores) / len(scores), 1),
                "evaluated_answers": len(scores),
                "sessions_count": len(subject_sessions[subj]),
            }
        )
    subject_performance.sort(key=lambda item: (-item["average_score"], item["subject"]))

    topic_mastery = []
    for topic, scores in topic_scores.items():
        avg = round(sum(scores) / len(scores), 1)
        topic_mastery.append(
            {
                "topic": topic,
                "average_score": avg,
                "evaluated_answers": len(scores),
                "status": _mastery_for_score(avg),
            }
        )
    topic_mastery.sort(key=lambda item: (item["average_score"], item["topic"]))

    rubric_averages = None
    total_eval_count = len(evaluated_all)
    if total_eval_count > 0:
        rubric_averages = {
            "correctness": round(
                sum(ans.evaluation.correctness for ans, _ in evaluated_all) / total_eval_count,
                1,
            ),
            "completeness": round(
                sum(ans.evaluation.completeness for ans, _ in evaluated_all) / total_eval_count,
                1,
            ),
            "conceptual_understanding": round(
                sum(ans.evaluation.conceptual_understanding for ans, _ in evaluated_all)
                / total_eval_count,
                1,
            ),
            "answer_structure": round(
                sum(ans.evaluation.answer_structure for ans, _ in evaluated_all)
                / total_eval_count,
                1,
            ),
        }

    return {
        "total_completed_interviews": total_completed,
        "total_evaluated_answers": total_eval_count,
        "score_trends": score_trends,
        "subject_performance": subject_performance,
        "topic_mastery": topic_mastery,
        "rubric_averages": rubric_averages,
    }
