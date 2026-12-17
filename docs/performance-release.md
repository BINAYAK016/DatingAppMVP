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

## Optional public asset compression

The publisher leaves Nginx alone. If the JavaScript entry is already compressed, no action is needed. Otherwise apply only the [static directives](../ops/nginx-sangai-static.conf.example) in the Sangai `location ^~ /_expo/static/` block, preserving existing headers and file checks. Verify with `sudo nginx -t` before reloading Nginx and confirm `Content-Encoding: gzip` with a request advertising gzip. Do not extend this snippet to API or private media paths.
