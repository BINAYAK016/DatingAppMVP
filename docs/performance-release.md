# Performance release

This release updates the API and Expo web export together. The target is the existing Sangai demo beta, with portrait demos and billing disabled. The web-only camera script cannot publish these API changes.

## Local test server

In Windows PowerShell at the repository root, start Docker Desktop, then run the following. The isolated QA project uses its own persistent database and media volumes, local Mailpit and disabled push.

```powershell
git switch feat/performance-optimization
npm.cmd ci
npm.cmd run setup
$env:SANGAI_TEST_CATALOG = "portraits"
docker compose -p sangai-chat -f tests/compose.ui.yaml up -d --build --wait
if ($LASTEXITCODE) { throw "Local QA services did not start" }
npm.cmd run web:build
if ($LASTEXITCODE) { throw "Web export failed" }
$env:SANGAI_PREVIEW_API = "http://127.0.0.1:4510"
$env:SANGAI_PREVIEW_PORT = "8083"
npm.cmd run web:preview
```

The preview reads `apps/mobile/dist` on each request. When it is already running, omit the last command and refresh [the local app](http://127.0.0.1:8083). Keep the preview terminal open. To publish the checked-out source for the EC2 build, run `git push -u origin feat/performance-optimization` and copy `git rev-parse HEAD` in a separate terminal.

## Existing EC2 beta

Use the ubuntu account on the migrated Nginx host. Keep at least 10 GB free on the root filesystem for the guarded Docker build. The build uses a temporary worktree and a resource-limited BuildKit worker. A successful build releases its own temporary checkout and builder while preserving the release bundle and rollback data. No global prune is required. Activation briefly pauses the Sangai API for a backup, test restore, service switch and HTTPS checks. Existing live billing is outside the scope of this beta script.

```bash
(
  set -euo pipefail
  cd ~/DatingAppMVP
  branch=feat/performance-optimization
  expected=REPLACE_WITH_THE_LOCAL_40_CHARACTER_COMMIT
  git fetch origin "refs/heads/$branch:refs/remotes/origin/$branch"
  test "$(git rev-parse "origin/$branch")" = "$expected"
  helper=$(mktemp "$HOME/.sangai-performance.XXXXXX")
  trap 'rm -f -- "$helper"' EXIT
  git show "$expected:ops/publish-chat-from-github.sh" > "$helper"
  bash "$helper" "$expected"
  test "$(git rev-parse HEAD)" = "$expected"
  ~/sangai-compose ps
  curl -fsS --max-time 20 https://sangaidev.duckdns.org/ready
)
```

If a check fails, retain the logs and private backups on the host. Do not paste secrets or private JSON into a support chat. The rollback restores the previous API and web pointer without rewinding user writes.

## Building off the EC2 host

The manual [performance release workflow](../.github/workflows/performance-release.yml) runs the existing checks and builds the Linux API image and Expo web files on a GitHub runner. It accepts only `feat/performance-optimization`. Leave **deploy** unchecked to create a two-day artifact without activating anything. The workflow must be present on the default branch for manual dispatch from the Actions tab.

Before opting into activation, protect the `sangai-beta` GitHub environment with reviewer and branch restrictions. Configure `SANGAI_DEPLOY_KEY` and `SANGAI_KNOWN_HOSTS` there using a dedicated deploy key and an independently verified host key for `sangaidev.duckdns.org`. SSH access from the runner must already be allowed. Keep SSH private if using the manual EC2 build above. Activation checks the bundle, fetches the precise revision and invokes the same guarded upgrade. It requires more than 5 GB free after transfer. The two deployment paths are alternatives.

## Enabling live updates and compression on Nginx

Both publishing paths leave Nginx unchanged. The app can run with HTTP polling alone. After activating the API and web release, preview the [Sangai site change](../ops/performance-nginx.py) on the migrated VM. Review the diff before running the second command.

```bash
cd ~/DatingAppMVP
sudo python3 ops/performance-nginx.py
sudo python3 ops/performance-nginx.py --apply
```

The helper adds an exact WebSocket proxy at `/v1/live` and enables [gzip](../ops/nginx-sangai-static.conf.example) only for public Expo bundles. It saves a private site backup, tests the configuration, reloads Nginx and checks local HTTPS readiness. Failure restores the previous file if the candidate is still in place. If the site already defines a different live route or conflicting compression rules, review those manually.

Check the signed-in browser's Network panel for a 101 response on `/v1/live` and gzip on a fresh JavaScript request. Never copy session cookies, ticket values or WebSocket frames into a support ticket. The admin System health view reports live connection counts, API memory, cumulative CPU time, pool pressure and database lock waits. These are per-instance readings.

## Runtime behavior

- Web screens load on demand. The swipe deck retains up to three keyed cards. Data Saver and 2G use one. Reduced motion, 3G or a recently slow portrait request limit it to two. Private avatar variants remain behind the normal access check and use bounded process memory.
- Migration 018 sends invalidations after commits. One API pool connection listens for them. Clients redeem a short-lived single-use ticket in the first socket frame. Chat delivery and mutations still use authenticated HTTP. The socket carries refresh signals and permitted typing status.
- A quiet connection still reconciles state every minute and an open conversation every 24 seconds. Without a socket the client checks state every 12 seconds and uses the existing chat long poll. Backgrounding closes sockets. Resume refreshes state. Conditional reads can return a small unchanged response or only changed chat rows. Shared content and time-sensitive items are rechecked. Restart, expired tokens or invalid deltas fall back to full reads.
- Typing and immediate conversation wakeups are process-local. Keep a single API instance for immediate delivery. Multiple workers require a shared conversation signal channel for the same latency.
