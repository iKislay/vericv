"""Social & Web Presence Agent: reads public portfolio / personal pages the candidate provided."""
import ipaddress
import re
import socket
from urllib.parse import urljoin, urlparse

import requests
import urllib3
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


def _public(url: str) -> bool:
    """True only for http(s) URLs whose host resolves solely to public addresses (blocks SSRF to
    localhost, private ranges and cloud metadata at 169.254.169.254)."""
    # shortcut: DNS rebinding between check and fetch is not prevented; fine for a local demo
    p = urlparse(url)
    if p.scheme not in ("http", "https") or not p.hostname:
        return False
    infos = socket.getaddrinfo(p.hostname, None)  # gaierror is an OSError -> reported as unreachable
    return bool(infos) and all(ipaddress.ip_address(i[4][0]).is_global for i in infos)


def _fetch(url: str) -> requests.Response:
    """GET a public page, following at most 3 redirects by hand so each hop is re-checked."""
    for _ in range(4):
        if not _public(url):
            raise ValueError(f"Skipped non-public address {url}")
        r = requests.get(url, timeout=15, headers={"User-Agent": "VeriCV/1.0 (student project)"},
                         stream=True, allow_redirects=False)
        if not r.is_redirect:
            return r
        r.close()
        url = urljoin(url, r.headers["location"])
    raise ValueError(f"Too many redirects for {url}")


def collect(urls: list[str]) -> dict:
    out = {"evidence": [], "flags": {}, "errors": []}
    for url in urls:
        if "linkedin.com" in url:
            out["errors"].append("LinkedIn blocks automated reading; paste the profile text in the work-history box instead.")
            continue
        if "://" not in url:  # bare "me.dev"; other schemes are rejected by _public
            url = "https://" + url
        try:
            r = _fetch(url)
        except ValueError as e:
            out["errors"].append(str(e))
            continue
        except (requests.RequestException, OSError) as e:
            out["errors"].append(f"Could not reach {url}: {e}")
            continue
        try:
            r.raise_for_status()
            if "html" not in r.headers.get("content-type", "").lower():
                out["errors"].append(f"Skipped {url}: not an HTML page")
                continue
            html = r.raw.read(2_000_000, decode_content=True).decode(r.encoding or "utf-8", errors="ignore")
        except (requests.RequestException, urllib3.exceptions.HTTPError, LookupError) as e:
            out["errors"].append(f"Could not reach {url}: {e}")
            continue
        finally:
            r.close()
        soup = BeautifulSoup(html, "html.parser")
        for tag in soup(["script", "style", "nav", "footer"]):
            tag.decompose()
        title = (soup.title.string or url).strip() if soup.title else url
        for c in chunks(" ".join(soup.get_text(" ").split()))[:40]:
            out["evidence"].append({"source": "web", "title": title, "url": url, "text": c})
    return out
