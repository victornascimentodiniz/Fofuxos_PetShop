'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomBytes}=require('node:crypto');
const {Client}=require('pg');
const api=path.resolve(__dirname,'..');
async function main(){
 const port=Number(process.env.FOFUXOS_PG_PORT||5432),user=process.env.FOFUXOS_PG_ADMIN,password=process.env.FOFUXOS_PG_PASSWORD;
 if(!Number.isInteger(port)||port<1||port>65535||!user||!password)throw Error('MissingSetup');
 const suffix=randomBytes(5).toString('hex'), db='fofuxos_gestao_'+suffix,role='fofuxos_app_'+suffix,secret=randomBytes(32).toString('hex');
 const env=path.join(api,'.env');
 if(fs.existsSync(env))throw Error('ExistingConfig');
 const client=new Client({host:'127.0.0.1',port,user,password,database:'postgres',connectionTimeoutMillis:8000});
 try{
  await client.connect();
  // All generated identifiers/password consist solely of safe ASCII characters.
  await client.query("CREATE ROLE "+role+" LOGIN PASSWORD '"+secret+"' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION");
  await client.query('CREATE DATABASE '+db+' OWNER '+role);
  const url='postgresql://'+role+':'+secret+'@127.0.0.1:'+port+'/'+db+'?schema=public';
  fs.writeFileSync(env,'DATABASE_URL='+url+'\nSHADOW_DATABASE_URL=postgresql://'+role+':'+secret+'@127.0.0.1:'+port+'/'+db+'_shadow?schema=public\nPORT=3001\nFRONTEND_URL=http://localhost:5173\nNODE_ENV=production\nFOFUXOS_LOCAL_HTTP=1\n',{flag:'wx',mode:0o600});
  console.log('Banco separado criado: '+db);
 }finally{await client.end().catch(()=>{});}
}
main().catch(e=>{console.error('Falha na criação do banco. Código: '+(/^[A-Z0-9]{5}$/.test(e?.code||'')?e.code:'DB_SETUP'));process.exitCode=1;});
