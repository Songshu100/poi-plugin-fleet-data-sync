'use strict';
// Never surface raw exception messages, paths, stack traces, requests or credentials.
// Code-like application errors and Node error codes are sufficient for diagnosis.
const appCodes=new Set([
  ...Object.keys(require('../i18n/en-US.json')).filter(k=>/^[A-Z][A-Z0-9_]+$/.test(k)),
  ...'CONFIG_INVALID DATASET_HASH_MISMATCH DATASET_MISSING INVALID_PROFILE INVALID_SNAPSHOT MANIFEST_HASH_MISMATCH MANIFEST_INVALID MASTER_HASH_INVALID MASTER_HASH_MISMATCH NO_CURRENT_SNAPSHOT OPEN_DIRECTORY_FAILED POINTER_INVALID SETTINGS_NOT_READY STAGE_HASH_MISMATCH TARGET_OVERLAPS_LOCAL UNKNOWN_SNAPSHOT_CONTENTS UNSAFE_SNAPSHOT_PATH'.split(' ')
]);
const nodeCodes=new Set([...Object.keys(require('node:os').constants.errno),'UNKNOWN','ERR_INVALID_ARG_TYPE','ERR_INVALID_ARG_VALUE','ERR_OUT_OF_RANGE','ERR_FS_EISDIR','ERR_FS_FILE_TOO_LARGE','ERR_FS_CP_EINVAL','ERR_FS_CP_EEXIST','ERR_FS_CP_DIR_TO_NON_DIR','ERR_FS_CP_NON_DIR_TO_DIR','ERR_FS_CP_SYMLINK_TO_SUBDIRECTORY','ERR_FS_CP_FIFO_PIPE','ERR_FS_CP_SOCKET']);
const token=v=>typeof v==='string'&&(appCodes.has(v)||nodeCodes.has(v))?v:null;
const syscalls=new Set('open read write rename mkdir rmdir unlink scandir lstat stat realpath fstat fsync close copyfile chmod access readlink symlink truncate rm'.split(' '));
const types={TypeError:'TYPE_ERROR',RangeError:'RANGE_ERROR',SyntaxError:'SYNTAX_ERROR',ReferenceError:'REFERENCE_ERROR',URIError:'URI_ERROR',AggregateError:'AGGREGATE_ERROR'};
function errorCode(e){
  return token(e?.code)??token(e?.message)??(Object.hasOwn(types,e?.name)?types[e.name]:null)??'OPERATION_FAILED';
}
function diagnostic(e,operation,phase,now=Date.now()){
  // Report only a known plugin source filename and numeric line/column.
  const lines=typeof e?.stack==='string'?e.stack.split('\n').slice(1):[];
  let location=null;
  for(const line of lines){
    const m=line.match(/[\\/](controller|storage|quest-history|normalize|folder|webdav|documents|dialogs|panel|time|zip|credentials|diagnostic)\.js:(\d{1,6}):(\d{1,6})\)?\s*$/);
    if(m){location=m[1]+'.js:'+m[2]+':'+m[3];break}
  }
  const syscall=syscalls.has(e?.syscall)?e.syscall:null;
  return {operation,phase,code:errorCode(e),location,syscall,at:new Date(now).toISOString()};
}
// Browser timers are receiver-sensitive in some Electron hosts.
// Bind the receiver at the call site, not by copying a Window method.
function hostTimers(host=globalThis){
  return {set:(fn,ms)=>host.setTimeout(fn,ms),clear:handle=>host.clearTimeout(handle)};
}
module.exports={errorCode,diagnostic,hostTimers};
