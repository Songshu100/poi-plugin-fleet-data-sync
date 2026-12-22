'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const N=require('./normalize'),{Storage,atomic,read,json,hash,stamp}=require('./storage'),{FolderAdapter}=require('./folder');
const {WebDAVAdapter,endpoint,validateUser,validatePassword}=require('./webdav'),{createVault}=require('./credentials'),{syncDocuments,localDocuments}=require('./documents');
const {MIN_SECONDS,MAX_SECONDS}=require('./time');
const {LocalTime}=require('./local-time');
const {errorCode,diagnostic,hostTimers}=require('./diagnostic');
const H=require('./quest-history');
const remoteMode=s=>s.mode==='folder'||s.mode==='webdav';
const DEFAULTS={auto:true,autoCleanup:true,maxSnapshots:30,dailyDays:30,intervalSeconds:18000,mode:'local',folder:'',webdavUrl:'',webdavUser:'',webdavRemember:false,dataRoot:'',maxBytes:256*1024*1024};
const memberId=b=>{const v=b?.api_member_id;return typeof v==='number'||typeof v==='string'&&/^\d+$/.test(v)?String(v):null};
const collection=v=>v!==null&&typeof v==='object';
class Controller {
  constructor({store,eventTarget,root,poiVersion='unknown',clock=Date.now,timers=hostTimers(),localTime=new LocalTime(),vault=createVault(),webdavFactory=opts=>new WebDAVAdapter(opts)}){
    this.store=store;this.eventTarget=eventTarget;this.root=path.resolve(root);this.poiVersion=String(poiVersion);this.clock=clock;this.timers=timers;this.localTime=localTime;this.autoReady=false;this.autoAnchor=null;this.autoTimer=null;this.autoEpoch=0;this.retryCount=0;
    this.vault=vault;this.webdavFactory=webdavFactory;this.webdavPassword=null;this.webdavSecret=null;this.settingsReady=false;this.settings={...DEFAULTS,dataRoot:this.root};this.storage=new Storage(this.root,this.localTime);
    this.listeners=new Set();this.reportedErrors=new WeakSet();this.view={state:'waiting',profile:null,latest:null,status:null,localError:null,localErrorDetail:null,syncError:null,syncErrorDetail:null,actionError:null,actionErrorDetail:null,timerError:null,timerErrorDetail:null,lastDiagnostic:null,note:null,lastAutoStart:null,lastSyncStart:null,lastSyncEnd:null,lastSuccess:null,lastSyncResult:null,nextAuto:null,syncing:false,saving:false,pending:0,exportPath:null,localBytes:null,cleaning:false,cleanupResult:null,historyError:null,historyErrorDetail:null,historyCount:null,historyEvidence:null,historySince:null};
    this.live=null;this.profile=null;this.seen={};this.observed={};this.questPages=new Map();this.questHistoryMeta=new Map();this.claimEvents=new WeakSet();this.pendingHistory=new Map();this.refs={};this.changed={};this.active=false;this.generation=0;this.queue=Promise.resolve();
    this.response=e=>this.onResponse(e?.detail);this.onStore=()=>{
      if(!this.live)return;
      const state=this.store.getState(),i=state?.info??{};
      const refs=[i.basic,i.ships,i.equips,i.fleets,i.resources,i.useitems,state?.const];
      if(!this.storeRefs||refs.some((v,k)=>v!==this.storeRefs[k])){this.storeRefs=refs;this.scheduleSave()}
    };
  }
  subscribe(fn){this.listeners.add(fn);return ()=>this.listeners.delete(fn)}
  emit(){for(const fn of this.listeners)try{fn()}catch{}}
  update(v){Object.assign(this.view,v);this.emit()}
  reportError(scope,operation,phase,e){
    const detail=diagnostic(e,operation,phase,this.clock());
    if(e&&typeof e==='object')this.reportedErrors.add(e);
    this.update({[scope]:detail.code,[scope+'Detail']:detail,lastDiagnostic:detail});
  }
  hasReportedError(e){return !!e&&typeof e==='object'&&this.reportedErrors.has(e)}
  getUI(){return {...this.view,settingsReady:this.settingsReady,settings:{...this.settings},credentialReady:!!this.webdavPassword}}
  async refreshLocalTime(){if(await this.localTime.refresh())this.emit()}
  formatLocal(value,locale){return this.localTime.format(value,locale)}
  async start(){
    if(this.active)return;this.active=true;this.settingsReady=false;this.emit();
    // Begin native lookup concurrently with config hydration; subscribe promptly.
    const localTimeReady=this.refreshLocalTime();
    try{
      await fs.mkdir(path.join(this.root,'config'),{recursive:true});
      const config=path.join(this.root,'config','settings.json');
      let c={};try{c=await read(config)}catch(e){if(e.code!=='ENOENT')throw Error('CONFIG_INVALID')}
      this.salt=typeof c.salt==='string'&&/^[a-f0-9]{64}$/.test(c.salt)?c.salt:crypto.randomBytes(32).toString('hex');
      this.settings=this.cleanSettings({...DEFAULTS,dataRoot:this.root,...c.settings});
      if(this.settings.webdavRemember&&typeof c.webdavSecret==='string'){this.webdavSecret=c.webdavSecret;try{this.webdavPassword=validatePassword(this.vault.open(c.webdavSecret))}catch{this.webdavPassword=null}}
      this.storage=new Storage(this.settings.dataRoot,this.localTime);
      await this.persist();
      await this.ensureFormat();
      if(!this.active)return;
      this.eventTarget.addEventListener('game.response',this.response);this.unsubscribe=this.store.subscribe(this.onStore);
      this.settingsReady=true;this.update({state:'waiting'});
      await localTimeReady;
      if(!this.active)return;
      await this.serial(async()=>{if(this.settings.autoCleanup){this.update({cleaning:true});try{await this.runRetention()}finally{this.update({cleaning:false})}}else await this.refreshUsage()});
    }catch(e){this.settingsReady=false;this.active=false;this.update({state:'error'});this.reportError('localError','startup','STARTUP',e)}
  }
  cleanSettings(s){
    if(!Number.isInteger(Number(s.intervalSeconds))||Number(s.intervalSeconds)<MIN_SECONDS||Number(s.intervalSeconds)>MAX_SECONDS)throw Error('INVALID_INTERVAL');
    if(typeof s.dataRoot!=='string'||!path.isAbsolute(s.dataRoot))throw Error('INVALID_LOCAL_PATH');
    if(s.mode==='folder'&&(typeof s.folder!=='string'||!path.isAbsolute(s.folder)))throw Error('INVALID_FOLDER_PATH');
    const webdavUrl=s.mode==='webdav'||s.webdavUrl?endpoint(s.webdavUrl):'';
    const webdavUser=s.mode==='webdav'||s.webdavUser?validateUser(s.webdavUser):'';
    const integer=(v,min,max,code)=>{const n=Number(v);if(v===''||!Number.isInteger(n)||n<min||n>max)throw Error(code);return n};
    return {auto:s.auto===true,autoCleanup:s.autoCleanup===true,
      maxSnapshots:integer(s.maxSnapshots,1,10000,'INVALID_HISTORY_COUNT'),dailyDays:integer(s.dailyDays,0,365,'INVALID_HISTORY_DAYS'),
      intervalSeconds:Number(s.intervalSeconds),mode:['folder','webdav'].includes(s.mode)?s.mode:'local',webdavUrl,webdavUser,webdavRemember:s.webdavRemember===true,folder:typeof s.folder==='string'?s.folder:'',dataRoot:path.resolve(s.dataRoot),
      maxBytes:integer(s.maxBytes,16*1024*1024,1024*1024*1024*1024,'INVALID_SPACE_LIMIT')};
  }
  async ensureFormat(){try{const docs=await syncDocuments(localDocuments(this.storage.root));if(docs.preserved.length)this.update({note:'DOCS_PRESERVED'})}catch{this.update({note:'DOCS_WRITE_FAILED'})}}
  persist(){return atomic(path.join(this.root,'config','settings.json'),json({settings:this.settings,salt:this.salt,...(this.webdavSecret?{webdavSecret:this.webdavSecret}:{})}))}
  serial(fn){const p=this.queue.then(fn);this.queue=p.catch(()=>{});return p}
  async configure(patch){
    return this.serial(async()=>{
      if(!this.active||!this.settingsReady)throw Error('SETTINGS_NOT_READY');
      const old=this.settings,next=this.cleanSettings({...old,...patch});
      const oldPass=this.webdavPassword,oldSecret=this.webdavSecret,changedDAV=old.webdavUrl!==next.webdavUrl||old.webdavUser!==next.webdavUser;
      let password=changedDAV?null:oldPass,secret=changedDAV?null:oldSecret;
      if(Object.hasOwn(patch,'webdavPassword')){password=patch.webdavPassword===''?null:validatePassword(patch.webdavPassword);secret=null}
      if(!next.webdavRemember)secret=null;
      else if(password&&(changedDAV||Object.hasOwn(patch,'webdavPassword')||!secret)){
        if(!this.vault.available())throw Error('DAV_SECURE_STORAGE_UNAVAILABLE');
        secret=this.vault.seal(password);
      }
      if(next.mode==='webdav'&&!password&&(old.mode!=='webdav'||changedDAV)&&!secret)throw Error('DAV_PASSWORD_REQUIRED');
      if(old.dataRoot!==next.dataRoot){
        await fs.mkdir(next.dataRoot,{recursive:true});
        const storage=new Storage(next.dataRoot,this.localTime);
        if(this.profile&&this.live){
          const p=this.profile,g=this.generation,now=this.clock();
          const history=await this.flushHistory(this.storage,p,now);
          const dest=await H.load(storage,p,now);
          const combined=H.mergeHistory(dest,history);await H.write(storage,p,combined);
          if(g!==this.generation||p!==this.profile)throw Error('EXPORT_SESSION_CHANGED');
        }
        this.storage=storage;
      }
      this.settings=next;this.webdavPassword=password;this.webdavSecret=secret;try{await this.persist()}catch(e){this.settings=old;this.webdavPassword=oldPass;this.webdavSecret=oldSecret;this.storage=new Storage(old.dataRoot,this.localTime);throw e}
      if(old.dataRoot!==next.dataRoot){this.autoReady=false;this.clearAuto();await this.ensureFormat();this.latest=null;this.update({latest:null,status:null});if(this.profile)await this.loadProfile(this.profile);await this.saveInternal()}
      if(old.mode!==next.mode||old.folder!==next.folder||changedDAV){this.clearAuto();await this.loadOutbox()}
      if(old.auto!==next.auto||old.intervalSeconds!==next.intervalSeconds||old.dataRoot!==next.dataRoot||old.mode!==next.mode||old.folder!==next.folder||changedDAV)this.scheduleAuto(true);
      if(next.autoCleanup&&(!old.autoCleanup||old.maxSnapshots!==next.maxSnapshots||old.dailyDays!==next.dailyDays||old.maxBytes!==next.maxBytes||old.dataRoot!==next.dataRoot))await this.runRetention();
      else await this.refreshUsage();
      this.update({actionError:null,actionErrorDetail:null});
    }).catch(e=>{this.reportError('actionError','apply','SETTINGS',e);throw e})
  }
  async refreshUsage(){
    try{this.update({localBytes:await this.storage.usage()})}catch{this.update({localBytes:null})}
  }
  async runRetention(manual=false){
    try{
      const result=await this.storage.prune({...this.settings,manual,now:this.clock()});
      if(manual)this.update({cleanupResult:result,note:result.skipped?'CLEANED_WITH_SKIPS':'CLEANED'});
      else if(result.overBudget)this.update({note:'RETENTION_LIMIT'});
      else if(result.skipped)this.update({note:'RETENTION_FAILED'});
      return result;
    }catch(e){this.update({note:'RETENTION_FAILED'});if(manual)throw e}
    finally{await this.refreshUsage()}
  }
  cleanup(){
    return this.serial(async()=>{
      if(!this.active||!this.settingsReady)throw Error('SETTINGS_NOT_READY');
      this.update({cleaning:true,cleanupResult:null,actionError:null,actionErrorDetail:null});
      try{return await this.runRetention(true)}
      finally{this.update({cleaning:false})}
    }).catch(e=>{this.reportError('actionError','clean','RETENTION',e);throw e});
  }
  resetSession(){
    this.generation++;this.live=null;this.profile=null;this.latest=null;this.seen={};this.observed={};this.refs={};this.changed={};this.questPages.clear();this.questHistoryMeta.clear();this.claimEvents=new WeakSet();this.questMeta=null;this.storeRefs=null;
    globalThis.clearTimeout(this.saveTimer);this.clearAuto();this.autoReady=false;this.autoAnchor=null;this.saveFirst=0;this.retryCount=0;
    this.update({state:'waiting',profile:null,latest:null,status:null,nextAuto:null,lastAutoStart:null,lastSyncStart:null,lastSyncEnd:null,lastSuccess:null,lastSyncResult:null,pending:0,syncError:null,syncErrorDetail:null,localError:null,localErrorDetail:null,timerError:null,timerErrorDetail:null,exportPath:null,note:null,historyError:null,historyErrorDetail:null,historyCount:null,historyEvidence:null,historySince:null});
  }
  onResponse(detail){
    if(!this.active||!detail)return;
    const endpoint=String(detail.path??'').split('?')[0].replace(/^.*\/kcsapi\//,'/').replace(/^\/?/,'/');
    const b=detail.body?.api_data??detail.body;
    if(endpoint==='/api_req_quest/clearitemget'){this.observeClaim(detail);return}
    if(!b||typeof b!=='object')return;
    if(endpoint==='/api_start2'||endpoint.startsWith('/api_start2/')){this.resetSession();return}
    const now=stamp(), mark=(k)=>{this.seen[k]=now;this.changed[k]=now};
    if(endpoint==='/api_port/port'){
      const m=memberId(b.api_basic);
      if(!m)return; // require live identity; never export a cached unrelated account.
      const pid='p-'+crypto.createHmac('sha256',this.salt).update(m).digest('hex').slice(0,24);
      if(this.live&&this.live!==m)this.resetSession();
      if(!this.live){
        this.live=m;this.profile=pid;this.update({state:'collecting',profile:pid});
        const g=this.generation;
        this.serial(async()=>{if(g===this.generation)await this.loadProfile(pid)}).catch(e=>{if(g===this.generation)this.reportError('localError','recover','RECOVER_SNAPSHOT',e)});
      }
      if(Array.isArray(b.api_ship))mark('ships');
      if(Array.isArray(b.api_deck_port))mark('fleets');
      if(Array.isArray(b.api_material))mark('materials');
    }
    if(endpoint==='/api_get_member/require_info'){
      if(collection(b.api_slot_item)){mark('equipment');this.observed.equipment=N.equipment(b.api_slot_item,null)}
      if(collection(b.api_useitem)){mark('useitems');this.observed.useitems=N.resources(null,b.api_useitem).useitems}
    }
    if(endpoint==='/api_get_member/slot_item'&&Array.isArray(b)){mark('equipment');this.observed.equipment=N.equipment(b,null)}
    if(endpoint==='/api_get_member/useitem'&&collection(b)){mark('useitems');this.observed.useitems=N.resources(null,b).useitems}
    if(endpoint==='/api_get_member/material'&&Array.isArray(b))mark('materials');
    if(endpoint==='/api_get_member/questlist'&&this.live&&Array.isArray(b.api_list)){
      const page=N.int(b.api_disp_page)??1,pages=N.int(b.api_page_count),count=N.int(b.api_count);
      // Page filters are unavailable without reading request bodies. Do not claim exhaustive coverage.
      if(page===1||this.questMeta?.page_count!==pages||this.questMeta?.reported_count!==count)this.questPages.clear();
      this.questPages.set(page,N.quest(b.api_list));
      for(const q of b.api_list)if(N.object(q)&&N.id(q.api_no))this.questHistoryMeta.set(q.api_no,{type:N.int(q.api_type),label_type:N.int(q.api_label_type)});
      this.questMeta={page_count:pages,reported_count:count,pages_observed:[...this.questPages.keys()].sort((a,b)=>a-b),filter:'unknown'};
      mark('quests');
    }
    if(this.live)this.scheduleSave();
  }
  historyUI(h){this.update({historyCount:h.claims.length,historyEvidence:h.evidence.length,historySince:h.tracking_started_at,historyError:null,historyErrorDetail:null})}
  observeClaim(detail){
    if(!this.live||!this.profile||memberId(this.store.getState()?.info?.basic)!==this.live||this.claimEvents.has(detail))return;
    const {questId}=H.params(detail.postBody),now=this.clock();
    const claim=H.capture(detail,this.questHistoryMeta.get(questId),now);
    if(!claim){
      if(detail.body?.api_result!==0&&!(Object.hasOwn(detail.body??{},'api_result')&&detail.body.api_result!==1))this.reportError('historyError','history','CLAIM_UNRECOGNIZED',Error('QUEST_CLAIM_UNRECOGNIZED'));
      return;
    }
    this.claimEvents.add(detail);
    // Capture current identity at event receipt. A later account switch must
    // not drop it or assign the completed claim to the next account.
    const p=this.profile,g=this.generation,storage=this.storage;
    const key=storage.root+'\0'+p;
    let batch=this.pendingHistory.get(key);if(!batch){batch={storage,p,claims:[]};this.pendingHistory.set(key,batch)}
    batch.claims.push(claim);
    this.serial(async()=>{
      let h=await this.flushHistory(storage,p,now);
      if(g===this.generation&&p===this.profile&&storage!==this.storage){
        const dest=await H.load(this.storage,p,now);h=H.mergeHistory(dest,h);await H.write(this.storage,p,h);
      }
      if(g===this.generation&&p===this.profile){
        this.historyUI(h);
        for(const [page,rows] of this.questPages)this.questPages.set(page,rows.filter(q=>q.quest_id!==questId));
        this.scheduleSave();
      }
    }).catch(e=>{if(g===this.generation&&p===this.profile)this.reportError('historyError','history','CLAIM_WRITE',e)});
  }
  async flushHistory(storage,p,now,fallback=null){
    const key=storage.root+'\0'+p, batch=this.pendingHistory.get(key);
    const h=await H.load(storage,p,now,fallback);
    if(!batch?.claims.length)return h;
    const n=batch.claims.length;
    let changed=false;for(const c of batch.claims.slice(0,n))if(H.add(h,c,now))changed=true;
    if(changed)await H.write(storage,p,h);
    batch.claims.splice(0,n);if(!batch.claims.length)this.pendingHistory.delete(key);
    return h;
  }
  async loadProfile(p){
    const generation=this.generation, r=await this.storage.recover(p);
    if(generation!==this.generation||p!==this.profile)return;
    this.latest=r.snapshot;
    try{const h=await H.load(this.storage,p,this.clock(),r.snapshot?.data.quest_history);if(generation===this.generation&&p===this.profile)this.historyUI(h)}catch(e){if(generation===this.generation&&p===this.profile)this.reportError('historyError','history','HISTORY_LOAD',e)}
    if(generation!==this.generation||p!==this.profile)return;
    const oldStatus=this.latest?.data.status;
    const status=oldStatus?{...oldStatus,datasets:Object.fromEntries(Object.entries(oldStatus.datasets).map(([k,v])=>[k,{...v,coverage:v.coverage==='unknown'?'unknown':'stale'}]))}:null;
    this.update({latest:this.latest?.manifest??null,status,note:r.recovered?'RECOVERED':null});
    await this.loadOutbox();
  }
  targetKey(){return hash(Buffer.from(this.settings.mode+'\0'+(this.settings.mode==='webdav'?this.settings.webdavUrl+'\0'+this.settings.webdavUser:this.settings.mode==='folder'?this.settings.folder:'')+'\0'+this.profile)).slice(0,32)}
  outboxPath(){return path.join(this.storage.root,'outbox',this.targetKey(),'state.json')}
  async loadOutbox(){
    if(!this.profile)return;
    const generation=this.generation,target=this.targetKey(),current=()=>generation===this.generation&&!!this.profile&&target===this.targetKey();
    try{let r;try{r=await read(this.outboxPath())}catch(e){
      // Alpha.5 used a retained Folder path even in Local-only mode; read its
      // previous status when the canonical local record does not exist.
      if(e.code!=='ENOENT'||this.settings.mode!=='local'||!this.settings.folder)throw e;
      const legacy=hash(Buffer.from('local\0'+this.settings.folder+'\0'+this.profile)).slice(0,32);
      r=await read(path.join(this.storage.root,'outbox',legacy,'state.json'));
    }if(!current())return;this.update({lastAutoStart:r.lastAutoStart??null,lastSyncStart:r.lastSyncStart??null,lastSyncEnd:r.lastSyncEnd??null,lastSuccess:r.lastSuccess??null,lastSyncResult:r.lastSyncResult??null,syncError:r.syncError??null,syncErrorDetail:null,pending:remoteMode(this.settings)&&this.latest?.manifest_hash!==r.synced_hash?1:0})}
    catch(e){if(!current())return;if(e.code!=='ENOENT')this.update({note:'OUTBOX_READ_FAILED'});this.update({lastAutoStart:null,lastSyncStart:null,lastSyncEnd:null,lastSuccess:null,lastSyncResult:null,syncError:null,syncErrorDetail:null,pending:remoteMode(this.settings)&&this.latest?1:0})}
  }
  async writeOutbox(syncedHash){
    if(!this.profile)return;
    const p=this.outboxPath(),generation=this.generation;
    let previous={};try{previous=await read(p)}catch{}
    if(generation!==this.generation||!this.profile||p!==this.outboxPath())return;
    const {lastAutoStart,lastSyncStart,lastSyncEnd,lastSuccess,lastSyncResult,syncError,pending}=this.view;
    await atomic(p,json({lastAutoStart,lastSyncStart,lastSyncEnd,lastSuccess,lastSyncResult,syncError,pending,synced_hash:syncedHash??previous.synced_hash??null}));
  }
  scheduleSave(){
    if(!this.active||!this.live)return;
    if(!this.saveFirst)this.saveFirst=this.clock();
    globalThis.clearTimeout(this.saveTimer);
    const delay=Math.max(0,Math.min(2500,30000-(this.clock()-this.saveFirst)));
    this.saveTimer=globalThis.setTimeout(()=>{this.saveFirst=0;this.save().catch(()=>{})},delay);
  }
  save(){return this.serial(()=>this.saveInternal())}
  async saveInternal(){
    const gen=this.generation, profile=this.profile;
    if(!profile||!this.live)return null;
    await this.refreshLocalTime();
    if(gen!==this.generation||profile!==this.profile)return null;
    let phase='READ_STORE';
    this.update({saving:true});
    try{
      const state=this.store.getState(),info=state?.info;
      if(!info||memberId(info.basic)!==this.live){this.autoReady=false;this.clearAuto();this.update({state:'waiting',note:'WAITING_FOR_STORE_ID'});return null}
      phase='NORMALIZE';
      const prior=this.latest?.data??{}, previousStatus=prior.status?.datasets??{}, coverage={};
      const usable=(k,ref,normalize,valid=true)=> {
        if(this.seen[k]&&collection(ref)&&valid){
          const value=normalize(ref);
          if(this.refs[k]!==ref){this.refs[k]=ref;this.changed[k]=stamp()}
          coverage[k]={coverage:'complete',observed_at:this.changed[k]??this.seen[k],source:'poi-redux/live-response'};
          return value;
        }
        if(previousStatus[k]&&previousStatus[k].coverage!=='unknown'){
          coverage[k]={...previousStatus[k],coverage:'stale',reason:'not_observed_this_session'};
          return undefined;
        }
        coverage[k]={coverage:'unknown',observed_at:null,source:null,reason:'not_observed_or_unrecognized'};
        return undefined;
      };
      const ships=usable('ships',info.ships,N.ships,N.ships(info.ships).length>0)??prior.ships??null;
      let equipment=usable('equipment',info.equips,v=>N.equipment(v,ships),N.equipment(info.equips,ships).length>0||Array.isArray(info.equips)&&info.equips.length===0&&!(ships??[]).some(s=>s.equipment_ids?.some(Boolean)||s.extra_slot>0))??prior.equipment??null;
      const fleets=usable('fleets',info.fleets,N.fleets,N.fleets(info.fleets).length>0)??prior.fleets??null;
      const materialResult=usable('materials',info.resources,v=>N.resources(v,null).materials,Object.values(N.resources(info.resources,null).materials).some(x=>x!==null));
      let itemResult=usable('useitems',info.useitems,v=>N.resources(null,v).useitems,N.resources(null,info.useitems).useitems.length>0||Array.isArray(info.useitems)&&info.useitems.length===0);
      if(coverage.equipment.coverage!=='complete'&&this.observed.equipment?.length){
        const owners=new Map();for(const ship of ships??[])for(const i of [...(ship.equipment_ids??[]),ship.extra_slot])if(N.id(i))owners.set(i,ship.instance_id);
        equipment=this.observed.equipment.map(e=>({...e,owner_ship_id:owners.get(e.instance_id)??null}));
        coverage.equipment={coverage:'partial',observed_at:this.seen.equipment,source:'observed_game_response',reason:'redux_shape_unrecognized; may not reflect later changes'};
      }
      if(coverage.useitems.coverage!=='complete'&&this.observed.useitems?.length){
        itemResult=this.observed.useitems;coverage.useitems={coverage:'partial',observed_at:this.seen.useitems,source:'observed_game_response',reason:'redux_shape_unrecognized; may not reflect later changes'};
      }
      if(materialResult&&Object.values(materialResult).some(v=>v===null))coverage.materials.coverage='partial';
      const resources={materials:materialResult??prior.resources?.materials??N.resources(null,null).materials,unknown_materials:materialResult?N.resources(info.resources,null).unknown_materials:prior.resources?.unknown_materials??[],useitems:itemResult??prior.resources?.useitems??null};
      let quests=prior.quests??null;
      if(this.questPages.size){
        const q=new Map();for(const items of this.questPages.values())for(const item of items)q.set(item.quest_id,item);
        quests={items:[...q.values()].sort((a,b)=>a.quest_id-b.quest_id),...this.questMeta};
        coverage.quests={coverage:'partial',observed_at:this.seen.quests,source:'observed_game_response',reason:'quest_filter_and_pagination_not_exhaustive'};
      }else coverage.quests={...(previousStatus.quests??{observed_at:null,source:null}),coverage:prior.quests?'stale':'unknown'};
      const m=N.master(state.const??{});
      const master=m.ships.length||m.equipment.length?m:this.latest?.master??null;
      coverage.master={coverage:master?'partial':'unknown',source:master?'poi-master-cache':null,observed_at:null,reason:'allowlisted_reference_fields_only'};
      // Never commit a new snapshot with no verified current ship roster.
      if(!ships||coverage.ships.coverage!=='complete'){this.autoReady=false;this.clearAuto();this.update({state:'waiting',note:'WAITING_FOR_SHIPS'});return null}
      const counts={ships:ships.length,equipment:equipment?.length??null,fleets:fleets?.length??null,quests:quests?.items.length??null,useitems:resources.useitems?.length??null};
      phase='HISTORY_LOAD';
      const quest_history=await this.flushHistory(this.storage,profile,this.clock(),prior.quest_history);
      if(gen!==this.generation||profile!==this.profile)return null;
      this.historyUI(quest_history);
      counts.quest_history=quest_history.claims.length;
      coverage.quest_history={coverage:'partial',observed_at:quest_history.claims.at(-1)?.claimed_at??null,source:'local_quest_history',reason:'observed_claims_and_imported_evidence_only'};
      const data={ships,equipment,fleets,resources,quests,quest_history,status:{datasets:coverage,counts,poi_version:this.poiVersion,plugin_version:require('../package.json').version}};
      const stableStatus=Object.fromEntries(Object.entries(coverage).map(([k,v])=>[k,{coverage:v.coverage,source:v.source,reason:v.reason??null}]));
      phase='FINGERPRINT';
      const fingerprint=hash(json({ships,equipment,fleets,resources,quests,quest_history,master,stableStatus}));
      // A new release gets one fresh, versioned snapshot after live observation.
      if(this.latest?.manifest.fingerprint===fingerprint&&this.latest.manifest.plugin_version===data.status.plugin_version){this.autoReady=true;this.scheduleAuto();this.update({state:'collecting',localError:null,localErrorDetail:null,note:null,status:data.status});return this.latest}
      phase='COMMIT_SNAPSHOT';
      const v=await this.storage.commit(profile,data,master,fingerprint);
      if(gen!==this.generation||profile!==this.profile)return null;
      this.latest=v;this.autoReady=true;this.update({latest:v.manifest,status:v.data.status,state:'collecting',localError:null,localErrorDetail:null,note:null,pending:remoteMode(this.settings)?1:0});
      this.scheduleAuto();
      if(this.settings.autoCleanup)await this.runRetention();else await this.refreshUsage();
      return v;
    }catch(e){if(gen===this.generation)this.reportError('localError','save',phase,e);throw e}
    finally{this.update({saving:false})}
  }
  clearAuto(){
    this.autoEpoch++;
    const handle=this.autoTimer;this.autoTimer=null;
    if(this.view.nextAuto!==null||this.view.timerError!==null)this.update({nextAuto:null,timerError:null,timerErrorDetail:null});
    if(handle!==null)try{this.timers.clear(handle)}catch(e){this.reportError('timerError','timer','CLEAR_TIMER',e)}
  }
  syncStamp(){return new Date(this.clock()).toISOString()}
  scheduleAuto(reset=false,{delay=null,kind='auto'}={}){
    if(reset){this.clearAuto();this.retryCount=0;this.autoAnchor=null}
    if(!this.active||!this.settings.auto||!this.autoReady||!this.latest||this.view.syncing||this.autoTimer!==null)return;
    const now=this.clock(),interval=this.settings.intervalSeconds*1000;
    if(this.autoAnchor===null)this.autoAnchor=now;
    const success=Date.parse(this.view.lastSuccess??'');
    // A future timestamp (clock correction) must not delay syncing indefinitely.
    const base=Number.isFinite(success)&&success<=now?success:Math.min(this.autoAnchor,now);
    const wait=delay===null?Math.max(0,base+interval-now):Math.max(0,delay);
    const generation=this.generation,target=this.targetKey(),epoch=this.autoEpoch;
    try{
      this.autoTimer=this.timers.set(()=>{
        if(epoch!==this.autoEpoch)return;
        this.autoTimer=null;this.update({nextAuto:null});
        if(!this.active||!this.settings.auto||!this.autoReady||generation!==this.generation||target!==this.targetKey())return;
        this.sync(kind,epoch).catch(()=>{});
      },wait);
      this.update({nextAuto:new Date(now+wait).toISOString(),timerError:null,timerErrorDetail:null});
    }catch(e){
      this.autoTimer=null;this.update({nextAuto:null});
      this.reportError('timerError','timer','ARM_TIMER',e);
    }
  }
  sync(kind='manual',epoch=null){
    if(this.syncPromise)return this.syncPromise;
    const generation=this.generation,profile=this.profile,target=profile?this.targetKey():null;
    this.syncPromise=this.serial(()=>{
      if(epoch!==null&&epoch!==this.autoEpoch||generation!==this.generation||profile!==this.profile||target!==(this.profile?this.targetKey():null))return null;
      return this.syncInternal(kind);
    }).finally(()=>{this.syncPromise=null});
    return this.syncPromise;
  }
  async syncInternal(kind){
    if(!this.active||!this.profile||((kind==='auto'||kind==='retry')&&(!this.settings.auto||!this.autoReady)))return null;
    const p=this.profile,gen=this.generation;
    this.clearAuto();
    if(kind!=='retry')this.retryCount=0;
    this.update({syncing:true,lastSyncStart:this.syncStamp(),...(kind!=='manual'?{lastAutoStart:this.syncStamp()}:{}),syncError:null,syncErrorDetail:null});
    let nextPlan={},phase='WRITE_OUTBOX';
    try {
      // Persist actual start before attempting the target.
      await this.writeOutbox();
      phase='SAVE_CURRENT';
      const v=await this.saveInternal();
      if(!v||p!==this.profile||gen!==this.generation)throw Error('NO_CURRENT_SNAPSHOT');
      await this.ensureFormat();
      phase='VERIFY_SNAPSHOT';
      const verified=await this.storage.verify(p,v.manifest.snapshot_id,v.manifest_hash);
      phase='WRITE_TARGET';
      const result=this.settings.mode==='folder'?await new FolderAdapter(this.settings.folder).sync(this.storage,p,verified):this.settings.mode==='webdav'?await this.webdavFactory({url:this.settings.webdavUrl,user:this.settings.webdavUser,password:this.webdavPassword}).sync(this.storage,p,verified):{result:'local_verified'};
      if(gen!==this.generation)return null;
      this.retryCount=0;
      const completed=this.syncStamp();
      this.update({lastSyncEnd:completed,lastSyncResult:result.result,lastSuccess:completed,pending:0,syncError:null,syncErrorDetail:null,...(result.docsPreserved?.length?{note:'DOCS_PRESERVED'}:{})});
      phase='WRITE_OUTBOX';
      await this.writeOutbox(v.manifest_hash);
      return result;
    }catch(e){
      if(gen!==this.generation)return;
      this.update({lastSyncEnd:this.syncStamp(),lastSyncResult:'failed',pending:remoteMode(this.settings)?1:0});
      this.reportError('syncError','sync',phase,e);
      await this.writeOutbox().catch(()=>{});
      // A failed overdue attempt must not immediately loop from the old lastSuccess.
      // Retry transient remote failures at most three times, then wait one interval.
      nextPlan={delay:this.settings.intervalSeconds*1000};
      if(this.active&&this.settings.auto&&remoteMode(this.settings)&&this.retryCount<3&&!['NO_CURRENT_SNAPSHOT','TARGET_OVERLAPS_LOCAL','INVALID_FOLDER_PATH','TARGET_HAS_NEWER_SNAPSHOT','DAV_AUTH_FAILED','DAV_PASSWORD_REQUIRED','DAV_INVALID_URL','DAV_INVALID_USER','DAV_REDIRECT_REFUSED','DAV_ETAG_REQUIRED','DAV_POINTER_INVALID','DAV_IMMUTABLE_CONFLICT','DAV_CONFLICT'].includes(errorCode(e))){
        nextPlan={delay:[15000,60000,300000][this.retryCount++]+Math.floor(Math.random()*1000),kind:'retry'};
      }
      throw e;
    }finally{this.update({syncing:false});if(gen===this.generation)this.scheduleAuto(false,nextPlan)}
  }
  async export(zip=false,destination,expectedProfile=this.profile,expectedGeneration=this.generation){
    return this.serial(async()=>{
      if(!this.active||!this.profile)throw Error('NO_CURRENT_SNAPSHOT');
      if(expectedProfile!==this.profile||expectedGeneration!==this.generation)throw Error('EXPORT_SESSION_CHANGED');
      const extraProtected=[path.join(this.root,'config')];
      if(this.settings.mode==='folder')extraProtected.push(path.join(this.settings.folder,'export'));
      const storage=this.storage;
      const selected=await storage.exportPath(destination,zip,extraProtected);
      const v=await this.saveInternal();
      if(!v||!this.profile)throw Error('NO_CURRENT_SNAPSHOT');
      if(expectedProfile!==this.profile||expectedGeneration!==this.generation)throw Error('EXPORT_SESSION_CHANGED');
      const output=await storage.export(this.profile,v.manifest.snapshot_id,zip,selected,extraProtected);
      this.update({exportPath:output,note:'EXPORTED',actionError:null,actionErrorDetail:null});await this.refreshUsage();return output;
    }).catch(e=>{this.reportError('actionError','export','EXPORT',e);throw e});
  }
  async stop(){
    this.active=false;this.settingsReady=false;this.eventTarget.removeEventListener('game.response',this.response);this.unsubscribe?.();globalThis.clearTimeout(this.saveTimer);this.clearAuto();
    await this.save().catch(()=>{});await this.serial(async()=>{for(const batch of [...this.pendingHistory.values()])await this.flushHistory(batch.storage,batch.p,this.clock()).catch(()=>{})});this.webdavPassword=null;this.update({state:'stopped',nextAuto:null});
  }
}
module.exports={Controller,DEFAULTS,memberId};
