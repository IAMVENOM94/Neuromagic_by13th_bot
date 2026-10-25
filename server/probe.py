"""Opt-in billed smoke test. Outputs only a summary; no keys or conversation logs."""
import argparse
import asyncio
import base64
from pathlib import Path
from openai import AsyncOpenAI
from .app import Settings
from .provider import OpenAIProvider
from .schema import AnalyzeRequest, ImageInput, AudioRequest


async def run(args):
    settings = Settings.from_env()
    if not settings.openai_key:
        raise SystemExit("OPENAI_API_KEY is missing. No provider request was made.")
    if not args.live:
        raise SystemExit("Add --live to authorize the billed provider smoke test.")
    async with AsyncOpenAI(api_key=settings.openai_key, max_retries=0, timeout=60.0) as sdk:
        provider = OpenAIProvider(sdk, settings.analysis_model, settings.transcription_model)
        images = []
        if args.image:
            images = [ImageInput(kind="image", mime_type="image/png", data_base64=base64.b64encode(Path(args.image).read_bytes()).decode())]
        request = AnalyzeRequest(schema_version=1, consent_to_cloud=True,
            conversation="Собеседница: Как прошёл день? 🙂\nЯ: Хорошо, закончил проект. Как твой?\nСобеседница: Устала, но на выходных хочу выбраться на прогулку.", images=images)
        try:
            result = await provider.analyze(request)
            assert result.context_summary and result.next_step
            assert all(item.alternative for item in result.emotional_tone_hypotheses + result.interest_hypotheses)
            print("Live structured analysis passed; model=" + settings.analysis_model)
            if args.audio:
                source = Path(args.audio)
                payload = AudioRequest(schema_version=1, consent_to_cloud=True, format=source.suffix.lstrip("."), data_base64=base64.b64encode(source.read_bytes()).decode())
                text = await provider.transcribe(payload)
                assert text
                print("Live transcription passed; transcript content was not logged.")
        except Exception:
            raise SystemExit("Live provider verification failed. Check account access, billing, model and network; no private response was logged.") from None


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true")
    parser.add_argument("--image", help="Optional PNG test image")
    parser.add_argument("--audio", help="Optional short WAV/MP3/M4A/OGG/WebM test audio")
    asyncio.run(run(parser.parse_args()))
