import { PortEntry } from './scanners/types';

// Processes the operating system needs. Stopping them can crash the computer,
// end the session or cut off a remote connection. Names are lower case.
const names: Partial<Record<NodeJS.Platform, RegExp>> = {
  win32: /^(system|registry|secure system|smss|csrss|wininit|winlogon|services|lsass|lsaiso|svchost|spoolsv|dwm|fontdrvhost)$/,
  darwin: /^(launchd|kernel_task|windowserver|loginwindow|configd|mdnsresponder|opendirectoryd|sshd.*)$/,
  linux: /^(systemd.*|init|dbus-daemon|dbus-broker|networkmanager|sshd.*)$/,
};

export function isProtected(entry: PortEntry, platform: NodeJS.Platform = process.platform): boolean {
  // PID 4 is the Windows kernel. PID 1 starts everything else on macOS and Linux.
  const root = platform === 'win32' ? 4 : 1;
  return entry.pid === root || Boolean(names[platform]?.test((entry.name ?? '').toLowerCase()));
}
