from datetime import datetime, timezone
from ipaddress import ip_address
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, text
from sqlalchemy.orm import Session

from app.config import get_settings
from app.auth import get_current_user
from app.db import get_db
from app.models import AnalysisHistory, CodeHistory, SubscriptionPlan, User, UserSubscription, UsageTracking
from app.schemas import (
    AnalysisResponse,
    CodeRequest,
    DebugResponse,
    ExecutionRequest,
    ExecutionResponse,
    ExplainRequest,
    ExplanationResponse,
    Finding,
    GenerateRequest,
    GenerationResponse,
    ReviewResponse,
    TestRequest,
    TestsResponse,
)
from app.services.ai import ask_for_schema
from app.services.static_analysis import analyze_code

router = APIRouter(prefix="/api/v1")

RUNNER_LANGUAGES: dict[str, tuple[str, str]] = {
    "python": ("python", "main.py"),
    "javascript": ("javascript", "main.js"),
    "c": ("c", "main.c"),
    "cpp": ("c++", "main.cpp"),
    "typescript": ("typescript", "main.ts"),
    "java": ("java", "Main.java"),
    "go": ("go", "main.go"),
    "rust": ("rust", "main.rs"),
    "csharp": ("csharp", "Main.cs"),
    "php": ("php", "main.php"),
}


def _local_runner_url() -> str:
    settings = get_settings()
    runner_url = settings.code_runner_url.strip().rstrip("/")
    if not runner_url:
        raise HTTPException(
            status_code=503,
            detail="The local code runner is not configured. Start a self-hosted Piston service and set CODE_RUNNER_URL in backend/.env.",
        )

    parsed = urlsplit(runner_url)
    host = parsed.hostname
    local_hostname = host in {"localhost", "piston"} or bool(host and host.endswith(".localhost"))
    try:
        local_ip = bool(host and (ip_address(host).is_loopback or ip_address(host).is_private))
    except ValueError:
        local_ip = False
    if parsed.scheme not in {"http", "https"} or not host or not (local_hostname or local_ip):
        raise HTTPException(status_code=503, detail="Only a local or private-network Piston URL is allowed.")
    return runner_url


@router.get("/status")
def service_status(db: Session = Depends(get_db)) -> dict[str, str | bool]:
    db.execute(text("SELECT 1"))
    settings = get_settings()
    dialect = db.get_bind().dialect.name
    database = "SQLite (local)" if dialect == "sqlite" else "PostgreSQL (local)"
    return {
        "database": database,
        "database_connected": True,
        "ai_configured": bool(settings.provider_api_key),
        "ai_provider": settings.ai_provider,
        "ai_model": settings.provider_model,
        "auth_provider": settings.auth_provider,
    }


@router.post("/execute", response_model=ExecutionResponse)
async def execute_code(request: ExecutionRequest, user: User = Depends(get_current_user)) -> ExecutionResponse:
    runner_url = _local_runner_url()
    runtime_name, file_name = RUNNER_LANGUAGES[request.language]
    timeout = httpx.Timeout(20.0, connect=3.0)
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            runtimes_response = await client.get(f"{runner_url}/api/v2/runtimes")
            if runtimes_response.is_error:
                raise HTTPException(status_code=502, detail="The local Piston service could not list its installed runtimes.")
            runtimes = runtimes_response.json()
            runtime = next(
                (item for item in runtimes if item.get("language") == runtime_name or runtime_name in item.get("aliases", [])),
                None,
            )
            if runtime is None:
                raise HTTPException(status_code=503, detail=f"The local Piston service does not have a {request.language} runtime installed.")

            response = await client.post(
                f"{runner_url}/api/v2/execute",
                json={
                    "language": runtime_name,
                    "version": runtime["version"],
                    "files": [{"name": file_name, "content": request.code}],
                    "stdin": request.stdin,
                    "args": [],
                    "compile_timeout": 10000,
                    "run_timeout": 5000,
                    "compile_memory_limit": 268435456,
                    "run_memory_limit": 268435456,
                },
            )
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="The local code runner timed out. Try again with a smaller program.") from exc
    except httpx.RequestError as exc:
        raise HTTPException(status_code=503, detail="Could not connect to the local Piston service. Check that it is running.") from exc
    except ValueError as exc:
        raise HTTPException(status_code=502, detail="The local Piston service returned an invalid response.") from exc

    if response.is_error:
        raise HTTPException(status_code=502, detail=f"The local Piston service rejected the run (HTTP {response.status_code}).")
    try:
        payload = response.json()
        compile_result = payload.get("compile") or {}
        run_result = payload.get("run") or {}
        compile_error = compile_result.get("stderr") or compile_result.get("output") or ""
        run_error = run_result.get("stderr") or ""
        stderr = "\n".join(part for part in (compile_error, run_error) if part)
        exit_code = run_result.get("code", compile_result.get("code"))
        return ExecutionResponse(
            stdout=str(run_result.get("stdout") or "")[:16000],
            stderr=str(stderr)[:16000],
            exit_code=exit_code if isinstance(exit_code, int) else None,
        )
    except (AttributeError, TypeError, ValueError) as exc:
        raise HTTPException(status_code=502, detail="The local Piston service returned an invalid execution result.") from exc


def save_run(db: Session, user: User, tool: str, language: str, code: str, summary: str, prompt: str = "") -> None:
    history = CodeHistory(user_id=user.id, tool=tool, language=language, prompt=prompt, code=code)
    db.add(history)
    db.flush()
    db.add(AnalysisHistory(user_id=user.id, code_history_id=history.id, tool=tool, summary=summary))
    db.add(UsageTracking(user_id=user.id, tool=tool))
    db.commit()


def _active_plan(db: Session, user: User) -> SubscriptionPlan:
    subscription = (
        db.query(UserSubscription, SubscriptionPlan)
        .join(SubscriptionPlan, SubscriptionPlan.id == UserSubscription.plan_id)
        .filter(
            UserSubscription.user_id == user.id,
            UserSubscription.status.in_(["active", "trialing"]),
            SubscriptionPlan.active.is_(True),
        )
        .order_by(UserSubscription.created_at.desc())
        .first()
    )
    if subscription:
        return subscription[1]
    plan = db.query(SubscriptionPlan).filter_by(code="free", active=True).first()
    if plan is None:
        raise HTTPException(status_code=503, detail="Subscription plans are not initialized.")
    return plan


def _ai_usage(db: Session, user: User) -> int:
    period_start = datetime.now(timezone.utc).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    return int(db.query(func.count(UsageTracking.id)).filter(
        UsageTracking.user_id == user.id,
        UsageTracking.created_at >= period_start,
        UsageTracking.tool != "analyze",
    ).scalar() or 0)


def _require_ai_quota(db: Session, user: User) -> None:
    plan = _active_plan(db, user)
    if _ai_usage(db, user) >= plan.monthly_ai_limit:
        raise HTTPException(status_code=429, detail=f"Monthly AI request limit reached for the {plan.name} plan ({plan.monthly_ai_limit}).")


@router.get("/billing/usage")
def billing_usage(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> dict[str, int | str]:
    plan = _active_plan(db, user)
    used = _ai_usage(db, user)
    return {
        "plan": plan.code,
        "plan_name": plan.name,
        "used": used,
        "monthly_limit": plan.monthly_ai_limit,
        "remaining": max(0, plan.monthly_ai_limit - used),
    }


@router.post("/generate", response_model=GenerationResponse)
async def generate(request: GenerateRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> GenerationResponse:
    _require_ai_quota(db, user)
    result = await ask_for_schema(
        "You are a careful programming assistant. Return valid JSON with keys code and explanation. "
        "Do not claim code is tested unless it was actually run.",
        f"Language: {request.language}\nTask: {request.prompt}",
        GenerationResponse,
    )
    save_run(db, user, "generate", request.language, result.code, result.explanation, request.prompt)
    return result


@router.post("/analyze", response_model=AnalysisResponse)
def analyze(request: CodeRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> AnalysisResponse:
    findings = analyze_code(request.code, request.language)
    summary = f"{len(findings)} finding(s) from lightweight static checks."
    save_run(db, user, "analyze", request.language, request.code, summary)
    return AnalysisResponse(findings=findings, summary=summary, source="static")


@router.post("/debug", response_model=DebugResponse)
async def debug(request: CodeRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> DebugResponse:
    _require_ai_quota(db, user)
    result = await ask_for_schema(
        "You debug code carefully. Return valid JSON with keys corrected_code (string), corrections (array of strings), "
        "and explanation (string). Preserve intended behavior and state assumptions.",
        f"Language: {request.language}\nCode:\n{request.code}",
        DebugResponse,
    )
    save_run(db, user, "debug", request.language, result.corrected_code, result.explanation)
    return result


@router.post("/review", response_model=ReviewResponse)
async def review(request: CodeRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> ReviewResponse:
    _require_ai_quota(db, user)
    result = await ask_for_schema(
        "Review code for correctness risks, readability, security, performance, and maintainability. "
        "Do not claim certainty. Return valid JSON with keys score (0-100), summary, strengths (string array), "
        "and findings (array; each has optional line, severity error|warning|info, message, explanation, suggestion).",
        f"Language: {request.language}\nCode:\n{request.code}",
        ReviewResponse,
    )
    save_run(db, user, "review", request.language, request.code, result.summary)
    return result


@router.post("/explain", response_model=ExplanationResponse)
async def explain(request: ExplainRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> ExplanationResponse:
    _require_ai_quota(db, user)
    detail = "Use simple, beginner-friendly language" if request.beginner_friendly else "Use concise technical language"
    result = await ask_for_schema(
        "Explain code accurately. Return valid JSON with keys overview (string) and line_explanations "
        "(array of objects containing line (integer), code (string), explanation (string)). "
        "Use one item per meaningful source line.",
        f"Language: {request.language}\nStyle: {detail}\nCode:\n{request.code}",
        ExplanationResponse,
    )
    save_run(db, user, "explain", request.language, request.code, result.overview)
    return result


@router.post("/tests", response_model=TestsResponse)
async def tests(request: TestRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> TestsResponse:
    _require_ai_quota(db, user)
    result = await ask_for_schema(
        "Create meaningful normal, boundary, and invalid-input tests. Return valid JSON with keys framework, "
        "cases (array of objects with name, category normal|boundary|invalid, input, expected_output, explanation), "
        "and code (runnable test code in the requested language/framework). Avoid claiming tests were executed.",
        f"Language: {request.language}\nFramework: {request.framework}\nCode:\n{request.code}",
        TestsResponse,
    )
    save_run(db, user, "tests", request.language, request.code, f"{len(result.cases)} suggested test cases.")
    return result


@router.get("/history")
def history(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[dict[str, str | int]]:
    entries = db.query(CodeHistory).filter(CodeHistory.user_id == user.id).order_by(CodeHistory.created_at.desc()).limit(50).all()
    return [
        {
            "id": entry.id,
            "tool": entry.tool,
            "language": entry.language,
            "prompt": entry.prompt,
            "code": entry.code,
            "created_at": entry.created_at.isoformat() if entry.created_at else "",
        }
        for entry in entries
    ]


@router.delete("/history/{history_id}", status_code=204)
def delete_history(
    history_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    entry = (
        db.query(CodeHistory)
        .filter(CodeHistory.id == history_id, CodeHistory.user_id == user.id)
        .first()
    )
    if entry is None:
        raise HTTPException(status_code=404, detail="Saved session not found.")
    db.query(AnalysisHistory).filter(
        AnalysisHistory.code_history_id == entry.id,
        AnalysisHistory.user_id == user.id,
    ).delete(synchronize_session=False)
    db.delete(entry)
    db.commit()
