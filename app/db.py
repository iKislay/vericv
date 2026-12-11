"""SQLite storage (zero-setup stand-in for PostgreSQL): one row per verified candidate."""
import json
import sqlite3
from contextlib import closing
from pathlib import Path

DB = Path(__file__).resolve().parent.parent / "vericv.db"


def _conn():
    c = sqlite3.connect(DB)
    c.row_factory = sqlite3.Row
    c.execute("""CREATE TABLE IF NOT EXISTS candidates (
        id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, consent_at TEXT NOT NULL,
        overall INTEGER NOT NULL, report TEXT NOT NULL)""")
    return c


def save(name: str, consent_at: str, report: dict) -> int:
    with closing(_conn()) as c, c:  # closing() closes; inner `with c` commits
        return c.execute("INSERT INTO candidates(name, consent_at, overall, report) VALUES (?,?,?,?)",
                         (name, consent_at, report["overall"], json.dumps(report))).lastrowid


def all_candidates() -> list[dict]:
    with closing(_conn()) as c:
        rows = c.execute("SELECT * FROM candidates ORDER BY overall DESC, id DESC").fetchall()
    return [{**dict(r), "report": json.loads(r["report"])} for r in rows]


def get(cid: int) -> dict | None:
    with closing(_conn()) as c:
        r = c.execute("SELECT * FROM candidates WHERE id=?", (cid,)).fetchone()
    return {**dict(r), "report": json.loads(r["report"])} if r else None
