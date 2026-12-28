# Releasing Drift

**To put out a new Drift:** this repo > **Actions > Release > Run workflow**. Leave the version blank for the next number. It builds a signed
Windows installer on GitHub's own machine and publishes a release with `Drift-Setup.exe`, its `.sig` and `latest.json`.

The download link never changes: https://github.com/TallTeezSteez/drift/releases/latest/download/Drift-Setup.exe

An installed Drift reads `latest.json` from the newest release (`src-tauri/src/updates.rs`), and only accepts an update signed with the key
whose public half was built into it. With "Look for updates by itself" on (the default) it checks 30 s after it starts and every 6 hours.

Versions are set at build time, so the 0.1.x in the repo only shows in local builds. Local builds have no real update key, so their
"Check for updates" fails; that's expected.

## One-time setup

1. In PowerShell: `npx tauri signer generate -w $HOME\.tauri\drift.key`, and pick a password. Keep the key file and password in a password
   manager, never in the repo. Losing them means people have to install by hand once.
2. Repo > **Settings > Secrets and variables > Actions > New repository secret**, three times:
   - `TAURI_SIGNING_PRIVATE_KEY`: what's in `drift.key`
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: the password
   - `DRIFT_PUBKEY`: what's in `drift.key.pub`

Making your own version? Use your own key, and change the address in `src-tauri/src/updates.rs` and `src-tauri/tauri.conf.json` to your repo.

Windows only for now. On a Mac, `npm run dist` builds the app locally.
