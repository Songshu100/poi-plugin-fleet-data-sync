'use strict';
// Explicit allowlist: never serialize the Redux state, request, or raw response.
const num = v => typeof v === 'number' && Number.isFinite(v) ? v : null;
const int = v => Number.isSafeInteger(v) ? v : null;
const id = v => Number.isSafeInteger(v) && v > 0 ? v : null;
const str = v => typeof v === 'string' ? v.slice(0, 4096) : null;
const arr = (v, map=num) => Array.isArray(v) ? v.map(map) : null;
const vals = v => v && typeof v === 'object' ? Object.values(v) : [];
const object = v => !!v && typeof v === 'object' && !Array.isArray(v);
const list = (v, fn, key='instance_id') => {
  const seen = new Set();
  return vals(v).map(fn).filter(v => v && v[key] !== null && !seen.has(v[key]) && seen.add(v[key])).sort((a,b)=>a[key]-b[key]);
};
function ships(v) {
  return list(v, s => object(s) && ({
    instance_id:id(s.api_id), master_id:id(s.api_ship_id), level:int(s.api_lv), exp:arr(s.api_exp),
    hp:int(s.api_nowhp), max_hp:int(s.api_maxhp), fuel:int(s.api_fuel), ammo:int(s.api_bull),
    morale:int(s.api_cond), locked:int(s.api_locked), extra_slot:int(s.api_slot_ex),
    equipment_ids:arr(s.api_slot,id), aircraft_counts:arr(s.api_onslot),
    stats:Object.fromEntries(Object.entries({firepower:'api_karyoku',torpedo:'api_raisou',anti_air:'api_taiku',armor:'api_soukou',asw:'api_taisen',evasion:'api_kaihi',los:'api_sakuteki',luck:'api_lucky'}).map(([k,f])=>[k,arr(s[f])])),
    modernization:arr(s.api_kyouka), sally_area:int(s.api_sally_area), speed:int(s.api_soku)
  }));
}
function equipment(v, shipList) {
  const owners=new Map();
  for(const s of shipList??[]) for(const i of [...(s.equipment_ids??[]),s.extra_slot]) if(id(i)) owners.set(i,s.instance_id);
  return list(v,e=>object(e)&&({instance_id:id(e.api_id),master_id:id(e.api_slotitem_id),stars:int(e.api_level),proficiency:int(e.api_alv),locked:int(e.api_locked),owner_ship_id:owners.get(e.api_id)??null}));
}
function fleets(v) {
  return list(v,f=>object(f)&&({fleet_id:id(f.api_id),ship_ids:arr(f.api_ship,id),expedition:arr(f.api_mission)}),'fleet_id');
}
const RESOURCE_NAMES = ['fuel','ammo','steel','bauxite','fast_build','fast_repair','development','improvement'];
function resources(v,u) {
  const byId={};
  // Poi's resource slice is an array of eight counts; raw API material objects also supported.
  if(Array.isArray(v)&&v.every(x=>typeof x==='number')) v.forEach((x,i)=>{if(i<8)byId[i+1]=int(x)});
  else for(const x of vals(v)) if(object(x)&&id(x.api_id)) byId[x.api_id]=int(x.api_value);
  const items=[];
  if(u && typeof u==='object') for(const [k,x] of Object.entries(u)) {
    if(object(x)&&id(x.api_id)) items.push({item_id:x.api_id,count:int(x.api_count)});
    else if(!Array.isArray(u)&&id(Number(k))) {
      const count=int(x)??int(x?.api_count);
      if(count!==null) items.push({item_id:Number(k),count});
    }
  }
  return {materials:Object.fromEntries(RESOURCE_NAMES.map((k,i)=>[k,byId[i+1]??null])), unknown_materials:Object.entries(byId).filter(([k])=>Number(k)>8).map(([k,count])=>({id:Number(k),count})),useitems:items.sort((a,b)=>a.item_id-b.item_id)};
}
function quest(v) {
  return list(v,q=>object(q)&&({quest_id:id(q.api_no),title:str(q.api_title),detail:str(q.api_detail),category:int(q.api_category),type:int(q.api_type),state:int(q.api_state),progress_flag:int(q.api_progress_flag),rewards:arr(q.api_get_material)}),'quest_id');
}
function master(c={}) {
  const mk=(v,fn)=>list(v,fn,'master_id');
  return {
    ships:mk(c.$ships,s=>object(s)&&({master_id:id(s.api_id),name:str(s.api_name),reading:str(s.api_yomi),ship_type:id(s.api_stype),remodel_level:int(s.api_afterlv),remodel_to:id(Number(s.api_aftershipid)),remodel_fuel:int(s.api_afterfuel),remodel_ammo:int(s.api_afterbull),slots:int(s.api_slot_num),slot_sizes:arr(s.api_maxeq),speed:int(s.api_soku)})),
    equipment:mk(c.$equips,e=>object(e)&&({master_id:id(e.api_id),name:str(e.api_name),type:arr(e.api_type),firepower:int(e.api_houg),torpedo:int(e.api_raig),anti_air:int(e.api_tyku),asw:int(e.api_tais),armor:int(e.api_souk),los:int(e.api_saku),accuracy:int(e.api_houm)})),
    useitems:mk(c.$useitems,u=>object(u)&&({master_id:id(u.api_id),name:str(u.api_name),type:int(u.api_usetype)}))
  };
}
module.exports={ships,equipment,fleets,resources,quest,master,id,object,int};
