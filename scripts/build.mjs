// The deployment is an allow-list, not a copy of the development workspace.
// Keep the original shader source and its notice together on every distribution.
import { copyFile, mkdir, readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
async function listAssets(dir) {
  const files=[];
  for(const entry of await readdir(join(root,dir),{withFileTypes:true})){
    if(entry.name.startsWith('.') || /(?:^|[-.])test(?:s|[.-]|$)|(?:^|[-.])browser[.-]/i.test(entry.name))continue;
    const path=join(dir,entry.name);
    if(entry.isDirectory())files.push(...await listAssets(path));
    else if(entry.isFile()&&/\.(?:html|css|js|mjs|cjs|tsx?|cs|json|svg|woff2|png|md)$/i.test(entry.name))files.push(path);
  }
  return files;
}
const assets = [
  'index.html', 'app.js', 'field.css', 'mark.svg', 'README.md',
  'desktop/index.html', 'desktop/desktop.js', 'desktop/desktop.css',
  ...(await Promise.all(['studio','portal','marketplace','developer'].map(listAssets))).flat(),
  ...(await Promise.all(pkg.files.map(item=>item==='examples/sdk'?listAssets(item):[item]))).flat()
];
for (const name of new Set(assets)) {
  const target = join(root, 'dist', name);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(join(root, name), target);
}
for (const report of ['TEST-REPORT.md', 'TEST-03.md', 'TEST-IDLE.md', 'PERFORMANCE.md']) {
  try {
    await copyFile(join(root, 'docs', report), join(root, 'dist', 'docs', report));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
