import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

test('production deployment stops at unresolved readiness before invoking Docker', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'idcp-deploy-gate-'));
  const sentinel = join(temp, 'docker-was-called');
  const docker = join(temp, 'docker');
  try {
    await writeFile(docker, '#!/bin/sh\nprintf called > "$IDCP_DOCKER_SENTINEL"\n', {
      mode: 0o700,
    });
    await chmod(docker, 0o700);
    const result = spawnSync(process.execPath, ['scripts/deploy-compose-production.mjs'], {
      cwd: root,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${temp}${delimiter}${process.env.PATH ?? ''}`,
        IDCP_DOCKER_SENTINEL: sentinel,
      },
    });
    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}\n${result.stderr}`, /Production readiness BLOCKED/);
    await assert.rejects(readFile(sentinel));
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});
