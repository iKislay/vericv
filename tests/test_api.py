from pathlib import Path

from fastapi.testclient import TestClient

from app import main

client = TestClient(main.app)


def test_verify_rejects_without_consent():
    r = client.post("/api/verify", data={"name": "A"}, files={"cv": ("cv.txt", b"x" * 100)})
    assert r.status_code == 400 and "consent" in r.json()["detail"]


def test_verify_rejects_unsupported_file():
    r = client.post("/api/verify", data={"name": "A", "consent": "true"}, files={"cv": ("cv.png", b"x" * 100)})
    assert r.status_code == 400 and "Unsupported" in r.json()["detail"]


def test_verify_saves_report(monkeypatch, tmp_path):
    monkeypatch.setattr(main.db, "DB", tmp_path / "t.db")
    monkeypatch.setattr(main, "verify", lambda *a: {"overall": 50, "claims": [], "counts": {}, "errors": []})
    cv = (Path(__file__).parent.parent / "samples" / "sample_cv.txt").read_bytes()
    r = client.post("/api/verify", data={"name": "Alex", "consent": "true"}, files={"cv": ("cv.txt", cv)})
    cid = r.json()["id"]
    assert client.get(f"/api/report/{cid}").json()["name"] == "Alex"
    assert [c["name"] for c in client.get("/api/candidates").json()] == ["Alex"]
    assert client.get("/api/report/999").status_code == 404


def test_verify_unexpected_error_is_readable(monkeypatch):
    def boom(*a):
        raise ValueError("bad layout")
    monkeypatch.setattr(main, "verify", boom)
    cv = (Path(__file__).parent.parent / "samples" / "sample_cv.txt").read_bytes()
    r = client.post("/api/verify", data={"name": "A", "consent": "true"}, files={"cv": ("cv.txt", cv)})
    assert r.status_code == 500 and "bad layout" in r.json()["detail"]


def test_db_closes_connections_and_url_list_is_capped(monkeypatch, tmp_path):
    import sqlite3
    monkeypatch.setattr(main.db, "DB", tmp_path / "t.db")
    seen, conns, real_conn = {}, [], main.db._conn
    monkeypatch.setattr(main.db, "_conn", lambda: conns.append(real_conn()) or conns[-1])
    monkeypatch.setattr(main, "verify", lambda text, gh, urls, hist: seen.update(urls=urls) or
                        {"overall": 1, "claims": [], "counts": {}, "errors": []})
    cv = (Path(__file__).parent.parent / "samples" / "sample_cv.txt").read_bytes()
    urls = "\n".join(f"https://site{i}.dev" for i in range(8))
    r = client.post("/api/verify", data={"name": "A", "consent": "true", "urls": urls}, files={"cv": ("cv.txt", cv)})
    assert len(seen["urls"]) == 5
    assert client.get(f"/api/report/{r.json()['id']}").json()["name"] == "A"  # write was committed
    client.get("/api/candidates")
    assert len(conns) == 3
    for c in conns:
        try:
            c.execute("SELECT 1")
            assert False, "connection left open"
        except sqlite3.ProgrammingError:
            pass
