# Trader snapshot Worker

Deploy `snapshot-worker.mjs` as a Cloudflare Worker. Configure `GITHUB_REPO` (owner/repository), `GITHUB_BRANCH` (a branch to which the token may write), and `ALLOWED_ORIGIN` (the exact HTTPS site origin). Set `GITHUB_TOKEN` and `GM_UPLOAD_KEY` as Worker secrets, never as site files. The GitHub token needs repository contents read/write access. The GM key should be a long random secret distinct from the GitHub token.

In StalkerWeb Settings, enter the Worker's HTTPS `/snapshot` URL and enter the GM upload key for the current browser session. Export downloads a local copy first, then attempts the upload. The latest pointer is advanced only after the immutable snapshot file is saved. A conflict or outage is shown in the trader panel; the local download remains available. Filenames have minute precision, so a second export by the same GM within a minute is rejected instead of overwriting the first snapshot.

The Worker accepts browser calls only from `ALLOWED_ORIGIN`. Treat the GM key as a write credential and rotate it if shared or compromised. No Worker is deployed or credentials configured by this repository.
