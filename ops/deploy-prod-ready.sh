#!/usr/bin/env bash
# Chat and camera upgrade on the migrated Sangai beta. Run manually on its Ubuntu VM.
# Updates Sangai only. Stripe stays disabled. No DNS or Nginx edits.
set -euo pipefail
umask 077
die() { printf '%s\n' "$*" >&2; exit 1; }
[[ $(uname -s) == Linux && $(uname -m) == x86_64 ]] || die 'Run on the x86_64 Ubuntu EC2 VM.'
[[ $(id -un) == ubuntu && $# == 2 ]] || die 'Usage (as ubuntu): bash deploy-prod-ready.sh COMMIT BUNDLE_DIRECTORY'
expected=$1
[[ $expected =~ ^[a-f0-9]{40}$ ]] || die 'A full 40-character commit is required.'
bundle=$(realpath -e "$2")
repo="$HOME/DatingAppMVP"
old_wrapper=$(realpath -e "$HOME/sangai-compose")
case "$old_wrapper" in "$HOME/.config/sangai/final-server-"*/sangai-compose|"$HOME/.config/sangai/prod-ready-"*/sangai-compose) ;; *) die 'Unexpected old operator wrapper; review it first.' ;; esac
for command in docker python3 curl git flock sha256sum; do command -v "$command" >/dev/null; done
sudo -n true
exec 9> "$HOME/.sangai-upgrade.lock"
flock -n 9 || die 'Another Sangai upgrade is running.'
[[ -z $(git -C "$repo" status --porcelain) ]] || die 'Repository has local changes; preserve them before upgrading.'
target=feat/sangai-visual-polish
old_branch=$(git -C "$repo" branch --show-current)
old_commit=$(git -C "$repo" rev-parse HEAD)
case "$old_branch:$old_commit" in
  feat/ui-reform:e757ce8d7092a3240c10f3abbae8b681e4a9b592|prod-ready:1d0d4be0d8c5d0b56a2aea37589ce185a2f54e8c|UI-polished:7b415189a5b4ee0449418b0d1196f276574972f5|UI_changes_dec152026:de19eb68e0c4ddd7741121c440b6b15280caa536|UI_changes_dec152026:59915a854611970e30e7e2d19e805138bb5ff019) ;;
  feat/chat-camera:*|feat/performance-optimization:*|feat/sangai-visual-polish:*) git -C "$repo" merge-base --is-ancestor "$old_commit" "$expected" || die "Current release is not an ancestor of the requested update." ;;
  *) die "Unexpected starting revision $old_branch at $old_commit. Review before upgrading." ;;
esac
[[ -L /srv/sangai/web ]] || die 'Expected the existing web release symlink.'
old_web=$(realpath -e /srv/sangai/web)
case "$old_web" in /srv/sangai/releases/*) ;; *) die 'Unexpected web release path.' ;; esac
sudo nginx -t
sudo systemctl is-active --quiet nginx
[[ $(df --output=avail -B1 / | tail -1 | tr -d ' ') -gt 5000000000 ]] || die 'At least 5 GB free disk space is required.'

cd "$bundle"
sha256sum -c SHA256SUMS
python3 "$bundle/prod-ready-deploy.py" bundle "$bundle" "$expected"
image="sangai-api-prod-ready:${expected:0:12}"
docker load -i "$bundle/api-image.tar.gz"
[[ $(docker image inspect "$image" --format '{{.Architecture}}') == amd64 ]] || die 'Wrong image architecture.'
[[ $(docker image inspect "$image" --format '{{index .Config.Labels "org.opencontainers.image.revision"}}') == "$expected" ]] || die 'Wrong API image revision.'
docker image inspect alpine:3.22 >/dev/null 2>&1 || docker pull alpine:3.22
git -C "$repo" fetch origin "refs/heads/$target:refs/remotes/origin/$target"
[[ $(git -C "$repo" rev-parse "origin/$target") == "$expected" ]] || die 'GitHub moved; prepare a new verified release bundle.'
git -C "$repo" merge-base --is-ancestor "$old_commit" "$expected"
if git -C "$repo" show-ref --verify --quiet  "refs/heads/$target"; then
  git -C "$repo" merge-base --is-ancestor "$target" "$expected" || die 'Local UI branch differs; preserve it and review.'
fi

stamp="$(date -u +%Y%m%d-%H%M%S)-$$"
backup="$HOME/sangai-backups/prod-ready-$stamp"
config="$HOME/.config/sangai/prod-ready-$stamp"
release="/srv/sangai/releases/web-prod-ready-$stamp"
mkdir -p "$backup" "$config"
chmod 700 "$backup" "$config"
docker inspect sangai-beta-api-1 sangai-beta-db-1 sangai-beta-mailpit-1 > "$backup/runtime.private.json"
docker ps -a --format '{{.ID}} {{.Names}} {{.Image}}' | awk '$2 !~ /^sangai-beta-/' | sort > "$backup/other-containers.before"
sudo find /etc/nginx/sites-available -maxdepth 1 -type f -exec sha256sum {} + | sort > "$backup/nginx.before"
cp "$(dirname "$old_wrapper")/.env" "$config/.env"
cp "$(dirname "$old_wrapper")/.env" "$backup/old.env.private"
cp "$old_wrapper" "$backup/old-wrapper.sh"
printf '%s\n' "$old_commit" > "$backup/old-commit.txt"
printf '%s\n' "$old_web" > "$backup/old-web.txt"
python3 "$bundle/prod-ready-deploy.py" prepare "$backup/runtime.private.json" "$config" "$image"
old_image=$(docker inspect sangai-beta-api-1 --format '{{.Image}}')
docker tag "$old_image" "sangai-api-rollback:before-$stamp"
printf '%s\n' "$old_image" > "$backup/old-image.txt"

python3 - "$repo" "$config" <<'PY'
import os, shlex, sys
from pathlib import Path
repo, config = map(Path, sys.argv[1:])
command = ['docker', 'compose', '--project-name', 'sangai-beta', '--project-directory', str(repo),
           '--env-file', str(config / '.env'), '-f', str(repo / 'compose.yaml'),
           '-f', str(repo / 'ops/compose.ec2.yaml'), '-f', str(config / 'compose.private.json')]
path = config / 'sangai-compose'
path.write_text('#!/usr/bin/env bash\nset -euo pipefail\numask 077\nexec ' + shlex.join(command) + ' "$@"\n')
os.chmod(path, 0o700)
PY
cat > "$config/candidate.yaml" <<'YAML'
services:
  api:
    ports: !override
      - "127.0.0.1:14100:4100"
    environment:
      ENABLE_PUSH: "false"
YAML
new_compose() { "$config/sangai-compose" "$@"; }
candidate() { new_compose -f "$config/candidate.yaml" "$@"; }
counts() {
  "$old_wrapper" exec -T db psql -X -U sangai -d "${1:-sangai}" -v ON_ERROR_STOP=1 -At -F $'\t' -c \
    "SELECT 'users',count(*) FROM users UNION ALL SELECT 'messages',count(*) FROM messages UNION ALL SELECT 'posts',count(*) FROM posts UNION ALL SELECT 'media',count(*) FROM media UNION ALL SELECT 'matches',count(*) FROM connections WHERE state='matched' ORDER BY 1;"
}
# Verify the live schema before stopping anything. Do not reseed a shared database.
counts > "$backup/counts.preflight.tsv"
[[ $("$old_wrapper" exec -T db psql -X -U sangai -d sangai -v ON_ERROR_STOP=1 -Atc \
  "SELECT count(*) FROM demo_world_metadata WHERE singleton AND version=1") == 1 ]] || die 'Unexpected demo catalog version. Check the existing fixture before deployment.'
printf '%s\n' "$old_branch" > "$backup/old-branch.txt"
printf '%s\n' "$old_wrapper" > "$backup/old-wrapper-path.txt"
paused=false
switched=false
success=false
verify_db="sangai_verify_$(date -u +%Y%m%d%H%M%S)_$$"
cleanup() {
  status=$?
  trap - EXIT INT TERM HUP
  if [[ $success == true ]]; then exit "$status"; fi
  if [[ $success != true ]]; then
    printf '\nUpdate failed. Restoring the previous Sangai API and web pointer; database/media are not rewound.\n' >&2
    if [[ $(realpath -e "$HOME/sangai-compose") == "$config/sangai-compose" ]]; then
      ln -s "$old_wrapper" "$HOME/.sangai-restore-$$" && mv -Tf "$HOME/.sangai-restore-$$" "$HOME/sangai-compose" || printf 'Operator link recovery failed. Check old-wrapper-path.txt.\n' >&2
    fi
    if [[ $paused == true ]]; then
      new_compose stop api >/dev/null 2>&1 || true
      sudo ln -s "$old_web" "/srv/sangai/.rollback-$$" && sudo mv -Tf "/srv/sangai/.rollback-$$" /srv/sangai/web || true
    fi
    if [[ $switched == true && -z $(git -C "$repo" status --porcelain) ]]; then
      if [[ $old_branch == "$target" && $(git -C "$repo" rev-parse "$target") == "$expected" ]]; then
        git -C "$repo" switch --detach "$old_commit" || true
        git -C "$repo" update-ref "refs/heads/$target" "$old_commit" "$expected" || true
      fi
      git -C "$repo" switch "$old_branch" || true
    fi
    if [[ $paused == true ]]; then
      "$old_wrapper" up -d --force-recreate --no-deps --no-build --pull never --wait --wait-timeout 120 api || \
        printf 'ROLLBACK API RESTART FAILED. Keep the private backup and inspect Sangai logs.\n' >&2
    fi
    printf 'Retained backup/config: %s / %s\n' "$backup" "$config" >&2
  fi
  "$old_wrapper" exec -T db dropdb -U sangai --if-exists "$verify_db" >/dev/null 2>&1 || true
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP
if git -C "$repo" show-ref --verify --quiet "refs/heads/$target"; then
  git -C "$repo" switch "$target"
  git -C "$repo" merge --ff-only "$expected"
else
  git -C "$repo" switch --no-track -c "$target" "origin/$target"
fi
switched=true
[[ $(git -C "$repo" rev-parse HEAD) == "$expected" ]]
new_compose config --format json > "$config/resolved.private.json"
candidate config --format json > "$config/candidate.private.json"
python3 "$bundle/prod-ready-deploy.py" resolved "$config/resolved.private.json" no
python3 "$bundle/prod-ready-deploy.py" resolved "$config/candidate.private.json" yes
if ss -ltnH '( sport = :14100 )' | grep -q .; then die 'Candidate port 14100 is occupied.'; fi

mkdir "$backup/web"
python3 - "$bundle/web.tar.gz" "$backup/web" <<'PY'
import sys, tarfile
with tarfile.open(sys.argv[1], 'r:gz') as archive:
    archive.extractall(sys.argv[2], filter='data')
PY
sudo mkdir "$release"
sudo cp -a "$backup/web/." "$release/"
sudo chown -R root:root "$release"
sudo find "$release" -type d -exec chmod 755 {} +
sudo find "$release" -type f -exec chmod 644 {} +
sudo -u www-data test -r "$release/index.html"
printf 'Pausing only Sangai API for its final backup, restore test and upgrade.\n'
paused=true
"$old_wrapper" stop api
counts > "$backup/counts.before.tsv"
"$old_wrapper" exec -T db psql -X -U sangai -d sangai -v ON_ERROR_STOP=1 -Atc \
  "SELECT count(*) FROM generate_series(1,36) AS x(i) LEFT JOIN users u ON u.id=('10000000-0000-4000-8000-' || lpad(x.i::text,12,'0'))::uuid WHERE u.id IS NULL" > "$backup/demo-additions.expected.txt"
"$old_wrapper" exec -T db pg_dump -U sangai -d sangai -Fc --no-owner --no-acl > "$backup/database.dump"
test -s "$backup/database.dump"
"$old_wrapper" exec -T db pg_restore --list < "$backup/database.dump" > "$backup/database-contents.txt"
docker run --rm --network none -v sangai-beta_beta_media:/media:ro alpine:3.22 \
  tar -czf - -C /media . > "$backup/media.tar.gz"
gzip -t "$backup/media.tar.gz"
"$old_wrapper" exec -T db createdb -U sangai "$verify_db"
"$old_wrapper" exec -T db pg_restore -U sangai -d "$verify_db" --no-owner --no-acl --exit-on-error < "$backup/database.dump"
counts "$verify_db" > "$backup/counts.restored.tsv"
cmp "$backup/counts.before.tsv" "$backup/counts.restored.tsv"
"$old_wrapper" exec -T db dropdb -U sangai "$verify_db"
(cd "$backup" && sha256sum database.dump media.tar.gz runtime.private.json > SHA256SUMS)
printf 'PASS: database backup restored into a temporary database; primary counts match.\n'

candidate up -d --force-recreate --no-deps --no-build --pull never --wait --wait-timeout 120 api
curl --noproxy '*' -fsS --connect-timeout 10 --max-time 20 http://127.0.0.1:14100/ready > "$backup/candidate-ready.json"
python3 - "$backup/candidate-ready.json" <<'PY'
import json, sys
assert json.load(open(sys.argv[1])).get('status') == 'ready'
PY
candidate exec -T api node <<'JS'
const p = process.env;
if(p.BILLING_ENABLED !== 'false' || p.BILLING_MODE !== 'test' || p.STRIPE_SECRET_KEY || p.STRIPE_WEBHOOK_SECRET)
  throw new Error('Unexpected enabled billing configuration');
const {Pool} = require('pg');
const db = new Pool({connectionString:p.DATABASE_URL});
(async()=>{
  const m = await db.query("SELECT name FROM schema_migrations WHERE name='migrations/011_billing.sql'");
  if(m.rowCount !== 1) throw new Error('Billing migration missing');
  const chat = await db.query("SELECT name FROM schema_migrations WHERE name IN ('migrations/012_conversations.sql','migrations/013_chat_media.sql','migrations/014_voice_waveform.sql')");
  if(chat.rowCount !== 3) throw new Error('Conversation migration missing');
  const safety = await db.query("SELECT name FROM schema_migrations WHERE name IN ('migrations/015_safety_moments.sql','migrations/016_verification_indexes.sql','migrations/017_private_comment_threads.sql')");
  if(safety.rowCount !== 3) throw new Error('Safety/Moments migration missing');
  const live = await db.query("SELECT name FROM schema_migrations WHERE name IN ('migrations/018_live_updates.sql','migrations/019_message_receipts.sql')");
  if(live.rowCount !== 2) throw new Error('Live updates migration missing');
  const calls = await db.query("SELECT name FROM schema_migrations WHERE name='migrations/020_call_history.sql'");
  if(calls.rowCount !== 1) throw new Error('Call history migration missing');
  const rows = await db.query('SELECT count(*)::int AS total FROM billing_subscriptions');
  if(rows.rows[0].total !== 0) throw new Error('Unexpected existing subscriptions');
  console.log('PASS: billing and conversation migrations; test checkout disabled; no paid subscriptions.');
})().catch(()=>{console.error('Candidate schema/billing check failed.');process.exitCode=1;}).finally(()=>db.end());
JS
counts > "$backup/counts.after.tsv"
python3 - "$backup" <<'PY'
from pathlib import Path
import sys
root = Path(sys.argv[1])
def counts(name):
    return dict((key, int(value)) for key, value in (line.split("\t") for line in (root / name).read_text().splitlines()))
before, after = counts("counts.before.tsv"), counts("counts.after.tsv")
added = int((root / "demo-additions.expected.txt").read_text())
expected = dict(before, users=before["users"] + added)
if after != expected:
    raise SystemExit("Unexpected data count changes. Previous release will be restored.")
print(f"PASS: existing content counts preserved; {added} missing fictional demo accounts added.")
PY

new_compose up -d --force-recreate --no-deps --no-build --pull never --wait --wait-timeout 120 api
docker inspect sangai-beta-api-1 > "$config/api-runtime.private.json"
python3 "$bundle/prod-ready-deploy.py" runtime "$config/compose.private.json" "$config/api-runtime.private.json"
sudo ln -s "$release" "/srv/sangai/.activate-$$"
sudo mv -Tf "/srv/sangai/.activate-$$" /srv/sangai/web
python3 "$bundle/prod-ready-deploy.py" https "$release" "$backup"
sudo nginx -t
docker ps -a --format '{{.ID}} {{.Names}} {{.Image}}' | awk '$2 !~ /^sangai-beta-/' | sort > "$backup/other-containers.after"
sudo find /etc/nginx/sites-available -maxdepth 1 -type f -exec sha256sum {} + | sort > "$backup/nginx.after"
cmp "$backup/other-containers.before" "$backup/other-containers.after"
cmp "$backup/nginx.before" "$backup/nginx.after"
ln -s "$config/sangai-compose" "$HOME/.sangai-compose-$$"
mv -Tf "$HOME/.sangai-compose-$$" "$HOME/sangai-compose"
success=true
new_compose ps
printf '\nSANGAI CHAT AND CAMERA UPDATE VERIFIED (BILLING DISABLED)\nSource: %s\nWeb release: %s\nBackup: %s\nPrivate configuration: %s\n' \
  "$expected" "$release" "$backup" "$config"
printf 'Operator command: ~/sangai-compose ps\nNo DNS, Nginx, Parlez or LifeOS changes were made.\n'
