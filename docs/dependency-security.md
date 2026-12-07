# Dependency security

Run `npm audit --omit=dev` for the workspace production dependency tree and `npm audit` for the
full tree, including developer and release tools. CI gates the former at moderate severity or
higher. Audit results depend on the registry's current advisory data and are not proof of security;
review the full audit regularly as well, especially before producing installers.

The full audit (development and release tools) still reports 30 entries, 29 moderate and 1 high,
all inside the Electron packaging chain (`electron-builder` -> `app-builder-lib` -> `node-gyp`/`tar`
and `@electron/asar`/`glob`). These were attempted and left alone deliberately: a `tar@8` override
makes `npm install` fail resolution outright, because `app-builder-lib` and `node-gyp` both require
`^7.5.x`, and the `glob` advisory's only suggested fix is a major _downgrade_ of `electron-builder`.
Neither is a validated fix, so the packaging chain keeps its advisories and CI gates only the
production tree.

As of 2026-12-07, the production audit reports zero findings, with **no** acceptance of a known
advisory and no scoped exception in place. That state was reached by removing the vulnerable
dependencies rather than by tolerating them:

- **ExcelJS and its archive chain are gone.** ExcelJS 4.4 depends on `archiver` 5, which pulls
  `zip-stream`, `archiver-utils`, `readdir-glob` and `minimatch`. The advisory range for the archive
  chain is patched only in `archiver` 8, which is ESM-only and cannot be loaded by CommonJS ExcelJS;
  the last CommonJS release sits inside the vulnerable range, so no upgrade path existed. XLSX
  exports now use `services/xlsx-writer.ts`, which emits the six OOXML parts directly and deflates
  them with `fflate`. The output is verified against an independent parser (openpyxl), and the
  archive/unzip attack surface is removed rather than patched.
- **`socket.io-client` was removed** from `apps/mobile`. It was imported nowhere; DEC-006's
  transport was never built, and the dependency only dragged in `engine.io-client` and `ws`.
- The critical `cross-spawn` advisory was cleared by upgrading the development tool chain.

Previously the production audit reported zero findings only _under overrides_, which was a false
green: overrides do not retarget transitive dependencies against an existing lockfile, and an audit
of zero is only evidence after a clean lock rebuild with the installed versions asserted. The full audit reports six moderate
entries in the Electron packaging chain, all stemming from `minimatch` GHSA-g3hv-75wg-m249. The
registry suggests a major downgrade of `electron-builder`, not a validated compatible fix; this
has not been applied. Avoid untrusted packaging glob patterns, run builds in controlled environments,
and reassess upstream fixes. This does not validate signed installers or packaged desktop runtime.

The lockfile uses Metro 0.84.6 (within React Native's plugin's declared range), whose asset parser no
longer depends on vulnerable `image-size` 1.x. Its three plugin-facing Metro packages are pinned
together through overrides to avoid resolving incompatible versions during lockfile maintenance.
The ExcelJS-scoped `uuid` override is **gone along with ExcelJS**, so the cross-major override no
longer exists to be rechecked.
The backend's direct esbuild dependency was updated to 0.25.12 or later within 0.25 to address its
development-server advisory. Keep overrides under review on dependency updates and rerun the tests,
production and full audits, mobile bundling/native builds, and desktop packaging as applicable.
