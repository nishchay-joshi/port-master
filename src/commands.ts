import { execFile } from 'node:child_process';
import * as path from 'node:path';
import { promisify } from 'node:util';
import * as vscode from 'vscode';
import { isProtected } from './protected';
import { relaunch } from './relaunch';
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

/** Asks, then stops the process. Resolves to true only if it was stopped. */
async function stop(
  entry: PortEntry,
  scanner: Scanner,
  tree: PortTree,
  ask = { verb: 'Stop', note: '' },
): Promise<boolean> {
  const { port, pid, name = 'unknown' } = entry;
  if (pid === undefined) {
    return false;
  }
  if (isProtected(entry)) {
    void vscode.window.showErrorMessage(`Port ${port} belongs to ${name}, a system process. Port Master won't stop it.`);
    return false;
  }
  let stopped = false;
  try {
    const current = await scanner.scan();
    // The list may be old: the process could have exited and its PID been reused.
    if (!current.some((e) => e.pid === pid && e.port === port && (e.name ?? 'unknown') === name)) {
      void vscode.window.showInformationMessage(`${name} is no longer listening on port ${port}.`);
      tree.refresh();
      return false;
    }
    const ports = current.filter((e) => e.pid === pid).map((e) => e.port);
    const choice = await vscode.window.showWarningMessage(
      `${ask.verb} ${name} (PID ${pid})?`,
      { modal: true, detail: `This closes port${ports.length > 1 ? 's' : ''} ${ports.join(', ')}.${ask.note}` },
      ask.verb,
    );
    if (choice !== ask.verb) {
      return false;
    }
    await kill(pid);
    // Wait up to 5 seconds for the process to release its ports.
    for (let attempt = 0; attempt < 10 && !stopped; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      stopped = !(await scanner.scan()).some((e) => e.pid === pid);
    }
    if (!stopped) {
      void vscode.window.showErrorMessage(`${name} (PID ${pid}) is still listening.`);
    }
  } catch (error) {
    void vscode.window.showErrorMessage(`Couldn't stop ${name} (PID ${pid}): ${(error as Error).message}`);
  }
  tree.refresh();
  return stopped;
}

async function restart(entry: PortEntry, scanner: Scanner, tree: PortTree): Promise<void> {
  const { pid, commandLine, name = 'unknown' } = entry;
  if (pid === undefined || !commandLine) {
    return;
  }
  const folders = await vscode.window.showOpenDialog({
    title: `Folder to restart ${name} in`,
    openLabel: 'Restart here',
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    defaultUri: vscode.workspace.workspaceFolders?.[0]?.uri,
  });
  if (!folders?.[0]) {
    return;
  }
  const cwd = folders[0];
  try {
    const launch = await relaunch(pid, commandLine);
    const note = `\n\nThen runs this in ${cwd.fsPath}, without the old environment variables:\n${commandLine}`;
    if (await stop(entry, scanner, tree, { verb: 'Restart', note })) {
      vscode.window.createTerminal({ name: `Port ${entry.port}`, cwd, ...launch }).show();
      // Give the server a moment to start listening again.
      setTimeout(() => tree.refresh(), 2000);
    }
  } catch (error) {
    void vscode.window.showErrorMessage(`Couldn't restart ${name}: ${(error as Error).message}`);
  }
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
    void vscode.window.showErrorMessage(`Port Master couldn't list ports: ${(error as Error).message}`);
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

async function setPinned(port: number, pinned: boolean): Promise<void> {
  const config = vscode.workspace.getConfiguration('portMaster');
  const ports = config.get<number[]>('pinnedPorts', []).filter((p) => p !== port);
  // Edit the list where it already lives. A new list goes in the open project.
  const existing = config.inspect<number[]>('pinnedPorts');
  const inProject =
    existing?.workspaceValue !== undefined ||
    (existing?.globalValue === undefined && Boolean(vscode.workspace.workspaceFolders?.length));
  try {
    await config.update(
      'pinnedPorts',
      pinned ? [...ports, port].sort((a, b) => a - b) : ports,
      inProject ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global,
    );
  } catch (error) {
    void vscode.window.showErrorMessage(`Couldn't save pinned ports: ${(error as Error).message}`);
  }
}

export function registerCommands(scanner: Scanner, tree: PortTree): vscode.Disposable[] {
  return [
    vscode.commands.registerCommand('portMaster.refresh', () => tree.refresh()),
    vscode.commands.registerCommand('portMaster.stop', (item?: PortItem) => item && stop(item.entry, scanner, tree)),
    vscode.commands.registerCommand('portMaster.restart', (item?: PortItem) => item && restart(item.entry, scanner, tree)),
    vscode.commands.registerCommand('portMaster.pin', (item?: PortItem) => item && setPinned(item.entry.port, true)),
    vscode.commands.registerCommand('portMaster.unpin', (item?: PortItem) => item && setPinned(item.entry.port, false)),
    vscode.commands.registerCommand('portMaster.killPort', () => killPort(scanner, tree)),
  ];
}
