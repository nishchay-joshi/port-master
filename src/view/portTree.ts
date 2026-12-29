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

/** Holds the rows that can't be stopped, collapsed until the user opens it. */
export class SystemGroup extends vscode.TreeItem {
  // A fixed id keeps the group open or closed across refreshes.
  readonly id = 'system';
  readonly iconPath = new vscode.ThemeIcon('lock');
  readonly tooltip = "Your computer needs these, so they can't be stopped from here.";

  constructor(readonly children: PortItem[]) {
    super('System processes', vscode.TreeItemCollapsibleState.Collapsed);
    this.description = String(children.length);
  }
}

type Row = PortItem | SystemGroup;

export class PortTree implements vscode.TreeDataProvider<Row> {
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

  getTreeItem(item: Row): vscode.TreeItem {
    return item;
  }

  /** Scans on first display, then only after refresh(). */
  async getChildren(item?: Row): Promise<Row[]> {
    if (item) {
      return item instanceof SystemGroup ? item.children : [];
    }
    this.entries ??= this.scanner.scan().catch((error: Error) => {
      void vscode.window.showErrorMessage(`Port Master couldn't list ports: ${error.message}`);
      return [];
    });
    // Until the first scan finishes, the empty view says "Scanning…".
    void this.entries.then(() => vscode.commands.executeCommand('setContext', 'portMaster.scanned', true));
    const pinned = new Set(vscode.workspace.getConfiguration('portMaster').get<number[]>('pinnedPorts', []));
    // The sort is stable, so each half stays in port order.
    const items = [...(await this.entries)]
      .sort((a, b) => Number(pinned.has(b.port)) - Number(pinned.has(a.port)))
      .map((entry) => new PortItem(entry, pinned.has(entry.port)));
    const system = items.filter((row) => isProtected(row.entry));
    const others = items.filter((row) => !isProtected(row.entry));
    return system.length > 0 ? [...others, new SystemGroup(system)] : others;
  }
}
