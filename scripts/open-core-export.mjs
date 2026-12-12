import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {planEdition,verifyFree,writeEdition} from './open-core-build.mjs';

export async function exportFree(output){
  // This is a private review export, not a publisher. Fresh output has no
  // branches, object database, npm creds, source-map assets or build cache.
  const plan=await planEdition('free');
  await verifyFree(plan);
  const out=await writeEdition('free',output);
  const license=await readFile(resolve(output,'LICENSE'),'utf8');
  return {...out,publication:'BLOCKED — private candidate only',rightsHolderConfirmed:!/^Copyright[^\n]*\[/mi.test(license)};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const [output,...more]=process.argv.slice(2);
  if(!output||more.length)throw new Error('Usage: node scripts/open-core-export.mjs <new private candidate directory>');
  console.log(await exportFree(output));
}
