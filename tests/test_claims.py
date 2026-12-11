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


def test_real_world_layout():
    cv = """WORK EXPERIENCE
Founder & Lead Engineer | Fenlo (fenlo.io) Sep 2025 – Present
• Built a search platform using FastAPI,
Celery and PostgreSQL.
KEY PROJECTS
Copium – Context proxy [GitHub] Python, Rust
• Saved 1.4 billion tokens
across 50,000 sessions.
TECHNICAL SKILLS
Languages JavaScript (Expert), TypeScript
ACHIEVEMENTS & LEADERSHIP
• 7x Hackathon Winner: top 3
out of 400 teams."""
    claims = rule_based(cv)
    role = next(c for c in claims if c["type"] == "role")
    assert role["meta"]["employer"] == "Fenlo" and role["meta"]["title"] == "Founder & Lead Engineer"
    texts = [c["text"] for c in claims]
    assert "Built a search platform using FastAPI, Celery and PostgreSQL." in texts  # wrapped line joined
    proj = next(c for c in claims if c["type"] == "project")
    assert proj["meta"]["name"] == "Copium" and "50,000 sessions" in proj["text"]
    assert "Skilled in TypeScript" in texts
    assert any(t.startswith("7x Hackathon Winner") and "400 teams" in t for t in texts)


def test_dates_on_their_own_line():
    cv = "Experience\nSoftware Engineer at Acme Corp\nJan 2021 - Present\n- Built APIs\nJun 2019 - Dec 2019\n"
    claims = rule_based(cv)  # used to crash: empty header left after removing the dates
    roles = [c for c in claims if c["type"] == "role"]
    assert roles[0]["meta"]["title"] == "Software Engineer" and roles[0]["meta"]["employer"] == "Acme Corp"
    assert len(roles) == 1  # trailing bare date line with no title after it: no empty role
    assert any(c["text"] == "Built APIs" for c in claims)


def test_dates_before_title_and_labelled_skills():
    claims = rule_based("SKILLS\nLanguages: Python, Java; Frameworks: React\n"
                        "EXPERIENCE\nJan 2020 - Present\nSoftware Engineer, Google\n- Built search")
    assert {"Python", "Java", "React"} <= {c["meta"]["name"] for c in claims if c["type"] == "skill"}
    roles = [c["meta"] for c in claims if c["type"] == "role"]
    assert [(r["title"], r["employer"]) for r in roles] == [("Software Engineer", "Google")]
    assert roles[0]["start"] == "2020-01"


def test_unlabelled_skill_categories():
    cv = ("TECHNICAL SKILLS\nLanguages JavaScript (Expert), TypeScript\nFrontend Development Next.js, React Native\n"
          "Databases & ORMs PostgreSQL, Mongoose DevOps &\nCloud Docker, AWS Tools & Methodologies Git, REST APIs, Vector Databases\n")
    names = [c["meta"]["name"] for c in rule_based(cv)]
    assert names == ["JavaScript", "TypeScript", "Next.js", "React Native", "PostgreSQL", "Mongoose",
                     "Docker", "AWS", "Git", "REST", "Vector Databases"]
