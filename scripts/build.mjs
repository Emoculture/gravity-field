// The deployment is an allow-list, not a copy of the development workspace.
// Keep the original shader source and its notice together on every distribution.
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const assets = [
  'index.html', 'app.js', 'field.css', 'mark.svg', 'README.md',
  ...pkg.files
];
for (const name of new Set(assets)) {
  const target = join(root, 'dist', name);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(join(root, name), target);
}
try {
  await copyFile(join(root, 'docs/TEST-REPORT.md'), join(root, 'dist/docs/TEST-REPORT.md'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
