import * as vscode from 'vscode';
import { registerCommands } from './commands';
import { createScanner } from './scanners';
import { PortTree } from './view/portTree';

export function activate(context: vscode.ExtensionContext): void {
  const scanner = createScanner();
  const tree = new PortTree(scanner);
  context.subscriptions.push(
    vscode.window.registerTreeDataProvider('portMaster.ports', tree),
    ...registerCommands(scanner, tree),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('portMaster.pinnedPorts')) {
        tree.redraw();
      }
    }),
  );
}
