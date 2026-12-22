'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {Controller}=require('../src/controller'),{Storage,json,hash}=require('../src/storage'),N=require('../src/normalize'),{FolderAdapter}=require('../src/folder');
const profile='p-'+ 'a'.repeat(24);
const fixture=()=>({info:{basic:{api_member_id:123456,api_nickname:'PRIVATE_NAME',api_token:'SECRET_TOKEN'},ships:{101:{api_id:101,api_ship_id:50,api_lv:90,api_slot:[201,-1,-1],api_slot_ex:0,api_password:'SECRET_PASSWORD'},102:{api_id:102,api_ship_id:50,api_lv:45,api_slot:[-1]}},equips:{201:{api_id:201,api_slotitem_id:12,api_level:4}},fleets:[{api_id:1,api_ship:[101,102,-1]}],resources:[123,456,789,10,11,12,13,14],useitems:{57:5,58:{api_id:58,api_count:3}}},const:{$ships:{50:{api_id:50,api_name:'Fixture',api_afterlv:60,api_aftershipid:'51'}},$equips:{12:{api_id:12,api_name:'Fixture equip'}},$useitems:{57:{api_id:57,api_name:'Fixture item'}}}});
async function temp(t){const d=await fs.mkdtemp(path.join(os.tmpdir(),'fleet-test-'));t.after(()=>fs.rm(d,{recursive:true,force:true}));return d}
function data(n=1){return {ships:[{instance_id:n}],equipment:[],fleets:[],resources:{},quests:null,status:{datasets:{}}}}
const port=(member=123456)=>({path:'/kcsapi/api_port/port',body:{api_data:{api_basic:{api_member_id:member},api_ship:[{}],api_deck_port:[{}],api_material:[{}]}}});
function setup(root,s=fixture(),options={}){
 const c=new Controller({root,store:{getState:()=>s,subscribe:()=>()=>{}},eventTarget:new EventTarget(),poiVersion:'12.0.1',...options});
 return {c,s};
}
test('normalize duplicates by instance, owner, unknown field and private fields',()=>{
 const f=fixture(),ships=N.ships(f.info.ships),e=N.equipment(f.info.equips,ships);
 assert.equal(ships.length,2);assert.equal(ships[0].master_id,ships[1].master_id);assert.equal(ships[0].extra_slot,0);assert.equal(ships[0].hp,null);
 assert.equal(e[0].owner_ship_id,101);assert.equal(e[0].stars,4);assert.equal(e[0].proficiency,null);
 assert.equal(N.resources(f.info.resources,f.info.useitems).materials.fast_repair,12);
 assert.deepEqual(N.resources(f.info.resources,f.info.useitems).useitems,[{item_id:57,count:5},{item_id:58,count:3}]);
 assert.equal(N.master(f.const).ships[0].remodel_to,51);
 assert.doesNotMatch(JSON.stringify({ships,e}),/SECRET|password/);
});
test('atomic snapshots, checksum verification and fallback after corrupted latest',async t=>{
 const root=await temp(t),s=new Storage(root),a=await s.commit(profile,data(1),null,'one');
 await new Promise(r=>setTimeout(r,5));const b=await s.commit(profile,data(2),null,'two');
 assert.equal((await s.recover(profile)).snapshot.manifest.snapshot_id,b.manifest.snapshot_id);
 await fs.writeFile(path.join(s.dir(profile,b.manifest.snapshot_id),'ships.json'),'[]');
 await assert.rejects(s.verify(profile,b.manifest.snapshot_id),/HASH/);
 const r=await s.recover(profile);assert.equal(r.snapshot.manifest.snapshot_id,a.manifest.snapshot_id);assert.equal(r.recovered,true);
});
test('recover valid committed snapshot after pointer loss',async t=>{
 const s=new Storage(await temp(t));const a=await s.commit(profile,data(),null,'one');
 await fs.unlink(path.join(s.profile(profile),'latest.json'));
 assert.equal((await s.recover(profile)).snapshot.manifest.snapshot_id,a.manifest.snapshot_id);
});
test('folder adapter verifies and is idempotent, rejects overlapping paths',async t=>{
 const s=new Storage(await temp(t)),target=await temp(t),a=await s.commit(profile,data(),{ships:[]},'one'),f=new FolderAdapter(target);
 assert.equal((await f.sync(s,profile,a)).result,'folder_written');
 assert.equal((await f.sync(s,profile,a)).result,'unchanged');
 assert.equal((await new Storage(target).recover(profile)).snapshot.manifest_hash,a.manifest_hash);
 await assert.rejects(new FolderAdapter(s.root).sync(s,profile,a),/OVERLAPS/);
});
test('controller waits for fresh port, records partial quests, retains unknowns, deduplicates and isolates accounts',async t=>{
 const {c,s}=setup(await temp(t));await c.start();t.after(()=>c.stop());
 assert.equal(await c.save(),null);
 c.onResponse({path:'/kcsapi/api_get_member/require_info',body:{api_data:{api_slot_item:[],api_useitem:[]}}});
 c.onResponse(port());const a=await c.save();
 assert.equal(a.data.status.counts.ships,2);assert.equal(a.data.status.counts.equipment,1);assert.equal(a.data.quests,null);
 assert.equal((await c.save()).manifest_hash,a.manifest_hash);
 c.onResponse({path:'/kcsapi/api_get_member/questlist',body:{api_data:{api_list:[-1,{api_no:77,api_title:'Fixture quest',api_state:2}],api_page_count:2,api_disp_page:1,api_count:2}},postBody:{api_token:'SECRET_TOKEN'}});
 const b=await c.save();assert.equal(b.data.status.datasets.quests.coverage,'partial');assert.equal(b.data.quests.items[0].quest_id,77);
 assert.doesNotMatch(JSON.stringify(b),/123456|SECRET|PRIVATE_NAME/);
 const dest=await temp(t);const z=await c.export(true,path.join(dest,'custom.zip'));assert.equal((await fs.readFile(z)).readUInt32LE(),0x04034b50);
 const j=await c.export(false,path.join(dest,'custom.json'));assert.equal(JSON.parse(await fs.readFile(j)).datasets.ships.length,2);
 await c.sync('auto');assert.ok(c.view.lastAutoStart);assert.equal(c.view.lastSyncResult,'local_verified');assert.ok(c.view.nextAuto);
 // Switch accounts with cached old equipment still in Redux.
 c.onResponse(port(654321));s.info.basic={api_member_id:654321};s.info.ships={301:{api_id:301,api_ship_id:66,api_lv:1}};
 const d=await c.save();assert.notEqual(d.manifest.profile_id,a.manifest.profile_id);assert.equal(d.data.equipment,null);assert.equal(d.data.quests,null);
});
test('unknown inventory is not fabricated; previous same-profile data is marked stale on restart',async t=>{
 const root=await temp(t);let {c}=setup(root);await c.start();c.onResponse({path:'/api_get_member/require_info',body:{api_slot_item:[],api_useitem:[]}});c.onResponse(port());const first=await c.save();await c.stop();
 ({c}=setup(root));await c.start();t.after(()=>c.stop());c.onResponse(port());const second=await c.save();
 assert.equal(first.manifest.profile_id,second.manifest.profile_id);assert.equal(second.data.status.datasets.equipment.coverage,'stale');assert.equal(second.data.equipment.length,1);
});
test('folder failure preserves local snapshot and persistent pending state',async t=>{
 const root=await temp(t);const {c}=setup(root);await c.start();t.after(()=>c.stop());c.onResponse(port());const a=await c.save();
 await c.configure({auto:false,mode:'folder',folder:root});
 await assert.rejects(c.sync(),/OVERLAPS/);
 assert.equal(c.view.pending,1);assert.equal(c.view.lastSyncResult,'failed');assert.equal((await c.storage.recover(c.profile)).snapshot.manifest_hash,a.manifest_hash);
 assert.equal(JSON.parse(await fs.readFile(c.outboxPath())).pending,1);
});
test('CRC32 known-answer',()=>assert.equal(require('../src/zip').crc32(Buffer.from('123456789')),0xcbf43926));
// A separate fake clock/timer controls only automatic sync, keeping I/O real.
function fakeSchedule(start=Date.parse('2026-12-20T07:00:00Z')){
 let now=start,id=0;const pending=new Map();
 return {clock:()=>now,timers:{set(fn,ms){const k=++id;pending.set(k,{fn,at:now+ms});return k},clear(k){pending.delete(k)}},
  advance(ms){now+=ms},fire(){const due=[...pending.entries()].filter(([,v])=>v.at<=now);for(const [k,v] of due){if(pending.delete(k))v.fn()}},pending};
}
test('manual sync resets cadence; restart uses remaining time, and one overdue sync waits for live ships',async t=>{
 const root=await temp(t),timer=fakeSchedule(),interval=5*3600*1000;
 let {c,s}=setup(root,fixture(),timer);await c.start();await c.configure({intervalSeconds:18000});
 c.onResponse(port());await c.save();
 assert.equal(Date.parse(c.view.nextAuto),timer.clock()+interval);
 timer.advance(3600000);await c.sync();const success=timer.clock();
 assert.equal(Date.parse(c.view.lastSuccess),success);assert.equal(Date.parse(c.view.nextAuto),success+interval);
 await c.stop();assert.equal(timer.pending.size,0);
 timer.advance(2*3600000);({c,s}=setup(root,fixture(),timer));await c.start();
 assert.equal(c.view.nextAuto,null);c.onResponse(port());await c.save();
 assert.equal(Date.parse(c.view.nextAuto),success+interval);await c.stop();
 timer.advance(6*3600000);({c,s}=setup(root,fixture(),timer));await c.start();t.after(()=>c.stop());
 assert.equal(c.view.nextAuto,null);const roster=s.info.ships;s.info.ships={};
 c.onResponse(port());assert.equal(await c.save(),null);timer.fire();assert.equal(c.view.nextAuto,null);
 assert.equal(Date.parse(c.view.lastSuccess),success);
 s.info.ships=roster;await c.save();
 assert.equal(Date.parse(c.view.nextAuto),timer.clock());assert.equal(timer.pending.size,1);
 timer.fire();await c.queue;
 assert.equal(Date.parse(c.view.lastSuccess),timer.clock());assert.equal(c.view.lastSyncResult,'local_verified');
 assert.equal(Date.parse(c.view.nextAuto),timer.clock()+interval);assert.equal(timer.pending.size,1);
 timer.fire();assert.equal(timer.pending.size,1); // missed offline cycles are not replayed
});
test('off, target and account changes isolate timers and persisted success',async t=>{
 const root=await temp(t),target=await temp(t),timer=fakeSchedule(),{c,s}=setup(root,fixture(),timer);
 await c.start();t.after(()=>c.stop());await c.configure({intervalSeconds:1800});c.onResponse(port());await c.save();await c.sync();const localSuccess=c.view.lastSuccess;
 timer.advance(3600000);await c.configure({auto:false});assert.equal(c.view.nextAuto,null);
 await c.configure({auto:true});assert.equal(Date.parse(c.view.nextAuto),timer.clock());
 await c.configure({mode:'folder',folder:target});assert.equal(c.view.lastSuccess,null);
 assert.equal(Date.parse(c.view.nextAuto),timer.clock()+1800000);
 await c.sync();assert.notEqual(c.view.lastSuccess,localSuccess);
 await c.configure({mode:'local'});assert.equal(c.view.lastSuccess,localSuccess);assert.equal(Date.parse(c.view.nextAuto),timer.clock());
 c.onResponse(port(654321));s.info.basic={api_member_id:654321};s.info.ships={301:{api_id:301,api_lv:2,api_ship_id:30}};
 await c.save();assert.equal(c.view.lastSuccess,null);assert.equal(Date.parse(c.view.nextAuto),timer.clock()+1800000);
 await c.configure({auto:false});assert.equal(timer.pending.size,0);timer.advance(86400000);timer.fire();assert.equal(c.view.lastSuccess,null);
});
test('failed overdue sync uses bounded retry/backoff, then resumes cadence after success',async t=>{
 const root=await temp(t),target=await temp(t),timer=fakeSchedule(),{c,s}=setup(root,fixture(),timer);
 await c.start();t.after(()=>c.stop());c.onResponse(port());await c.save();await c.configure({mode:'folder',folder:target,intervalSeconds:36});await c.sync();
 const last=c.view.lastSuccess;await fs.rm(target,{recursive:true,force:true});await fs.writeFile(target,'blocked');
 timer.advance(36000);timer.fire();await c.queue;assert.equal(c.view.lastSuccess,last);assert.equal(c.view.pending,1);
 for(const [i,delay] of [[1,15000],[2,60000],[3,300000]]){
  assert.equal(c.retryCount,i);assert.ok(Date.parse(c.view.nextAuto)-timer.clock()>=delay);assert.ok(Date.parse(c.view.nextAuto)-timer.clock()<delay+1000);
  assert.equal(timer.pending.size,1);timer.advance(delay+1000);timer.fire();await c.queue;
 }
 assert.equal(c.retryCount,3);assert.equal(Date.parse(c.view.nextAuto),timer.clock()+36000);
 await fs.unlink(target);await fs.mkdir(target);timer.advance(36000);timer.fire();await c.queue;
 assert.equal(c.view.pending,0);assert.equal(c.retryCount,0);assert.equal(Date.parse(c.view.lastSuccess),timer.clock());assert.equal(Date.parse(c.view.nextAuto),timer.clock()+36000);
});
test('future persisted success after clock correction cannot postpone automatic sync beyond one interval',async t=>{
 const root=await temp(t),timer=fakeSchedule(),{c}=setup(root,fixture(),timer);
 await c.start();t.after(()=>c.stop());c.onResponse(port());await c.save();await c.sync();
 timer.advance(-7200000);await c.configure({intervalSeconds:3600});
 assert.equal(Date.parse(c.view.nextAuto),timer.clock()+3600000);
 timer.advance(3600000);timer.fire();await c.queue;assert.equal(Date.parse(c.view.lastSuccess),timer.clock());
});
test('hour input precision and countdown formatting',()=>{
 const {hoursText,hoursToSeconds,countdown}=require('../src/time');
 for(const [x,n] of [['0.01',36],['.5',1800],['0.50',1800],['5',18000],['1.25',4500],['24',86400],['05.00',18000]])assert.equal(hoursToSeconds(x),n);
 for(const x of ['','.', '0','-1','1e1','0.555','24.01','25','NaN','Infinity',' 1','0.001'])assert.throws(()=>hoursToSeconds(x),/INVALID_INTERVAL/);
 assert.equal(hoursText(100),'0.03');assert.equal(hoursText(1800),'0.5');assert.equal(countdown(5*3600000+61000),'05:01:01');assert.equal(countdown(1),'00:00:01');assert.equal(countdown(-100),'00:00:00');assert.equal(countdown(86400000),'24:00:00');
});
test('allowlisted response fallback when Redux inventory shape is absent',async t=>{
 const {c,s}=setup(await temp(t));delete s.info.useitems;delete s.info.equips;await c.start();t.after(()=>c.stop());
 c.onResponse({path:'/api_get_member/require_info',body:{api_slot_item:[{api_id:201,api_slotitem_id:12,api_level:2,api_token:'SECRET'}],api_useitem:[{api_id:57,api_count:8,api_member_id:123456}]}});
 c.onResponse(port());const a=await c.save();assert.equal(a.data.equipment[0].stars,2);assert.equal(a.data.equipment[0].owner_ship_id,101);assert.equal(a.data.resources.useitems[0].count,8);assert.equal(a.data.status.datasets.equipment.coverage,'partial');assert.doesNotMatch(JSON.stringify(a),/SECRET|123456/);
});
// Minimal deterministic hook harness: exercise the actual panel against a real
// asynchronously initialized Controller without installing the host React runtime.
function mountPanel(c,t,languageSource={language:'zh-CN'},options={}){
 const slots=[],effects=[],cleanups=[];let cursor=0;
 const R={
  createElement:(type,props,...children)=>({type,props:props??{},children}),
  useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v}]},
  useEffect(fn){const i=cursor++;if(!(i in slots)){slots[i]=true;effects.push(fn)}}
 };
 const Panel=require('../src/panel').createPanel(R,options);
 function render(){cursor=0;let tree=Panel({getController:()=>c,getError:()=>null,languageSource});while(effects.length){const off=effects.shift()();if(off)cleanups.push(off);cursor=0;tree=Panel({getController:()=>c,getError:()=>null,languageSource})}return tree}
 function find(tree,pred){if(!tree||typeof tree!=='object')return null;if(pred(tree))return tree;for(const child of tree.children??[]){const match=find(child,pred);if(match)return match}return null}
 t.after(()=>{for(const off of cleanups)off()});
 return {render,find};
}
test('restart hydrates the settings panel before exposing inputs and uses saved 100s interval',async t=>{
 const root=await temp(t);
 let {c}=setup(root);await c.start();await c.configure({intervalSeconds:100,language:'zh-CN'});c.onResponse(port());const first=await c.save();await c.stop();
 ({c}=setup(root));t.after(()=>c.stop());
 const panel=mountPanel(c,t),number=tree=>panel.find(tree,n=>n.type==='input'&&n.props.name==='intervalHours');
 // Mount the settings page before its async config-file read finishes.
 assert.equal(c.getUI().settingsReady,false);
 assert.equal(number(panel.render()),null);
 await assert.rejects(c.configure({intervalSeconds:1800}),/SETTINGS_NOT_READY/);
 await c.start();
 assert.equal(number(panel.render()).props.value,'0.03');
 c.onResponse(port());const current=await c.save();
 assert.equal(current.manifest.profile_id,first.manifest.profile_id);
 const remaining=(Date.parse(c.getUI().nextAuto)-Date.now())/1000;
 assert.ok(remaining>98&&remaining<=100, 'timer uses the persisted 100 second setting');
 const actual=panel.find(panel.render(),n=>n.type==='small'&&n.children.includes('旧版实际间隔： 00:01:40'));
 assert.ok(actual);
 const next=panel.find(panel.render(),n=>n.type==='strong'&&n.children.some(x=>typeof x==='string'&&/\(00:01:(39|40)\)$/.test(x)));
 assert.ok(next);
 assert.equal(number(panel.render()).props.value,'0.03');
 assert.equal(JSON.parse(await fs.readFile(path.join(root,'config','settings.json'))).settings.intervalSeconds,100);
});
test('panel preserves genuine edits during updates, applies only edited fields, and reflects persisted settings',async t=>{
 const {c}=setup(await temp(t));await c.start();t.after(()=>c.stop());
 await c.configure({intervalSeconds:100,language:'zh-CN'});
 const p=mountPanel(c,t);
 const number=tree=>p.find(tree,n=>n.type==='input'&&n.props.name==='intervalHours');
 number(p.render()).props.onChange({target:{value:'1.25'}});
 await c.configure({auto:false}); // Another settings panel changes an unedited field.
 assert.equal(number(p.render()).props.value,'1.25');
 const apply=p.find(p.render(),n=>n.type==='button'&&n.children.includes('应用设置'));
 assert.equal(apply.props.disabled,false);await apply.props.onClick();
 assert.equal(number(p.render()).props.value,'1.25');assert.equal(c.settings.auto,false);
 assert.equal(c.settings.intervalSeconds,4500);
 const saved=p.find(p.render(),n=>n.type==='button'&&n.children.includes('应用设置'));
 assert.equal(saved.props.disabled,true);
});
test('panel rejects extra precision, normalizes hours and preserves invalid drafts until corrected',async t=>{
 const {c}=setup(await temp(t));await c.start();t.after(()=>c.stop());
 const p=mountPanel(c,t),input=()=>p.find(p.render(),n=>n.type==='input'&&n.props.name==='intervalHours');
 const apply=()=>p.find(p.render(),n=>n.type==='button'&&n.children.includes('应用设置'));
 assert.equal(input().props.value,'5');input().props.onChange({target:{value:'0.555'}});assert.equal(input().props.value,'5');
 input().props.onChange({target:{value:'25'}});await apply().props.onClick();assert.equal(c.settings.intervalSeconds,18000);
 assert.equal(input().props.value,'25');input().props.onChange({target:{value:'01.20'}});input().props.onBlur();
 assert.equal(input().props.value,'1.2');await apply().props.onClick();assert.equal(c.settings.intervalSeconds,4320);
 input().props.onChange({target:{value:'0.01'}});await apply().props.onClick();assert.equal(c.settings.intervalSeconds,36);
});
test('persisted non-default settings (folder mode and custom root) hydrate on a fresh controller',async t=>{
 const root=await temp(t),custom=await temp(t),folder=await temp(t);
 let {c}=setup(root);await c.start();
 await c.configure({language:'en-US',dataRoot:custom,mode:'folder',folder,auto:false,intervalSeconds:100});await c.stop();
 ({c}=setup(root));t.after(()=>c.stop());const p=mountPanel(c,t);p.render();
 await c.start();const tree=p.render();
 const num=p.find(tree,n=>n.type==='input'&&n.props.name==='intervalHours');
 assert.equal(num.props.value,'0.03');
 assert.equal(c.settings.language,undefined); // language is controlled by Poi, not saved settings
 assert.equal(p.find(tree,n=>n.type==='select'&&n.props.value==='folder').props.value,'folder');
 assert.ok(p.find(tree,n=>n.type==='input'&&n.props.value===custom));
 assert.ok(p.find(tree,n=>n.type==='input'&&n.props.value===folder));
 assert.equal(p.find(tree,n=>n.props.role==='switch'&&n.props.name==='auto').props['aria-checked'],false);
});

async function retime(storage,p,v,created,id=v.manifest.snapshot_id,local=null){
 const prev=storage.dir(p,v.manifest.snapshot_id),next=storage.dir(p,id);
 if(prev!==next)await fs.rename(prev,next);
 const m={...v.manifest,snapshot_id:id,created_at:new Date(created).toISOString()};
 if(local)m.created_at_local=local;else delete m.created_at_local;
 await fs.writeFile(path.join(next,'manifest.json'),json(m));
 return storage.verify(p,id);
}
test('local filenames are Windows-safe; legacy and timezone-shifted names recover by UTC timestamp; full JSON repairs',async t=>{
 const {localId,localTimestamp,safeSnapshot}=require('../src/storage');
 const d=new Date(2026,11,19,20,24,24,161);
 assert.equal(localId(d,'0a76cbc6'),'2026-12-19_20-24-24.161-0a76cbc6');
 assert.equal(new Date(localTimestamp(d)).toISOString(),d.toISOString());
 assert.ok(safeSnapshot('20261219T174706161Z-0a76cbc6'));assert.ok(!safeSnapshot('../bad'));
 const s=new Storage(await temp(t));
 const legacy=await retime(s,profile,await s.commit(profile,data(1),null,'old'),'2026-11-01T08:30:00Z','20261101T083000000Z-aaaaaaaa');
 const newer=await retime(s,profile,await s.commit(profile,data(2),{ships:[]},'new'),'2026-11-01T09:15:00Z','2026-11-01_01-15-00.000-bbbbbbbb','2026-11-01T01:15:00.000-08:00');
 await s.point(profile,legacy);
 assert.equal((await s.recover(profile)).snapshot.manifest_hash,newer.manifest_hash);
 const full=path.join(s.profile(profile),'latest_full.json');
 assert.equal(JSON.parse(await fs.readFile(full)).datasets.ships[0].instance_id,2);
 await fs.writeFile(full,'broken');
 await s.recover(profile);assert.equal(JSON.parse(await fs.readFile(full)).snapshot_id,newer.manifest.snapshot_id);
 const target=await temp(t);const f=new FolderAdapter(target);
 await f.sync(s,profile,legacy);await f.sync(s,profile,newer);
 await assert.rejects(f.sync(s,profile,legacy),/NEWER/);
 assert.equal(JSON.parse(await fs.readFile(path.join(new Storage(target).profile(profile),'latest_full.json'))).snapshot_id,newer.manifest.snapshot_id);
});
test('retention keeps recent history and one daily representative, global byte budget preserves latest per account',async t=>{
 const s=new Storage(await temp(t)),other='p-'+'b'.repeat(24),now=new Date(2026,11,19,12).getTime();
 const list=[];
 for(const [i,days] of [5,2,2,1,0,0].entries()){
   const d=new Date(now-days*86400000+i*1000),v=await s.commit(profile,data(i),null,'f'+i);
   list.push(await retime(s,profile,v,d));
 }
 await s.point(profile,list[5]);
 const b=await s.commit(other,data(19),null,'other');
 let r=await s.prune({maxSnapshots:1,dailyDays:3,maxBytes:1e8,now});
 assert.equal(r.deleted,2); // latest + recent + one for yesterday and one for two days ago
 assert.deepEqual(new Set((await s.catalog(profile)).map(x=>x.id)),new Set([list[5],list[4],list[3],list[2]].map(x=>x.manifest.snapshot_id)));
 r=await s.prune({maxSnapshots:30,dailyDays:30,maxBytes:1,now});
 assert.equal(r.overBudget,true);assert.equal((await s.catalog(profile)).length,1);assert.equal((await s.recover(other)).snapshot.manifest_hash,b.manifest_hash);
});
test('manual permanent cleanup protects both accounts, master, exports, config and unknown or corrupt history',async t=>{
 const root=await temp(t),s=new Storage(root),other='p-'+'c'.repeat(24),master={ships:[]};
 const old=await s.commit(profile,data(1),master,'old');
 const corrupt=await s.commit(profile,data(2),master,'corrupt');
 const unknown=await s.commit(profile,data(3),master,'unknown');
 const current=await s.commit(profile,data(4),master,'current');
 await fs.writeFile(path.join(s.dir(profile,corrupt.manifest.snapshot_id),'ships.json'),'INVALID');
 await fs.writeFile(path.join(s.dir(profile,unknown.manifest.snapshot_id),'personal.txt'),'do not delete');
 const b1=await s.commit(other,data(11),null,'b1'),b2=await s.commit(other,data(12),null,'b2');
 const manual=path.join(root,'exports','manual');await fs.mkdir(manual,{recursive:true});
 const exp=await s.export(profile,old.manifest.snapshot_id,true,path.join(manual,'legacy.zip')),cfg=path.join(root,'config','settings.json');
 await fs.mkdir(path.dirname(cfg),{recursive:true});await fs.writeFile(cfg,'private');
 const before=await s.usage(),r=await s.prune({manual:true}),after=await s.usage();
 assert.equal(r.deleted,2);assert.ok(r.skipped>=1);assert.ok(after<before);
 for(const v of [old,b1])await assert.rejects(fs.stat(s.dir(v.manifest.profile_id,v.manifest.snapshot_id)),{code:'ENOENT'});
 for(const v of [current,b2])assert.equal((await s.recover(v.manifest.profile_id)).snapshot.manifest_hash,v.manifest_hash);
 for(const p of [exp,cfg,path.join(s.profile(profile),'master',current.manifest.master_sha256+'.json'),s.dir(profile,corrupt.manifest.snapshot_id),path.join(s.dir(profile,unknown.manifest.snapshot_id),'personal.txt')])await fs.stat(p);
});
test('cleanup refuses linked profile roots and does not recurse symlinked data when measuring',async t=>{
 const root=await temp(t),outside=await temp(t),remote=new Storage(outside),s=new Storage(root);
 const v=await remote.commit(profile,data(),null,'outside');
 await fs.mkdir(path.join(root,'export'),{recursive:true});
 await fs.symlink(path.join(outside,'export','profiles'),path.join(root,'export','profiles'),'junction');
 await assert.rejects(s.prune({manual:true}),/UNSAFE_SNAPSHOT_PATH/);
 assert.equal(await s.usage(),0);assert.equal((await remote.recover(profile)).snapshot.manifest_hash,v.manifest_hash);
});
test('switches save immediately without applying other drafts or resetting timer on cleanup toggle; cleanup disabled preserves history',async t=>{
 const root=await temp(t),{c,s}=setup(root);await c.start();t.after(()=>c.stop());
 c.onResponse(port());await c.save();await c.configure({intervalSeconds:100,maxSnapshots:1,autoCleanup:false});
 const next=c.view.nextAuto;const p=mountPanel(c,t),find=(key)=>p.find(p.render(),n=>n.props.name===key);
 find('intervalHours').props.onChange({target:{value:'1.25'}});
 await find('autoCleanup').props.onClick();
 assert.equal(c.settings.autoCleanup,true);assert.equal(c.view.nextAuto,next);assert.equal(c.settings.intervalSeconds,100);assert.equal(find('intervalHours').props.value,'1.25');
 await find('auto').props.onClick();assert.equal(c.settings.auto,false);assert.equal(c.view.nextAuto,null);assert.equal(find('intervalHours').props.value,'1.25');
 await find('autoCleanup').props.onClick();
 for(let i=0;i<4;i++){s.info.ships[101].api_lv=91+i;await c.save()}
 assert.ok((await c.storage.catalog(c.profile)).length>=5);
 assert.ok(c.view.localBytes>0);
 const cfg=JSON.parse(await fs.readFile(path.join(root,'config','settings.json'))).settings;
 assert.equal(cfg.auto,false);assert.equal(cfg.autoCleanup,false);assert.equal(cfg.intervalSeconds,100);
 await find('autoCleanup').props.onClick();
 assert.equal((await c.storage.catalog(c.profile)).length,2);
 const apply=p.find(p.render(),n=>n.type==='button'&&n.children.includes('应用设置'));await apply.props.onClick();
 assert.equal(c.settings.intervalSeconds,4500);assert.equal(c.settings.auto,false);
});
test('four complete locales, host language switch and English fallback; menu and cleanup confirmation',async t=>{
 const {resolveLocale,strings}=require('../src/locale');
 for(const [lang,want] of [['zh-Hans','zh-CN'],['zh-HK','zh-TW'],['zh-TW','zh-TW'],['ja','ja-JP'],['ja-JP','ja-JP'],['fr-FR','en-US'],[null,'en-US']])assert.equal(resolveLocale(lang),want);
 for(const x of Object.values(strings))assert.deepEqual(Object.keys(x).sort(),Object.keys(strings['en-US']).sort());
 const {c,s}=setup(await temp(t));await c.start();t.after(()=>c.stop());c.onResponse(port());await c.save();s.info.ships[101].api_lv++;await c.save();
 const listeners=new Set(),lang={language:'zh-CN',on(k,f){listeners.add(f)},off(k,f){listeners.delete(f)}};
 const selected=path.join(await temp(t),'舰队资料.json');
 const p=mountPanel(c,t,lang,{chooseExportPath:async()=>selected}),button=label=>p.find(p.render(),n=>n.type==='button'&&n.children.includes(label));
 p.render();lang.language='ja';for(const f of listeners)f();assert.ok(button('出力 ▾'));
 lang.language='zh-TW';for(const f of listeners)f();assert.ok(button('立即清理'));
 lang.language='fr-FR';for(const f of listeners)f();assert.ok(button('Export ▾'));
 assert.equal(button('Export JSON'),null);await button('Export ▾').props.onClick();assert.ok(button('Export JSON'));assert.ok(button('Export ZIP (AI guide included)'));await button('Export JSON').props.onClick();assert.ok(c.view.exportPath.endsWith('.json'));
 await button('Clean now').props.onClick();assert.ok(button('Delete history'));assert.equal((await c.storage.catalog(c.profile)).length,2);
 await button('Cancel').props.onClick();assert.equal((await c.storage.catalog(c.profile)).length,2);
 await button('Clean now').props.onClick();await button('Delete history').props.onClick();assert.equal((await c.storage.catalog(c.profile)).length,1);
 assert.ok(await fs.stat(c.view.exportPath));
});

test('native Save As offers only selected format, suggestion and optional parent; cancel returns no path',async t=>{
 const {pickExportPath}=require('../src/dialogs'),dir=await temp(t),chosen=path.join(dir,'自选目录.zip'),parent={test:'window'},calls=[];
 const dialog={showSaveDialog:async(...args)=>{calls.push(args);return {canceled:false,filePath:chosen}}};
 const opts={zip:true,snapshotId:'2026-12-19_21-39-29.550-36628644',title:'导出 ZIP',lastDirectory:dir};
 assert.equal(await pickExportPath(opts,{dialog,parent}),chosen);
 assert.equal(calls[0][0],parent);
 assert.equal(calls[0][1].defaultPath,path.join(dir,opts.snapshotId+'.zip'));
 assert.deepEqual(calls[0][1].filters,[{name:'ZIP',extensions:['zip']}]);
 assert.equal(await pickExportPath({...opts,zip:false,lastDirectory:null},{dialog:{showSaveDialog:async options=>{assert.equal(options.defaultPath,opts.snapshotId+'.json');assert.deepEqual(options.filters,[{name:'JSON',extensions:['json']}]);return {canceled:true,filePath:''}}}}),null);
 await assert.rejects(pickExportPath(opts,{dialog:null}),/SAVE_DIALOG_UNAVAILABLE/);
 await assert.rejects(pickExportPath(opts,{dialog:{showSaveDialog:async()=>({canceled:false,filePath:path.join(dir,'wrong.json')})}}),/EXPORT_EXTENSION_MISMATCH/);
});

test('panel export cancel does not call controller; JSON and ZIP write to chosen paths, remembers chosen directory only',async t=>{
 const root=await temp(t),dir=await temp(t),{c}=setup(root);await c.start();t.after(()=>c.stop());c.onResponse(port());await c.save();
 const calls=[],paths=[null,path.join(dir,'舰队快照.json'),path.join(dir,'my fleet.zip')];
 const panel=mountPanel(c,t,{language:'en-US'},{chooseExportPath:async opts=>{calls.push(opts);return paths.shift()}});
 const button=label=>panel.find(panel.render(),n=>n.type==='button'&&n.children.includes(label));
 const click=async(label)=>{await button('Export ▾').props.onClick();await button(label).props.onClick()};
 const original=c.export.bind(c);let writes=0;c.export=async(...args)=>{writes++;return original(...args)};
 await click('Export JSON');assert.equal(writes,0);assert.equal(c.view.exportPath,null);assert.deepEqual(await fs.readdir(dir),[]);
 await click('Export JSON');assert.equal(c.view.exportPath,path.join(dir,'舰队快照.json'));assert.equal(JSON.parse(await fs.readFile(c.view.exportPath)).datasets.ships.length,2);
 await click('Export ZIP (AI guide included)');assert.equal(c.view.exportPath,path.join(dir,'my fleet.zip'));assert.equal((await fs.readFile(c.view.exportPath)).readUInt32LE(),0x04034b50);
 assert.equal(calls[0].lastDirectory,null);assert.equal(calls[2].lastDirectory,dir);
 assert.equal(writes,2);await assert.rejects(fs.stat(path.join(root,'exports','manual')),{code:'ENOENT'});
});

test('explicit exports reject managed paths, wrong extensions and linked destinations; allowed file can be replaced',async t=>{
 const root=await temp(t),outside=await temp(t),{c}=setup(root);await c.start();t.after(()=>c.stop());c.onResponse(port());await c.save();
 const pointer=path.join(c.storage.profile(c.profile),'latest.json'),before=await fs.readFile(pointer);
 await assert.rejects(c.export(false,pointer),/EXPORT_RESERVED_PATH/);
 await assert.rejects(c.export(false),/INVALID_EXPORT_PATH/);
 await assert.rejects(c.export(true,path.join(outside,'wrong.json')),/EXPORT_EXTENSION_MISMATCH/);
 const junction=path.join(outside,'linked');await fs.symlink(c.storage.profile(c.profile),junction,'junction');
 await assert.rejects(c.export(false,path.join(junction,'latest.json')),/EXPORT_RESERVED_PATH/);
 const allowed=path.join(outside,'existing.json');await fs.writeFile(allowed,'old');await c.export(false,allowed);
 assert.equal(JSON.parse(await fs.readFile(allowed)).datasets.ships.length,2);
 assert.deepEqual(await fs.readFile(pointer),before);
 const link=path.join(outside,'link.json');await fs.symlink(allowed,link,'file');
 await assert.rejects(c.export(false,link),/INVALID_EXPORT_PATH/);
 const oldProfile=c.profile,oldGeneration=c.generation;
 c.onResponse({path:'/api_start2/getData',body:{api_data:{}}});c.onResponse(port());await c.save();
 await assert.rejects(c.export(false,path.join(outside,'stale.json'),oldProfile,oldGeneration),/EXPORT_SESSION_CHANGED/);
});

test('status rows and semantic toggle DOM use only namespaced component classes',async t=>{
 const {c}=setup(await temp(t));await c.start();t.after(()=>c.stop());const p=mountPanel(c,t);
 const tree=p.render();
 const collect=(n,out=[])=>{if(n&&typeof n==='object'){if(n.props?.className)out.push(...n.props.className.split(/\s+/));for(const child of n.children??[])collect(child,out)}return out};
 assert.ok(collect(tree).every(n=>n==='fds4'||n.startsWith('fds4-')));
 const row=p.find(tree,n=>n.props.className?.startsWith('fds4-status-row'));assert.equal(row.children.length,2);
 assert.equal(row.children[0].props.className,'fds4-status-label');assert.equal(row.children[1].props.className,'fds4-status-value');
 const toggle=p.find(tree,n=>n.props.role==='switch'&&n.props.name==='auto');assert.equal(toggle.type,'button');assert.equal(toggle.props['aria-checked'],true);
 assert.equal(toggle.children[0].props.className,'fds4-toggle-thumb');
 await toggle.props.onClick();assert.equal(p.find(p.render(),n=>n.props.role==='switch'&&n.props.name==='auto').props['aria-checked'],false);
});

test('mode dropdown exposes a native select and a noninteractive namespaced indicator',async t=>{
 const {c}=setup(await temp(t));await c.start();t.after(()=>c.stop());
 const p=mountPanel(c,t);
 const wrap=p.find(p.render(),n=>n.props.className==='fds4-select-wrap');
 assert.ok(wrap);
 assert.equal(wrap.children[0].type,'select');
 assert.equal(wrap.children[0].props.className,'fds4-mode-select');
 assert.equal(wrap.children[0].props.value,'local');
 assert.deepEqual(wrap.children[0].children.map(x=>x.props.value),['local','folder','webdav']);
 assert.equal(wrap.children[1].props['aria-hidden'],true);
 assert.equal(wrap.children[1].props.className,'fds4-select-arrow');
 const css=require('../src/panel-style');
 assert.match(css,/\.fds4-select-arrow\{[^}]*pointer-events:none/);
 wrap.children[0].props.onChange({target:{value:'folder'}});
 assert.equal(p.find(p.render(),n=>n.props.className==='fds4-mode-select').props.value,'folder');
 assert.equal(c.settings.mode,'local'); // draft still requires Apply.
});

test('folder sync coalesces concurrent triggers and publishes only verified export data',async t=>{
 const root=await temp(t),target=await temp(t),{c,s}=setup(root);await c.start();t.after(()=>c.stop());
 c.onResponse(port());await c.save();await c.configure({mode:'folder',folder:target,auto:false});
 const first=c.sync(),second=c.sync();
 assert.equal(first,second);
 assert.equal((await first).result,'folder_written');
 assert.deepEqual(await fs.readdir(target),['export']);
 const dest=new Storage(target),old=(await dest.recover(c.profile)).snapshot;
 assert.equal(old.manifest_hash,c.latest.manifest_hash);
 assert.equal(JSON.parse(await fs.readFile(path.join(dest.profile(c.profile),'latest_full.json'))).snapshot_id,old.manifest.snapshot_id);
 assert.equal((await c.sync()).result,'unchanged');
 assert.equal((await dest.catalog(c.profile)).length,1);
 s.info.ships[101].api_lv++;
 const now=await c.save();assert.notEqual(now.manifest_hash,old.manifest_hash);
 assert.equal((await c.sync()).result,'folder_written');
 assert.equal((await dest.recover(c.profile)).snapshot.manifest_hash,now.manifest_hash);
 assert.equal((await dest.catalog(c.profile)).length,2);
});

test('folder target becomes unwritable, pending survives restart, then latest snapshot is delivered',async t=>{
 const root=await temp(t),base=await temp(t),target=path.join(base,'同步 目标');
 const {s}=setup(root);
 let {c}=setup(root,s);await c.start();
 c.onResponse(port());await c.save();await c.configure({mode:'folder',folder:target,auto:true,intervalSeconds:60});
 await c.sync();
 const originalDest=new Storage(target),original=(await originalDest.recover(c.profile)).snapshot;
 const backup=path.join(base,'previous');await fs.rename(target,backup);await fs.writeFile(target,'blocked target');
 s.info.ships[101].api_lv++;
 const before=await c.save();await assert.rejects(c.sync());
 assert.equal(c.view.lastSyncResult,'failed');assert.equal(c.view.pending,1);assert.equal(c.retryCount,1);
 assert.equal((await c.storage.recover(c.profile)).snapshot.manifest_hash,before.manifest_hash);
 assert.equal(JSON.parse(await fs.readFile(c.outboxPath())).pending,1);
 await c.stop();
 await fs.unlink(target);await fs.rename(backup,target);
 ({c}=setup(root,s));await c.start();t.after(()=>c.stop());
 c.onResponse(port());await c.save();
 assert.equal(c.view.pending,1);
 // Newer observed changes are coalesced to latest rather than replaying every prior queue item.
 s.info.ships[101].api_lv++;const newest=await c.save();
 assert.equal((await c.sync('retry')).result,'folder_written');
 assert.equal(c.view.pending,0);assert.equal(c.view.syncError,null);
 assert.equal((await originalDest.recover(c.profile)).snapshot.manifest_hash,newest.manifest_hash);
 assert.equal((await originalDest.catalog(c.profile)).length,2);
 assert.equal((await originalDest.verify(c.profile,original.manifest.snapshot_id)).manifest_hash,original.manifest_hash);
 assert.equal(JSON.parse(await fs.readFile(c.outboxPath())).synced_hash,newest.manifest_hash);
});

test('manual and automatic local retention never prune or change the independent Folder target',async t=>{
 const root=await temp(t),target=await temp(t),{c,s}=setup(root);await c.start();t.after(()=>c.stop());
 c.onResponse(port());await c.save();
 await c.configure({mode:'folder',folder:target,auto:false,autoCleanup:false});
 const dest=new Storage(target);await c.sync();
 s.info.ships[101].api_lv++;await c.save();await c.sync();
 assert.equal((await dest.catalog(c.profile)).length,2);
 async function inventory(dir,rel='',result={}){
  for(const entry of await fs.readdir(path.join(dir,rel),{withFileTypes:true})){
   const name=path.join(rel,entry.name);
   if(entry.isDirectory())await inventory(dir,name,result);
   else if(entry.isFile())result[name]=hash(await fs.readFile(path.join(dir,name)));
   else throw Error('Unexpected entry in synthetic target');
  }
  return result;
 }
 const before=await inventory(target),latestHash=c.latest.manifest_hash;
 assert.ok(Object.keys(before).length>0);
 const manual=await c.cleanup();
 assert.ok(manual.deleted>=1);
 assert.equal((await c.storage.catalog(c.profile)).length,1);
 assert.equal((await c.storage.recover(c.profile)).snapshot.manifest_hash,latestHash);
 assert.deepEqual(await inventory(target),before);
 // Allow local automatic retention to activate immediately; a later save must still
 // neither remove nor rewrite any previously synchronized target file.
 await c.configure({autoCleanup:true,maxSnapshots:1,dailyDays:0});
 s.info.ships[101].api_lv++;await c.save();
 s.info.ships[101].api_lv++;await c.save();
 assert.ok((await c.storage.catalog(c.profile)).length<=2);
 assert.deepEqual(await inventory(target),before);
 assert.equal((await dest.catalog(c.profile)).length,2);
 assert.equal((await dest.recover(c.profile)).snapshot.manifest_hash,latestHash);
});

test('WebDAV panel keeps password input masked and in draft only; cancel confirmation does not apply',async t=>{
 const {c}=setup(await temp(t));await c.start();t.after(()=>c.stop());
 const p=mountPanel(c,t,{language:'en-US'});
 const find=(pred)=>p.find(p.render(),pred);
 const select=find(n=>n.type==='select'&&n.props.className==='fds4-mode-select');
 select.props.onChange({target:{value:'webdav'}});
 assert.equal(c.settings.mode,'local');
 const field=name=>find(n=>n.type==='input'&&n.props.name===name);
 assert.equal(field('webdavPassword').props.type,'password');
 field('webdavUrl').props.onChange({target:{value:'https://example.invalid/dav/'}});
 field('webdavUser').props.onChange({target:{value:'test'}});
 field('webdavPassword').props.onChange({target:{value:'SYNTHETIC_PASSWORD'}});
 assert.equal(field('webdavPassword').props.value,'SYNTHETIC_PASSWORD');
 assert.equal(c.getUI().credentialReady,false);assert.ok(!JSON.stringify(c.getUI()).includes('SYNTHETIC_PASSWORD'));
 const savedWindow=global.window;global.window={confirm:()=>false};t.after(()=>{global.window=savedWindow});
 const apply=find(n=>n.type==='button'&&n.children.includes('Apply settings'));
 await apply.props.onClick();assert.equal(c.settings.mode,'local');
 global.window={confirm:()=>true};
 await find(n=>n.type==='button'&&n.children.includes('Apply settings')).props.onClick();
 assert.equal(c.settings.mode,'webdav');assert.equal(c.getUI().credentialReady,true);assert.equal(field('webdavPassword').props.value,'');
});

test('receiver-sensitive Electron timers arm, cancel, restart and repeat automatic sync',async t=>{
 const root=await temp(t),fake=fakeSchedule(),{hostTimers}=require('../src/diagnostic');
 const host={
  setTimeout(fn,ms){if(this!==host)throw TypeError('Illegal invocation');return fake.timers.set(fn,ms)},
  clearTimeout(id){if(this!==host)throw TypeError('Illegal invocation');fake.timers.clear(id)}
 };
 // The alpha.6 copied-method shape reproduces the exact receiver mismatch.
 const old={set:host.setTimeout,clear:host.clearTimeout};
 assert.throws(()=>old.set(()=>{},1),/Illegal invocation/);
 let {c}=setup(root,fixture(),{clock:fake.clock,timers:hostTimers(host)});
 await c.start();await c.configure({intervalSeconds:180});
 c.onResponse(port());await c.save();await c.sync();
 const first=c.view.lastSuccess;
 assert.equal(fake.pending.size,1);assert.equal(c.view.localError,null);
 await c.stop();assert.equal(fake.pending.size,0);
 fake.advance(60000);
 ({c}=setup(root,fixture(),{clock:fake.clock,timers:hostTimers(host)}));
 await c.start();t.after(()=>c.stop());c.onResponse(port());await c.save();
 assert.equal(Date.parse(c.view.nextAuto),Date.parse(first)+180000);
 assert.equal(fake.pending.size,1);
 for(const advance of [120000,180000,180000]){
  fake.advance(advance);fake.fire();await c.queue;await c.syncPromise;
  assert.equal(Date.parse(c.view.lastSuccess),fake.clock());
  assert.equal(Date.parse(c.view.nextAuto),fake.clock()+180000);
  assert.equal(c.view.localError,null);
  assert.equal(c.view.timerError,null);
  assert.equal(fake.pending.size,1);
 }
});

test('timer creation failure never fabricates a countdown or marks a committed snapshot failed',async t=>{
 const root=await temp(t),fake=fakeSchedule();
 let broken=true;
 const timers={set(fn,ms){if(broken)throw TypeError('Illegal invocation: private path C:\\Users\\PRIVATE\\SECRET');return fake.timers.set(fn,ms)},clear:fake.timers.clear};
 const {c}=setup(root,fixture(),{clock:fake.clock,timers});
 await c.start();t.after(()=>c.stop());c.onResponse(port());
 const v=await c.save();assert.ok(v);
 assert.equal(c.view.localError,null);assert.equal(c.view.timerError,'TYPE_ERROR');assert.equal(c.view.nextAuto,null);assert.equal(fake.pending.size,0);
 assert.equal(c.view.timerErrorDetail.phase,'ARM_TIMER');
 assert.equal((await c.storage.verify(c.profile,v.manifest.snapshot_id,v.manifest_hash)).manifest_hash,v.manifest_hash);
 const p=mountPanel(c,t,{language:'en-US'}),alert=p.find(p.render(),n=>n.props.role==='alert');
 assert.match(alert.children.join(' '),/Automatic scheduling.*TYPE_ERROR.*ARM_TIMER/);
 assert.doesNotMatch(JSON.stringify(alert),/PRIVATE|SECRET|C:\\/);
 await c.sync();assert.equal(c.view.lastSyncResult,'local_verified');assert.equal(c.view.nextAuto,null);assert.equal(c.view.localError,null);
 broken=false;await c.save();assert.equal(fake.pending.size,1);assert.equal(c.view.timerError,null);assert.ok(c.view.nextAuto);
 assert.equal(p.find(p.render(),n=>n.props.role==='alert'),null);
 assert.ok(p.find(p.render(),n=>n.children?.includes('Previous error (history)')));
});

test('settings and export errors do not mislabel saved snapshot; genuine write failure persists until successful save',async t=>{
 const {c,s}=setup(await temp(t));await c.start();t.after(()=>c.stop());c.onResponse(port());const initial=await c.save();
 await assert.rejects(c.configure({intervalSeconds:0}),/INVALID_INTERVAL/);
 assert.equal(c.view.localError,null);assert.equal(c.view.actionError,'INVALID_INTERVAL');
 await c.configure({auto:false});assert.equal(c.view.actionError,null);
 await assert.rejects(c.export(false,path.join(c.storage.profile(c.profile),'latest.json')),/EXPORT_RESERVED_PATH/);
 assert.equal(c.view.localError,null);assert.equal(c.view.actionError,'EXPORT_RESERVED_PATH');
 const commit=c.storage.commit.bind(c.storage);
 c.storage.commit=async()=>{throw Object.assign(Error('private path: C:\\Users\\SECRET'),{code:'EACCES',syscall:'rename'})};
 s.info.ships[101].api_lv++;
 await assert.rejects(c.save(),/private path/);
 assert.equal(c.view.localError,'EACCES');assert.equal(c.view.localErrorDetail.phase,'COMMIT_SNAPSHOT');
 assert.equal(c.view.localErrorDetail.syscall,'rename');assert.equal(c.latest.manifest_hash,initial.manifest_hash);
 assert.doesNotMatch(JSON.stringify(c.getUI().localErrorDetail),/SECRET|private path/);
 await c.configure({autoCleanup:false});assert.equal(c.view.localError,'EACCES');
 c.storage.commit=commit;const saved=await c.save();assert.notEqual(saved.manifest_hash,initial.manifest_hash);assert.equal(c.view.localError,null);
});

test('diagnostics never copy arbitrary uppercase secrets, full stack or filesystem path',()=>{
 const {diagnostic}=require('../src/diagnostic');
 const e=Object.assign(TypeError('SECRET_TOKEN'),{code:'SECRET_PASSWORD',syscall:'secretsyscall',stack:'TypeError: SECRET_TOKEN\n    at task (C:\\Users\\SECRET\\src\\controller.js:26:11)'});
 const d=diagnostic(e,'save','NORMALIZE',0);
 assert.equal(d.code,'TYPE_ERROR');assert.equal(d.location,'controller.js:26:11');assert.equal(d.syscall,null);
 assert.doesNotMatch(JSON.stringify(d),/SECRET|Users|secretsyscall/);
});

test('Beta first launch enables automatic retention and local-only 5h sync; saved opt-outs and old interval survive restart',async t=>{
 const root=await temp(t),timer=fakeSchedule();
 let {c}=setup(root,fixture(),timer);await c.start();
 const cfg=path.join(root,'config','settings.json');
 assert.equal(c.settings.autoCleanup,true);assert.equal(c.settings.auto,true);
 assert.equal(c.settings.mode,'local');assert.equal(c.settings.intervalSeconds,18000);
 assert.equal((await fs.readdir(root)).includes('outbox'),false);
 assert.equal(JSON.parse(await fs.readFile(cfg)).settings.autoCleanup,true);
 const p=mountPanel(c,t),tree=p.render();
 assert.equal(p.find(tree,n=>n.type==='input'&&n.props.name==='intervalHours').props.value,'5');
 assert.equal(p.find(tree,n=>n.props.role==='switch'&&n.props.name==='autoCleanup').props['aria-checked'],true);
 c.onResponse(port());await c.save();assert.equal(Date.parse(c.view.nextAuto),timer.clock()+18000000);
 await c.configure({autoCleanup:false,intervalSeconds:1800,auto:false});await c.stop();
 ({c}=setup(root,fixture(),timer));t.after(()=>c.stop());await c.start();
 assert.equal(c.settings.autoCleanup,false);assert.equal(c.settings.auto,false);
 assert.equal(c.settings.intervalSeconds,1800);
 c.onResponse(port());await c.save();assert.equal(c.view.nextAuto,null);
});

test('Beta coverage display clarifies observed quests, stale quests, core master and listening without changing dataset metadata',async t=>{
 const root=await temp(t);let {c}=setup(root);await c.start();
 const p=mountPanel(c,t);const includes=(panel,v)=>!!panel.find(panel.render(),n=>n.children.includes(v));
 assert.equal(includes(p,'持续监听'),false);assert.equal(includes(p,'未读取'),true);
 c.onResponse(port());c.onResponse({path:'/api_get_member/questlist',body:{api_data:{api_list:[{api_no:77,api_title:'Fixture quest'}],api_count:1,api_page_count:1,api_disp_page:1}}});
 const a=await c.save();assert.equal(includes(p,'持续监听'),true);assert.equal(includes(p,'已观察（范围有限）'),true);assert.equal(includes(p,'核心字段已读取'),true);
 assert.equal(a.data.status.datasets.quests.coverage,'partial');assert.equal(a.data.status.datasets.master.coverage,'partial');
 const card=p.find(p.render(),n=>n.props.className==='fds4-card'&&n.props.title?.includes('最后观察时间')&&n.props.title.includes('已观察'));
 assert.ok(card);await c.stop();
 ({c}=setup(root));await c.start();t.after(()=>c.stop());c.onResponse(port());const b=await c.save();
 const pp=mountPanel(c,t);assert.equal(includes(pp,'历史数据 · 待刷新'),true);assert.equal(b.data.status.datasets.quests.coverage,'stale');
 assert.equal(b.data.status.datasets.master.coverage,'partial');
});

// Verify the actual stored ZIP records (including CRC), not merely the magic number.
function storedZipEntries(bytes){
 const result=new Map();let offset=0;
 while(bytes.readUInt32LE(offset)===0x04034b50){
  assert.equal(bytes.readUInt16LE(offset+8),0);
  const crc=bytes.readUInt32LE(offset+14),size=bytes.readUInt32LE(offset+18),nameLen=bytes.readUInt16LE(offset+26),extra=bytes.readUInt16LE(offset+28);
  const name=bytes.subarray(offset+30,offset+30+nameLen).toString('utf8'),start=offset+30+nameLen+extra;
  const body=bytes.subarray(start,start+size);assert.equal(body.length,size);
  assert.equal(require('../src/zip').crc32(body),crc);assert.equal(result.has(name),false);
  result.set(name,body);offset=start+size;
 }
 assert.equal(bytes.readUInt32LE(offset),0x02014b50);
 assert.equal(bytes.readUInt32LE(bytes.length-22),0x06054b50);
 assert.equal(bytes.readUInt16LE(bytes.length-12),result.size);return result;
}
test('Beta first and subsequent manual ZIPs include verified data, combined JSON, bundled guides and schemas; JSON remains single-file',async t=>{
 const root=await temp(t),dest=await temp(t),{c}=setup(root);await c.start();t.after(()=>c.stop());c.onResponse(port());
 const a=await c.save();const localGuide=path.join(root,'export','AI-HANDOFF.md');
 await fs.writeFile(localGuide,'PRIVATE_CUSTOM_GUIDE'); // user edits must never leak into a portable ZIP
 const j=path.join(dest,'single.json');await c.export(false,j);
 assert.deepEqual(await fs.readdir(dest),['single.json']);
 const full=await fs.readFile(j),docFiles={
  'AI-HANDOFF.md':'docs/AI-HANDOFF.md','format.md':'docs/FORMAT.md',
  'schemas/snapshot.schema.json':'schemas/snapshot.schema.json','schemas/latest.schema.json':'schemas/latest.schema.json'
 };
 for(const name of ['first.zip','second.zip']){
  const output=path.join(dest,name);await c.export(true,output);
  const entries=storedZipEntries(await fs.readFile(output));
  const manifest=JSON.parse(entries.get('manifest.json'));
  assert.equal(manifest.snapshot_id,a.manifest.snapshot_id);assert.deepEqual(entries.get('snapshot.json'),full);
  assert.deepEqual([...entries.keys()].sort(),['manifest.json', ...Object.keys(manifest.files), 'master/'+manifest.master_sha256+'.json','snapshot.json',...Object.keys(docFiles)].sort());
  for(const [file,meta] of Object.entries(manifest.files)){
   assert.equal(entries.get(file).length,meta.bytes);assert.equal(hash(entries.get(file)),meta.sha256);
  }
  assert.equal(hash(entries.get('master/'+manifest.master_sha256+'.json')),manifest.master_sha256);
  for(const [file,source] of Object.entries(docFiles))assert.deepEqual(entries.get(file),await fs.readFile(path.join(__dirname,'..',source)));
  assert.doesNotMatch(entries.get('AI-HANDOFF.md').toString(),/PRIVATE_CUSTOM_GUIDE/);
  assert.doesNotMatch(full.toString(),/SECRET_TOKEN|SECRET_PASSWORD|PRIVATE_NAME/);
 }
 assert.equal(await fs.readFile(localGuide,'utf8'),'PRIVATE_CUSTOM_GUIDE');
});
test('Beta portable ZIP also retains explicit unknown master and documents when master is absent',async t=>{
 const root=await temp(t),dest=await temp(t),s=new Storage(root);
 const v=await s.commit(profile,data(),null,'none');
 const output=await s.export(profile,v.manifest.snapshot_id,true,path.join(dest,'no-master.zip'));
 const entries=storedZipEntries(await fs.readFile(output));
 assert.equal(JSON.parse(entries.get('snapshot.json')).master,null);
 assert.ok(entries.has('AI-HANDOFF.md'));assert.ok(entries.has('format.md'));
 assert.equal([...entries.keys()].some(k=>k.startsWith('master/')),false);
});

test('release metadata declares the confirmed public maintainer and both standard and Poi author URLs',()=>{
 const pkg=require('../package.json');
 assert.equal(pkg.author.name,'Songshu100');
 assert.equal(pkg.author.url,'https://github.com/Songshu100');
 assert.equal(pkg.author.link,pkg.author.url);
 assert.ok(!pkg.author.email);
});

test('Beta time source is shared by controller, panel and storage; new release preserves old verified snapshot',async t=>{
 const {LocalTime}=require('../src/local-time');
 const n=Math.floor(Date.now()/1000),time=new LocalTime({platform:'win32',readRules:async()=>({start:n-86400,end:n+86400*3,transitions:[{at:n-86400,offset:-420}]}),runtimeOffset:()=>-480});
 const {c}=setup(await temp(t),fixture(),{localTime:time});await c.start();t.after(()=>c.stop());
 c.onResponse(port());const a=await c.save();
 // Model an existing verified beta.2 snapshot with the same fingerprint.
 const prev={...a.manifest,plugin_version:'0.1.0-beta.2'};
 const manifestPath=path.join(c.storage.dir(c.profile,a.manifest.snapshot_id),'manifest.json');
 await fs.writeFile(manifestPath,json(prev));const old=await c.storage.verify(c.profile,a.manifest.snapshot_id);await c.storage.point(c.profile,old);c.latest=old;
 const oldBytes=await fs.readFile(manifestPath);
 await new Promise(r=>setTimeout(r,5));const b=await c.save();
 assert.notEqual(b.manifest.snapshot_id,old.manifest.snapshot_id);assert.equal(b.manifest.plugin_version,require('../package.json').version);
 assert.equal(b.manifest.fingerprint,old.manifest.fingerprint);assert.deepEqual(await fs.readFile(manifestPath),oldBytes);
 assert.equal((await c.save()).manifest_hash,b.manifest_hash);
 assert.ok(b.manifest.created_at_local.endsWith('-07:00'));
 await c.sync();const panel=mountPanel(c,t);
 const actual=panel.find(panel.render(),node=>node.type==='strong'&&node.children.includes(c.formatLocal(c.view.lastSuccess,'zh-CN')));
 assert.ok(actual);
 assert.equal(Math.round((Date.parse(c.view.nextAuto)-Date.parse(c.view.lastSuccess))/1000),18000);
});
test('retention calendar cutoff uses OS local day across midnight but does not rewrite stored dates',async t=>{
 const {LocalTime}=require('../src/local-time');
 const now=Date.parse('2026-12-21T07:30:00Z'),start=Math.floor(now/1000)-86400*30,end=Math.floor(now/1000)+86400*3;
 const time=new LocalTime({platform:'win32',clock:()=>now,readRules:async()=>({start,end,transitions:[{at:start,offset:-420}]}),runtimeOffset:()=>-480});
 const s=new Storage(await temp(t),time),rows=[];
 // Older snapshots keep their actual recorded calendar days and exact IDs.
 for(const [i,utc,local,id] of [
   [1,'2026-12-20T01:00:00Z','2026-12-19T17:00:00.000-08:00','2026-12-19_17-00-00.000-aaaaaaaa'],
   [2,'2026-12-21T05:00:00Z','2026-12-20T21:00:00.000-08:00','2026-12-20_21-00-00.000-bbbbbbbb'],
   [3,'2026-12-21T07:15:00Z','2026-12-21T00:15:00.000-07:00','2026-12-21_00-15-00.000-cccccccc']]){
  rows.push(await retime(s,profile,await s.commit(profile,data(i),null,'r'+i),utc,id,local));
 }
 await s.point(profile,rows[2]);
 const bytes=await fs.readFile(path.join(s.dir(profile,rows[1].manifest.snapshot_id),'manifest.json'));
 const r=await s.prune({now,maxSnapshots:1,dailyDays:2,maxBytes:1e8});
 assert.equal(r.deleted,1);
 assert.deepEqual(new Set((await s.catalog(profile)).map(x=>x.id)),new Set(rows.slice(1).map(x=>x.manifest.snapshot_id)));
 assert.deepEqual(await fs.readFile(path.join(s.dir(profile,rows[1].manifest.snapshot_id),'manifest.json')),bytes);
});

test('B6 panel removes task evidence import, hides zero legacy evidence and labels preserved legacy data',async t=>{
 const {c}=setup(await temp(t));await c.start();t.after(()=>c.stop());c.onResponse(port());await c.save();
 const panel=mountPanel(c,t,{language:'zh-CN'});
 const text=()=>JSON.stringify(panel.render());
 assert.doesNotMatch(text(),/导入任务历史证据|从剪贴板导入|旧版任务证据（非领取）/);
 c.update({historyEvidence:2});
 assert.match(text(),/旧版任务证据（非领取）/);
 assert.doesNotMatch(text(),/导入任务历史证据|从剪贴板导入/);
});
