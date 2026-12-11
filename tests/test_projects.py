import json

import requests

from app.agents import projects

PKG = json.dumps({"dependencies": {"next": "15", "react": "19", "left-pad": "1"}, "devDependencies": {"tailwindcss": "4"}})
ROUTES = {
    "/users/dev": {"name": "Dev", "bio": "builder", "company": None, "blog": "", "html_url": "https://github.com/dev"},
    "/users/dev/repos?per_page=100&sort=pushed": [
        {"name": "app", "html_url": "https://github.com/dev/app", "description": "search", "language": "TypeScript",
         "topics": [], "created_at": "2025-01-01T", "pushed_at": "2025-06-01T", "stargazers_count": 3,
         "default_branch": "main", "fork": False},
        {"name": "forked", "fork": True}],
    "/repos/dev/app/readme": "# App\nA search engine",
    "/repos/dev/app/languages": {"TypeScript": 750, "Python": 250},
    "/repos/dev/app/git/trees/main?recursive=1": {"tree": [
        {"path": p, "type": "blob"} for p in
        ["package.json", "api/requirements.txt", "Dockerfile", ".github/workflows/ci.yml", "api/test_api.py",
         "node_modules/x/package.json"]]},
    "/repos/dev/app/contents/package.json": PKG,
    "/repos/dev/app/contents/api/requirements.txt": "fastapi>=0.1\n# comment\ncelery[redis]==5\n",
    "/repos/dev/app/commits?author=dev&per_page=100": [
        {"commit": {"author": {"date": "2025-05-02T1"}, "message": "add search api\n\nbody"}},
        {"commit": {"author": {"date": "2025-01-03T1"}, "message": "init"}}],
    "/search/issues?q=author:dev+type:pr+is:merged+-user:dev&per_page=20&sort=updated": {"items": [
        {"repository_url": "https://api.github.com/repos/big/lib", "html_url": "https://github.com/big/lib/pull/1",
         "closed_at": "2025-03-01T", "title": "Fix memory leak"}]},
    "/users/dev/orgs": [{"login": "acme-labs"}, {"login": "fenloHQ"}],
}


def fake_get(path, raw=False):
    if path not in ROUTES:
        raise requests.HTTPError("404")
    return ROUTES[path]


def test_deep_github_evidence(monkeypatch):
    monkeypatch.setattr(projects, "_get", fake_get)
    out = projects.collect("https://github.com/dev")
    by_title = {e["title"]: e["text"] for e in out["evidence"]}
    assert "forked" not in by_title  # forks are not the candidate's work
    code = by_title["app code"]
    assert "TypeScript 75%" in code and "Next.js" in code and "Tailwind CSS" in code and "FastAPI" in code
    assert "Celery" in code and "left-pad" in code and "Docker" in code and "GitHub Actions" in code
    assert "automated tests" in code and "node_modules" not in code
    assert "2 commits by dev in app from 2025-01-03 to 2025-05-02" in by_title["app commits"]
    assert "add search api" in by_title["app commits"] and "body" not in by_title["app commits"]
    assert "Fix memory leak" in by_title["PR to big/lib"]
    assert "Uses Next.js: found in the code of 1 of dev's repositories (app)" in by_title["Uses Next.js"]
    assert "Uses CI/CD" in by_title and "Uses TypeScript" in by_title  # implied by Actions; language share >= 10%
    orgs = by_title["GitHub organisations"]
    assert "acme-labs (acme labs)" in orgs and "fenloHQ (fenlo HQ)" in orgs
    from app.agents.coordinator import keyword_hit
    assert keyword_hit({"type": "role", "meta": {"employer": "Fenlo"}}, orgs)
    assert out["errors"] == []


def test_manifest_parsing_survives_bad_input():
    assert projects.dependencies("package.json", "{not json") == set()
    assert projects.dependencies("pyproject.toml", '[project]\ndependencies = ["FastAPI>=0.1", "uvicorn[standard]"]') == {"fastapi", "uvicorn"}
    assert projects.dependencies("go.mod", "module x\nrequire (\n\tgithub.com/gin-gonic/gin v1.9.0\n)") == {"gin"}


def test_rate_limit_message(monkeypatch):
    def limited(path, raw=False):
        resp = requests.Response()
        resp.status_code = 403
        raise requests.HTTPError("403", response=resp)
    monkeypatch.setattr(projects, "_get", limited)
    assert "GITHUB_TOKEN" in projects.collect("dev")["errors"][0]
