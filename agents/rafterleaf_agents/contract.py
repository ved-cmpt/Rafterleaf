"""Typed answers and the recorded-run format."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Literal

from jsonschema import Draft202012Validator, FormatChecker
from pydantic import BaseModel, ConfigDict, Field, field_validator

from .records import Json

Status = Literal["answered", "needs_input", "insufficient_evidence", "conflict", "unavailable"]
FieldName = Literal["purchase_order_number", "equipment_tag", "expected_delivery_date"]
Intent = Literal[
    "delivery_blocker", "delivery_date", "procedure_or_instruction", "weekly_counts", "other"
]

RUN_SCHEMA: Json = json.loads(
    (Path(__file__).parents[1] / "schemas" / "recorded-run.schema.json").read_text(encoding="utf-8")
)


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Claim(Strict):
    text: str = Field(
        min_length=1, max_length=300, description="One factual sentence, using exact dates."
    )
    sources: list[str] = Field(
        min_length=1, max_length=8, description="Source keys that support this sentence."
    )


class Answer(Strict):
    """What the model writes. It never writes a status: Python decides that."""

    claims: list[Claim] = Field(min_length=1, max_length=4)
    missingFields: list[FieldName] = Field(
        max_length=3, description="Names in requiredFields marked MISSING."
    )
    followUpQuestion: str | None = Field(
        max_length=200, description="One question for the coordinator, or null."
    )

    @field_validator("followUpQuestion")
    @classmethod
    def blank_means_none(cls, value: str | None) -> str | None:
        return value if value and value.strip() else None


def answer_schema(allowed_sources: list[str]) -> Json:
    """The JSON schema the model must fill, with only this run's source keys allowed."""
    schema = Answer.model_json_schema()
    sources = schema["$defs"]["Claim"]["properties"]["sources"]
    sources["items"] = {"type": "string", "enum": allowed_sources}
    return schema


def intent_schema() -> Json:
    names = list(Intent.__args__)  # type: ignore[attr-defined]
    return {
        "type": "object",
        "properties": {"intent": {"type": "string", "enum": names}},
        "required": ["intent"],
        "additionalProperties": False,
    }


def validate_run(run: Json) -> None:
    Draft202012Validator(RUN_SCHEMA, format_checker=FormatChecker()).validate(run)
