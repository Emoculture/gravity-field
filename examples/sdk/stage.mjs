// Create a fresh, self-contained host directory. Never mount a whole repo in a webview.
import {copyFile, mkdir} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
if (!process.argv[2]) throw new Error('Supply a NEW output folder, e.g. node examples/sdk/stage.mjs ./gravity-ui');
const out = resolve(process.argv[2]);
const project = fileURLToPath(new URL('../../', import.meta.url));

await mkdir(out); // fail closed if an existing directory could contain other content
const files = [
  'examples/sdk/index.html', 'examples/sdk/main.js', 'examples/sdk/style.css',
  'sdk/index.js', 'third-party/BilalGursen-LiquidGlass-LICENSE.txt',
  ...['engine','components','frame-clock','physics','material-physics','materials',
    'material-renderer','liquid-glass','material-renderer-shader','optical-physics',
    'material-particle-pass','gravity-particles','gravity-telemetry','gravity-fusion'
  ].map(name => 'lib/' + name + '.js')
];
for (const name of files) {
  await mkdir(dirname(join(out,name)), {recursive:true});
  await copyFile(join(project,name), join(out,name));
}
console.log('Open /examples/sdk/index.html on the mapped origin.');
