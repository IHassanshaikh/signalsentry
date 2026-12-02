from __future__ import annotations

from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import os
import secrets

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import DEFAULT_ANALYSIS_CONFIG, SAMPLE_ECG_DIR
from app.core.database import get_db
from app.models.analysis import Analysis
from app.models.user import User, UserSession
from app.services.ingestion import parse_signal_file
from app.services.pipeline import execute_analysis_pipeline, initial_stage_progress

PBKDF2_ITERATIONS = 240_000
SESSION_TTL_DAYS = 14

_bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, iter_str, salt_hex, hash_hex = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
        computed = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
        return hmac.compare_digest(computed, expected)
    except Exception:
        return False


def create_session(db: Session, user: User) -> UserSession:
    now = datetime.now(timezone.utc)
    session = UserSession(
        token=secrets.token_urlsafe(32),
        user_id=user.id,
        created_at=now,
        expires_at=now + timedelta(days=SESSION_TTL_DAYS),
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


def get_user_by_token(db: Session, token: str) -> User | None:
    session = db.get(UserSession, token)
    if session is None:
        return None
    expires = session.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if expires < datetime.now(timezone.utc):
        db.delete(session)
        db.commit()
        return None
    user = db.get(User, session.user_id)
    if user is None or not user.is_active:
        return None
    return user


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    user = get_user_by_token(db, credentials.credentials)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired or invalid. Please sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def get_optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> User | None:
    if credentials is None or not credentials.credentials:
        return None
    return get_user_by_token(db, credentials.credentials)


def authenticate_or_create_judge(
    db: Session,
    display_name: str | None = None,
) -> tuple[User, UserSession, str | None]:
    """
    Create or reuse the local Judge Quick-Access account and guarantee at least one
    completed sample recording exists for immediate judge exploration.
    """
    judge_email = "judge@signalsentry.local"
    cleaned_name = (display_name or "").strip() or "Hackathon Judge"

    user = db.query(User).filter(User.email == judge_email).first()
    if user is None:
        user = User(
            full_name=cleaned_name,
            email=judge_email,
            organization="Evaluation Panel",
            role="judge",
            password_hash=hash_password(secrets.token_urlsafe(24)),
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    elif display_name and cleaned_name != user.full_name:
        user.full_name = cleaned_name
        db.commit()
        db.refresh(user)

    seeded_id: str | None = None
    existing_count = db.query(Analysis).filter(Analysis.status == "completed").count()
    if existing_count == 0:
        demo_path = SAMPLE_ECG_DIR / "demo_mixed_ecg.csv"
        if demo_path.exists():
            parsed = parse_signal_file(demo_path, sampling_rate=250.0)
            sample = Analysis(
                name="Judge Demo — Mixed Artifact ECG",
                original_filename=demo_path.name,
                file_path=str(demo_path),
                channel_name=parsed.selected_channel,
                dataset_name="Built-in Calibrated ECG Fixtures",
                sampling_rate=float(parsed.sampling_rate or 250.0),
                user_id=user.id,
                status="queued",
                current_stage="reading_signal",
                stage_progress_json=initial_stage_progress(),
                config_json=dict(DEFAULT_ANALYSIS_CONFIG),
                summary_json={},
            )
            db.add(sample)
            db.commit()
            db.refresh(sample)
            execute_analysis_pipeline(sample.id)
            seeded_id = sample.id

    session = create_session(db, user)
    return user, session, seeded_id
