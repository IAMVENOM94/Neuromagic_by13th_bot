from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator
import base64


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ImageInput(StrictModel):
    kind: Literal["image", "sticker_frame"]
    mime_type: Literal["image/jpeg", "image/png", "image/webp"]
    data_base64: str = Field(max_length=2_800_000)

    @model_validator(mode="after")
    def valid_image(self):
        data = base64.b64decode(self.data_base64, validate=True)
        signatures = {
            "image/jpeg": data.startswith(b"\xff\xd8\xff"),
            "image/png": data.startswith(b"\x89PNG\r\n\x1a\n"),
            "image/webp": data.startswith(b"RIFF") and data[8:12] == b"WEBP",
        }
        if not 10 <= len(data) <= 2 * 1024 * 1024 or not signatures[self.mime_type]:
            raise ValueError("invalid image")
        return self


class ContactProfile(StrictModel):
    name: str = Field(max_length=120)
    platform: str = Field(default="", max_length=120)
    interests: str = Field(default="", max_length=2000)
    preferences: str = Field(default="", max_length=2000)
    facts: str = Field(default="", max_length=4000)
    history: str = Field(default="", max_length=25000)
    summary: str = Field(default="", max_length=4000)
    current_stage: Literal["unknown", "first_message", "acquaintance", "interest", "flirt", "planning_meeting", "after_meeting", "relationship"] = "unknown"
    recommendations: str = Field(default="", max_length=4000)


class AnalyzeRequest(StrictModel):
    schema_version: Literal[1]
    consent_to_cloud: Literal[True]
    conversation: str = Field(min_length=1, max_length=25000)
    contact_name: str = Field(default="", max_length=120)
    images: list[ImageInput] = Field(default_factory=list, max_length=2)
    contact_profile: ContactProfile | None = None

    @model_validator(mode="after")
    def nonblank(self):
        if not self.conversation.strip():
            raise ValueError("conversation required")
        return self


class AudioRequest(StrictModel):
    schema_version: Literal[1]
    consent_to_cloud: Literal[True]
    format: Literal["mp3", "m4a", "wav", "webm", "ogg"]
    data_base64: str = Field(max_length=11_200_000)

    def decoded(self) -> bytes:
        return base64.b64decode(self.data_base64, validate=True)

    @model_validator(mode="after")
    def valid_audio(self):
        data = self.decoded()
        valid = {
            "mp3": data.startswith(b"ID3") or (len(data) > 1 and data[0] == 255 and data[1] & 224 == 224),
            "m4a": data[4:8] == b"ftyp",
            "wav": data.startswith(b"RIFF") and data[8:12] == b"WAVE",
            "webm": data.startswith(b"\x1aE\xdf\xa3"),
            "ogg": data.startswith(b"OggS"),
        }
        if not 16 <= len(data) <= 8 * 1024 * 1024 or not valid[self.format]:
            raise ValueError("invalid audio")
        return self


class Observation(StrictModel):
    quote: str
    observation: str


class Hypothesis(StrictModel):
    hypothesis: str
    evidence: str
    alternative: str


class Misstep(StrictModel):
    quote: str
    possible_issue: str
    repair: str


class MediaNote(StrictModel):
    kind: Literal["image", "sticker_frame", "emoji", "transcript"]
    observation: str
    uncertainty: str


class RelationshipProgress(StrictModel):
    suggested_stage: Literal["unknown", "first_message", "acquaintance", "interest", "flirt", "planning_meeting", "after_meeting", "relationship"]
    evidence: str
    uncertainty: str
    alternative: str
    next_step: str


class Analysis(StrictModel):
    context_summary: str
    observations: list[Observation]
    emotional_tone_hypotheses: list[Hypothesis]
    interest_hypotheses: list[Hypothesis]
    communication_style: str
    humor_advice: str
    flirt_advice: str
    unanswered_questions: list[str]
    missing_context: list[str]
    possible_missteps: list[Misstep]
    next_step: str
    next_step_reason: str
    media_notes: list[MediaNote]
    relationship_progress: RelationshipProgress | None = None


class AnalysisResponse(StrictModel):
    schema_version: Literal[1] = 1
    analysis: Analysis
    model: str


class TranscriptResponse(StrictModel):
    schema_version: Literal[1] = 1
    text: str
    limitation: str = "Автоматическая расшифровка может ошибаться. Проверь текст и автора; интонация и эмоции по расшифровке не устанавливаются."


class CharacterSettings(StrictModel):
    humor: int = Field(ge=0, le=100, default=50)
    flirt: int = Field(ge=0, le=100, default=50)
    bold: int = Field(ge=0, le=100, default=50)
    romance: int = Field(ge=0, le=100, default=50)


class ReplyRequest(AnalyzeRequest):
    intensity: int = Field(ge=0, le=100, default=50)
    character: CharacterSettings = Field(default_factory=CharacterSettings)


class SelectedReplyRequest(ReplyRequest):
    selected_style: Literal["natural", "charismatic", "bold"]
    selected_text: str = Field(min_length=1, max_length=2500)

    @model_validator(mode="after")
    def selected_nonblank(self):
        if not self.selected_text.strip():
            raise ValueError("selected reply required")
        return self


class RewriteRequest(SelectedReplyRequest):
    instruction: Literal["retry", "bolder", "gentler", "shorter", "humor"]


class ReplyVariants(StrictModel):
    natural: str = Field(min_length=1, max_length=2500)
    charismatic: str = Field(min_length=1, max_length=2500)
    bold: str = Field(min_length=1, max_length=2500)

    @model_validator(mode="after")
    def distinct(self):
        texts = [self.natural.strip(), self.charismatic.strip(), self.bold.strip()]
        if not all(texts) or len({text.casefold() for text in texts}) != 3:
            raise ValueError("three distinct replies required")
        return self


class ReplyText(StrictModel):
    text: str = Field(min_length=1, max_length=2500)


class ReplyExplanation(StrictModel):
    explanation: str = Field(min_length=1, max_length=2500)


class RepliesResponse(StrictModel):
    schema_version: Literal[1] = 1
    variants: ReplyVariants


class RewriteResponse(ReplyText):
    schema_version: Literal[1] = 1


class ExplanationResponse(ReplyExplanation):
    schema_version: Literal[1] = 1
