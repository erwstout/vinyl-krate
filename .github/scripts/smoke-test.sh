#!/usr/bin/env bash
# Starts a VinylKrate image and checks that it gets healthy, and that without
# Home Assistant nothing outside the container can reach it.
# Usage: smoke-test.sh <image> [expected version]
set -euo pipefail
image=$1
expected=${2:-}

docker run -d --name vinylkrate-smoke -p 8099:8099 "$image" >/dev/null
trap 'docker logs vinylkrate-smoke; docker rm -f vinylkrate-smoke >/dev/null' EXIT

# Docker's own health check.
healthy() { [ "$(docker inspect --format '{{.State.Health.Status}}' vinylkrate-smoke)" = healthy ]; }
for _ in $(seq 1 30); do
  healthy && break
  sleep 2
done
healthy || { echo "not healthy"; exit 1; }

health=$(docker exec vinylkrate-smoke node -e 'fetch("http://127.0.0.1:8099/api/health").then((r) => r.text()).then(console.log)')
echo "$health"
if curl -fsS -m 5 http://localhost:8099/api/health; then
  echo "reachable from outside, without a login"
  exit 1
fi
if [ -n "$expected" ]; then
  grep -q "\"version\":\"$expected\"" <<< "$health" || { echo "expected version $expected"; exit 1; }
fi
echo "Smoke test passed: $image"
