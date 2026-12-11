"""FastAPI backend: JSON API for the React UI, which it also serves from web/dist after `npm run build`."""
import traceback
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI, File, Form, HTTPException, UploadFile  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402

from app import db  # noqa: E402
from app.parsing import extract_text  # noqa: E402
from app.pipeline import verify  # noqa: E402

app = FastAPI(title="VeriCV")
MAX_BYTES = 5 * 1024 * 1024
DIST = Path(__file__).resolve().parent.parent / "web" / "dist"


@app.post("/api/verify")
def run_verify(name: str = Form(...), cv: UploadFile = File(...), github: str = Form(""),
               urls: str = Form(""), history: str = Form(""), consent: bool = Form(False)):
    if not consent:
        raise HTTPException(400, "Candidate consent is required before any evidence is collected.")
    data = cv.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(400, "CV file is larger than 5 MB.")
    try:
        text = extract_text(cv.filename or "", data)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception:
        raise HTTPException(400, "Could not read that file. Is it a valid PDF/DOCX?")
    if len(text) < 50:
        raise HTTPException(400, "No readable text found in the CV (scanned image PDFs are not supported).")

    url_list = [u.strip() for u in urls.splitlines() if u.strip()][:5]  # cap outbound fetches per request
    try:
        report = verify(text, github.strip(), url_list, history)
    except Exception as e:  # unexpected bug: keep the traceback in the log, give the UI a readable reason
        traceback.print_exc()
        raise HTTPException(500, f"Verification failed unexpectedly ({type(e).__name__}: {e}). See server log.")
    cid = db.save(name.strip() or "Unnamed", datetime.now(timezone.utc).isoformat(timespec="seconds"), report)
    return {"id": cid}


@app.get("/api/candidates")
def candidates():
    return db.all_candidates()


@app.get("/api/report/{cid}")
def report(cid: int):
    cand = db.get(cid)
    if not cand:
        raise HTTPException(404, "Candidate not found")
    return cand


if DIST.exists():  # built React UI; during development Vite serves it and proxies /api here
    app.mount("/", StaticFiles(directory=DIST, html=True), name="web")
