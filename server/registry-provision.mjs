import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {mkdtemp, mkdir, readFile, readdir, rm, stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {promisify} from 'node:util';
import {gunzipSync} from 'node:zlib';
import {writeEdition, auditDirectory} from '../scripts/open-core-build.mjs';

const run=promisify(execFile);
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const nameOf=edition=>`@gravity-field/${edition}`;
const blockSize=512, maxArchive=8*1024*1024, maxExpanded=32*1024*1024;
const invalid=()=>new Error('Unexpected packaged edition contents');
const readField=(block,start,end)=>block.subarray(start,end).toString('ascii').split('\0')[0];
const octal=(block,start,end)=>{
  const raw=readField(block,start,end).trim();
  if(!/^[0-7]+$/.test(raw))throw invalid();
  return Number.parseInt(raw,8);
};

/** Verify the packed bytes, not just npm's listing. The allowlisted tree
 * contains only ordinary UTF-8 filenames in short ustar paths. Fail closed on
 * extra entries, link records, duplicates, extended metadata and byte drift. */
export function verifyEditionTar(bytes,approved){
  if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>maxArchive)throw invalid();
  const tar=gunzipSync(bytes,{maxOutputLength:maxExpanded});
  if(tar.length%blockSize)throw invalid();
  const seen=new Set();
  for(let offset=0;offset+blockSize<=tar.length;){
    const header=tar.subarray(offset,offset+blockSize);
    if(header.every(byte=>byte===0)){
      if(tar.length-offset<2*blockSize||!tar.subarray(offset).every(byte=>byte===0)||seen.size!==Object.keys(approved).length)throw invalid();
      return seen.size;
    }
    const field=readField(header,0,100),prefix=readField(header,345,500);
    const filename=prefix?prefix+'/'+field:field;
    if(!/^package\/[A-Za-z0-9_][A-Za-z0-9._/-]*$/.test(filename)||filename.split('/').some(c=>!c||c.startsWith('.'))||
      ![0,48].includes(header[156]))throw invalid();
    const relative=filename.slice('package/'.length);
    if(seen.has(relative)||!Object.hasOwn(approved,relative))throw invalid();
    let checksum=0;
    for(let i=0;i<blockSize;i++)checksum+=i>=148&&i<156?32:header[i];
    if(checksum!==octal(header,148,156))throw invalid();
    const size=octal(header,124,136),begin=offset+blockSize,next=begin+Math.ceil(size/blockSize)*blockSize;
    if(next>tar.length||digest(tar.subarray(begin,begin+size))!==approved[relative])throw invalid();
    seen.add(relative);offset=next;
  }
  throw invalid();
}
async function packEdition(stage,output,cache,edition,approved){
  const metadata=JSON.parse(await readFile(join(stage,'package.json'),'utf8'));
  const name=nameOf(edition);
  if(metadata.name!==name||metadata.private!==true||!/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(metadata.version))throw invalid();
  const filename=`gravity-field-${edition}-${metadata.version}.tgz`;
  const args=['pack','--ignore-scripts','--offline','--json','--cache',cache,'--pack-destination',output];
  const npmPath=process.env.npm_execpath;
  const command=npmPath?process.execPath:'npm';
  const argv=npmPath?[resolve(npmPath),...args]:args;
  const result=await run(command,argv,{cwd:stage,timeout:30_000,maxBuffer:512*1024});
  const data=JSON.parse(result.stdout), out=data?.[0];
  if(data.length!==1||out?.name!==name||out?.version!==metadata.version||out?.filename!==filename||
    JSON.stringify(await readdir(output))!==JSON.stringify([filename]))throw invalid();
  const file=join(output,filename);
  if((await stat(file)).size>maxArchive)throw invalid();
  const bytes=await readFile(file);
  if(out.integrity!==('sha512-'+createHash('sha512').update(bytes).digest('base64')))throw invalid();
  verifyEditionTar(bytes,approved);
  return bytes;
}

export async function provisionEditions(registry){
  const sandbox=await mkdtemp(join(tmpdir(),'gravity07-provision-'));
  try{
    const cache=join(sandbox,'npm-cache');
    const built=[];
    for(const edition of ['free','pro']){
      const stage=join(sandbox,edition), output=join(sandbox,'packed-'+edition);
      await mkdir(output,{mode:0o700});
      await writeEdition(edition,stage);
      const approved=await auditDirectory(edition,stage);
      built.push({packageId:edition+'-sdk',bytes:await packEdition(stage,output,cache,edition,approved)});
    }
    // Neither edition is committed to the registry until both packages pass.
    return built.map(item=>registry.provision(item));
  }finally{await rm(sandbox,{recursive:true,force:true});}
}
