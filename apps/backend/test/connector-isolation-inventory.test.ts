import { resolve } from 'node:path';
import { ConnectorProcess } from '../src/adapters/connector-process';

/**
 * P8 — connector isolation inventory.
 *
 * The subprocess transport is fault containment, not a sandbox, and the production code says so in
 * as many words. These tests measure what that actually means, so the review can record facts
 * rather than a claim. Each assertion below is chosen to be the *strongest true statement* about the
 * current design; where the design provides no protection, the test asserts the exposure instead of
 * pretending otherwise, because an inventory that only lists the good news is not an inventory.
 */
const probe = resolve(__dirname, 'fixtures/connector-p8-probe.js');
const limits = { maxConcurrent: 1, timeoutMs: 5000, maxInputBytes: 4096, maxOutputBytes: 8192 };
const transport = new ConnectorProcess(process.execPath, [probe], limits);

interface Reached {
  count: number;
  names: string[];
  leaked: string[];
}

describe('P8 connector child isolation inventory', () => {
  it('does not inherit the parent environment', async () => {
    const previous = process.env.IDCP_TEST_PARENT_SECRET;
    process.env.IDCP_TEST_PARENT_SECRET = 'synthetic-parent-secret';
    try {
      const reached = await transport.invoke({ action: 'environment' });
      const actual = reached as Reached;
      // `env: {}` in the transport strips everything, including NODE_ENV and PATH.
      expect(actual.names).not.toContain('IDCP_TEST_PARENT_SECRET');
      expect(actual.leaked).toEqual([]);
      // Empty is the current behaviour; assert it precisely so a future Node default shows up here.
      expect(actual.count).toBe(0);
    } finally {
      if (previous === undefined) delete process.env.IDCP_TEST_PARENT_SECRET;
      else process.env.IDCP_TEST_PARENT_SECRET = previous;
    }
  }, 20_000);

  it('runs with the same OS privileges as the parent', async () => {
    const reached = (await transport.invoke({
      action: 'privileges',
      parentUid: typeof process.getuid === 'function' ? process.getuid() : null,
    })) as { uid: number | null; sameUidAsParent: boolean | null; hostname: string };

    if (typeof process.getuid === 'function') {
      // Stated as an expectation so that a future change to drop privileges (or a container that
      // does it) is a deliberate decision recorded here, not a surprise.
      expect(reached.uid).toBe(process.getuid());
      expect(reached.sameUidAsParent).toBe(true);
    }
    expect(reached.hostname).toBeTruthy();
  }, 20_000);

  it('can read a host file the parent can read', async () => {
    // The application's own package manifest is a stand-in for any readable host file, including a
    // SQLite database or .env. Reaching it proves the child is not confined to a working directory.
    const target = resolve(__dirname, '../../../package.json');
    const reached = (await transport.invoke({ action: 'filesystem-read', path: target })) as {
      readable: boolean;
      size?: number;
    };
    expect(reached.readable).toBe(true);
    expect(reached.size).toBeGreaterThan(0);
  }, 20_000);

  it('can list the application source tree', async () => {
    const reached = (await transport.invoke({
      action: 'list-directory',
      path: resolve(__dirname, '..'),
    })) as { readable: boolean; entries?: string[] };
    expect(reached.readable).toBe(true);
    expect(reached.entries?.length).toBeGreaterThan(0);
  }, 20_000);

  it('can write outside its own directory', async () => {
    const reached = (await transport.invoke({ action: 'filesystem-write' })) as {
      writable: boolean;
    };
    // `writable: true` is the honest current answer. It is recorded, not celebrated.
    expect(reached.writable).toBe(true);
  }, 20_000);

  it('can attempt an outbound network connection', async () => {
    const reached = (await transport.invoke({ action: 'network' })) as {
      canAttemptNetwork: boolean;
    };
    // The probe connects to a closed local port, so the machine needs no internet for this test.
    expect(reached.canAttemptNetwork).toBe(true);
  }, 20_000);

  it('reports a working directory that is the parent process cwd, not an isolated root', async () => {
    const reached = (await transport.invoke({ action: 'cwd' })) as { cwd: string };
    expect(reached.cwd).toBe(process.cwd());
  }, 20_000);
});
