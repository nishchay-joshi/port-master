import { linuxScanner } from './linux';
import { macScanner } from './mac';
import { PortEntry, Scanner } from './types';
import { windowsScanner } from './windows';

/** One row per port and process (merges IPv4 and IPv6), sorted by port. */
export function tidy(entries: PortEntry[]): PortEntry[] {
  const unique = new Map(entries.map((entry) => [`${entry.port}:${entry.pid}`, entry]));
  return [...unique.values()].sort((a, b) => a.port - b.port || (a.pid ?? 0) - (b.pid ?? 0));
}

export function createScanner(platform: NodeJS.Platform = process.platform): Scanner {
  const scanners: Partial<Record<NodeJS.Platform, Scanner>> = {
    win32: windowsScanner,
    darwin: macScanner,
    linux: linuxScanner,
  };
  const scanner = scanners[platform];
  return {
    async scan() {
      if (!scanner) {
        throw new Error(`Port Master doesn't support ${platform}.`);
      }
      return tidy(await scanner.scan());
    },
  };
}
