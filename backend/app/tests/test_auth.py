from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.database import SessionLocal
from app.main import app
from app.models.user import User


def _cleanup_user(email: str) -> None:
    with SessionLocal() as db:
        u = db.query(User).filter(User.email == email).first()
        if u is not None:
            db.delete(u)
            db.commit()


def test_signup_login_logout_and_judge_signin() -> None:
    email = "researcher.auth.test@signalsentry.local"
    _cleanup_user(email)

    with TestClient(app) as client:
        # 1. Missing token -> 401
        me_unauth = client.get("/api/auth/me")
        assert me_unauth.status_code == 401

        # 2. Signup new researcher
        up = client.post(
            "/api/auth/signup",
            json={
                "full_name": "Dr. Ada Tester",
                "email": email,
                "password": "Password123",
                "organization": "BioEng Lab",
                "role": "researcher",
            },
        )
        assert up.status_code == 201
        tok = up.json()["token"]
        assert up.json()["user"]["role"] == "researcher"

        # 3. Duplicate signup -> 409
        dup = client.post(
            "/api/auth/signup",
            json={
                "full_name": "Dr. Ada Tester",
                "email": email,
                "password": "Password123",
            },
        )
        assert dup.status_code == 409

        # 4. /me with bearer token -> 200
        me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {tok}"})
        assert me.status_code == 200
        assert me.json()["email"] == email

        # 5. Wrong password login -> 401
        bad = client.post("/api/auth/login", json={"email": email, "password": "wrong"})
        assert bad.status_code == 401

        # 6. Correct password login -> 200
        good = client.post("/api/auth/login", json={"email": email, "password": "Password123"})
        assert good.status_code == 200
        tok2 = good.json()["token"]

        # 7. Logout invalidates token
        out = client.post("/api/auth/logout", headers={"Authorization": f"Bearer {tok2}"})
        assert out.status_code == 200
        me_after = client.get("/api/auth/me", headers={"Authorization": f"Bearer {tok2}"})
        assert me_after.status_code == 401

        # 8. Judge direct sign-in
        judge = client.post("/api/auth/judge", json={"display_name": "Panel Judge 1"})
        assert judge.status_code == 200
        j_json = judge.json()
        assert j_json["user"]["role"] == "judge"
        assert j_json["user"]["full_name"] == "Panel Judge 1"
        j_me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {j_json['token']}"})
        assert j_me.status_code == 200

    _cleanup_user(email)
