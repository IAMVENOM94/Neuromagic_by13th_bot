import asyncio
from collections import deque
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
import hmac
import os
from pathlib import Path
import time

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, Depends
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from openai import AsyncOpenAI, APIConnectionError, APITimeoutError, APIStatusError
from pydantic import ValidationError

from .provider import OpenAIProvider, ProviderRefusal, InvalidProviderResponse
from .schema import (AnalyzeRequest, AudioRequest, AnalysisResponse, TranscriptResponse,
    ReplyRequest, SelectedReplyRequest, RewriteRequest, RepliesResponse, RewriteResponse, ExplanationResponse)

MAX_BODY = 12 * 1024 * 1024


@dataclass(frozen=True)
class Settings:
    app_token: str = field(repr=False)
    openai_key: str = field(default="", repr=False)
    analysis_model: str = "gpt-6-luna"
    transcription_model: str = "gpt-transcribe"
    requests_per_minute: int = 12

    @classmethod
    def from_env(cls):
        load_dotenv(Path(__file__).with_name(".env"), override=False, encoding="utf-8-sig")
        return cls(os.getenv("THIRTEENTH_APP_TOKEN", ""), os.getenv("OPENAI_API_KEY", ""),
                   os.getenv("OPENAI_ANALYSIS_MODEL", "gpt-6-luna"), os.getenv("OPENAI_TRANSCRIPTION_MODEL", "gpt-transcribe"))


def error(status: int, code: str):
    return JSONResponse(status_code=status, content={"error": {"code": code}}, headers={"Cache-Control": "no-store"})


class BoundedBody:
    """Reject oversized/chunked uploads before JSON parsing; no request logging."""
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] not in ("POST", "PUT", "PATCH"):
            return await self.app(scope, receive, send)
        headers = dict(scope.get("headers", []))
        try:
            length = int(headers.get(b"content-length", b"0"))
        except ValueError:
            return await error(400, "invalid_request")(scope, receive, send)
        if length > MAX_BODY:
            return await error(413, "request_too_large")(scope, receive, send)
        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            body.extend(message.get("body", b""))
            if len(body) > MAX_BODY:
                return await error(413, "request_too_large")(scope, receive, send)
            if not message.get("more_body", False):
                break
        delivered = False

        async def replay():
            nonlocal delivered
            if delivered:
                return await receive()
            delivered = True
            return {"type": "http.request", "body": bytes(body), "more_body": False}

        await self.app(scope, replay, send)


def create_app(settings: Settings | None = None, provider=None) -> FastAPI:
    settings = settings or Settings.from_env()
    if not 32 <= len(settings.app_token) <= 256 or not settings.app_token.isascii() or any(char.isspace() for char in settings.app_token):
        raise ValueError("Set THIRTEENTH_APP_TOKEN to a private random token (32–256 characters).")
    if settings.openai_key and hmac.compare_digest(settings.app_token, settings.openai_key):
        raise ValueError("The client token must differ from the provider key.")
    owned_client = None

    @asynccontextmanager
    async def lifespan(app):
        nonlocal owned_client
        if provider is None:
            owned_client = AsyncOpenAI(api_key=settings.openai_key or "unconfigured", max_retries=0, timeout=60.0)
            app.state.provider = OpenAIProvider(owned_client, settings.analysis_model, settings.transcription_model)
        else:
            app.state.provider = provider
        try:
            yield
        finally:
            if owned_client:
                await owned_client.close()

    app = FastAPI(title="13TH private backend", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(BoundedBody)
    calls = deque()
    slots = asyncio.Semaphore(2)

    @app.exception_handler(RequestValidationError)
    async def invalid_request(request, exception):
        # FastAPI's default response can echo entire invalid private inputs.
        return error(422, "invalid_request")

    @app.exception_handler(HTTPException)
    async def http_error(request, exception):
        return error(exception.status_code, str(exception.detail))

    @app.middleware("http")
    async def no_cache(request, call_next):
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    async def authorize(request: Request):
        supplied = request.headers.get("Authorization", "")
        expected = "Bearer " + settings.app_token
        if not hmac.compare_digest(supplied.encode(), expected.encode()):
            raise HTTPException(401, "unauthorized")
        if request.method == "POST":
            now = time.monotonic()
            while calls and calls[0] <= now - 60:
                calls.popleft()
            if len(calls) >= settings.requests_per_minute:
                raise HTTPException(429, "rate_limited")
            calls.append(now)
            if not settings.openai_key:
                raise HTTPException(503, "provider_not_configured")

    async def run_provider(operation):
        if slots.locked():
            raise HTTPException(429, "server_busy")
        async with slots:
            try:
                return await operation()
            except ProviderRefusal:
                raise HTTPException(422, "analysis_refused") from None
            except APITimeoutError:
                raise HTTPException(504, "provider_timeout") from None
            except APIConnectionError:
                raise HTTPException(502, "provider_unavailable") from None
            except APIStatusError as exception:
                code = {429: "provider_rate_limited", 401: "provider_auth_failed", 403: "provider_auth_failed", 404: "provider_model_unavailable"}.get(exception.status_code, "provider_unavailable")
                raise HTTPException(502 if code == "provider_unavailable" else 503, code) from None
            except (InvalidProviderResponse, ValidationError, ValueError):
                raise HTTPException(502, "invalid_provider_response") from None
            except Exception:
                # No SDK traceback/body should expose private content in server logs.
                raise HTTPException(502, "invalid_provider_response") from None

    @app.get("/health")
    async def health():
        return {"status": "ok", "schema_version": 1}

    @app.get("/v1/status", dependencies=[Depends(authorize)])
    async def status():
        return {"schema_version": 1, "provider_configured": bool(settings.openai_key)}

    @app.post("/v1/analyze", dependencies=[Depends(authorize)], response_model=AnalysisResponse)
    async def analyze(payload: AnalyzeRequest):
        analysis = await run_provider(lambda: app.state.provider.analyze(payload))
        return AnalysisResponse(analysis=analysis, model=settings.analysis_model)

    @app.post("/v1/transcribe", dependencies=[Depends(authorize)], response_model=TranscriptResponse)
    async def transcribe(payload: AudioRequest):
        text = await run_provider(lambda: app.state.provider.transcribe(payload))
        return TranscriptResponse(text=text)

    @app.post("/v1/replies/generate", dependencies=[Depends(authorize)], response_model=RepliesResponse)
    async def generate(payload: ReplyRequest):
        variants = await run_provider(lambda: app.state.provider.generate(payload))
        return RepliesResponse(variants=variants)

    @app.post("/v1/replies/rewrite", dependencies=[Depends(authorize)], response_model=RewriteResponse)
    async def rewrite(payload: RewriteRequest):
        result = await run_provider(lambda: app.state.provider.rewrite(payload))
        return RewriteResponse(text=result.text)

    @app.post("/v1/replies/explain", dependencies=[Depends(authorize)], response_model=ExplanationResponse)
    async def explain(payload: SelectedReplyRequest):
        result = await run_provider(lambda: app.state.provider.explain(payload))
        return ExplanationResponse(explanation=result.explanation)

    return app


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(create_app(), host="127.0.0.1", port=8000, access_log=False, limit_concurrency=10)
