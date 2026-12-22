'use strict';
// UTC is the only scheduling and integrity clock. This module converts instants
// to civil time without changing Date.now(), the process TZ, or the host.
const path=require('node:path');
const {execFile}=require('node:child_process');
const REFRESH_MS=30*60*1000;
const pad=(n,width=2)=>String(n).padStart(width,'0');

// Windows uses its own time-zone database. In particular, a newly introduced
// Windows zone may not map to an IANA identifier in Electron's bundled ICU.
// Query Windows .NET's local zone, including historical/future DST transitions.
// The fixed script takes no caller input, runs only on Windows, and never writes.
const WINDOWS_SCRIPT=`$ErrorActionPreference = 'Stop'
[TimeZoneInfo]::ClearCachedData()
$zone = [TimeZoneInfo]::Local
$now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$start = $now - 370 * 86400
$end = $now + 3 * 86400
function OffsetAt([long]$seconds) {
  return [int]$zone.GetUtcOffset([DateTimeOffset]::FromUnixTimeSeconds($seconds)).TotalMinutes
}
$previous = OffsetAt $start
$rows = New-Object 'System.Collections.Generic.List[object]'
$rows.Add(@{ at = $start; offset = $previous })
$left = $start
while ($left -lt $end) {
  $right = [Math]::Min($left + 21600, $end)
  $next = OffsetAt $right
  if ($next -ne $previous) {
    # Locate the transition to second precision; handle half-hour DST too.
    $lo = $left
    $hi = $right
    while ($hi - $lo -gt 1) {
      $mid = [long]([Math]::Floor(($lo + $hi) / 2))
      if ((OffsetAt $mid) -eq $previous) { $lo = $mid } else { $hi = $mid }
    }
    $rows.Add(@{ at = $hi; offset = $next })
    $previous = $next
  }
  $left = $right
}
ConvertTo-Json -InputObject @{ start = $start; end = $end; transitions = $rows.ToArray() } -Depth 4 -Compress`;

function readWindowsRules({systemRoot=process.env.SystemRoot,execute=execFile}={}){
  return new Promise((resolve,reject)=>{
    // Use the installed OS executable rather than a PATH-resolved command.
    if(typeof systemRoot!=='string'||! /^[A-Za-z]:[\\/]/.test(systemRoot)){reject(Error('WINDOWS_TIME_UNAVAILABLE'));return}
    const executable=path.win32.join(systemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
    execute(executable,['-NoLogo','-NoProfile','-NonInteractive','-Command',WINDOWS_SCRIPT],
      {windowsHide:true,shell:false,timeout:8000,maxBuffer:32768,encoding:'utf8'},(error,stdout)=>{
        if(error){reject(error);return}
        try{resolve(JSON.parse(stdout))}catch{reject(Error('WINDOWS_TIME_INVALID'))}
      });
  });
}
function validateRules(value,now){
  if(!value||!Number.isSafeInteger(value.start)||!Number.isSafeInteger(value.end)
    ||value.start*1000>now||value.end*1000<now||value.end<=value.start
    ||value.end-value.start>400*86400||!Array.isArray(value.transitions)||!value.transitions.length||value.transitions.length>128)throw Error('WINDOWS_TIME_INVALID');
  let prior=value.start-1;
  const transitions=value.transitions.map(({at,offset})=>{
    if(!Number.isSafeInteger(at)||at<=prior||at>value.end||!Number.isInteger(offset)||Math.abs(offset)>14*60)throw Error('WINDOWS_TIME_INVALID');
    prior=at;return {at,offset};
  });
  if(transitions[0].at!==value.start)throw Error('WINDOWS_TIME_INVALID');
  return {start:value.start,end:value.end,transitions};
}
function runtimeZone(){
  try{return Intl.DateTimeFormat().resolvedOptions().timeZone??null}catch{return null}
}
class LocalTime {
  constructor({platform=process.platform,readRules=readWindowsRules,clock=Date.now,runtimeOffset=d=>-d.getTimezoneOffset(),zone=runtimeZone}={}){
    this.platform=platform;this.readRules=readRules;this.clock=clock;this.runtimeOffset=runtimeOffset;this.runtimeZone=zone;
    this.rules=null;this.lastAttempt=null;this.pending=null;
  }
  // Cached, asynchronous, coalesced. Called during actual work and on panel
  // activation; never creates a subprocess on each save or countdown tick.
  refresh(){
    if(this.platform!=='win32')return Promise.resolve(false);
    if(this.pending)return this.pending;
    const now=this.clock();
    if(this.lastAttempt!==null&&now>=this.lastAttempt&&now-this.lastAttempt<REFRESH_MS)return Promise.resolve(false);
    this.lastAttempt=now;
    this.pending=Promise.resolve().then(()=>this.readRules()).then(value=>{
      this.rules=validateRules(value,this.clock());return true;
    }).catch(()=>{
      // A blocked or unavailable OS helper must never block local saves or sync.
      // Keep last good rules while their range covers the instant; otherwise JS.
      return false;
    }).finally(()=>{this.pending=null});
    return this.pending;
  }
  nativeOffset(d){
    const s=d.getTime()/1000,r=this.rules;
    if(!r||s<r.start||s>r.end)return null;
    let offset=r.transitions[0].offset;
    for(const row of r.transitions){if(row.at>s)break;offset=row.offset}
    return offset;
  }
  offset(d){return this.nativeOffset(d)??this.runtimeOffset(d)}
  // Shift the instant, then use UTC getters/formatter to avoid invoking ICU's
  // stale local-zone conversion a second time.
  shifted(d){return new Date(d.getTime()+this.offset(d)*60000)}
  day(d){const v=this.shifted(d);return [pad(v.getUTCFullYear(),4),pad(v.getUTCMonth()+1),pad(v.getUTCDate())].join('-')}
  timestamp(d){
    const offset=this.offset(d),v=new Date(d.getTime()+offset*60000),abs=Math.abs(offset);
    return [pad(v.getUTCFullYear(),4),pad(v.getUTCMonth()+1),pad(v.getUTCDate())].join('-')+'T'+
      [v.getUTCHours(),v.getUTCMinutes(),v.getUTCSeconds()].map(x=>pad(x)).join(':')+'.'+pad(v.getUTCMilliseconds(),3)+(offset>=0?'+':'-')+pad(Math.floor(abs/60))+':'+pad(abs%60);
  }
  snapshotId(d,suffix){return this.timestamp(d).slice(0,23).replace('T','_').replace(/:/g,'-')+'-'+suffix}
  zone(d){
    // Only provide an IANA name when sourced from the runtime. The Windows
    // zone ID is not an IANA name; do not export a potentially incorrect one.
    return this.nativeOffset(d)!==null?null:this.runtimeZone();
  }
  format(value,locale){
    if(!value)return '—';
    const d=new Date(value);
    if(!Number.isFinite(d.getTime()))return '—';
    return this.shifted(d).toLocaleString(locale,{timeZone:'UTC'});
  }
  cutoffDay(d,days){
    // Subtract calendar days, not 24h UTC durations across DST changes.
    const v=this.shifted(d);v.setUTCDate(v.getUTCDate()-Math.max(0,days-1));
    return [pad(v.getUTCFullYear(),4),pad(v.getUTCMonth()+1),pad(v.getUTCDate())].join('-');
  }
}
// Standalone storage helpers retain runtime behavior. Controller owns the
// single cached OS reader shared by storage and panel.
const runtimeTime=new LocalTime({platform:'runtime'});
module.exports={LocalTime,runtimeTime,readWindowsRules,validateRules,REFRESH_MS,WINDOWS_SCRIPT};
