"""LLM path with the HTTP layer mocked: no key or network needed."""
import json

import pytest
import requests

from app import llm
from app.agents import claims as claims_mod
from app.agents.coordinator import FLAGGED, PARTIAL, VERIFIED, llm_refine

CV = "Skills\nPython, Docker\n"


class FakeResp:
    def __init__(self, content=None, status_error=None):
        self.content, self.status_error = content, status_error

    def raise_for_status(self):
        if self.status_error:
            raise self.status_error

    def json(self):
        return {"choices": [{"message": {"content": self.content}}]}


@pytest.fixture
def fake_llm(monkeypatch):
    """Enable the LLM via env and route requests.post to a scripted reply; returns the call log."""
    monkeypatch.setenv("LLM_BASE_URL", "http://llm.test/v1/")
    monkeypatch.setenv("LLM_MODEL", "test-model")
    monkeypatch.setenv("LLM_API_KEY", "sk-test")
    calls = []

    def reply(content=None, raises=None, status_error=None):
        def post(url, **kw):
            calls.append({"url": url, **kw})
            if raises:
                raise raises
            return FakeResp(content, status_error)
        monkeypatch.setattr(llm.requests, "post", post)
    return calls, reply


def test_disabled_without_env_makes_no_call(monkeypatch):
    for k in ("LLM_BASE_URL", "LLM_MODEL", "LLM_API_KEY"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setattr(llm.requests, "post", lambda *a, **k: pytest.fail("HTTP call made"))
    assert not llm.enabled()
    assert llm.ask_json("hi") is None


def test_ask_json_parses_fenced_prose_and_sends_request(fake_llm):
    calls, reply = fake_llm
    reply('Sure! Here you go:\n```json\n[{"a": 1}]\n```\nHope that helps.')
    assert llm.ask_json("prompt") == [{"a": 1}]
    call = calls[0]
    assert call["url"] == "http://llm.test/v1/chat/completions"
    assert call["headers"]["Authorization"] == "Bearer sk-test"
    assert call["json"]["model"] == "test-model"
    assert call["json"]["messages"][0]["content"] == "prompt"


@pytest.mark.parametrize("kw", [
    {"status_error": requests.HTTPError("429 Too Many Requests")},
    {"raises": requests.Timeout("timed out")},
    {"content": "I cannot help with that."},
    {"content": "[not json]"},
])
def test_ask_json_returns_none_on_failure(fake_llm, kw):
    _, reply = fake_llm
    reply(**kw)
    assert llm.ask_json("prompt") is None


def test_extract_claims_uses_valid_llm_output(fake_llm):
    _, reply = fake_llm
    reply(json.dumps([
        {"type": "skill", "text": "Skilled in Rust", "name": "Rust"},
        {"type": "education", "text": "BSc CS"},  # filtered: not a claim type
        {"type": "role", "text": "Engineer at Acme", "title": "Engineer", "employer": "Acme",
         "start": "Jan 2021", "end": "Mar 2023"},
        {"type": "project", "text": ""},  # filtered: empty text
        "junk",  # filtered: not a dict
    ]))
    out = claims_mod.extract_claims(CV)
    assert [(c["id"], c["type"]) for c in out] == [("c1", "skill"), ("c2", "role")]
    assert out[0]["meta"]["name"] == "Rust"
    assert out[1]["meta"] == {"name": "", "title": "Engineer", "employer": "Acme",
                                   "start": "2021-01", "end": "2023-03"}


@pytest.mark.parametrize("content", ["no json here", '{"claims": []}', '[{"type": "hobby", "text": "chess"}]'])
def test_extract_claims_falls_back_to_rules(fake_llm, content):
    _, reply = fake_llm
    reply(content)
    out = claims_mod.extract_claims(CV)
    assert [c["meta"]["name"] for c in out] == ["Python", "Docker"]
    assert [c["id"] for c in out] == ["c1", "c2"]


def _result(id_, conf=0.5):
    return {"id": id_, "text": f"claim {id_}", "flags": [], "confidence": conf, "verdict": PARTIAL,
            "reason": "rule reason", "evidence": [{"title": "repo", "text": "x" * 1000}]}


def test_llm_refine_overrides_only_valid_answers(fake_llm):
    calls, reply = fake_llm
    reply(json.dumps([
        {"id": "c1", "verdict": VERIFIED, "confidence": 1.7, "reason": "repo shows it"},
        {"id": "c2", "verdict": FLAGGED, "confidence": -3},
        {"id": "c3", "verdict": "Maybe", "confidence": 0.9},  # invalid verdict: ignored
        {"id": "c9", "verdict": VERIFIED, "confidence": 0.9},  # unknown id: ignored
        {"id": "c4", "verdict": VERIFIED, "confidence": "high"},  # bad confidence: keep rule score
    ]))
    results = [_result("c1"), _result("c2"), _result("c3"), _result("c4"), _result("c5")]
    llm_refine(results)
    r = {x["id"]: x for x in results}
    assert (r["c1"]["verdict"], r["c1"]["confidence"]) == (VERIFIED, 1.0)
    assert r["c1"]["reason"] == "LLM: repo shows it | rules: rule reason"
    assert (r["c2"]["verdict"], r["c2"]["confidence"]) == (FLAGGED, 0.0)
    assert (r["c4"]["verdict"], r["c4"]["confidence"]) == (VERIFIED, 0.5)
    for i in ("c3", "c5"):
        assert r[i] == _result(i)
    sent = calls[0]["json"]["messages"][0]["content"]
    assert '"x' + "x" * 399 + '"' in sent and "x" * 401 not in sent  # evidence truncated to 400 chars
