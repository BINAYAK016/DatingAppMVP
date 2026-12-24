#!/usr/bin/env bash
# Build from GitHub without changing the running checkout or installing host Node.
# Run on the migrated Ubuntu VM; activation uses deploy-prod-ready.sh afterwards.
set -euo pipefail
umask 077
die() { printf '%s\n' "$*" >&2; exit 1; }
[[ $(uname -s) == Linux && $(uname -m) == x86_64 ]] || die 'Run on the x86_64 Ubuntu EC2 VM.'
[[ $(id -un) == ubuntu && $# == 1 && $1 =~ ^[a-f0-9]{40}$ ]] || die 'Usage (as ubuntu): bash build-prod-ready-ec2.sh FULL_COMMIT'
expected=$1
repo="$HOME/DatingAppMVP"
for command in docker python3 git flock curl gzip; do command -v "$command" >/dev/null; done
docker buildx version >/dev/null
docker compose version >/dev/null
sudo -n true
exec 9> "$HOME/.sangai-source-build.lock"
flock -n 9 || die 'Another Sangai source build is running.'
[[ -z $(git -C "$repo" status --porcelain) ]] || die 'Existing checkout has local changes; preserve them first.'
target=feat/sangai-visual-polish
old_branch=$(git -C "$repo" branch --show-current)
old_commit=$(git -C "$repo" rev-parse HEAD)
case "$old_branch:$old_commit" in
  feat/ui-reform:e757ce8d7092a3240c10f3abbae8b681e4a9b592|prod-ready:1d0d4be0d8c5d0b56a2aea37589ce185a2f54e8c|UI-polished:7b415189a5b4ee0449418b0d1196f276574972f5|UI_changes_dec152026:de19eb68e0c4ddd7741121c440b6b15280caa536|UI_changes_dec152026:59915a854611970e30e7e2d19e805138bb5ff019) ;;
  feat/chat-camera:*|feat/performance-optimization:*|feat/sangai-visual-polish:*) git -C "$repo" merge-base --is-ancestor "$old_commit" "$expected" || die "Current release is not an ancestor of the requested update." ;;
  *) die "Unexpected starting revision $old_branch at $old_commit. Review before upgrading." ;;
esac
case "$(realpath -e "$HOME/sangai-compose")" in "$HOME/.config/sangai/final-server-"*/sangai-compose|"$HOME/.config/sangai/prod-ready-"*/sangai-compose) ;; *) die 'Unexpected operator configuration.' ;; esac
sudo nginx -t
[[ $(df --output=avail -B1 / | tail -1 | tr -d ' ') -gt 10000000000 ]] || die 'At least 10 GB free disk is required for a source build.'
python3 <<'PY'
from pathlib import Path
import json, subprocess
info = {line.split(':')[0]: int(line.split()[1]) for line in Path('/proc/meminfo').read_text().splitlines()}
if info['MemAvailable'] < 700 * 1024 or info['SwapFree'] < 1024 * 1024:
    raise SystemExit('Source build requires at least 700 MiB available RAM and 1 GiB free swap.')
limits = json.loads(subprocess.check_output(['docker', 'info', '--format', '{{json .}}']))
if not limits.get('MemoryLimit') or not limits.get('SwapLimit'):
    raise SystemExit('Docker memory/swap enforcement is unavailable; use the prebuilt bundle.')
print('PASS: disk, available memory, swap and Docker resource enforcement.')
PY
git -C "$repo" fetch origin "refs/heads/$target:refs/remotes/origin/$target"
[[ $(git -C "$repo" rev-parse "origin/$target") == "$expected" ]] || die 'GitHub revision changed; fetch and choose the new revision.'
git -C "$repo" merge-base --is-ancestor HEAD "$expected"

stamp="$(date -u +%Y%m%d-%H%M%S)-$$"
build_root="$HOME/sangai-source-builds/$stamp"
source_dir="$build_root/source"
bundle="$build_root/bundle"
builder="sangai-source-$stamp"
web_container="sangai-web-build-$stamp"
image="sangai-api-prod-ready:${expected:0:12}"
mkdir -p "$build_root"
chmod 700 "$build_root"
builder_created=false
phase='isolated checkout and builder setup'
cleanup() {
  status=$?
  trap - EXIT INT TERM HUP
  docker stop -t 15 "$web_container" >/dev/null 2>&1 || true
  # This unique, single-use builder belongs to this run only. Never prune the
  # daemon or touch images/volumes used by other apps or by rollback.
  if [[ $builder_created == true ]]; then
    docker buildx rm "$builder" >/dev/null 2>&1 || printf 'Could not remove build worker %s.\n' "$builder" >&2
  fi
  if [[ $status == 0 ]]; then
    git -C "$repo" worktree remove "$source_dir" || printf 'Keeping source worktree %s for review.\n' "$source_dir" >&2
  fi
  if [[ $status != 0 ]]; then
    printf '\nSOURCE BUILD FAILED: %s. No Sangai deployment was started. Existing services/configuration were not changed.\n' "$phase" >&2
    printf 'Retained build directory: %s\n' "$build_root" >&2
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP
git -C "$repo" worktree add --detach "$source_dir" "$expected"
test ! -e "$source_dir/.env"
cat > "$build_root/buildkitd.toml" <<'TOML'
[worker.oci]
  max-parallelism = 1
TOML
docker buildx create --name "$builder" --driver docker-container \
  --driver-opt memory=768m,memory-swap=1536m,cpu-period=100000,cpu-quota=75000,restart-policy=no \
  --buildkitd-config "$build_root/buildkitd.toml"
builder_created=true
docker buildx inspect --bootstrap "$builder"
docker inspect "buildx_buildkit_${builder}0" --format '{{json .HostConfig}}' > "$build_root/builder-limits.json"
python3 - "$build_root/builder-limits.json" <<'PY'
import json, sys
p = json.load(open(sys.argv[1]))
if (p['Memory'], p['MemorySwap'], p['CpuPeriod'], p['CpuQuota']) != (768*1024*1024, 1536*1024*1024, 100000, 75000):
    raise SystemExit('BuildKit resource limits differ from the requested settings.')
print('PASS: API builder limited to 768 MiB RAM, 1536 MiB RAM+swap and 0.75 CPU.')
PY
phase='API image build'
docker buildx build --builder "$builder" --platform linux/amd64 --load --progress plain \
  --label "org.opencontainers.image.revision=$expected" --tag "$image" "$source_dir/apps/api"
docker buildx stop "$builder"

printf '\nBuilding web sequentially in a separate capped Node container; current Sangai stays running.\n'
phase='web dependency install, typecheck, lint and export'
docker run --rm -i --name "$web_container" --init --user "$(id -u):$(id -g)" \
  --memory 768m --memory-swap 1536m --cpus 0.75 --pids-limit 256 \
  --cap-drop ALL --security-opt no-new-privileges \
  --mount "type=bind,src=$source_dir,dst=/work" --workdir /work \
  -e HOME=/tmp -e npm_config_cache=/tmp/npm-cache -e CI=1 \
  -e NODE_OPTIONS=--max-old-space-size=512 -e EXPO_NO_TELEMETRY=1 -e EXPO_NO_DOTENV=1 \
  -e EXPO_PUBLIC_API_URL= -e EXPO_PUBLIC_CONNECTION_SETTINGS=false \
  node:24.16.0-bookworm-slim bash -se <<'BUILD'
npm ci --prefix apps/mobile --no-fund
npm run typecheck --prefix apps/mobile
npm run lint --prefix apps/mobile
cd apps/mobile
node node_modules/expo/bin/cli export --platform web --max-workers 1
BUILD
phase='release packaging and validation'
nice -n 10 python3 "$source_dir/ops/package-prod-ready.py" "$source_dir" "$bundle" "$expected"
python3 "$bundle/prod-ready-deploy.py" bundle "$bundle" "$expected"
[[ -z $(git -C "$repo" status --porcelain) && $(git -C "$repo" branch --show-current) == "$old_branch" && $(git -C "$repo" rev-parse HEAD) == "$old_commit" ]]
printf '\nGITHUB SOURCE BUILD VERIFIED — NOT ACTIVATED\nSource: %s\nBundle: %s\n' "$expected" "$bundle"
printf 'Next activation command (Sangai backup/restore check and brief maintenance):\n'
printf 'bash %q %q %q\n' "$bundle/deploy-prod-ready.sh" "$expected" "$bundle"
printf 'Host Node/npm, DNS, Nginx, existing private settings and other applications were not changed.\n'
