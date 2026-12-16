#!/usr/bin/env node
/** The supported manual Compose production path. Readiness is checked before Docker is invoked. */
import { spawnSync } from 'node:child_process';

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.error) {
    console.error(`Could not start ${command}: ${result.error.message}`);
    process.exit(result.status ?? 1);
  }
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const envFile = process.argv[2] ?? '.env.compose';
run(process.execPath, ['scripts/check-production-readiness.mjs']);
run('docker', ['compose', '--env-file', envFile, 'config', '--quiet']);
run('docker', ['compose', '--env-file', envFile, 'up', '--build', '--detach']);
