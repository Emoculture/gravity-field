import { mkdir, copyFile } from 'node:fs/promises';
const assets = ['index.html','app.js','field.css','components.css','mark.svg','README.md','lib/physics.js','lib/liquid-glass.js','lib/renderer.js','third-party/BilalGursen-LiquidGlass-LICENSE.txt'];
await Promise.all(['dist','dist/lib','dist/third-party'].map(p=>mkdir(p,{recursive:true})));
await Promise.all(assets.map(p=>copyFile(p,'dist/'+p)));
