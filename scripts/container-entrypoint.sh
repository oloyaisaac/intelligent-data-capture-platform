#!/bin/sh
set -eu

# A named/bind volume can retain the permissions from an older image. Reassert the parent-owned
# data boundary after mounts are applied, so a stale 0755 volume cannot expose documents to the
# separate connector uid. If the volume is not writable by the API user, fail closed.
if [ "${NODE_ENV:-}" = "production" ]; then
  mkdir -p /data/documents
  chmod 0700 /data /data/documents
fi

exec "$@"
