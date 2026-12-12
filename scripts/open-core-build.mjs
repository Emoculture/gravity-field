import {createHash} from 'node:crypto';
import {lstat,mkdir,readFile,realpath,readdir,rm,writeFile} from 'node:fs/promises';
import {dirname,join,posix,resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {stems,shader,styles} from '../packages/core/edition.mjs';
import {extensions,proRenderer} from '../packages/pro/edition.mjs';
import {sdkFiles} from '../packages/sdk/edition.mjs';
import {desktopFiles} from '../packages/desktop/edition.mjs';
import {ui} from '../packages/free/edition.mjs';
import {variants} from './open-core-variants.mjs';

export const root=fileURLToPath(new URL('../',import.meta.url));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const fromStems=modules=>modules.flatMap(name=>['js','d.ts'].map(ext=>'lib/'+name+'.'+ext));
const api={
 'engine':'engine','components':'components','physics':'material-physics','materials':'materials','motion':'motion',
 'renderer':'material-renderer','shaders':'liquid-glass',
 'optical-physics':'optical-physics','motion-controls':'motion-controls','motion-optics':'motion-optics',
 ...Object.fromEntries(stems.filter(n=>n.startsWith('gravity-')||n.startsWith('interactive-')).map(n=>[n,n]))
};
export const commonFiles=[...fromStems(stems),...sdkFiles,...styles,shader];
const identity=paths=>Object.fromEntries(paths.map(path=>[path,path]));
const freeSources=Object.freeze({...identity(commonFiles),...ui});
const proBrowser=[
 'index.html','app.js','field.css','mark.svg',
 'desktop/index.html','desktop/desktop.js','desktop/desktop.css',
 'studio/index.html','studio/chrome.css','studio/chrome.js','studio/plate.js','studio/presets.js','studio/studio.css','studio/studio.js',
 'studio/timeline-viewport.js','studio/editions.js','studio/license-panel.js',
 'portal/index.html','portal/atlas.css','portal/chapters.js','portal/common.js','portal/portal.js','portal/preview.js',
 'marketplace/index.html','marketplace/catalog.js','marketplace/marketplace.js',
 'developer/index.html','developer/inspector.css','developer/lab.css','developer/lab.js',
 'packages/licensing/index.js','packages/licensing/index.d.ts','packages/licensing/package.json',
 'lib/renderer.js','lib/renderer.d.ts',
 'examples/sdk/index.html','examples/sdk/main.js','examples/sdk/stage.mjs','examples/sdk/style.css',
 'examples/sdk/WebView2Host.cs','examples/sdk/typescript.ts','examples/sdk/ReactPanel.tsx',
 'examples/sdk/electron.cjs','examples/sdk/tauri.conf.json',
 'examples/vanilla/index.html','examples/react/MaterialPanel.tsx','examples/interactive/index.html',
 'examples/morph/index.html','examples/motion/index.html'
];

async function safeRead(directory,path) {
  if(typeof path!=='string'||path!==posix.normalize(path)||!/^[-a-zA-Z0-9_][a-zA-Z0-9_./-]*$/.test(path)||
     path.split('/').some(part=>part.startsWith('.')))throw new Error('Rejected export path: '+path);
  const local=join(directory,path);
  // Reject symlinks in path or contents; no cross-boundary file material.
  const info=await lstat(local);
  if(!info.isFile()||info.isSymbolicLink()||await realpath(local)!==local||info.size>1024*1024)
    throw new Error('Rejected non-regular or redirected asset: '+path);
  return readFile(local);
}

function freeManifest(){
  const entry=(stem,prefix='lib')=>({types:'./'+prefix+'/'+stem+'.d.ts',import:'./'+prefix+'/'+stem+'.js'});
  const exports={'.':entry('index'),...Object.fromEntries(Object.entries(api).map(([key,v])=>['./'+key,entry(v)])),
    './sdk':entry('index','sdk'),'./sdk/react':entry('react','sdk'),
    ...Object.fromEntries(styles.map(s=>['./'+s,'./'+s])),'./package.json':'./package.json'};
  return {name:'@gravity-field/free',version:'0.6.0',private:true,type:'module',license:'MIT',
    sideEffects:[...styles.map(s=>'./'+s)],exports,peerDependencies:{react:'>=18'},peerDependenciesMeta:{react:{optional:true}},
    files:[...Object.keys(freeSources).filter(p=>p!=='README.md'&&p!=='LICENSE')]};
}
async function proManifest(){
  const legacy=JSON.parse(await safeRead(root.replace(/\/$/,''),'package.json'));
  return {name:'@gravity-field/pro',version:'0.6.0',private:true,type:'module',license:'UNLICENSED',
    sideEffects:legacy.sideEffects,exports:{...legacy.exports,'./licensing':{
      types:'./packages/licensing/index.d.ts',import:'./packages/licensing/index.js'}},
    peerDependencies:{react:'>=18'},peerDependenciesMeta:{react:{optional:true}}};
}
const encode=value=>Buffer.from(JSON.stringify(value,null,2)+'\n');
const leakPatterns=[
 /(?:sourceMappingURL|sourcesContent|devtool\s*:\s*['"]source-map)/i,
 /-----BEGIN [^-]+PRIVATE KEY-----|-----BEGIN PGP SECRET KEY BLOCK-----/,
 /\b(?:ghp_|github_pat_|ghs_|sk-[A-Za-z0-9_-]{20}|AKIA[A-Z0-9]{16}|eyJ[A-Za-z0-9_-]{14,}\.)/,
 /\b(?:client[_-]?secret|password|api[_-]?key|access[_-]?token)\s*[:=]\s*['"][^'"]{12,}['"]/i,
 /\b(?:GravityFusion|ParticleField|createParticlePass|resolveOpticalDepth|resolveOpticalLights|gfLayered|gfLighting|setAudioFeatures|setParticles|createGravityAudio|mountGravityInspector|MorphBody)\b/,
 /(?:packages\/pro|gravity-(?:fusion|particles|audio|inspector|entitlements|morph)\.js|\.github\/|\.openai\/|\.git\/)/i
];
function verifyFreeBytes(path,bytes){
  if(!bytes||!/^[-a-zA-Z0-9_./]+$/.test(path)||path.split('/').some(p=>p.startsWith('.'))||
     !(/\.(?:js|css|html|json|md|txt|ts)$/.test(path)||path==='LICENSE')||bytes.includes(0))
    throw new Error('Rejected Free payload: '+path);
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  if(leakPatterns.some(re=>re.test(text)))throw new Error('Free payload failed inspection: '+path);
}
function verifyClosure(files){
  // The byte ledger below is the primary guard; this catches dangling imports
  // and a newly introduced runtime edge even while reviewing candidate bytes.
  for(const [path,bytes] of files){
    if(!/\.(?:js|ts)$/.test(path))continue;
    const source=bytes.toString();
    if(path.endsWith('.js')&&/\bimport\s*\((?!\s*['"])/.test(source.replace(/\bimport\(json,el=root\)\{/g,'')))throw new Error('Computed import in Free: '+path);
    for(const m of source.matchAll(/\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(?\s*['"]([^'"]+)['"]/g)){
      const spec=m[1]??m[2];
      if(path==='sdk/react.js'&&spec==='react'||path==='sdk/react.d.ts'&&spec==='react')continue;
      if(!spec.startsWith('.'))throw new Error('External import in Free: '+path+' '+spec);
      const target=posix.normalize(posix.join(posix.dirname(path),spec));
      if(!files.has(target))throw new Error('Missing Free import: '+path+' '+spec);
    }
  }
  for(const entry of Object.values(freeManifest().exports))for(const target of typeof entry==='string'?[entry]:Object.values(entry))
    if(!files.has(target.replace(/^\.\//,'')))throw new Error('Missing Free export: '+target);
}

export async function planEdition(edition,{source=root}={}){
  if(!['free','pro'].includes(edition))throw new Error('Use edition free or pro');
  const sourceRoot=await realpath(source);
  const isFree=edition==='free', files=new Map();
  const sources=isFree?freeSources:{
    ...identity([...commonFiles,...fromStems(extensions),proRenderer,...proBrowser,...desktopFiles,
      'third-party/BilalGursen-LiquidGlass-LICENSE.txt','THIRD_PARTY_NOTICES.md']),
    'README.md':'packages/pro/README.md'
  };
  for(const [dest,src] of Object.entries(sources)){
    let bytes=await safeRead(sourceRoot,src);
    if(isFree&&variants[dest])bytes=Buffer.from(variants[dest](bytes.toString()));
    files.set(dest,bytes);
  }
  files.set('package.json',encode(isFree?freeManifest():await proManifest()));
  if(isFree){
    for(const [path,bytes] of files)verifyFreeBytes(path,bytes);
    verifyClosure(files);
  }
  return files;
}
function ledger(files){return Object.fromEntries([...files].sort(([a],[b])=>a<b?-1:1).map(([path,bytes])=>[path,sha(bytes)]));}
export async function verifyFree(files,{source=root}={}){
  const allowed=JSON.parse(await safeRead(await realpath(source),'packages/free/approved-contents.json'));
  const actual=ledger(files);
  const diff=[...new Set([...Object.keys(allowed),...Object.keys(actual)])].filter(k=>allowed[k]!==actual[k]);
  if(diff.length)throw new Error('Unapproved Free bytes; review against license audit: '+diff.join(', '));
  for(const [path,bytes] of files)verifyFreeBytes(path,bytes);
  verifyClosure(files);
  return actual;
}
export async function writeEdition(edition,output,{source=root}={}){
  const files=await planEdition(edition,{source});
  if(edition==='free')await verifyFree(files,{source});
  const dir=resolve(output), parent=dirname(dir);
  const real=await realpath(parent);
  if(real!==parent)throw new Error('Output parent must be an existing real directory, not symlink');
  // No existing directory, stale results, symlinks or merge-in-place writes.
  await mkdir(dir,{mode:0o700});
  try {
    for(const [path,bytes] of files){
      const target=join(dir,path);
      await mkdir(dirname(target),{recursive:true});
      await writeFile(target,bytes,{flag:'wx',mode:0o600});
    }
    await auditDirectory(edition,dir,{source});
    return {edition,directory:dir,files:files.size};
  }catch(err){
    await rm(dir,{recursive:true,force:true});throw err;
  }
}
export async function auditDirectory(edition,dir,{source=root}={}){
  const expected=await planEdition(edition,{source});
  const base=await realpath(dir);
  if(resolve(dir)!==base)throw new Error('Invalid audit directory');
  const actual=new Map();
  async function visit(path=''){
    for(const ent of await readdir(join(base,path),{withFileTypes:true})){
      const key=path?path+'/'+ent.name:ent.name;
      if(ent.name.startsWith('.')||ent.isSymbolicLink())throw new Error('Rejected artifact path: '+key);
      if(ent.isDirectory()){
        if(![...expected.keys()].some(target=>target.startsWith(key+'/')))throw new Error('Unexpected artifact directory: '+key);
        await visit(key);
      }else actual.set(key,await safeRead(base,key));
    }
  }
  await visit();
  if(edition==='free')return verifyFree(actual,{source});
  if(JSON.stringify(ledger(actual))!==JSON.stringify(ledger(expected)))throw new Error('Unexpected Pro payload');
  return ledger(actual);
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const [edition,output]=process.argv.slice(2);
  if(!output)throw new Error('Usage: node scripts/open-core-build.mjs <free|pro> <new directory under existing parent>');
  console.log(await writeEdition(edition,output));
}
