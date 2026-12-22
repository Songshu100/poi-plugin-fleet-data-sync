'use strict';
const path=require('node:path'),os=require('node:os');
const {Controller}=require('./src/controller');
let controller=null;
function defaultRoot(){
  // Poi exposes APPDATA_PATH via its host environment. Fallback uses OS conventions.
  const p=(typeof window!=='undefined'&&window.APPDATA_PATH)||global.APPDATA_PATH;
  const home=process.platform==='win32'?path.join(process.env.APPDATA||os.homedir(),'poi'):process.platform==='darwin'?path.join(os.homedir(),'Library','Application Support','poi'):path.join(process.env.XDG_CONFIG_HOME||path.join(os.homedir(),'.config'),'poi');
  return path.join(typeof p==='string'&&path.isAbsolute(p)?p:home,'fleet-data-sync');
}
function getStore(){
  try{const m=require('views/create-store');if(m.store?.getState&&m.store?.subscribe)return m.store;if(m.default?.getState&&m.default?.subscribe)return m.default}catch{}
  throw Error('POI_STORE_UNAVAILABLE');
}
let startupError=null;
function pluginDidLoad(){
  if(controller)return;
  startupError=null;
  try{controller=new Controller({store:getStore(),eventTarget:window,root:defaultRoot(),poiVersion:window.POI_VERSION??'unknown'});controller.start().catch(()=>{})}
  catch{startupError='POI_STORE_UNAVAILABLE'}
}
function pluginWillUnload(){const old=controller;controller=null;old?.stop().catch(()=>{})}
// Stable component identity across Poi renders.
let Component;
function reactClass(props){
  const React=require('react');
  if(!Component)Component=require('./src/panel').createPanel(React);
  return React.createElement(Component,{...props,getController:()=>controller,getError:()=>startupError});
}
module.exports={pluginDidLoad,pluginWillUnload,reactClass,settingClass:reactClass};
