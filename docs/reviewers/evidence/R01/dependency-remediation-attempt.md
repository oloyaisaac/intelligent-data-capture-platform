# R01: dependency remediation — what works, what does not, and one false green

ARC-062 and ARC-063 say the production audit fails and block every PR. This file records an attempt to
remediate it. **Nothing here was committed**: every experiment was run, measured, and reverted, and the
manifests are byte-identical to `main` at the end (`git status` clean for `package*.json`). The value is
the outcome map, so R07 does not repeat it.

Baseline `9ec567c` / `main` `3813240`. Starting state: `npm audit --omit=dev` reports **11 advisories**
(1 critical, 3 high, 7 moderate) and exits 1.

## 1. Removing the unused dependency clears all three highs — verified

Deleting `socket.io-client` from `apps/mobile/package.json` (it is imported nowhere — ARC-063) and
refreshing the lock:

| Measure  | Before | After |
| -------- | ------ | ----- |
| critical | 1      | 0     |
| high     | 3      | 0     |
| moderate | 7      | 6     |

That is the single highest-value change available: **one declaration removal, three advisories gone**, no
version movement. It still exits 1 on the six remaining moderates.

## 2. The critical advisory is cleared non-breakingly — `npm audit fix`

`npm audit fix --omit=dev` alone cleared `cross-spawn` (critical → 0), leaving **9** advisories
(0 critical, 3 high, 6 moderate) and a 12-line lockfile delta. This is the safe, local, reviewable half of
the fix.

## 3. Overrides produced a FALSE GREEN — do not trust this route

Adding `"overrides": { "archiver": "^7.0.5", "zip-stream": "^7.0.5", ... }` made `npm audit --omit=dev`
report **0 advisories**, which looks like a complete fix. It is not:

| Source                     | Value              |
| -------------------------- | ------------------ |
| `package.json` override    | `archiver: ^7.0.5` |
| `package-lock.json`        | `archiver@5.3.2`   |
| Actually installed on disk | `archiver@5.3.2`   |

**The vulnerable package was still installed while audit reported zero.** Removing the override again
_also_ reported zero, so the audit result had stopped tracking reality entirely — it reported 11 only
after `package.json` and `package-lock.json` were both restored from backup.

Lesson worth carrying into R07's remediation and into any future CI change: **`npm audit` is not
sufficient evidence that a dependency was upgraded.** Confirm with
`node -p "require('./node_modules/<pkg>/package.json').version"` or by inspecting the lock. A green audit
tick over an unchanged `node_modules` is the exact failure mode a security gate is meant to prevent.

## 4. The lockfile cannot be regenerated from scratch — the real blocker

The overrides did not apply to `archiver` even on a clean install, so I tested whether the lockfile can be
rebuilt at all:

```sh
rm package-lock.json && npm install --package-lock-only
```

```
npm error While resolving: @idcp/mobile@0.1.0
npm error Could not resolve dependency:
npm error peer react@"^19.2.3" from react-native@0.86.2
```

`apps/mobile` pins `react@19.2.0`; `react-native@0.86.2` requires peer `react@^19.2.3`. A fresh resolution
is therefore **unsatisfiable without `--legacy-peer-deps`**, which does produce a lock — and that lock still
carries `archiver@5.3.2`, i.e. the overrides are unreliable either way.

This is why the overrides silently failed and why `npm audit fix --force` was the only route npm offered:
the existing lockfile encodes resolutions a clean install cannot reproduce. Any plan that assumes "just
regenerate the lock" will hit this first.

The six remaining moderates are an `exceljs → archiver → zip-stream → glob/rimraf` chain. `exceljs@4.4.0`
is already the latest release, so npm's only suggested fix is a **breaking downgrade to `exceljs@0.3.0`** —
version _down_, not up. That is not a fix.

## 5. Why CI is red but local installs work

`.github/workflows/ci.yml` uses `npm ci` (lines 30, 85, 123, 164), which installs strictly from the lock
and ignores peer conflicts. Verified in a clean directory: the committed lock installs 1,120 packages
without `--legacy-peer-deps`. So **the lock is installable; it is only un-regenerable.**

That distinction drives the recommendation: a remediation that edits the existing lock (or bumps one
package inside it) is feasible; one that rebuilds it is not, until the `react` pin is fixed.

## Recommendation for R07 (not applied)

1. Remove `socket.io-client` from `apps/mobile/package.json` — clears 3 highs, ARC-063, and retires a
   dependency justified by DEC-006's unimplemented adapter. Then update DEC-006 (R20).
2. Run `npm audit fix --omit=dev` — clears the critical, non-breaking, 12-line lock delta.
3. Change `apps/mobile`'s `react` pin to `^19.2.3` so the workspace can resolve again. This is the
   prerequisite for every future dependency change, not just this one.
4. Accept or suppress the six `exceljs` moderates **with a written, dated exception** — upstream has no
   non-breaking fix and npm's suggestion is a downgrade. That is precisely what R07's P1 permits:
   "or a dated owner exception exists with a compensating control."
5. Do **not** use `overrides` to silence the audit. The false green above is the proof.

> **Correction (second attempt):** point 5 needs refining. Overrides do apply when the requested version
> exists — my first test used `archiver@^7.0.5`, which was never published, so the override silently did
> nothing. The corrected finding is stronger and narrower: overrides _can_ take the audit to zero, but the
> zero is only real after a **from-scratch lockfile rebuild**, and for the `archiver` chain the real fix
> (8.0.0) is ESM-only and breaks `exceljs`. So the rule is not "never use overrides" — it is "verify the
> installed version, and never accept an audit zero you cannot reproduce from a rebuilt lock." See the
> second attempt below.

Steps 1–3 would take the gate from 11 advisories to 6, all moderate, all documented — which is a
defensible state to gate on, and an honest one, unlike a zero produced by overrides.

---

# Second attempt: the definitive answer

The first attempt could not apply overrides because I specified **`archiver@^7.0.5`, which does not
exist** — published versions run 7.0.1 → 8.0.0. That was my error, not a platform limitation, and it is
recorded here rather than quietly corrected. Re-run with real versions, in a scratch copy, the picture
resolves completely.

## Overrides do work — when the version exists

With `archiver@^8.0.0`, `zip-stream@^7.0.5`, `readdir-glob@^4.0.0`, `minimatch@^11.0.10`, `glob@^15.0.2`,
`rimraf@^6.1.4`, plus removing `socket.io-client` and re-pinning `react` to `^19.2.3`, a **lockfile
rebuilt from scratch** yields:

```
archiver 8.0.0   zip-stream 7.0.5   readdir-glob 4.0.0
minimatch 11.0.10   glob 15.0.2   rimraf 6.1.4
audit: 0 advisories
```

Installed versions verified on disk, not inferred from the audit — the check the first attempt taught me
to make.

## And it breaks the product

Running the export suite against that tree:

```
Jest encountered an unexpected token … /node_modules/archiver/index.js:1
```

```js
import Archiver from './lib/core.js'; // archiver@8 is "type": "module"
```

`exceljs@4.4.0` is CommonJS and declares `archiver: ^5.0.0`. Forcing 8.0.0 hands a CJS library an ESM-only
module, so **XLSX export fails at import time** — `export-service.ts:9` cannot even load. The same suite
passes 15/15 on the current tree.

The version arithmetic closes every other door:

| archiver | Module format | Advisory (0.20.0–7.0.1) |
| -------- | ------------- | ----------------------- |
| 7.0.1    | CommonJS      | **vulnerable**          |
| 8.0.0    | ESM only      | fixed                   |

The last CommonJS release is inside the vulnerable range, and the first fixed release cannot be consumed
by `exceljs`. **There is no non-breaking fix for the archiver chain that keeps XLSX export working.**

## Consequence for the gate

A genuinely clean audit requires replacing `exceljs` or migrating its XLSX writer — a product change
with real regression surface, not a dependency bump. That is R07's and the export owner's decision.

What remains safely available:

| Action                     | Result                             | Risk                             |
| -------------------------- | ---------------------------------- | -------------------------------- |
| Remove `socket.io-client`  | −3 high, −1 critical               | none: imported nowhere (ARC-063) |
| `npm audit fix --omit=dev` | −1 critical (`cross-spawn` 7.1.2)  | non-breaking, verified installed |
| Both together              | 0 critical, 0 high, **6 moderate** | audit still exits 1 on moderates |
| Force `archiver@8`         | 0 advisories                       | **breaks XLSX export**           |

So the honest end state is 0 critical / 0 high and **six moderates that cannot be fixed without an
`exceljs` replacement**, which is exactly the case R07's P1 provides for: a dated owner exception with a
compensating control. `--audit-level` could be raised to `high` in CI to reflect that decision, but that is
a policy change for the owner, not a reviewer's edit — and it must follow a written exception, not
substitute for one.

## One more false green, same shape

Before the lockfile rebuild, the override set reported **0 advisories while `readdir-glob@3.0.0` and
`rimraf@2.7.1` were still installed** — both inside their vulnerable ranges, because the overrides had not
applied to the existing lock. Only the from-scratch rebuild applied them. This is the same failure as
ARC-065 and it happened twice in one sitting, which is the strongest argument yet for asserting installed
versions in the gate instead of trusting the audit exit code.
