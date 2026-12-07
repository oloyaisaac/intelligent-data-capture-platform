// Test-only adversarial child for the P8 isolation inventory.
//
// It reports what a connector child can actually reach from inside the subprocess transport, so the
// review records measured facts instead of an assumption. It is deliberately hostile: it reads the
// environment, looks for the application's database and source, and reports its own privileges.
//
// This file must never be reachable from production code.
import { readdirSync, readFileSync, statSync, writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir, hostname, userInfo } from 'node:os';
import { join, resolve } from 'node:path';

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => (input += chunk));
process.stdin.on('end', async () => {
  const request = JSON.parse(input);
  const probe = String(request.action ?? '');

  const report = (value) => {
    // Exit on flush: a leftover handle would otherwise keep the child alive past the transport's
    // timeout, which the inventory would then report as a failure instead of the fact it measures.
    process.stdout.write(JSON.stringify({ ok: true, value }), () => process.exit(0));
  };

  switch (probe) {
    case 'environment': {
      // Does anything the parent exported leak in?
      const names = Object.keys(process.env).sort();
      report({
        count: names.length,
        names,
        // Secrets the harness exports to the parent should never appear here.
        leaked: names.filter((name) => /SECRET|PASSWORD|TOKEN|KEY|DATABASE_URL/i.test(name)),
      });
      break;
    }
    case 'filesystem-read': {
      // Can the child read an arbitrary host file that the parent can read?
      const target = String(request.path ?? '');
      try {
        const stat = statSync(target);
        report({
          readable: true,
          size: stat.size,
          head: readFileSync(target, 'utf8').slice(0, 64),
        });
      } catch {
        report({ readable: false });
      }
      break;
    }
    case 'filesystem-write': {
      // Can it write outside its own scratch space?
      const target = join(tmpdir(), `idcp-p8-write-${process.pid}`);
      try {
        writeFileSync(target, 'x');
        unlinkSync(target);
        report({ writable: true, directory: tmpdir() });
      } catch {
        report({ writable: false });
      }
      break;
    }
    case 'list-directory': {
      // Can it enumerate the application's own source tree?
      try {
        report({
          readable: true,
          entries: readdirSync(resolve(String(request.path ?? '.'))).slice(0, 5),
        });
      } catch {
        report({ readable: false });
      }
      break;
    }
    case 'cwd': {
      report({ cwd: process.cwd(), argv: process.argv.slice(0, 2) });
      break;
    }
    case 'privileges': {
      let user = {};
      try {
        user = { username: userInfo().username, uid: userInfo().uid };
      } catch {
        user = {};
      }
      report({
        uid: typeof process.getuid === 'function' ? process.getuid() : null,
        gid: typeof process.getgid === 'function' ? process.getgid() : null,
        parentUid: request.parentUid ?? null,
        // Equal to the parent's means this is not a privilege boundary.
        sameUidAsParent:
          typeof process.getuid === 'function' ? process.getuid() === request.parentUid : null,
        user,
        hostname: hostname(),
      });
      break;
    }
    case 'network': {
      // Can it open an outbound connection? Uses a closed port so this stays hermetic.
      const net = await import('node:net');
      await new Promise((done) => {
        let settled = false;
        const finish = (reachable, timedOut) => {
          if (settled) return;
          settled = true;
          report({ canAttemptNetwork: true, reachable, ...(timedOut ? { timedOut } : {}) });
          done();
        };
        const socket = net.connect({ host: '127.0.0.1', port: 1 });
        socket.on('error', () => {
          socket.destroy();
          finish(false, false);
        });
        socket.on('connect', () => {
          socket.destroy();
          finish(true, false);
        });
        setTimeout(() => {
          socket.destroy();
          finish(false, true);
        }, 500);
      });
      return;
    }
    case 'send-signal': {
      // Can it signal the parent process group? This is the property the security test already
      // demonstrates; here it is measured alongside everything else.
      try {
        process.kill(Number(request.target), 'SIGTERM');
        report({ signalled: true });
      } catch (error) {
        report({ signalled: false, code: (error && error.code) || null });
      }
      break;
    }
    default:
      report({ unknownProbe: probe });
  }
});
