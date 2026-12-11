"""Project Evidence Agent: collects repositories, languages, topics, READMEs and activity from GitHub."""
import os
import re

import requests

API = "https://api.github.com"
MAX_READMES = 10  # shortcut: READMEs only for the 10 latest repos (60 req/h anonymous limit); summaries cover all


def username(url: str) -> str | None:
    m = re.search(r"github\.com/([A-Za-z0-9-]+)", url or "")
    return m.group(1) if m else (url.strip() if url and re.fullmatch(r"[A-Za-z0-9-]+", url.strip()) else None)


def _get(path, raw=False):
    headers = {"Accept": "application/vnd.github.raw" if raw else "application/vnd.github+json"}
    if os.getenv("GITHUB_TOKEN"):  # optional free token: 5000 req/h instead of 60
        headers["Authorization"] = f"Bearer {os.environ['GITHUB_TOKEN']}"
    r = requests.get(API + path, headers=headers, timeout=15)
    r.raise_for_status()
    return r.text if raw else r.json()


def collect(github_url: str) -> dict:
    out = {"evidence": [], "flags": {}, "errors": []}
    user = username(github_url)
    if not user:
        if github_url:
            out["errors"].append(f"Not a GitHub profile link: {github_url}")
        return out
    try:
        profile = _get(f"/users/{user}")
        repos = _get(f"/users/{user}/repos?per_page=100&sort=pushed")
    except requests.RequestException as e:
        if getattr(e.response, "status_code", None) in (403, 429):
            out["errors"].append("GitHub rate limit reached (60 requests/hour without a token). "
                                 "Add a free GITHUB_TOKEN to .env for 5000/hour, then verify again.")
        else:
            out["errors"].append(f"GitHub unreachable for '{user}': {e}")
        return out

    bio = " ".join(filter(None, [profile.get("name"), profile.get("bio"), profile.get("company"), profile.get("blog")]))
    if bio:
        out["evidence"].append({"source": "github", "title": f"GitHub profile @{user}",
                                "url": profile["html_url"], "text": f"GitHub profile: {bio}"})
    langs = sorted({r["language"] for r in repos if r.get("language")})
    if langs:
        out["evidence"].append({"source": "github", "title": "Languages across repositories",
                                "url": profile["html_url"] + "?tab=repositories",
                                "text": "Uses programming languages: " + ", ".join(langs)})

    for i, r in enumerate(r for r in repos if not r.get("fork")):
        summary = (f"Repository {r['name']}: {r.get('description') or ''}. Language: {r.get('language') or 'n/a'}. "
                   f"Topics: {', '.join(r.get('topics') or [])}. Created {r['created_at'][:10]}, "
                   f"last pushed {r['pushed_at'][:10]}, {r['stargazers_count']} stars.")
        out["evidence"].append({"source": "github", "title": r["name"], "url": r["html_url"], "text": summary})
        if i >= MAX_READMES:
            continue
        try:
            readme = _get(f"/repos/{user}/{r['name']}/readme", raw=True)
            readme = re.sub(r"[#*`>\[\]()!_-]+", " ", readme)
            out["evidence"].append({"source": "github", "title": f"{r['name']} README", "url": r["html_url"],
                                    "text": f"{r['name']} README: {' '.join(readme.split())[:1000]}"})
        except requests.RequestException:
            pass  # repo without README is normal
    return out
