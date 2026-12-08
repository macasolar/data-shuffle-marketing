#!/bin/bash
# Deploys the Data-Shuffle marketing platform. Installed root-owned as /opt/dsm/deploy.sh.
# CI calls it over SSH through a forced command (the key can run nothing else), so the
# request arrives in SSH_ORIGINAL_COMMAND; admins pass it as arguments.
#   deploy <sha>    pull and start the back, worker, renderer and front images of that commit,
#                   roll back to the previous tags on failure
set -euo pipefail

DIR=/opt/dsm
HEALTH_TIMEOUT=180

cd "$DIR"
# Admin-set values kept across deploys: WEB_PORT (loopback port of front) and REGISTRY.
keep() { sed -n "s|^$1=\\($2\\)\$|\\1|p" .env 2>/dev/null | tail -n 1 || true; }
WEB_PORT=$(keep WEB_PORT '[0-9]\{1,5\}'); WEB_PORT=${WEB_PORT:-8320}
REGISTRY=$(keep REGISTRY 'ghcr\.io/[a-z0-9._-]\{1,100\}')
[ -n "$REGISTRY" ] || { echo "set REGISTRY=ghcr.io/<owner> in $DIR/.env first" >&2; exit 1; }
HEALTH_URL=http://127.0.0.1:$WEB_PORT/api/health
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

# One deploy at a time
exec 9>/run/dsm-deploy.lock
flock -w 900 9 || { echo "another deploy is still running" >&2; exit 1; }

# No globbing while splitting the untrusted request into words
set -f
read -r -a cmd <<< "${SSH_ORIGINAL_COMMAND:-$*}"
set +f

compose() { docker compose -f "$DIR/compose.yml" --project-directory "$DIR" "$@"; }

healthy() {
  local waited=0
  until curl -fs -o /dev/null --max-time 5 "$HEALTH_URL"; do
    [ "$waited" -ge "$HEALTH_TIMEOUT" ] && return 1
    sleep 5
    waited=$((waited + 5))
  done
}

usage() {
  echo "usage: deploy <sha>" >&2
  exit 2
}

sha='^[0-9a-f]{40}$'
case "${cmd[0]:-}" in
  deploy)
    [ "${#cmd[@]}" -eq 2 ] && [[ ${cmd[1]} =~ $sha ]] || usage

    [ -f .env ] && cp .env .env.prev
    printf 'REGISTRY=%s\nWEB_PORT=%s\nTAG=%s\n' "$REGISTRY" "$WEB_PORT" "${cmd[1]}" > .env.new
    mv .env.new .env

    if compose pull && compose up -d --remove-orphans && healthy; then
      echo "deployed ${cmd[1]}"
      # Shared VM: remove only this app's older images, never a global prune.
      docker image ls --format '{{.ID}} {{.Repository}} {{.Tag}}' \
        --filter "reference=$REGISTRY/data-shuffle-marketing-*" \
        | awk -v keep="${cmd[1]}" \
            '$3 == "<none>" { print $1; next } index(" " keep " ", " " $3 " ") == 0 { print $2 ":" $3 }' \
        | sort -u | xargs -r docker image rm || true
    else
      echo "deploy failed" >&2
      if [ -f .env.prev ]; then
        # Migrations are forward-only and additive, so the previous back runs on the newer schema.
        echo "rolling back to the previous tags" >&2
        mv .env.prev .env
        compose up -d --remove-orphans && healthy || echo "rollback is not healthy either" >&2
      fi
      exit 1
    fi
    ;;
  *)
    usage
    ;;
esac
