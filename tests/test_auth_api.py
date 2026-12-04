import asyncio
import os
import tempfile
import unittest
from datetime import timedelta
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.db import Base, get_session
from app.main import app
from app.models import User
from app.services.auth import create_access_token


class AuthApiTests(unittest.TestCase):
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
            "test-only-secret-key-for-isolated-unit-tests-32bytes",
        )
        cls._jwt_patch.start()

        app.dependency_overrides[get_session] = _override_get_session
        cls._client_cm = TestClient(app)
        cls.client = cls._client_cm.__enter__()

    @classmethod
    def tearDownClass(cls):
        cls._client_cm.__exit__(None, None, None)
        app.dependency_overrides.pop(get_session, None)
        cls._jwt_patch.stop()
        asyncio.run(cls._engine.dispose())
        if os.path.exists(cls._db_path):
            os.remove(cls._db_path)

    def test_01_register_success_and_password_hashed(self):
        response = self.client.post(
            "/api/auth/register",
            json={
                "full_name": "Aarav Sharma",
                "email": "Aarav@Example.com",
                "password": "StrongPassword123",
            },
        )
        self.assertEqual(response.status_code, 201, response.text)
        payload = response.json()
        self.assertEqual(payload["token_type"], "bearer")
        self.assertTrue(payload["access_token"])
        user_out = payload["user"]
        self.assertEqual(user_out["email"], "aarav@example.com")
        self.assertEqual(user_out["full_name"], "Aarav Sharma")
        self.assertTrue(user_out["is_active"])
        self.assertNotIn("hashed_password", user_out)
        self.assertNotIn("password", user_out)

        async def _fetch_user():
            async with self._session_local() as s:
                return (
                    await s.execute(select(User).where(User.email == "aarav@example.com"))
                ).scalars().first()

        db_user = asyncio.run(_fetch_user())
        self.assertIsNotNone(db_user)
        self.assertNotEqual(db_user.hashed_password, "StrongPassword123")
        self.assertTrue(db_user.hashed_password.startswith("$argon2id$"))

    def test_02_register_duplicate_email_rejected(self):
        response = self.client.post(
            "/api/auth/register",
            json={
                "full_name": "Another User",
                "email": "aarav@example.com",
                "password": "AnotherPassword123",
            },
        )
        self.assertEqual(response.status_code, 409)

    def test_03_register_weak_password_rejected(self):
        response = self.client.post(
            "/api/auth/register",
            json={
                "full_name": "Weak User",
                "email": "weak@example.com",
                "password": "short",
            },
        )
        self.assertEqual(response.status_code, 422)

    def test_04_login_success_and_invalid_password_rejected(self):
        ok_resp = self.client.post(
            "/api/auth/login",
            json={"email": "aarav@example.com", "password": "StrongPassword123"},
        )
        self.assertEqual(ok_resp.status_code, 200, ok_resp.text)
        self.assertTrue(ok_resp.json()["access_token"])
        self.assertEqual(ok_resp.json()["user"]["email"], "aarav@example.com")

        bad_resp = self.client.post(
            "/api/auth/login",
            json={"email": "aarav@example.com", "password": "WrongPassword123"},
        )
        self.assertEqual(bad_resp.status_code, 401)

    def test_05_me_authenticated_and_unauthenticated(self):
        unauth = self.client.get("/api/auth/me")
        self.assertEqual(unauth.status_code, 401)

        login_resp = self.client.post(
            "/api/auth/login",
            json={"email": "aarav@example.com", "password": "StrongPassword123"},
        )
        token = login_resp.json()["access_token"]

        me_resp = self.client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {token}"},
        )
        self.assertEqual(me_resp.status_code, 200, me_resp.text)
        self.assertEqual(me_resp.json()["email"], "aarav@example.com")
        self.assertNotIn("hashed_password", me_resp.json())

    def test_06_invalid_and_expired_jwt_rejected(self):
        invalid_resp = self.client.get(
            "/api/auth/me",
            headers={"Authorization": "Bearer not.a.valid.jwt"},
        )
        self.assertEqual(invalid_resp.status_code, 401)

        expired_token = create_access_token(1, expires_delta=timedelta(seconds=-10))
        expired_resp = self.client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {expired_token}"},
        )
        self.assertEqual(expired_resp.status_code, 401)
        self.assertIn("expired", expired_resp.json()["detail"].lower())

    def test_07_profile_update_full_name_and_reject_email_change(self):
        login_resp = self.client.post(
            "/api/auth/login",
            json={"email": "aarav@example.com", "password": "StrongPassword123"},
        )
        token = login_resp.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        patch_resp = self.client.patch(
            "/api/users/me",
            json={"full_name": "Aarav S. Updated"},
            headers=headers,
        )
        self.assertEqual(patch_resp.status_code, 200, patch_resp.text)
        self.assertEqual(patch_resp.json()["full_name"], "Aarav S. Updated")
        self.assertEqual(patch_resp.json()["email"], "aarav@example.com")

        forbidden_email_resp = self.client.patch(
            "/api/users/me",
            json={"full_name": "Aarav", "email": "hacked@example.com"},
            headers=headers,
        )
        self.assertEqual(forbidden_email_resp.status_code, 422)


if __name__ == "__main__":
    unittest.main()
