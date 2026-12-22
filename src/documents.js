'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {hash,atomic,json}=require('./storage');
const root=path.join(__dirname,'..');
const mappings={'export/format.md':'docs/FORMAT.md','export/AI-HANDOFF.md':'docs/AI-HANDOFF.md','export/schemas/latest.schema.json':'schemas/latest.schema.json','export/schemas/snapshot.schema.json':'schemas/snapshot.schema.json'};
const receipt='export/documentation.json';
// Legacy 0.1.0-alpha.4 format.md was written locally without a receipt.
const legacyFormat='728835553a0f230ae8bfc3060d0c805278281e9f89eb7f01ea6622ae6eeeb321';
async function bundled(){
 const files={};for(const [key,src] of Object.entries(mappings))files[key]=await fs.readFile(path.join(root,src));
 return files;
}
// Only replace bytes that match a prior plugin receipt or known legacy version.
// Unknown/custom content is preserved. The receipt is informational and never executable.
async function syncDocuments(io){
 const files=await bundled(),old=await io.get(receipt);let known={};
 if(old)try{const x=JSON.parse(old.bytes);if(x.format==='poi-fleet-data-sync-docs')known=x.files??{}}catch{}
 const next={},preserved=[];
 for(const [key,bytes] of Object.entries(files)){
  const current=await io.get(key),digest=hash(bytes);
  if(current&&hash(current.bytes)===digest){next[key]=digest;continue}
  if(current&&hash(current.bytes)!==known[key]&&!(key==='export/format.md'&&hash(current.bytes)===legacyFormat)){preserved.push(key);continue}
  await io.put(key,bytes,current);next[key]=digest;
 }
 // Do not replace a foreign or malformed receipt.
 if(old){try{if(JSON.parse(old.bytes).format!=='poi-fleet-data-sync-docs')return {preserved:[...preserved,receipt]}}catch{return {preserved:[...preserved,receipt]}}}
 const body=json({format:'poi-fleet-data-sync-docs',version:require('../package.json').version,files:next});
 if(!old||!old.bytes.equals(body))await io.put(receipt,body,old);
 return {preserved};
}
function localDocuments(dir){
 const locate=key=>path.join(dir,...key.split('/'));
 async function guard(key){
  let p=dir;
  for(const part of key.split('/').slice(0,-1)){p=path.join(p,part);try{const st=await fs.lstat(p);if(!st.isDirectory()||st.isSymbolicLink())throw Error('UNSAFE_DOCUMENT_PATH')}catch(e){if(e.code==='ENOENT')break;throw e}}
 }
 return {
  async get(key){await guard(key);const p=locate(key);try{const st=await fs.lstat(p);if(!st.isFile()||st.isSymbolicLink())throw Error('UNSAFE_DOCUMENT_PATH');return {bytes:await fs.readFile(p)}}catch(e){if(e.code==='ENOENT')return null;throw e}},
  async put(key,bytes,old){await guard(key);const p=locate(key);let current=null;try{const st=await fs.lstat(p);if(!st.isFile()||st.isSymbolicLink())throw Error('UNSAFE_DOCUMENT_PATH');current=await fs.readFile(p)}catch(e){if(e.code!=='ENOENT')throw e}
   if((!!current!==!!old)||(current&&!current.equals(old.bytes)))throw Error('DOCUMENT_CHANGED');await atomic(p,bytes)}
 };
}
module.exports={syncDocuments,localDocuments,bundled};
