from __future__ import annotations

from collections.abc import Generator
from typing import Any

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import DB_PATH, DEFAULT_SETTINGS, ensure_directories

ensure_directories()

DATABASE_URL = f"sqlite:///{DB_PATH.as_posix()}"

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False, "timeout": 30},
    future=True,
)


@event.listens_for(engine, "connect")
def _set_sqlite_pragmas(dbapi_connection: Any, _connection_record: Any) -> None:
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA journal_mode=WAL;")
    cursor.execute("PRAGMA synchronous=NORMAL;")
    cursor.execute("PRAGMA foreign_keys=ON;")
    cursor.close()


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


class Base(DeclarativeBase):
    pass


def get_db() -> Generator[Session, None, None]:
    """Yield a SQLAlchemy session for FastAPI endpoints."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Create tables, safely migrate new columns, and seed default application settings."""
    ensure_directories()
    import app.models  # noqa: F401

    Base.metadata.create_all(bind=engine)

    # Lightweight additive migration for existing SQLite databases
    with engine.begin() as conn:
        for table in ("analyses", "evaluations"):
            cols = {row[1] for row in conn.exec_driver_sql(f"PRAGMA table_info({table})").fetchall()}
            if "user_id" not in cols:
                conn.exec_driver_sql(f"ALTER TABLE {table} ADD COLUMN user_id VARCHAR(36)")

    from app.models.setting import Setting

    with SessionLocal() as db:
        for key, value in DEFAULT_SETTINGS.items():
            existing = db.get(Setting, key)
            if existing is None:
                db.add(Setting(key=key, value_json=value))
        db.commit()
