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
    assert judge(ach, ev, np.array([0.3]), [])["confidence"] == 0.3  # no employer keyword boost
