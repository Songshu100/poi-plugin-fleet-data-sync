'use strict';
function safeStorage(){
 for(const get of [()=>require('@electron/remote').safeStorage,()=>require('electron').remote?.safeStorage,()=>require('electron').safeStorage]){
  try{const s=get();if(s?.isEncryptionAvailable()&&typeof s.encryptString==='function'&&typeof s.decryptString==='function'&&(process.platform!=='linux'||(typeof s.getSelectedStorageBackend==='function'&&['kwallet','kwallet5','kwallet6','gnome_libsecret'].includes(s.getSelectedStorageBackend()))))return s}catch{}
 }
 return null;
}
function createVault(){
 return {available:()=>!!safeStorage(),seal(value){const s=safeStorage();if(!s)throw Error('DAV_SECURE_STORAGE_UNAVAILABLE');return Buffer.from(s.encryptString(value)).toString('base64')},open(value){const s=safeStorage();if(!s)throw Error('DAV_SECURE_STORAGE_UNAVAILABLE');return s.decryptString(Buffer.from(value,'base64'))}};
}
module.exports={createVault};
