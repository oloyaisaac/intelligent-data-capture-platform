#!/bin/sh
set -eu

# Docker starts this tiny wrapper as root with only SETUID/SETGID capabilities. Keep those two
# capabilities ambient while dropping the application to the unprivileged `node` identity, so Node
# can create connector children as UID/GID 10001 without running the API itself as root.
exec setpriv \
  --securebits=+keep_caps \
  --reuid=node \
  --regid=node \
  --init-groups \
  --inh-caps=+setuid,+setgid \
  --ambient-caps=+setuid,+setgid \
  --bounding-set=-setpcap \
  /usr/local/bin/idcp-entrypoint-node "$@"
