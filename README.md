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
  code, dependencies,      employer match, date mismatch,      requests + BeautifulSoup)
  commits, PRs, orgs)      timeline sanity)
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
| `app/agents/projects.py` | Project Evidence Agent: repo summaries, READMEs, code languages, dependency manifests, tooling (Docker, CI, tests), the candidate's own commits, merged PRs to other repos, organisations |
| `app/agents/work.py` | Work History Agent |
| `app/agents/web.py` | Social & Web Presence Agent |
| `app/agents/coordinator.py` | Verification Coordinator (semantic matching + confidence scoring) |
| `app/pipeline.py` | Runs the agents in parallel |
| `app/main.py` | FastAPI JSON API (also serves the built UI) |
| `web/` | React UI built from [Pixel UI](https://pixelui.dev) components: upload/consent page, recruiter dashboard, evidence report |
| `app/db.py` | Storage |

### Zero-cost substitutions (vs. the synopsis)

| Synopsis | MVP uses | Why |
|---|---|---|
| PostgreSQL | SQLite (Python stdlib) | no server to install |
| ChromaDB / FAISS | in-memory numpy cosine search | evidence per CV is small (tens of items) |
| Celery + Redis | `ThreadPoolExecutor` | agents still run in parallel, no extra services |
| LangChain / LangGraph | plain Python functions per agent | less code to explain |
| React / Streamlit | React + Vite + Tailwind with free Pixel UI components, built once and served by FastAPI | one process at demo time |
| Paid Claude / GPT API | any free OpenAI-compatible LLM (OpenRouter `:free` models, Ollama Cloud), **optional** | free; without it the rule-based path still works |
| LinkedIn scraping | candidate pastes LinkedIn "Experience" text | LinkedIn blocks scraping and forbids it in its terms |

## Run it

Requires Python 3.10+ and Node 18+.

```powershell
# 1. backend
python -m venv .venv
.venv\Scripts\activate
pip install --extra-index-url https://download.pytorch.org/whl/cpu torch   # CPU-only torch, much smaller
pip install -r requirements.txt
copy .env.example .env        # recommended: add a free GITHUB_TOKEN and a free LLM key

# 2. frontend (one-time build)
cd web
npm install
npm run build
cd ..

# 3. start
uvicorn app.main:app
```

Open http://127.0.0.1:8000. The first verification downloads the Sentence-BERT model (~90 MB) once.

For UI development with hot reload, run `uvicorn app.main:app --reload` and, in `web/`, `npm run dev`
(then open http://localhost:5173; `/api` is proxied to the backend).

**GitHub token (free, recommended):** without one, GitHub allows 60 requests/hour, about two or three verifications.
Create a token at github.com/settings/tokens (classic, no scopes ticked) and put it in `.env` as `GITHUB_TOKEN=...`.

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
   While the agents run, the globe loader shows; the report opens when they finish.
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

## Evaluation

```powershell
python -m eval.evaluate      # writes eval/results.md
```

On 30 synthetic, hand-labelled claims (`eval/labelled_claims.json`), rules-only mode (no LLM) scores
**accuracy 0.80, precision 0.76, recall 0.87, F1 0.81** when only *Verified* counts as supported.
Typical errors: a keyword match alone can reach *Verified* ("Expert in TensorFlow" against "plan to learn
TensorFlow", an inflated job title at the right employer), and inflated numbers come out *Partially Supported*.
These are the cases the optional LLM judge targets; run the same command with an LLM configured in `.env` to compare.
The set is small and synthetic, so treat the numbers as a sanity check, not a benchmark.

## Credits

UI components from [Pixel UI](https://pixelui.dev) (MIT + Commons Clause, attribution required; credited in the app footer).

## Limitations

- First-pass screening only. It does not replace interviews or background checks, and flagged claims need human review.
- Evidence comes only from sources the candidate provides and consents to.
- Every repo's summary is used, but code, dependencies and commits are read for the 15 most recently pushed repos with a free `GITHUB_TOKEN` (4 without one, to stay within GitHub's anonymous 60 requests/hour). Source files themselves are not read, only manifests and the file tree.
- Scanned (image-only) PDFs are not supported (no OCR).
- Verdict thresholds (0.6 / 0.4) were set by hand; see Evaluation for measured accuracy and known error types.
