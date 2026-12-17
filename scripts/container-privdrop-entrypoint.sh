#!/bin/sh
set -eu

# The image starts this wrapper as root with SETUID/SETGID/SETPCAP. Preserve only the two
# capabilities the API needs for its connector subprocesses while dropping to the node account.
exec setpriv \
  --reuid=node \
  --regid=node \
  --init-groups \
  --inh-caps=+setuid,+setgid \
  --ambient-caps=+setuid,+setgid \
  --bounding-set=-setpcap \
  /usr/local/bin/idcp-entrypoint-node "$@"
