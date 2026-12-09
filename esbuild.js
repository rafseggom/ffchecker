const esbuild = require('esbuild');

const production = process.argv.includes('--production');
const watch = process.argv.includes('--watch');

async function main() {
  const ctx = await esbuild.context({
    entryPoints: ['src/extension.ts'],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node18',
    outfile: 'dist/extension.js',
    minify: production,
    sourcemap: !production,
    sourcesContent: false,
    // `vscode` is provided by the extension host.
    // `typescript` (~9 MB) is deliberately NOT bundled: it is declared as a
    // runtime dependency and only require()d on demand (src/util/lazyTs.ts)
    // when a flag file is actually parsed. Workspaces without a flag file
    // never pay for it, neither at activation nor at runtime.
    external: ['vscode', 'typescript'],
    logLevel: 'info',
  });

  if (watch) {
    await ctx.watch();
  } else {
    await ctx.rebuild();
    await ctx.dispose();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
