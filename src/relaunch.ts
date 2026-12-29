import { readFile } from 'node:fs/promises';
import * as path from 'node:path';
import { system32 } from './scanners/windows';

export interface Launch {
  shellPath: string;
  shellArgs: string[] | string;
}

// Runs the command, then leaves a shell open so its output stays readable.
const stayOpen = 'exec "${SHELL:-/bin/sh}"';

/** How to run a process's command again. Call this before stopping it. */
export async function relaunch(pid: number, commandLine: string): Promise<Launch> {
  if (process.platform === 'win32') {
    // With /s, cmd strips only the outer quotes and keeps the rest as written.
    return { shellPath: path.join(system32, 'cmd.exe'), shellArgs: `/d /s /k "${commandLine}"` };
  }
  if (process.platform === 'linux') {
    // /proc keeps the arguments apart, so none of them is read as shell syntax.
    const argv = (await readFile(`/proc/${pid}/cmdline`, 'utf8')).replace(/\0$/, '').split('\0');
    return { shellPath: '/bin/sh', shellArgs: ['-c', `"$@"; ${stayOpen}`, 'sh', ...argv] };
  }
  // macOS only reports the arguments joined by spaces.
  return { shellPath: '/bin/sh', shellArgs: ['-c', `${commandLine}\n${stayOpen}`] };
}
