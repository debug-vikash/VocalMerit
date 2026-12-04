import json
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
from fastapi.testclient import TestClient

from app.main import app
from app.services.question_bank import get_question_by_id


def _make_groq_response(status_code: int, payload: dict | str, headers: dict | None = None) -> MagicMock:
    resp = MagicMock(spec=httpx.Response)
    resp.status_code = status_code
    resp.headers = headers or {}
    if isinstance(payload, dict):
        resp.json.return_value = payload
        resp.text = json.dumps(payload)
    else:
        resp.json.side_effect = ValueError("Invalid JSON")
        resp.text = payload
    return resp


class EvaluateApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._client_cm = TestClient(app)
        cls.client = cls._client_cm.__enter__()

    @classmethod
    def tearDownClass(cls):
        cls._client_cm.__exit__(None, None, None)

    def test_question_lookup_returns_trusted_reference_data(self):
        item = get_question_by_id("java-01")
        self.assertIsNotNone(item)
        self.assertEqual(item["id"], "java-01")
        self.assertIn("reference_answer", item)
        self.assertIn("key_concepts", item)
        self.assertGreaterEqual(len(item["key_concepts"]), 1)

        self.assertIsNone(get_question_by_id("non-existent-id"))
        self.assertIsNone(get_question_by_id("   "))

    def test_evaluate_with_mocked_groq_and_score_calculation(self):
        transcript = (
            "Double equals compares object references or primitive values, "
            "while dot equals checks logical equality when overridden."
        )
        groq_content = json.dumps(
            {
                "correctness": 36,
                "completeness": 22,
                "conceptual_understanding": 16,
                "answer_structure": 8,
                "strengths": ["Distinguished reference equality from logical equality"],
                "missing_concepts": ["hashCode contract", "HashMap"],
                "evidence_quotes": [
                    "Double equals compares object references or primitive values",
                    "This quote was invented and is not in transcript",
                ],
                "improvement_suggestion": "Explain why hashCode() must also be overridden.",
                "overall_feedback": "Good explanation of == vs .equals(), missing hashCode() details.",
            }
        )
        mock_resp = _make_groq_response(
            200,
            {"choices": [{"message": {"content": groq_content}}]},
        )

        with patch("app.services.scoring.groq_scorer.settings.groq_api_key", "test-key"), \
             patch("httpx.AsyncClient.post", new=AsyncMock(return_value=mock_resp)) as mock_post:
            response = self.client.post(
                "/api/evaluate",
                json={"question_id": "java-01", "transcript": transcript},
            )

        self.assertEqual(response.status_code, 200, response.text)
        data = response.json()
        self.assertEqual(data["question_id"], "java-01")
        self.assertEqual(data["correctness"], 36)
        self.assertEqual(data["completeness"], 22)
        self.assertEqual(data["conceptual_understanding"], 16)
        self.assertEqual(data["answer_structure"], 8)
        self.assertEqual(data["total_score"], 36 + 22 + 16 + 8)
        self.assertEqual(
            data["evidence_quotes"],
            ["Double equals compares object references or primitive values"],
        )
        self.assertIn("hashCode contract", data["missing_concepts"])
        self.assertIn("reference_answer", data)
        self.assertTrue(data["reference_answer"])

        # Confirm trusted reference_answer was sent to Groq from backend
        sent_payload = mock_post.call_args.kwargs["json"]
        user_msg = sent_payload["messages"][1]["content"]
        self.assertIn("Reference Answer:", user_msg)
        self.assertIn("Key Concepts:", user_msg)

    def test_evaluate_clamps_out_of_range_scores_and_sums_total(self):
        groq_content = json.dumps(
            {
                "correctness": 99,
                "completeness": 30,
                "conceptual_understanding": -5,
                "answer_structure": 12,
                "strengths": ["Clear structure"],
                "missing_concepts": [],
                "evidence_quotes": [],
                "improvement_suggestion": "None",
                "overall_feedback": "Solid answer.",
            }
        )
        mock_resp = _make_groq_response(
            200,
            {"choices": [{"message": {"content": groq_content}}]},
        )

        with patch("app.services.scoring.groq_scorer.settings.groq_api_key", "test-key"), \
             patch("httpx.AsyncClient.post", new=AsyncMock(return_value=mock_resp)):
            response = self.client.post(
                "/api/evaluate",
                json={
                    "question_id": "java-01",
                    "transcript": "This is a detailed answer about equals and hashCode in Java.",
                },
            )

        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["correctness"], 40)
        self.assertEqual(data["completeness"], 30)
        self.assertEqual(data["conceptual_understanding"], 0)
        self.assertEqual(data["answer_structure"], 10)
        self.assertEqual(data["total_score"], 80)

    def test_evaluate_missing_api_key(self):
        with patch("app.services.scoring.groq_scorer.settings.groq_api_key", ""):
            response = self.client.post(
                "/api/evaluate",
                json={
                    "question_id": "java-01",
                    "transcript": "Java uses == for references and equals for object equality.",
                },
            )

        self.assertEqual(response.status_code, 503)
        self.assertIn("groq_api_key", response.json()["detail"].lower())

    def test_evaluate_empty_transcript_returns_zero_without_calling_groq(self):
        with patch("httpx.AsyncClient.post", new=AsyncMock()) as mock_post:
            response = self.client.post(
                "/api/evaluate",
                json={"question_id": "java-01", "transcript": "   "},
            )

        mock_post.assert_not_called()
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["total_score"], 0)
        self.assertEqual(data["correctness"], 0)
        self.assertEqual(data["completeness"], 0)
        self.assertEqual(data["conceptual_understanding"], 0)
        self.assertEqual(data["answer_structure"], 0)
        self.assertGreaterEqual(len(data["missing_concepts"]), 1)

    def test_evaluate_invalid_question_id(self):
        response = self.client.post(
            "/api/evaluate",
            json={
                "question_id": "unknown-999",
                "transcript": "Some valid length answer for testing invalid question id.",
            },
        )
        self.assertEqual(response.status_code, 404)

    def test_evaluate_groq_timeout(self):
        with patch("app.services.scoring.groq_scorer.settings.groq_api_key", "test-key"), \
             patch("httpx.AsyncClient.post", new=AsyncMock(side_effect=httpx.ReadTimeout("timed out"))):
            response = self.client.post(
                "/api/evaluate",
                json={
                    "question_id": "java-01",
                    "transcript": "Java compares references with == and logical equality with equals.",
                },
            )

        self.assertEqual(response.status_code, 504)
        self.assertIn("timed out", response.json()["detail"].lower())

    def test_evaluate_groq_rate_limit_429(self):
        rate_resp = _make_groq_response(429, {"error": "rate limit"}, headers={"retry-after": "0"})

        with patch("app.services.scoring.groq_scorer.settings.groq_api_key", "test-key"), \
             patch("app.services.scoring.groq_scorer.asyncio.sleep", new=AsyncMock()), \
             patch("httpx.AsyncClient.post", new=AsyncMock(return_value=rate_resp)):
            response = self.client.post(
                "/api/evaluate",
                json={
                    "question_id": "java-01",
                    "transcript": "Java compares references with == and logical equality with equals.",
                },
            )

        self.assertEqual(response.status_code, 429)
        self.assertIn("rate limit", response.json()["detail"].lower())

    def test_evaluate_malformed_json_response(self):
        bad_resp = _make_groq_response(
            200,
            {"choices": [{"message": {"content": "not valid json {{"}}]},
        )

        with patch("app.services.scoring.groq_scorer.settings.groq_api_key", "test-key"), \
             patch("httpx.AsyncClient.post", new=AsyncMock(return_value=bad_resp)):
            response = self.client.post(
                "/api/evaluate",
                json={
                    "question_id": "java-01",
                    "transcript": "Java compares references with == and logical equality with equals.",
                },
            )

        self.assertEqual(response.status_code, 502)
        self.assertIn("malformed", response.json()["detail"].lower())


if __name__ == "__main__":
    unittest.main()
