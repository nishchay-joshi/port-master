export interface PortEntry {
  port: number;
  /** Missing when the OS won't say who owns the port. */
  pid?: number;
  name?: string;
  commandLine?: string;
}

export interface Scanner {
  scan(): Promise<PortEntry[]>;
}
