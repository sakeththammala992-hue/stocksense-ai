"""
StockSense AI — NVIDIA Nemotron Reasoning Advisor.
Uses the OpenAI-compatible NVIDIA Integrate API with streaming reasoning_content + content.
Set NVIDIA_API_KEY in ai-service/.env or environment variables.
"""

from __future__ import annotations

import json
import os
from typing import Any, AsyncGenerator, Dict, List, Optional

from openai import OpenAI

DEFAULT_BASE_URL = "https://integrate.api.nvidia.com/v1"
DEFAULT_MODEL = "nvidia/nemotron-3-ultra-550b-a55b"


def get_nvidia_config() -> Dict[str, Any]:
    api_key = os.environ.get("NVIDIA_API_KEY", "").strip()
    base_url = os.environ.get("NVIDIA_BASE_URL", DEFAULT_BASE_URL).strip() or DEFAULT_BASE_URL
    model = os.environ.get("NVIDIA_MODEL", DEFAULT_MODEL).strip() or DEFAULT_MODEL
    return {
        "configured": bool(api_key),
        "api_key": api_key,
        "base_url": base_url,
        "model": model,
    }


def _sse(payload: Dict[str, Any]) -> str:
    return f"data: {json.dumps(payload)}\n\n"


def stream_nemotron_response(
    messages: List[Dict[str, str]],
    inventory_context: Optional[str] = None,
    enable_thinking: bool = True,
    temperature: float = 1.0,
    top_p: float = 0.95,
    max_tokens: int = 16384,
) -> AsyncGenerator[str, None] | Any:
    """Generator yielding SSE events: reasoning, content, done, or error."""
    cfg = get_nvidia_config()
    if not cfg["configured"]:
        yield _sse({
            "type": "error",
            "error": "NVIDIA_API_KEY is not configured. Set it in ai-service/.env or backend/.env and restart.",
        })
        return

    client = OpenAI(
        base_url=cfg["base_url"],
        api_key=cfg["api_key"],
    )

    system_parts = [
        "You are StockSense AI Advisor, a senior supply-chain analyst and inventory optimization specialist.",
        "Provide crisp, practical, data-backed recommendations referencing exact SKUs, batch numbers, quantities, "
        "Reorder Points (ROP), Safety Stock, EOQ, expiry days left, and FEFO actions from the live inventory context.",
        "Never recommend issuing or selling expired batches.",
    ]
    if inventory_context:
        system_parts.append("\n--- LIVE INVENTORY CONTEXT ---\n" + inventory_context)

    full_messages = [
        {"role": "system", "content": "\n".join(system_parts)},
        *[
            {"role": m.get("role", "user"), "content": str(m.get("content", ""))}
            for m in messages
            if m.get("content")
        ],
    ]

    yield _sse({
        "type": "meta",
        "model": cfg["model"],
        "engine": "python-openai-nvidia",
        "thinkingEnabled": enable_thinking,
    })

    try:
        completion = client.chat.completions.create(
            model=cfg["model"],
            messages=full_messages,
            temperature=temperature,
            top_p=top_p,
            max_tokens=max_tokens,
            extra_body={"chat_template_kwargs": {"enable_thinking": enable_thinking}},
            stream=True,
        )

        for chunk in completion:
            if not getattr(chunk, "choices", None):
                continue
            delta = chunk.choices[0].delta
            reasoning = getattr(delta, "reasoning_content", None)
            if reasoning:
                yield _sse({"type": "reasoning", "text": reasoning})
            if getattr(delta, "content", None) is not None:
                yield _sse({"type": "content", "text": delta.content})

        yield _sse({"type": "done"})
    except Exception as exc:
        yield _sse({"type": "error", "error": str(exc)})
