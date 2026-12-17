#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

state=${SEVA_DEPLOY_STATE:-/var/lib/seva-pravah-deploy}
compose=${SEVA_DEPLOY_COMPOSE:-/opt/seva-flow/compose.autodeploy.yaml}
repository=${SEVA_REPOSITORY_URL:-https://github.com/bhashitva/seva-pravah.git}
gate=${SEVA_CI_GATE:-/usr/local/libexec/seva-pravah-ci-gate.py}
mkdir -p "$state/releases"
exec 9>"$state/deploy.lock"
flock -n 9 || exit 0
probe=''
cleanup() { if [[ -n "$probe" ]]; then docker rm -f "$probe" >/dev/null 2>&1 || true; fi; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [[ ! -d "$state/repository.git" ]]; then
    git init --bare "$state/repository.git" >/dev/null
    git --git-dir="$state/repository.git" remote add origin "$repository"
fi
git --git-dir="$state/repository.git" fetch --quiet --no-tags origin refs/heads/main:refs/remotes/origin/main
revision=$(git --git-dir="$state/repository.git" rev-parse refs/remotes/origin/main)
[[ "$revision" =~ ^[0-9a-f]{40}$ ]] || exit 1
if [[ -f "$state/current-revision" ]] && [[ $(cat "$state/current-revision") == "$revision" ]]; then
    echo "Already deployed $revision"
    exit 0
fi
if [[ ${1:-} != --retry ]] && [[ -f "$state/failed-revision" ]] && [[ $(cat "$state/failed-revision") == "$revision" ]]; then
    echo "Revision $revision previously failed; push a fix or run this command with --retry."
    exit 0
fi
if ! python3 "$gate" "$revision"; then
    echo "Waiting: $revision is not eligible for production. Existing release remains live."
    exit 0
fi
echo "Deploying bhashitva/seva-pravah main@$revision"
release="$state/releases/$revision"
mkdir -p "$release"
git --git-dir="$state/repository.git" archive "$revision" | tar -x -C "$release"
image="seva-pravah:$revision"
mark_failed() { printf '%s\n' "$revision" > "$state/failed-revision"; }
if ! docker build --build-arg "SEVA_REVISION=$revision" --label "org.opencontainers.image.revision=$revision" --label org.opencontainers.image.source=https://github.com/bhashitva/seva-pravah -t "$image" "$release"; then
    mark_failed; echo 'Build failed; the running app was left in place.' >&2; exit 1
fi
healthy() {
    local endpoint=$1 result
    for attempt in $(seq 1 30); do
        result=$(curl --silent --show-error --fail --max-time 3 -H 'Host: itsm.bhashitva.org' "$endpoint" 2>/dev/null) || result=''
        if [[ "$result" == ok ]]; then return 0; fi
        sleep 2
    done
    return 1
}
probe="seva-pravah-probe-${revision:0:12}-$$"
if ! docker run -d --name "$probe" --memory=768m --cpus=1 --cap-drop=ALL --security-opt=no-new-privileges:true -p 127.0.0.1:18087:8087 "$image" >/dev/null; then
    mark_failed; exit 1
fi
if ! healthy http://127.0.0.1:18087/health; then
    docker logs --tail 30 "$probe" >&2 || true
    mark_failed; echo 'Candidate health check failed; the running app was left in place.' >&2; exit 1
fi
cleanup
probe=''
container=$(docker ps -aq --filter 'name=^/seva-flow-seva-flow-1$')
previous=''
if [[ -n "$container" ]]; then previous=$(docker inspect --format '{{.Image}}' "$container"); fi
if SEVA_IMAGE="$image" docker compose -p seva-flow -f "$compose" up -d --no-build --pull never seva-flow && healthy http://127.0.0.1:8087/health && healthy https://itsm.bhashitva.org/health && [[ $(curl --fail --silent --show-error --max-time 15 https://itsm.bhashitva.org/version) == "$revision" ]]; then
    printf '%s\n' "$revision" > "$state/current-revision"
    printf '%s\n' "$image" > "$state/current-image"
    if [[ -n "$previous" ]]; then printf '%s\n' "$previous" > "$state/previous-image"; fi
    rm -f "$state/failed-revision"
    echo "DEPLOYED $revision https://itsm.bhashitva.org"
    exit 0
fi
mark_failed
echo "Deployment health check failed for $revision; restoring the previous image." >&2
if [[ -n "$previous" ]] && SEVA_IMAGE="$previous" docker compose -p seva-flow -f "$compose" up -d --no-build --pull never seva-flow && healthy http://127.0.0.1:8087/health; then
    echo "ROLLED BACK to $previous" >&2
else
    echo 'ROLLBACK FAILED: inspect seva-flow immediately.' >&2
fi
exit 1
