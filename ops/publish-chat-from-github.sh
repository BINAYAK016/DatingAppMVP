#!/usr/bin/env bash
# Publish one exact tested GitHub revision with the guarded Docker helpers.
set -euo pipefail
umask 077
[[ $# == 1 && $1 =~ ^[a-f0-9]{40}$ ]] || { echo 'Usage: bash publish-chat-from-github.sh FULL_COMMIT' >&2; exit 1; }
expected=$1
repo="$HOME/DatingAppMVP"
git -C "$repo" fetch origin refs/heads/feat/performance-optimization:refs/remotes/origin/feat/performance-optimization
[[ $(git -C "$repo" rev-parse origin/feat/performance-optimization) == "$expected" ]] || {
  echo 'The branch changed. Review the new exact release before publishing.' >&2
  exit 1
}
helper=$(mktemp "$HOME/.sangai-source-helper.XXXXXX")
trap 'rm -f -- "$helper"' EXIT
git -C "$repo" show "$expected:ops/build-prod-ready-ec2.sh" > "$helper"
bash "$helper" "$expected"
bundle=$(python3 - "$HOME/sangai-source-builds" "$expected" <<'PY'
import json
import sys
from pathlib import Path
root, expected = Path(sys.argv[1]), sys.argv[2]
found = []
for manifest in root.glob("*/bundle/release.json"):
    try:
        if json.loads(manifest.read_text()).get("commit") != expected:
            continue
        directory = manifest.parent
        if all((directory / name).is_file() for name in ("SHA256SUMS", "deploy-prod-ready.sh", "prod-ready-deploy.py", "api-image.tar.gz", "web.tar.gz")):
            found.append(directory)
    except (OSError, ValueError):
        continue
if not found:
    raise SystemExit("No complete bundle for this exact commit. No deployment started.")
print(max(found, key=lambda path: path.stat().st_mtime))
PY
)
bash "$bundle/deploy-prod-ready.sh" "$expected" "$bundle"
