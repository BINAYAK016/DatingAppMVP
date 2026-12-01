# First subscription update on the migrated EC2 beta

This is the operator-run upgrade from `feat/ui-reform` at `e757ce8` to a verified
`prod-ready` commit. The host is currently `3.27.35.7`, with Nginx serving
`sangaidev.duckdns.org`. It also hosts Parlez and LifeOS. Do not use a global Docker
restart, `docker compose down -v`, prune, or replace the Nginx configuration.

The deployment bundle contains a compressed API image, the same-origin web export,
checksums, provenance and the two `ops/*prod-ready*` helpers. Build the image from
the exact clean commit with its `org.opencontainers.image.revision` label. The
bundle contains no database, media, `.env`, SMTP password or Stripe credentials.
Build on the local x86_64 host to avoid compiling on the shared 2 GiB VM.

## Run the prepared bundle

Upload its files into a new private directory under `/home/ubuntu/sangai-update-*`.
As `ubuntu`, run this on EC2, substituting the actual release SHA and directory:

```bash
bash /home/ubuntu/sangai-update-RELEASE/deploy-prod-ready.sh \
  FULL_40_CHARACTER_COMMIT /home/ubuntu/sangai-update-RELEASE
```

The helper requires the existing clean `feat/ui-reform` checkout, running Sangai
services, the migration-era `~/sangai-compose` link, x86_64 Linux, Docker Compose
with `!override` support, passwordless sudo and at least 5 GB free. It refuses an
active billing installation. It fetches `origin/prod-ready` and checks that it
matches the bundle exactly before switching source branches. Reruns after a
successful deployment require a subsequent upgrade procedure; this is a guarded
first upgrade, not a generic unattended deployment tool.

There is a short **Sangai maintenance window** while the API is stopped. The
database remains running. A final logical dump is restored into a temporary
database, and the five primary table counts are compared. The temporary database
is then dropped. Media is archived read-only; it is never replaced during upgrade.
The candidate API on `127.0.0.1:14100` applies additive migration 011. The script
compares existing counts, then activates the API on `127.0.0.1:4100` and atomically
switches the web symlink. No external SMTP or push test is sent.

Success is printed as `SANGAI PROD-READY UPDATE VERIFIED (BILLING DISABLED)`.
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
