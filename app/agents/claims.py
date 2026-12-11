"""Claim Extraction Agent: breaks CV text into atomic claims (skill / role / project / achievement)."""
import re

from app import llm
from app.parsing import DATE_RANGE, find_range, to_ym

# keyword in a short heading line -> section; first match wins ("work experience" -> experience)
SECTION_WORDS = [("skill", "skills"), ("experience", "experience"), ("employment", "experience"),
                 ("project", "projects"), ("achievement", "achievements"), ("award", "achievements"),
                 ("education", "other"), ("summary", "other"), ("profile", "other"), ("certification", "other"),
                 ("contact", "other"), ("interest", "other"), ("hobbies", "other")]
# words that name a skill category rather than a skill, when a CV omits the "Label:" colon
CATEGORY = re.compile(r"(?:\b(?:languages?|frontend|backend|development|ai|apis|databases(?=\s*&)|orms|devops|cloud|tools"
                      r"|methodologies|frameworks|libraries|technologies|other)\b\s*&?\s*)+", re.I)
BULLET = re.compile(r"^\s*[-•*▪◦·]\s*")
NAME_SEP = re.compile(r":|\s[-–—]\s|\(")


def heading(line: str) -> str | None:
    words = line.strip().strip(":").lower()
    if not words or len(words.split()) > 4:
        return None
    return next((sec for w, sec in SECTION_WORDS if w in words), None)


def split_sections(text: str) -> dict[str, list[str]]:
    sections, current = {}, "other"
    for line in text.splitlines():
        sec = heading(line)
        if sec:
            current = sec
        elif line.strip():
            sections.setdefault(current, []).append(line.strip())
    return sections


def items(lines: list[str], is_header) -> list[tuple[str, bool]]:
    """Join PDF-wrapped lines: a plain line after a bullet continues it unless it is a header.
    Returns (text, is_bullet) pairs."""
    out = []
    for line in lines:
        bullet = bool(BULLET.match(line))
        if not bullet and out and out[-1][1] and not is_header(line):
            out[-1] = (out[-1][0] + " " + line, True)
        else:
            out.append((BULLET.sub("", line), bullet))
    return out


def _claim(type_, text, **meta):
    return {"type": type_, "text": text.strip(), "meta": meta}


def rule_based(text: str) -> list[dict]:
    s = split_sections(text)
    claims = []
    for line in s.get("skills", []):
        for item in re.split(r"[,;|•]", BULLET.sub("", line)):
            item = item.split(":", 1)[-1]  # "Languages: Python" / "Frameworks: React" -> drop the label
            item = re.sub(r"\(.*?\)", "", item)  # "JavaScript (Expert)" -> "JavaScript"
            # unlabelled categories: "Databases & ORMs PostgreSQL" -> PostgreSQL, "AWS Tools & Methodologies Git" -> AWS, Git
            for part in CATEGORY.split(item):
                part = part.strip(" &")
                if 1 < len(part) <= 40 and len(part.split()) <= 4:
                    claims.append(_claim("skill", f"Skilled in {part}", name=part))

    role, pending = None, None
    for line, bullet in items(s.get("experience", []), lambda l: find_range(l) is not None):
        rng = None if bullet else find_range(line)
        head = DATE_RANGE.sub("", line).strip(" ,|-–()") if rng else ""
        if rng and not head and claims and claims[-1]["type"] == "achievement" and not claims[-1]["meta"].get("bullet"):
            head = claims.pop()["text"]  # dates on their own line: the line above names the role
        if rng and not head:
            pending = rng  # dates before the title: the next plain line names the role
            continue
        if pending and not rng and not bullet:
            head, rng, pending = line, pending, None
        if rng:
            parts = [p.strip() for p in re.split(r"\s+at\s+|,|\||\s[-–]\s", head, maxsplit=1) if p.strip()]
            title, employer = (parts + ["", ""])[:2]
            employer = re.sub(r"\(.*", "", employer).strip()  # "Fenlo (fenlo.io)" -> "Fenlo"
            if not (title or employer):
                continue
            role = {"title": title, "employer": employer, "start": rng[0], "end": rng[1]}
            claims.append(_claim("role", f"Worked as {title} at {employer} from {rng[0]} to {rng[1]}", **role))
        else:
            claims.append(_claim("achievement", line, employer=(role or {}).get("employer", ""), bullet=bullet))

    for line, bullet in items(s.get("projects", []), lambda l: bool(NAME_SEP.search(l))):
        if bullet and claims and claims[-1]["type"] == "project":
            claims[-1]["text"] += ". " + line  # detail bullet belongs to the project above
        else:
            claims.append(_claim("project", line, name=NAME_SEP.split(line, maxsplit=1)[0].strip()))

    for line, _ in items(s.get("achievements", []), lambda l: False):
        claims.append(_claim("achievement", line))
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
