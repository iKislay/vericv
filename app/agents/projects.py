"""Project Evidence Agent: reads the candidate's actual GitHub work, not just what they write about it:
repos, code languages, dependencies, tooling, their own commits, merged PRs to other projects, organisations."""
import json
import os
import re
import tomllib
from concurrent.futures import ThreadPoolExecutor

import requests

API = "https://api.github.com"
# package name -> how a CV names it, so dependency evidence matches skill claims by keyword
KNOWN = {
    "next": "Next.js", "react": "React", "react-native": "React Native", "express": "Express.js", "vue": "Vue",
    "svelte": "Svelte", "@angular/core": "Angular", "@trpc/server": "tRPC", "prisma": "Prisma ORM",
    "@prisma/client": "Prisma ORM", "mongoose": "Mongoose", "mongodb": "MongoDB", "redis": "Redis", "ioredis": "Redis",
    "socket.io": "WebSockets", "ws": "WebSockets", "three": "Three.js", "gsap": "GSAP", "framer-motion": "Framer Motion",
    "tailwindcss": "Tailwind CSS", "graphql": "GraphQL", "firebase": "Firebase", "pg": "PostgreSQL",
    "@reduxjs/toolkit": "Redux Toolkit", "openai": "OpenAI API", "anthropic": "Anthropic API", "langchain": "LangChain",
    "@modelcontextprotocol/sdk": "MCP", "mcp": "MCP", "fastapi": "FastAPI", "flask": "Flask", "django": "Django",
    "celery": "Celery", "psycopg2": "PostgreSQL", "psycopg": "PostgreSQL", "asyncpg": "PostgreSQL",
    "sqlalchemy": "SQLAlchemy", "scikit-learn": "Scikit-learn", "torch": "PyTorch", "tensorflow": "TensorFlow",
    "opencv-python": "OpenCV", "streamlit": "Streamlit", "pyo3": "PyO3", "tokio": "Tokio", "typescript": "TypeScript",
    "jest": "Jest", "vitest": "Vitest", "pytest": "pytest",
}
IMPLIES = {"Mongoose": "MongoDB", "Express.js": "Node.js", "Docker Compose": "Docker", "GitHub Actions": "CI/CD",
           "Prisma ORM": "SQL", "PostgreSQL": "SQL"}
MANIFESTS = {"package.json", "requirements.txt", "pyproject.toml", "Cargo.toml", "go.mod"}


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


def dependencies(name: str, text: str) -> set[str]:
    """Package names declared in one manifest file."""
    try:
        if name == "package.json":
            d = json.loads(text)
            return {*d.get("dependencies", {}), *d.get("devDependencies", {})}
        if name == "requirements.txt":
            return {re.split(r"[<>=~!\[;\s]", l.strip())[0].lower() for l in text.splitlines()
                    if l.strip() and not l.startswith(("#", "-"))}
        if name == "pyproject.toml":
            t = tomllib.loads(text)
            deps = [re.split(r"[<>=~!\[;\s]", d)[0].lower() for d in t.get("project", {}).get("dependencies", [])]
            return {*deps, *t.get("tool", {}).get("poetry", {}).get("dependencies", {})}
        if name == "Cargo.toml":
            return set(tomllib.loads(text).get("dependencies", {}))
        if name == "go.mod":
            return {m.split("/")[-1] for m in re.findall(r"^\s*(?:require\s+)?([\w.-]+/[\w./-]+)\s+v", text, re.M)}
    except (ValueError, tomllib.TOMLDecodeError, AttributeError):
        pass  # malformed manifest: no dependency evidence from it
    return set()


def tooling(paths: list[str]) -> list[str]:
    names = [p.rsplit("/", 1)[-1].lower() for p in paths]
    return [label for label, hit in [
        ("Docker", any(n == "dockerfile" or n.endswith(".dockerfile") for n in names)),
        ("Docker Compose", any(n.startswith(("docker-compose", "compose.")) for n in names)),
        ("GitHub Actions", any(p.startswith(".github/workflows/") for p in paths)),
        ("automated tests", any(re.match(r"(test_.*\.py|.*\.(test|spec)\.[jt]sx?)$", n) for n in names)),
        ("Jupyter notebooks", any(n.endswith(".ipynb") for n in names)),
    ] if hit]


def deep_repo(user: str, r: dict) -> tuple[list[dict], set[str]]:
    """README, code (languages, dependencies, tooling) and the candidate's own commits for one repo.
    Also returns the technologies found in its code."""
    name, url, out, techs = r["name"], r["html_url"], [], set()
    full = f"/repos/{user}/{name}"
    try:
        readme = re.sub(r"[#*`>\[\]()!_-]+", " ", _get(f"{full}/readme", raw=True))
        out.append({"source": "github", "title": f"{name} README", "url": url,
                    "text": f"{name} README: {' '.join(readme.split())[:1000]}"})
    except requests.RequestException:
        pass  # repo without README is normal

    try:
        langs = _get(f"{full}/languages")
        total = sum(langs.values()) or 1
        lang_text = ", ".join(f"{k} {100 * v // total}%" for k, v in sorted(langs.items(), key=lambda x: -x[1])[:6])
        paths = [t["path"] for t in _get(f"{full}/git/trees/{r['default_branch']}?recursive=1").get("tree", [])
                 if t["type"] == "blob" and "node_modules/" not in t["path"]]
        deps = set()
        for p in [p for p in paths if p.rsplit("/", 1)[-1] in MANIFESTS and p.count("/") <= 2][:4]:
            deps |= dependencies(p.rsplit("/", 1)[-1], _get(f"{full}/contents/{p}", raw=True))
        known = sorted({KNOWN[d] for d in deps if d in KNOWN})
        other = sorted(d for d in deps if d not in KNOWN)[:15]
        tools = tooling(paths)
        folders = sorted({p.split("/")[0] for p in paths if "/" in p and not p.startswith(".")})[:12]
        out.append({"source": "github", "title": f"{name} code", "url": url, "text": (
            f"Code in repository {name}: languages {lang_text or 'n/a'}. "
            f"Built with {', '.join(known) or 'n/a'}. Other dependencies: {', '.join(other) or 'none'}. "
            f"Tooling: {', '.join(tools) or 'none'}. {len(paths)} files; folders: {', '.join(folders)}.")})
        techs = {*known, *tools, *(k for k, v in langs.items() if v / total >= 0.1)}
        techs |= {IMPLIES[t] for t in techs if t in IMPLIES}
    except requests.RequestException:
        pass  # empty repo or API hiccup: keep the other evidence

    try:
        commits = _get(f"{full}/commits?author={user}&per_page=100")
        if commits:
            dates = sorted(c["commit"]["author"]["date"][:10] for c in commits)
            msgs = "; ".join(c["commit"]["message"].split("\n")[0][:80] for c in commits[:8])
            out.append({"source": "github", "title": f"{name} commits", "url": f"{url}/commits?author={user}",
                        "text": f"{len(commits)}{'+' if len(commits) == 100 else ''} commits by {user} in {name} "
                                f"from {dates[0]} to {dates[-1]}. Recent work: {msgs}."})
    except requests.RequestException:
        pass
    return out, techs


def collect(github_url: str) -> dict:
    out = {"evidence": [], "flags": {}, "errors": []}
    user = username(github_url)
    if not user:
        if github_url:
            out["errors"].append(f"Not a GitHub profile link: {github_url}")
        return out
    try:
        profile = _get(f"/users/{user}")
        repos = [r for r in _get(f"/users/{user}/repos?per_page=100&sort=pushed") if not r.get("fork")]
    except requests.RequestException as e:
        if getattr(e.response, "status_code", None) in (403, 429):
            out["errors"].append("GitHub rate limit reached (60 requests/hour without a token). "
                                 "Add a free GITHUB_TOKEN to .env for 5000/hour, then verify again.")
        else:
            out["errors"].append(f"GitHub unreachable for '{user}': {e}")
        return out

    ev = out["evidence"]
    bio = " ".join(filter(None, [profile.get("name"), profile.get("bio"), profile.get("company"), profile.get("blog")]))
    if bio:
        ev.append({"source": "github", "title": f"GitHub profile @{user}", "url": profile["html_url"],
                   "text": f"GitHub profile: {bio}"})
    langs = sorted({r["language"] for r in repos if r.get("language")})
    if langs:
        ev.append({"source": "github", "title": "Languages across repositories", "url": profile["html_url"] + "?tab=repositories",
                   "text": "Uses programming languages: " + ", ".join(langs)})
    for r in repos:  # the repo list is one request: every repo's summary is free evidence
        ev.append({"source": "github", "title": r["name"], "url": r["html_url"], "text": (
            f"Repository {r['name']}: {r.get('description') or ''}. Language: {r.get('language') or 'n/a'}. "
            f"Topics: {', '.join(r.get('topics') or [])}. Created {r['created_at'][:10]}, "
            f"last pushed {r['pushed_at'][:10]}, {r['stargazers_count']} stars.")})

    # ~6 requests per deep repo: anonymous GitHub allows 60/hour, a free token 5000/hour
    deep = 15 if os.getenv("GITHUB_TOKEN") else 4
    used_in: dict[str, list[str]] = {}
    with ThreadPoolExecutor(max_workers=8) as pool:
        for r, (items, techs) in zip(repos, pool.map(lambda r: deep_repo(user, r), repos[:deep])):
            ev.extend(items)
            for t in techs:
                used_in.setdefault(t, []).append(r["name"])
    # one short item per technology: a focused sentence matches "Skilled in X" far better than a long code summary
    for tech, names in sorted(used_in.items(), key=lambda x: -len(x[1])):
        ev.append({"source": "github", "title": f"Uses {tech}", "url": profile["html_url"] + "?tab=repositories",
                   "text": f"Uses {tech}: found in the code of {len(names)} of {user}'s repositories "
                           f"({', '.join(names[:6])})."})

    try:  # open-source contributions: merged PRs to repositories the candidate does not own
        prs = _get(f"/search/issues?q=author:{user}+type:pr+is:merged+-user:{user}&per_page=20&sort=updated")
        for p in prs.get("items", []):
            repo = p["repository_url"].split("/repos/")[-1]
            ev.append({"source": "github", "title": f"PR to {repo}", "url": p["html_url"],
                       "text": f"Merged pull request by {user} to {repo} ({(p.get('closed_at') or '')[:10]}): {p['title']}"})
        # "fenloHQ" -> "fenloHQ (fenlo HQ)" so the org matches the employer "Fenlo" as a whole word
        orgs = [f"{o['login']} ({re.sub(r'(?<=[a-z])(?=[A-Z])|[-_]', ' ', o['login'])})"
                for o in _get(f"/users/{user}/orgs")]
        if orgs:
            ev.append({"source": "github", "title": "GitHub organisations", "url": profile["html_url"],
                       "text": f"{user} is a public member of GitHub organisations: {', '.join(orgs)}"})
    except requests.RequestException:
        pass

    if not any(e["title"].endswith((" code", " commits")) for e in ev) and repos:
        out["errors"].append("GitHub returned only repo summaries (likely rate limit). "
                             "Add a free GITHUB_TOKEN to .env to read code and commits.")
    return out
