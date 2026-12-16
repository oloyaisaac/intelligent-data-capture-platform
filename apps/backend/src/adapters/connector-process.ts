import { spawn } from 'node:child_process';

/**
 * Bounded one-shot subprocess transport. A dedicated uid/gid reduces filesystem and signal access
 * when configured (required in production), but this is still not a full sandbox: network access and
 * request data are available to the connector, and filesystem isolation depends on deployment mounts.
 * The standard first-party registry uses it; explicitly injected registries can still run in-process.
 */
export class ConnectorProcess {
  private active = 0;

  constructor(
    private readonly executable: string,
    private readonly args: readonly string[],
    private readonly limits: {
      maxConcurrent: number;
      timeoutMs: number;
      maxInputBytes: number;
      maxOutputBytes: number;
      /** Optional dedicated OS identity; production Compose configures a separate connector user. */
      uid?: number;
      gid?: number;
    },
  ) {
    for (const value of Object.values(limits)) {
      if (value === undefined) continue;
      if (!Number.isSafeInteger(value) || value < 1) throw new Error('Invalid process limit');
    }
    if ((limits.uid === undefined) !== (limits.gid === undefined)) {
      throw new Error('Connector subprocess UID and GID must be configured together');
    }
    if (limits.uid !== undefined && process.platform === 'win32') {
      throw new Error('Dedicated connector subprocess identities require POSIX');
    }
  }

  async invoke(request: unknown): Promise<unknown> {
    let serialized: string;
    try {
      const encoded = JSON.stringify(request);
      if (typeof encoded !== 'string') throw new Error('Invalid request');
      serialized = encoded;
    } catch {
      throw new Error('Connector invocation failed');
    }
    if (Buffer.byteLength(serialized) > this.limits.maxInputBytes) {
      throw new Error('Connector invocation failed');
    }
    if (this.active >= this.limits.maxConcurrent) throw new Error('Connector invocation busy');

    let child;
    try {
      child = spawn(this.executable, [...this.args], {
        env: {},
        stdio: ['pipe', 'pipe', 'ignore'],
        // Give ordinary descendants their own process group on POSIX so timeout cleanup can
        // signal the group without touching the API's group. This is not a security boundary.
        detached: process.platform !== 'win32',
        windowsHide: true,
        ...(this.limits.uid !== undefined && this.limits.gid !== undefined
          ? { uid: this.limits.uid, gid: this.limits.gid }
          : {}),
      });
    } catch {
      throw new Error('Connector invocation failed');
    }
    this.active += 1;

    return new Promise<unknown>((resolve, reject) => {
      let settled = false;
      let outputBytes = 0;
      const chunks: Buffer[] = [];
      let failed = false;
      const fail = () => {
        failed = true;
        if (!settled) {
          settled = true;
          reject(new Error('Connector invocation failed'));
        }
        // Keep the concurrency slot until the OS reports the process closed.
        if (child.exitCode === null && child.signalCode === null) {
          try {
            if (process.platform !== 'win32' && child.pid) {
              process.kill(-child.pid, 'SIGKILL');
            } else {
              child.kill('SIGKILL');
            }
          } catch {
            // A failed group signal is not proof the leader has exited. Try it directly; the slot
            // stays occupied until close. Descendants may survive either attempt.
            try {
              child.kill('SIGKILL');
            } catch {
              // No further cleanup can be guaranteed here.
            }
          }
        }
      };
      const timer = setTimeout(fail, this.limits.timeoutMs);
      timer.unref();
      child.once('error', fail);
      child.stdin.on('error', fail);
      child.stdout.on('error', fail);
      child.stdout.on('data', (chunk: Buffer) => {
        if (failed) return;
        outputBytes += chunk.length;
        if (outputBytes > this.limits.maxOutputBytes) {
          fail();
          return;
        }
        chunks.push(chunk);
      });
      child.once('close', (code, signal) => {
        clearTimeout(timer);
        this.active -= 1;
        if (settled) return;
        if (failed || code !== 0 || signal !== null) {
          fail();
          return;
        }
        try {
          const response: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (!response || typeof response !== 'object' || Array.isArray(response)) {
            throw new Error('Invalid response');
          }
          const message = response as Record<string, unknown>;
          if (message.ok !== true || !Object.hasOwn(message, 'value')) {
            throw new Error('Invalid response');
          }
          settled = true;
          resolve(message.value);
        } catch {
          fail();
        }
      });
      child.stdin.end(serialized);
    });
  }
}
