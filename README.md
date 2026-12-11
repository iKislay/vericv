# VeriCV: An Evidence-Based CV Verifier

VeriCV breaks a CV into atomic claims (skills, roles, projects, achievements), collects independent evidence
with separate agents, and gives every claim a verdict (**Verified / Partially Supported / Unsupported/Flagged**),
a confidence score and links to the proof.

Final-year project MVP. Every component is free and runs on a laptop.

## Architecture

```
CV (PDF/DOCX/TXT) ──► Claim Extraction Agent ──► atomic claims
                                                     │
         ┌───────────────────────┬───────────────────┼──────────────────────┐   (run in parallel)
         ▼                       ▼                                          ▼
 Project Evidence Agent   Work History Agent                  Social & Web Presence Agent
 (GitHub REST API:        (pasted LinkedIn / work history:    (portfolio pages via
  repos, languages,        employer match, date mismatch,      requests + BeautifulSoup)
  topics, READMEs)         timeline sanity)
         └───────────────────────┴──────────────┬───────────────────────────┘
                                                ▼
                          Verification Coordinator
            Sentence-BERT (all-MiniLM-L6-v2) retrieval of top-3 evidence per claim
            + keyword boost + flag penalty  ─►  optional LLM judge (RAG, one batched call)
                                                ▼
                SQLite ──► Recruiter dashboard (ranked) + claim-by-claim evidence report
```

| File | Module from the report |
|---|---|
| `app/agents/claims.py` | Claim Extraction Agent (LLM, or rule-based fallback) |
| `app/agents/projects.py` | Project Evidence Agent |
| `app/agents/work.py` | Work History Agent |
| `app/agents/web.py` | Social & Web Presence Agent |
| `app/agents/coordinator.py` | Verification Coordinator (semantic matching + confidence scoring) |
| `app/pipeline.py` | Runs the agents in parallel |
| `app/main.py`, `app/templates/` | FastAPI backend, upload/consent page, dashboard, evidence report |
| `app/db.py` | Storage |

### Zero-cost substitutions (vs. the synopsis)

| Synopsis | MVP uses | Why |
|---|---|---|
| PostgreSQL | SQLite (Python stdlib) | no server to install |
| ChromaDB / FAISS | in-memory numpy cosine search | evidence per CV is small (tens of items) |
| Celery + Redis | `ThreadPoolExecutor` | agents still run in parallel, no extra services |
| LangChain / LangGraph | plain Python functions per agent | less code to explain |
| React / Streamlit | FastAPI + Jinja HTML pages | one process, one command |
| Paid Claude / GPT API | any free OpenAI-compatible LLM (OpenRouter `:free` models, Ollama Cloud), **optional** | free; without it the rule-based path still works |
| LinkedIn scraping | candidate pastes LinkedIn "Experience" text | LinkedIn blocks scraping and forbids it in its terms |

## Run it

Requires Python 3.10+.

```powershell
python -m venv .venv
.venv\Scripts\activate
pip install --extra-index-url https://download.pytorch.org/whl/cpu torch   # CPU-only torch, much smaller
pip install -r requirements.txt
copy .env.example .env        # optional: add a free LLM key and/or GitHub token
uvicorn app.main:app --reload
```

Open http://127.0.0.1:8000. The first verification downloads the Sentence-BERT model (~90 MB) once.

### Free LLM (optional but recommended for the demo)

Fill in `.env` with one of these (both are OpenAI-compatible, so no code changes are needed):

- **OpenRouter**: create a key at openrouter.ai, then pick any model whose id ends in `:free`.
  `LLM_BASE_URL=https://openrouter.ai/api/v1`
- **Ollama Cloud**: create a key at ollama.com/settings/keys, then pick a cloud model.
  `LLM_BASE_URL=https://ollama.com/v1`

Each CV uses only **two** LLM calls (claim extraction and one batched verdict call), so free quotas last for many demo runs.
If the LLM is down or out of quota, VeriCV logs it and falls back to rules automatically. The report shows which mode ran.

## Demo script

1. Open http://127.0.0.1:8000.
2. Name: `Alex Demo`. CV: `samples/sample_cv.txt`. GitHub: `https://github.com/octocat`.
3. Paste `samples/sample_work_history.txt` into the work history box, tick consent, and click **Verify CV**.
4. In the report, look for:
   - `Spoon-Knife` and `Hello-World` projects and the GitHub role **Verified**, with links to the repos;
   - the GitHub role **flagged** for a start-date mismatch (CV says Jan 2021, work history says Mar 2022);
   - "Led a team of 40 engineers…" and "Quantum Trading Bot…" **Unsupported** (no evidence anywhere).
5. Open **Recruiter dashboard** to see candidates ranked by evidence score.

The sample CV is synthetic. `octocat` is GitHub's public demo account. For a real demo, use your own CV and GitHub.

## Tests

```powershell
pytest -q
```

## Limitations

- First-pass screening only. It does not replace interviews or background checks, and flagged claims need human review.
- Evidence comes only from sources the candidate provides and consents to.
- READMEs are read only for the 10 most recently pushed repos; every repo's name, description and language is used (keeps within GitHub's free 60 requests/hour; a free `GITHUB_TOKEN` raises it to 5000).
- Scanned (image-only) PDFs are not supported (no OCR).
- Verdict thresholds (0.6 / 0.4) were tuned by hand on the sample data. Accuracy, precision, recall and F1 on a labelled claim set are future work.
