const esbuild = require('esbuild');

const test = process.argv.includes('--test');
const options = {
  entryPoints: [test ? 'test/parsers.test.ts' : 'src/extension.ts'],
  outfile: test ? 'out-test/parsers.test.js' : 'dist/extension.js',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  external: ['vscode'],
};

async function main() {
  if (process.argv.includes('--watch')) {
    await (await esbuild.context(options)).watch();
  } else {
    await esbuild.build(options);
  }
}

main().catch(() => process.exit(1));
