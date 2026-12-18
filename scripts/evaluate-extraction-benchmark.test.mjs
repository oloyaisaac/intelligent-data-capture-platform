import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';

const runner = new URL('./evaluate-extraction-benchmark.mjs', import.meta.url);

test('reports held-out field exact match and Brier score without exposing document contents', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'idcp-benchmark-'));
  try {
    const input = join(dir, 'cases.json');
    await writeFile(
      input,
      JSON.stringify([
        {
          id: 'doc-1',
          expected: { invoice: { number: 'INV-7', total: 42 } },
          predicted: { invoice: { number: ' inv-7 ', total: 40 } },
          confidence: { 'invoice.number': 0.9, 'invoice.total': 0.8 },
        },
      ]),
    );
    const result = spawnSync(process.execPath, [runner.pathname, input], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const output = JSON.parse(result.stdout);
    assert.equal(output.cases, 1);
    assert.equal(output.exactCorrect, 1);
    assert.equal(output.missingOrWrong, 1);
    assert.equal(output.unexpectedFields, 0);
    assert.equal(output.brierScore, ((0.9 - 1) ** 2 + (0.8 - 0) ** 2) / 2);
    assert.equal(result.stdout.includes('INV-7'), false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('rejects malformed confidence and missing input', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'idcp-benchmark-'));
  try {
    const input = join(dir, 'cases.json');
    await writeFile(
      input,
      JSON.stringify([{ expected: { x: 1 }, predicted: { x: 1 }, confidence: { x: 1.2 } }]),
    );
    const result = spawnSync(process.execPath, [runner.pathname, input], { encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /confidence/);
    const noInput = spawnSync(process.execPath, [runner.pathname], { encoding: 'utf8' });
    assert.equal(noInput.status, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
