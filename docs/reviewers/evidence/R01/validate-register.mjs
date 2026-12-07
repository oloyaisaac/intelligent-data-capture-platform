#!/usr/bin/env node
/**
 * R01 register validator.
 *
 * The R01 evidence has been checked by ad-hoc one-liners every time it changed. This makes those
 * checks re-runnable so anyone can verify the register instead of trusting the reviewer's arithmetic.
 *
 * Checks:
 *   1. No duplicate finding IDs.
 *   2. Every finding is routed in specialist-handoffs.md.
 *   3. Every finding has a severity row in completion-status.md.
 *   4. Severities agree between findings.md and completion-status.md.
 *   5. The P12 line's stated counts match the actual counts.
 *   6. The checklist has 42 rows and none is unassessed.
 *
 * Exit code 1 on any failure, so it can gate a future change.
 *
 *   node docs/reviewers/evidence/R01/validate-register.mjs
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (file) => readFileSync(join(HERE, file), 'utf8');

const failures = [];
const notes = [];
const fail = (message) => failures.push(message);

const findings = read('findings.md');
const status = read('completion-status.md');
const handoffs = read('specialist-handoffs.md');
const checklist = read('checklist-assessment.md');

// --- 1. Finding IDs from section headings and from the header table ---------------------------
// A finding section is `### ARC-nnn — SEVERITY: …`. Multi-ID headings (`### ARC-018 / ARC-026
// update — …`) are revision notes, not findings, and must not be counted.
const sectionIds = [
  ...findings.matchAll(/^### (ARC-\d{3})\s*[—–-]+\s*(?:CRITICAL|HIGH|MEDIUM|LOW):/gm),
].map((m) => m[1]);
const uniqueIds = new Set(sectionIds);

const duplicateSections = sectionIds.filter((id, i) => sectionIds.indexOf(id) !== i);
if (duplicateSections.length > 0)
  fail(`duplicate finding sections: ${duplicateSections.join(', ')}`);

// --- 2/3. Routing -----------------------------------------------------------------------------
const unrouted = [...uniqueIds].filter((id) => !handoffs.includes(id));
if (unrouted.length > 0)
  fail(`findings missing from specialist-handoffs.md: ${unrouted.join(', ')}`);

const statusRows = new Map(
  [...status.matchAll(/^\| (ARC-\d{3}) (CRITICAL|HIGH|MEDIUM|LOW)\s*\|/gm)].map((m) => [
    m[1],
    m[2],
  ]),
);
const unstatused = [...uniqueIds].filter((id) => !statusRows.has(id));
if (unstatused.length > 0)
  fail(`findings missing a severity row in completion-status.md: ${unstatused.join(', ')}`);

// --- 4. Severity agreement --------------------------------------------------------------------
const severities = new Map();
for (const [, id, severity] of findings.matchAll(
  /^### (ARC-\d{3})\s*[—–-]+\s*(CRITICAL|HIGH|MEDIUM|LOW):/gm,
)) {
  severities.set(id, severity);
}
for (const [id, severity] of [
  ...findings.matchAll(/^\| (ARC-\d{3}) \| (CRITICAL|HIGH|MEDIUM|LOW)\s*\|/gm),
].map((m) => [m[1], m[2]])) {
  if (!severities.has(id)) severities.set(id, severity);
}
const disagreements = [];
for (const [id, severity] of severities) {
  const rowSeverity = statusRows.get(id);
  if (rowSeverity && rowSeverity !== severity)
    disagreements.push(`${id}: findings=${severity} status=${rowSeverity}`);
}
if (disagreements.length > 0) fail(`severity disagreement: ${disagreements.join('; ')}`);

// --- 5. P12 line consistency ------------------------------------------------------------------
const counts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
for (const severity of statusRows.values()) counts[severity] += 1;
const total = statusRows.size;

const p12 = status.split('\n').find((line) => line.startsWith('| P12 —'));
if (!p12) {
  fail('P12 row not found in completion-status.md');
} else {
  const statedTotal = Number(p12.match(/(\d+) findings/)?.[1]);
  const statedHigh = Number(p12.match(/(\d+) HIGH/)?.[1]);
  const statedCritical = Number(p12.match(/(\d+) CRITICAL/)?.[1]);
  if (statedTotal !== total) fail(`P12 states ${statedTotal} findings but the table has ${total}`);
  if (statedHigh !== counts.HIGH)
    fail(`P12 states ${statedHigh} HIGH but the table has ${counts.HIGH}`);
  if (statedCritical !== counts.CRITICAL)
    fail(`P12 states ${statedCritical} CRITICAL but the table has ${counts.CRITICAL}`);
}

// --- 6. Checklist ----------------------------------------------------------------------------
const checklistRows = [...checklist.matchAll(/^\| (ARC-AC-\d{2})\s*\|([^|]*)\|/gm)];
if (checklistRows.length !== 42) fail(`checklist has ${checklistRows.length} rows, expected 42`);
const blank = checklistRows.filter(([, , verdict]) => verdict.trim().length === 0);
if (blank.length > 0)
  fail(`checklist rows with no verdict: ${blank.map(([, id]) => id).join(', ')}`);

// --- Report ----------------------------------------------------------------------------------
notes.push(
  `findings: ${total} (${counts.CRITICAL} CRITICAL, ${counts.HIGH} HIGH, ${counts.MEDIUM} MEDIUM, ${counts.LOW} LOW)`,
);
notes.push(`unique finding IDs: ${uniqueIds.size}; routed: ${uniqueIds.size - unrouted.length}`);
notes.push(`checklist rows: ${checklistRows.length}`);

process.stdout.write(`${notes.join('\n')}\n`);
if (failures.length > 0) {
  process.stdout.write(
    `\nFAILED (${failures.length}):\n${failures.map((f) => `  - ${f}`).join('\n')}\n`,
  );
  process.exitCode = 1;
} else {
  process.stdout.write('\nOK: register is internally consistent.\n');
}
