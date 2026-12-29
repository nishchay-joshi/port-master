import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { PortEntry, Scanner } from './types';

const run = promisify(execFile);

/** Parses `ss -ltnpH` output. */
export function parseSs(output: string): PortEntry[] {
  const entries: PortEntry[] = [];
  for (const line of output.split('\n')) {
    const local = line.trim().split(/\s+/)[3];
    if (!local) {
      continue;
    }
    const port = Number(local.slice(local.lastIndexOf(':') + 1));
    if (!(port > 0)) {
      continue;
    }
    // One socket can be shared by several processes. Other users' processes
    // are not listed at all, so those ports have no owner.
    const owners = [...line.matchAll(/\("((?:[^"\\]|\\.)*)",pid=(\d+)/g)];
    if (owners.length === 0) {
      entries.push({ port });
    }
    for (const [, name, pid] of owners) {
      entries.push({ port, pid: Number(pid), name });
    }
  }
  return entries;
}

async function commandLine(pid: number): Promise<string | undefined> {
  try {
    const raw = await readFile(`/proc/${pid}/cmdline`, 'utf8');
    return raw.replace(/\0+$/, '').replace(/\0/g, ' ') || undefined;
  } catch {
    return undefined;
  }
}

export const linuxScanner: Scanner = {
  async scan() {
    const { stdout } = await run('ss', ['-ltnpH'], { maxBuffer: 16 * 1024 * 1024, timeout: 15_000 });
    return Promise.all(
      parseSs(stdout).map(async (entry) => ({
        ...entry,
        commandLine: entry.pid === undefined ? undefined : await commandLine(entry.pid),
      })),
    );
  },
};
