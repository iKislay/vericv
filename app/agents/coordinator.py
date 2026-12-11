"""Verification Coordinator: retrieves evidence per claim (Sentence-BERT), scores it, assigns a verdict."""
import json
import re

import numpy as np

from app import llm

VERIFIED, PARTIAL, FLAGGED = "Verified", "Partially Supported", "Unsupported/Flagged"
TOP_K = 3
_model = None


def embed(texts: list[str]) -> np.ndarray:
    global _model
    if _model is None:  # ~90 MB, downloaded once, then cached locally
        from sentence_transformers import SentenceTransformer
        _model = SentenceTransformer("all-MiniLM-L6-v2")
    return _model.encode(texts, normalize_embeddings=True)


def keyword_hit(claim: dict, text: str) -> bool:
    # achievements get no boost: an employer name in the evidence says nothing about the achievement itself
    key = {"role": claim["meta"].get("employer"), "skill": claim["meta"].get("name"),
           "project": claim["meta"].get("name")}.get(claim["type"]) or ""
    # "CI/CD Pipelines" should also match evidence that just says "CI/CD"
    keys = {key, re.sub(r"\s+(pipelines?|integration|development|framework|library|sdk)$", "", key, flags=re.I)}
    # '#'/'+' count as word chars so skill "C" does not match "C#" or "C++"
    return any(k and re.search(rf"(?<![\w#+]){re.escape(k.lower())}(?![\w#+])", text.lower()) for k in keys)


def verdict_for(score: float) -> str:
    return VERIFIED if score >= 0.6 else PARTIAL if score >= 0.4 else FLAGGED


def calibrate(score: float) -> float:
    """Raw match score -> displayed confidence. Sentence-BERT similarity between a CV line and a web page
    rarely passes ~0.75 even for a perfect match, so 0.7+ means certain. Verified (>=0.6) maps to >=85%,
    Partially Supported (>=0.4) to >=50%."""
    return float(np.interp(score, [0.2, 0.4, 0.6, 0.7], [0.0, 0.5, 0.85, 1.0]))


def judge(claim: dict, evidence: list[dict], sims: np.ndarray, flags: list[str]) -> dict:
    """Rule-based judgement. sims[i] = cosine(claim, evidence[i])."""
    scored = []
    for ev, s in zip(evidence, sims):
        s = float(s)
        if keyword_hit(claim, ev["text"]):
            s += 0.3  # exact name match is strong evidence that embeddings alone under-rate
        if ev.get("claim_id") == claim["id"]:
            s += 0.3  # work agent matched this exact role
        scored.append({**ev, "score": round(min(s, 1.0), 3)})
    top = sorted(scored, key=lambda e: e["score"], reverse=True)[:TOP_K]
    score = top[0]["score"] if top else 0.0
    reason = (f"Best match {score:.2f} in '{top[0]['title']}'"
              + (" (exact keyword match)" if keyword_hit(claim, top[0]["text"]) else "")) if top else "No evidence found."
    sources = {e["source"] for e in scored if e["score"] >= 0.5}
    if len(sources) > 1:  # independent sources agreeing is stronger than any single match
        score += 0.1 * (len(sources) - 1)
        reason += f"; corroborated by {len(sources)} sources ({', '.join(sorted(sources))})"
    score = max(0.0, score - 0.25 * len(flags))
    if flags:
        reason += " | " + " ".join(flags)
    conf = min(calibrate(score), 0.45) if flags else calibrate(score)  # a flagged claim never looks confident
    return {**claim, "match": round(score, 3), "confidence": round(conf, 2),
            "verdict": FLAGGED if flags else verdict_for(score),
            "reason": reason, "flags": flags, "evidence": [e for e in top if e["score"] > 0.2]}


JUDGE_PROMPT = """You verify CV claims against evidence (retrieval-augmented). For each claim decide if the EVIDENCE
supports it. Use only the evidence given; absence of evidence means not supported. Respect the flags.
Return ONLY a JSON array: [{{"id": "...", "verdict": "Verified"|"Partially Supported"|"Unsupported/Flagged",
"confidence": 0.0-1.0, "reason": "<one sentence citing the evidence title>"}}]

{items}"""


def llm_refine(results: list[dict]) -> None:
    """One batched LLM call over all claims; overwrites rule-based verdicts where it answers."""
    items = [{"id": r["id"], "claim": r["text"], "flags": r["flags"],
              "evidence": [{"title": e["title"], "text": e["text"][:400]} for e in r["evidence"]]} for r in results]
    out = llm.ask_json(JUDGE_PROMPT.format(items=json.dumps(items, indent=1)))
    by_id = {r["id"]: r for r in results}
    for o in out if isinstance(out, list) else []:
        r = by_id.get(o.get("id")) if isinstance(o, dict) else None
        if r and not r["flags"] and o.get("verdict") in (VERIFIED, PARTIAL, FLAGGED):
            try:
                r["confidence"] = round(min(max(float(o.get("confidence", r["confidence"])), 0.0), 1.0), 2)
            except (TypeError, ValueError):
                pass
            r["verdict"], r["reason"] = o["verdict"], f"LLM: {o.get('reason', '')} | rules: {r['reason']}"


def coordinate(claims: list[dict], evidence: list[dict], flags: dict) -> list[dict]:
    if not claims:
        return []
    if evidence:
        # shortcut: in-memory numpy matrix is our vector store; swap for FAISS/Chroma if evidence grows large
        sims = embed([c["text"] for c in claims]) @ embed([e["text"] for e in evidence]).T
    else:
        sims = np.zeros((len(claims), 0))
    results = [judge(c, evidence, sims[i], flags.get(c["id"], [])) for i, c in enumerate(claims)]
    if llm.enabled():
        llm_refine(results)
    return results
