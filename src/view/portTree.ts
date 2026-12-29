import * as vscode from 'vscode';
import { isProtected } from '../protected';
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
    const locked = isProtected(entry);
    const note = locked ? '\nSystem process, so it can\'t be stopped from here' : '';
    this.tooltip = `Port ${entry.port}\nProcess: ${name}\nPID: ${entry.pid ?? 'unavailable'}${note}\n\n${command}`;
    // Words that package.json matches to decide which buttons a row gets.
    // Stop needs a known process. Restart also needs its command line.
    const flags = [pinned ? 'pinned' : 'unpinned'];
    if (entry.pid !== undefined && !locked) {
      flags.push('stoppable');
      if (entry.commandLine) {
        flags.push('restartable');
      }
    }
    this.contextValue = flags.join(' ');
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
