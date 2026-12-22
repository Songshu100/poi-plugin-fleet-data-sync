'use strict';
const fs=require('node:fs/promises'), path=require('node:path'), crypto=require('node:crypto');
const FILES=['ships','equipment','fleets','resources','quests','status'];
const HISTORY='quest_history';
const supportsSchema=v=>v==='1.0.0'||v==='1.1.0';
function filesFor(m){if(!supportsSchema(m?.schema_version))throw Error('MANIFEST_INVALID');return m.schema_version==='1.1.0'?[...FILES,HISTORY]:FILES}
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const json=v=>Buffer.from(JSON.stringify(v,null,2)+'\n','utf8');
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const safeProfile=p=>/^p-[a-f0-9]{24}$/.test(p);
const safeSnapshot=s=>typeof s==='string'&&/^(?:\d{8}T\d{9}Z|\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.\d{3})-[a-f0-9]{8}$/.test(s);
const {runtimeTime}=require('./local-time');
function localId(d,suffix=crypto.randomBytes(4).toString('hex'),localTime=runtimeTime){return localTime.snapshotId(d,suffix)}
function localTimestamp(d,localTime=runtimeTime){return localTime.timestamp(d)}
function compareManifest(a,b){return Date.parse(a.created_at)-Date.parse(b.created_at)||a.snapshot_id.localeCompare(b.snapshot_id)}
const snapshotFiles=m=>['manifest.json',...filesFor(m).map(k=>k+'.json')];
async function entries(p){try{return await fs.readdir(p,{withFileTypes:true})}catch(e){if(e.code==='ENOENT')return [];throw e}}
async function sizeOf(p){let stat;try{stat=await fs.lstat(p)}catch(e){if(e.code==='ENOENT')return 0;throw e}if(stat.isSymbolicLink())return 0;if(stat.isFile())return stat.size;if(!stat.isDirectory())return 0;let sum=0;for(const e of await entries(p))sum+=await sizeOf(path.join(p,e.name));return sum}

const safeHash=h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h);
const stamp=()=>new Date().toISOString();
async function atomic(p,b) {
  await fs.mkdir(path.dirname(p),{recursive:true});
  const t=p+'.tmp-'+crypto.randomBytes(6).toString('hex');
  try {
    const f=await fs.open(t,'wx',0o600);
    try {await f.writeFile(b);await f.sync()} finally {await f.close()}
    await fs.rename(t,p);
  } finally {await fs.rm(t,{force:true}).catch(()=>{})}
}
// A manual export must target the exact file chosen in the save dialog.
// Never permit an explicit export to overwrite internal snapshot/config/sync files.
function inside(parent,file){
  const rel=path.relative(parent,file);return rel===''||(!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep));
}
async function validateExportPath(destination,zip,protectedDirs=[]){
  if(typeof destination!=='string'||!path.isAbsolute(destination)||destination.includes('\0'))throw Error('INVALID_EXPORT_PATH');
  const output=path.resolve(destination),extension=zip?'.zip':'.json';
  if(path.extname(output).toLowerCase()!==extension)throw Error('EXPORT_EXTENSION_MISMATCH');
  const parent=path.dirname(output),realParent=await fs.realpath(parent);
  if(!(await fs.stat(realParent)).isDirectory())throw Error('INVALID_EXPORT_PATH');
  const physical=path.join(realParent,path.basename(output));
  for(const d of protectedDirs){
    if(inside(path.resolve(d),output))throw Error('EXPORT_RESERVED_PATH');
    // Check canonical paths too, guarding against directory junctions / symlinks.
    let resolved;try{resolved=await fs.realpath(d)}catch(e){if(e.code!=='ENOENT')throw e;continue}
    if(inside(resolved,physical))throw Error('EXPORT_RESERVED_PATH');
  }
  try{const st=await fs.lstat(output);if(st.isSymbolicLink()||!st.isFile())throw Error('INVALID_EXPORT_PATH')}
  catch(e){if(e.code!=='ENOENT')throw e}
  return output;
}
class Storage {
  constructor(root,localTime=runtimeTime){this.root=path.resolve(root);this.localTime=localTime}
  profile(p){if(!safeProfile(p)) throw Error('INVALID_PROFILE'); return path.join(this.root,'export','profiles',p)}
  dir(p,s){if(!safeSnapshot(s))throw Error('INVALID_SNAPSHOT');return path.join(this.profile(p),'snapshots',s)}
  async verify(p,s,expected) {
    const base=this.dir(p,s), b=await fs.readFile(path.join(base,'manifest.json'));
    if(expected&&hash(b)!==expected)throw Error('MANIFEST_HASH_MISMATCH');
    const m=JSON.parse(b);
    if(m.format!=='poi-fleet-data-sync'||!supportsSchema(m.schema_version)||m.snapshot_id!==s||m.profile_id!==p)throw Error('MANIFEST_INVALID');
    const data={};
    for(const k of filesFor(m)) {
      const entry=m.files?.[k+'.json'];
      if(!entry||!safeHash(entry.sha256))throw Error('DATASET_MISSING');
      const v=await fs.readFile(path.join(base,k+'.json'));
      if(v.length!==entry.bytes||hash(v)!==entry.sha256)throw Error('DATASET_HASH_MISMATCH');
      data[k]=JSON.parse(v);
    }
    if(Object.keys(m.files??{}).length!==filesFor(m).length)throw Error('MANIFEST_INVALID');
    if(m.schema_version==='1.1.0')require('./quest-history').validate(data[HISTORY],p);
    let master=null;
    if(m.master_sha256!==null) {
      if(!safeHash(m.master_sha256))throw Error('MASTER_HASH_INVALID');
      const v=await fs.readFile(path.join(this.profile(p),'master',m.master_sha256+'.json'));
      if(hash(v)!==m.master_sha256)throw Error('MASTER_HASH_MISMATCH');
      master=JSON.parse(v);
    }
    return {manifest:m,manifest_hash:hash(b),data,master};
  }
  async point(p,v) {
    // The pointer is authoritative. The combined convenience file is independently atomic.
    await this.writeFull(p,v);
    await atomic(path.join(this.profile(p),'latest.json'),json({schema_version:v.manifest.schema_version,profile_id:p,snapshot_id:v.manifest.snapshot_id,manifest_sha256:v.manifest_hash,committed_at:v.manifest.created_at}));
  }
  async writeFull(p,v) {
    const full=path.join(this.profile(p),'latest_full.json'),bytes=json({...v.manifest,datasets:v.data,master:v.master});
    try {if((await fs.readFile(full)).equals(bytes))return}catch(e){if(e.code!=='ENOENT')throw e}
    await atomic(full,bytes);
  }
  // Only inspect owned, ordinary snapshot directories; never follow reparse links.
  async ownedDir(p,s) {
    const dirs=[path.join(this.root,'export'),path.join(this.root,'export','profiles'),this.profile(p),path.join(this.profile(p),'snapshots'),this.dir(p,s)];
    for(const d of dirs){const st=await fs.lstat(d);if(!st.isDirectory()||st.isSymbolicLink())throw Error('UNSAFE_SNAPSHOT_PATH')}
    const list=await entries(dirs.at(-1));
    if(list.some(e=>!e.isFile()||e.isSymbolicLink())||!list.some(e=>e.name==='manifest.json'))throw Error('UNKNOWN_SNAPSHOT_CONTENTS');
    const expected=snapshotFiles(await read(path.join(dirs.at(-1),'manifest.json')));
    if(list.length!==expected.length||list.some(e=>!expected.includes(e.name)))throw Error('UNKNOWN_SNAPSHOT_CONTENTS');
    return dirs.at(-1);
  }
  async catalog(p) {
    const list=[];
    const base=path.join(this.profile(p),'snapshots');
    for(const e of await entries(base)){
      if(!safeSnapshot(e.name)||!e.isDirectory()||e.isSymbolicLink())continue;
      try{
        const dir=await this.ownedDir(p,e.name),m=await read(path.join(dir,'manifest.json'));
        if(m.snapshot_id!==e.name||m.profile_id!==p||m.format!=='poi-fleet-data-sync'||!supportsSchema(m.schema_version)||!Number.isFinite(Date.parse(m.created_at)))continue;
        let bytes=0;for(const name of snapshotFiles(m))bytes+=(await fs.lstat(path.join(dir,name))).size;
        list.push({id:e.name,manifest:m,bytes});
      }catch{} // Unknown or incomplete data is never a deletion candidate.
    }
    return list.sort((a,b)=>compareManifest(b.manifest,a.manifest));
  }
  async recover(p) {
    const base=this.profile(p);
    let pointer=null, valid=null, recovered=false;
    try {pointer=await read(path.join(base,'latest.json')); if(pointer.profile_id!==p||!safeHash(pointer.manifest_sha256))throw Error('POINTER_INVALID'); valid=await this.verify(p,pointer.snapshot_id,pointer.manifest_sha256)}catch(e){if(e.code!=='ENOENT'||pointer)recovered=true}
    for(const item of await this.catalog(p)) {
      if(valid&&compareManifest(item.manifest,valid.manifest)<=0)break;
      try {valid=await this.verify(p,item.id);recovered=true;break}catch{recovered=true}
    }
    if(valid){if(recovered)await this.point(p,valid);else await this.writeFull(p,valid)}
    return {snapshot:valid,recovered};
  }
  async commit(p,data,master,fingerprint) {
    const base=this.profile(p);
    await this.localTime.refresh();
    const created=new Date(),snapshot_id=localId(created,undefined,this.localTime);
    const stage=path.join(base,'snapshots','.stage-'+snapshot_id);
    await fs.mkdir(stage,{recursive:true});
    try {
      let mh=null;
      if(master) {const b=json(master);mh=hash(b);const mp=path.join(base,'master',mh+'.json');try{if(hash(await fs.readFile(mp))!==mh)await atomic(mp,b)}catch(e){if(e.code!=='ENOENT')throw e;await atomic(mp,b)}}
      const m={format:'poi-fleet-data-sync',schema_version:Object.hasOwn(data,HISTORY)?'1.1.0':'1.0.0',plugin_version:require('../package.json').version,snapshot_id,profile_id:p,created_at:created.toISOString(),created_at_local:localTimestamp(created,this.localTime),timezone:this.localTime.zone(created),fingerprint,master_sha256:mh,files:{}};
      if(m.schema_version==='1.1.0')require('./quest-history').validate(data[HISTORY],p);
      for(const k of filesFor(m)) {const b=json(data[k]);await atomic(path.join(stage,k+'.json'),b);m.files[k+'.json']={sha256:hash(b),bytes:b.length}}
      await atomic(path.join(stage,'manifest.json'),json(m));
      // Verify staging bytes before making directory visible.
      for(const [f,e] of Object.entries(m.files))if(hash(await fs.readFile(path.join(stage,f)))!==e.sha256)throw Error('STAGE_HASH_MISMATCH');
      await fs.rename(stage,this.dir(p,snapshot_id));
      const verified=await this.verify(p,snapshot_id);
      await this.point(p,verified);
      return verified;
    } finally {await fs.rm(stage,{recursive:true,force:true}).catch(()=>{})}
  }
  async usage(){let bytes=0;for(const name of ['config','export','outbox','exports'])bytes+=await sizeOf(path.join(this.root,name));return bytes}
  // Global budget across profiles; keep each profile's latest valid snapshot.
  // Recent history is per profile; daily archives are additional to recent history.
  async prune({maxSnapshots=30,dailyDays=30,maxBytes=256*1024*1024,manual=false,now=Date.now()}={}) {
    const root=path.join(this.root,'export','profiles');
    for(const d of [path.join(this.root,'export'),root]){
      let st;try{st=await fs.lstat(d)}catch(e){if(e.code==='ENOENT')return {deleted:0,freed:0,overBudget:false,skipped:0};throw e}
      if(!st.isDirectory()||st.isSymbolicLink())throw Error('UNSAFE_SNAPSHOT_PATH');
    }
    await this.localTime.refresh();
    const all=[], latest=[], preferred=[], today=this.localTime.day(new Date(now)), daysCutoff=this.localTime.cutoffDay(new Date(now),dailyDays);
    let skipped=0,deleted=0,freed=0;
    for(const e of await entries(root)){
      if(!safeProfile(e.name)||!e.isDirectory()||e.isSymbolicLink())continue;
      const p=e.name,rows=await this.catalog(p);
      const listed=await entries(path.join(this.profile(p),'snapshots'));
      skipped+=Math.max(0,listed.filter(x=>safeSnapshot(x.name)).length-rows.length);
      let current;try{current=(await this.recover(p)).snapshot}catch{skipped++;continue}
      if(!current){skipped+=rows.length;continue} // don't touch profiles without a valid recovery anchor
      const chosen=new Set(),days=new Set();
      const latestId=current.manifest.snapshot_id;
      const currentRow=rows.find(r=>r.id===latestId);
      if(!currentRow){skipped+=rows.length;continue}
      latest.push({...currentRow,p});
      const dayOf=m=>m.created_at_local?.match(/^\d{4}-\d{2}-\d{2}T/) ? m.created_at_local.slice(0,10):this.localTime.day(new Date(m.created_at));
      days.add(dayOf(current.manifest));
      for(const row of rows.filter(r=>r.id!==latestId)){
        const item={...row,p};all.push(item);
        if(manual)continue;
        const day=dayOf(row.manifest);
        if(chosen.size<maxSnapshots){chosen.add(row.id);days.add(day);preferred.push({...item,priority:0})}
        else if(dailyDays>0&&day>=daysCutoff&&day<=today&&!days.has(day)){days.add(day);preferred.push({...item,priority:1})}
      }
    }
    let retained=latest.reduce((n,r)=>n+r.bytes,0);
    const keep=new Set();
    for(const row of preferred.sort((a,b)=>a.priority-b.priority||compareManifest(b.manifest,a.manifest))){
      if(retained+row.bytes<=maxBytes){retained+=row.bytes;keep.add(row.p+'/'+row.id)}
    }
    // Delete solely verified known historical snapshots. Keep unknown/corrupt data.
    for(const row of all){
      if(keep.has(row.p+'/'+row.id))continue;
      try{
        const dir=await this.ownedDir(row.p,row.id);
        await this.verify(row.p,row.id);
        // Never remove a directory now referenced by the latest pointer.
        const pointer=await read(path.join(this.profile(row.p),'latest.json'));
        if(pointer.snapshot_id===row.id){skipped++;continue}
        await fs.rm(dir,{recursive:true,force:false});deleted++;freed+=row.bytes;
      }catch{skipped++;retained+=row.bytes}
    }
    return {deleted,freed,overBudget:!manual&&retained>maxBytes,skipped};
  }
  exportPath(destination,zip,extraProtected=[]){return validateExportPath(destination,zip,[...['config','export','outbox'].map(d=>path.join(this.root,d)),...extraProtected])}
  async export(p,s,zip=false,destination,extraProtected=[]) {
    const output=await this.exportPath(destination,zip,extraProtected);
    const v=await this.verify(p,s);
    const full=json({...v.manifest,datasets:v.data,master:v.master});
    if(!zip)await atomic(output,full);
    else {
      const entries=[['manifest.json',json(v.manifest)],...filesFor(v.manifest).map(k=>[k+'.json',json(v.data[k])])];
      if(v.master)entries.push(['master/'+v.manifest.master_sha256+'.json',json(v.master)]);
      // Every ZIP is portable and self-contained for first-time AI users. Use
      // only this release's static bundled guides, never private/local edits.
      entries.push(['snapshot.json',full]);
      const docs=await require('./documents').bundled();
      for(const [key,bytes] of Object.entries(docs))entries.push([key.slice('export/'.length),bytes]);
      await atomic(output,require('./zip').zip(entries));
    }
    return output;
  }
}
module.exports={Storage,FILES,filesFor,supportsSchema,atomic,read,json,hash,safeProfile,safeSnapshot,stamp,localId,localTimestamp,compareManifest,sizeOf};
