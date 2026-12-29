import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { PortEntry, Scanner } from './types';

const run = promisify(execFile);
const options = {
  maxBuffer: 16 * 1024 * 1024,
  timeout: 15_000,
  // Without a UTF-8 locale, ps and lsof escape non-English characters.
  env: { ...process.env, LC_ALL: 'en_US.UTF-8' },
};

/** Parses `lsof -F pcn` output: one field per line, prefixed by its letter. */
export function parseLsof(output: string): PortEntry[] {
  const entries: PortEntry[] = [];
  let pid: number | undefined;
  let name: string | undefined;
  for (const line of output.split('\n')) {
    const value = line.slice(1);
    if (line[0] === 'p') {
      pid = Number(value);
      name = undefined;
    } else if (line[0] === 'c') {
      name = value.replace(/\\x20/g, ' ');
    } else if (line[0] === 'n') {
      const port = Number(value.slice(value.lastIndexOf(':') + 1));
      if (port > 0) {
        entries.push({ port, pid, name });
      }
    }
  }
  return entries;
}

export function parsePs(output: string): Map<number, string> {
  const commands = new Map<number, string>();
  for (const line of output.split('\n')) {
    const match = line.match(/^\s*(\d+)\s+(.+)$/);
    if (match) {
      commands.set(Number(match[1]), match[2]);
    }
  }
  return commands;
}

/** lsof and ps exit with 1 when nothing matches, which isn't a failure here. */
async function output(file: string, args: string[]): Promise<string> {
  try {
    return (await run(file, args, options)).stdout;
  } catch (error) {
    const failure = error as { code?: unknown; stdout?: string; stderr?: string };
    if (failure.code === 1 && (failure.stdout || !failure.stderr)) {
      return failure.stdout ?? '';
    }
    throw error;
  }
}

export const macScanner: Scanner = {
  async scan() {
    const entries = parseLsof(
      await output('/usr/sbin/lsof', ['+c', '0', '-nP', '-iTCP', '-sTCP:LISTEN', '-F', 'pcn']),
    );
    const pids = [...new Set(entries.map((entry) => entry.pid))];
    if (pids.length === 0) {
      return entries;
    }
    const commands = parsePs(await output('/bin/ps', ['-ww', '-o', 'pid=,command=', '-p', pids.join(',')]));
    return entries.map((entry) => ({ ...entry, commandLine: commands.get(entry.pid!) }));
  },
};
