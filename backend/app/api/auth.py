from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.user import User, UserSession
from app.schemas.auth import AuthResponse, JudgeSignInRequest, LoginRequest, SignupRequest, UserOut
from app.services.auth import (
    authenticate_or_create_judge,
    create_session,
    get_current_user,
    hash_password,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["auth"])
_bearer_scheme = HTTPBearer(auto_error=False)


@router.post("/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def signup(payload: SignupRequest, db: Session = Depends(get_db)) -> AuthResponse:
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists. Try signing in instead.",
        )

    user = User(
        full_name=payload.full_name,
        email=payload.email,
        organization=(payload.organization or "").strip() or None,
        role=payload.role,
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    session = create_session(db, user)
    return AuthResponse(token=session.token, user=UserOut.model_validate(user))


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> AuthResponse:
    user = db.query(User).filter(User.email == payload.email).first()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This local account is inactive.",
        )

    session = create_session(db, user)
    return AuthResponse(token=session.token, user=UserOut.model_validate(user))


@router.post("/judge", response_model=AuthResponse)
def judge_direct_signin(
    payload: JudgeSignInRequest | None = None,
    db: Session = Depends(get_db),
) -> AuthResponse:
    user, session, seeded_id = authenticate_or_create_judge(
        db,
        display_name=payload.display_name if payload else None,
    )
    return AuthResponse(
        token=session.token,
        user=UserOut.model_validate(user),
        seeded_sample_id=seeded_id,
    )


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)) -> UserOut:
    return UserOut.model_validate(current_user)


@router.post("/logout")
def logout(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    if credentials and credentials.credentials:
        session = db.get(UserSession, credentials.credentials)
        if session is not None:
            db.delete(session)
            db.commit()
    return {"status": "logged_out"}
