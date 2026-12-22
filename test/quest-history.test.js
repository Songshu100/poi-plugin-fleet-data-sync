'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const H=require('../src/quest-history'),{Storage,json,hash}=require('../src/storage'),{Controller}=require('../src/controller'),{FolderAdapter}=require('../src/folder');
const P='p-'+'a'.repeat(24),base=Date.parse('2026-12-21T18:00:00Z');
async function temp(t){const d=await fs.mkdtemp(path.join(os.tmpdir(),'fleet-history-'));t.after(()=>fs.rm(d,{recursive:true,force:true}));return d}
const response=(quest=1010,over={})=>({path:'/kcsapi/api_req_quest/clearitemget',postBody:{api_quest_id:String(quest),api_select_no:'2,1',api_token:'NEVER_SAVE_ME'},body:{api_result:1,api_data:{api_material:[100,200,0,0],api_bounus_count:2,api_bounus:[{api_type:12,api_count:1,api_item:{api_id:533,api_level:2,api_name:'PRIVATE_STRING'}},{api_type:13,api_count:2,api_item:{api_id:57}}]}},...over});
const port=(m=222)=>({path:'/api_port/port',body:{api_basic:{api_member_id:m},api_ship:[{}],api_material:[{}],api_deck_port:[{}]}});
const list=(q=1010,type=4)=>({path:'/api_get_member/questlist',body:{api_list:[{api_no:q,api_type:type,api_label_type:1,api_state:3,api_title:'Synthetic quest',api_select_rewards:[[{api_no:1,api_mst_id:179}]]}]}});
async function setup(t,root){let now=base;const state={info:{basic:{api_member_id:222},ships:[{api_id:11,api_ship_id:1,api_lv:1}],resources:[1,2,3,4,5,6,7,8],fleets:[{api_id:1,api_ship:[11]}]},const:{}};
 const eventTarget=new EventTarget(),c=new Controller({root:root??await temp(t),store:{getState:()=>state,subscribe:()=>()=>{}},eventTarget,clock:()=>now});await c.start();await c.configure({auto:false});t.after(()=>c.stop());return {c,state,eventTarget,advance:ms=>now+=ms}}
const event=(target,detail)=>{const e=new Event('game.response');Object.defineProperty(e,'detail',{value:detail});target.dispatchEvent(e)};
test('wrapped and Poi-unwrapped successful claim preserve only observed reward fields and selection indices',()=>{
 const r=response(),c=H.capture(r,{type:4,label_type:1},base);
 assert.equal(c.quest_id,1010);assert.equal(c.status,'claimed');assert.equal(c.source,'observed_claim');assert.equal(c.reward_coverage,'observed');
 assert.deepEqual(c.selection_indices,[2,1]);assert.deepEqual(c.materials,[100,200,0,0]);
 assert.deepEqual(c.bonuses[0],{api_type:12,kind:'equipment',master_id:533,count:1,stars:2,api_item_id:533});
 assert.equal(c.bonuses[1].master_id,57);assert.equal(c.bonuses[1].stars,null);
 assert.doesNotMatch(JSON.stringify(c),/NEVER_SAVE_ME|PRIVATE_STRING|api_token|api_select_rewards/);
 const b=H.capture(response(1010,{body:r.body.api_data,postBody:'api_token=SECRET&api_quest_id=1010&api_select_no=2%2C1'}),{},base);
 assert.deepEqual(b.bonuses,c.bonuses);assert.equal(b.quest_type,null);
});
test('failure, unrecognized payload and missing identity do not create claims; unfamiliar bonus is partial',()=>{
 assert.equal(H.capture(response(1010,{body:{api_result:0,api_data:response().body.api_data}}),{},base),null);
 assert.equal(H.capture(response(1010,{postBody:{api_token:'SECRET'}}),{},base),null);
 assert.equal(H.capture(response(1010,{body:{api_count:1}}),{},base),null);
 const c=H.capture(response(1010,{body:{api_result:1,api_data:{api_material:[1,2,3,4],api_bounus_count:2,api_bounus:[{api_type:12,api_count:1,api_item:{api_id:533}},{api_type:987,api_count:1,api_item:{api_id:99}}]}}}),{},base);
 assert.equal(c.bonuses[0].stars,null);assert.equal(c.bonuses[1].kind,'unknown');assert.equal(c.bonuses[1].master_id,null);assert.equal(c.reward_coverage,'partial');
 const d=H.capture(response(1010,{body:{api_result:1,api_data:{api_material:[0,0,0,0],api_bounus_count:0}}}),{},base);assert.deepEqual(d.bonuses,[]);assert.equal(d.reward_coverage,'observed');
});
test('JST 05:00 cycle boundary, duplicate claims, and known periodic retention only',()=>{
 const before=Date.parse('2026-12-20T19:59:59Z'),after=before+1000;
 assert.equal(H.period(1,before),'daily:2026-12-20');assert.equal(H.period(1,after),'daily:2026-12-21');
 assert.equal(H.period(2,before),'weekly:2026-12-14');assert.equal(H.period(2,after),'weekly:2026-12-21');
 assert.equal(H.period(3,Date.parse('2026-12-31T20:00:00Z')),'monthly:2027-01');assert.equal(H.period(5,after),null);
 const h=H.fresh(P,before),c=H.capture(response(1),{type:1},before);
 assert.equal(H.add(h,c,before),true);assert.equal(H.add(h,c,before),false);
 assert.equal(H.add(h,H.capture(response(1),{type:1},before-60000),before),false);
 assert.equal(H.add(h,H.capture(response(1),{type:1},after),after),true);
 assert.equal(H.add(h,H.capture(response(2),{type:4},before),before),true);
 assert.equal(H.add(h,H.capture(response(3),{type:5},before),before),true);
 const future=after+366*86400000;
 H.add(h,H.capture(response(1),{type:1},future),future);
 assert.deepEqual(h.claims.map(x=>x.quest_id),[2,3,1]);assert.equal(h.expired_periodic_claims,2);H.validate(h,P);
});
test('legacy evidence survives merge and is never counted as a claim',()=>{
 const h=H.fresh(P,base),legacy=H.fresh(P,base),imported_at=new Date(base).toISOString();
 legacy.evidence=[{quest_id:1010,observed_state:3,source:'quest_info_2',imported_at},{quest_id:1011,observed_state:1,source:'quest_info_2',imported_at},{quest_id:501,observed_state:null,source:'user_confirmed',imported_at}];
 H.validate(legacy,P);H.mergeHistory(h,legacy);H.mergeHistory(h,legacy);
 assert.equal(h.claims.length,0);assert.deepEqual(h.evidence,legacy.evidence);
 assert.throws(()=>H.validate({...h,evidence:[{quest_id:0,observed_state:1,source:'quest_info_2',imported_at}]},P),/QUEST_HISTORY_INVALID/);
});
test('capture persists before next ordinary snapshot; claim-only update changes fingerprint and survives restart',async t=>{
 const {c,eventTarget}=await setup(t);event(eventTarget,port());event(eventTarget,list());const first=await c.save();
 assert.equal(first.manifest.schema_version,'1.1.0');assert.equal(first.data.quests.items[0].state,3);assert.equal(first.data.quest_history.claims.length,0);
 const r=response();event(eventTarget,r);event(eventTarget,r);event(eventTarget,response());await c.queue;
 const ledger=JSON.parse(await fs.readFile(H.file(c.storage,c.profile)));assert.equal(ledger.claims.length,1);
 assert.equal(c.view.historyCount,1);assert.equal((await c.storage.recover(c.profile)).snapshot.manifest_hash,first.manifest_hash);
 const second=await c.save();assert.notEqual(second.manifest.fingerprint,first.manifest.fingerprint);assert.equal(second.data.quest_history.claims[0].bonuses[0].master_id,533);assert.equal(second.data.quests.items.length,0);
 assert.equal((await c.save()).manifest_hash,second.manifest_hash);await c.stop();
 const {c:restarted}=await setup(t,c.root);restarted.onResponse(port());const next=await restarted.save();assert.equal(next.data.quest_history.claims.length,1);
 assert.equal(next.data.quest_history.tracking_started_at,ledger.tracking_started_at);
});
test('no fresh identity no capture; queued claim remains in original profile after switching account',async t=>{
 const {c,state}=await setup(t);c.onResponse(response());await c.queue;assert.equal(c.profile,null);
 c.onResponse(port());c.onResponse(list());await c.save();const first=c.profile;
 c.onResponse(response());state.info.basic.api_member_id=333;c.onResponse(port(333));await c.save();
 assert.notEqual(c.profile,first);assert.equal((await H.load(c.storage,first,base)).claims.length,1);
 assert.equal((await H.load(c.storage,c.profile,base)).claims.length,0);
});
test('B5 legacy evidence survives B6 saves, claims, sync, cleanup and restart; no import interface',async t=>{
 const {c}=await setup(t);c.onResponse(port());await c.save();const p=c.profile;
 const h=await H.load(c.storage,p,base);h.evidence=[{quest_id:1011,source:'quest_info_2',observed_state:1,imported_at:new Date(base).toISOString()}];await H.write(c.storage,p,h);
 assert.equal(c.previewQuestImport,undefined);assert.equal(c.importQuestEvidence,undefined);
 c.onResponse(list());c.onResponse(response());await c.queue;
 const b=await c.save();assert.deepEqual(b.data.quest_history.evidence,h.evidence);assert.equal(b.data.quest_history.claims.length,1);
 const target=await temp(t);await new FolderAdapter(target).sync(c.storage,p,b);
 assert.deepEqual((await new Storage(target).recover(p)).snapshot.data.quest_history,b.data.quest_history);
 await c.cleanup();await c.stop();
 const {c:restart}=await setup(t,c.root);restart.onResponse(port());const f=await restart.save();
 assert.deepEqual(f.data.quest_history.evidence,h.evidence);assert.equal(f.data.quest_history.claims.length,1);assert.equal(restart.view.historyEvidence,1);
});
test('legacy 1.0 and 1.1 snapshots coexist, manual cleanup protects ledger; folder/JSON/ZIP carry verified history',async t=>{
 const {c}=await setup(t);c.onResponse(port());const current=await c.save(),p=c.profile;
 const legacyData={...current.data};delete legacyData.quest_history;
 const legacy=await c.storage.commit(p,legacyData,current.master,'legacy');assert.equal(legacy.manifest.schema_version,'1.0.0');
 assert.equal((await c.storage.verify(p,legacy.manifest.snapshot_id)).data.quest_history,undefined);
 c.onResponse(response());await c.queue;const latest=await c.save();assert.equal(latest.data.quest_history.claims.length,1);
 const dest=await temp(t);assert.equal((await new FolderAdapter(dest).sync(c.storage,p,latest)).result,'folder_written');
 const remote=new Storage(dest),verified=await remote.recover(p);assert.equal(verified.snapshot.manifest_hash,latest.manifest_hash);assert.deepEqual(verified.snapshot.data.quest_history,latest.data.quest_history);
 assert.equal((await new FolderAdapter(dest).sync(c.storage,p,latest)).result,'unchanged');
 const j=path.join(dest,'test.json'),z=path.join(dest,'test.zip');await c.export(false,j);await c.export(true,z);
 assert.deepEqual(JSON.parse(await fs.readFile(j)).datasets.quest_history,latest.data.quest_history);
 assert.ok((await fs.readFile(z)).includes(Buffer.from('quest_history.json')));
 const ledger=await fs.readFile(H.file(c.storage,p));await c.cleanup();assert.deepEqual(await fs.readFile(H.file(c.storage,p)),ledger);
 assert.equal((await c.storage.recover(p)).snapshot.data.quest_history.claims.length,1);
 await fs.unlink(H.file(c.storage,p));assert.equal((await H.load(c.storage,p,base)).claims.length,1);
});
test('invalid history is preserved, failed claim is queued and retries once storage repaired',async t=>{
 const {c}=await setup(t);c.onResponse(port());await c.save();const f=H.file(c.storage,c.profile),good=await fs.readFile(f);
 await fs.writeFile(f,'{broken');c.onResponse(response());await c.queue;
 assert.equal(c.view.historyError,'QUEST_HISTORY_INVALID');assert.equal(await fs.readFile(f,'utf8'),'{broken');assert.equal(c.pendingHistory.size,1);
 await assert.rejects(c.save(),/QUEST_HISTORY_INVALID/);await fs.writeFile(f,good);const snap=await c.save();assert.equal(snap.data.quest_history.claims.length,1);assert.equal(c.pendingHistory.size,0);
});
test('changing local directory carries current-profile ledger, retains original and does not merge accounts',async t=>{
 const {c}=await setup(t);c.onResponse(port());await c.save();c.onResponse(response());await c.queue;const f=H.file(c.storage,c.profile),before=await fs.readFile(f);
 await c.configure({dataRoot:await temp(t)});const snap=await c.save();assert.equal(snap.data.quest_history.claims.length,1);assert.deepEqual(await fs.readFile(f),before);
});

test('B6 no clipboard or task-file import entry points remain',()=>{
 assert.equal(H.parseImport,undefined);assert.equal(H.readImport,undefined);assert.equal(H.readImportText,undefined);
 const dialogs=require('../src/dialogs');assert.equal(dialogs.pickQuestImport,undefined);assert.equal(dialogs.readQuestClipboard,undefined);
});
