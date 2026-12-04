import asyncio
import json
import os
import tempfile
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.db import Base, get_session
from app.main import app


def _make_groq_response(
    correctness: int,
    completeness: int,
    conceptual: int,
    structure: int,
) -> MagicMock:
    resp = MagicMock(spec=httpx.Response)
    resp.status_code = 200
    resp.headers = {}
    content = {
        "correctness": correctness,
        "completeness": completeness,
        "conceptual_understanding": conceptual,
        "answer_structure": structure,
        "strengths": ["Clear answer"],
        "missing_concepts": [],
        "evidence_quotes": [],
        "improvement_suggestion": "Keep practicing.",
        "overall_feedback": "Good explanation.",
    }
    payload = {"choices": [{"message": {"content": json.dumps(content)}}]}
    resp.json.return_value = payload
    resp.text = json.dumps(payload)
    return resp


class AnalyticsApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        fd, cls._db_path = tempfile.mkstemp(suffix=".db")
        os.close(fd)

        cls._engine = create_async_engine(f"sqlite+aiosqlite:///{cls._db_path}")
        cls._session_local = async_sessionmaker(cls._engine, expire_on_commit=False)

        async def _create_tables():
            async with cls._engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)

        asyncio.run(_create_tables())

        async def _override_get_session():
            async with cls._session_local() as session:
                yield session

        cls._jwt_patch = patch(
            "app.services.auth.settings.jwt_secret_key",
            "test-only-secret-key-for-analytics-tests-32bytes",
        )
        cls._jwt_patch.start()

        app.dependency_overrides[get_session] = _override_get_session
        cls._client_cm = TestClient(app)
        cls.client = cls._client_cm.__enter__()

        reg_a = cls.client.post(
            "/api/auth/register",
            json={
                "full_name": "Analytics User A",
                "email": "analytics-a@example.com",
                "password": "Password123",
            },
        )
        cls.headers_a = {"Authorization": f"Bearer {reg_a.json()['access_token']}"}

        reg_b = cls.client.post(
            "/api/auth/register",
            json={
                "full_name": "Analytics User B",
                "email": "analytics-b@example.com",
                "password": "Password123",
            },
        )
        cls.headers_b = {"Authorization": f"Bearer {reg_b.json()['access_token']}"}

    @classmethod
    def tearDownClass(cls):
        cls._client_cm.__exit__(None, None, None)
        app.dependency_overrides.pop(get_session, None)
        cls._jwt_patch.stop()
        asyncio.run(cls._engine.dispose())
        if os.path.exists(cls._db_path):
            os.remove(cls._db_path)

    def test_01_unauthenticated_returns_401(self):
        self.assertEqual(self.client.get("/api/analytics/dashboard").status_code, 401)
        self.assertEqual(self.client.get("/api/analytics/performance").status_code, 401)

    def test_02_empty_analytics_for_new_user(self):
        dash = self.client.get("/api/analytics/dashboard", headers=self.headers_b).json()
        self.assertEqual(dash["total_completed_interviews"], 0)
        self.assertEqual(dash["total_in_progress_interviews"], 0)
        self.assertIsNone(dash["average_score"])
        self.assertIsNone(dash["best_score"])
        self.assertEqual(dash["recent_sessions"], [])

        perf = self.client.get("/api/analytics/performance", headers=self.headers_b).json()
        self.assertEqual(perf["total_completed_interviews"], 0)
        self.assertEqual(perf["total_evaluated_answers"], 0)
        self.assertIsNone(perf["rubric_averages"])

    def test_03_dashboard_and_performance_aggregations_and_isolation(self):
        # Session 1 for User A: completed, evaluated (java-01 -> 80, py-01 -> 60 => avg 70.0)
        s1 = self.client.post(
            "/api/sessions",
            json={
                "category": "Technical",
                "stream": "Computer Science",
                "subjects": ["Java", "Python"],
                "difficulty": "Easy",
                "mode": "Voice interview",
                "total_questions": 2,
            },
            headers=self.headers_a,
        ).json()["id"]

        a1 = self.client.post(
            f"/api/sessions/{s1}/answers",
            json={
                "question_id": "java-01",
                "transcript": "Java equals and hashCode explanation with enough words.",
            },
            headers=self.headers_a,
        ).json()["id"]
        a2 = self.client.post(
            f"/api/sessions/{s1}/answers",
            json={
                "question_id": "py-01",
                "transcript": "Python list is mutable and tuple is immutable sequence.",
            },
            headers=self.headers_a,
        ).json()["id"]

        with patch("app.services.scoring.groq_scorer.settings.groq_api_key", "test-key"), \
             patch(
                 "httpx.AsyncClient.post",
                 new=AsyncMock(return_value=_make_groq_response(32, 24, 16, 8)),
             ):
            self.client.post(
                f"/api/sessions/{s1}/answers/{a1}/evaluate", headers=self.headers_a
            )

        with patch("app.services.scoring.groq_scorer.settings.groq_api_key", "test-key"), \
             patch(
                 "httpx.AsyncClient.post",
                 new=AsyncMock(return_value=_make_groq_response(24, 18, 12, 6)),
             ):
            self.client.post(
                f"/api/sessions/{s1}/answers/{a2}/evaluate", headers=self.headers_a
            )

        self.client.patch(f"/api/sessions/{s1}/complete", headers=self.headers_a)

        # Session 2 for User A: completed, evaluated (java-02 -> 90)
        s2 = self.client.post(
            "/api/sessions",
            json={
                "category": "Technical",
                "stream": "Computer Science",
                "subjects": ["Java"],
                "difficulty": "Medium",
                "mode": "Text practice",
                "total_questions": 1,
            },
            headers=self.headers_a,
        ).json()["id"]
        a3 = self.client.post(
            f"/api/sessions/{s2}/answers",
            json={
                "question_id": "java-02",
                "transcript": "HashMap converts buckets to red-black tree and ConcurrentHashMap locks bins.",
            },
            headers=self.headers_a,
        ).json()["id"]
        with patch("app.services.scoring.groq_scorer.settings.groq_api_key", "test-key"), \
             patch(
                 "httpx.AsyncClient.post",
                 new=AsyncMock(return_value=_make_groq_response(36, 27, 18, 9)),
             ):
            self.client.post(
                f"/api/sessions/{s2}/answers/{a3}/evaluate", headers=self.headers_a
            )
        self.client.patch(f"/api/sessions/{s2}/complete", headers=self.headers_a)

        # Session 3 for User A: in_progress, unevaluated (must NOT affect averages!)
        s3 = self.client.post(
            "/api/sessions",
            json={
                "category": "Technical",
                "stream": "Computer Science",
                "subjects": ["DBMS"],
                "difficulty": "Easy",
                "mode": "Voice interview",
                "total_questions": 1,
            },
            headers=self.headers_a,
        ).json()["id"]
        self.client.post(
            f"/api/sessions/{s3}/answers",
            json={"question_id": "java-01", "transcript": "", "is_skipped": True},
            headers=self.headers_a,
        )

        # Verify User A Dashboard
        dash_a = self.client.get("/api/analytics/dashboard", headers=self.headers_a).json()
        self.assertEqual(dash_a["total_completed_interviews"], 2)
        self.assertEqual(dash_a["total_in_progress_interviews"], 1)
        self.assertEqual(dash_a["completed_this_week"], 2)
        # Session scores: 70.0 and 90.0 -> avg 80.0, best 90.0
        self.assertEqual(dash_a["average_score"], 80.0)
        self.assertEqual(dash_a["best_score"], 90.0)
        self.assertEqual(len(dash_a["recent_sessions"]), 3)

        # Verify User A Performance
        perf_a = self.client.get("/api/analytics/performance", headers=self.headers_a).json()
        self.assertEqual(perf_a["total_completed_interviews"], 2)
        self.assertEqual(perf_a["total_evaluated_answers"], 3)
        self.assertEqual(len(perf_a["score_trends"]), 2)
        self.assertEqual(perf_a["score_trends"][0]["average_score"], 70.0)
        self.assertEqual(perf_a["score_trends"][1]["average_score"], 90.0)

        subjects_map = {item["subject"]: item for item in perf_a["subject_performance"]}
        self.assertEqual(subjects_map["Java"]["average_score"], 85.0)  # (80 + 90) / 2
        self.assertEqual(subjects_map["Python"]["average_score"], 60.0)

        # Rubric averages across (32,24,16,8), (24,18,12,6), (36,27,18,9):
        # correctness: (32+24+36)/3 = 30.7
        self.assertEqual(perf_a["rubric_averages"]["correctness"], 30.7)
        self.assertEqual(perf_a["rubric_averages"]["completeness"], 23.0)
        self.assertEqual(perf_a["rubric_averages"]["conceptual_understanding"], 15.3)
        self.assertEqual(perf_a["rubric_averages"]["answer_structure"], 7.7)

        # Verify User B remains isolated (still 0!)
        dash_b = self.client.get("/api/analytics/dashboard", headers=self.headers_b).json()
        self.assertEqual(dash_b["total_completed_interviews"], 0)
        self.assertIsNone(dash_b["average_score"])


if __name__ == "__main__":
    unittest.main()
