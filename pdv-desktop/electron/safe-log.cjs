'use strict';
const fs=require('node:fs'),path=require('node:path');
const token=(v,max=100)=>typeof v==='string'&&v.length<=max&&/^[a-zA-Z0-9_:./-]+$/.test(v)?v:undefined;
const ref=v=>typeof v==='string'&&/^[0-9a-f-]{36}$/i.test(v)?v:undefined;
const frame=v=>typeof v==='string'&&/^(?:assets|dist|src|electron|node_modules)\/[a-zA-Z0-9_@./-]+\.(?:[cm]?js|tsx?):\d+:\d+$/.test(v)&&v.length<=240?v:undefined;
const code=v=>token(v,50);
function errorInfo(err){
 const frames=typeof err?.stack==='string'?err.stack.split('\n').slice(1).map(x=>{
  const m=x.replace(/\\/g,'/').match(/\/(dist|src|electron|node_modules)\/([a-zA-Z0-9_@./-]+\.(?:[cm]?js|tsx?)):(\d+):(\d+)/);
  return m?frame(m[1]+'/'+m[2]+':'+m[3]+':'+m[4]):undefined;
 }).filter(Boolean).slice(0,10):[];
 return {errorType:code(err?.name)||'Error',code:code(err?.code),frames};
}
function makeLog(dir,name,version){
 const file=path.join(dir,name+'.jsonl');
 return (event,fields={})=>{
  try{
   fs.mkdirSync(dir,{recursive:true});
   if(fs.existsSync(file)&&fs.statSync(file).size>=2*1024*1024){
    if(fs.existsSync(file+'.4'))fs.unlinkSync(file+'.4');
    for(let n=3;n>=1;n--)if(fs.existsSync(file+'.'+n))fs.renameSync(file+'.'+n,file+'.'+(n+1));
    fs.renameSync(file,file+'.1');
   }
   fs.appendFileSync(file,JSON.stringify({time:new Date().toISOString(),app:name,version,event,...fields})+'\n',{mode:0o600});
  }catch{console.error('[Fofuxos] Falha ao gravar diagnóstico.');}
 };
}
function sanitizeClient(payload){
 if(!payload||typeof payload!=='object')return null;
 const allowed=['window_error','promise_rejection','react_error','api_network','renderer_error'];
 if(!allowed.includes(payload.kind))return null;
 return {kind:payload.kind,ref:ref(payload.ref),frame:frame(payload.frame),errorType:code(payload.errorType),screen:token(payload.screen,50)};
}
module.exports={makeLog,errorInfo,sanitizeClient,ref,code};
