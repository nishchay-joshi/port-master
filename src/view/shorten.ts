// Drive letters, network shares, and Unix paths with a folder in them.
// A lone "/silent" is a Windows flag, not a path.
const absolute = /^([A-Za-z]:[\\/]|\\\\|\/[^/]*\/)/;

const fileName = (value: string): string =>
  absolute.test(value) ? value.split(/[\\/]/).filter(Boolean).pop()! : value;

/** A command line with its paths cut down to file names, for the row label. */
export function shorten(commandLine: string): string {
  const words = commandLine.match(/(?:[^\s"]|"[^"]*")+/g) ?? [];
  return words
    .map((word, index) => {
      // Keeps the flag in --config=/long/path.
      const [, flag = '', rest] = word.match(/^(-[^="]*=)?(.*)$/s)!;
      let value = fileName(rest.replace(/"/g, ''));
      if (index === 0) {
        value = value.replace(/\.exe$/i, '');
      }
      return flag + (/\s/.test(value) ? `"${value}"` : value);
    })
    .join(' ');
}
