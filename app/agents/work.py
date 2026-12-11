"""Work History Agent: matches claimed roles/employers/dates against pasted LinkedIn or work-history text."""
import re

from app.parsing import find_range


def _months(ym: str) -> int:
    y, m = ym.split("-")
    return int(y) * 12 + int(m)


def collect(claims: list[dict], history_text: str) -> dict:
    out = {"evidence": [], "flags": {}, "errors": []}
    roles = [c for c in claims if c["type"] == "role"]

    # basic timeline sanity, needs no external source
    for c in roles:
        s, e = c["meta"].get("start"), c["meta"].get("end")
        if s and e and s > e:
            out["flags"].setdefault(c["id"], []).append(f"Start date {s} is after end date {e}.")

    lines = [l.strip() for l in (history_text or "").splitlines() if l.strip()]
    for i in range(0, len(lines), 3):  # 3-line windows keep title, employer and dates together
        out["evidence"].append({"source": "work", "title": "Provided work history",
                                "url": "", "text": " ".join(lines[i:i + 3])})
    if not lines:
        return out

    for c in roles:
        employer = (c["meta"].get("employer") or "").lower()
        if not employer:
            continue
        pat = re.compile(rf"(?<![\w#+]){re.escape(employer)}(?![\w#+])")  # "IT" must not match "with"
        hits = [i for i, l in enumerate(lines) if pat.search(l.lower())]
        if not hits:
            out["flags"].setdefault(c["id"], []).append(f"Employer '{c['meta']['employer']}' not found in work history.")
            continue
        window = " ".join(lines[hits[0]:hits[0] + 3])
        out["evidence"].append({"source": "work", "title": f"Work history: {c['meta']['employer']}",
                                "url": "", "text": window, "claim_id": c["id"]})
        rng, s = find_range(window), c["meta"].get("start")
        if rng and s and abs(_months(rng[0]) - _months(s)) > 2:  # allow small rounding differences
            out["flags"].setdefault(c["id"], []).append(
                f"Start date mismatch: CV says {s}, work history says {rng[0]}.")
    return out
