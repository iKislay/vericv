"""Social & Web Presence Agent: reads public portfolio / personal pages the candidate provided."""
import re

import requests
from bs4 import BeautifulSoup


def chunks(text: str, size: int = 400) -> list[str]:
    """Group sentences into ~size-char chunks so each embedding stays focused."""
    out, cur = [], ""
    for sent in re.split(r"(?<=[.!?])\s+", text):
        if len(cur) + len(sent) > size and cur:
            out.append(cur.strip())
            cur = ""
        cur += sent + " "
    if cur.strip():
        out.append(cur.strip())
    return [c for c in out if len(c) > 30]


def collect(urls: list[str]) -> dict:
    out = {"evidence": [], "flags": {}, "errors": []}
    for url in urls:
        if "linkedin.com" in url:
            out["errors"].append("LinkedIn blocks automated reading; paste the profile text in the work-history box instead.")
            continue
        if not url.startswith(("http://", "https://")):
            url = "https://" + url
        try:
            r = requests.get(url, timeout=15, headers={"User-Agent": "VeriCV/1.0 (student project)"})
            r.raise_for_status()
        except requests.RequestException as e:
            out["errors"].append(f"Could not reach {url}: {e}")
            continue
        soup = BeautifulSoup(r.text, "html.parser")
        for tag in soup(["script", "style", "nav", "footer"]):
            tag.decompose()
        title = (soup.title.string or url).strip() if soup.title else url
        for c in chunks(" ".join(soup.get_text(" ").split()))[:40]:
            out["evidence"].append({"source": "web", "title": title, "url": url, "text": c})
    return out
