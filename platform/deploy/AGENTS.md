# AGENTS.md - deploy

Production deploy of the marketing platform (`../back` and `../front`, same commit) to the shared GCP Compute
Engine VM with Docker. Everything is in `README.md`; the workflows are `../.github/workflows/platform.yml`
(CI) and `platform-deploy.yml` (manual deploy).

- `cloud/deploy.sh` runs as root on the VM from an SSH forced command: treat its input as untrusted; keep the
  argument validation, the lock, the rollback and the "only this app's images" cleanup.
- Never put secrets in the repo, images, logs or workflow output. Secrets live only in the VM's `/opt/dsm/back.env`.
- The VM is shared with other apps (repcom, STBPOS demo): everything added there is named `dsm`.
- Changes to `deploy.sh` or `compose.yml` must be copied to the VM by hand (README, step 2.3): say so.
- Docs and commit messages in English. Never push unless asked.
