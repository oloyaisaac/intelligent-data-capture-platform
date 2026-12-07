import { SqliteDatabase } from '../../src/db/sqlite';
import { JobsRepository } from '../../src/repositories/system-repo';

// Test-only subprocess. Parent starts all participants before allowing any claims.
const path = process.argv[2];
if (!path || !process.send) throw new Error('Database path and IPC channel are required');
const db = new SqliteDatabase({ path });
const jobs = new JobsRepository(db);
process.on('message', async (message: unknown) => {
  if (message !== 'start') return;
  const claimed: string[] = [];
  try {
    for (;;) {
      const fence = `fixture-${process.pid}-${Date.now()}-${Math.random()}`;
      const job = await jobs.claimNext({ owner: `fixture-${process.pid}`, fence });
      if (!job) break;
      claimed.push(job.id);
      if (!(await jobs.markSucceeded(job.id, job.attempts, fence))) {
        throw new Error('Claim became obsolete before completion');
      }
    }
    await db.close();
    process.send?.({ type: 'done', claimed }, () => process.disconnect());
  } catch (error) {
    await db.close().catch(() => undefined);
    process.send?.(
      { type: 'error', error: error instanceof Error ? error.message : String(error) },
      () => process.disconnect(),
    );
  }
});
process.send({ type: 'ready' });
