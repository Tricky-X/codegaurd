import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator

Language = Literal["python", "javascript", "c", "cpp"]
RunLanguage = Literal["python", "javascript", "c", "cpp", "typescript", "java", "go", "rust", "csharp", "php"]


class AuthRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        normalized = value.strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", normalized):
            raise ValueError("Enter a valid email address.")
        return normalized


class AuthUser(BaseModel):
    id: str
    email: str


class ProfileResponse(BaseModel):
    email: str
    display_name: str
    age: int | None
    mobile_number: str | None


class ProfileUpdate(BaseModel):
    display_name: str = Field(min_length=1, max_length=120)
    age: int | None = Field(default=None, ge=1, le=120)
    mobile_number: str | None = Field(default=None, max_length=32)

    @field_validator("display_name")
    @classmethod
    def normalize_display_name(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Enter your name.")
        return normalized

    @field_validator("mobile_number")
    @classmethod
    def normalize_mobile_number(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        return normalized or None


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class AuthResponse(BaseModel):
    access_token: str | None = None
    token_type: str = "bearer"
    expires_in: int | None = None
    user: AuthUser | None = None


class CodeRequest(BaseModel):
    code: str = Field(min_length=1, max_length=50000)
    language: Language


class ExecutionRequest(BaseModel):
    code: str = Field(min_length=1, max_length=50000)
    language: RunLanguage
    stdin: str = Field(default="", max_length=10000)


class ExecutionResponse(BaseModel):
    stdout: str
    stderr: str
    exit_code: int | None = None


class GenerateRequest(BaseModel):
    prompt: str = Field(min_length=3, max_length=8000)
    language: Language


class ExplainRequest(CodeRequest):
    beginner_friendly: bool = True


class TestRequest(CodeRequest):
    framework: str = Field(default="default", max_length=80)


class Finding(BaseModel):
    line: int | None = None
    severity: Literal["error", "warning", "info"]
    message: str
    explanation: str
    suggestion: str


class AnalysisResponse(BaseModel):
    findings: list[Finding]
    summary: str
    source: Literal["static", "ai"]


class GenerationResponse(BaseModel):
    code: str
    explanation: str


class DebugResponse(BaseModel):
    corrected_code: str
    corrections: list[str]
    explanation: str


class ReviewResponse(BaseModel):
    score: int = Field(ge=0, le=100)
    summary: str
    strengths: list[str]
    findings: list[Finding]


class ExplanationResponse(BaseModel):
    overview: str
    line_explanations: list[dict[str, str | int]]


class TestCase(BaseModel):
    name: str
    category: Literal["normal", "boundary", "invalid"]
    input: str
    expected_output: str
    explanation: str


class TestsResponse(BaseModel):
    framework: str
    cases: list[TestCase]
    code: str
