#!/usr/bin/env python3
"""Private, local validation for the operator-run EC2 upgrade; never prints secrets."""
import hashlib
import json
import os
import re
import subprocess
import sys
import tarfile
from pathlib import Path, PurePosixPath
from urllib.parse import quote, unquote, urlsplit

HOST = "sangaidev.duckdns.org"


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def read(path):
    return json.loads(Path(path).read_text())


def write(path, value):
    Path(path).write_text(json.dumps(value, indent=2) + "\n")
    os.chmod(path, 0o600)


def env(item):
    return dict(v.split("=", 1) for v in item["Config"]["Env"] if "=" in v)


def sha(path):
    h = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def bundle(directory, expected):
    root = Path(directory)
    manifest = read(root / "release.json")
    require(re.fullmatch(r"[a-f0-9]{40}", expected), "Invalid release commit.")
    require(manifest["commit"] == expected, "Bundle/source commit mismatch.")
    require(manifest["image"] == "sangai-api-prod-ready:" + expected[:12], "Unexpected image tag.")
    require(manifest["architecture"] == "amd64", "This bundle requires an x86_64 VM.")
    require(set(manifest["archives"]) == {"api-image.tar.gz", "web.tar.gz"}, "Unexpected archives.")
    for name, digest in manifest["archives"].items():
        require(sha(root / name) == digest, "Archive checksum failed: " + name)
    total = 0
    names = set()
    with tarfile.open(root / "web.tar.gz", "r:gz") as archive:
        members = archive.getmembers()
        require(len(members) < 5000, "Unexpected web archive size.")
        for member in members:
            name = member.name
            path = PurePosixPath(name)
            require(name and not path.is_absolute() and ".." not in path.parts and "\\" not in name,
                    "Unsafe web archive path.")
            require(member.isfile() or member.isdir(), "Web links and special files are not allowed.")
            require(name not in names, "Duplicate web archive entry.")
            names.add(name)
            total += member.size
        require(total < 100 * 1024 * 1024, "Unexpected expanded web archive size.")
        files = {m.name for m in members if m.isfile()}
        require(files == set(manifest["webFiles"]), "Web archive file manifest mismatch.")
        for member in members:
            if member.isfile():
                require(hashlib.sha256(archive.extractfile(member).read()).hexdigest() ==
                        manifest["webFiles"][member.name], "Web file checksum mismatch.")
        index = archive.extractfile("index.html").read().decode()
        assets = set(re.findall(r'(?:src|href)=["\'](/[^"\']+)["\']', index))
        require(any(p.endswith(".js") for p in assets), "No JavaScript entry in web index.")
        require(all(p.lstrip("/") in files for p in assets), "Missing index asset.")
        require(any(p.endswith(".woff2") for p in files), "Missing web font.")
    print("PASS: release archives, web paths and file checksums.")


def prepare(snapshot, config, image):
    saved = read(snapshot)
    api = next(i for i in saved if i["Name"] == "/sangai-beta-api-1")
    db = next(i for i in saved if i["Name"] == "/sangai-beta-db-1")
    mail = next(i for i in saved if i["Name"] == "/sangai-beta-mailpit-1")
    for item, port, hostport in ((api, "4100/tcp", "4100"), (db, "5432/tcp", "15432"),
                                  (mail, "8025/tcp", "8025")):
        require(item["State"]["Running"], "An existing Sangai service is not running.")
        require(item["Config"]["Labels"].get("com.docker.compose.project") == "sangai-beta",
                "Unexpected Compose project.")
        bindings = item["HostConfig"]["PortBindings"].get(port)
        require(bindings == [{"HostIp": "127.0.0.1", "HostPort": hostport}], "Unexpected port binding.")
    for item, target, volume in ((api, "/data/media", "sangai-beta_beta_media"),
                                  (db, "/var/lib/postgresql/data", "sangai-beta_beta_db")):
        require(any(m["Type"] == "volume" and m["Destination"] == target and m["Name"] == volume
                    for m in item["Mounts"]), "Unexpected data volume; stopping before any change.")
    p, d = env(api), env(db)
    require(db["Config"]["Image"] == "postgres:17.7-alpine", "Unexpected PostgreSQL image.")
    url = urlsplit(p["DATABASE_URL"])
    require(url.hostname == "db" and url.path == "/sangai" and unquote(url.username or "") == "sangai"
            and unquote(url.password or "") == d["POSTGRES_PASSWORD"], "Database settings differ.")
    require(d["POSTGRES_USER"] == d["POSTGRES_DB"] == "sangai", "Unexpected database account.")
    require(p.get("NODE_ENV") == "development" and p.get("UPLOAD_DIR") == "/data/media",
            "Unexpected API environment or media path.")
    require(p.get("PORT") == "4100", "Unexpected API listening port.")
    require(p.get("WEB_COOKIE_SECURE") == "true" and "https://" + HOST in
            [s.strip() for s in p.get("CORS_ORIGINS", "").split(",")], "Secure browser settings are missing.")
    require(len(p.get("OTP_HASH_SECRET", "")) >= 32 and p.get("ADMIN_KEY") not in
            (None, "", "local-beta-admin-change-me"), "Existing auth secrets are not configured.")
    require(p.get("BILLING_ENABLED", "false") == "false" and not p.get("STRIPE_SECRET_KEY") and not p.get("STRIPE_WEBHOOK_SECRET"),
            "This beta upgrade helper does not replace an active billing installation.")
    gateways = {n["Gateway"] for n in api["NetworkSettings"]["Networks"].values() if n.get("Gateway")}
    require(len(gateways) == 1, "Expected one existing Docker gateway.")
    ignored = {"PATH", "HOSTNAME", "HOME", "NODE_VERSION", "YARN_VERSION"}
    p = {k: v for k, v in p.items() if k not in ignored}
    # Expand synthetic fixtures additively. Existing demo/normal activity is preserved.
    require(p.get("DEMO_CATALOG", "legacy") in ("legacy", "portraits"), "Unexpected demo catalog.")
    p.update(DEMO_CATALOG="portraits", BILLING_ENABLED="false", BILLING_MODE="test", BILLING_WEB_ORIGIN="https://" + HOST,
             BILLING_NATIVE_TEST_CHECKOUT="false", STRIPE_SECRET_KEY="", STRIPE_WEBHOOK_SECRET="",
             STRIPE_AUTOMATIC_TAX="false", TRUSTED_PROXY_IPS=",".join(sorted(gateways) + ["127.0.0.1", "::1"]))
    if os.environ.get("SANGAI_ENABLE_PUSH") == "true":
        p["ENABLE_PUSH"] = "true"
    escape = lambda values: {k: v.replace("$", "$$") for k, v in values.items()}
    result = {"services": {
        "api": {"image": image, "pull_policy": "never", "environment": escape(p), "restart": "unless-stopped"},
        "db": {"environment": escape({k: d[k] for k in ("POSTGRES_USER", "POSTGRES_DB", "POSTGRES_PASSWORD")}),
               "restart": "unless-stopped"},
        "mailpit": {"restart": "unless-stopped"}},
        "volumes": {"beta_db": {"external": True, "name": "sangai-beta_beta_db"},
                    "beta_media": {"external": True, "name": "sangai-beta_beta_media"}}}
    write(Path(config) / "compose.private.json", result)
    print("PASS: existing auth, SMTP, database and media configuration preserved privately.")


def resolved(path, candidate):
    p = read(path)
    for service, target, published in (("api", 4100, "14100" if candidate == "yes" else "4100"),
                                       ("db", 5432, "15432"), ("mailpit", 8025, "8025")):
        require(p["services"][service]["ports"] == [{"mode": "ingress", "host_ip": "127.0.0.1",
                 "target": target, "published": published, "protocol": "tcp"}], "Resolved port mismatch.")
    if candidate == "yes":
        require(p["services"]["api"]["environment"]["ENABLE_PUSH"] == "false", "Candidate push is not disabled.")


def runtime(expected, actual):
    wanted = read(expected)["services"]["api"]["environment"]
    actual_item = read(actual)[0]
    got = env(actual_item)
    require(all(got.get(k) == str(v).replace("$$", "$") for k, v in wanted.items()),
            "Running API settings differ from the preserved settings (values hidden).")
    gateway = {v.get("Gateway") for v in actual_item["NetworkSettings"]["Networks"].values()}
    require(gateway.issubset(set(got["TRUSTED_PROXY_IPS"].split(","))), "Docker gateway changed.")
    print("PASS: running API settings match the private configuration.")


def https(release, directory):
    root, out = Path(release), Path(directory)
    manifest = read(root / "sangai-release.json")
    counter = 0

    def probe(path, status, extra=()):
        nonlocal counter
        counter += 1
        body = out / ("probe-" + str(counter) + ".body")
        command = ["curl", "--noproxy", "*", "-sS", "--connect-timeout", "10", "--max-time", "20",
                   "--resolve", HOST + ":443:127.0.0.1", "-o", str(body), "-w", "%{http_code}"]
        result = subprocess.run(command + list(extra) + ["https://" + HOST + path], capture_output=True, text=True)
        require(result.returncode == 0 and result.stdout.strip() == str(status),
                "HTTPS check failed: " + path + " (HTTP " + result.stdout.strip() + ")")
        print("PASS: HTTPS " + path + " -> " + str(status))
        return body

    require(sha(probe("/", 200)) == sha(root / "index.html"), "Wrong web index served.")
    for name, digest in manifest["files"].items():
        # Expo names dynamic route chunks [id]-<hash>.js. Escape path segments
        # before curl can interpret brackets as a range or # as a fragment.
        require(sha(probe("/" + quote(name), 200)) == digest, "Served asset checksum mismatch.")
    require(read(probe("/ready", 200)).get("status") == "ready", "API is not ready.")
    headers = ("-H", "X-Sangai-Client: web", "-H", "Origin: https://" + HOST,
               "-H", "Referer: https://" + HOST + "/")
    probe("/v1/auth/session", 401, headers)
    for path in ("/admin", "/ADMIN", "/admin.js", "/v1/admin", "/v1/admin/example.js",
                 "/_expo/static/js/web/__deploy_missing__.js", "/assets/__deploy_missing__.woff2"):
        probe(path, 404)
    probe("/v1/billing/webhook", 400, ("-X", "POST", "-H", "Content-Type: application/json", "--data", "{}"))


if __name__ == "__main__":
    commands = {"bundle": bundle, "prepare": prepare, "resolved": resolved, "runtime": runtime, "https": https}
    require(len(sys.argv) >= 2 and sys.argv[1] in commands, "Unknown deployment validation command.")
    commands[sys.argv[1]](*sys.argv[2:])
