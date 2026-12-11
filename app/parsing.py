"""CV text extraction (PDF / DOCX / TXT) and date normalisation."""
import io
import re
from datetime import date

ALLOWED = (".pdf", ".docx", ".txt")


def extract_text(filename: str, data: bytes) -> str:
    name = filename.lower()
    if name.endswith(".pdf"):
        import fitz  # PyMuPDF
        with fitz.open(stream=data, filetype="pdf") as doc:
            text = "\n".join(page.get_text() for page in doc)
    elif name.endswith(".docx"):
        import docx
        text = "\n".join(p.text for p in docx.Document(io.BytesIO(data)).paragraphs)
    elif name.endswith(".txt"):
        text = data.decode("utf-8", errors="ignore")
    else:
        raise ValueError(f"Unsupported file type. Please upload one of: {', '.join(ALLOWED)}")
    text = re.sub(r"[ \t]+", " ", text)
    return re.sub(r"\n\s*\n+", "\n", text).strip()


MONTHS = {m: i for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}
_DATE = r"\d{1,2}/\d{4}|(?:[A-Za-z]{3,9}\.?\s+)?\d{4}|[A-Za-z]{3,9}\.?\s*['’]\d{2}\b"
DATE_RANGE = re.compile(rf"((?:{_DATE}))\s*(?:-|–|—|to)\s*((?:{_DATE})|present|current|now)", re.I)


def to_ym(text: str) -> str | None:
    """'Jan 2022' / '01/2022' / "Jan '22" -> '2022-01', '2022' -> '2022-01', 'Present' -> current month."""
    t = text.strip().lower()
    if t in ("present", "current", "now"):
        return date.today().strftime("%Y-%m")
    if m := re.match(r"(\d{1,2})/(\d{4})", t):  # "03/2022"
        return f"{m.group(2)}-{int(m.group(1)):02d}" if 1 <= int(m.group(1)) <= 12 else None
    if m := re.match(r"([a-z]{3})[a-z]*\.?\s*['’](\d{2})", t):  # "Mar '21"
        yy = int(m.group(2))
        year = 2000 + yy if yy <= date.today().year % 100 + 1 else 1900 + yy
        return f"{year}-{MONTHS.get(m.group(1), 1):02d}"
    m = re.match(r"(?:([a-z]{3})[a-z]*\.?\s+)?(\d{4})", t)
    if not m:
        return None
    month = MONTHS.get(m.group(1) or "", 1)
    return f"{m.group(2)}-{month:02d}"


def find_range(text: str) -> tuple[str, str] | None:
    m = DATE_RANGE.search(text)
    if not m:
        return None
    start, end = to_ym(m.group(1)), to_ym(m.group(2))
    return (start, end) if start and end else None
