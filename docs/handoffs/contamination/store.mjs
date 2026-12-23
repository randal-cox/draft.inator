import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';

export const MAX_DOCUMENT_BYTES=1024*1024;
export class EditorError extends Error{
  constructor(status,message,details={}){super(message);this.status=status;this.details=details;}
}
const hash=text=>createHash('sha256').update(text).digest('hex');
export function validateDocuments(documents){
  if(!documents||typeof documents!=='object'||Array.isArray(documents)||Object.keys(documents).sort().join(',')!=='letter,model')throw new EditorError(400,'Supply the letter and model documents.');
  for(const value of Object.values(documents)){
    if(typeof value!=='string')throw new EditorError(400,'Documents must contain text.');
    if(Buffer.byteLength(value)>MAX_DOCUMENT_BYTES)throw new EditorError(413,'Each document must be at most 1 MiB.');
    if(value.includes('\0'))throw new EditorError(400,'Documents cannot contain binary characters.');
  }
  return {letter:documents.letter,model:documents.model};
}
export function revisionNumber(value){
  const text=String(value);
  if(!/^[1-9]\d{0,11}$/.test(text))throw new EditorError(400,'Choose a valid version.');
  return Number(text);
}
async function regularFile(filename){
  const stat=await fs.lstat(filename);
  if(!stat.isFile()||stat.isSymbolicLink())throw new EditorError(500,'A workspace file is not a regular file. Restore the workspace from a backup.');
}
async function readJSON(filename){
  await regularFile(filename);
  try{return JSON.parse(await fs.readFile(filename,'utf8'));}catch(error){if(error instanceof SyntaxError)throw new EditorError(500,'A workspace file is damaged. Restore it from a backup.');throw error;}
}
async function atomicText(filename,text,{exclusive=false}={}){
  const temporary=filename+'.'+randomUUID()+'.tmp';let handle;
  try{
    handle=await fs.open(temporary,'wx',0o600);await handle.writeFile(text);await handle.sync();await handle.close();handle=null;
    if(exclusive)await fs.link(temporary,filename);else await fs.rename(temporary,filename);
  }finally{if(handle)await handle.close().catch(()=>{});await fs.unlink(temporary).catch(error=>{if(error.code!=='ENOENT')throw error;});}
}
const atomicJSON=(filename,value,options)=>atomicText(filename,JSON.stringify(value,null,2)+'\n',options);
function validateSnapshot(value,workspaceId,revision){
  if(!value||value.schema!=='contamination.editor.snapshot.v1'||value.workspaceId!==workspaceId||value.revision!==revision||typeof value.savedAt!=='string')throw new EditorError(500,'A saved version is damaged. Restore the workspace from a backup.');
  const docs=validateDocuments(value.documents);
  if(value.hashes?.letter!==hash(docs.letter)||value.hashes?.model!==hash(docs.model))throw new EditorError(500,'A saved version failed its integrity check. Restore it from a backup.');
  return value;
}

export async function openStore({directory,seedDocuments}){
  await fs.mkdir(directory,{recursive:true,mode:0o700});directory=await fs.realpath(directory);
  const historyDirectory=path.join(directory,'history'),lockPath=path.join(directory,'.editor.lock'),instance=randomUUID();
  const lockData={schema:'contamination.editor.lock.v1',pid:process.pid,instance,createdAt:new Date().toISOString()};
  let ownsLock=false;
  const alive=pid=>{try{process.kill(pid,0);return true;}catch(error){return error.code!=='ESRCH';}};
  const acquire=async()=>{await atomicJSON(lockPath,lockData,{exclusive:true});ownsLock=true;};
  async function lock(){
    try{await acquire();return;}catch(error){if(error.code!=='EEXIST')throw error;}
    let existing;try{existing=await readJSON(lockPath);}catch{throw new EditorError(409,'The workspace lock is unreadable. Close the other editor before recovering this workspace.');}
    if(!Number.isInteger(existing.pid)||existing.pid<1||!/^[-\da-f]{36}$/i.test(existing.instance||''))throw new EditorError(409,'The workspace lock is unreadable. Close the other editor before recovering this workspace.');
    if(alive(existing.pid))throw new EditorError(409,'This workspace is already open in another editor.');
    // Only one caller may recover this particular stale lock. A later caller
    // must recheck the identity under its own claim before touching the lock.
    const markerName='.editor.recovery-'+existing.instance+'.json',marker=path.join(directory,markerName);let claimed=false;
    try{
      try{await atomicJSON(marker,lockData,{exclusive:true});claimed=true;}
      catch(error){if(error.code!=='EEXIST')throw error;throw new EditorError(409,'Workspace recovery is active or was interrupted. After all editor processes are closed, remove '+markerName+' before retrying.');}
      let latest;try{latest=await readJSON(lockPath);}catch(error){if(error.code!=='ENOENT')throw error;}
      if(latest){
        if(latest.instance!==existing.instance||latest.pid!==existing.pid||alive(latest.pid))throw new EditorError(409,'Workspace ownership changed. Close the other editor and retry.');
        await fs.unlink(lockPath);
      }
      try{await acquire();}catch(error){if(error.code==='EEXIST')throw new EditorError(409,'This workspace is already open in another editor.');throw error;}
    }finally{if(claimed)await fs.unlink(marker).catch(error=>{if(error.code!=='ENOENT')throw error;});}
  }
  async function close(){
    if(!ownsLock)return;
    try{const actual=await readJSON(lockPath);if(actual.instance===instance)await fs.unlink(lockPath);}catch(error){if(error.code!=='ENOENT')throw error;}finally{ownsLock=false;}
  }
  try{
    await lock();await fs.mkdir(historyDirectory,{recursive:true,mode:0o700});
    const historyStat=await fs.lstat(historyDirectory);if(!historyStat.isDirectory()||historyStat.isSymbolicLink())throw new EditorError(500,'The workspace history is not a regular directory.');
    const metaPath=path.join(directory,'workspace.json'),pointerPath=path.join(directory,'current.json'),materializedPath=path.join(directory,'materialized.json');let meta;
    try{meta=await readJSON(metaPath);}catch(error){if(error.code!=='ENOENT')throw error;meta={schema:'contamination.editor.workspace.v1',workspaceId:randomUUID(),createdAt:new Date().toISOString()};await atomicJSON(metaPath,meta);}
    if(meta.schema!=='contamination.editor.workspace.v1'||!/^[-\da-f]{36}$/i.test(meta.workspaceId))throw new EditorError(500,'Workspace metadata is damaged. Restore it from a backup.');
    const fileFor=revision=>path.join(historyDirectory,String(revisionNumber(revision)).padStart(12,'0')+'.json');
    async function get(revision){revision=revisionNumber(revision);try{return validateSnapshot(await readJSON(fileFor(revision)),meta.workspaceId,revision);}catch(error){if(error.code==='ENOENT')throw new EditorError(404,'That version was not found.');throw error;}}
    async function numbers(){return (await fs.readdir(historyDirectory)).filter(name=>/^\d{12}\.json$/.test(name)).map(name=>Number(name.slice(0,12))).filter(n=>n>0).sort((a,b)=>b-a);}
    let current;
    try{const pointer=await readJSON(pointerPath);current=await get(revisionNumber(pointer.revision));}
    catch(error){
      if(error.code!=='ENOENT')throw error;
      const revisions=await numbers();
      if(revisions.length){current=await get(revisions[0]);await atomicJSON(pointerPath,{revision:current.revision});}
    }
    let tail=Promise.resolve(),accepting=true;
    async function materialize(snapshot){
      for(const name of ['letter','model'])await atomicText(path.join(directory,name+'.md'),snapshot.documents[name]);
      await atomicJSON(materializedPath,{revision:snapshot.revision,hashes:snapshot.hashes});
    }
    async function append(documents,{baseRevision,restoredFrom,reason}={}){
      documents=validateDocuments(documents);
      if(current&&baseRevision!==current.revision)throw new EditorError(409,'A newer version is saved. Your draft has not replaced it.',{revision:current.revision});
      if(current&&!restoredFrom&&current.documents.letter===documents.letter&&current.documents.model===documents.model)return structuredClone(current);
      const highest=(await numbers())[0]||0,revision=highest+1;
      if(revision>999999999999)throw new EditorError(500,'This workspace has reached its version limit.');
      const snapshot={schema:'contamination.editor.snapshot.v1',workspaceId:meta.workspaceId,revision,parentRevision:current?.revision??null,savedAt:new Date().toISOString(),documents,hashes:{letter:hash(documents.letter),model:hash(documents.model)},...(restoredFrom?{restoredFrom}: {}),...(reason?{reason}: {})};
      // A complete immutable history file is durable before the current pointer advances.
      await atomicJSON(fileFor(revision),snapshot,{exclusive:true});
      await atomicJSON(pointerPath,{revision});current=snapshot;await materialize(snapshot);return structuredClone(snapshot);
    }
    function enqueue(task){if(!accepting)return Promise.reject(new EditorError(503,'The editor is closing. Reopen it before saving.'));const result=tail.then(task);tail=result.catch(()=>{});return result;}
    async function readMirrors(){
      const result={};
      for(const name of ['letter','model']){
        const filename=path.join(directory,name+'.md');
        try{await regularFile(filename);const content=await fs.readFile(filename,'utf8');if(Buffer.byteLength(content)>MAX_DOCUMENT_BYTES)throw new EditorError(413,'A Markdown file is too large.');result[name]=content;}catch(error){if(error.code!=='ENOENT')throw error;}
      }
      return result;
    }
    async function recoverExternal(){
      const mirrors=await readMirrors();let receipt;
      try{receipt=await readJSON(materializedPath);}catch(error){if(error.code!=='ENOENT')throw error;}
      const documents={...current.documents};let changed=false,needsMaterialization=receipt?.revision!==current.revision||['letter','model'].some(name=>mirrors[name]===undefined||hash(mirrors[name])!==current.hashes[name]);
      for(const name of ['letter','model'])if(mirrors[name]!==undefined){
        const actual=hash(mirrors[name]);
        // A mirror matching the prior receipt is an interrupted materialization,
        // not a newer external edit. Unknown bytes are preserved as a new draft.
        if(actual!==current.hashes[name]&&actual!==receipt?.hashes?.[name]){documents[name]=mirrors[name];changed=true;}
      }
      if(changed)await append(documents,{baseRevision:current.revision,reason:'Recovered external Markdown changes'});
      else if(needsMaterialization)await materialize(current);
    }
    if(!current){const mirrors=await readMirrors();await append({...seedDocuments||{letter:'',model:''},...mirrors});}
    else await recoverExternal();
    return {
      directory,workspaceId:meta.workspaceId,
      current:()=>structuredClone(current),get,
      history:async()=>Promise.all((await numbers()).map(async revision=>{const value=await get(revision);return {revision,savedAt:value.savedAt,restoredFrom:value.restoredFrom??null,reason:value.reason??null};})),
      save:(documents,options)=>enqueue(async()=>{await recoverExternal();return append(documents,options);}),
      restore:(revision,baseRevision)=>enqueue(async()=>{await recoverExternal();const snapshot=await get(revision);return append(snapshot.documents,{baseRevision,restoredFrom:snapshot.revision});}),
      close:async()=>{accepting=false;await tail;await close();}
    };
  }catch(error){await close().catch(()=>{});throw error;}
}
