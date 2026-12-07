# R01: the CI `Verify` job is red, and why

While opening PR #64 the `Verify (Node 22.x)` job failed — on a **documentation-only** change. The
failing step is `npm audit --omit=dev --audit-level=moderate` (`.github/workflows/ci.yml:34`), which
exits 1 on the current lockfile. This is not caused by the R01 evidence; it reproduces on a clean
checkout of the merged `main`.

```sh
npm audit --omit=dev --audit-level=moderate; echo $?   # 1
```

Eleven advisories in the tree npm classifies as production:

```
{'info': 0, 'low': 0, 'moderate': 7, 'high': 3, 'critical': 1, 'total': 11}
```

| Package                                                         | Severity     | Fix                                                    |
| --------------------------------------------------------------- | ------------ | ------------------------------------------------------ |
| `cross-spawn` 7.0.6                                             | **critical** | `npm audit fix` (7.1.1+, non-breaking)                 |
| `engine.io-client` / `ws`                                       | high         | requires `socket.io-client@4.2.0` — breaking downgrade |
| `socket.io-client` ≥4.3.0                                       | high         | same                                                   |
| `archiver`, `exceljs`, `glob`, `rimraf`, `terser`, `zip-stream` | moderate     | mostly non-breaking                                    |

This matters beyond a red tick: **every subsequent PR is blocked** by it, which is why it belongs in the
register rather than in a PR comment.

## The critical one is exploitable only on Windows

`cross-spawn` 7.0.0–7.1.0 carries GHSA-ghv9-86vm-4v8m and two related advisories: command and argument
injection _on Windows_ when spawning batch files or paths containing backslashes. The installed 7.0.6 is
in range; 7.1.1 fixes it without a breaking change.

Reachability matters more than severity here. The path is:

```
@idcp/mobile -> react-native@0.86.2 -> @react-native/community-cli-plugin
  -> @react-native/dev-middleware -> @react-native/debugger-shell -> cross-spawn@7.0.6
```

`debugger-shell` is a **development** tool — the Metro/React Native debugger. `npm ls cross-spawn --omit=dev
--workspace apps/backend` and `--workspace apps/desktop` both return empty: neither shipped runtime
depends on it. So the critical advisory is a development-time, Windows-only injection risk, appearing in
the production audit because `react-native` is declared under `dependencies` in `apps/mobile/package.json`
rather than `devDependencies`.

That still needs fixing — `npm audit fix` is likely sufficient — but it is **not** a claim that a shipped
binary is remotely exploitable, and it should not be triaged as one. Recorded as ARC-062.

## The high advisories: a declared dependency that is never imported

`socket.io-client` is declared in `apps/mobile/package.json:22` (^4.8.3) and **imported nowhere**.
Searching the whole repository for `socket.io-client` outside manifests and the lockfile returns only
prose: `PRD.json:167`, `CHANGELOG.md:287`, and `DECISIONS.md:83` — which justifies the dependency with
"it provides reconnection, rooms and acknowledgements out of the box, which matters for job progress
updates on flaky mobile networks."

Three things are true at once, and together they are the finding:

1. `DEC-006` claims Socket.IO is the realtime transport; the architecture review already recorded that the
   adapter was never built and `InMemoryRealtimeHub` is what exists (`realtime/hub.ts:1-8`).
2. The mobile app has **no realtime transport at all** — no `EventSource`, no `WebSocket`, no Socket.IO
   import in `apps/mobile/src`.
3. The unused declaration is what drags `engine.io-client` and `ws` — the two **high** advisories — into
   the production tree.

So a dependency justified by a decision that was never implemented is (a) carrying two high advisories and
(b) evidence that the documented mobile realtime behaviour does not exist. Removing it would clear both
highs, and the removal is only blocked because someone should first confirm nothing planned depends on it.

Recorded as ARC-063, cross-referenced to DEC-006 and ARC-052.

## What R01 is and is not saying

**Not** saying the CI gate is wrong to fail — it is correctly failing on a real condition that has gone
unaddressed. **Not** saying these are remotely exploitable in the shipped backend or desktop app; for the
critical advisory the evidence points the other way. **Not** applying a fix: dependency remediation is
R07's decision, `npm audit fix` can move transitive versions across all four workspaces, and R07's own
brief gates on exactly this (its P1: "no critical or high advisory is reachable in the production
dependency tree, **or** a dated owner exception exists with a compensating control").

What R01 can supply is the reachability analysis, which is the part a security reviewer needs and the part
`npm audit` cannot produce: which advisory is development-only, which two come from an unused import, and
which one line of `package.json` would clear them. That is recorded here so R07 does not have to
re-derive it.

**Severity:** ARC-062 MEDIUM — a blocking CI failure and a Windows-only dev-tool advisory, fixable
non-breaking. ARC-063 MEDIUM — unused dependency carrying two highs plus a documentation contradiction;
no runtime exposure today, but the documented realtime behaviour is absent.
