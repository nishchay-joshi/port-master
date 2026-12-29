import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { isProtected } from '../src/protected';
import { tidy } from '../src/scanners';
import { parseSs } from '../src/scanners/linux';
import { parseLsof, parsePs } from '../src/scanners/mac';
import { parseNetstat, parseProcesses } from '../src/scanners/windows';
import { shorten } from '../src/view/shorten';

test('netstat: keeps only listening TCP rows, IPv4 and IPv6', () => {
  const output = [
    '',
    'Active Connections',
    '',
    '  Proto  Local Address          Foreign Address        State           PID',
    '  TCP    0.0.0.0:3000           0.0.0.0:0              LISTENING       812',
    '  TCP    [::]:3000              [::]:0                 LISTENING       812',
    '  TCP    127.0.0.1:5173         0.0.0.0:0              ABHÖREN         90',
    '  TCP    127.0.0.1:50000        127.0.0.1:3000         ESTABLISHED     44',
    '  UDP    0.0.0.0:5353           *:*                                    7',
  ].join('\r\n');
  assert.deepEqual(tidy(parseNetstat(output)), [
    { port: 3000, pid: 812 },
    { port: 5173, pid: 90 },
  ]);
});

test('PowerShell JSON: one object or an array, with missing command lines', () => {
  assert.deepEqual(parseProcesses('{"ProcessId":4,"Name":"System","CommandLine":null}').get(4), {
    name: 'System',
    commandLine: undefined,
  });
  const many = parseProcesses('[{"ProcessId":812,"Name":"node.exe","CommandLine":"node server.js"}]');
  assert.deepEqual(many.get(812), { name: 'node', commandLine: 'node server.js' });
  assert.equal(parseProcesses('').size, 0);
});

test('lsof: several processes and ports', () => {
  const output = 'p812\ncnode\nf18\nn*:3000\nf19\nn[::1]:9229\np90\ncCode\\x20Helper\nf3\nn127.0.0.1:5173\n';
  assert.deepEqual(parseLsof(output), [
    { port: 3000, pid: 812, name: 'node' },
    { port: 9229, pid: 812, name: 'node' },
    { port: 5173, pid: 90, name: 'Code Helper' },
  ]);
});

test('ps: command lines by PID', () => {
  assert.equal(parsePs('  812 node server.js --port 3000\n').get(812), 'node server.js --port 3000');
});

test('ss: shared sockets and ports with no visible owner', () => {
  const output = [
    'LISTEN 0 511 0.0.0.0:3000 0.0.0.0:* users:(("node",pid=812,fd=18),("node",pid=813,fd=18))',
    'LISTEN 0 128 [::]:22 [::]:*',
    '',
  ].join('\n');
  assert.deepEqual(tidy(parseSs(output)), [
    { port: 22 },
    { port: 3000, pid: 812, name: 'node' },
    { port: 3000, pid: 813, name: 'node' },
  ]);
});

test('row labels: paths become file names, flags stay', () => {
  assert.equal(
    shorten('C:\\Users\\a\\node.exe "C:\\Temp\\my app\\server.js" --port 3000'),
    'node server.js --port 3000',
  );
  assert.equal(shorten('"C:\\Program Files\\x\\app.exe" /silent'), 'app /silent');
  assert.equal(shorten('/usr/bin/node --config=/etc/a/b.json "two words"'), 'node --config=b.json "two words"');
  assert.equal(shorten('unavailable'), 'unavailable');
});

test('protected processes, per platform', () => {
  assert.ok(isProtected({ port: 445, pid: 4, name: 'System' }, 'win32'));
  assert.ok(isProtected({ port: 135, pid: 900, name: 'svchost' }, 'win32'));
  assert.ok(isProtected({ port: 53, pid: 300, name: 'systemd-resolve' }, 'linux'));
  assert.ok(isProtected({ port: 22, pid: 1, name: 'launchd' }, 'darwin'));
  assert.ok(!isProtected({ port: 3000, pid: 812, name: 'node' }, 'win32'));
  assert.ok(!isProtected({ port: 5432, pid: 813, name: 'postgres' }, 'linux'));
  assert.ok(!isProtected({ port: 80, name: undefined }, 'linux'));
});
