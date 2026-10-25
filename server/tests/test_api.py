import base64
import json
from pathlib import Path
from types import SimpleNamespace

from fastapi.testclient import TestClient
import httpx2
from openai import AsyncOpenAI
import pytest

from server.app import create_app, Settings, MAX_BODY
from server.provider import OpenAIProvider, ProviderRefusal
from server.schema import Analysis

TOKEN = "private-test-token-" + "x" * 32
FIXTURE = json.loads((Path(__file__).parents[1] / "contract/analysis-response.example.json").read_text(encoding="utf-8"))
HEADERS = {"Authorization": "Bearer " + TOKEN}
PAYLOAD = {"schema_version": 1, "consent_to_cloud": True, "conversation": "Собеседница: Как прошёл день? 🙂\nЯ: Хорошо!"}


class FakeProvider:
    calls = 0

    async def analyze(self, payload):
        self.calls += 1
        return Analysis.model_validate(FIXTURE["analysis"])

    async def transcribe(self, payload):
        self.calls += 1
        return "Привет! Как прошёл день?"


def app(provider=None, key="test-not-real", rate=12):
    return create_app(Settings(TOKEN, key, requests_per_minute=rate), provider or FakeProvider())


def test_requires_distinct_strong_client_token():
    with pytest.raises(ValueError):
        create_app(Settings("short"))
    with pytest.raises(ValueError):
        create_app(Settings(TOKEN, TOKEN))


def test_authentication_and_configuration_fail_closed_without_provider_call():
    provider = FakeProvider()
    with TestClient(app(provider, key="")) as client:
        assert client.get("/health").status_code == 200
        assert client.post("/v1/analyze", json=PAYLOAD).status_code == 401
        response = client.post("/v1/analyze", json=PAYLOAD, headers=HEADERS)
        assert response.status_code == 503
        assert response.json() == {"error": {"code": "provider_not_configured"}}
        assert provider.calls == 0


def test_typed_analysis_and_no_cache():
    with TestClient(app()) as client:
        response = client.post("/v1/analyze", json=PAYLOAD, headers=HEADERS)
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-store"
        body = response.json()
        assert body["schema_version"] == 1
        assert body["analysis"]["interest_hypotheses"][0]["alternative"]
        assert "observations" in body["analysis"]
        assert body["analysis"]["relationship_progress"]["suggested_stage"] == "acquaintance"
        assert body["analysis"]["relationship_progress"]["uncertainty"]


@pytest.mark.parametrize("change", [{"consent_to_cloud": False}, {"conversation": " "}, {"schema_version": 2}, {"unexpected": "private-value"}, {"images": [{"kind": "image", "mime_type": "image/png", "data_base64": "invalid-private-image"}]}])
def test_invalid_inputs_do_not_echo_private_values(change):
    with TestClient(app()) as client:
        response = client.post("/v1/analyze", json=PAYLOAD | change, headers=HEADERS)
        assert response.status_code == 422
        assert response.json() == {"error": {"code": "invalid_request"}}
        assert "private" not in response.text


def test_rate_limit_and_payload_limit_prevent_unbounded_work():
    provider = FakeProvider()
    with TestClient(app(provider, rate=1)) as client:
        assert client.post("/v1/analyze", json=PAYLOAD, headers=HEADERS).status_code == 200
        assert client.post("/v1/analyze", json=PAYLOAD, headers=HEADERS).status_code == 429
        assert client.post("/v1/analyze", content=b"x" * (MAX_BODY + 1), headers=HEADERS).status_code == 413
        assert provider.calls == 1


def test_audio_transcription_and_format_validation():
    with TestClient(app()) as client:
        audio = {"schema_version": 1, "consent_to_cloud": True, "format": "wav", "data_base64": base64.b64encode(b"RIFF0000WAVE" + b"0" * 50).decode()}
        response = client.post("/v1/transcribe", json=audio, headers=HEADERS)
        assert response.status_code == 200
        assert response.json()["text"].startswith("Привет")
        assert "интонация" in response.json()["limitation"]
        audio["format"] = "m4a"
        assert client.post("/v1/transcribe", json=audio, headers=HEADERS).status_code == 422


def test_provider_failure_never_returns_private_traceback(caplog):
    class Broken(FakeProvider):
        async def analyze(self, payload):
            raise RuntimeError("secret-provider-key and private conversation")
    with TestClient(app(Broken())) as client:
        response = client.post("/v1/analyze", json=PAYLOAD, headers=HEADERS)
        assert response.status_code == 502
        assert "secret-provider-key" not in response.text + caplog.text
        assert "private conversation" not in response.text + caplog.text


def test_real_sdk_request_and_parse_contract_with_mock_http():
    seen = []

    async def handle(request):
        body = json.loads(request.content)
        seen.append(body)
        assert request.headers["authorization"] == "Bearer test-provider-key"
        return httpx2.Response(200, json={
            "id": "resp_fixture", "object": "response", "created_at": 0, "status": "completed", "model": "gpt-6-luna",
            "output": [{"id": "msg_fixture", "type": "message", "role": "assistant", "status": "completed", "content": [{"type": "output_text", "text": json.dumps(FIXTURE["analysis"], ensure_ascii=False), "annotations": []}]}],
        })

    sdk = AsyncOpenAI(api_key="test-provider-key", max_retries=0, http_client=httpx2.AsyncClient(transport=httpx2.MockTransport(handle)))
    provider = OpenAIProvider(sdk, "gpt-6-luna", "gpt-transcribe")
    with TestClient(app(provider)) as client:
        image = {"kind": "sticker_frame", "mime_type": "image/png", "data_base64": base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"0" * 20).decode()}
        response = client.post("/v1/analyze", json=PAYLOAD | {"images": [image]}, headers=HEADERS)
        assert response.status_code == 200
        assert response.json()["analysis"] == FIXTURE["analysis"]
    assert seen[0]["store"] is False
    assert seen[0]["max_output_tokens"] == 6000
    assert seen[0]["text"]["format"]["type"] == "json_schema"
    assert seen[0]["text"]["format"]["strict"] is True
    assert seen[0]["input"][0]["content"][1]["type"] == "input_image"
    assert not seen[0].get("tools")

@pytest.mark.parametrize('provider_status,expected', [(429, 'provider_rate_limited'), (401, 'provider_auth_failed'), (404, 'provider_model_unavailable'), (500, 'provider_unavailable')])
def test_sdk_errors_are_mapped_without_retries_or_sensitive_bodies(provider_status, expected):
    seen = []
    async def handle(request):
        seen.append(request)
        return httpx2.Response(provider_status, json={'error': {'message': 'private upstream content', 'type': 'test_error'}})
    sdk = AsyncOpenAI(api_key='not-real', max_retries=0, http_client=httpx2.AsyncClient(transport=httpx2.MockTransport(handle)))
    with TestClient(app(OpenAIProvider(sdk, 'gpt-6-luna', 'gpt-transcribe'))) as client:
        response = client.post('/v1/analyze', json=PAYLOAD, headers=HEADERS)
        assert response.status_code in (502, 503)
        assert response.json() == {'error': {'code': expected}}
        client.portal.call(sdk.close)
    assert len(seen) == 1


def test_real_sdk_audio_upload_contract_with_mock_http():
    seen = []
    async def handle(request):
        content = await request.aread()
        seen.append(content)
        assert request.url.path == '/v1/audio/transcriptions'
        assert b'filename="voice.ogg"' in content
        assert b'gpt-transcribe' in content
        return httpx2.Response(200, json={'text': 'Привет, Мария!'})
    sdk = AsyncOpenAI(api_key='not-real', max_retries=0, http_client=httpx2.AsyncClient(transport=httpx2.MockTransport(handle)))
    with TestClient(app(OpenAIProvider(sdk, 'gpt-6-luna', 'gpt-transcribe'))) as client:
        payload = {'schema_version': 1, 'consent_to_cloud': True, 'format': 'ogg', 'data_base64': base64.b64encode(b'OggS' + b'0' * 30).decode()}
        response = client.post('/v1/transcribe', json=payload, headers=HEADERS)
        assert response.status_code == 200
        assert response.json()['text'] == 'Привет, Мария!'
        client.portal.call(sdk.close)
    assert len(seen) == 1
