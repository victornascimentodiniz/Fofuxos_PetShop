'use strict';
require('dotenv/config');
const {Client}=require('pg');
async function main(){
 const c=new Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:5000});
 try{
  await c.connect();
  const r=await c.query('SELECT (SELECT count(*) FROM "customers")::int AS customers,(SELECT count(*) FROM "pets")::int AS pets,(SELECT count(*) FROM "sales")::int AS sales,(SELECT count(*) FROM "purchases")::int AS purchases,(SELECT count(*) FROM "cash_sessions")::int AS cash,(SELECT count(*) FROM "bath_visits")::int AS baths,(SELECT count(*) FROM "users")::int AS users');
  const v=r.rows[0];
  if(v.customers||v.pets||v.sales||v.purchases||v.cash||v.baths||v.users!==1)throw Error('UnexpectedSeed');
  console.log('Banco sem clientes, pets, vendas e compras; administrador inicial conferido.');
 }finally{await c.end().catch(()=>{});}
}
main().catch(e=>{console.error('Verificação da base inicial falhou. Código: '+(/^[A-Z0-9]{5}$/.test(e?.code||'')?e.code:'DB_VERIFY'));process.exitCode=1;});
