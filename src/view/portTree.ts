import * as vscode from 'vscode';
import { PortEntry, Scanner } from '../scanners/types';
import { shorten } from './shorten';

export class PortItem extends vscode.TreeItem {
  constructor(readonly entry: PortEntry, pinned = false) {
    const name = entry.name ?? 'unknown';
    const command = entry.commandLine ?? 'unavailable';
    super(`${entry.port} · ${name} · ${shorten(command)}`);
    if (pinned) {
      this.iconPath = new vscode.ThemeIcon('star-full');
    }
    this.tooltip = `Port ${entry.port}\nProcess: ${name}\nPID: ${entry.pid ?? 'unavailable'}\n\n${command}`;
    // Stop needs a known process. Restart also needs its command line.
    this.contextValue = entry.pid === undefined ? 'port' : entry.commandLine ? 'restartablePort' : 'stoppablePort';
  }
}

export class PortTree implements vscode.TreeDataProvider<PortItem> {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  private entries: Promise<PortEntry[]> | undefined;

  constructor(private readonly scanner: Scanner) {}

  refresh(): void {
    this.entries = undefined;
    this.changed.fire();
  }

  /** Reorders the rows without scanning again. */
  redraw(): void {
    this.changed.fire();
  }

  getTreeItem(item: PortItem): vscode.TreeItem {
    return item;
  }

  /** Scans on first display, then only after refresh(). */
  async getChildren(item?: PortItem): Promise<PortItem[]> {
    if (item) {
      return [];
    }
    this.entries ??= this.scanner.scan().catch((error: Error) => {
      void vscode.window.showErrorMessage(`Port Master couldn't list ports: ${error.message}`);
      return [];
    });
    // Until the first scan finishes, the empty view says "Scanning…".
    void this.entries.then(() => vscode.commands.executeCommand('setContext', 'portMaster.scanned', true));
    const pinned = new Set(vscode.workspace.getConfiguration('portMaster').get<number[]>('pinnedPorts', []));
    // The sort is stable, so each half stays in port order.
    return [...(await this.entries)]
      .sort((a, b) => Number(pinned.has(b.port)) - Number(pinned.has(a.port)))
      .map((entry) => new PortItem(entry, pinned.has(entry.port)));
  }
}
