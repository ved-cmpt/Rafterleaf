"""Semantic Kernel setup: one local chat service and versioned prompts."""

from __future__ import annotations

import json
from typing import Any

import httpx
from semantic_kernel import Kernel
from semantic_kernel.connectors.ai.ollama import (
    OllamaChatCompletion,
    OllamaChatPromptExecutionSettings,
)
from semantic_kernel.functions import KernelArguments
from semantic_kernel.prompt_template import PromptTemplateConfig

from .records import Json
from .settings import MODELS, OLLAMA_URL

SERVICE = "local-chat"
# Values are escaped before rendering, so source text can never open a new message.
TEMPLATE = (
    '<message role="system">{{$instructions}}</message><message role="user">{{$payload}}</message>'
)


class ModelUnavailable(Exception):
    """The local model server is missing, or serves a model other than the pinned one."""


class ChatSettings(OllamaChatPromptExecutionSettings):
    """Adds the switch that keeps a model from producing hidden reasoning."""

    think: bool | None = None
    keep_alive: str | None = None


def chat_settings(schema: Json, max_tokens: int) -> ChatSettings:
    return ChatSettings(
        service_id=SERVICE,
        format=schema,
        think=False,
        keep_alive="60m",
        options={"temperature": 0, "seed": 7, "num_ctx": 8192, "num_predict": max_tokens},
    )


def create_kernel(model: str) -> Kernel:
    kernel = Kernel()
    kernel.add_service(OllamaChatCompletion(SERVICE, model, OLLAMA_URL))
    return kernel


def add_prompt(kernel: Kernel, plugin: str, name: str, schema: Json, max_tokens: int) -> None:
    kernel.add_function(
        plugin_name=plugin,
        function_name=name,
        prompt_template_config=PromptTemplateConfig(
            name=name,
            template=TEMPLATE,
            execution_settings={SERVICE: chat_settings(schema, max_tokens)},
        ),
    )


def prompt_arguments(instructions: str, payload: Any) -> KernelArguments:
    text = payload if isinstance(payload, str) else json.dumps(payload, ensure_ascii=False)
    return KernelArguments(instructions=instructions, payload=text)


async def verify_model(name: str) -> str:
    """Return the digest the server reports, after checking it against the pinned one."""
    try:
        async with httpx.AsyncClient(trust_env=False, timeout=10) as http:
            response = await http.get(f"{OLLAMA_URL}/api/tags")
            response.raise_for_status()
    except httpx.HTTPError as error:
        raise ModelUnavailable("The local model server is not reachable.") from error
    digests = {m["name"]: m["digest"].removeprefix("sha256:") for m in response.json()["models"]}
    digest = digests.get(name)
    if digest is None or f"sha256:{digest}" != MODELS.get(name):
        raise ModelUnavailable(f"{name} is not installed with its pinned digest.")
    return f"sha256:{digest}"
