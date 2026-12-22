'use strict';
// Only the observed successful claim. Legacy import evidence is preserved but not newly imported.
// No raw request/response, no API calls, no game action, no guessed reward.
const fs=require('node:fs/promises'),path=require('node:path');
const {atomic,json,hash}=require('./storage');
const {id,int,object}=require('./normalize');
const nonnegative=x=>Number.isSafeInteger(x)&&x>=0?x:null;
const numericId=x=>id(typeof x==='string'&&/^\d+$/.test(x)?Number(x):x);
const safeDate=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const FORMAT='fleet-quest-history-1';
const day=86400000;
const fresh=(p,now)=>({format:FORMAT,profile_id:p,tracking_started_at:new Date(now).toISOString(),claims:[],evidence:[],expired_periodic_claims:0});
function params(post){
  // Read only mission ID and selection index(es); never copy or log the body.
  let q,s;
  if(typeof post==='string'&&post.length<=65536){const u=new URLSearchParams(post);q=u.get('api_quest_id');s=u.get('api_select_no')}
  else if(post&&typeof post.get==='function'){q=post.get('api_quest_id');s=post.get('api_select_no')}
  else if(object(post)){q=post.api_quest_id;s=post.api_select_no}
  const pieces=Array.isArray(s)?s:typeof s==='string'?s.split(','):s==null?[]:[s];
  const selection=pieces.length&&pieces.length<=16&&pieces.every(x=>numericId(x)!==null)?pieces.map(numericId):null;
  return {questId:numericId(q),selection};
}
function period(type,now){
  // Game reset 05:00 JST = 20:00 UTC previous day; only classify verified type 1–3.
  const d=new Date(now+4*3600000),date=d.toISOString().slice(0,10);
  if(type===1)return 'daily:'+date;
  if(type===2){d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return 'weekly:'+d.toISOString().slice(0,10)}
  if(type===3)return 'monthly:'+date.slice(0,7);
  return null;
}
function normalizeBonus(b){
  if(!object(b))return {api_type:null,kind:'unknown',master_id:null,count:null,stars:null,api_item_id:null};
  const type=int(b.api_type),item=object(b.api_item)?b.api_item:{};
  const kind=({1:'material_or_consumable',2:'unlock',3:'furniture_box',4:'unlock',5:'unlock',6:'unlock',11:'ship',12:'equipment',13:'useitem',14:'furniture',15:'conversion',16:'consumption',18:'ranking_points',99:'unlock'})[type]??'unknown';
  const master=type===11?id(item.api_ship_id):[12,13,14,3].includes(type)?id(item.api_id)??(type===12?id(item.api_slotitem_id):null):null;
  const star=type===12?nonnegative(item.api_level):null;
  return {api_type:type,kind,master_id:master,count:nonnegative(b.api_count),stars:star!==null&&star<=10?star:null,api_item_id:id(item.api_id)};
}
function capture(detail,meta,now){
  const {questId,selection}=params(detail.postBody);
  if(!questId)return null;
  const body=detail.body;
  if(!object(body)||Object.hasOwn(body,'api_result')&&body.api_result!==1)return null;
  const wrapped=Object.hasOwn(body,'api_data'),b=wrapped?body.api_data:body;
  if(!object(b)||Object.hasOwn(b,'api_result')&&b.api_result!==1)return null;
  // Poi may emit unwrapped api_data. A recognizable claim payload is required;
  // explicit success wrappers are also accepted without known reward fields.
  const explicit=body.api_result===1||b.api_result===1;
  const material=Array.isArray(b.api_material)&&b.api_material.length===4&&b.api_material.every(x=>nonnegative(x)!==null)?b.api_material.slice():null;
  const bonuses=Array.isArray(b.api_bounus)&&b.api_bounus.length<=128?b.api_bounus.map(normalizeBonus):null;
  const bonusCount=nonnegative(b.api_bounus_count);
  if(!explicit&&material===null&&bonuses===null&&bonusCount!==0)return null;
  // Treat a missing / unfamiliar field as unknown, not zero.
  const list=bonuses??(bonusCount===0?[]:null);
  const rewardsKnown=material!==null&&list!==null&&(bonusCount===null||bonusCount===list.length)&&list.every(x=>x.count!==null&&(['ship','equipment','useitem','furniture'].includes(x.kind)?x.master_id!==null:true)&&x.kind!=='unknown'&&x.kind!=='material_or_consumable'&&x.kind!=='conversion'&&x.kind!=='consumption'&&(x.kind!=='equipment'||x.stars!==null));
  const observed_at=new Date(now).toISOString(),type=int(meta?.type),label_type=int(meta?.label_type),period_key=period(type,now);
  const claim={quest_id:questId,claimed_at:observed_at,source:'observed_claim',status:'claimed',quest_type:type,label_type,period_key,selection_indices:selection,materials:material,bonuses:list,reward_coverage:rewardsKnown?'observed':'partial'};
  return {...claim,record_id:hash(json(claim))};
}
function validClaim(c){
  if(!object(c)||!id(c.quest_id)||!safeDate(c.claimed_at)||c.source!=='observed_claim'||c.status!=='claimed'||!['observed','partial'].includes(c.reward_coverage))return false;
  const keys=['quest_id','claimed_at','source','status','quest_type','label_type','period_key','selection_indices','materials','bonuses','reward_coverage','record_id'];
  if(Object.keys(c).length!==keys.length||!keys.every(k=>Object.hasOwn(c,k)))return false;
  if(!(c.quest_type===null||int(c.quest_type)!==null)||!(c.label_type===null||int(c.label_type)!==null)||c.period_key!==period(c.quest_type,Date.parse(c.claimed_at)))return false;
  if(c.selection_indices!==null&&(!Array.isArray(c.selection_indices)||!c.selection_indices.length||c.selection_indices.length>16||!c.selection_indices.every(id)))return false;
  if(c.materials!==null&&(!Array.isArray(c.materials)||c.materials.length!==4||!c.materials.every(x=>nonnegative(x)!==null)))return false;
  if(c.bonuses!==null&&(!Array.isArray(c.bonuses)||c.bonuses.length>128||c.bonuses.some(b=>!object(b)||Object.keys(b).length!==6||!['api_type','kind','master_id','count','stars','api_item_id'].every(k=>Object.hasOwn(b,k))||!['material_or_consumable','unlock','furniture_box','ship','equipment','useitem','furniture','conversion','consumption','ranking_points','unknown'].includes(b.kind)||!(b.api_type===null||int(b.api_type)!==null)||!(b.master_id===null||id(b.master_id))||!(b.api_item_id===null||id(b.api_item_id))||!(b.count===null||nonnegative(b.count)!==null)||!(b.stars===null||nonnegative(b.stars)!==null&&b.stars<=10))))return false;
  const {record_id,...record}=c;return record_id===hash(json(record));
}
function validEvidence(e){
 return object(e)&&Object.keys(e).length===4&&id(e.quest_id)&&safeDate(e.imported_at)&&((e.source==='quest_info_2'&&[1,2,3,null].includes(e.observed_state))||(e.source==='user_confirmed'&&e.observed_state===null));
}
function validate(h,p){
  if(!object(h)||Object.keys(h).length!==6||h.format!==FORMAT||h.profile_id!==p||!safeDate(h.tracking_started_at)||!Array.isArray(h.claims)||!h.claims.every(validClaim)||!Array.isArray(h.evidence)||!h.evidence.every(validEvidence)||nonnegative(h.expired_periodic_claims)===null)throw Error('QUEST_HISTORY_INVALID');
  if(new Set(h.claims.map(x=>x.record_id)).size!==h.claims.length)throw Error('QUEST_HISTORY_INVALID');
  return h;
}
function file(storage,p){return path.join(storage.profile(p),'quest_history.json')}
async function guard(storage,p){
  // Refuse to write through links inside the managed export tree.
  for(const d of [path.join(storage.root,'export'),path.join(storage.root,'export','profiles'),storage.profile(p)]){
    try{const s=await fs.lstat(d);if(!s.isDirectory()||s.isSymbolicLink())throw Error('QUEST_HISTORY_INVALID')}catch(e){if(e.code!=='ENOENT')throw e}
  }
  try{const s=await fs.lstat(file(storage,p));if(!s.isFile()||s.isSymbolicLink())throw Error('QUEST_HISTORY_INVALID')}catch(e){if(e.code!=='ENOENT')throw e}
}
async function load(storage,p,now,fallback=null){
  await guard(storage,p);
  let h;
  try{h=JSON.parse(await fs.readFile(file(storage,p),'utf8'))}catch(e){if(e.code!=='ENOENT')throw Error('QUEST_HISTORY_INVALID')}
  if(h!==undefined)return validate(h,p);
  if(!fallback)fallback=(await storage.recover(p)).snapshot?.data.quest_history;
  h=fallback?validate(fallback,p):fresh(p,now);
  await atomic(file(storage,p),json(h));return h;
}
const signature=c=>JSON.stringify([c.quest_id,c.selection_indices,c.materials,c.bonuses]);
function add(h,c,now){
  if(!validClaim(c))throw Error('QUEST_HISTORY_INVALID');
  const same=h.claims.some(old=>old.record_id===c.record_id||signature(old)===signature(c)&&(c.period_key!==null&&old.period_key===c.period_key||Math.abs(Date.parse(c.claimed_at)-Date.parse(old.claimed_at))<5000&&old.period_key===c.period_key));
  if(same)return false;
  h.claims.push(c);
  // Daily/weekly/monthly observations have bounded storage; unknown/one-off
  // and rare (including quarterly/yearly not yet classified) are retained.
  const old=h.claims.length;
  h.claims=h.claims.filter(x=>!x.period_key||Date.parse(x.claimed_at)>=now-365*day);
  h.expired_periodic_claims+=old-h.claims.length;
  return true;
}
function mergeEvidence(h,rows){
 const seen=new Set(h.evidence.map(e=>JSON.stringify([e.quest_id,e.source,e.observed_state])));
 let n=0;for(const e of rows){if(!validEvidence(e))throw Error('QUEST_HISTORY_INVALID');const k=JSON.stringify([e.quest_id,e.source,e.observed_state]);if(!seen.has(k)){seen.add(k);h.evidence.push(e);n++}}return n;
}
function mergeHistory(dest,source){
 validate(source,dest.profile_id);validate(dest,dest.profile_id);
 // Preserve claim IDs and evidence without guessing that two different claims
 // are equal. This is for moving the same profile's local root, not account import.
 const ids=new Set(dest.claims.map(c=>c.record_id));for(const c of source.claims)if(!ids.has(c.record_id)){dest.claims.push(c);ids.add(c.record_id)}
 dest.claims.sort((a,b)=>a.claimed_at.localeCompare(b.claimed_at)||a.record_id.localeCompare(b.record_id));
 mergeEvidence(dest,source.evidence);
 if(source.tracking_started_at<dest.tracking_started_at)dest.tracking_started_at=source.tracking_started_at;
 dest.expired_periodic_claims=Math.max(dest.expired_periodic_claims,source.expired_periodic_claims);
 return dest;
}
async function write(storage,p,h){validate(h,p);await guard(storage,p);await atomic(file(storage,p),json(h))}
module.exports={capture,params,period,normalizeBonus,load,write,add,mergeHistory,validate,file,fresh};
