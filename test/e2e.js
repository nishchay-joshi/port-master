// End-to-end check: real processes, the real OS tools and the built extension,
// with a small stand-in for the VS Code API. Only stops processes it started.
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..');
const log = path.join(root, 'e2e-result.txt');
const keep = !process.argv.includes('--no-keep');
let failures = 0;
fs.writeFileSync(log, '');
const say = (text) => {
  console.log(text);
  fs.appendFileSync(log, text + '\n');
};
const check = (ok, what) => {
  if (!ok) failures++;
  say(`${ok ? 'PASS' : 'FAIL'}  ${what}`);
};

// ---- stand-in for the VS Code API ----
const ui = { answer: 'Stop', warnings: [], infos: [], errors: [], commands: {}, pinned: {}, input: '', folder: os.tmpdir(), terminals: [] };
const vscode = {
  TreeItem: class { constructor(label) { this.label = label; } },
  TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
  EventEmitter: class { event = () => {}; fire() {} },
  ConfigurationTarget: { Global: 'globalValue', Workspace: 'workspaceValue' },
  ThemeIcon: class { constructor(id) { this.id = id; } },
  workspace: {
    getConfiguration: () => ({
      get: (_, fallback) => ui.pinned.workspaceValue ?? ui.pinned.globalValue ?? fallback,
      inspect: () => ui.pinned,
      update: async (_, value, target) => { ui.pinned[target] = value; },
    }),
    workspaceFolders: [{ uri: { fsPath: os.tmpdir() } }],
    onDidChangeConfiguration: () => ({}),
  },
  window: {
    registerTreeDataProvider: (_, tree) => { ui.tree = tree; },
    showWarningMessage: async (message, options) => {
      ui.warnings.push(`${message} ${options.detail}`);
      return ui.answer;
    },
    showInformationMessage: async (message) => ui.infos.push(message),
    showErrorMessage: async (message) => ui.errors.push(message),
    showInputBox: async () => ui.input,
    showQuickPick: async (items) => items[0],
    showOpenDialog: async () => ui.folder && [{ fsPath: ui.folder }],
    createTerminal: (options) => {
      // Stands in for the terminal by running the same program and arguments.
      const text = typeof options.shellArgs === 'string';
      spawn(options.shellPath, text ? [options.shellArgs] : options.shellArgs, {
        cwd: options.cwd.fsPath, stdio: 'ignore', windowsVerbatimArguments: text,
      });
      ui.terminals.push(options);
      return { show() {} };
    },
  },
  commands: {
    registerCommand: (name, run) => { ui.commands[name] = run; },
    executeCommand: async () => {},
  },
};
const load = Module._load;
Module._load = function (request, ...rest) {
  return request === 'vscode' ? vscode : load.call(this, request, ...rest);
};

// ---- test servers ----
// Restart can't keep paths with spaces intact on macOS (see the README limits).
const prefix = process.platform === 'darwin' ? 'port-master-e2e-' : 'port master e2e ';
const folder = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
const script = path.join(folder, 'server.js');
fs.writeFileSync(script, `
const net = require('node:net');
const hosts = process.argv[3].split(',');
const ports = [];
let udp;
const report = () => { if (ports.length === hosts.length) console.log(JSON.stringify({ ports, udp })); };
const listen = () => hosts.forEach((host, i) => {
  const server = net.createServer().listen(0, host, () => { ports[i] = server.address().port; report(); });
});
if (process.argv[4] === 'udp') {
  const socket = require('node:dgram').createSocket('udp4');
  socket.bind(0, () => { udp = socket.address().port; listen(); });
} else listen();
setTimeout(() => process.exit(), 30 * 60 * 1000);
`);

const specs = [
  ['IPv4 only', '127.0.0.1'],
  ['dual stack', '::'],
  ['IPv6 only', '::1'],
  ['two ports', '127.0.0.1,127.0.0.1'],
  ['with a UDP socket', '0.0.0.0', 'udp'],
  ['non-ASCII argument café', '127.0.0.1'],
];
const running = [];

function start([title, hosts, extra = 'none', program = process.execPath], index) {
  const marker = `pb-e2e-${index + 1}`;
  const child = spawn(program, [script, marker, hosts, extra, title]);
  running.push(child);
  return new Promise((resolve, reject) => {
    child.stdout.once('data', (data) => resolve({ title, marker, child, ...JSON.parse(data) }));
    child.once('error', reject);
    child.once('exit', (code) => reject(new Error(`${title} exited with ${code}`)));
  });
}

// Every row, including the ones inside the System processes group.
const allRows = async () => {
  const top = await ui.tree.getChildren();
  return (await Promise.all(top.map(async (row) => (row.entry ? [row] : ui.tree.getChildren(row))))).flat();
};
const systemRows = async () => {
  const group = (await ui.tree.getChildren()).find((row) => !row.entry);
  return group ? ui.tree.getChildren(group) : [];
};
const alive = (s) => s.child.exitCode === null && s.child.signalCode === null;
const rowsFor = async (s) => (await allRows()).filter((item) => item.entry.pid === s.child.pid);
const refresh = () => ui.commands['portMaster.refresh']();

const hasIpv6 = () => new Promise((resolve) => {
  const server = require('node:net').createServer();
  server.once('error', () => resolve(false));
  server.listen(0, '::1', () => server.close(() => resolve(true)));
});

async function main() {
  say(`Port Master end-to-end, ${os.type()} ${os.release()}, Node ${process.version}`);
  if (!(await hasIpv6())) {
    say('NOTE  no IPv6 here: the IPv6 servers listen on IPv4 instead');
    specs[1][1] = specs[2][1] = '127.0.0.1';
  }
  require(path.join(root, 'dist', 'extension.js')).activate({ subscriptions: [] });

  const servers = await Promise.all(specs.slice(0, 5).map(start));
  let began = Date.now();
  await allRows();
  say(`      first scan took ${Date.now() - began} ms`);

  const late = await start(specs[5], 5);
  check((await rowsFor(late)).length === 0, 'list does not change until refreshed');
  refresh();
  servers.push(late);

  for (const s of servers) {
    const rows = await rowsFor(s);
    const found = rows.map((r) => r.entry.port).sort((a, b) => a - b);
    const wanted = [...new Set(s.ports)].sort((a, b) => a - b);
    check(String(found) === String(wanted), `${s.title}: ports ${wanted} listed once each (got ${found})`);
    check(rows.length > 0 && rows.every((r) => r.entry.name === 'node'), `${s.title}: process name is node`);
    check(rows.every((r) => r.entry.commandLine?.includes(s.marker)), `${s.title}: command line shown`);
    check(rows.every((r) => /\bstoppable restartable\b/.test(r.contextValue)), `${s.title}: has restart and stop buttons`);
    if (rows[0]) say(`      row: ${rows[0].label}`);
  }
  check((await rowsFor(late))[0]?.entry.commandLine?.includes('café'), 'non-ASCII text survives');
  const udpServer = servers[4];
  check(!(await rowsFor(udpServer)).some((r) => r.entry.port === udpServer.udp), 'UDP port is not listed');
  const top = await ui.tree.getChildren();
  for (const [name, rows] of [['main', top.filter((r) => r.entry)], ['system', await systemRows()]]) {
    const ports = rows.map((r) => r.entry.port);
    check(ports.every((port, i) => i === 0 || ports[i - 1] <= port), `all ${ports.length} ${name} rows sorted by port`);
  }

  ui.answer = undefined;
  // Windows always has system listeners. On Linux, a copy of node under a system name stands in.
  let fake;
  if (process.platform === 'linux') {
    const program = path.join(folder, 'systemd-e2e');
    fs.symlinkSync(process.execPath, program);
    fake = await start(['stand-in system process', '127.0.0.1', 'none', program], 6);
    refresh();
  }
  if (process.platform !== 'darwin') {
    const system = await systemRows();
    const group = (await ui.tree.getChildren()).at(-1);
    check(system.length > 0 && !group.entry && group.collapsibleState !== 2, `system group is last, with ${system.length} row(s)`);
    check(!system.some((r) => r.contextValue.includes('stoppable')), 'system rows have no stop button');
    const names = ['System', 'svchost', 'lsass', 'systemd-e2e'];
    check(!(await ui.tree.getChildren()).some((r) => names.includes(r.entry?.name)), 'system rows are only in the group');
    ui.input = String((fake ?? { ports: [system[0]?.entry.port] }).ports[0]);
    await ui.commands['portMaster.killPort']();
    check(ui.errors.pop()?.includes('system process') && ui.warnings.length === 0, 'kill port: refuses system processes');
  }
  fake?.child.kill();
  await ui.commands['portMaster.stop']((await rowsFor(servers[0]))[0]);
  check(alive(servers[0]), 'cancel leaves the process running');

  ui.answer = 'Stop';
  for (const s of servers) {
    const [item] = await rowsFor(s);
    if (!item) continue;
    ui.warnings.length = 0;
    await ui.commands['portMaster.stop'](item);
    check(s.ports.every((port) => ui.warnings[0]?.includes(String(port))), `${s.title}: confirmation names its ports`);
    check(!alive(s), `${s.title}: process stopped`);
    check((await rowsFor(s)).length === 0, `${s.title}: removed from the list`);
    check(servers.slice(servers.indexOf(s) + 1).every(alive), `${s.title}: other test servers untouched`);
    if (s === servers[0]) {
      ui.infos.length = 0;
      await ui.commands['portMaster.stop'](item);
      check(ui.infos[0]?.includes('no longer listening'), 'stale row is detected, nothing killed');
    }
  }
  // ---- pinned ports, kill by port, restart ----
  const [a, b] = await Promise.all([specs[0], specs[5]].map(start));
  refresh();
  await ui.commands['portMaster.pin']((await rowsFor(b))[0]);
  check(String(ui.pinned.workspaceValue) === String(b.ports[0]), 'pin: saved in the project settings');
  const first = (await allRows())[0];
  check(first.entry.port === b.ports[0] && first.iconPath?.id === 'star-full', 'pinned port is listed first with a star');
  check(/\bpinned\b/.test(first.contextValue), 'pin: row offers Unpin');
  await ui.commands['portMaster.unpin'](first);
  check(ui.pinned.workspaceValue.length === 0 && !(await rowsFor(b))[0].iconPath, 'unpin: star removed');
  ui.pinned = { globalValue: [1] };
  await ui.commands['portMaster.pin']((await rowsFor(b))[0]);
  check(ui.pinned.globalValue.length === 2 && !ui.pinned.workspaceValue, 'pin: adds to an existing user list');
  ui.pinned = {};

  ui.input = String(a.ports[0]);
  ui.answer = undefined;
  await ui.commands['portMaster.killPort']();
  check(alive(a), 'kill port: cancel leaves the process running');
  ui.answer = 'Stop';
  await ui.commands['portMaster.killPort']();
  check(!alive(a) && alive(b), 'kill port: stops only the owner of that port');
  ui.infos.length = 0;
  await ui.commands['portMaster.killPort']();
  check(ui.infos[0]?.includes('Nothing is listening'), 'kill port: says when a port is free');

  const [row] = await rowsFor(b);
  check(row.contextValue.includes('restartable'), 'restart button shown');
  ui.folder = undefined;
  await ui.commands['portMaster.restart'](row);
  check(alive(b) && ui.terminals.length === 0, 'restart: closing the folder picker does nothing');
  ui.folder = os.tmpdir();
  ui.answer = 'Restart';
  await ui.commands['portMaster.restart'](row);
  check(!alive(b), 'restart: old process stopped');
  let again;
  for (let i = 0; i < 20 && !again; i++) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    refresh();
    again = (await allRows()).find(
      (item) => item.entry.pid !== b.child.pid && item.entry.commandLine?.includes(b.marker),
    );
  }
  check(Boolean(again), 'restart: same command is listening again');
  check(again?.entry.commandLine.includes('café'), 'restart: arguments kept intact');
  if (again) process.kill(again.entry.pid);
  ui.answer = 'Stop';

  check(ui.errors.length === 0, `no error messages ${ui.errors.join('; ')}`);
  say(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');

  if (!keep) return;
  if (process.platform === 'win32') {
    const vsix = path.join(root, `port-master-${require('../package.json').version}.vsix`);
    const install = spawnSync(`code --install-extension "${vsix}" --force`, { shell: true, encoding: 'utf8' });
    say(install.status === 0 ? 'Extension installed in VS Code.' : `Install failed: ${install.stderr || install.error}`);
  }
  say('\nStarting 6 fresh servers for the check inside VS Code:');
  for (const s of await Promise.all(specs.map(start))) {
    say(`      ${s.title}: PID ${s.child.pid}, port(s) ${s.ports}`);
  }
  say('\nLeave this window open. Press Ctrl+C to stop the test servers.');
  await new Promise(() => {});
}

main()
  .catch((error) => { failures++; say(`FAIL  ${error.stack}`); })
  .finally(() => {
    running.forEach((child) => child.kill());
    process.exit(failures ? 1 : 0);
  });
