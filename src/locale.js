'use strict';
const strings={'zh-CN':require('../i18n/zh-CN.json'),'zh-TW':require('../i18n/zh-TW.json'),'en-US':require('../i18n/en-US.json'),'ja-JP':require('../i18n/ja-JP.json')};
function resolveLocale(value){
 const l=String(value??'').replace(/_/g,'-').toLowerCase();
 if(l==='zh'||l.startsWith('zh-'))return /(?:^|-)hant(?:-|$)|(?:^|-)(tw|hk|mo)(?:-|$)/.test(l)?'zh-TW':'zh-CN';
 if(l==='ja'||l.startsWith('ja-'))return 'ja-JP';
 return 'en-US';
}
function hostI18n(){try{const m=require('views/env-parts/i18next');return m.default??m}catch{return null}}
function getLocale(i18n=hostI18n()){return resolveLocale(i18n?.language??i18n?.resolvedLanguage)}
module.exports={strings,resolveLocale,hostI18n,getLocale};
