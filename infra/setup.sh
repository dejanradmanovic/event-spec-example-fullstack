#!/bin/sh
# Registers this repository's sources on the registry server and publishes its specs. Runs in
# the event-spec CLI image, next to the server; scripts/infra.mjs starts it. Safe to run again.
set -eu

mkdir -p /tmp/work && cd /tmp/work
cat > event-spec.yaml <<YAML
version: 1
workspace: tasklight
registry:
  mode: server
  url: http://registry:8080
  api_key: "\${EVENT_SPEC_ADMIN_KEY}"
YAML

# The apps send to the relay, and the relay sends on to the stand-in for Amplitude. So each
# source is registered as it is in sources/, but with that destination.
for source in /repo/sources/*.yaml; do
  app=$(basename "$source" .yaml)
  sed 's/^destinations:.*/destinations: [capture-amplitude]/' "$source" > "$app.yaml"
  if event-spec admin apps get "$app" > /dev/null 2>&1; then
    event-spec admin apps update "$app.yaml"
  else
    event-spec admin apps create "$app.yaml"
  fi
done

# The server can answer that its database is locked, so try again:
# https://github.com/dejanradmanovic/event-spec/issues/620
attempt=1
# shellcheck disable=SC2046
until event-spec publish $(find /repo/specs -name '*.yaml' | sort); do
  [ "$attempt" -lt 3 ] || exit 1
  attempt=$((attempt + 1))
  sleep 1
done
