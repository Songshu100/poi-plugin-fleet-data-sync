'use strict';
// Keep persisted intervals in integer seconds, including existing non-hour-aligned values.
const MIN_SECONDS=36,MAX_SECONDS=86400;
function hoursText(seconds){return String(Math.round(seconds/36)/100)}
function hoursToSeconds(value){
  const match=/^(\d*)(?:\.(\d{0,2}))?$/.exec(String(value));
  if(!match||!match[1]&&!match[2])throw Error('INVALID_INTERVAL');
  const hundredths=Number(match[1]||0)*100+Number((match[2]||'').padEnd(2,'0'));
  const seconds=hundredths*36;
  if(!Number.isSafeInteger(seconds)||seconds<MIN_SECONDS||seconds>MAX_SECONDS)throw Error('INVALID_INTERVAL');
  return seconds;
}
function countdown(ms){
  const seconds=Math.max(0,Math.ceil(ms/1000));
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
}
module.exports={MIN_SECONDS,MAX_SECONDS,hoursText,hoursToSeconds,countdown};
