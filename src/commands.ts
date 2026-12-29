import { execFile } from 'node:child_process';
import * as path from 'node:path';
import { promisify } from 'node:util';
import * as vscode from 'vscode';
import { PortEntry, Scanner } from './scanners/types';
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

async function stop(entry: PortEntry, scanner: Scanner, tree: PortTree): Promise<void> {
  const { port, pid, name = 'unknown' } = entry;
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

async function killPort(scanner: Scanner, tree: PortTree): Promise<void> {
  const input = await vscode.window.showInputBox({
    title: 'Kill Port',
    prompt: 'Port number',
    placeHolder: '3000',
    validateInput: (value) =>
      /^\d+$/.test(value.trim()) && Number(value) >= 1 && Number(value) <= 65535 ? undefined : 'Enter 1 to 65535',
  });
  if (input === undefined) {
    return;
  }
  const port = Number(input);
  let owners: PortEntry[];
  try {
    owners = (await scanner.scan()).filter((e) => e.port === port);
  } catch (error) {
    void vscode.window.showErrorMessage(`Port Boss couldn't list ports: ${(error as Error).message}`);
    return;
  }
  if (owners.length === 0) {
    void vscode.window.showInformationMessage(`Nothing is listening on port ${port}.`);
    return;
  }
  const known = owners.filter((e) => e.pid !== undefined);
  if (known.length === 0) {
    void vscode.window.showErrorMessage(`Can't tell which process holds port ${port}. It may belong to another user.`);
    return;
  }
  let [target] = known;
  if (known.length > 1) {
    const picked = await vscode.window.showQuickPick(
      known.map((entry) => ({ label: `${entry.name ?? 'unknown'} (PID ${entry.pid})`, entry })),
      { title: `Several processes share port ${port}` },
    );
    if (!picked) {
      return;
    }
    target = picked.entry;
  }
  await stop(target, scanner, tree);
}

export function registerCommands(scanner: Scanner, tree: PortTree): vscode.Disposable[] {
  return [
    vscode.commands.registerCommand('portBoss.refresh', () => tree.refresh()),
    vscode.commands.registerCommand('portBoss.stop', (item?: PortItem) => item && stop(item.entry, scanner, tree)),
    vscode.commands.registerCommand('portBoss.killPort', () => killPort(scanner, tree)),
  ];
}
