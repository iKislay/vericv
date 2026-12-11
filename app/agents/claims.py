"""Claim Extraction Agent: breaks CV text into atomic claims (skill / role / project / achievement)."""
import re

from app import llm
from app.parsing import DATE_RANGE, find_range, to_ym

HEADINGS = {
    "skills": "skills", "technical skills": "skills", "key skills": "skills",
    "experience": "experience", "work experience": "experience",
    "professional experience": "experience", "employment": "experience",
    "projects": "projects", "personal projects": "projects", "academic projects": "projects",
    "education": "other", "summary": "other", "profile": "other", "certifications": "other",
    "achievements": "other", "contact": "other", "interests": "other",
}
BULLET = re.compile(r"^\s*[-•*▪◦·]\s*")


def split_sections(text: str) -> dict[str, list[str]]:
    sections, current = {}, "other"
    for line in text.splitlines():
        key = line.strip().strip(":").lower()
        if key in HEADINGS:
            current = HEADINGS[key]
            continue
        if line.strip():
            sections.setdefault(current, []).append(line.strip())
    return sections


def _claim(type_, text, **meta):
    return {"type": type_, "text": text.strip(), "meta": meta}


def rule_based(text: str) -> list[dict]:
    s = split_sections(text)
    claims = []
    for line in s.get("skills", []):
        line = line.split(":", 1)[-1]  # "Languages: Python, Java" -> "Python, Java"
        for item in re.split(r"[,;|•]", BULLET.sub("", line)):
            if 1 < len(item.strip()) <= 40:
                claims.append(_claim("skill", f"Skilled in {item.strip()}", name=item.strip()))

    role = None
    for line in s.get("experience", []):
        rng = find_range(line)
        if rng and not BULLET.match(line):
            head = DATE_RANGE.sub("", line).strip(" ,|-–()")
            parts = [p.strip() for p in re.split(r"\s+at\s+|,|\||\s[-–]\s", head, maxsplit=1) if p.strip()]
            title, employer = (parts + [""])[:2]
            role = {"title": title, "employer": employer, "start": rng[0], "end": rng[1]}
            claims.append(_claim("role", f"Worked as {title} at {employer} from {rng[0]} to {rng[1]}", **role))
        else:
            claims.append(_claim("achievement", BULLET.sub("", line), employer=(role or {}).get("employer", "")))

    for line in s.get("projects", []):
        if BULLET.match(line) and claims and claims[-1]["type"] == "project":
            claims[-1]["text"] += ". " + BULLET.sub("", line)  # detail bullet belongs to the project above
        else:
            name = re.split(r":|\s[-–]\s|\(", line, maxsplit=1)[0].strip()
            claims.append(_claim("project", BULLET.sub("", line), name=name))
    return claims


PROMPT = """Extract atomic, verifiable claims from this CV. Return ONLY a JSON array.
Each item: {{"type": "skill"|"role"|"project"|"achievement", "text": "<one fact as a sentence>",
"name": "<skill or project name, if any>", "title": "<job title, roles only>",
"employer": "<employer, roles/achievements only>", "start": "<Mon YYYY or empty>", "end": "<Mon YYYY|Present or empty>"}}
One fact per item. Ignore education, contact details and hobbies.

CV:
{cv}"""


def via_llm(text: str) -> list[dict] | None:
    out = llm.ask_json(PROMPT.format(cv=text[:15000]))
    if not isinstance(out, list):
        return None
    claims = []
    for c in out:
        if not isinstance(c, dict) or c.get("type") not in ("skill", "role", "project", "achievement") or not c.get("text"):
            continue
        meta = {k: str(c.get(k) or "") for k in ("name", "title", "employer")}
        if c["type"] == "role":
            meta["start"], meta["end"] = to_ym(str(c.get("start") or "")), to_ym(str(c.get("end") or ""))
        claims.append(_claim(c["type"], str(c["text"]), **meta))
    return claims or None


def extract_claims(text: str) -> list[dict]:
    claims = via_llm(text) or rule_based(text)
    for i, c in enumerate(claims, 1):
        c["id"] = f"c{i}"
    return claims
