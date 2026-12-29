import { execFile } from 'node:child_process';
import * as path from 'node:path';
import { promisify } from 'node:util';
import * as vscode from 'vscode';
import { Scanner } from './scanners/types';
import { system32 } from './scanners/windows';
import { PortItem, PortTree } from './view/portTree';

const run = promisify(execFile);

async function kill(pid: number): Promise<void> {
  if (process.platform === 'win32') {
    await run(path.join(system32, 'taskkill.exe'), ['/PID', String(pid), '/F'], { windowsHide: true });
  } else {
    process.kill(pid, 'SIGTERM');
  }
}

async function stop(item: PortItem, scanner: Scanner, tree: PortTree): Promise<void> {
  const { port, pid, name = 'unknown' } = item.entry;
  if (pid === undefined) {
    return;
  }
  try {
    const current = await scanner.scan();
    // The list may be old: the process could have exited and its PID been reused.
    if (!current.some((e) => e.pid === pid && e.port === port && (e.name ?? 'unknown') === name)) {
      void vscode.window.showInformationMessage(`${name} is no longer listening on port ${port}.`);
      tree.refresh();
      return;
    }
    const ports = current.filter((e) => e.pid === pid).map((e) => e.port);
    const choice = await vscode.window.showWarningMessage(
      `Stop ${name} (PID ${pid})?`,
      { modal: true, detail: `This closes port${ports.length > 1 ? 's' : ''} ${ports.join(', ')}.` },
      'Stop',
    );
    if (choice !== 'Stop') {
      return;
    }
    await kill(pid);
    // Give the process a moment to release its ports before listing again.
    await new Promise((resolve) => setTimeout(resolve, 500));
  } catch (error) {
    void vscode.window.showErrorMessage(`Couldn't stop ${name} (PID ${pid}): ${(error as Error).message}`);
  }
  tree.refresh();
}

export function registerCommands(scanner: Scanner, tree: PortTree): vscode.Disposable[] {
  return [
    vscode.commands.registerCommand('portBoss.refresh', () => tree.refresh()),
    vscode.commands.registerCommand('portBoss.stop', (item?: PortItem) => item && stop(item, scanner, tree)),
  ];
}
