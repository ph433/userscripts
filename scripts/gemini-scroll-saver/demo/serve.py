"""Local demonstration. Only the allowlisted assets are served."""

import sys
from argparse import ArgumentParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

DEMO = Path(__file__).resolve().parent
SLUG = DEMO.parent.name
sys.path.insert(0, str(DEMO.parents[2] / "tools"))
import manage

DIST = manage.DIST / SLUG
SOURCE = DIST / f"{SLUG}.user.js"
ARCHIVE = f"{SLUG}.zip"


ROUTES = {
    "/": (DEMO / "index.html", "text/html"),
    "/app/vutru": (DEMO / "demo.html", "text/html"),
    "/app/bien": (DEMO / "demo.html", "text/html"),
    "/orbit.svg": (DEMO / "orbit.svg", "image/svg+xml"),
    "/demo-script.js": (DIST / SOURCE.name, "application/javascript"),
    "/source.txt": (DIST / SOURCE.name, "text/plain"),
    "/download/" + SOURCE.name: (DIST / SOURCE.name, "application/javascript"),
    "/download/" + ARCHIVE: (DIST / ARCHIVE, "application/zip"),
}


class Handler(BaseHTTPRequestHandler):
    def do_HEAD(self):
        self.do_GET(head=True)

    def do_GET(self, head=False):
        path = urlsplit(self.path).path
        if path not in ROUTES:
            self.send_error(404)
            return
        file, mime = ROUTES[path]
        body = file.read_bytes()
        if path == "/":
            body = body.replace(b"{{version}}", self.server.release.encode("ascii"))
        elif path == "/demo-script.js":
            # Only the local demo runs the Gemini adapter in a same-origin frame.
            # Source, clipboard, download and ZIP continue to use the release bytes.
            body = body.replace(
                b"const GEMINI = 'https://gemini.google.com';", b"const GEMINI = location.origin;"
            ).replace(b"window.top !== window.self", b"window.parent.origin != location.origin")
        self.send_response(200)
        self.send_header(
            "Content-Type",
            mime + ("; charset=utf-8" if mime != "application/zip" else ""),
        )
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        if path.startswith("/download/"):
            self.send_header(
                "Content-Disposition", f'attachment; filename="{file.name}"'
            )
        self.end_headers()
        if not head:
            self.wfile.write(body)


def serve(host, port):
    release = manage.build(SLUG)
    with ThreadingHTTPServer((host, port), Handler) as server:
        server.release = release
        print(f"http://{host}:{server.server_port}", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    parser = ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=3000)
    args = parser.parse_args()
    serve(args.host, args.port)
