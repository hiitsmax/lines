"""Private, read-only Lines PWA. Put only behind Tailscale Serve; bind to loopback."""
import hmac
import json
import mimetypes
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import URLError
from urllib.parse import unquote, urlsplit
from urllib.request import Request, urlopen

DOCS = {"paths", "events", "periods", "prefs", "todos", "notes", "font"}
ROOT = Path(os.environ["LINES_PWA_DIST"]).resolve()
KEY = Path(os.environ.get("LINES_PWA_KEY", "~/.config/path/user.key")).expanduser()
OWNER = os.environ["LINES_PWA_OWNER"].strip().lower().encode()
if not OWNER:
    raise SystemExit("LINES_PWA_OWNER is required")

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass  # do not log personal browsing

    def send_body(self, code, body, content_type="text/plain; charset=utf-8"):
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "private, no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def authorized(self):
        values = self.headers.get_all("Tailscale-User-Login") or []
        return len(values) == 1 and hmac.compare_digest(values[0].strip().lower().encode(), OWNER)

    def do_GET(self):
        if not self.authorized():
            return self.send_body(403, b"Open Lines using your own Tailscale account.")
        path = urlsplit(self.path).path
        if path in {"/api/state", "/api/version"}:
            if self.headers.get("X-Path") != "1":
                return self.send_body(403, b"Forbidden")
            try:
                req = Request("http://127.0.0.1:8771" + path, headers={"X-Path": "1", "Authorization": "Bearer " + KEY.read_text().strip()})
                with urlopen(req, timeout=4) as upstream:
                    state = json.load(upstream)
                if path == "/api/state":
                    if state.get("mode") != "real":
                        raise ValueError("Not the real store")
                    state = {"mode": "real", "today": state.get("today"), "version": state["version"],
                             "people": state.get("people", {}), "docs": {k: v for k, v in state["docs"].items() if k in DOCS}}
                else:
                    state = {"version": state["version"]}
                return self.send_body(200, json.dumps(state, ensure_ascii=False).encode(), "application/json; charset=utf-8")
            except (OSError, URLError, ValueError, KeyError, TypeError):
                return self.send_body(503, b'{"error":"Lines is not available on the Mac"}', "application/json")
        if path == "/":
            path = "/index.html"
        file = (ROOT / unquote(path).lstrip("/")).resolve()
        if not file.is_relative_to(ROOT) or not file.is_file():
            return self.send_body(404, b"Not found")
        mime = {".webmanifest": "application/manifest+json", ".js": "text/javascript"}.get(file.suffix)
        return self.send_body(200, file.read_bytes(), mime or mimetypes.guess_type(file)[0] or "application/octet-stream")

    do_HEAD = do_GET

    def do_POST(self):
        return self.send_body(405, b"Read only")

if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", int(os.environ.get("LINES_PWA_PORT", "8796"))), Handler).serve_forever()
