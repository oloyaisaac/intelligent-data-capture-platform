#!/usr/bin/env node
/** Deterministic scorer for a labelled extraction set. Input is JSON: [{id, expected, predicted, confidence?}]. */
import { readFile } from 'node:fs/promises';

const path = process.argv[2];
if (!path) {
  console.error('Usage: node scripts/evaluate-extraction-benchmark.mjs <benchmark.json>');
  process.exit(2);
}

function flatten(value, prefix = '', out = {}) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      flatten(child, prefix ? `${prefix}.${key}` : key, out);
    }
  } else if (prefix) {
    out[prefix] = value;
  }
  return out;
}
function canonical(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  return JSON.stringify(value);
}

const cases = JSON.parse(await readFile(path, 'utf8'));
if (!Array.isArray(cases) || cases.length === 0)
  throw new Error('Benchmark must be a non-empty JSON array.');
let expectedCount = 0;
let correctCount = 0;
let extraCount = 0;
let brierSum = 0;
let calibratedCount = 0;
const perField = new Map();
for (const [index, row] of cases.entries()) {
  if (!row || typeof row !== 'object' || !row.expected || !row.predicted) {
    throw new Error(`Case ${index + 1} must contain expected and predicted objects.`);
  }
  const expected = flatten(row.expected);
  const predicted = flatten(row.predicted);
  for (const [field, value] of Object.entries(expected)) {
    expectedCount++;
    const correct =
      Object.hasOwn(predicted, field) && canonical(value) === canonical(predicted[field]);
    if (correct) correctCount++;
    const stats = perField.get(field) || { expected: 0, correct: 0 };
    stats.expected++;
    if (correct) stats.correct++;
    perField.set(field, stats);
    const confidence = row.confidence?.[field];
    if (confidence !== undefined) {
      if (typeof confidence !== 'number' || confidence < 0 || confidence > 1) {
        throw new Error(`Case ${index + 1} confidence for ${field} must be a number from 0 to 1.`);
      }
      brierSum += (confidence - Number(correct)) ** 2;
      calibratedCount++;
    }
  }
  extraCount += Object.keys(predicted).filter((field) => !Object.hasOwn(expected, field)).length;
}
const result = {
  cases: cases.length,
  expectedFields: expectedCount,
  exactCorrect: correctCount,
  exactMatchAccuracy: expectedCount ? correctCount / expectedCount : 0,
  missingOrWrong: expectedCount - correctCount,
  unexpectedFields: extraCount,
  confidenceEvaluations: calibratedCount,
  brierScore: calibratedCount ? brierSum / calibratedCount : null,
  fields: Object.fromEntries(
    [...perField.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => [key, { ...value, accuracy: value.correct / value.expected }]),
  ),
  caveat:
    'This is a corpus score, not a production accuracy claim; keep train/tune and held-out evaluation documents separate.',
};
console.log(JSON.stringify(result, null, 2));
