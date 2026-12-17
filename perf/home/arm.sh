#!/usr/bin/env bash
# Freeze the current dist/ as a named arm and serve it through workerd.
#
#   perf/home/arm.sh <name> <port>
#
# Each arm is a copy of a production build, so arms built from different
# commits can be served side by side and measured interleaved.
set -euo pipefail

name=$1
port=$2
root=$(cd "$(dirname "$0")/../.." && pwd)
dir="$root/tmp/arms/$name"

rm -rf "$dir"
mkdir -p "$dir"
cp -r "$root/dist/." "$dir/"

cd "$root"
nohup npx wrangler dev --local --port "$port" \
  -c "$dir/server/wrangler.json" \
  --persist-to "$root/.wrangler/state" \
  >"$dir/worker.log" 2>&1 &
echo $! >"$dir/pid"

for _ in $(seq 60); do
  if curl -sf -o /dev/null "http://localhost:$port/"; then
    echo "$name serving on http://localhost:$port/"
    exit 0
  fi
  sleep 1
done
echo "$name did not answer on $port; see $dir/worker.log" >&2
exit 1
