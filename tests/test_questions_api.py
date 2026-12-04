import unittest
from fastapi.testclient import TestClient

from app.main import app


class QuestionBankApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def test_health_endpoint(self):
        response = self.client.get("/api/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {"status": "ok", "service": "MockMate Backend"},
        )

    def test_questions_filters_and_hides_reference_answers(self):
        response = self.client.get(
            "/api/questions",
            params={
                "stream": "Computer Science",
                "subject": "DBMS",
                "difficulty": "Easy",
                "limit": 5,
            },
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertIn("questions", payload)
        self.assertGreaterEqual(len(payload["questions"]), 1)

        for item in payload["questions"]:
            self.assertEqual(item["stream"], "Computer Science")
            self.assertEqual(item["subject"], "DBMS")
            self.assertEqual(item["difficulty"], "Easy")
            self.assertIn("question", item)
            self.assertNotIn("reference_answer", item)
            self.assertNotIn("key_concepts", item)

    def test_questions_multi_subject_and_limit(self):
        response = self.client.get(
            "/api/questions",
            params={
                "stream": "Computer Science",
                "subject": "Java,Python",
                "limit": 3,
            },
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(len(payload["questions"]), 3)
        for item in payload["questions"]:
            self.assertIn(item["subject"], {"Java", "Python"})

    def test_questions_empty_match(self):
        response = self.client.get(
            "/api/questions",
            params={"stream": "NonExistentStream"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"questions": [], "total": 0})


if __name__ == "__main__":
    unittest.main()
