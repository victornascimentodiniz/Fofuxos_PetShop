'use strict';
// Execute no Windows x64 de desenvolvimento. Gera uma distribuição sem banco/.env/fonte.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),version='1.0.0';
function must(p){if(!fs.existsSync(p))throw new Error('Falta arquivo: '+p);return p;}
function run(exe,args,cwd,env=process.env){const r=spawnSync(exe,args,{cwd,env,stdio:'inherit',windowsHide:true});if(r.error||r.status!==0)throw new Error('Falha em '+path.basename(exe)+' (codigo '+r.status+'). Consulte a saída acima.');}
function npm(args,cwd,env=process.env){run('cmd.exe',['/d','/s','/c','npm.cmd '+args],cwd,env);}
function copy(src,dst,filter){must(src);fs.mkdirSync(path.dirname(dst),{recursive:true});fs.cpSync(src,dst,{recursive:true,filter});}
function json(p,v){fs.writeFileSync(p,JSON.stringify(v,null,2)+'\n');}
function read(p){return JSON.parse(fs.readFileSync(p,'utf8'))}
function sha(p){const h=crypto.createHash('sha256'),fd=fs.openSync(p,'r'),buffer=Buffer.alloc(1024*1024);try{let n;while((n=fs.readSync(fd,buffer,0,buffer.length,null)))h.update(buffer.subarray(0,n));}finally{fs.closeSync(fd);}return h.digest('hex');}
function bin(pkg,dir,name){const base=path.join(dir,'node_modules',pkg),p=read(path.join(base,'package.json')),rel=typeof p.bin==='string'?p.bin:p.bin[name];return must(path.join(base,rel));}
function compiled(src,dst){copy(src,dst,p=>!(/\.(map|d\.ts|tsbuildinfo)$/i.test(p)||/\.env(?:\.|$)/i.test(path.basename(p))));}
function main(){
 if(process.platform!=='win32'||process.arch!=='x64'||Number(process.versions.node.split('.')[0])!==24)throw Error('Gere no Windows x64 usando Node.js 24, igual ao ambiente de desenvolvimento.');
 const api=path.join(root,'api'),web=path.join(root,'web'),pdv=path.join(root,'pdv-desktop'),kit=path.join(root,'tools','production');
 const migration=must(path.join(api,'prisma','migrations','20270101160000_internal_supply_packages','migration.sql'));
 if(!fs.readFileSync(migration,'utf8').includes('package_volume_ml'))throw Error('Atualização de insumos não reconhecida.');
 const wrapper=must(path.join(root,'SERVICO-FOFUXOS-TESTE','FofuxosServidorLocalTeste.exe'));
 const wrapperHash='77bc980a0ad882ada588d7682ad4281fcdf4a540e6dd599e35d3a28d1f622448';
 if(sha(wrapper)!==wrapperHash)throw Error('WinSW existente não confere com o hash da versão aprovada. Não utilize outro executável.');
 const output=path.resolve(path.dirname(root),'Fofuxos-Distribuicao');fs.mkdirSync(output,{recursive:true});
 const stamp=new Date().toISOString().replace(/[^0-9]/g,'').slice(0,14);
 const workspace=fs.mkdtempSync(path.join(output,'geracao-'+stamp+'-')),bundle=path.join(workspace,'pacote'),app=path.join(bundle,'app'),stageApi=path.join(app,'api');fs.mkdirSync(stageApi,{recursive:true});
 const generationEnv={...process.env, DATABASE_URL:'postgresql://build:build@127.0.0.1:5432/fofuxos_build_only',SHADOW_DATABASE_URL:'postgresql://build:build@127.0.0.1:5432/fofuxos_build_shadow_only',NODE_ENV:'development'};
 try{
  console.log('[1/7] Instalando dependências bloqueadas da API');npm('ci --include=dev --no-audit --no-fund',api,generationEnv);
  console.log('[2/7] Gerando Prisma e compilando API (sem conectar ao banco)');run(process.execPath,[bin('prisma',api,'prisma'),'generate','--config','prisma7.config.ts'],api,generationEnv);run(process.execPath,[bin('@nestjs/cli',api,'nest'),'build'],api,generationEnv);must(path.join(api,'dist','main.js'));
  console.log('[3/7] Compilando gerencial Web');npm('ci --include=dev --no-audit --no-fund',web,generationEnv);npm('run build',web,{...generationEnv,VITE_API_URL:'http://localhost:3001/api',NODE_ENV:'production'});
  console.log('[4/7] Compilando PDV e instalador Windows');npm('ci --include=dev --no-audit --no-fund',pdv,generationEnv);npm('run build',pdv,{...generationEnv,NODE_ENV:'production'});const pdvOutput=path.join(workspace,'pdv-output');
  run(process.execPath,[bin('electron-builder',pdv,'electron-builder'),'--win','nsis','--x64','--config.directories.output='+pdvOutput,'--config.extraMetadata.version='+version],pdv,{...generationEnv,CSC_IDENTITY_AUTO_DISCOVERY:'false'});
  const exes=fs.readdirSync(pdvOutput).filter(f=>/\.exe$/i.test(f)&&!/uninstall/i.test(f));if(exes.length!==1)throw Error('Instalador PDV não identificado de forma única: '+exes.length);copy(path.join(pdvOutput,exes[0]),path.join(bundle,'FOFUXOS-PDV-INSTALADOR.exe'));
  console.log('[5/7] Criando runtime isolado de produção');
  copy(process.execPath,path.join(app,'runtime','node.exe'));
  for(const f of ['LICENSE','LICENSE.txt'])if(fs.existsSync(path.join(path.dirname(process.execPath),f)))copy(path.join(path.dirname(process.execPath),f),path.join(app,'runtime',f));
  compiled(path.join(api,'dist'),path.join(stageApi,'dist'));
  compiled(path.join(web,'dist'),path.join(app,'web','dist'));
  copy(path.join(api,'prisma','migrations'),path.join(stageApi,'prisma','migrations'));copy(path.join(api,'prisma','schema.prisma'),path.join(stageApi,'prisma','schema.prisma'));copy(path.join(api,'prisma7.config.ts'),path.join(stageApi,'prisma7.config.ts'));
  const packageData=read(path.join(api,'package.json')),lock=read(path.join(api,'package-lock.json'));
  const runtime={name:'fofuxos-api-runtime',version,private:true,dependencies:{...packageData.dependencies,prisma:packageData.devDependencies.prisma}};
  json(path.join(stageApi,'package.json'),runtime);json(path.join(stageApi,'package-lock.json'),lock);
  // Keep versions locked; resolve dependency classification after moving Prisma CLI to runtime.
  const stageEnv={...generationEnv,NODE_ENV:'production'};
  npm('install --package-lock-only --omit=dev --ignore-scripts --no-audit --no-fund',stageApi,stageEnv);
  npm('ci --omit=dev --no-audit --no-fund',stageApi,stageEnv);
  const runtimeLock=read(path.join(stageApi,'package-lock.json'));
  for(const [name,meta] of Object.entries(runtimeLock.packages||{})){const prior=lock.packages?.[name];if(name&&prior?.version&&meta?.version&&prior.version!==meta.version)throw Error('Dependência de runtime saiu do lock original: '+name);}
  const ts=require(path.join(api,'node_modules','typescript'));const boot=path.join(stageApi,'bootstrap');fs.mkdirSync(boot,{recursive:true});
  for(const name of ['create-admin','seed-permissions']){
   let source=fs.readFileSync(must(path.join(api,'scripts',name+'.ts')),'utf8').replaceAll('../src/','../dist/');
   let output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true},fileName:name+'.ts'}).outputText;
   fs.writeFileSync(path.join(boot,name+'.cjs'),output);
  }
  for(const f of ['setup-db.cjs','verify-db.cjs'])copy(path.join(kit,f),path.join(boot,f));
  for(const f of ['server.cjs','safe-log.cjs'])copy(path.join(kit,f),path.join(app,'tools','production',f));
  copy(wrapper,path.join(app,'service','FofuxosServidor.exe'));
  for(const f of ['diagnostico.ps1','backup.ps1'])copy(path.join(kit,f),path.join(app,'tools','production',f));
  for(const f of ['INSTALAR-FOFUXOS.cmd','instalar.ps1','LEIA-ME.txt'])copy(path.join(kit,f),path.join(bundle,f));
  console.log('[6/7] Verificando arquivos e runtime');
  const files=['app/runtime/node.exe','app/api/dist/main.js','app/web/dist/index.html','app/service/FofuxosServidor.exe','FOFUXOS-PDV-INSTALADOR.exe','instalar.ps1'];
  const hashes=Object.fromEntries(files.map(f=>[f,sha(path.join(bundle,f))]));
  json(path.join(bundle,'release.json'),{product:'Fofuxos Gestão',version,builtAt:new Date().toISOString(),node:process.version,architecture:'win-x64',hashes});
  copy(path.join(bundle,'release.json'),path.join(app,'release.json'));
  if(fs.existsSync(path.join(stageApi,'.env')))throw Error('Um arquivo .env foi encontrado no pacote. Geração interrompida.');
  run(path.join(app,'runtime','node.exe'),['-e',"require('argon2');require('pg');require('@prisma/adapter-pg');console.log('Runtime API OK')"],stageApi,stageEnv);
  console.log('[7/7] Gerando ZIP de instalação');
  const zip=path.join(output,'Fofuxos-Gestao-'+version+'-'+stamp+'.zip');
  run('tar.exe',['-a','-cf',zip,'-C',bundle,'.'],workspace);
  const digest=sha(zip);fs.writeFileSync(zip+'.sha256',digest+'  '+path.basename(zip)+'\n');
  console.log('\nPacote pronto: '+zip+'\nSHA256: '+digest+'\nCopie apenas o ZIP e o SHA256 para o notebook.');
  fs.rmSync(workspace,{recursive:true,force:true});
 }catch(e){console.error('Geração interrompida; arquivos de trabalho mantidos em: '+workspace);throw e;}
}
try{main()}catch(e){console.error('ERRO: '+e.message);process.exitCode=1;}
