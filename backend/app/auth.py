import hashlib
import hmac
import secrets
import time
import uuid
from typing import Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.models import (
    LocalCredential,
    LocalSession,
    SubscriptionPlan,
    User,
    UserProfile,
    UserSubscription,
)
from app.schemas import AuthRequest, AuthResponse, AuthUser, ChangePasswordRequest, ProfileResponse, ProfileUpdate

router = APIRouter(prefix="/api/v1/auth")
bearer_scheme = HTTPBearer(auto_error=False)
PASSWORD_ITERATIONS = 600_000
SESSION_LIFETIME = 60 * 60 * 24 * 7


def _supabase_config() -> tuple[str, str]:
    settings = get_settings()
    if not settings.supabase_url or not settings.supabase_anon_key:
        raise HTTPException(
            status_code=503,
            detail="Sign-in is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY in backend/.env, then restart the API.",
        )
    return settings.supabase_url.rstrip("/"), settings.supabase_anon_key


def _new_local_session(db: Session, user: User) -> AuthResponse:
    now = int(time.time())
    db.query(LocalSession).filter(LocalSession.expires_at <= now).delete(synchronize_session=False)
    access_token = secrets.token_urlsafe(32)
    expires_at = now + SESSION_LIFETIME
    db.add(
        LocalSession(
            token_hash=hashlib.sha256(access_token.encode("utf-8")).hexdigest(),
            user_id=user.id,
            expires_at=expires_at,
        )
    )
    db.commit()
    return AuthResponse(
        access_token=access_token,
        expires_in=SESSION_LIFETIME,
        user=AuthUser(id=user.id, email=user.email),
    )


def _hash_password(password: str, salt: bytes) -> bytes:
    return hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        PASSWORD_ITERATIONS,
        dklen=32,
    )


async def _local_signup(request: AuthRequest, db: Session) -> AuthResponse:
    existing_user = db.query(User.id).filter(func.lower(User.email) == request.email).first()
    if existing_user:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    free_plan = db.query(SubscriptionPlan).filter_by(code="free", active=True).first()
    if free_plan is None:
        raise HTTPException(status_code=503, detail="The local database is not initialized. Restart the API and try again.")

    user = User(id=str(uuid.uuid4()), email=request.email)
    salt = secrets.token_bytes(16)
    password_hash = await run_in_threadpool(_hash_password, request.password, salt)
    db.add(user)
    try:
        db.flush()
        db.add(UserProfile(user_id=user.id, display_name=request.email.split("@", maxsplit=1)[0]))
        db.add(
            LocalCredential(
                user_id=user.id,
                password_salt=salt.hex(),
                password_hash=password_hash.hex(),
            )
        )
        db.add(UserSubscription(user_id=user.id, plan_id=free_plan.id))
        db.flush()
        return _new_local_session(db, user)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="An account with this email already exists.") from exc


async def _local_login(request: AuthRequest, db: Session) -> AuthResponse:
    record = (
        db.query(User, LocalCredential)
        .join(LocalCredential, LocalCredential.user_id == User.id)
        .filter(func.lower(User.email) == request.email)
        .first()
    )
    if record is None:
        await run_in_threadpool(_hash_password, request.password, bytes(16))
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    user, credential = record
    try:
        salt = bytes.fromhex(credential.password_salt)
        expected_hash = bytes.fromhex(credential.password_hash)
    except ValueError as exc:
        raise HTTPException(status_code=500, detail="This account's saved credentials are invalid.") from exc
    actual_hash = await run_in_threadpool(_hash_password, request.password, salt)
    if not hmac.compare_digest(actual_hash, expected_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    return _new_local_session(db, user)


async def _supabase_auth_request(path: str, payload: dict[str, str], invalid_status: int) -> AuthResponse:
    base_url, anon_key = _supabase_config()
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(20.0, connect=5.0)) as client:
            response = await client.post(
                f"{base_url}/auth/v1/{path}",
                headers={"apikey": anon_key, "Content-Type": "application/json"},
                json=payload,
            )
        if response.status_code >= 400:
            try:
                body: Any = response.json()
            except ValueError:
                body = {}
            if not isinstance(body, dict):
                body = {}
            message = body.get("msg") or body.get("message") or body.get("error_description") or "Authentication could not be completed."
            if response.status_code >= 500:
                raise HTTPException(status_code=502, detail="Supabase Auth is temporarily unavailable.")
            raise HTTPException(status_code=invalid_status, detail=str(message))
        return AuthResponse.model_validate(response.json())
    except HTTPException:
        raise
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="Supabase Auth timed out. Please try again.") from exc
    except (httpx.RequestError, httpx.InvalidURL) as exc:
        raise HTTPException(status_code=502, detail="Could not reach Supabase Auth. Check SUPABASE_URL and try again.") from exc
    except ValueError as exc:
        raise HTTPException(status_code=502, detail="Supabase returned an invalid authentication response.") from exc


@router.post("/login", response_model=AuthResponse)
async def login(request: AuthRequest, db: Session = Depends(get_db)) -> AuthResponse:
    provider = get_settings().auth_provider
    if provider == "local":
        return await _local_login(request, db)
    if provider == "supabase":
        return await _supabase_auth_request(
            "token?grant_type=password",
            {"email": request.email, "password": request.password},
            invalid_status=401,
        )
    raise HTTPException(status_code=503, detail=f"Unsupported authentication provider: {provider}.")


@router.post("/signup", response_model=AuthResponse)
async def signup(request: AuthRequest, db: Session = Depends(get_db)) -> AuthResponse:
    provider = get_settings().auth_provider
    if provider == "local":
        return await _local_signup(request, db)
    if provider == "supabase":
        return await _supabase_auth_request(
            "signup",
            {"email": request.email, "password": request.password},
            invalid_status=400,
        )
    raise HTTPException(status_code=503, detail=f"Unsupported authentication provider: {provider}.")


@router.post("/logout", status_code=204)
async def logout(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> Response:
    if credentials is None:
        raise HTTPException(status_code=401, detail="No active session.")

    provider = get_settings().auth_provider
    if provider == "local":
        token_hash = hashlib.sha256(credentials.credentials.encode("utf-8")).hexdigest()
        session = db.get(LocalSession, token_hash)
        if session is not None:
            db.delete(session)
            db.commit()
        return Response(status_code=204)
    if provider != "supabase":
        raise HTTPException(status_code=503, detail=f"Unsupported authentication provider: {provider}.")

    base_url, anon_key = _supabase_config()
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(15.0, connect=5.0)) as client:
            response = await client.post(
                f"{base_url}/auth/v1/logout",
                headers={
                    "apikey": anon_key,
                    "Authorization": f"Bearer {credentials.credentials}",
                },
            )
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="Supabase sign-out timed out.") from exc
    except (httpx.RequestError, httpx.InvalidURL) as exc:
        raise HTTPException(status_code=502, detail="Could not reach Supabase to sign out.") from exc

    if response.status_code in {401, 403}:
        raise HTTPException(status_code=401, detail="Your session has expired.")
    if response.status_code >= 400:
        raise HTTPException(status_code=502, detail="Supabase could not end the session.")
    return Response(status_code=204)


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None:
        raise HTTPException(status_code=401, detail="Sign in to continue.")

    provider = get_settings().auth_provider
    if provider == "local":
        if len(credentials.credentials) > 256:
            raise HTTPException(status_code=401, detail="Your session is invalid. Please sign in again.")
        token_hash = hashlib.sha256(credentials.credentials.encode("utf-8")).hexdigest()
        session = db.get(LocalSession, token_hash)
        if session is None:
            raise HTTPException(status_code=401, detail="Your session is invalid. Please sign in again.")
        if session.expires_at <= int(time.time()):
            db.delete(session)
            db.commit()
            raise HTTPException(status_code=401, detail="Your session expired. Please sign in again.")
        user = db.get(User, session.user_id)
        if user is None:
            db.delete(session)
            db.commit()
            raise HTTPException(status_code=401, detail="Your session is invalid. Please sign in again.")
        return user
    if provider != "supabase":
        raise HTTPException(status_code=503, detail=f"Unsupported authentication provider: {provider}.")

    base_url, anon_key = _supabase_config()
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(15.0, connect=5.0)) as client:
            response = await client.get(
                f"{base_url}/auth/v1/user",
                headers={
                    "apikey": anon_key,
                    "Authorization": f"Bearer {credentials.credentials}",
                },
            )
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="Could not verify your session with Supabase.") from exc
    except (httpx.RequestError, httpx.InvalidURL) as exc:
        raise HTTPException(status_code=502, detail="Could not reach Supabase to verify your session.") from exc

    if response.status_code in {401, 403}:
        raise HTTPException(status_code=401, detail="Your session expired. Please sign in again.")
    if response.status_code >= 500:
        raise HTTPException(status_code=502, detail="Supabase could not verify your session.")
    if response.status_code >= 400:
        raise HTTPException(status_code=401, detail="Your session is invalid. Please sign in again.")

    try:
        identity = AuthUser.model_validate(response.json())
    except ValueError as exc:
        raise HTTPException(status_code=502, detail="Supabase returned an invalid user session.") from exc

    user = db.get(User, identity.id)
    if user is None:
        user = User(id=identity.id, email=identity.email)
        db.add(user)
        db.add(UserProfile(user_id=identity.id, display_name=identity.email.split("@", maxsplit=1)[0]))
        db.flush()
    elif user.email != identity.email:
        user.email = identity.email

    active_subscription = db.query(UserSubscription.id).filter(
        UserSubscription.user_id == identity.id,
        UserSubscription.status.in_(["active", "trialing"]),
    ).first()
    if not active_subscription:
        free_plan = db.query(SubscriptionPlan).filter_by(code="free", active=True).first()
        if free_plan is None:
            raise HTTPException(status_code=503, detail="Subscription plans are not initialized. Restart the API and try again.")
        db.add(UserSubscription(user_id=identity.id, plan_id=free_plan.id))
    db.commit()
    return user


@router.get("/me", response_model=AuthUser)
async def current_user(user: User = Depends(get_current_user)) -> AuthUser:
    return AuthUser(id=user.id, email=user.email)


def _profile_response(user: User, profile: UserProfile) -> ProfileResponse:
    return ProfileResponse(
        email=user.email,
        display_name=profile.display_name,
        age=profile.age,
        mobile_number=profile.mobile_number,
    )


@router.get("/profile", response_model=ProfileResponse)
def get_profile(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> ProfileResponse:
    profile = db.get(UserProfile, user.id)
    if profile is None:
        profile = UserProfile(user_id=user.id, display_name=user.email.split("@", maxsplit=1)[0])
        db.add(profile)
        db.commit()
        db.refresh(profile)
    return _profile_response(user, profile)


@router.put("/profile", response_model=ProfileResponse)
def update_profile(
    request: ProfileUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProfileResponse:
    profile = db.get(UserProfile, user.id)
    if profile is None:
        profile = UserProfile(user_id=user.id, display_name=request.display_name)
        db.add(profile)
    profile.display_name = request.display_name
    profile.age = request.age
    profile.mobile_number = request.mobile_number
    db.commit()
    db.refresh(profile)
    return _profile_response(user, profile)


async def _update_supabase_password(access_token: str, new_password: str) -> None:
    base_url, anon_key = _supabase_config()
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(20.0, connect=5.0)) as client:
            response = await client.put(
                f"{base_url}/auth/v1/user",
                headers={"apikey": anon_key, "Authorization": f"Bearer {access_token}"},
                json={"password": new_password},
            )
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="Supabase password update timed out. Please try again.") from exc
    except (httpx.RequestError, httpx.InvalidURL) as exc:
        raise HTTPException(status_code=502, detail="Could not reach Supabase to update your password.") from exc

    if response.status_code in {401, 403}:
        raise HTTPException(status_code=401, detail="Your session expired. Please sign in again.")
    if response.status_code >= 500:
        raise HTTPException(status_code=502, detail="Supabase Auth is temporarily unavailable.")
    if response.status_code >= 400:
        raise HTTPException(status_code=400, detail="Supabase could not update the password. Check its password requirements.")


@router.post("/change-password")
async def change_password(
    request: ChangePasswordRequest,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    if request.current_password == request.new_password:
        raise HTTPException(status_code=400, detail="Choose a new password different from your current one.")

    provider = get_settings().auth_provider
    if provider == "local":
        credential = db.get(LocalCredential, user.id)
        if credential is None:
            raise HTTPException(status_code=400, detail="This account does not have a local password to change.")
        try:
            salt = bytes.fromhex(credential.password_salt)
            expected_hash = bytes.fromhex(credential.password_hash)
        except ValueError as exc:
            raise HTTPException(status_code=500, detail="This account's saved credentials are invalid.") from exc
        current_hash = await run_in_threadpool(_hash_password, request.current_password, salt)
        if not hmac.compare_digest(current_hash, expected_hash):
            raise HTTPException(status_code=400, detail="Your current password is incorrect.")

        new_salt = secrets.token_bytes(16)
        new_hash = await run_in_threadpool(_hash_password, request.new_password, new_salt)
        credential.password_salt = new_salt.hex()
        credential.password_hash = new_hash.hex()
        if credentials is not None:
            current_token_hash = hashlib.sha256(credentials.credentials.encode("utf-8")).hexdigest()
            db.query(LocalSession).filter(
                LocalSession.user_id == user.id,
                LocalSession.token_hash != current_token_hash,
            ).delete(synchronize_session=False)
        db.commit()
        return {"message": "Password updated successfully."}

    if provider == "supabase":
        try:
            await _supabase_auth_request(
                "token?grant_type=password",
                {"email": user.email, "password": request.current_password},
                invalid_status=401,
            )
        except HTTPException as exc:
            if exc.status_code == 401:
                raise HTTPException(status_code=400, detail="Your current password is incorrect.") from exc
            raise
        if credentials is None:
            raise HTTPException(status_code=401, detail="Sign in to continue.")
        await _update_supabase_password(credentials.credentials, request.new_password)
        return {"message": "Password updated successfully."}

    raise HTTPException(status_code=503, detail=f"Unsupported authentication provider: {provider}.")
