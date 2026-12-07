import { randomUUID } from 'node:crypto';
import { DocumentsRepository } from '../src/repositories/document-repo';
import { JobsRepository } from '../src/repositories/system-repo';
import { WorkerRecoveryRepository } from '../src/repositories/worker-recovery-repo';
import { createHarness, registerAccount, uploadDocument, type Harness } from './helpers';

/**
 * P6: two workers must not both commit results for the same job.
 *
 * These tests exercise the fencing contract directly, because that is the property the architecture
 * brief asks about: a claim that has been superseded must be unable to write. The scenario being
 * modelled is a worker that is slow rather than dead — it wakes up after an operator has legitimately
 * recovered its job, and its late write must be rejected rather than silently overwriting the new
 * owner's work.
 */
describe('job claim fencing (P6)', () => {
  let harness: Harness;

  beforeAll(async () => {
    harness = await createHarness();
  });

  afterAll(async () => {
    await harness.close();
  });

  const identity = (label: string) => ({ owner: label, fence: `${label}-${randomUUID()}` });

  const staleHeartbeat = async (jobId: string): Promise<void> => {
    await harness.db.execute('UPDATE jobs SET heartbeat_at = ? WHERE id = ?', [
      new Date(Date.now() - 10 * 60_000).toISOString(),
      jobId,
    ]);
  };

  it('rejects completion from a claim that recovery has superseded', async () => {
    // Note on what this test proves: the attempt number alone also rejects this write, because
    // recovery resets the row to `queued`. The job-level fence is still load-bearing for the
    // same-attempt case exercised in the final test below, and this test documents the ordinary
    // recovery path that users' operators will take.
    const account = await registerAccount(harness);
    const upload = await uploadDocument(harness, account);
    const documentId = upload.json<{ id: string }>().id;
    const jobs = new JobsRepository(harness.db);
    const job = (await jobs.listForDocument(documentId))[0]!;

    // Worker A claims and then appears to die: its heartbeat ages out.
    const a = identity('worker-a');
    expect((await jobs.claimNext(a))?.id).toBe(job.id);
    await staleHeartbeat(job.id);

    // An operator recovers it, which is only permitted because the heartbeat is stale.
    expect(
      await new WorkerRecoveryRepository(harness.db).requeueWithAudit({
        id: job.id,
        attempt: 1,
        operatorReference: 'operator-test',
        incidentReference: 'INC-fence',
      }),
    ).toBe(true);

    // Worker A wakes up and tries to publish. It must not.
    expect(await jobs.markSucceeded(job.id, 1, a.fence)).toBe(false);
    expect((await jobs.findById(job.id))?.status).toBe('queued');

    // Worker B takes the claim and succeeds; A's fence stays worthless.
    const b = identity('worker-b');
    expect((await jobs.claimNext(b))?.id).toBe(job.id);
    expect(await jobs.markSucceeded(job.id, 1, a.fence)).toBe(false);
    expect(await jobs.markSucceeded(job.id, 2, b.fence)).toBe(true);
    expect((await jobs.findById(job.id))?.status).toBe('succeeded');
  });

  it('refuses to recover a claim whose owner is still heartbeating', async () => {
    const account = await registerAccount(harness);
    const upload = await uploadDocument(harness, account);
    const documentId = upload.json<{ id: string }>().id;
    const jobs = new JobsRepository(harness.db);
    const job = (await jobs.listForDocument(documentId))[0]!;

    const live = identity('live-worker');
    expect((await jobs.claimNext(live))?.id).toBe(job.id);

    // The worker is alive and reporting. Recovery must not steal the job from under it.
    expect(await jobs.heartbeat(job.id, live.fence)).toBe(true);
    expect(
      await new WorkerRecoveryRepository(harness.db).requeueWithAudit({
        id: job.id,
        attempt: 1,
        operatorReference: 'operator-test',
        incidentReference: 'INC-live',
      }),
    ).toBe(false);
    expect((await jobs.findById(job.id))?.status).toBe('running');

    // A heartbeat carrying a superseded fence is rejected, which is how a worker notices.
    expect(await jobs.heartbeat(job.id, 'not-my-fence')).toBe(false);
  });

  it('rejects a write from a different claim at the same attempt number', async () => {
    // This is the case the fence exists for and the attempt number cannot cover: two distinct
    // claims on the same attempt. Without a fence both look identical to the row, so whichever
    // process finishes last would win. The token is the only thing that separates them.
    const account = await registerAccount(harness);
    const upload = await uploadDocument(harness, account);
    const documentId = upload.json<{ id: string }>().id;
    const jobs = new JobsRepository(harness.db);
    const job = (await jobs.listForDocument(documentId))[0]!;

    const owner = identity('owner');
    const claimed = await jobs.claimNext(owner);
    expect(claimed?.id).toBe(job.id);
    // `claimNext` increments attempts; the claim's own attempt number is what every write presents.
    const attempt = claimed!.attempts;

    // A second, foreign token for the *same* attempt must be refused at every level.
    const foreign = `forged-${randomUUID()}`;
    expect(await jobs.heartbeat(job.id, foreign)).toBe(false);
    expect(await jobs.markSucceeded(job.id, attempt, foreign)).toBe(false);
    expect(await jobs.markFailed(job.id, attempt, foreign, 'forged failure')).toBeNull();
    expect((await jobs.findById(job.id))?.status).toBe('running');

    // The true owner still finishes normally.
    expect(await jobs.markSucceeded(job.id, attempt, owner.fence)).toBe(true);
  });

  it('rejects the document publish from a superseded claim even when OCR already succeeded', async () => {
    const account = await registerAccount(harness);
    const upload = await uploadDocument(harness, account);
    const documentId = upload.json<{ id: string }>().id;
    const jobs = new JobsRepository(harness.db);
    const job = (await jobs.listForDocument(documentId))[0]!;

    const slow = identity('slow-worker');
    expect((await jobs.claimNext(slow))?.id).toBe(job.id);
    await harness.db.execute(
      "UPDATE documents SET status = 'processing', updated_at = ? WHERE id = ?",
      [new Date().toISOString(), documentId],
    );

    // The claim is fenced out at the job level first, then the document publish is attempted.
    await staleHeartbeat(job.id);
    await new WorkerRecoveryRepository(harness.db).requeueWithAudit({
      id: job.id,
      attempt: 1,
      operatorReference: 'operator-test',
      incidentReference: 'INC-publish',
    });

    const published = await harness.db.transaction((tx) =>
      new DocumentsRepository(tx).finishProcessing(
        account.organisationId,
        documentId,
        'extracted',
        'invoice',
        { jobId: job.id, attempt: 1, fence: slow.fence },
      ),
    );
    expect(published).toBeFalsy();
    const document = await harness.db.one<{ status: string }>(
      'SELECT status FROM documents WHERE id = ?',
      [documentId],
    );
    expect(document?.status).toBe('processing');
  });
});
