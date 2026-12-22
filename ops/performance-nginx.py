"""Stage or apply the Sangai-only Nginx transport settings on the beta host."""
import argparse
import difflib
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time

SITE = Path("/etc/nginx/sites-available/sangaidev.duckdns.org.conf")
STATIC = Path(__file__).with_name("nginx-sangai-static.conf.example")
LIVE = """location = /v1/live {
        proxy_pass http://127.0.0.1:4100;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Authorization "";
        proxy_set_header Cookie "";
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 45s;
        proxy_buffering off;
    }"""


def prepare(source):
    if not re.search(r"(?m)^\s*server_name\s+sangaidev\.duckdns\.org\s*;", source):
        raise ValueError("Unexpected site")
    pattern = r"(?m)^([ \t]*)location\s+\^~\s+/_expo/static/\s*\{([^{}]*)\}"
    found = list(re.finditer(pattern, source))
    if len(found) != 1 or "try_files" not in found[0][2]:
        raise ValueError("Expected one simple Expo static location with try_files")
    match = found[0]
    before = source[:match.start()]
    static = match[0]
    after = source[match.end():]
    if LIVE not in source:
        if "/v1/live" in source:
            raise ValueError("Review the existing live location first")
        before += match[1] + LIVE + "\n\n"
    if not re.search(r"(?m)^\s*gzip\s+on\s*;", static):
        if re.search(r"(?m)^\s*gzip", static):
            raise ValueError("Review the existing gzip configuration first")
        directives = [line for line in STATIC.read_text().splitlines() if line and not line.startswith("#")]
        static = static.replace("{", "{" + "".join("\n" + match[1] + "    " + line for line in directives), 1)
    return before + static + after


def run(*args):
    subprocess.run(args, check=True)


def install(text):
    info = SITE.stat()
    with tempfile.NamedTemporaryFile(mode="w", dir=SITE.parent, delete=False) as handle:
        handle.write(text)
        os.fchown(handle.fileno(), info.st_uid, info.st_gid)
        os.fchmod(handle.fileno(), info.st_mode & 0o777)
    os.replace(handle.name, SITE)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if SITE.is_symlink() or SITE.resolve() != SITE:
        raise SystemExit("Unexpected Sangai site path")
    old = SITE.read_text()
    new = prepare(old)
    if new == old:
        raise SystemExit(0)
    if not args.apply:
        print("".join(difflib.unified_diff(old.splitlines(True), new.splitlines(True), n=0)))
    else:
        run("nginx", "-t")
        backup = Path("/var/backups") / ("sangai-nginx-" + str(time.time_ns()) + ".conf")
        with backup.open("x") as handle:
            os.fchmod(handle.fileno(), 0o600)
            handle.write(old)
        print("Backup", backup)
        if SITE.read_text() != old:
            raise SystemExit("Site changed during preparation")
        try:
            install(new)
            run("nginx", "-t")
            run("systemctl", "reload", "nginx")
            run("curl", "-fsS", "--max-time", "10", "--resolve", "sangaidev.duckdns.org:443:127.0.0.1",
                "https://sangaidev.duckdns.org/ready")
        except BaseException:
            if SITE.read_text() == new:
                install(old)
                run("nginx", "-t")
                run("systemctl", "reload", "nginx")
            raise
