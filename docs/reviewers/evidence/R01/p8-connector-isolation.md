# P8 — connector process privilege separation and residual risks

P8 asks whether connector execution is isolated. A Node subprocess alone is not an OS boundary: with the
same uid, a child can read/write files accessible to the API and signal its supervisor. The earlier
adversarial probe established that the original same-uid configuration inherited zero environment
variables, but could read source files, write `/tmp`, attempt network connections, and SIGTERM its victim.

## Implemented hardening

Production startup now requires `CONNECTOR_PROCESS_UID` and `CONNECTOR_PROCESS_GID`; the backend refuses
to start in production without both. The Compose image provisions a dedicated `idcp-connector` identity
(uid/gid 10001), and `ConnectorProcess` spawns each child under that identity. A small root bootstrap uses
`setpriv` to drop the API server to `node` while carrying only ambient SETUID/SETGID; Compose grants
SETPCAP temporarily for bootstrap, which is removed from the capability bounding set before API startup,
and drops all other capabilities. `no-new-privileges` remains enabled. The server runs as `node`, and the
child is exec'd as the separate unprivileged identity without the API identity.

The Compose image keeps API data under `/data` mode 0700, owned by the API user, and mounts a separate
`/connector-output` volume owned by the connector user. The container entrypoint reapplies mode 0700
after mounts are attached, so an older persistent volume with permissive metadata fails closed instead
of weakening the child boundary. The CSV connector smoke test now writes to that
output mount and probes that it cannot create paths under `/data`. This checks the deployment behavior,
not just the spawn options. `npm run test:production-readiness` and the container smoke test remain distinct
checks; CI's container job must pass before relying on the UID boundary.

Standalone production container operators must provision the same dedicated user/UID and GID, grant the
API process only the capabilities needed for the UID switch, keep sensitive mounts inaccessible to the
connector identity, and provide a separate connector output mount. If that cannot be enforced, production
startup rejects the missing UID/GID configuration rather than silently using the API identity.

## What this does not solve

This is **privilege separation, not a complete sandbox**. Connector children still receive the request
records and connector config over the protocol, and must retain network access to their destination APIs.
A compromised connector can therefore exfiltrate data that was passed to it or abuse outbound network
reachability. This implementation does not provide per-connector network egress allowlists, seccomp, or a
network namespace. Those controls require an egress proxy / sandbox runtime or a separate connector service
with a designed network policy; they must not be claimed from the UID change.

The test `connector-process-security.test.ts` intentionally demonstrates the old same-uid attack shape
using a test transport without a configured UID. It remains valid evidence that same-uid mode is unsafe;
production Compose is configured to use the separated identity. The CI Compose smoke test is the evidence
for the deployed path. No claim is made that local Jest's same-user subprocess probe validates Linux
container privilege separation.

## Current-worktree revalidation overlay

Current source still configures production child UID/GID separation and the Compose privilege/output-volume controls above. The workspace itself has no `docker` executable, so local Compose validation is unavailable. However, CI's Compose build/smoke passed on PR #76 commit `7b9372f` (run `50361527000`, job `155364542200`), whose application/container sources match this implementation; its smoke verifies CSV output and denied writes to API-owned `/data`. This does not verify signal resistance, resource exhaustion, arbitrary connectors or egress isolation. The child still receives connector data/configuration and needs outbound destination access; no egress policy or network namespace was added. P8 remains **partial, not passed**. Current-worktree checklist status and command limits are in `current-checklist-revalidation.md`.
