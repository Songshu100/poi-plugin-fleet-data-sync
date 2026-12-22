'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {LocalTime,readWindowsRules,validateRules,REFRESH_MS,WINDOWS_SCRIPT}=require('../src/local-time');
const {Storage}=require('../src/storage');
const date=s=>new Date(s),seconds=s=>Math.floor(date(s).getTime()/1000);
const start=seconds('2026-01-01T00:00:00Z'),end=seconds('2027-01-01T00:00:00Z');
const now=date('2026-12-16T06:12:34.567Z');
const rules=(offset=-420)=>({start,end,transitions:[{at:start,offset}]});
function windowsTime(readRules=async()=>rules(),options={}){
 return new LocalTime({platform:'win32',clock:()=>now.getTime(),readRules,runtimeOffset:()=>-480,zone:()=>null,...options});
}
test('Windows OS offset overrides stale runtime consistently without changing UTC or IANA claims',async()=>{
 const time=windowsTime();
 assert.equal(time.timestamp(now),'2026-12-15T22:12:34.567-08:00');
 await time.refresh();
 assert.equal(time.timestamp(now),'2026-12-15T23:12:34.567-07:00');
 assert.equal(time.snapshotId(now,'abcdef12'),'2026-12-15_23-12-34.567-abcdef12');
 assert.equal(new Date(time.timestamp(now)).getTime(),now.getTime());
 assert.equal(time.format(now,'zh-CN'),date('2026-12-15T23:12:34.567Z').toLocaleString('zh-CN',{timeZone:'UTC'}));
 assert.equal(time.format(new Date(now.getTime()+5*3600000),'en-GB'),date('2026-12-16T04:12:34.567Z').toLocaleString('en-GB',{timeZone:'UTC'}));
 assert.equal(time.zone(now),null);
 assert.equal(time.day(date('2026-12-21T07:30:00Z')),'2026-12-21');
 assert.equal(time.cutoffDay(date('2026-12-21T07:30:00Z'),2),'2026-12-20');
});
test('native transition table represents spring-forward, fallback, and non-hour DST changes',async()=>{
 const t1=seconds('2026-03-08T10:00:00Z'),t2=seconds('2026-11-01T09:00:00Z');
 const time=windowsTime(async()=>({start,end,transitions:[{at:start,offset:-480},{at:t1,offset:-420},{at:t2,offset:-480}]}));
 await time.refresh();
 for(const [utc,local] of [
  ['2026-03-08T09:59:59.999Z','2026-03-08T01:59:59.999-08:00'],
  ['2026-03-08T10:00:00.000Z','2026-03-08T03:00:00.000-07:00'],
  ['2026-11-01T08:59:59.999Z','2026-11-01T01:59:59.999-07:00'],
  ['2026-11-01T09:00:00.000Z','2026-11-01T01:00:00.000-08:00']]){
  assert.equal(time.timestamp(date(utc)),local);
  assert.equal(date(local).toISOString(),utc);
 }
 assert.equal(time.cutoffDay(date('2026-03-09T07:00:00Z'),2),'2026-03-08');
 const half=windowsTime(async()=>({start,end,transitions:[{at:start,offset:630},{at:t1,offset:660}]}));
 await half.refresh();assert.equal(half.timestamp(date('2026-03-08T10:00:00Z')),'2026-03-08T21:00:00.000+11:00');
});
test('quarter-hour and half-hour native offsets, UTC, and POSIX runtime formatting',async()=>{
 for(const [offset,local] of [[345,'2026-12-16T11:57:34.567+05:45'],[330,'2026-12-16T11:42:34.567+05:30'],[-210,'2026-12-16T02:42:34.567-03:30'],[0,'2026-12-16T06:12:34.567+00:00']]){
  const time=windowsTime(async()=>rules(offset));await time.refresh();assert.equal(time.timestamp(now),local);assert.equal(date(local).toISOString(),now.toISOString());
 }
 for(const platform of ['linux','darwin']){
  const time=new LocalTime({platform,readRules:()=>{throw Error('must never call Windows helper')},runtimeOffset:()=>345,zone:()=>'Asia/Kathmandu'});
  assert.equal(await time.refresh(),false);assert.equal(time.timestamp(now),'2026-12-16T11:57:34.567+05:45');assert.equal(time.zone(now),'Asia/Kathmandu');
 }
});
test('native reads are coalesced/rate-limited; malformed or blocked helper never prevents fallback',async()=>{
 let clock=now.getTime(),calls=0,fail=false;
 const time=windowsTime(async()=>{calls++;if(fail)throw Error('blocked');return rules()},{clock:()=>clock});
 await Promise.all([time.refresh(),time.refresh(),time.refresh()]);assert.equal(calls,1);
 for(let i=0;i<100;i++){time.format(now,'en-US');await time.refresh()}
 assert.equal(calls,1);
 clock+=REFRESH_MS;fail=true;assert.equal(await time.refresh(),false);assert.equal(calls,2);assert.equal(time.offset(now),-420);
 assert.equal(time.offset(date('2027-02-01T00:00:00Z')),-480);
 clock-=REFRESH_MS+1;await time.refresh();assert.equal(calls,3);
 const blocked=windowsTime(async()=>{throw Error('blocked')});assert.equal(await blocked.refresh(),false);assert.equal(blocked.offset(now),-480);
 const malformed=windowsTime(async()=>({start,end,transitions:[{at:start,offset:10000}]}));assert.equal(await malformed.refresh(),false);assert.equal(malformed.offset(now),-480);
 assert.throws(()=>validateRules({start,end,transitions:[{at:start+1,offset:0}]},now.getTime()));
 assert.throws(()=>validateRules({start,end,transitions:[{at:start,offset:0},{at:start,offset:60}]},now.getTime()));
});
test('Windows helper uses a fixed local executable and bounded noninteractive no-shell command',async()=>{
 const r=await readWindowsRules({systemRoot:'C:\\Windows',execute:(exe,args,opts,cb)=>{
  assert.equal(exe,'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  assert.deepEqual(args.slice(0,4),['-NoLogo','-NoProfile','-NonInteractive','-Command']);assert.equal(args[4],WINDOWS_SCRIPT);
  assert.equal(opts.windowsHide,true);assert.equal(opts.shell,false);assert.equal(opts.timeout,8000);assert.equal(opts.maxBuffer,32768);
  cb(null,JSON.stringify(rules()));
 }});
 assert.deepEqual(r,rules());
 await assert.rejects(readWindowsRules({systemRoot:'\\\\server\\share',execute:()=>assert.fail('must not execute')}),/WINDOWS_TIME_UNAVAILABLE/);
 await assert.rejects(readWindowsRules({systemRoot:'C:\\Windows',execute:(e,a,o,cb)=>cb(null,'invalid')}),/WINDOWS_TIME_INVALID/);
});
// The native script itself is tested on Windows CI; Linux/macOS tests above
// deliberately inject Windows responses rather than claim native execution.
test('native Windows TimeZoneInfo smoke test',{skip:process.platform!=='win32'},async()=>{
 const time=new LocalTime();
 assert.equal(await time.refresh(),true);
 const d=new Date();assert.notEqual(time.nativeOffset(d),null);
 assert.equal(Date.parse(time.timestamp(d)),d.getTime());
 const {execFile}=require('node:child_process');
 const executable=path.win32.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
 const actual=await new Promise((resolve,reject)=>execFile(executable,['-NoProfile','-NonInteractive','-Command','[int][DateTimeOffset]::Now.Offset.TotalMinutes'],{windowsHide:true,timeout:8000},(e,out)=>e?reject(e):resolve(Number(out.trim()))));
 assert.equal(time.nativeOffset(d),actual);
});
test('storage commits OS-corrected new filenames and timestamps with unchanged UTC/hash format',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'fds-time-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const n=Math.floor(Date.now()/1000),time=new LocalTime({platform:'win32',readRules:async()=>({start:n-86400,end:n+86400,transitions:[{at:n-86400,offset:-420}]}),runtimeOffset:()=>-480});
 const s=new Storage(dir,time),p='p-'+'a'.repeat(24);
 const v=await s.commit(p,{ships:[],equipment:[],fleets:[],resources:{},quests:null,status:{}},null,'time-fixture');
 const m=v.manifest;assert.ok(m.created_at_local.endsWith('-07:00'));assert.equal(Date.parse(m.created_at_local),Date.parse(m.created_at));
 assert.equal(m.snapshot_id.slice(0,23),m.created_at_local.slice(0,23).replace('T','_').replace(/:/g,'-'));
 assert.equal((await s.verify(p,m.snapshot_id)).manifest_hash,v.manifest_hash);
});
