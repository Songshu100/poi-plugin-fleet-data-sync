'use strict';
const {strings,getLocale,hostI18n}=require('./locale');
const {hoursText,hoursToSeconds,countdown}=require('./time');
const {diagnostic}=require('./diagnostic');
const {runtimeTime}=require('./local-time');
const VERSION=require('../package.json').version;
const MB=1024*1024;
const CSS=require('./panel-style');
const {pickFolder,pickExportPath}=require('./dialogs');
const path=require('node:path');
function formatBytes(bytes,locale='en-US'){
 if(bytes==null)return '—'; const units=['B','KB','MB','GB','TB'];let b=bytes,i=0;while(b>=1024&&i<units.length-1){b/=1024;i++}return b.toLocaleString(locale,{maximumFractionDigits:i?1:0})+' '+units[i];
}
function createPanel(R,{chooseExportPath=pickExportPath,chooseFolder=pickFolder}={}){
 const h=R.createElement,{useEffect,useState}=R;
 async function openPath(p){const error=await require('electron').shell.openPath(p);if(error)throw Error('OPEN_DIRECTORY_FAILED')}
 return function FleetPanel({getController,getError,languageSource=hostI18n()}){
   const [control,setControl]=useState(null),[ui,setUI]=useState({}),[edits,setEdits]=useState({}),[applying,setApplying]=useState(false),[error,setError]=useState(null),[tick,setTick]=useState(Date.now()),[locale,setLocale]=useState(()=>getLocale(languageSource)),[menu,setMenu]=useState(false),[confirm,setConfirm]=useState(false),[exporting,setExporting]=useState(false),[lastExportDir,setLastExportDir]=useState(null);
   useEffect(()=>{const c=getController();setControl(c);if(!c){setError(diagnostic(Error(getError()??'POI_STORE_UNAVAILABLE'),'startup','STARTUP'));return}let nextAuto=null;const update=()=>{const state=c.getUI();if(state.nextAuto!==nextAuto){nextAuto=state.nextAuto;setTick(Date.now())}setUI(state)};update();const off=c.subscribe(update);let lastCheck=Date.now();c.refreshLocalTime();const timer=setInterval(()=>{const now=Date.now();if(nextAuto)setTick(now);if(now<lastCheck||now-lastCheck>=60000){lastCheck=now;c.refreshLocalTime()}},1000);return()=>{off();clearInterval(timer)}},[]);
   useEffect(()=>{const change=()=>setLocale(getLocale(languageSource));change();languageSource?.on?.('languageChanged',change);return()=>languageSource?.off?.('languageChanged',change)},[languageSource]);
   const draft=ui.settingsReady?{...ui.settings,maxMB:ui.settings.maxBytes/MB,intervalHours:hoursText(ui.settings.intervalSeconds),...edits}:null,dirty=Object.keys(edits).length>0;
   const t=strings[locale]??strings['en-US'],tr=k=>t[k]??k;
   const date=s=>control?control.formatLocal(s,locale):runtimeTime.format(s,locale);
   const run=(fn,operation='apply')=>async()=>{setError(null);try{await fn()}catch(e){if(!control?.hasReportedError?.(e))setError(diagnostic(e,operation,'PANEL_ACTION'))}};
   const set=(k,v)=>{if(!ui.settingsReady||applying)return;setEdits(d=>{const next={...d};const saved=k==='maxMB'?ui.settings.maxBytes/MB:ui.settings[k];if(k==='intervalHours'){try{if(hoursToSeconds(v)===ui.settings.intervalSeconds){delete next[k];return next}}catch{}next[k]=v;return next}if(k==='webdavPassword'&&v===''||String(v)===String(saved))delete next[k];else next[k]=v;return next})};
   const btn=(key,fn,disabled=false,cls='',props={})=>h('button',{type:'button',className:cls?'fds4-'+cls:undefined,disabled,onClick:run(fn,key),...props},tr(key));
   const row=(k,v,wide=false)=>h('div',{key:k,className:'fds4-status-row'+(wide?' fds4-status-wide':'')},h('span',{className:'fds4-status-label'},tr(k)),h('strong',{className:'fds4-status-value'},v??'—'));
   const field=(key,child,cls='')=>h('label',{className:'fds4-field'+(cls?' fds4-'+cls:'')},h('span',{className:'fds4-field-label'},tr(key)),child);
   const has=!!ui.latest,busy=ui.saving||ui.syncing||ui.cleaning||applying||exporting;
   const pathInput=key=>h('div',{className:'fds4-path'},h('input',{value:draft[key],onChange:e=>set(key,e.target.value)}),btn('choose',async()=>{const p=await chooseFolder();if(p)set(key,p)},busy));
   const num=(key,min,max,unit)=>h('div',{className:'fds4-input-unit'},h('input',{type:'number',name:key,min,max,step:1,value:draft[key],onChange:e=>set(key,e.target.value)}),unit&&h('span',{className:'fds4-unit'},unit));
   const intervalInput=()=>h('div',{className:'fds4-interval-input'},
     h('input',{type:'text',inputMode:'decimal',name:'intervalHours',value:draft.intervalHours,
       onChange:e=>{const v=e.target.value;if(/^\d*(?:\.\d{0,2})?$/.test(v))set('intervalHours',v)},
       onBlur:()=>{if(!Object.hasOwn(edits,'intervalHours'))return;try{set('intervalHours',hoursText(hoursToSeconds(draft.intervalHours)))}catch{}},
       'aria-label':t.interval}),
     ui.settings.intervalSeconds%36!==0&&!Object.hasOwn(edits,'intervalHours')&&h('small',{className:'fds4-muted'},t.legacyInterval+' '+countdown(ui.settings.intervalSeconds*1000)));
   const toggle=(key,label)=>h('div',{className:'fds4-field fds4-toggle-field'},h('span',{className:'fds4-field-label'},tr(label)),h('button',{type:'button',role:'switch','aria-label':tr(label),'aria-checked':ui.settings[key],className:'fds4-toggle',name:key,disabled:busy,onClick:run(async()=>{setApplying(true);try{await control.configure({[key]:!ui.settings[key]})}finally{setApplying(false)}})},h('span',{'aria-hidden':true,className:'fds4-toggle-thumb'})));
   const exportTo=async zip=>{
     // Capture the session before displaying the modal; account changes abort the export.
     const profile=ui.profile,generation=control.generation,snapshotId=ui.latest.snapshot_id;
     setMenu(false);setExporting(true);
     try{
       const selected=await chooseExportPath({zip,snapshotId,title:zip?t.zip:t.json,lastDirectory:lastExportDir});
       if(!selected)return;
       const output=await control.export(zip,selected,profile,generation);
       setLastExportDir(path.dirname(output));
     }finally{setExporting(false)}
   };
   const datasets=[['ships','ships'],['equipment','equipment'],['fleets','fleets'],['materials','materials'],['useitems','items'],['quests','quests'],['quest_history','history'],['master','master']];
   const scopes={historyError:'history',localError:'save',syncError:'sync',actionError:'apply',timerError:'timer'};
   const failures=[error,...Object.entries(scopes).map(([scope,operation])=>ui[scope]?(ui[scope+'Detail']??{code:ui[scope],operation}):null)].filter(Boolean);
   const errText=d=>tr(d.operation)+': '+(t[d.code]??t.operationFailed)+' ('+d.code+')'+([d.phase,d.syscall,d.location].some(Boolean)?' ['+[d.phase,d.syscall,d.location].filter(Boolean).join(' / ')+']':'');
   return h('div',{className:'fds4'},h('style',null,CSS),
    h('header',{className:'fds4-header'},h('div',null,h('h2',null,t.title),h('small',null,VERSION+' · '+t.subtitle))),
    failures.length>0&&h('section',{role:'alert',className:'fds4-section fds4-alert'},t.recentError+': '+[...new Set(failures.map(errText))].join(' · ')),
    h('section',{className:'fds4-section'},row('collection',tr(ui.state==='waiting'||!ui.state?'wait':ui.state),true),
     h('div',{className:'fds4-cards'},...datasets.map(([k,label])=>{
       const detail=ui.status?.datasets?.[k],coverage=detail?.coverage??'unknown',count=k==='quest_history'?ui.historyCount:ui.status?.counts?.[k];
       const display=k==='quest_history'&&ui.historyCount!=null?'historyLimited':k==='quests'&&coverage==='partial'?'questObserved':k==='quests'&&coverage==='stale'?'questRefresh':k==='master'&&coverage==='partial'?'masterCore':coverage;
       const description=[tr(display),detail?.observed_at?t.observedAt+': '+date(detail.observed_at):null].filter(Boolean).join(' · ');
       return h('div',{key:k,className:'fds4-card',title:description},h('span',{className:'fds4-muted'},tr(label)),h('strong',{className:count==null?'fds4-card-text':undefined},count??tr(display)),count!=null&&h('small',null,tr(display)));
     })),
     h('div',{className:'fds4-actions'},
      btn('save',()=>control.save(),!ui.settingsReady||busy),btn('sync',()=>control.sync(),!has||busy),
      h('div',{className:'fds4-menu-wrap',onBlur:e=>{if(!e.currentTarget.contains(e.relatedTarget))setMenu(false)},onKeyDown:e=>{if(e.key==='Escape'){setMenu(false);e.currentTarget.querySelector('button')?.focus()}}},
       h('button',{type:'button',disabled:!has||busy,'aria-expanded':menu,'aria-haspopup':'menu',onClick:()=>setMenu(v=>!v)},t.export+' ▾'),
       menu&&h('div',{className:'fds4-menu',role:'menu'},btn('json',()=>exportTo(false),busy,'',{role:'menuitem'}),btn('zip',()=>exportTo(true),busy,'',{role:'menuitem'}))),
      btn('open',()=>openPath(ui.settings.dataRoot),!ui.settingsReady),
      btn('clean',async()=>setConfirm(true),!ui.settingsReady||busy,'danger')),
     h('div',{className:'fds4-info'},h('div',{className:'fds4-group'},row('snapshot',date(ui.latest?.created_at)),row('size',formatBytes(ui.localBytes,locale)),row('local',ui.cleaning?t.busy:ui.saving?t.saving:ui.localError?t.failed:has?t.saved:'—')),
      h('div',{className:'fds4-group'},row('last',date(ui.lastSuccess)),row('next',ui.nextAuto?date(ui.nextAuto)+' ('+countdown(Date.parse(ui.nextAuto)-tick)+')':'—'),row('status',ui.syncing?t.busy:ui.lastSyncResult==='local_verified'?t.verified:ui.lastSyncResult?tr(ui.lastSyncResult):'—'))),
     ui.historySince&&row('historySince',date(ui.historySince),true),
     ui.historyEvidence>0&&row('historyEvidence',ui.historyEvidence,true),
     ui.historySince&&h('p',{className:'fds4-muted'},t.historyHint),
     ui.note&&row('report',tr(ui.note)+(ui.note.startsWith('CLEANED')&&ui.cleanupResult?' ('+ui.cleanupResult.deleted+' · '+formatBytes(ui.cleanupResult.freed,locale)+')':''),true),
     ui.exportPath&&row('exported',ui.exportPath,true),!failures.length&&ui.lastDiagnostic&&row('historicalError',date(ui.lastDiagnostic.at)+' · '+errText(ui.lastDiagnostic),true),h('p',{className:'fds4-muted'},t.hint)),
    h('section',{className:'fds4-section'},h('h3',null,t.settings),
      draft?h('fieldset',{disabled:applying,style:{border:0,padding:0,margin:0,minWidth:0}},
       h('div',{className:'fds4-setting-grid'},
        h('div',{className:'fds4-group'},toggle('autoCleanup','autoClean'),field('keep',num('maxSnapshots',1,10000,t.copies)),field('days',num('dailyDays',0,365,t.dayUnit)),field('limit',num('maxMB',16,1048576,'MB')),h('p',{className:'fds4-muted'},t.retentionHint)),
        h('div',{className:'fds4-group'},toggle('auto','autoSync'),field('interval',intervalInput()),field('mode',h('div',{className:'fds4-select-wrap'},h('select',{className:'fds4-mode-select',value:draft.mode,onChange:e=>set('mode',e.target.value)},h('option',{value:'local'},t.localMode),h('option',{value:'folder'},t.folderMode),h('option',{value:'webdav'},t.webdavMode)),h('span',{className:'fds4-select-arrow','aria-hidden':true}))),field('directory',pathInput('dataRoot'),'path-field'),draft.mode==='folder'&&field('target',pathInput('folder'),'path-field'),draft.mode==='folder'&&h('p',{className:'fds4-muted'},t.targetHint),
        draft.mode==='webdav'&&h('div',{className:'fds4-dav-settings'},
          field('davUrl',h('input',{type:'url',name:'webdavUrl',value:draft.webdavUrl,onChange:e=>set('webdavUrl',e.target.value),placeholder:'https://example.com/dav/fleet/'}),'path-field'),
          field('davUser',h('input',{name:'webdavUser',value:draft.webdavUser,onChange:e=>set('webdavUser',e.target.value),autoComplete:'off'}),'path-field'),
          field('davPassword',h('input',{type:'password',name:'webdavPassword',autoComplete:'new-password',value:draft.webdavPassword??'',placeholder:ui.credentialReady?t.davCredentialSet:t.davCredentialMissing,onChange:e=>set('webdavPassword',e.target.value)}),'path-field'),
          field('davRemember',h('input',{type:'checkbox',className:'fds4-check',checked:draft.webdavRemember,onChange:e=>set('webdavRemember',e.target.checked)})),
          h('p',{className:'fds4-muted'},t.davHint),
          btn('davClear',async()=>{if(!window.confirm(t.davClearConfirm))return;setApplying(true);try{await control.configure({webdavPassword:'',webdavRemember:false});setEdits(d=>{const next={...d};delete next.webdavPassword;delete next.webdavRemember;return next})}finally{setApplying(false)}},busy||!ui.credentialReady&&!ui.settings.webdavRemember)
        ))),
       h('div',{className:'fds4-footer'},btn('apply',async()=>{if(draft.mode==='folder'&&(ui.settings.mode!=='folder'||draft.folder!==ui.settings.folder)&&!window.confirm(t.folderConfirm))return;if(draft.mode==='webdav'&&(ui.settings.mode!=='webdav'||draft.webdavUrl!==ui.settings.webdavUrl||draft.webdavUser!==ui.settings.webdavUser)&&!window.confirm(t.davConfirm))return;setApplying(true);try{const patch={...edits};if(draft.mode!=='webdav')for(const k of ['webdavUrl','webdavUser','webdavPassword','webdavRemember'])delete patch[k];if('intervalHours'in patch){patch.intervalSeconds=hoursToSeconds(patch.intervalHours);delete patch.intervalHours}if('maxMB'in patch){const n=Number(patch.maxMB);if(!Number.isInteger(n)||n<16||n>1048576)throw Error('INVALID_SPACE_LIMIT');patch.maxBytes=n*MB;delete patch.maxMB}await control.configure(patch);setEdits({})}finally{setApplying(false)}},!control||busy||!dirty,'primary'),h('small',{role:'status'},dirty?t.unapplied+' '+t.immediate:t.immediate))):h('p',{role:'status'},ui.state==='error'?t.error:t.loadingSettings)),
    confirm&&h('div',{className:'fds4-backdrop',onClick:e=>{if(e.target===e.currentTarget)setConfirm(false)}},h('div',{className:'fds4-dialog',role:'alertdialog','aria-modal':true,'aria-label':t.confirmTitle,onKeyDown:e=>{if(e.key==='Escape')setConfirm(false);if(e.key==='Tab'){const buttons=e.currentTarget.querySelectorAll('button');if((e.shiftKey&&document.activeElement===buttons[0])||(!e.shiftKey&&document.activeElement===buttons[1])){e.preventDefault();buttons[e.shiftKey?1:0].focus()}}}},
     h('h3',null,t.confirmTitle),h('p',null,t.confirmText+' '+t.allProfiles),h('p',null,h('strong',null,t.irreversible)),h('div',{className:'fds4-dialog-actions'},btn('cancel',async()=>setConfirm(false),false,'',{autoFocus:true}),btn('confirmClean',async()=>{setConfirm(false);await control.cleanup()},busy,'confirm-danger'))))
   );
 };
}
module.exports={createPanel,strings,formatBytes};
