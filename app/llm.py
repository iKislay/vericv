"""Optional LLM via any free OpenAI-compatible endpoint (Gemini free tier, Groq, local Ollama).

Unset LLM_BASE_URL/LLM_MODEL -> every caller falls back to rule-based logic, so the app runs offline.
"""
import json
import os
import re

import requests


def enabled() -> bool:
    return bool(os.getenv("LLM_BASE_URL") and os.getenv("LLM_MODEL"))


def ask_json(prompt: str):
    """Send one prompt, return parsed JSON from the reply, or None on any failure."""
    if not enabled():
        return None
    try:
        r = requests.post(
            os.environ["LLM_BASE_URL"].rstrip("/") + "/chat/completions",
            headers={"Authorization": f"Bearer {os.getenv('LLM_API_KEY', 'none')}"},
            json={"model": os.environ["LLM_MODEL"], "temperature": 0,
                  "messages": [{"role": "user", "content": prompt}]},
            timeout=120,
        )
        r.raise_for_status()
        text = r.json()["choices"][0]["message"]["content"]
        return json.loads(re.search(r"[\[{].*[\]}]", text, re.S).group(0))
    except Exception as e:  # network, quota, bad JSON: caller falls back
        print(f"[llm] falling back to rules: {e}")
        return None
