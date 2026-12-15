import asyncio
import json
import re
from datetime import datetime, timezone
from typing import TypeVar

import httpx
from fastapi import HTTPException
from pydantic import BaseModel, ValidationError

from app.config import get_settings

T = TypeVar("T", bound=BaseModel)
GOOGLE_LIMITS_URL = "https://aistudio.google.com/rate-limit?timeRange=last-28-days"
GROQ_LIMITS_URL = "https://console.groq.com/settings/limits"
_provider_rate_limits: dict[str, dict[str, int | str | None]] = {}


def _integer_header(response: httpx.Response, name: str) -> int | None:
    value = response.headers.get(name)
    try:
        return int(value) if value is not None else None
    except ValueError:
        return None


def _remember_rate_limits(provider: str, response: httpx.Response) -> None:
    _provider_rate_limits[provider] = {
        "requests_limit": _integer_header(response, "x-ratelimit-limit-requests"),
        "requests_remaining": _integer_header(response, "x-ratelimit-remaining-requests"),
        "requests_reset": response.headers.get("x-ratelimit-reset-requests"),
        "tokens_limit": _integer_header(response, "x-ratelimit-limit-tokens"),
        "tokens_remaining": _integer_header(response, "x-ratelimit-remaining-tokens"),
        "tokens_reset": response.headers.get("x-ratelimit-reset-tokens"),
        "retry_after": response.headers.get("retry-after"),
        "observed_at": datetime.now(timezone.utc).isoformat(),
    }


def get_provider_limits() -> dict[str, object]:
    settings = get_settings()
    providers: dict[str, dict[str, object]] = {}
    for provider, limits_url in (("google", GOOGLE_LIMITS_URL), ("groq", GROQ_LIMITS_URL)):
        observed = _provider_rate_limits.get(provider, {})
        providers[provider] = {
            "configured": bool(settings.api_key_for(provider)),
            "model": settings.model_for(provider),
            "limits_url": limits_url,
            "rate_limits": observed or None,
            "source": "Latest provider response headers" if observed else (
                "Provider does not expose your project limits in API responses"
                if provider == "google"
                else "Run a Groq request to read live rate-limit headers"
            ),
        }
    return {
        "quota_source": "provider",
        "providers": providers,
        "routes": {
            "groq": ["explain"],
            "google": ["generate", "debug", "review", "tests"],
        },
    }


def _extract_json(content: str) -> str:
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", content.strip(), flags=re.IGNORECASE)
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start < 0 or end < start:
        raise ValueError("The model response did not contain a JSON object.")
    return cleaned[start : end + 1]


async def ask_for_schema(
    system_prompt: str,
    user_prompt: str,
    response_model: type[T],
    provider: str | None = None,
) -> T:
    settings = get_settings()
    selected_provider = provider or settings.ai_provider
    if selected_provider not in {"google", "groq", "openai_compatible"}:
        raise HTTPException(status_code=503, detail=f"Unsupported AI provider: {selected_provider}.")
    api_key = settings.api_key_for(selected_provider)
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail=f"{selected_provider.title()} is not configured for this task. Add {settings.api_key_name_for(selected_provider)} to backend/.env, then restart the API.",
        )
    model = settings.model_for(selected_provider)
    provider_base_url = settings.base_url_for(selected_provider)

    if selected_provider == "google":
        url = f"{provider_base_url.rstrip('/')}/models/{model}:generateContent"
        headers = {}
        params = {"key": api_key}
        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {"temperature": 0.2, "responseMimeType": "application/json"},
        }
    else:
        url = f"{provider_base_url.rstrip('/')}/chat/completions"
        headers = {"Authorization": f"Bearer {api_key}"}
        params = None
        payload = {
            "model": model,
            "temperature": 0.2,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(60.0, connect=10.0)) as client:
            for attempt in range(2):
                response = await client.post(url, headers=headers, json=payload, params=params)
                _remember_rate_limits(selected_provider, response)
                if response.status_code < 500 or attempt == 1:
                    break
                await asyncio.sleep(0.8)
        if response.status_code == 429:
            if selected_provider == "google":
                detail = f"Google Gemini rate limit reached for model '{model}'. Check your live project limits in Google AI Studio."
            elif selected_provider == "groq":
                detail = f"Groq rate limit reached for model '{model}'. Check your live organization limits in the Groq Console."
            else:
                detail = "The AI provider rate limit was reached. Please try again shortly."
            retry_after = response.headers.get("retry-after")
            if retry_after:
                detail += f" Retry after {retry_after} seconds."
            raise HTTPException(status_code=429, detail=detail)
        if response.status_code >= 500:
            raise HTTPException(
                status_code=503,
                detail="The AI provider is temporarily unavailable. Please wait a moment and try again.",
            )
        if response.status_code == 404:
            raise HTTPException(
                status_code=502,
                detail=f"AI model '{model}' was not found by {selected_provider.title()}. Check the model setting in backend/.env.",
            )
        response.raise_for_status()
        body = response.json()
        if selected_provider == "google":
            content = "".join(
                part["text"]
                for part in body["candidates"][0]["content"]["parts"]
                if isinstance(part.get("text"), str)
            )
        else:
            content = body["choices"][0]["message"]["content"]
        return response_model.model_validate(json.loads(_extract_json(content)))
    except HTTPException:
        raise
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="The AI provider took too long to respond. Please try again.") from exc
    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"The AI provider rejected the request (HTTP {exc.response.status_code}). Check the provider configuration and try again.",
        ) from exc
    except (httpx.RequestError, ValueError, KeyError, IndexError, json.JSONDecodeError, ValidationError) as exc:
        raise HTTPException(
            status_code=502,
            detail="The AI provider returned an invalid response. Check the provider configuration and try again.",
        ) from exc
