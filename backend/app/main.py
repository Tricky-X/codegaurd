from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import models
from app.api import router
from app.auth import router as auth_router
from app.config import get_settings
from app.db import Base, SessionLocal, engine, migrate_local_schema
from app.models import SubscriptionPlan


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    migrate_local_schema()
    with SessionLocal() as db:
        defaults = [
            ("free", "Free", 20, {"code_generation": True, "basic_debugging": True, "advanced_review": False}),
            ("premium", "Premium", 1000, {"code_generation": True, "basic_debugging": True, "advanced_review": True, "detailed_explanations": True}),
        ]
        for code, name, monthly_limit, features in defaults:
            if db.query(SubscriptionPlan.id).filter_by(code=code).first() is None:
                db.add(SubscriptionPlan(code=code, name=name, monthly_ai_limit=monthly_limit, features=features, active=True))
        db.commit()
    yield


settings = get_settings()
app = FastAPI(
    title="CodeGuard AI API",
    description="AI-assisted code generation and analysis services.",
    version="1.0.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(router)
app.include_router(auth_router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
