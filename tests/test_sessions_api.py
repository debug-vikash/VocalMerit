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


def _make_groq_response(content: dict) -> MagicMock:
    resp = MagicMock(spec=httpx.Response)
    resp.status_code = 200
    resp.headers = {}
    payload = {"choices": [{"message": {"content": json.dumps(content)}}]}
    resp.json.return_value = payload
    resp.text = json.dumps(payload)
    return resp


class SessionsApiTests(unittest.TestCase):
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
            "test-only-secret-key-for-session-tests-32bytes",
        )
        cls._jwt_patch.start()

        app.dependency_overrides[get_session] = _override_get_session
        cls._client_cm = TestClient(app)
        cls.client = cls._client_cm.__enter__()

        # Register User A and User B
        reg_a = cls.client.post(
            "/api/auth/register",
            json={
                "full_name": "User Alpha",
                "email": "alpha@example.com",
                "password": "Password123",
            },
        )
        cls.token_a = reg_a.json()["access_token"]
        cls.headers_a = {"Authorization": f"Bearer {cls.token_a}"}

        reg_b = cls.client.post(
            "/api/auth/register",
            json={
                "full_name": "User Beta",
                "email": "beta@example.com",
                "password": "Password123",
            },
        )
        cls.token_b = reg_b.json()["access_token"]
        cls.headers_b = {"Authorization": f"Bearer {cls.token_b}"}

    @classmethod
    def tearDownClass(cls):
        cls._client_cm.__exit__(None, None, None)
        app.dependency_overrides.pop(get_session, None)
        cls._jwt_patch.stop()
        asyncio.run(cls._engine.dispose())
        if os.path.exists(cls._db_path):
            os.remove(cls._db_path)

    def test_01_unauthenticated_requests_rejected(self):
        self.assertEqual(self.client.get("/api/sessions").status_code, 401)
        self.assertEqual(
            self.client.post("/api/sessions", json={"total_questions": 3}).status_code,
            401,
        )
        self.assertEqual(self.client.get("/api/sessions/1").status_code, 401)

    def test_02_full_session_lifecycle_and_ownership(self):
        # 1. Create session for User A
        create_resp = self.client.post(
            "/api/sessions",
            json={
                "category": "Technical",
                "stream": "Computer Science",
                "subjects": ["Java"],
                "difficulty": "Easy",
                "mode": "Voice interview",
                "total_questions": 2,
            },
            headers=self.headers_a,
        )
        self.assertEqual(create_resp.status_code, 201, create_resp.text)
        session_a = create_resp.json()
        session_id = session_a["id"]
        self.assertEqual(session_a["status"], "in_progress")
        self.assertEqual(session_a["total_questions"], 2)

        # Create session for User B
        create_b = self.client.post(
            "/api/sessions",
            json={
                "category": "Technical",
                "stream": "Computer Science",
                "subjects": ["Python"],
                "difficulty": "Medium",
                "mode": "Text practice",
                "total_questions": 1,
            },
            headers=self.headers_b,
        )
        self.assertEqual(create_b.status_code, 201)
        session_b_id = create_b.json()["id"]

        # 2. List sessions returns only current user's sessions
        list_a = self.client.get("/api/sessions", headers=self.headers_a).json()
        self.assertEqual(list_a["total"], 1)
        self.assertEqual(list_a["sessions"][0]["id"], session_id)

        list_b = self.client.get("/api/sessions", headers=self.headers_b).json()
        self.assertEqual(list_b["total"], 1)
        self.assertEqual(list_b["sessions"][0]["id"], session_b_id)

        # 3. Save answer for User A's session
        ans_resp = self.client.post(
            f"/api/sessions/{session_id}/answers",
            json={
                "question_id": "java-01",
                "transcript": "Double equals compares references while equals compares logical equality and hashCode keeps HashMap consistent.",
                "is_skipped": False,
            },
            headers=self.headers_a,
        )
        self.assertEqual(ans_resp.status_code, 201, ans_resp.text)
        ans_data = ans_resp.json()
        answer_id = ans_data["id"]
        self.assertEqual(ans_data["question_id"], "java-01")
        self.assertIn("==", ans_data["question_text"])

        # 4. Ownership check: User B cannot read, save answer to, evaluate, or complete User A's session
        self.assertEqual(
            self.client.get(f"/api/sessions/{session_id}", headers=self.headers_b).status_code,
            404,
        )
        self.assertEqual(
            self.client.post(
                f"/api/sessions/{session_id}/answers",
                json={"question_id": "java-01", "transcript": "hijack"},
                headers=self.headers_b,
            ).status_code,
            404,
        )
        self.assertEqual(
            self.client.post(
                f"/api/sessions/{session_id}/answers/{answer_id}/evaluate",
                headers=self.headers_b,
            ).status_code,
            404,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/sessions/{session_id}/complete",
                headers=self.headers_b,
            ).status_code,
            404,
        )

        # 5. Evaluate and persist answer (mocked Groq)
        mock_resp = _make_groq_response(
            {
                "correctness": 38,
                "completeness": 27,
                "conceptual_understanding": 18,
                "answer_structure": 9,
                "strengths": ["Covered == vs .equals() and hashCode"],
                "missing_concepts": [],
                "evidence_quotes": ["Double equals compares references"],
                "improvement_suggestion": "Mention primitive comparison briefly.",
                "overall_feedback": "Clear and accurate explanation.",
            }
        )
        with patch("app.services.scoring.groq_scorer.settings.groq_api_key", "test-key"), \
             patch("httpx.AsyncClient.post", new=AsyncMock(return_value=mock_resp)) as mock_post:
            eval_resp = self.client.post(
                f"/api/sessions/{session_id}/answers/{answer_id}/evaluate",
                headers=self.headers_a,
            )
            self.assertEqual(eval_resp.status_code, 200, eval_resp.text)
            eval_data = eval_resp.json()
            self.assertEqual(eval_data["total_score"], 92)
            self.assertEqual(eval_data["correctness"], 38)
            self.assertIn("reference_answer", eval_data)
            self.assertEqual(mock_post.call_count, 1)

            # Second evaluate call must return persisted evaluation without calling Groq again
            eval_resp_2 = self.client.post(
                f"/api/sessions/{session_id}/answers/{answer_id}/evaluate",
                headers=self.headers_a,
            )
            self.assertEqual(eval_resp_2.status_code, 200)
            self.assertEqual(eval_resp_2.json()["id"], eval_data["id"])
            self.assertEqual(mock_post.call_count, 1)

        # 6. Complete session
        complete_resp = self.client.patch(
            f"/api/sessions/{session_id}/complete",
            headers=self.headers_a,
        )
        self.assertEqual(complete_resp.status_code, 200, complete_resp.text)
        self.assertEqual(complete_resp.json()["status"], "completed")
        self.assertIsNotNone(complete_resp.json()["completed_at"])

        # 7. Retrieve full session detail
        detail_resp = self.client.get(
            f"/api/sessions/{session_id}",
            headers=self.headers_a,
        )
        self.assertEqual(detail_resp.status_code, 200, detail_resp.text)
        detail = detail_resp.json()
        self.assertEqual(detail["status"], "completed")
        self.assertEqual(len(detail["answers"]), 1)
        self.assertEqual(detail["answers"][0]["evaluation"]["total_score"], 92)

        # 8. List sessions now includes average_score & answered_count
        list_a_after = self.client.get("/api/sessions", headers=self.headers_a).json()
        self.assertEqual(list_a_after["sessions"][0]["answered_count"], 1)
        self.assertEqual(list_a_after["sessions"][0]["average_score"], 92.0)


if __name__ == "__main__":
    unittest.main()
