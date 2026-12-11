def test_judge_scoring():
    import numpy as np
    from app.agents.coordinator import FLAGGED, VERIFIED, judge
    claim = {"id": "c1", "type": "skill", "text": "Skilled in Python", "meta": {"name": "Python"}}
    ev = [{"source": "github", "title": "repo", "url": "", "text": "Language: Python"},
          {"source": "web", "title": "page", "url": "", "text": "I like cooking"}]
    r = judge(claim, ev, np.array([0.4, 0.1]), [])
    assert r["verdict"] == VERIFIED and r["evidence"][0]["title"] == "repo"
    assert judge(claim, ev, np.array([0.4, 0.1]), ["bad", "worse"])["verdict"] == FLAGGED
    assert judge(claim, [], np.array([]), [])["verdict"] == FLAGGED


def test_flags_and_achievements():
    import numpy as np
    from app.agents.coordinator import FLAGGED, judge
    role = {"id": "c2", "type": "role", "text": "Worked at GitHub", "meta": {"employer": "GitHub"}}
    ev = [{"source": "work", "title": "w", "url": "", "text": "GitHub engineer"}]
    assert judge(role, ev, np.array([0.9]), ["Start date mismatch"])["verdict"] == FLAGGED
    ach = {"id": "c3", "type": "achievement", "text": "Led 40 engineers", "meta": {"employer": "GitHub", "name": ""}}
    assert judge(ach, ev, np.array([0.3]), [])["match"] == 0.3  # no employer keyword boost


def test_calibration_and_corroboration():
    import numpy as np
    from app.agents.coordinator import VERIFIED, calibrate, judge, keyword_hit
    assert calibrate(0.1) == 0.0 and calibrate(0.4) == 0.5 and calibrate(0.6) == 0.85 and calibrate(0.9) == 1.0
    claim = {"id": "c1", "type": "project", "text": "Built Fenlo search", "meta": {"name": "Fenlo"}}
    ev = [{"source": "web", "title": "fenlo.io", "url": "", "text": "Fenlo enterprise search"},
          {"source": "github", "title": "repo", "url": "", "text": "fenlo backend"}]
    r = judge(claim, ev, np.array([0.45, 0.35]), [])  # 0.75 and 0.65 after keyword boost, two sources
    assert r["verdict"] == VERIFIED and r["confidence"] == 1.0 and "corroborated by 2 sources" in r["reason"]
    assert not keyword_hit({"type": "skill", "meta": {"name": "C"}}, "C# and C++ developer")
    assert keyword_hit({"type": "skill", "meta": {"name": "C"}}, "systems code in C, Rust")


def test_llm_cannot_overrule_flags(monkeypatch):
    from app import llm
    from app.agents.coordinator import FLAGGED, llm_refine
    r = {"id": "c1", "text": "x", "flags": ["Start date mismatch"], "evidence": [], "verdict": FLAGGED,
         "confidence": 0.3, "reason": "rules"}
    monkeypatch.setattr(llm, "ask_json", lambda p: [{"id": "c1", "verdict": "Verified", "confidence": 0.99}])
    llm_refine([r])
    assert r["verdict"] == FLAGGED


def test_flagged_confidence_and_generic_suffix():
    import numpy as np
    from app.agents.coordinator import FLAGGED, judge, keyword_hit
    role = {"id": "c1", "type": "role", "text": "Worked at Acme", "meta": {"employer": "Acme"}}
    ev = [{"source": "work", "title": "w", "url": "", "text": "Acme engineer", "claim_id": "c1"}]
    r = judge(role, ev, np.array([0.9]), ["Start date mismatch"])
    assert r["verdict"] == FLAGGED and r["confidence"] <= 0.45
    assert keyword_hit({"type": "skill", "meta": {"name": "CI/CD Pipelines"}}, "Uses CI/CD: found in 3 repos")
