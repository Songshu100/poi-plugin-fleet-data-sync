'use strict';
const path=require('node:path');

// Poi already supplies the Electron remote bridge used by the directory picker.
// Avoid introducing a dependency or changing the host's IPC/security settings.
function hostDialog(){
 for(const load of [()=>require('@electron/remote'),()=>require('electron').remote]){
  try{
   const remote=load(),dialog=remote?.dialog;
   if(!dialog)continue;
   let parent=null;try{parent=remote.getCurrentWindow?.()??null}catch{}
   return {dialog,parent};
  }catch{}
 }
 return {dialog:null,parent:null};
}
async function pickFolder({dialog,parent}=hostDialog()){
 if(typeof dialog?.showOpenDialog!=='function')throw Error('DIRECTORY_PICKER_UNAVAILABLE');
 const options={properties:['openDirectory','createDirectory']};
 const r=await (parent?dialog.showOpenDialog(parent,options):dialog.showOpenDialog(options));
 return r.canceled?null:r.filePaths[0]??null;
}
async function pickExportPath({zip,snapshotId,title,lastDirectory}, {dialog,parent}=hostDialog()){
 if(typeof dialog?.showSaveDialog!=='function')throw Error('SAVE_DIALOG_UNAVAILABLE');
 const extension=zip?'zip':'json',filename=snapshotId+'.'+extension;
 const options={title,defaultPath:lastDirectory?path.join(lastDirectory,filename):filename,
  filters:[{name:zip?'ZIP':'JSON',extensions:[extension]}]};
 // Windows and macOS provide native overwrite confirmation. Request it on Linux too.
 if(process.platform==='linux')options.properties=['showOverwriteConfirmation'];
 const r=await (parent?dialog.showSaveDialog(parent,options):dialog.showSaveDialog(options));
 if(r?.canceled)return null;
 if(typeof r?.filePath!=='string'||!path.isAbsolute(r.filePath))throw Error('INVALID_EXPORT_PATH');
 if(path.extname(r.filePath).toLowerCase()!=='.'+extension)throw Error('EXPORT_EXTENSION_MISMATCH');
 return r.filePath;
}
module.exports={hostDialog,pickFolder,pickExportPath};
