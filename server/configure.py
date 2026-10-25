"""Create local secrets file / add a client token without printing secrets."""
import os
from pathlib import Path
import secrets
from dotenv import dotenv_values


def main():
    path = Path(__file__).with_name(".env")
    if not path.exists():
        descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(descriptor, "w", encoding="utf-8") as output:
            output.write("OPENAI_API_KEY=\nOPENAI_ANALYSIS_MODEL=gpt-6-luna\nOPENAI_TRANSCRIPTION_MODEL=gpt-transcribe\n")
            output.write("THIRTEENTH_APP_TOKEN=" + secrets.token_urlsafe(32) + "\n")
        print("Created server/.env. Add OPENAI_API_KEY there, never in the APK or chat.")
    elif not dotenv_values(path, encoding="utf-8-sig").get("THIRTEENTH_APP_TOKEN"):
        with path.open("a", encoding="utf-8") as output:
            output.write("\nTHIRTEENTH_APP_TOKEN=" + secrets.token_urlsafe(32) + "\n")
        print("Added a private client token to server/.env. Existing values were preserved.")
    else:
        print("server/.env already contains a client token; no changes made.")


if __name__ == "__main__":
    main()
