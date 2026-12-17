#!/usr/bin/env bash
set -euo pipefail
route=/opt/bhash/deploy/playground/Caddyfile
backup="${route}.before-seva-$(date -u +%Y%m%dT%H%M%SZ)"
if grep -q '^itsm.bhashitva.org {' "$route"; then
    echo 'ITSM route already present; inspect before changing it.' >&2
    exit 1
fi
cp -p "$route" "$backup"
cat /opt/seva-flow/deploy/Caddyfile.example >> "$route"
if ! docker exec bhash-playground-gateway-1 caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile; then
    cat "$backup" > "$route"
    exit 1
fi
docker exec bhash-playground-gateway-1 caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
printf 'Added ITSM HTTPS route; previous configuration: %s\n' "$backup"
