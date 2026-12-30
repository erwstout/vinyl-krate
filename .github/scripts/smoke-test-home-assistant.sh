#!/usr/bin/env bash
# Builds the Home Assistant app on top of a local VinylKrate image and runs it the
# way Home Assistant does: /data owned by root, options in /data/options.json, and
# on a network where 172.30.32.2 is Home Assistant's ingress.
# Usage: smoke-test-home-assistant.sh <image>
set -euo pipefail
image=$1
app=$(dirname "$0")/../../deploy/home-assistant
data=$(mktemp -d)
name=vinylkrate-ha-smoke
network=vinylkrate-ha-smoke

# The Dockerfile asks for the published image by version: tag the local one as that.
docker tag "$image" ghcr.io/erwstout/vinyl-krate:ha-smoke
# --builder default: only that builder sees local images.
docker buildx build --builder default --load --quiet --build-arg BUILD_VERSION=ha-smoke -t vinylkrate:home-assistant "$app"

cleanup() {
  docker logs "$name" || true
  docker rm -f "$name" >/dev/null || true
  docker network rm "$network" >/dev/null || true
  sudo rm -rf "$data"
}
trap cleanup EXIT
docker network create --subnet 172.30.32.0/23 "$network" >/dev/null

fail() { echo "$1"; exit 1; }
# Calls the app from an address on the network, naming a person as ingress does. Prints the status and body.
call() { # <from address> <path>
  docker run --rm --network "$network" --ip "$1" --entrypoint node vinylkrate:home-assistant -e '
    fetch(process.argv[1], { headers: { "X-Remote-User-Id": "abc", "X-Remote-User-Display-Name": "Erin" } })
      .then(async (r) => console.log(r.status, await r.text()))
      .catch((err) => console.log(String(err.cause ?? err)))' "http://$name:8099$2"
}
start() {
  docker rm -f "$name" >/dev/null 2>&1 || true
  docker run -d --init --name "$name" --network "$network" --ip 172.30.33.10 -v "$data:/data" vinylkrate:home-assistant >/dev/null
  for _ in $(seq 1 30); do
    [[ "$(call 172.30.32.2 /api/health)" == 200* ]] && return
    sleep 1
  done
  fail "VinylKrate didn't start"
}
node_ids=$(docker run --rm --entrypoint stat vinylkrate:home-assistant -c %u:%g /home/node)
expect_node_owner() { [ -z "$(sudo find "$data/vinylkrate" \( ! -uid "${node_ids%:*}" -o ! -gid "${node_ids#*:}" \) -print -quit)" ] || fail "$1: not all files belong to node"; }

sudo chown root:root "$data" && sudo chmod 755 "$data"
sudo tee "$data/options.json" <<< '{"log_level": "info"}' >/dev/null
sudo chmod 600 "$data/options.json"
start
expect_node_owner "first start"
# With --init, VinylKrate is the child of process 1. No root ids and no extra groups may be left.
status=$(docker exec "$name" sh -c 'cat /proc/$(cat /proc/1/task/1/children | cut -d" " -f1)/status')
for want in 'Uid:	1000	1000	1000	1000' 'Gid:	1000	1000	1000	1000' 'Groups:	1000 *' 'CapEff:	0000000000000000'; do
  grep -qx "$want" <<< "$status" || fail "VinylKrate kept root rights: no '$want'"
done

answer=$(call 172.30.32.2 /api/connection)
[[ "$answer" == 200*'"name":"Erin"'* ]] || fail "ingress can't get through: $answer"
[[ "$(call 172.30.32.2 /api/connection/cover)" == 200* ]] || fail "the test cover is missing from the image"
[[ "$(call 172.30.32.2 /)" == 200* ]] || fail "the page for the sidebar is missing from the image"
answer=$(call 172.30.33.20 /api/connection)
[[ "$answer" == 403* ]] || fail "another app can pretend to be ingress: $answer"

# A restored backup comes back owned by root. A link in it must not hand over
# what it points at (/app belongs to root in the image).
docker stop "$name" >/dev/null
sudo ln -s /app "$data/vinylkrate/link"
sudo chown -hR root:root "$data"
start
[ "$(docker exec "$name" stat -c %u /app /app/run.mjs | sort -u)" = 0 ] || fail "the chown followed a link out of the data folder"
expect_node_owner "after a restore"
# A nightly copy put in place by hand belongs to root too, in a folder that doesn't.
docker stop "$name" >/dev/null
sudo chown root:root "$data/vinylkrate/vinylkrate.db" && sudo chmod 600 "$data/vinylkrate/vinylkrate.db"
start
expect_node_owner "after copying a database in"
echo "Home Assistant smoke test passed"
