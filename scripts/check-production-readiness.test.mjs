import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hasUnexceptedR01HighFindings,
  outstandingHighFindings,
} from './check-production-readiness.mjs';

test('blocks every HIGH row not explicitly DONE', () => {
  const register = [
    '| ID | Finding | Status | Evidence |',
    '| MH-01 | resolved finding | DONE | verified |',
    '| MH-02 | open work | TODO | pending |',
    '| MH-03 | owner decision | BLOCKED | external |',
    '| MM-01 | medium finding | TODO | pending |',
  ].join('\n');
  assert.deepEqual(outstandingHighFindings(register), [
    { id: 'MH-02', title: 'open work', status: 'TODO' },
    { id: 'MH-03', title: 'owner decision', status: 'BLOCKED' },
  ]);
});

test('fails while the R01 P12 audit records unexcepted HIGH findings', () => {
  assert.equal(
    hasUnexceptedR01HighFindings('**Result: the condition is false.** 35 HIGH, 0 exceptions.'),
    true,
  );
  assert.equal(
    hasUnexceptedR01HighFindings('**Result: the condition is met.** 0 open unexcepted HIGH.'),
    false,
  );
});

test('treats an unlabelled HIGH row as blocked instead of silently passing it', () => {
  assert.deepEqual(outstandingHighFindings('| MH-39 | missing status | | missing evidence |'), [
    { id: 'MH-39', title: 'missing status', status: 'UNSPECIFIED' },
  ]);
});
