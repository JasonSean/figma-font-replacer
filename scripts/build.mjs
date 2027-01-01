import { build as viteBuild } from 'vite';
import { build } from 'esbuild';
import { rename, readFile, writeFile } from 'node:fs/promises';

await viteBuild();
await rename('dist/index.html', 'dist/ui.html');
const ui = await readFile('dist/ui.html', 'utf8');
await writeFile(
  'Font-Replacer-preview.html',
  ui.replace(/<html\b/, '<html data-font-replacer-preview'),
);
await build({
  entryPoints: ['src/code.ts'],
  bundle: true,
  outfile: 'dist/code.js',
  format: 'iife',
  target: 'es2017',
  minify: true,
  sourcemap: false,
});
console.log('Built Figma plugin: manifest.json + dist/code.js + dist/ui.html');
