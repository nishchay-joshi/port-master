import { execFile } from 'node:child_process';
import * as path from 'node:path';
import { promisify } from 'node:util';
import { PortEntry, Scanner } from './types';

const run = promisify(execFile);
const options = { maxBuffer: 16 * 1024 * 1024, timeout: 15_000, windowsHide: true };

// Full paths, so a netstat.exe planted in a project folder is never run.
export const system32 = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32');

export interface ProcessInfo {
  name?: string;
  commandLine?: string;
}

export function parseNetstat(output: string): PortEntry[] {
  const entries: PortEntry[] = [];
  for (const line of output.split(/\r?\n/)) {
    const [protocol, local, foreign, , pid] = line.trim().split(/\s+/);
    // Listening sockets have an empty foreign address. The state column is
    // translated on some Windows languages, so it isn't used.
    if (protocol !== 'TCP' || (foreign !== '0.0.0.0:0' && foreign !== '[::]:0')) {
      continue;
    }
    const port = Number(local.slice(local.lastIndexOf(':') + 1));
    const id = Number(pid);
    if (port > 0 && Number.isInteger(id)) {
      entries.push({ port, pid: id > 0 ? id : undefined });
    }
  }
  return entries;
}

export function parseProcesses(json: string): Map<number, ProcessInfo> {
  const processes = new Map<number, ProcessInfo>();
  if (!json.trim()) {
    return processes;
  }
  const data = JSON.parse(json);
  for (const item of Array.isArray(data) ? data : [data]) {
    processes.set(item.ProcessId, {
      name: item.Name?.replace(/\.exe$/i, '') || undefined,
      commandLine: item.CommandLine || undefined,
    });
  }
  return processes;
}

const query =
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; ' +
  'Get-CimInstance Win32_Process | Select-Object ProcessId,Name,CommandLine | ConvertTo-Json -Compress';

export const windowsScanner: Scanner = {
  async scan() {
    const [netstat, powershell] = await Promise.all([
      run(path.join(system32, 'netstat.exe'), ['-ano'], options),
      run(
        path.join(system32, 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
        ['-NoProfile', '-NonInteractive', '-Command', query],
        options,
      ),
    ]);
    const processes = parseProcesses(powershell.stdout);
    return parseNetstat(netstat.stdout).map((entry) => ({
      ...entry,
      ...(entry.pid === undefined ? {} : processes.get(entry.pid)),
    }));
  },
};
