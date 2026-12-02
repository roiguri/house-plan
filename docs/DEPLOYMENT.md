# Deployment

How House Plan goes from this repo to a self-hosted server. Placeholders in angle brackets
(`‹app-host›`, `‹domain›`, `‹deploy-dir›`) stand for values that live on the server, in the
server's own notes, or in a password manager — never in this repo.

## Overview

```
push to main ──► GitHub Actions (.github/workflows/image.yml)
                   └─ builds the Dockerfile, pushes ghcr.io/‹owner›/‹repo›:main and :sha-<7>
server ──► pulls a tag ──► docker compose up ──► health check ──► (rollback if unhealthy)
```

- **Images are built only in CI.** The server never builds; it pulls a tag from GHCR.
- **The server's data is the source of truth.** Local development uses its own throwaway data.
- **No authentication.** The app must only be reachable on the home network or a private VPN
  (e.g. Tailscale). Never publish it to the internet without adding auth first.

## The image

Built by `.github/workflows/image.yml` on every push to `main` that changes runtime/build
files (docs, Markdown, tests, and lint/test configs are skipped via `paths-ignore`), and on
manual `workflow_dispatch`, for `linux/amd64`, with the GitHub Actions build cache.

| Tag | Meaning |
|---|---|
| `:main` | latest build of `main` |
| `:sha-<7 chars>` | an exact commit — use for pinning and rollback |

The package is private (it inherits the repo's visibility). The server needs a GitHub token
with `read:packages` to pull it (`docker login ghcr.io`), stored on the server only.

What the image contains (multi-stage `Dockerfile`, `node:22-slim`):

- one Node process that serves the API **and** the built web app on port **3001**
- runs as the non-root `node` user, **uid/gid 1000**
- baked defaults: `HOST=0.0.0.0`, `PORT=3001`, `DATA_DIR=/app/data`,
  `WEB_DIST_DIR=/app/apps/web/dist`, `NODE_ENV=production`
- a Docker `HEALTHCHECK` on `GET /api/health` (returns `200 {"status":"ok"}`; needs no API keys)
- `.dockerignore` keeps `.env`, `data/`, `.git` and `node_modules` out of the image — no
  secrets or user data are ever published

Measured: ~270 MB image, ~35 MB RAM idle. A 512 MB memory limit is plenty.

## Server setup (once)

1. A Docker host on the home network.
2. A deploy directory `‹deploy-dir›` containing:
   - `compose.yml` (example below)
   - `app.env` — environment (below), readable only by the deploy user
   - `data/` — owned by **uid 1000**, holds the database and uploads
3. A reverse proxy in front of port 3001 with a **valid HTTPS certificate** for `‹domain›`
   (required: the web app is a PWA and phones only install it / run its service worker over
   HTTPS). Raise the proxy's request-body limit to **at least 100 MB** — photo and 3D-model
   uploads are larger than typical defaults.

Example `compose.yml`:

```yaml
services:
  app:
    image: ghcr.io/‹owner›/‹repo›${REF:-:main}
    restart: unless-stopped
    env_file: app.env
    ports:
      - "3001:3001"
    volumes:
      - ./data:/app/data
    mem_limit: 512m
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:3001/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 10s
```

(The repo's root `docker-compose.yml` is a *build-locally* starter; production uses the
pulled image as above.)

### Environment (`app.env`)

Only API keys are needed — everything else is baked into the image.

| Variable | Required | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | optional | AI item generation from photos. The app runs fully without it. |
| `GEMINI_MODEL`, `GEMINI_IMAGE_MODEL` | optional | override the default Gemini models |
| `IMAGE_TO_3D_PROVIDER`, `FAL_KEY`, `TRIPO_API_KEY`, `MESHY_API_KEY` | optional | image-to-3D providers (unused by default) |
| `HOUSE_PLAN_AI_MOCK` | **never in production** | test-only mock switch |

Put key values in `app.env` on the server directly. Never commit them, paste them into
chats or issues, or bake them into the image.

## Data

`/app/data` (the mounted `data/` directory) holds everything stateful:

```
data/
  db/house-plan.sqlite        SQLite database (+ -wal / -shm files while running)
  assets/…                    uploaded photos, blueprints (PDF), 3D models (GLB)
```

The server creates `db/` and `assets/` on first start if they are missing.

- **Backups:** back up the whole `data/` directory. For a consistent database copy while the
  app runs, use SQLite's online backup (`sqlite3 data/db/house-plan.sqlite ".backup ‹file›"`)
  rather than copying the file directly; or stop the container first.
- **Concurrent clients are safe:** saves use optimistic concurrency — a client saving an
  outdated copy gets `409 conflict` and is asked to reload instead of overwriting. Laptop,
  phone and scripted API clients can share one server.

## Deploying a new version

1. Merge to `main` → wait for the **Build image** workflow to go green.
2. On the server, in `‹deploy-dir›`:
   ```sh
   docker compose pull && docker compose up -d     # deploys :main
   REF=:sha-abc1234 docker compose up -d            # deploys an exact commit
   ```
3. Check health: `docker compose ps` shows `healthy`, and `https://‹domain›/api/health`
   returns `200`.

**Before deploying a change to the data schema,** take a database backup — a newer image may
migrate data that an older image can't read back.

**Rollback:** redeploy the previous `:sha-<7>` tag (and restore the pre-deploy database backup
if the new version migrated data).

## First-time migration (local → server)

1. Stop the local app (`npm run dev`) so the database is closed cleanly (the `-wal`/`-shm`
   files are folded back or left consistent).
2. Archive the local data directory, including WAL files and assets:
   ```sh
   tar czf house-plan-data.tgz -C ‹repo› data
   sha256sum house-plan-data.tgz
   ```
3. Copy it to the server, extract into `‹deploy-dir›/data`, `chown -R 1000:1000 data`,
   verify the checksum, deploy, and check `/api/health` plus the project list in the UI.
4. From then on, the server is canonical. Locally, run with a separate data directory
   (`DATA_DIR=./data-dev npm run dev`) so experiments never touch real data.

## Development & release flow

```
feature branch (off dev) ──► PR to dev (review & merge)
                                │
                                ▼ (batch of approved changes)
                         PR dev ──► main ──► CI builds GHCR image ──► manual server pull
```

- **Feature work:** Branch off `dev`, verify with `npm run check`, and open a PR against `dev`
  for review.
- **Releases:** Merge `dev` → `main` in batches via PR (keeping `dev` intact). Only pushes to
  `main` that touch runtime/build files trigger a GHCR build; docs-only or test-only commits
  are skipped automatically via `paths-ignore`.
- **Backlog:** Track features and bugs in GitHub Issues (without phase numbers).

## Local development

Unchanged: `npm run dev` (Vite web + tsx-watched server). `.env` in the repo root configures
the local server and is git-ignored. Point `DATA_DIR` at throwaway data once the server is
canonical.
