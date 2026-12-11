"""FastAPI backend: upload + consent page, recruiter dashboard, evidence report."""
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile  # noqa: E402
from fastapi.responses import RedirectResponse  # noqa: E402
from fastapi.templating import Jinja2Templates  # noqa: E402

from app import db  # noqa: E402
from app.parsing import ALLOWED, extract_text  # noqa: E402
from app.pipeline import verify  # noqa: E402

app = FastAPI(title="VeriCV")
templates = Jinja2Templates(directory=Path(__file__).parent / "templates")
MAX_BYTES = 5 * 1024 * 1024


@app.get("/")
def index(request: Request):
    return templates.TemplateResponse(request, "index.html", {"allowed": ", ".join(ALLOWED)})


@app.post("/verify")
def run_verify(request: Request, name: str = Form(...), cv: UploadFile = File(...),
               github: str = Form(""), urls: str = Form(""), history: str = Form(""),
               consent: bool = Form(False)):
    def fail(msg):
        return templates.TemplateResponse(request, "index.html", {"allowed": ", ".join(ALLOWED), "error": msg},
                                          status_code=400)

    if not consent:
        return fail("Candidate consent is required before any evidence is collected.")
    data = cv.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        return fail("CV file is larger than 5 MB.")
    try:
        text = extract_text(cv.filename or "", data)
    except ValueError as e:
        return fail(str(e))
    except Exception:
        return fail("Could not read that file. Is it a valid PDF/DOCX?")
    if len(text) < 50:
        return fail("No readable text found in the CV (scanned image PDFs are not supported).")

    url_list = [u.strip() for u in urls.splitlines() if u.strip()]
    report = verify(text, github.strip(), url_list, history)
    cid = db.save(name.strip() or "Unnamed", datetime.now(timezone.utc).isoformat(timespec="seconds"), report)
    return RedirectResponse(f"/report/{cid}", status_code=303)


@app.get("/dashboard")
def dashboard(request: Request):
    return templates.TemplateResponse(request, "dashboard.html", {"candidates": db.all_candidates()})


@app.get("/report/{cid}")
def report(request: Request, cid: int):
    cand = db.get(cid)
    if not cand:
        raise HTTPException(404, "Candidate not found")
    return templates.TemplateResponse(request, "report.html", {"c": cand, "r": cand["report"]})


@app.get("/api/report/{cid}")
def report_json(cid: int):
    cand = db.get(cid)
    if not cand:
        raise HTTPException(404, "Candidate not found")
    return cand
