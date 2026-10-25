import json
import httpx2
import pytest
from openai import AsyncOpenAI
from fastapi.testclient import TestClient
from server.app import create_app, Settings
from server.provider import OpenAIProvider
from server.schema import ReplyVariants

TOKEN = "reply-test-token-" + "x" * 40
HEADERS = {"Authorization": "Bearer " + TOKEN}
PAYLOAD = {"schema_version": 1, "consent_to_cloud": True, "conversation": "Она: В субботу хочу погулять у реки 🙂", "intensity": 35,
    "character": {"humor": 23, "flirt": 48, "bold": 71, "romance": 32}}
VARIANTS = {"natural": "Я тоже люблю набережную. В какое время собираешься?", "charismatic": "Набережная зовёт? Готов составить компанию и проверить местный кофе 🙂", "bold": "Давай прогуляемся вместе в субботу. Как тебе в три?"}


def sdk_provider(seen, duplicate=False):
    async def handle(request):
        body = json.loads(request.content)
        seen.append(body)
        data = json.loads(body["input"][0]["content"][0]["text"])
        if "instruction" in data:
            result = {"text": "Прогуляемся в субботу?"}
        elif "selected_text" in data:
            result = {"explanation": "Продолжает тему прогулки и задаёт конкретный вопрос, оставляя выбор собеседнице."}
        else:
            result = VARIANTS if not duplicate else {key: "Одинаковый текст" for key in VARIANTS}
        return httpx2.Response(200, json={"id": "resp_fixture", "object": "response", "created_at": 0, "status": "completed", "model": "gpt-6-luna",
            "output": [{"id": "msg_fixture", "type": "message", "role": "assistant", "status": "completed", "content": [{"type": "output_text", "text": json.dumps(result, ensure_ascii=False), "annotations": []}]}]})
    sdk = AsyncOpenAI(api_key="not-a-real-key", max_retries=0, http_client=httpx2.AsyncClient(transport=httpx2.MockTransport(handle)))
    return sdk, OpenAIProvider(sdk, "gpt-6-luna", "gpt-transcribe")


def test_real_sdk_three_variants_rewrite_and_explanation_contract():
    seen = []
    sdk, provider = sdk_provider(seen)
    with TestClient(create_app(Settings(TOKEN, "not-real"), provider)) as client:
        result = client.post("/v1/replies/generate", headers=HEADERS, json=PAYLOAD)
        assert result.status_code == 200
        assert result.json() == {"schema_version": 1, "variants": VARIANTS}
        selected = PAYLOAD | {"selected_style": "bold", "selected_text": "Моя правка: погуляем вечером?"}
        for instruction in ["retry", "bolder", "gentler", "shorter", "humor"]:
            result = client.post("/v1/replies/rewrite", headers=HEADERS, json=selected | {"instruction": instruction})
            assert result.status_code == 200 and result.json()["text"] == "Прогуляемся в субботу?"
        result = client.post("/v1/replies/explain", headers=HEADERS, json=selected)
        assert result.status_code == 200 and result.json()["explanation"]
        client.portal.call(sdk.close)
    for body in seen:
        data = json.loads(body["input"][0]["content"][0]["text"])
        assert data["conversation"] == PAYLOAD["conversation"] and data["intensity"] == 35
        assert data["character"] == PAYLOAD["character"]
        assert body["store"] is False and body["text"]["format"]["strict"] is True and not body.get("tools")
    assert json.loads(seen[1]["input"][0]["content"][0]["text"])["selected_text"].startswith("Моя правка")
    assert len(seen) == 7


@pytest.mark.parametrize("path,change", [
    ("generate", {"consent_to_cloud": False}), ("generate", {"intensity": -1}), ("generate", {"intensity": 101}),
    ("rewrite", {"selected_style": "bold", "selected_text": " ", "instruction": "shorter"}),
    ("rewrite", {"selected_style": "bold", "selected_text": "private-content", "instruction": "send_message"}),
    ("explain", {"selected_style": "unknown", "selected_text": "private-content"}),
    *[("generate", {"character": {field: 101}}) for field in ("humor", "flirt", "bold", "romance")],
])
def test_reply_validation_and_auth_prevent_provider_calls(path, change):
    seen = []
    sdk, provider = sdk_provider(seen)
    with TestClient(create_app(Settings(TOKEN, "not-real"), provider)) as client:
        assert client.post('/v1/replies/' + path, json=PAYLOAD | change).status_code == 401
        result = client.post('/v1/replies/' + path, headers=HEADERS, json=PAYLOAD | change)
        assert result.status_code == 422 and 'private-content' not in result.text
        client.portal.call(sdk.close)
    assert not seen


def test_duplicate_variants_fail_without_template_fallback():
    seen = []
    sdk, provider = sdk_provider(seen, duplicate=True)
    with TestClient(create_app(Settings(TOKEN, "not-real"), provider)) as client:
        result = client.post('/v1/replies/generate', headers=HEADERS, json=PAYLOAD)
        assert result.status_code == 502 and result.json() == {"error": {"code": "invalid_provider_response"}}
        client.portal.call(sdk.close)
    assert len(seen) == 1


def test_selected_profile_is_passed_to_real_sdk_and_private_extra_fields_are_rejected():
    seen = []
    sdk, provider = sdk_provider(seen)
    profile = {"name": "Мария", "interests": "Астрономия", "preferences": "Любит какао, не пьёт кофе", "facts": "Ходит в планетарий", "history": "Она: Люблю звёзды", "current_stage": "acquaintance"}
    with TestClient(create_app(Settings(TOKEN, "not-real"), provider)) as client:
        response = client.post('/v1/replies/generate', headers=HEADERS, json=PAYLOAD | {"contact_profile": profile})
        assert response.status_code == 200
        data = json.loads(seen[0]["input"][0]["content"][0]["text"])
        assert data['contact_profile']['interests'] == 'Астрономия'
        assert data['contact_profile']['preferences'] == profile['preferences']
        response = client.post('/v1/replies/generate', headers=HEADERS, json=PAYLOAD | {"contact_profile": profile | {"notes": "private-never-upload"}})
        assert response.status_code == 422 and 'private-never-upload' not in response.text
        client.portal.call(sdk.close)
    assert len(seen) == 1
