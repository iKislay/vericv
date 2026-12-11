import socket

from app.agents import web


class FakeResp:
    def __init__(self, status=200, headers=None, body=b"<html><title>Me</title><p>" + b"I build data pipelines in Python. " * 3 + b"</p></html>"):
        self.status_code, self.headers, self.encoding = status, headers or {"content-type": "text/html"}, "utf-8"
        self.is_redirect = 300 <= status < 400 and "location" in self.headers
        self.raw = self
        self.body = body

    def read(self, n, decode_content=False):
        return self.body[:n]

    def raise_for_status(self):
        pass

    def close(self):
        pass


def fake_dns(table):
    return lambda host, port, *a, **k: [(socket.AF_INET, 0, 0, "", (table[host], 0))]


def test_blocks_private_hosts_and_redirects_to_them(monkeypatch):
    monkeypatch.setattr(socket, "getaddrinfo", fake_dns({"evil.test": "169.254.169.254", "ok.test": "93.184.216.34"}))
    fetched = []

    def get(url, **kw):
        fetched.append(url)
        assert kw["allow_redirects"] is False and kw["stream"] is True
        return FakeResp(302, {"location": "http://evil.test/latest/meta-data"})

    monkeypatch.setattr(web.requests, "get", get)
    out = web.collect(["http://evil.test/", "ftp://ok.test/", "http://ok.test/"])
    assert fetched == ["http://ok.test/"]  # never fetched the metadata IP, before or after a redirect
    assert out["evidence"] == []
    assert sum("Skipped non-public address" in e for e in out["errors"]) == 3


def test_reads_public_html_and_skips_non_html(monkeypatch):
    monkeypatch.setattr(socket, "getaddrinfo", fake_dns({"ok.test": "93.184.216.34"}))
    monkeypatch.setattr(web.requests, "get", lambda url, **kw: FakeResp() if "page" in url else
                        FakeResp(headers={"content-type": "application/pdf"}))
    out = web.collect(["http://ok.test/page", "http://ok.test/cv.pdf"])
    assert out["evidence"] and out["evidence"][0]["title"] == "Me"
    assert any("not an HTML page" in e for e in out["errors"])
