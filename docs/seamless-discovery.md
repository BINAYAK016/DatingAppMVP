# Seamless discovery testing release

Cards advance when their exit animation finishes. Up to eight choices are saved in order in the background. Native dragging, rotation, return springs and card exits use Gesture Handler and Reanimated on the UI thread. The browser uses a separate lightweight responder.

## Correctness and failure behavior

- The API still decides reciprocal eligibility, privacy, matches and allowances.
- Each choice gets one UUID. A timeout, network failure, 429 or 5xx pauses saving. Retry sends the same UUID, so a lost response cannot consume an allowance twice.
- A definitive rejection restores unconfirmed cards and refreshes eligibility.
- Matches appear only after their server receipt. Undo waits for outstanding choices.
- Account/server/session changes discard unsent choices and ignore late replies. Old choices cannot replay using a new account's credentials.
- The queue is in memory. Reconnect and retry if the waiting-to-sync message appears before leaving. After a process restart, the app reads saved choices from the server and may show an unconfirmed card again.
- Quiet discovery-only refills warm the next eligible cards. Pending choices are excluded from refills and full-state refreshes. The complete next card is mounted underneath to prepare its photo. Data Saver and reduced motion skip that extra image.
- Vertical scrolling remains available on short screens and with enlarged text. Upward Super Like remains available when the card fits.

## Welcome animation

Two paper cranes fly in on a single 1.52-second clock, fold their wings and settle into the original logo. Native animation drives only opacity and transforms. Login and signup stay interactive throughout. Reduced motion renders the static logo, and backgrounding ends the flight. The three transparent layers are reproducible with `node scripts/render-welcome-crane.cjs` after installing the API dependencies.

## Expanded synthetic catalog

The photographic catalog contains 36 fictional adults, 12 per selector group. The original six identities remain, with thirty more distinct AI portraits and optimized thumbnails. The legacy thirty-person QA fixture remains supported.

`DEMO_CATALOG=portraits` adds missing identities at startup without resetting existing edits, messages, matches, media or ordinary accounts. A normal account occupying a demo UUID causes a safe failure. Ordinary discovery excludes demos. Shared demo activity remains shared and preferences still apply, so one account will not necessarily see all 35 other profiles.

Portrait prompts, input hashes and exported JPEG hashes are in `apps/mobile/assets/portraits/provenance-dec16.json`. The built-in image generation tool created entirely fictional adults. The app labels synthetic portraits.

## Local preview

The isolated `sangai-chat` Docker API is at `http://127.0.0.1:4510` and the web preview is `http://127.0.0.1:8083`. This test fixture uses synthetic credentials and local Mailpit, with push and AWS face comparison disabled.

## EC2 publication

Run as `ubuntu` on the existing replacement VM with the full tested commit supplied with the APK.

```bash
cd ~/DatingAppMVP
git fetch origin refs/heads/feat/chat-camera:refs/remotes/origin/feat/chat-camera
SANGAI_RELEASE_COMMIT=FULL_TESTED_COMMIT
git show "$SANGAI_RELEASE_COMMIT:ops/publish-chat-from-github.sh" > ~/publish-sangai-swipes.sh
bash ~/publish-sangai-swipes.sh "$SANGAI_RELEASE_COMMIT"
```

The helper builds API/web sequentially in resource-limited Docker containers, then activates the verified bundle. No host Node/npm installation is needed. It stops on unexpected history or a changed GitHub branch head.

Publication preserves private auth, SMTP, database and media configuration. It takes a database/media backup, verifies the database backup by restoring a temporary database, checks additive migrations and primary content counts, swaps the web release symlink and restarts Sangai's API. The only expected account count change is the number of missing identities needed for the 36-profile synthetic catalog. Other Nginx sites and Docker applications are checked for unchanged configuration/containers.

Billing remains disabled by this beta helper. Existing Rekognition settings are preserved. Automatic face comparison still requires the operator's separately configured consent-based provider. Existing public admin-route restrictions remain.

A failed activation restores the old API and web pointer. It does not rewind database/media. Retain printed backup and rollback paths. Avoid `docker compose down -v`.

After publication, check `~/sangai-compose ps`, `curl -fsS https://sangaidev.duckdns.org/ready` and demo group counts. Test the ARM64 APK on a phone with that hostname. Signature and bundle checks do not replace physical-device gesture/performance testing.
