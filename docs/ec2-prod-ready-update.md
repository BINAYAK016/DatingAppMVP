# December UI update on the migrated EC2 beta

This operator-run update targets `UI_changes_dec152026`. Supported clean starting
points are `feat/ui-reform` at `e757ce8`, `prod-ready` at `1d0d4be` or `UI-polished`
at `7b41518`. Confirm the VM's current public address in EC2. Nginx serves
`sangaidev.duckdns.org`. It also hosts Parlez and LifeOS. Do not use a global Docker
restart, `docker compose down -v`, prune, or replace the Nginx configuration.

The deployment bundle contains a compressed API image, the same-origin web export,
checksums, provenance and the two `ops/*prod-ready*` helpers. Build the image from
the exact clean commit with its `org.opencontainers.image.revision` label. The
bundle contains no database, media, `.env`, SMTP password or Stripe credentials.
The server build below limits CPU and memory for the shared 2 GiB host.

## Publish the test branch and build from GitHub

After reviewing the signed phone build, publish the exact local branch from PowerShell in the repository.

```powershell
git push -u origin UI_changes_dec152026
git rev-parse UI_changes_dec152026
```

Run the following as `ubuntu` on EC2. Paste the full commit printed above when prompted. This stage builds only. Keep the live checkout on its existing branch until activation.

```bash
(
  set -eu
  cd "$HOME/DatingAppMVP"
  ref=UI_changes_dec152026
  git fetch origin "refs/heads/$ref:refs/remotes/origin/$ref"
  commit=$(git rev-parse "origin/$ref")
  echo "Fetched $commit"
  read -rp 'Paste the local release SHA ' approved
  [[ "$commit" = "$approved" ]] || { echo 'Revision mismatch. Stopping.'; exit 1; }
  helper=$(mktemp "$HOME/build-sangai-dec15.XXXXXX")
  git show "$commit:ops/build-prod-ready-ec2.sh" > "$helper"
  bash "$helper" "$commit"
)
```

The helper accepts only the known beta wrapper locations. Stop if the server differs from the expected installation. The existing database stays in legacy mode, which keeps the previous demo data. The UI limits the chooser to six. A fresh six-person database is for isolated testing only.

## What runs on the server

When an operator chooses to compile on EC2, `ops/build-prod-ready-ec2.sh` uses a
detached, clean worktree under `~/sangai-source-builds/` and Docker. No host Node/npm
installation or `.env` copy into the build is needed. The existing checkout,
API, database and web release remain active throughout the build.

Fetch `UI_changes_dec152026`, extract that revision's build helper using `git show` into a
file outside the live checkout, then run it as `ubuntu` with the full fetched
commit. It requires Docker Buildx, at least 10 GB free disk, 700 MiB available RAM
and 1 GiB free swap, plus the same migrated-server/source guards as activation.
It creates a dedicated BuildKit builder with one concurrent build step, 768 MiB
RAM, 1536 MiB total RAM plus swap, and 0.75 CPU. The builder is stopped before a
sequential Node container installs the locked web dependencies, typechecks, lints
and exports with one Metro worker, under the same resource limits. A build can
still slow the shared host or fail within its limits; a build failure leaves the
current app deployment in place. Stop at the error and share the failing step.

Successful builds print `GITHUB SOURCE BUILD VERIFIED — NOT ACTIVATED` and the
exact activation command for the bundle built on that VM. Run that command for
the backup/restore/upgrade procedure below. No laptop file transfer is required.
The helper retains its own stopped builder, cache and source worktree for diagnosis;
it does not prune Docker or remove any other application's resources.

Resource-control references: [Docker container builder options](https://docs.docker.com/build/builders/drivers/docker-container/)
and [BuildKit parallelism](https://docs.docker.com/build/buildkit/configure/).

## Run the prepared bundle

During a short maintenance window, run the exact command printed by the verified build. It uses this format with the release SHA and bundle directory already filled in.

```bash
bash /home/ubuntu/sangai-source-builds/BUILD_ID/bundle/deploy-prod-ready.sh \
  FULL_40_CHARACTER_COMMIT /home/ubuntu/sangai-source-builds/BUILD_ID/bundle
```

The helper requires the supported clean starting checkout, running Sangai
services, the migration or previous upgrade `~/sangai-compose` link, x86_64 Linux, Docker Compose
with `!override` support, passwordless sudo and at least 5 GB free. It refuses an
active billing installation. It fetches `origin/UI_changes_dec152026` and checks that it
matches the bundle exactly before switching source branches. Reruns after a
successful deployment require a subsequent upgrade procedure; this is a guarded
one-time beta update.

There is a short **Sangai maintenance window** while the API is stopped. The
database remains running. A final logical dump is restored into a temporary
database, and the five primary table counts are compared. The temporary database
is then dropped. Media is archived read-only; it is never replaced during upgrade.
The candidate API on `127.0.0.1:14100` applies pending migrations including 011 and 012. The match count uses rows in `connections` with state `matched`. The script
compares existing counts, then activates the API on `127.0.0.1:4100` and atomically
switches the web symlink. No external SMTP or push test is sent.

Success is printed as `SANGAI DECEMBER UI UPDATE VERIFIED (BILLING DISABLED)`.
The output identifies the actual commit, web release, private configuration and
backup directory. `~/sangai-compose` then selects the new pinned image/settings;
use that wrapper for server operations. Plain `docker compose` may resolve
different settings. Keep the backup and rollback image.

## Verify from Windows

```powershell
Resolve-DnsName sangaidev.duckdns.org -Type A
curl.exe -fsS --connect-timeout 10 --max-time 20 https://sangaidev.duckdns.org/ready
curl.exe -fsS --connect-timeout 10 --max-time 20 https://sangaidev.duckdns.org/sangai-release.json
```

The DNS A record should be the VM's current public IPv4. A changed IP does not
require hardcoding it into the app when the hostname remains the same. The public
release JSON contains only source provenance and static asset hashes. Refresh the
browser, enter a synthetic demo account, check Free/Plus/Premium prices, and confirm
the own-account entry is still available. Do not submit real card details.

## Failure and payments

On failure the helper attempts to restore the previous source branch, API image
and web pointer. It never automatically restores an old database snapshot over
new writes. Read any rollback failure before retrying; share the failing step,
not private config or container environment dumps. Private backups are under
`~/sangai-backups/prod-ready-*`; configuration is under `~/.config/sangai/prod-ready-*`.

This release deliberately deploys with `BILLING_ENABLED=false`, test mode, empty
Stripe keys and native checkout disabled. Existing account/SMTP/demo settings are
preserved. Users can inspect the plans but cannot buy them. Configuring and
verifying Stripe sandbox checkout/webhook delivery is a separate required step
before enabling payments; follow [the subscription guide](subscription-proposal.md).
