#!/usr/bin/env bash
# One web-only upgrade from the December chat release. No API or database restart.
set -Eeuo pipefail
trap 'echo "Web upgrade stopped at line $LINENO" >&2' ERR
[[ $# == 1 && $1 =~ ^[a-f0-9]{40}$ ]] || { echo "Pass the full release commit." >&2; exit 1; }
umask 077
test "$(id -un)" = ubuntu
cd "$HOME/DatingAppMVP"
commit=$1
ui=6f4e39e676390e0bb863d3000c9697874799983c
old=dd96dea1bf4c87289a745faa102616311ef29748
exec 8>"$HOME/.sangai-source-build.lock"
exec 9>"$HOME/.sangai-upgrade.lock"
flock -n 8 && flock -n 9 || exit 1
test "$(git branch --show-current)" = feat/chat-camera
test "$(git rev-parse HEAD)" = "$old"
test -z "$(git status --porcelain)"
git fetch origin refs/heads/feat/chat-camera:refs/remotes/origin/feat/chat-camera
test "$(git rev-parse origin/feat/chat-camera)" = "$commit"
test "$(git rev-parse "$commit^")" = "$ui"
git diff --exit-code --quiet "$ui" "$commit" -- . ':(exclude)ops/publish-camera-web.sh'
git merge-base --is-ancestor "$old" "$commit"
git diff --exit-code --quiet "$old" "$ui" -- . ':(exclude)apps/mobile/src' ':(exclude)tests/ui' ':(exclude)docs'
test -L /srv/sangai/web
prev=$(realpath -e /srv/sangai/web)
[[ "$prev" == /srv/sangai/releases/web-prod-ready-* ]]
python3 - "$prev" "$old" <<'PY'
import json,sys
from pathlib import Path
p=json.loads((Path(sys.argv[1])/"sangai-release.json").read_text())
assert p["commit"]==sys.argv[2] and p["billingEnabled"] is False and p["billingMode"]=="test"
PY
test "$(docker inspect -f '{{.Config.Image}} {{.State.Health.Status}}' sangai-beta-api-1)" = "sangai-api-prod-ready:${old:0:12} healthy"
test "$(df -B1 --output=avail / | tail -1)" -gt 3500000000
awk '/MemAvailable:/ {if ($2 < 716800) exit 1} /SwapFree:/ {if ($2 < 1048576) exit 1}' /proc/meminfo
sudo -n nginx -t
src=$(mktemp -d "$HOME/sangai-web-${commit:0:10}.XXXXXX")
# Only remove the temporary tree created for this build.
cleanup() {
  if [[ "$src" == "$HOME/sangai-web-${commit:0:10}."?????? && -d "$src" && ! -L "$src" ]]; then
    rm -rf --one-file-system -- "$src"
  fi
}
trap cleanup EXIT
stage=$src/apps/mobile/dist
release="/srv/sangai/releases/web-camera-${commit:0:12}-$(date -u +%Y%m%d-%H%M%S)"
echo "Web build $commit, rollback $prev"
git archive "$commit" apps/mobile | tar -x -C "$src"
docker run --rm -i --init --user "$(id -u):$(id -g)" --memory 768m --memory-swap 1536m --cpus 0.75 --pids-limit 256 \
 --cap-drop ALL --security-opt no-new-privileges --mount "type=bind,src=$src,dst=/work" --workdir /work/apps/mobile \
 -e HOME=/tmp -e npm_config_cache=/tmp/npm-cache -e CI=1 -e EXPO_PUBLIC_API_URL= \
 -e EXPO_PUBLIC_CONNECTION_SETTINGS=false -e NODE_OPTIONS=--max-old-space-size=512 -e EXPO_NO_TELEMETRY=1 -e EXPO_NO_DOTENV=1 \
 node:24.16.0-bookworm-slim bash -se <<'BUILD'
npm ci --no-fund --no-audit
npm run typecheck
npm run lint
node node_modules/expo/bin/cli export --platform web --max-workers 1
BUILD
python3 - "$stage" "$commit" <<'PY'
import json,hashlib,sys
from pathlib import Path
d=Path(sys.argv[1])
files={}
for f in d.rglob("*"):
    assert not f.is_symlink()
    if f.is_dir():continue
    assert f.is_file() and f.suffix.lower() in {".js",".css",".html",".json",".png",".webp",".jpeg",".jpg",".ico",".woff2",".ttf",".svg",".gif",".webm",".mp4",".mp3",".wav",".otf",".avif",".m4a"}
    files[f.relative_to(d).as_posix()]=hashlib.sha256(f.read_bytes()).hexdigest()
assert "index.html" in files and "sangai-release.json" not in files
js=list((d/"_expo/static/js/web").glob("entry-*.js"))
assert len(js)==1 and js[0].name in (d/"index.html").read_text()
code=js[0].read_text()
for marker in ("Add name to caption","Shutter timer","More tools","Suggest my area"):
    assert marker in code,marker
(d/"sangai-release.json").write_text(json.dumps(dict(commit=sys.argv[2],branch="feat/chat-camera",billingEnabled=False,billingMode="test",files=files),indent=2)+"\n")
print("Verified camera and Moments bundle, files:",len(files))
PY
test "$(realpath -e /srv/sangai/web)" = "$prev"
test "$(git branch --show-current)" = feat/chat-camera
test "$(git rev-parse HEAD)" = "$old"
test -z "$(git status --porcelain)"
sudo -n mkdir "$release"
sudo -n cp -a "$stage/." "$release/"
sudo -n chown -R root:root "$release"
sudo -n find "$release" -type d -exec chmod 755 {} +
sudo -n find "$release" -type f -exec chmod 644 {} +
sudo -n -u www-data test -r "$release/index.html"
mkdir "$src/checks"
swap_web() {
  sudo -n ln -s "$1" "/srv/sangai/.camera-$$"
  sudo -n mv -Tf "/srv/sangai/.camera-$$" /srv/sangai/web
}
rollback() {
  if [[ $(realpath -e /srv/sangai/web) == "$release" ]]; then
    swap_web "$prev"
    echo "Previous web release restored"
  fi
}
trap 'rollback; cleanup' EXIT
swap_web "$release"
python3 ops/prod-ready-deploy.py https "$release" "$src/checks"
cmp "$release/sangai-release.json" <(curl -fsS --max-time 20 https://sangaidev.duckdns.org/sangai-release.json)
git merge --ff-only "$commit" </dev/null
trap cleanup EXIT
echo "LIVE: $release"
git log -1 --oneline
~/sangai-compose ps
