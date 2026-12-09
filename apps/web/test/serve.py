"""Serve the static release with the configured Pages headers for local CI."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from functools import partial
from gzip import compress
from io import BytesIO

ROOT = Path("dist").resolve()
rules = {}
for line in (ROOT / "_headers").read_text().splitlines():
    if not line.strip():
        continue
    if not line.startswith(" "):
        rule = line.strip()
        rules[rule] = {}
    else:
        key, value = line.strip().split(":", 1)
        rules[rule][key] = value.strip()

class Handler(SimpleHTTPRequestHandler):
    def send_head(self):
        # Pages canonicalizes index.html to the directory URL.
        if urlsplit(self.path).path == "/index.html":
            self.send_response(308)
            self.send_header("Location", "/")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return None
        # Match a production static host's negotiated compression. Hashes in
        # the offline manifest still refer to the decoded asset bytes.
        path = Path(self.translate_path(self.path))
        if path.is_dir():
            path = path / "index.html"
        supported = path.suffix in {".html", ".js", ".css", ".svg", ".webmanifest"}
        accepts_gzip = any(
            item.split(";")[0].strip().lower() == "gzip"
            and not any(param.strip().lower() in {"q=0", "q=0.0", "q=0.00", "q=0.000"} for param in item.split(";")[1:])
            for item in self.headers.get("Accept-Encoding", "").split(",")
        )
        if supported and accepts_gzip and path.is_file() and path.stat().st_size >= 1024:
            data = compress(path.read_bytes(), compresslevel=6, mtime=0)
            self.send_response(200)
            self.send_header("Content-Type", self.guess_type(str(path)))
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            return BytesIO(data)
        return super().send_head()

    def end_headers(self):
        self.send_header("Vary", "Accept-Encoding")
        headers = dict(rules.get("/*", {}))
        headers.update(rules.get(urlsplit(self.path).path, {}))
        for key, value in headers.items():
            self.send_header(key, value)
        super().end_headers()

ThreadingHTTPServer(("127.0.0.1", 8765), partial(Handler, directory=str(ROOT))).serve_forever()
