'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {Storage,hash,json}=require('../src/storage'),{WebDAVAdapter,endpoint}=require('../src/webdav'),{Controller}=require('../src/controller'),{FolderAdapter}=require('../src/folder');
const p='p-'+'a'.repeat(24),url='https://dav.example.invalid/dav/fleet/',user='test-user',password='SYNTHETIC_APP_PASSWORD';
async function temp(t){const d=await fs.mkdtemp(path.join(os.tmpdir(),'fleet-dav-'));t.after(()=>fs.rm(d,{recursive:true,force:true}));return d}
const data=n=>({ships:[{instance_id:n}],equipment:[],fleets:[],resources:{},quests:null,status:{datasets:{}}});
function simulated(){
 const files=new Map(),dirs=new Set(['/dav/fleet/']),calls=[];let n=0;
 const sim={files,dirs,calls,offline:false,authFail:false,redirect:false,weak:false,failKey:null,conflictKey:null,corruptKey:null,
  async request(u,m,h,b){
   const k=u.pathname;calls.push({m,k,headers:h});
   assert.equal(u.origin,'https://dav.example.invalid');
   assert.equal(h.Authorization,'Basic '+Buffer.from(user+':'+password).toString('base64'));
   const res=(status,bytes=Buffer.alloc(0),headers={})=>({status,bytes,headers});
   if(sim.offline)throw Error('DAV_NETWORK_ERROR');
   if(sim.authFail)return res(401);
   if(sim.redirect)return res(302,Buffer.alloc(0),{location:'https://untrusted.invalid/'});
   if(m==='MKCOL'){if(dirs.has(k))return res(405);const parent=k.slice(0,-1).replace(/[^/]+$/,'');if(!dirs.has(parent))return res(409);dirs.add(k);return res(201)}
   if(m==='PROPFIND')return dirs.has(k)?res(207,Buffer.from('<d:multistatus xmlns:d="DAV:"><d:collection/></d:multistatus>')):res(404);
   const f=files.get(k);
   if(m==='GET')return f?res(200,sim.corruptKey&&k.endsWith(sim.corruptKey)?Buffer.from('corrupt'):f.bytes,{etag:sim.weak?'W/'+f.etag:f.etag}):res(404);
   if(m==='PUT'){
    if(sim.failKey&&k.endsWith(sim.failKey))return res(503);
    if(sim.conflictKey&&k.endsWith(sim.conflictKey))return res(412);
    if(!dirs.has(k.replace(/[^/]+$/,'')))return res(409);
    if(h['If-None-Match']==='*'&&f||h['If-Match']&&f?.etag!==h['If-Match'])return res(412);
    assert.ok(h['If-None-Match']==='*'||h['If-Match']);
    files.set(k,{bytes:Buffer.from(b),etag:'"'+(++n)+'"'});return res(f?204:201)
   }
   throw Error('Unexpected HTTP method '+m);
  }};
 return sim;
}
const adapter=s=>new WebDAVAdapter({url,user,password,request:s.request.bind(s)});
const prefix='/dav/fleet/export/profiles/'+p+'/';
test('WebDAV validates HTTPS URLs and credentials; prevents leaked auth through redirects',async()=>{
 for(const bad of ['http://example.com/','https://u:p@example.com/','https://example.com/?password=x','https://example.com/#a','https://example.com/%2fetc','https://example.com/%2e%2e/'])assert.throws(()=>endpoint(bad),/DAV_INVALID_URL/);
 assert.equal(endpoint('https://example.com/folder'),'https://example.com/folder/');
 assert.throws(()=>new WebDAVAdapter({url,user:'u:x',password}),/DAV_INVALID_USER/);
 assert.throws(()=>new WebDAVAdapter({url,user,password:null}),/DAV_PASSWORD_REQUIRED/);
 const s=simulated();s.redirect=true;await assert.rejects(adapter(s).get('export/format.md'),/DAV_REDIRECT_REFUSED/);assert.equal(s.calls.length,1);
});
test('WebDAV first sync uploads only private-safe export allowlist, verifies bytes and publishes pointer last; unchanged sends no PUT',async t=>{
 const store=new Storage(await temp(t)),v=await store.commit(p,data(1),{ships:[]},'a'),s=simulated();
 assert.equal((await adapter(s).sync(store,p,v)).result,'webdav_written');
 const keys=[...s.files.keys()];assert.ok(keys.every(k=>k.startsWith('/dav/fleet/export/')));
 assert.ok(keys.some(k=>k.endsWith('AI-HANDOFF.md')));assert.ok(keys.some(k=>k.endsWith('snapshot.schema.json')));
 assert.ok(!keys.some(k=>/config|outbox|settings|DEVELOPMENT_LOG/.test(k)));
 assert.equal(JSON.parse(s.files.get(prefix+'latest.json').bytes).manifest_sha256,v.manifest_hash);
 assert.deepEqual(JSON.parse(s.files.get(prefix+'latest_full.json').bytes).datasets,v.data);
 assert.equal(s.calls.filter(c=>c.m==='PUT').at(-1).k,prefix+'latest.json');
 for(const [name,entry] of Object.entries(v.manifest.files))assert.equal(hash(s.files.get(prefix+'snapshots/'+v.manifest.snapshot_id+'/'+name).bytes),entry.sha256);
 const before=s.calls.length;assert.equal((await adapter(s).sync(store,p,v)).result,'unchanged');assert.equal(s.calls.slice(before).filter(c=>c.m==='PUT').length,0);
 // Restore missing documentation even when there are no new snapshots.
 s.files.delete('/dav/fleet/export/AI-HANDOFF.md');await adapter(s).sync(store,p,v);
 assert.ok(s.files.has('/dav/fleet/export/AI-HANDOFF.md'));
});
test('WebDAV failed upload keeps old pointer and resumes; old client cannot replace newer remote history',async t=>{
 const store=new Storage(await temp(t)),s=simulated(),a=await store.commit(p,data(1),null,'a');await adapter(s).sync(store,p,a);
 const before=Buffer.from(s.files.get(prefix+'latest.json').bytes);
 const b=await store.commit(p,data(2),null,'b');s.failKey='ships.json';
 await assert.rejects(adapter(s).sync(store,p,b),/DAV_SERVER_ERROR/);assert.deepEqual(s.files.get(prefix+'latest.json').bytes,before);
 assert.equal((await store.recover(p)).snapshot.manifest_hash,b.manifest_hash);
 s.failKey=null;await adapter(s).sync(store,p,b);assert.equal(JSON.parse(s.files.get(prefix+'latest.json').bytes).snapshot_id,b.manifest.snapshot_id);
 await assert.rejects(adapter(s).sync(store,p,a),/TARGET_HAS_NEWER_SNAPSHOT/);
});
test('WebDAV ETag conflict and readback corruption cannot report success',async t=>{
 const store=new Storage(await temp(t)),s=simulated(),a=await store.commit(p,data(1),null,'a');await adapter(s).sync(store,p,a);
 const b=await store.commit(p,data(2),null,'b'),before=s.files.get(prefix+'latest.json').bytes;
 s.conflictKey='latest_full.json';await assert.rejects(adapter(s).sync(store,p,b),/DAV_CONFLICT/);assert.deepEqual(s.files.get(prefix+'latest.json').bytes,before);
 s.conflictKey=null;s.weak=true;await assert.rejects(adapter(s).sync(store,p,b),/DAV_ETAG_REQUIRED/);assert.deepEqual(s.files.get(prefix+'latest.json').bytes,before);
 s.weak=false;s.corruptKey='latest_full.json';await assert.rejects(adapter(s).sync(store,p,b),/DAV_POINTER_INVALID|DAV_VERIFY_FAILED/);assert.deepEqual(s.files.get(prefix+'latest.json').bytes,before);
});
test('Folder docs bootstrap old targets and preserve custom guide across unchanged sync and cleanup',async t=>{
 const store=new Storage(await temp(t)),target=await temp(t),a=await store.commit(p,data(1),null,'a'),f=new FolderAdapter(target);
 await f.sync(store,p,a);const guide=path.join(target,'export','AI-HANDOFF.md'),custom=Buffer.from('My custom notes');
 await fs.writeFile(guide,custom);const res=await f.sync(store,p,a);assert.equal(res.result,'unchanged');assert.ok(res.docsPreserved.includes('export/AI-HANDOFF.md'));assert.deepEqual(await fs.readFile(guide),custom);
 await fs.unlink(path.join(target,'export','format.md'));await f.sync(store,p,a);assert.ok((await fs.readFile(path.join(target,'export','format.md'))).length>0);
 await store.prune({manual:true});assert.deepEqual(await fs.readFile(guide),custom);
});
function setup(root,vault,s){
 const state={info:{basic:{api_member_id:123},ships:{1:{api_id:1,api_ship_id:1,api_lv:1}},equips:[],fleets:[],resources:[1,2,3,4,5,6,7,8],useitems:[]},const:{}};
 const c=new Controller({root,store:{getState:()=>state,subscribe:()=>()=>{}},eventTarget:new EventTarget(),vault,webdavFactory:opts=>new WebDAVAdapter({...opts,request:s.request.bind(s)})});
 return {c,state};
}
const observe=c=>c.onResponse({path:'/kcsapi/api_port/port',body:{api_data:{api_basic:{api_member_id:123},api_ship:[{}],api_deck_port:[],api_material:[]}}});
test('WebDAV controller stores only optional encrypted credential, survives restart and clears on target change',async t=>{
 const root=await temp(t),s=simulated(),vault={available:()=>true,seal:v=>{assert.equal(v,password);return 'TEST_ENCRYPTED_BLOB'},open:v=>{assert.equal(v,'TEST_ENCRYPTED_BLOB');return password}};
 let {c}=setup(root,vault,s);await c.start();observe(c);await c.save();
 await c.configure({auto:false,mode:'webdav',webdavUrl:url,webdavUser:user,webdavPassword:password,webdavRemember:true});assert.equal(c.getUI().credentialReady,true);
 const cfg=path.join(root,'config','settings.json'),stored=await fs.readFile(cfg,'utf8');assert.ok(stored.includes('TEST_ENCRYPTED_BLOB'));assert.ok(!stored.includes(password));assert.ok(!JSON.stringify(c.getUI()).includes(password));
 await c.sync();await c.stop();({c}=setup(root,vault,s));await c.start();t.after(()=>c.stop());observe(c);await c.save();assert.ok(c.getUI().credentialReady);
 await assert.rejects(c.configure({webdavUrl:'https://other.invalid/dav/'}),/DAV_PASSWORD_REQUIRED/);assert.equal(c.settings.webdavUrl,url);
 await c.configure({webdavPassword:'',webdavRemember:false});assert.equal(c.getUI().credentialReady,false);assert.ok(!(await fs.readFile(cfg,'utf8')).includes('TEST_ENCRYPTED_BLOB'));
 await assert.rejects(c.sync(),/DAV_PASSWORD_REQUIRED/);assert.equal(c.view.pending,1);
});
test('session-only WebDAV remains local on failure, pending survives restart, no credentials persisted, new password restores delivery',async t=>{
 const root=await temp(t),s=simulated(),vault={available:()=>false,seal:()=>{throw Error('unexpected')},open:()=>{throw Error('unexpected')}};
 let {c}=setup(root,vault,s);await c.start();observe(c);await c.save();
 await assert.rejects(c.configure({mode:'webdav',webdavUrl:url,webdavUser:user,webdavPassword:password,webdavRemember:true}),/DAV_SECURE_STORAGE_UNAVAILABLE/);
 await c.configure({auto:false,mode:'webdav',webdavUrl:url,webdavUser:user,webdavPassword:password,webdavRemember:false});
 assert.ok(!JSON.stringify(c.getUI()).includes(password));s.offline=true;await assert.rejects(c.sync(),/DAV_NETWORK_ERROR/);assert.equal(c.view.pending,1);
 const manifest=(await c.storage.recover(c.profile)).snapshot.manifest_hash;
 assert.ok(!(await fs.readFile(path.join(root,'config','settings.json'),'utf8')).includes(password));
 await c.stop();({c}=setup(root,vault,s));await c.start();t.after(()=>c.stop());observe(c);await c.save();
 assert.equal(c.getUI().credentialReady,false);assert.equal(c.view.pending,1);assert.ok(manifest);
 await c.configure({webdavPassword:password});s.offline=false;await c.sync();assert.equal(c.view.pending,0);assert.equal(c.view.lastSyncResult,'webdav_written');
 const before=new Map([...s.files].map(([k,v])=>[k,hash(v.bytes)]));await c.cleanup();assert.deepEqual(new Map([...s.files].map(([k,v])=>[k,hash(v.bytes)])),before);
});

test('native HTTPS transport verifies TLS and rejects untrusted server; actual loopback WebDAV round trip',async t=>{
 const {spawnSync,spawn}=require('node:child_process'),https=require('node:https');
 if(spawnSync('openssl',['version'],{stdio:'ignore'}).status!==0){t.skip('openssl unavailable for temporary TLS fixture');return}
 const dir=await temp(t),key=path.join(dir,'tls-key.pem'),cert=path.join(dir,'tls-cert.pem');
 const gen=spawnSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore'});
 if(gen.status!==0){t.skip('openssl cannot create temporary TLS fixture');return}
 const s=simulated();
 const server=https.createServer({key:await fs.readFile(key),cert:await fs.readFile(cert)},async(req,res)=>{
  const chunks=[];for await(const x of req)chunks.push(x);
  try{const r=await s.request(new URL(req.url,'https://dav.example.invalid'),req.method,{'Authorization':req.headers.authorization,'If-None-Match':req.headers['if-none-match'],'If-Match':req.headers['if-match']},Buffer.concat(chunks));res.writeHead(r.status,r.headers);res.end(r.bytes)}catch{res.writeHead(500);res.end()}
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const address='https://127.0.0.1:'+server.address().port+'/dav/fleet/';
 await assert.rejects(new WebDAVAdapter({url:address,user,password}).get('export/format.md'),/DAV_NETWORK_ERROR/);
 assert.equal(s.calls.length,0);
 const store=new Storage(dir),v=await store.commit(p,data(1),null,'a');
 const script=`(async()=>{const {Storage}=require('./src/storage');const {WebDAVAdapter}=require('./src/webdav');const storage=new Storage(process.argv[1]),p=process.argv[2],v=(await storage.recover(p)).snapshot;const r=await new WebDAVAdapter({url:process.argv[3],user:process.argv[4],password:process.argv[5]}).sync(storage,p,v);console.log(r.result)})().catch(e=>{console.error(e.message);process.exitCode=1})`;
 const child=spawn(process.execPath,['-e',script,dir,p,address,user,password],{cwd:path.join(__dirname,'..'),env:{...process.env,NODE_EXTRA_CA_CERTS:cert},stdio:['ignore','pipe','pipe']});
 let out='',err='';child.stdout.on('data',x=>out+=x);child.stderr.on('data',x=>err+=x);
 const code=await new Promise(resolve=>child.on('close',resolve));
 assert.equal(code,0,err);assert.match(out,/webdav_written/);assert.equal(JSON.parse(s.files.get(prefix+'latest.json').bytes).manifest_sha256,v.manifest_hash);
});

test('Beta updates an unmodified previous-version guide and preserves user-edited format docs',async t=>{
 const dir=await temp(t),{syncDocuments,localDocuments}=require('../src/documents');
 const guide=path.join(dir,'export','AI-HANDOFF.md'),fmt=path.join(dir,'export','format.md'),receipt=path.join(dir,'export','documentation.json');
 const old=Buffer.from('old bundled guide\n'),oldFmt=Buffer.from('old bundled format\n'),custom=Buffer.from('my own format notes\n');
 await fs.mkdir(path.dirname(guide),{recursive:true});
 await fs.writeFile(guide,old);await fs.writeFile(fmt,custom);
 await fs.writeFile(receipt,JSON.stringify({format:'poi-fleet-data-sync-docs',version:'0.1.0-alpha.7',files:{'export/AI-HANDOFF.md':hash(old),'export/format.md':hash(oldFmt)}}));
 const result=await syncDocuments(localDocuments(dir));
 assert.equal(result.preserved.includes('export/format.md'),true);
 assert.deepEqual(await fs.readFile(guide),await fs.readFile(path.join(__dirname,'../docs/AI-HANDOFF.md')));
 assert.deepEqual(await fs.readFile(fmt),custom);
 assert.equal(JSON.parse(await fs.readFile(receipt)).version,require('../package.json').version);
});

test('WebDAV schema 1.1 quest history migration: claim file verified and failed upload leaves legacy pointer intact',async t=>{
 const H=require('../src/quest-history'),store=new Storage(await temp(t)),sim=simulated();
 const a=await store.commit(p,data(1),null,'legacy');await adapter(sim).sync(store,p,a);
 const h=H.fresh(p,Date.now());H.add(h,H.capture({postBody:{api_quest_id:'1010'},body:{api_material:[1,2,3,4],api_bounus_count:1,api_bounus:[{api_type:12,api_count:1,api_item:{api_id:533,api_level:2}}]}},{type:4},Date.now()),Date.now());
 const b=await store.commit(p,{...data(1),quest_history:h},null,'history');sim.failKey='quest_history.json';
 await assert.rejects(adapter(sim).sync(store,p,b),/DAV_SERVER_ERROR/);
 assert.equal(JSON.parse(sim.files.get(prefix+'latest.json').bytes).schema_version,'1.0.0');
 sim.failKey=null;await adapter(sim).sync(store,p,b);
 const pointer=JSON.parse(sim.files.get(prefix+'latest.json').bytes);
 assert.equal(pointer.schema_version,'1.1.0');assert.equal(pointer.manifest_sha256,b.manifest_hash);
 assert.deepEqual(JSON.parse(sim.files.get(prefix+'latest_full.json').bytes).datasets.quest_history,h);
 assert.equal(hash(sim.files.get(prefix+'snapshots/'+b.manifest.snapshot_id+'/quest_history.json').bytes),b.manifest.files['quest_history.json'].sha256);
 assert.equal((await adapter(sim).sync(store,p,b)).result,'unchanged');
 await assert.rejects(adapter(sim).sync(store,p,a),/TARGET_HAS_NEWER_SNAPSHOT/);
});
