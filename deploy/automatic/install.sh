#!/usr/bin/env bash
set -euo pipefail
[[ $(id -u) == 0 ]] || { echo 'Run as root.' >&2; exit 1; }
cd "$(dirname "$0")"
for command in git docker curl flock tar python3; do command -v "$command" >/dev/null; done
docker volume inspect seva-flow_seva-data >/dev/null
docker network inspect bhash-playground_public >/dev/null
docker inspect seva-flow-seva-flow-1 >/dev/null
install -d -m 700 /var/lib/seva-pravah-deploy /var/lib/seva-pravah-deploy/releases
install -d -m 755 /usr/local/libexec
install -m 700 deploy.sh /usr/local/libexec/seva-pravah-deploy
install -m 600 ci_gate.py /usr/local/libexec/seva-pravah-ci-gate.py
install -m 600 compose.yaml /opt/seva-flow/compose.autodeploy.yaml
install -m 644 seva-pravah-deploy.service /etc/systemd/system/seva-pravah-deploy.service
install -m 644 seva-pravah-deploy.timer /etc/systemd/system/seva-pravah-deploy.timer
# Keep this first deployment visible and synchronous before enabling polling.
systemctl daemon-reload
systemctl start seva-pravah-deploy.service
systemctl enable --now seva-pravah-deploy.timer
systemctl list-timers seva-pravah-deploy.timer --no-pager
