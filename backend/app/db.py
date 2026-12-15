from collections.abc import Generator

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings


class Base(DeclarativeBase):
    pass


settings = get_settings()
database_url = settings.database_url
if database_url.startswith("postgres://"):
    database_url = database_url.replace("postgres://", "postgresql+psycopg://", 1)
elif database_url.startswith("postgresql://"):
    database_url = database_url.replace("postgresql://", "postgresql+psycopg://", 1)

connect_args = {"check_same_thread": False} if database_url.startswith("sqlite") else {}
if database_url.startswith("postgresql+psycopg://"):
    connect_args["prepare_threshold"] = None
engine = create_engine(database_url, connect_args=connect_args, pool_pre_ping=True)
if database_url.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def enable_sqlite_foreign_keys(connection, _):
        cursor = connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def migrate_local_schema() -> None:
    """Add newly introduced columns to existing databases without deleting data."""
    tables = set(inspect(engine).get_table_names())
    if "users" not in tables:
        return
    with engine.begin() as connection:
        user_columns = {column["name"] for column in inspect(engine).get_columns("users")}
        if "password_hash" not in user_columns:
            connection.execute(text("ALTER TABLE users ADD COLUMN password_hash VARCHAR(256)"))
        if "user_profiles" in tables:
            profile_columns = {column["name"] for column in inspect(engine).get_columns("user_profiles")}
            if "age" not in profile_columns:
                connection.execute(text("ALTER TABLE user_profiles ADD COLUMN age INTEGER"))
            if "mobile_number" not in profile_columns:
                connection.execute(text("ALTER TABLE user_profiles ADD COLUMN mobile_number VARCHAR(32)"))


def get_db() -> Generator[Session, None, None]:
    with SessionLocal() as session:
        yield session
