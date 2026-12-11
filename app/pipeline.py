"""Runs the agents: claim extraction, then the three evidence agents in parallel, then the coordinator."""
from concurrent.futures import ThreadPoolExecutor

from app import llm
from app.agents import claims as claim_agent, coordinator, projects, web, work


def verify(cv_text: str, github_url: str, urls: list[str], history_text: str) -> dict:
    claims = claim_agent.extract_claims(cv_text)
    with ThreadPoolExecutor(max_workers=3) as pool:
        jobs = {
            "Project Evidence Agent": pool.submit(projects.collect, github_url),
            "Social & Web Presence Agent": pool.submit(web.collect, urls),
            "Work History Agent": pool.submit(work.collect, claims, history_text),
        }
        outs = {}
        for name, f in jobs.items():
            try:
                outs[name] = f.result()
            except Exception as e:  # one agent failing must not kill the report
                outs[name] = {"evidence": [], "flags": {}, "errors": [f"{name} failed: {e}"]}

    evidence, flags, errors = [], {}, []
    for o in outs.values():
        evidence += o["evidence"]
        errors += o["errors"]
        for cid, fs in o["flags"].items():
            flags.setdefault(cid, []).extend(fs)

    results = coordinator.coordinate(claims, evidence, flags)
    counts = {v: sum(r["verdict"] == v for r in results)
              for v in (coordinator.VERIFIED, coordinator.PARTIAL, coordinator.FLAGGED)}
    overall = round(100 * sum(r["confidence"] for r in results) / len(results)) if results else 0
    return {"claims": results, "counts": counts, "overall": overall, "errors": errors,
            "evidence_count": len(evidence), "mode": "LLM + Sentence-BERT" if llm.enabled() else "Rules + Sentence-BERT",
            "agents": {name: len(o["evidence"]) for name, o in outs.items()}}
