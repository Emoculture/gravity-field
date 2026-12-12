import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,mkdir,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {auditDirectory,planEdition,verifyFree,writeEdition} from '../scripts/open-core-build.mjs';
import {exportFree} from '../scripts/open-core-export.mjs';

async function temp(t){
  const dir=await mkdtemp(join(tmpdir(),'gravity06-edition-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return dir;
}
test('Free is a standalone ESM edition with MIT notice and no paid algorithms',async t=>{
  const dir=join(await temp(t),'free');
  const results=await exportFree(dir);
  assert.match(results.publication,/BLOCKED/);
  const api=await import(pathToFileURL(join(dir,'lib/index.js')));
  assert.equal(typeof api.createGravity,'function');
  assert.equal(typeof api.createGravityIdle,'function');
  assert.equal(typeof api.createMotion,'function');
  assert.equal(typeof api.createGravityAudio,'undefined');
  assert.equal(typeof api.MaterialEngine.prototype.setFusion,'undefined');
  assert.equal(typeof api.MaterialEngine.prototype.setParticles,'undefined');
  for(const name of ['LICENSE','third-party/BilalGursen-LiquidGlass-LICENSE.txt'])
    assert.match(await readFile(join(dir,name),'utf8'),/Permission is hereby granted/);
  const shader=(await import(pathToFileURL(join(dir,'lib/material-renderer-shader.js')))).materialFragment(true,true);
  assert.match(shader,/gfKeyIntensity/);
  assert.doesNotMatch(shader,/gfLayered|gfLighting|memberDensity|gfLayerCount|gfLightCount/);
  await assert.rejects(writeEdition('free',dir),error=>error.code==='EEXIST');
});
test('Pro builds independently with a byte-identical shared core and private extensions',async t=>{
  const dir=join(await temp(t),'pro');
  await writeEdition('pro',dir);
  const api=await import(pathToFileURL(join(dir,'lib/index.js')));
  assert.equal(typeof api.createGravity,'function');
  assert.equal(typeof api.GravityFusion,'function');
  assert.equal(typeof api.createGravityAudio,'function');
  assert.equal(typeof api.MaterialEngine.prototype.setParticles,'function');
  await import(pathToFileURL(join(dir,'packages/licensing/index.js')));
  const free=await planEdition('free');
  const pro=await planEdition('pro');
  for(const path of ['lib/motion.js','lib/material-physics.js','lib/motion-controls.js','sdk/react.js'])
    assert.deepEqual(free.get(path),pro.get(path));
  assert(free.size<pro.size);
});
test('byte approvals reject additions in already allowlisted assets',async()=>{
  for(const addition of ['\n/* renamed extension implementation */\n',
    '\n//# sourceMappingURL=not-a-file.map\n',
    '\n// -----BEGIN PRIVATE KEY-----\n',
    "\nconst password='synthetic-test-secret';\n",
    "\nimport './arbitrary-fallback.js';\n"]){
    const files=await planEdition('free');
    files.set('lib/motion.js',Buffer.concat([files.get('lib/motion.js'),Buffer.from(addition)]));
    await assert.rejects(verifyFree(files),/Unapproved Free bytes/);
  }
});
test('stale, hidden, history, maps, configs and redirected files fail final audit',async t=>{
  const parent=await temp(t),dir=join(parent,'free');
  await writeEdition('free',dir);
  for(const name of ['file.js.map','private.json','secret.bin','.env']){
    const path=join(dir,name);
    await writeFile(path,'canary');
    await assert.rejects(auditDirectory('free',dir),/Unapproved|Rejected/);
    await rm(path);
  }
  await mkdir(join(dir,'.git'));
  await assert.rejects(auditDirectory('free',dir),/Rejected artifact path/);
  await rm(join(dir,'.git'),{recursive:true});
  await symlink(join(dir,'LICENSE'),join(dir,'shortcut.md'));
  await assert.rejects(auditDirectory('free',dir),/Rejected artifact path/);
  await rm(join(dir,'shortcut.md'));
  await symlink(parent,join(parent,'alias'));
  await assert.rejects(writeEdition('free',join(parent,'alias/free2')),/not symlink/);
  await auditDirectory('free',dir);
});
