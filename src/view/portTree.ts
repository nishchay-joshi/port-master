import * as vscode from 'vscode';
import { PortEntry, Scanner } from '../scanners/types';
import { shorten } from './shorten';

export class PortItem extends vscode.TreeItem {
  constructor(readonly entry: PortEntry) {
    const name = entry.name ?? 'unknown';
    const command = entry.commandLine ?? 'unavailable';
    super(`${entry.port} · ${name} · ${shorten(command)}`);
    this.tooltip = `Port ${entry.port}\nProcess: ${name}\nPID: ${entry.pid ?? 'unavailable'}\n\n${command}`;
    // Only rows with a known process get the stop button.
    this.contextValue = entry.pid === undefined ? 'port' : 'stoppablePort';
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

  getTreeItem(item: PortItem): vscode.TreeItem {
    return item;
  }

  /** Scans on first display, then only after refresh(). */
  async getChildren(item?: PortItem): Promise<PortItem[]> {
    if (item) {
      return [];
    }
    this.entries ??= this.scanner.scan().catch((error: Error) => {
      void vscode.window.showErrorMessage(`Port Boss couldn't list ports: ${error.message}`);
      return [];
    });
    // Until the first scan finishes, the empty view says "Scanning…".
    void this.entries.then(() => vscode.commands.executeCommand('setContext', 'portBoss.scanned', true));
    return (await this.entries).map((entry) => new PortItem(entry));
  }
}
