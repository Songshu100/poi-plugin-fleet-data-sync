'use strict';
const https=require('node:https'),fs=require('node:fs/promises'),path=require('node:path');
const {hash,json,filesFor,supportsSchema,safeProfile,safeSnapshot,compareManifest}=require('./storage');
const {syncDocuments}=require('./documents');
const LIMIT=64*1024*1024;
function endpoint(raw){
 if(typeof raw!=='string'||!raw.trim()||raw.length>2048)throw Error('DAV_INVALID_URL');
 let u;try{u=new URL(raw.trim())}catch{throw Error('DAV_INVALID_URL')}
 if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||/%(?:2f|5c|00)/i.test(u.pathname)||raw.includes('\\')||/%(?:2f|5c|00|2e)/i.test(raw))throw Error('DAV_INVALID_URL');
 u.pathname=u.pathname.replace(/\/+$/,'')+'/';return u.href;
}
function validateUser(v){if(typeof v!=='string'||!v.trim()||v.length>256||/[:\r\n\0]/.test(v))throw Error('DAV_INVALID_USER');return v}
function validatePassword(v){if(typeof v!=='string'||!v||v.length>4096||/[\r\n\0]/.test(v))throw Error('DAV_PASSWORD_REQUIRED');return v}
function nativeRequest(url,method,headers,body){
 return new Promise((resolve,reject)=>{
  let timer;const fail=()=>reject(Error('DAV_NETWORK_ERROR'));
  const req=https.request(url,{method,headers,rejectUnauthorized:true,agent:false},res=>{
   const chunks=[];let size=0;
   res.on('data',b=>{size+=b.length;if(size>LIMIT){req.destroy();reject(Error('DAV_RESPONSE_TOO_LARGE'));return}chunks.push(b)});
   res.once('error',fail);res.once('aborted',fail);res.once('end',()=>resolve({status:res.statusCode,headers:res.headers,bytes:Buffer.concat(chunks)}));
  });
  timer=setTimeout(()=>{reject(Error('DAV_TIMEOUT'));req.destroy()},30000);
  req.once('close',()=>clearTimeout(timer));req.once('error',fail);
  req.end(body);
 });
}
const strongTag=v=>typeof v==='string'&&/^"[^"\r\n]+"$/.test(v);
const safeHash=h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h);
class WebDAVAdapter {
 constructor({url,user,password,request=nativeRequest}){
  this.url=endpoint(url);this.auth='Basic '+Buffer.from(validateUser(user)+':'+validatePassword(password),'utf8').toString('base64');this.request=request;this.dirs=new Set();
 }
 async call(method,key,headers={},body){
  const url=new URL(key.split('/').filter(Boolean).map(encodeURIComponent).join('/')+(key.endsWith('/')?'/':''),this.url);
  if(url.origin!==new URL(this.url).origin||!url.href.startsWith(this.url))throw Error('DAV_INVALID_PATH');
  const r=await this.request(url,method,{Authorization:this.auth,...headers,...(body?{'Content-Length':String(body.length)}:{})},body);
  if(r.status>=300&&r.status<400)throw Error('DAV_REDIRECT_REFUSED');
  if(r.status===401||r.status===403)throw Error('DAV_AUTH_FAILED');
  if(r.status===412||r.status===409&&method==='PUT')throw Error('DAV_CONFLICT');
  if(r.status===429||r.status>=500)throw Error('DAV_SERVER_ERROR');
  return r;
 }
 async mkdir(key){
  const parts=key.split('/').filter(Boolean);let d='';
  for(const part of parts){d+=part+'/';if(this.dirs.has(d))continue;
   const r=await this.call('MKCOL',d);
   if(r.status!==201){
    if(r.status!==405)throw Error('DAV_DIRECTORY_FAILED');
    const check=await this.call('PROPFIND',d,{Depth:'0','Content-Type':'application/xml'},Buffer.from('<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>'));
    if(check.status!==207||!/<(?:[\w.-]+:)?collection(?:\s[^>]*)?\s*\/?\s*>/i.test(check.bytes.toString('utf8')))throw Error('DAV_DIRECTORY_FAILED');
   }
   this.dirs.add(d);
  }
 }
 async get(key){
  const r=await this.call('GET',key,{'Accept-Encoding':'identity','Cache-Control':'no-cache'});
  if(r.status===404)return null;
  if(r.status!==200)throw Error('DAV_READ_FAILED');
  return {bytes:r.bytes,etag:r.headers.etag};
 }
 async put(key,bytes,old){
  if(old&&!strongTag(old.etag))throw Error('DAV_ETAG_REQUIRED');
  if(bytes.length>LIMIT)throw Error('DAV_RESPONSE_TOO_LARGE');
  await this.mkdir(key.split('/').slice(0,-1).join('/'));
  const r=await this.call('PUT',key,{'Content-Type':key.endsWith('.json')?'application/json':'text/markdown; charset=utf-8',...(old?{'If-Match':old.etag}:{'If-None-Match':'*'})},bytes);
  if(![200,201,204].includes(r.status))throw Error('DAV_WRITE_FAILED');
  const checked=await this.get(key);if(!checked||!checked.bytes.equals(bytes))throw Error('DAV_VERIFY_FAILED');
  return checked;
 }
 async immutable(key,bytes){
  const old=await this.get(key);
  if(old){if(!old.bytes.equals(bytes))throw Error('DAV_IMMUTABLE_CONFLICT');return}
  await this.put(key,bytes,null);
 }
 parsePointer(old,p){
  if(!old)return null;
  let q;try{q=JSON.parse(old.bytes)}catch{throw Error('DAV_POINTER_INVALID')}
  if(!supportsSchema(q.schema_version)||q.profile_id!==p||!safeSnapshot(q.snapshot_id)||!safeHash(q.manifest_sha256)||!Number.isFinite(Date.parse(q.committed_at)))throw Error('DAV_POINTER_INVALID');
  return q;
 }
 async sync(source,p,v){
  if(!safeProfile(p)||!safeSnapshot(v.manifest.snapshot_id))throw Error('DAV_INVALID_PATH');
  const base='export/profiles/'+p+'/',id=v.manifest.snapshot_id,snap=base+'snapshots/'+id+'/',pointerKey=base+'latest.json',fullKey=base+'latest_full.json';
  const old=await this.get(pointerKey),q=this.parsePointer(old,p);
  if(q){
   const m=await this.get(base+'snapshots/'+q.snapshot_id+'/manifest.json');let manifest;
   if(!m||hash(m.bytes)!==q.manifest_sha256)throw Error('DAV_POINTER_INVALID');
   try{manifest=JSON.parse(m.bytes)}catch{throw Error('DAV_POINTER_INVALID')}
   if(manifest.profile_id!==p||manifest.snapshot_id!==q.snapshot_id||manifest.created_at!==q.committed_at||!supportsSchema(manifest.schema_version)||manifest.schema_version!==q.schema_version)throw Error('DAV_POINTER_INVALID');
   if(compareManifest(manifest,v.manifest)>0)throw Error('TARGET_HAS_NEWER_SNAPSHOT');
   if(q.snapshot_id===id&&q.manifest_sha256!==v.manifest_hash)throw Error('DAV_IMMUTABLE_CONFLICT');
  }
  const docs=await syncDocuments(this);
  const from=source.dir(p,id);
  const checkedSource=async(file,digest,size)=>{const bytes=await fs.readFile(file);if(hash(bytes)!==digest||(size!==undefined&&bytes.length!==size))throw Error('DAV_SOURCE_CHANGED');return bytes};
  if(v.manifest.master_sha256)await this.immutable(base+'master/'+v.manifest.master_sha256+'.json',await checkedSource(path.join(source.profile(p),'master',v.manifest.master_sha256+'.json'),v.manifest.master_sha256));
  for(const k of filesFor(v.manifest)){const name=k+'.json',entry=v.manifest.files[name];await this.immutable(snap+name,await checkedSource(path.join(from,name),entry.sha256,entry.bytes))}
  await this.immutable(snap+'manifest.json',await checkedSource(path.join(from,'manifest.json'),v.manifest_hash));
  // One writer per target/profile. Check the pointer again before publishing; conditional
  // writes reject concurrent changes. Full and pointer are separate resources, so readers
  // must compare IDs and retry on mismatch.
  const current=await this.get(pointerKey);
  if(!!old!==!!current||(old&&(!old.bytes.equals(current.bytes)||old.etag!==current.etag)))throw Error('DAV_CONFLICT');
  const full=json({...v.manifest,datasets:v.data,master:v.master}),of=await this.get(fullKey);
  // Do not replace a full view from a newer writer even if its pointer is not yet committed.
  if(of){let existing;try{existing=JSON.parse(of.bytes)}catch{throw Error('DAV_POINTER_INVALID')}
   if(existing.profile_id!==p||!safeSnapshot(existing.snapshot_id)||!Number.isFinite(Date.parse(existing.created_at)))throw Error('DAV_POINTER_INVALID');
   if(compareManifest(existing,v.manifest)>0)throw Error('TARGET_HAS_NEWER_SNAPSHOT');
  }
  if(!of||!of.bytes.equals(full))await this.put(fullKey,full,of);
  const pointer=json({schema_version:v.manifest.schema_version,profile_id:p,snapshot_id:id,manifest_sha256:v.manifest_hash,committed_at:v.manifest.created_at});
  if(!old||!old.bytes.equals(pointer))await this.put(pointerKey,pointer,old);
  const check=await this.get(pointerKey),checkFull=await this.get(fullKey);
  if(!check?.bytes.equals(pointer)||!checkFull?.bytes.equals(full))throw Error('DAV_VERIFY_FAILED');
  return {result:q?.manifest_sha256===v.manifest_hash?'unchanged':'webdav_written',docsPreserved:docs.preserved};
 }
}
module.exports={WebDAVAdapter,endpoint,validateUser,validatePassword,nativeRequest};
