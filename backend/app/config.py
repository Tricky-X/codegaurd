from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    auth_provider: str = "local"
    ai_provider: str = "groq"
    ai_base_url: str = ""
    ai_api_key: str = ""
    ai_model: str = ""
    google_ai_model: str = ""
    groq_ai_model: str = ""
    google_api_key: str = ""
    groq_api_key: str = ""
    database_url: str = "sqlite:///./codeguard.db"
    frontend_origins: str = "http://localhost:5173"
    code_runner_url: str = ""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.frontend_origins.split(",") if origin.strip()]

    @property
    def provider_api_key(self) -> str:
        if self.ai_provider == "google":
            return self.google_api_key or self.ai_api_key
        if self.ai_provider == "groq":
            return self.groq_api_key or self.ai_api_key
        return self.ai_api_key

    @property
    def provider_api_key_name(self) -> str:
        if self.ai_provider == "google":
            return "GOOGLE_API_KEY"
        if self.ai_provider == "groq":
            return "GROQ_API_KEY"
        return "AI_API_KEY"

    @property
    def provider_base_url(self) -> str:
        if self.ai_base_url:
            return self.ai_base_url
        if self.ai_provider == "google":
            return "https://generativelanguage.googleapis.com/v1beta"
        if self.ai_provider == "groq":
            return "https://api.groq.com/openai/v1"
        return "https://api.openai.com/v1"

    @property
    def provider_model(self) -> str:
        if self.ai_model:
            return self.ai_model
        if self.ai_provider == "google":
            return "gemini-3.5-flash-lite"
        if self.ai_provider == "groq":
            return "llama-3.3-70b-versatile"
        return "gpt-4o-mini"

    def api_key_for(self, provider: str) -> str:
        if provider == "google":
            return self.google_api_key or (self.ai_api_key if self.ai_provider == "google" else "")
        if provider == "groq":
            return self.groq_api_key or (self.ai_api_key if self.ai_provider == "groq" else "")
        if provider == "openai_compatible" and self.ai_provider == provider:
            return self.ai_api_key
        return ""

    def api_key_name_for(self, provider: str) -> str:
        return {"google": "GOOGLE_API_KEY", "groq": "GROQ_API_KEY"}.get(provider, "AI_API_KEY")

    def base_url_for(self, provider: str) -> str:
        if self.ai_provider == provider and self.ai_base_url:
            return self.ai_base_url
        if provider == "google":
            return "https://generativelanguage.googleapis.com/v1beta"
        if provider == "groq":
            return "https://api.groq.com/openai/v1"
        return self.ai_base_url or "https://api.openai.com/v1"

    def model_for(self, provider: str) -> str:
        if provider == "google":
            return self.google_ai_model or (self.ai_model if self.ai_provider == provider else "") or "gemini-3.5-flash-lite"
        if provider == "groq":
            return self.groq_ai_model or (self.ai_model if self.ai_provider == provider else "") or "llama-3.3-70b-versatile"
        return self.ai_model or "gpt-4o-mini"

@lru_cache
def get_settings() -> Settings:
    return Settings()
