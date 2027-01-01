'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{spawn}=require('node:child_process');
const {makeLog,sanitizeClient,errorInfo}=require('./safe-log.cjs');
const root=path.resolve(__dirname,'../..'),apiDir=path.join(root,'api'),webDir=path.join(root,'web','dist');
const logDir=process.env.FOFUXOS_LOG_DIR||path.join(root,'logs');
const version=process.env.FOFUXOS_VERSION||'1.0.0';
const log=makeLog(logDir,'servidor',version);
let child,server,stopping=false;
const allowedOrigins=new Set(['http://localhost:5173','http://127.0.0.1:5173']);
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.ico':'image/x-icon','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.gif':'image/gif','.pdf':'application/pdf'};
function shutdown(code=0){
 if(stopping)return;stopping=true;log('server_stop',{code});server?.close();
 if(child&&child.exitCode===null)child.kill();
 setTimeout(()=>process.exit(code),900).unref();
}
process.on('uncaughtExceptionMonitor',error=>log('fatal',errorInfo(error)));
process.on('SIGINT',()=>shutdown(0));process.on('SIGTERM',()=>shutdown(0));
let received=0,windowStart=Date.now();
function diagnostic(req,res){
 if(req.method!=='POST'||!allowedOrigins.has(req.headers.origin)||!String(req.headers['content-type']).startsWith('application/json')){res.writeHead(403);res.end();return;}
 if(Date.now()-windowStart>60000){received=0;windowStart=Date.now();}
 if(++received>60){res.writeHead(429);res.end();return;}
 let size=0,data='';
 req.on('data',b=>{size+=b.length;if(size>4096){req.destroy();return;}data+=b.toString('utf8');});
 req.on('end',()=>{try{let e=sanitizeClient(JSON.parse(data));if(!e)throw Error();log('web_diagnostic',e);res.writeHead(204);}catch{res.writeHead(400);}res.end();});
}
function handler(req,res){
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','no-referrer');
 let url,p;
 try{url=new URL(req.url,'http://localhost');p=decodeURIComponent(url.pathname);}catch{res.writeHead(400);res.end();return;}
 if(p==='/__fofuxos/diagnostics'){diagnostic(req,res);return;}
 if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);res.end();return;}
 if(p.indexOf('\\')>=0||p.includes('\0')||/(^|\/)\./.test(p)){res.writeHead(403);res.end();return;}
 if(p==='/__fofuxos/health'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:JSON.stringify({status:'online',version}));return;}
 if(p==='/api'||p.startsWith('/api/')){res.writeHead(404);res.end();return;}
 const rel=p.replace(/^\/+/, '')||'index.html';let file=path.resolve(webDir,rel);
 if(file!==webDir&&!file.startsWith(webDir+path.sep)){res.writeHead(403);res.end();return;}
 try{if(fs.statSync(file).isDirectory())file=path.join(file,'index.html');}
 catch{if(path.extname(rel)||p.startsWith('/assets/')){res.writeHead(404);res.end();return;}file=path.join(webDir,'index.html');}
 try{const st=fs.statSync(file);if(!st.isFile())throw Error();
  res.writeHead(200,{'Content-Type':mime[path.extname(file).toLowerCase()]||'application/octet-stream','Content-Length':st.size,'Cache-Control':path.basename(file)==='index.html'?'no-store':'public,max-age=3600'});
  if(req.method==='HEAD')res.end();else fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
 }catch{res.writeHead(404);res.end();}
}
for(const f of [path.join(apiDir,'dist','main.js'),path.join(apiDir,'.env'),path.join(webDir,'index.html')])if(!fs.existsSync(f)){log('missing_runtime_file',{file:path.basename(f)});process.exit(1);}
server=http.createServer(handler);
server.on('error',e=>{log('web_start_error',errorInfo(e));shutdown(1);});
server.listen(5173,'127.0.0.1',()=>{
 log('web_ready',{port:5173});
 const envFile=path.join(apiDir,'.env');
 const values=require(path.join(apiDir,'node_modules','dotenv')).parse(fs.readFileSync(envFile));
 if(!/^postgresql:\/\/fofuxos_app_[0-9a-f]{10}:[0-9a-f]{64}@127\.0\.0\.1:\d+\/fofuxos_gestao_[0-9a-f]{10}\?schema=public$/.test(values.DATABASE_URL||'')){
   log('invalid_database_config');shutdown(1);return;
 }
 // API writes structured logs. Do not capture arbitrary process output from libraries.
 child=spawn(process.execPath,[path.join(apiDir,'dist','main.js')],{cwd:apiDir,stdio:'ignore',windowsHide:true,env:{...process.env,DATABASE_URL:values.DATABASE_URL,SHADOW_DATABASE_URL:values.SHADOW_DATABASE_URL,PORT:'3001',FRONTEND_URL:'http://localhost:5173',NODE_ENV:'production',FOFUXOS_VERSION:version,FOFUXOS_LOG_DIR:logDir,FOFUXOS_LOCAL_HTTP:'1'}});
 child.on('error',e=>{log('api_spawn_error',errorInfo(e));shutdown(1);});
 child.on('exit',(code,signal)=>{if(!stopping){log('api_exit',{code,signal});shutdown(1);}});
});
