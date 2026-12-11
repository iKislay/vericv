from pathlib import Path

from app.agents.claims import rule_based

CV = (Path(__file__).parent.parent / "samples" / "sample_cv.txt").read_text()


def test_work_history_flags():
    from app.agents.work import collect
    claims = rule_based(CV)
    for i, c in enumerate(claims):
        c["id"] = f"c{i}"
    history = (Path(__file__).parent.parent / "samples" / "sample_work_history.txt").read_text()
    out = collect(claims, history)
    gh, acme = [c["id"] for c in claims if c["type"] == "role"]
    assert any("mismatch" in f for f in out["flags"][gh])  # CV Jan 2021 vs history Mar 2022
    assert acme not in out["flags"]
    assert any(e.get("claim_id") == acme for e in out["evidence"])


def test_employer_matches_whole_word():
    from app.agents.work import collect
    role = {"id": "c1", "type": "role", "meta": {"employer": "IT", "start": "2020-01", "end": "2021-01"}}
    out = collect([role], "Consultant\nworked with clients")
    assert any("not found" in f for f in out["flags"]["c1"])
