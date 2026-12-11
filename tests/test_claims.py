from pathlib import Path

from app.agents.claims import rule_based, split_sections

CV = (Path(__file__).parent.parent / "samples" / "sample_cv.txt").read_text()


def test_sections_and_claims():
    assert "skills" in split_sections(CV)
    claims = rule_based(CV)
    types = [c["type"] for c in claims]
    skills = {c["meta"]["name"] for c in claims if c["type"] == "skill"}
    assert {"Python", "Docker", "Kubernetes"} <= skills
    roles = [c for c in claims if c["type"] == "role"]
    assert roles[0]["meta"]["title"] == "Software Engineer" and roles[0]["meta"]["employer"] == "GitHub"
    assert roles[1]["meta"]["start"] == "2019-06"
    assert types.count("project") == 3
    assert not any("Example University" in c["text"] for c in claims)  # education skipped
