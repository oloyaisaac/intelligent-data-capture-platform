#!/usr/bin/env node
/**
 * Fail-closed preflight for known HIGH findings. This is not a substitute for reviewer sign-off:
 * it prevents a release checklist or green CI run from silently treating open HIGH rows as closed.
 * A row is clear only when the source register explicitly marks it DONE.
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const registerPath = resolve(root, 'UNRESOLVED_ISSUES.md');
const p12Path = resolve(root, 'docs/reviewers/evidence/R01/p12-unexcepted-findings.md');

export function hasUnexceptedR01HighFindings(markdown) {
  return /\*\*Result:\s*the condition is false\./i.test(markdown);
}

export function outstandingHighFindings(markdown) {
  const findings = [];
  for (const line of markdown.split(/\r?\n/)) {
    const match = line.match(/^\|\s*(MH-\d+)\s*\|(.+)\|\s*$/);
    if (!match) continue;
    const cells = match[2].split('|').map((cell) => cell.trim());
    const title = cells[0] ?? '(untitled)';
    const status = (cells[1] ?? '').toUpperCase();
    if (status !== 'DONE') findings.push({ id: match[1], title, status: status || 'UNSPECIFIED' });
  }
  return findings;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [register, p12Report] = await Promise.all([
    readFile(registerPath, 'utf8'),
    readFile(p12Path, 'utf8'),
  ]);
  const outstanding = outstandingHighFindings(register);
  const p12Blocked = hasUnexceptedR01HighFindings(p12Report);
  if (outstanding.length || p12Blocked) {
    console.error(
      `Production readiness BLOCKED: ${outstanding.length} deployment HIGH findings are not DONE${p12Blocked ? '; R01 P12 still records unexcepted HIGH findings' : ''}.`,
    );
    for (const finding of outstanding) {
      console.error(`  ${finding.id} [${finding.status}] ${finding.title}`);
    }
    console.error(
      'Do not deploy on the strength of green CI alone. Resolve the findings and reconcile the source registers; this check does not approve exceptions.',
    );
    process.exitCode = 1;
  } else {
    console.log('Production readiness: all registered HIGH findings are marked DONE.');
  }
}
