import { mkdir, copyFile, cp, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
await rm('release/font-replacer', { recursive: true, force: true });
await rm('release/Font-Replacer-v1.2.7.zip', { force: true });
await mkdir('release/font-replacer', { recursive: true });
for (const name of [
  'manifest.json',
  'README.md',
  'README.zh-CN.md',
  'LICENSE',
  'THIRD_PARTY_NOTICES.md',
  'Font-Replacer-preview.html',
])
  await copyFile(name, `release/font-replacer/${name}`);
await cp('dist', 'release/font-replacer/dist', { recursive: true });
await cp('docs/screenshots', 'release/font-replacer/docs/screenshots', {
  recursive: true,
  filter: (path) => !path.endsWith('/.DS_Store'),
});
execFileSync('/usr/bin/zip', ['-qr', 'Font-Replacer-v1.2.7.zip', 'font-replacer'], {
  cwd: 'release',
});
console.log('release/Font-Replacer-v1.2.7.zip');
