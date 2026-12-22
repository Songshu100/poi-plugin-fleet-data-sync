'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {Storage,filesFor,atomic,compareManifest}=require('./storage');
const {syncDocuments,localDocuments}=require('./documents');
function overlap(a,b){const r=path.relative(a,b);return !r||(!r.startsWith('..'+path.sep)&&r!=='..'&&!path.isAbsolute(r))}
class FolderAdapter {
  constructor(target){this.target=path.resolve(target);this.kind='folder'}
  async sync(source,p,v) {
    // Resolve real paths to prevent accidentally using the local data root as a target.
    await fs.mkdir(this.target,{recursive:true});
    const src=await fs.realpath(source.root),dst=await fs.realpath(this.target);
    if(overlap(src,dst)||overlap(dst,src))throw Error('TARGET_OVERLAPS_LOCAL');
    const dest=new Storage(dst),s=v.manifest.snapshot_id,dir=dest.dir(p,s),from=source.dir(p,s);
    const current=await dest.recover(p);
    if(current.snapshot&&compareManifest(current.snapshot.manifest,v.manifest)>0)throw Error('TARGET_HAS_NEWER_SNAPSHOT');
    const docs=await syncDocuments(localDocuments(dst));
    if(current.snapshot?.manifest_hash===v.manifest_hash)return {result:'unchanged',docsPreserved:docs.preserved};
    if(v.manifest.master_sha256) {
      const name=v.manifest.master_sha256+'.json';
      await atomic(path.join(dest.profile(p),'master',name),await fs.readFile(path.join(source.profile(p),'master',name)));
    }
    // Incomplete stage is not visible to readers.
    const stage=dir+'.stage-'+require('node:crypto').randomBytes(4).toString('hex');
    await fs.mkdir(stage,{recursive:true});
    try{
      for(const f of [...filesFor(v.manifest).map(k=>k+'.json'),'manifest.json'])await atomic(path.join(stage,f),await fs.readFile(path.join(from,f)));
      try{await fs.rename(stage,dir)}catch(e){if(!['EEXIST','ENOTEMPTY','EPERM'].includes(e.code))throw e}
      const checked=await dest.verify(p,s,v.manifest_hash);
      await dest.point(p,checked);
      return {result:'folder_written',docsPreserved:docs.preserved};
    }finally{await fs.rm(stage,{recursive:true,force:true}).catch(()=>{})}
  }
}
module.exports={FolderAdapter,overlap};
