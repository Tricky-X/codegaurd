import asyncio
import json
import re
from typing import TypeVar

import httpx
from fastapi import HTTPException
from pydantic import BaseModel, ValidationError

from app.config import get_settings

T = TypeVar("T", bound=BaseModel)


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
) -> T:
    settings = get_settings()
    if settings.ai_provider not in {"google", "groq", "openai_compatible"}:
        raise HTTPException(status_code=503, detail=f"Unsupported AI provider: {settings.ai_provider}.")
    if not settings.provider_api_key:
        raise HTTPException(
            status_code=503,
            detail=f"AI is not configured. Add {settings.provider_api_key_name} to backend/.env, then restart the API.",
        )

    if settings.ai_provider == "google":
        url = f"{settings.provider_base_url.rstrip('/')}/models/{settings.provider_model}:generateContent"
        headers = {}
        params = {"key": settings.provider_api_key}
        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {"temperature": 0.2, "responseMimeType": "application/json"},
        }
    else:
        url = f"{settings.provider_base_url.rstrip('/')}/chat/completions"
        headers = {"Authorization": f"Bearer {settings.provider_api_key}"}
        params = None
        payload = {
            "model": settings.provider_model,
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
                if response.status_code < 500 or attempt == 1:
                    break
                await asyncio.sleep(0.8)
        if response.status_code == 429:
            raise HTTPException(status_code=429, detail="The AI provider rate limit was reached. Please try again shortly.")
        if response.status_code >= 500:
            raise HTTPException(
                status_code=503,
                detail="The AI provider is temporarily unavailable. Please wait a moment and try again.",
            )
        if response.status_code == 404:
            raise HTTPException(
                status_code=502,
                detail=f"AI model '{settings.provider_model}' was not found by the provider. Check AI_MODEL in backend/.env.",
            )
        response.raise_for_status()
        body = response.json()
        if settings.ai_provider == "google":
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
