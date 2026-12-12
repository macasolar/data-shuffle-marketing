# Deploy: Data-Shuffle marketing platform

Deploys the platform to the Compute Engine VM that already runs repcom, in Docker, the same way repcom
does (pattern in `~/git/data-shuffle/repcom/deploy`). GitHub Actions builds the images, pushes them to the
private GHCR and asks the VM, over a restricted SSH key, to run `deploy.sh`. All images of a deploy carry the
same commit SHA as their tag.

```
Internet ──443──> host nginx (TLS, rate limit)          VM
                      │ 127.0.0.1:8320 (WEB_PORT)
                      ▼
               front (nginx: SPA, /api proxy) ──> back:3001 ──> Postgres (cloudclusters, external)
                                                  worker ─────> Postgres (same credentials)
                                                  renderer ───> Postgres, Chromium
```

> **Since 2026-12-12 the VM's TLS proxy is stenmur, not host nginx.** stenmur (in `/opt/stenmur`, console at
> `https://stenmur.data-shuffle.com` behind its access gate) runs nginx in a container on 80/443 for every site on
> the VM and reaches the apps through the Docker bridge, so `front` is also published on `172.17.0.1:8320`.
> Site settings (26 MB uploads, rate limit, certificate) live in stenmur's console; `nginx-site.conf` and the
> certbot steps below are kept for a fallback to host nginx (`docker compose stop nginx stenmur` in
> `/opt/stenmur`, then `systemctl start nginx`). The certificates are certbot copies that stenmur does not renew:
> move each site to a managed certificate before they expire (first one: 2027-01-13).

Only `front` is published, only on the VM's loopback and the Docker bridge (`172.17.0.1`). `back`, `worker` and `renderer` are reachable only inside
the compose network. No database runs on the VM; its credentials live in `/opt/dsm/back.env` (root-only), never
in an image.

## Files

| File | What it is |
|---|---|
| `platform/deploy/cloud/compose.yml` | The stack (`back`, `worker`, `renderer`, `front`); registry and commit tag come from `/opt/dsm/.env` |
| `platform/deploy/cloud/deploy.sh` | The only command the CI key can run: `deploy <sha>` |
| `platform/deploy/cloud/nginx-site.conf` | Host nginx site for `dsm.data-shuffle.com`: TLS, rate limit, 22 MB uploads, client IP for the login limit |
| `.github/workflows/platform.yml` | Typecheck, lint, test and build of `platform/back/` and `platform/front/` on every push and PR |
| `.github/workflows/platform-deploy.yml` | Manual only: build and push the images of a green commit, then deploy |
| `docker-compose.yml` (repo root) | Local stack with the same services, built from the folders |
| `docker-compose.dev.yml` (repo root) | Local Postgres for development and tests |

## How a deploy works

- **Automatic:** every push to `main` that touches `platform/`, `marketing/brand/` or the platform workflows runs
  Platform CI; when it passes, Platform deploy starts for that same commit.
- **Manual:** Actions → Platform deploy → Run workflow on `main` (or `gh workflow run platform-deploy.yml --ref main`).

1. Only a commit whose `platform.yml` run passed is deployed.
2. Builds `ghcr.io/macasolar/data-shuffle-marketing-back:<sha>` (also used by `worker`),
   `data-shuffle-marketing-renderer:<sha>` and `data-shuffle-marketing-front:<sha>`, and pushes them.
3. SSHes to the VM and sends `deploy <sha>`. `deploy.sh` writes the tags to `/opt/dsm/.env`, pulls, runs
   `docker compose up -d`, waits for `/api/health` through `front`, rolls back to the previous tags on failure,
   and removes this app's older images (never other projects' images).

Migrations must stay additive, so the previous back still runs on the newer schema after a rollback.

---

# Your part, step by step

Steps marked **(once)** are only for the first deploy. Repo: `macasolar/data-shuffle-marketing`.
Paths like `platform/deploy/cloud/...` are relative to the repo root.

## 1. GitHub: production environment secrets (once)

Settings → Environments → New environment `production`, with these secrets. Names allow no hyphens, so they
use underscores with the `MARKETING_` prefix:

- `MARKETING_DEPLOY_SSH_KEY`: a private key made only for this, on your machine:
  `ssh-keygen -t ed25519 -N '' -C dsm-deploy-ci -f ~/.ssh/dsm-deploy-ci`, then paste the private file
  `~/.ssh/dsm-deploy-ci`.
- `MARKETING_DEPLOY_HOST`: the VM's external IP or DNS name, exactly as used in the next secret.
- `MARKETING_DEPLOY_KNOWN_HOSTS`: the VM's host key line, taken **on the VM** (step 3.7), not from a network scan.

Optional: Deployment branches → only `main`; Required reviewers → you, to approve each deploy.
The workflow pushes images with its own `GITHUB_TOKEN`. New GHCR packages are private: keep them so.

## 2. The VM (once)

Same VM as repcom is fine: everything here is named `dsm` (and `repcom` stays untouched). Docker with the compose
plugin and the host nginx are already there.

1. **Deploy user**, not in the `docker` group:
   ```sh
   sudo adduser --disabled-password --gecos '' dsm-deploy
   sudo install -d -m 700 -o dsm-deploy -g dsm-deploy /home/dsm-deploy/.ssh
   ```
   `/home/dsm-deploy/.ssh/authorized_keys`, one line (the content of `~/.ssh/dsm-deploy-ci.pub`), owned by
   `dsm-deploy`, mode 600:
   ```
   restrict,command="sudo /opt/dsm/deploy.sh" ssh-ed25519 AAAA… dsm-deploy-ci
   ```
2. **Sudoers**, `sudo visudo -f /etc/sudoers.d/dsm-deploy`:
   ```
   Defaults!/opt/dsm/deploy.sh env_keep += "SSH_ORIGINAL_COMMAND"
   dsm-deploy ALL=(root) NOPASSWD: /opt/dsm/deploy.sh
   ```
3. **Files**, root-owned (copy the repo's `platform/deploy/cloud/` to the VM first, e.g. `gcloud compute scp`):
   ```sh
   sudo install -d -m 755 /opt/dsm
   sudo install -m 755 cloud/deploy.sh   /opt/dsm/deploy.sh
   sudo install -m 644 cloud/compose.yml /opt/dsm/compose.yml
   printf 'REGISTRY=ghcr.io/macasolar\nWEB_PORT=8320\n' | sudo tee /opt/dsm/.env
   # Files uploaded in the presence guide; uid 1000 is the image's node user.
   sudo install -d -m 700 -o 1000 -g 1000 /opt/dsm/uploads
   # Until the real GCS key exists: an empty placeholder, or Docker creates a directory at that path.
   sudo install -m 444 /dev/null /opt/dsm/gcs-writer.json
   ```
   Port 8320 taken? Pick another and use it in `WEB_PORT` and in the nginx site too.
   Copy `deploy.sh` and `compose.yml` again whenever they change here (the CI key cannot copy files).
4. **Secrets file** `/opt/dsm/back.env`, root-only:
   ```sh
   sudo install -m 600 /dev/null /opt/dsm/back.env && sudo nano /opt/dsm/back.env
   ```
   Variables (names and sources are in `docs/PLATFORM-PLAN.md`, "Secrets and configuration"):
   - `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`: this app's own production database on the same
     cloudclusters server (`ds-marketing`, user `dsm-user`), never repcom's `edictos` and never the `*DEV` values.
   - `KB_MCP_URL`, `KB_API_KEY`: the platform's knowledge base endpoint and its own `kb_` key.
   - `GEMINI_API_KEY`: the Gemini key, with paid billing on.
   - `JWT_SECRET`, `TOKEN_KEY`: new, `openssl rand -base64 32` each.
   - `GCS_BUCKET`, `GOOGLE_APPLICATION_CREDENTIALS`: bucket name and the path to the write-only service account file.
   - `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`: first portal user, used once by the seed command.
   - `PUBLIC_URL`: `https://dsm.data-shuffle.com` (the Metricool OAuth redirect is built from it).
   - `GITHUB_TOKEN_DATA_SHUFFLE`: fine-grained token on the website repo only (contents and pull requests
     read and write, checks read), for the site connector.
   - `PAGESPEED_API_KEY`: optional, for the presence audit.
   The added names and their sources are in `docs/PLATFORM-BUILD.md`, "Secrets and configuration added".
   Note: `compose.yml` mounts no files, so the GCS service account file is not visible inside the
   containers yet; see `docs/PLATFORM-STATUS.md`.

   **Renderer file** `/opt/dsm/renderer.env`, root-only, same way (`sudo install -m 600 /dev/null /opt/dsm/renderer.env`).
   The renderer runs Chromium on model-written copy, so it gets only what a render needs, copied from `back.env`:
   `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` (its jobs come from the queue in Postgres),
   `GCS_BUCKET` (uploads), `GEMINI_API_KEY` (posts with an `imagePrompt` are generated in the render step).
   Never `JWT_SECRET`, `TOKEN_KEY`, `KB_*`, `GITHUB_TOKEN_*` or `SEED_*`. For the local stack the same list goes
   in `platform/back/renderer.env`.

   Leave out `PORT` (compose sets it). Do not reuse laptop values for the new secrets.
   To change a value later: edit the file, then redeploy the current tag (`sudo /opt/dsm/deploy.sh deploy <TAG from /opt/dsm/.env>`).
5. **Database reachability**: from the VM, `nc -vz postgresql-193530-0.cloudclusters.net 10033`. If it fails,
   add the VM's external IP to the cloudclusters allow-list.
6. **GHCR pull for root**: a classic PAT with only `read:packages`, then `sudo docker login ghcr.io -u macasolar`.
   If the repcom login is for the same account, it already covers this.
7. **Host key for GitHub** (paste the output into `MARKETING_DEPLOY_KNOWN_HOSTS`):
   ```sh
   awk '{print "<MARKETING_DEPLOY_HOST> " $1 " " $2}' /etc/ssh/ssh_host_ed25519_key.pub
   ```
   `<MARKETING_DEPLOY_HOST>` exactly as in the secret.

## 3. Domain and TLS (once)

1. DNS: an `A` record `dsm.data-shuffle.com` → the VM's external IP.
2. Host nginx site: copy `platform/deploy/cloud/nginx-site.conf` to `/etc/nginx/sites-available/dsm` and
   `sudo ln -s` it into `sites-enabled`.
3. Certificate first (the 443 block needs it). As done for repcom: start with a port-80-only site, get the
   certificate, then put the real site in place:
   ```sh
   printf 'server {\n    listen 80;\n    server_name dsm.data-shuffle.com;\n}\n' | sudo tee /etc/nginx/sites-available/dsm
   sudo ln -s /etc/nginx/sites-available/dsm /etc/nginx/sites-enabled/dsm
   sudo nginx -t && sudo systemctl reload nginx
   sudo certbot certonly --nginx -d dsm.data-shuffle.com
   sudo cp cloud/nginx-site.conf /etc/nginx/sites-available/dsm
   sudo nginx -t && sudo systemctl reload nginx
   ```
4. Optional while the platform is private: uncomment `auth_basic` in the site and create the file with
   `sudo htpasswd -c /etc/nginx/.htpasswd-dsm <user>` (package `apache2-utils`).

## 4. First deploy

1. Run Actions → Platform deploy → Run workflow on `main`. Its CI run must be green.
2. Migrations run by themselves: `back` applies them at start, under a lock (see "Open items").
3. Create the first admin (once; it only inserts, so it never changes an existing user's password):
   `sudo docker compose -p dsm -f /opt/dsm/compose.yml --project-directory /opt/dsm run --rm back node dist/seed.js` (`/opt/dsm` is root-only, so no `cd`)
4. Open `https://dsm.data-shuffle.com`, log in with the admin from `back.env`.

Known from the repcom deploy: the VM is `apps.serviciostbernal.com` (use that name, not the IP, in
`MARKETING_DEPLOY_HOST` and the known-hosts line); pushing `.github/workflows` needs `gh auth refresh -s workflow`;
the very first GHCR push can fail with "denied" while the package is being created, and a re-run of the failed
job fixes it.

## Day to day

| Task | How |
|---|---|
| Ship new code | Push (or merge) to `main`: CI, then the deploy, run by themselves |
| Redeploy without new code | The same, or `sudo /opt/dsm/deploy.sh deploy <TAG from /opt/dsm/.env>` on the VM |
| Logs | On the VM: `sudo docker compose -p dsm logs -f back` (JSON lines); also `worker`, `renderer` |
| Status | `sudo docker compose -p dsm ps` and `curl -s 127.0.0.1:8320/api/health` |
| Back up uploads | `/opt/dsm/uploads` holds the presence guide files; the database only has their names |

## Open items

- **Migrations**: `back` applies them at start (`src/db/migrations.ts`, under a Postgres advisory lock,
  idempotent), so a deploy needs no separate step.
- **GCS credentials file**: put the write-only service account key at `/opt/dsm/gcs-writer.json`. `worker` and
  `renderer` bind it read-only at `/run/secrets/gcs-writer.json` and point `GOOGLE_APPLICATION_CREDENTIALS` there
  (compose overrides any value in back.env). The containers run as non-root users, so the file must be
  world-readable: `sudo install -m 444 key.json /opt/dsm/gcs-writer.json`. `/opt/dsm` itself is 700, so no other
  host user can reach it.
- **Database**: the platform has its own database and user on repcom's cloudclusters server; only the server is shared.
- **Renderer tag**: `platform/back/renderer.Dockerfile` pins `mcr.microsoft.com/playwright:v1.65.2-noble`, the current
  `playwright-core` release. Keep it in step with `platform/back/package.json` when that changes.

## Test locally

```sh
docker build -f platform/back/renderer.Dockerfile --build-context brand=brand --build-context workflows=workflows -t ghcr.io/test/data-shuffle-marketing-renderer:<sha> back
docker build --build-context workflows=workflows --build-context catalogue=front/src/checklist -t ghcr.io/test/data-shuffle-marketing-back:<sha> back
docker build -t ghcr.io/test/data-shuffle-marketing-front:<sha> front
```
Then copy `deploy.sh` and `compose.yml` to a scratch folder with `back.env` and `.env` (`REGISTRY=ghcr.io/test`,
another `WEB_PORT`), set `DIR` in the copy to that folder, and skip `compose pull`. Use another compose project
name (`-p`) so it does not touch the real stack.
