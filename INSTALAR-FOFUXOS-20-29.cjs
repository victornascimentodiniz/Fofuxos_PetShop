/* FOFUXOS GESTAO - instalador Etapa 20.29.
 * Execute na raiz C:\Fofuxos-PetShop: node .\INSTALAR-FOFUXOS-20-29.cjs
 * Faz backup completo dos arquivos substituidos, sem mexer nas credenciais.
 * NÃO executa migration nem apaga dados.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = process.cwd();
const sourceRoot = path.join(root, 'PACOTE_20_29');
const files = [
  "api/prisma/migrations/20261203010000_bath_cash_session_and_fulfillment/migration.sql",
  "api/prisma/schema.prisma",
  "api/src/auth/auth.service.ts",
  "api/src/bath/bath-delivery.service.ts",
  "api/src/bath/bath.controller.ts",
  "api/src/bath/bath.service.ts",
  "api/src/pos/cash.controller.ts",
  "api/src/pos/cash.service.ts",
  "api/src/pos/sales.service.ts",
  "pdv-desktop/electron/main.cjs",
  "pdv-desktop/src/App.tsx",
  "pdv-desktop/src/BathBoard.tsx",
  "pdv-desktop/src/CashControl.tsx",
  "pdv-desktop/src/DeliveriesBoard.tsx",
  "pdv-desktop/src/api.ts",
  "pdv-desktop/src/style.css",
  "web/src/pages/Profiles.tsx",
  "web/src/pages/Users.tsx",
  "web/src/styles/fofuxos-permissions-20-29.css"
];
const cssImport = "import './styles/fofuxos-permissions-20-29.css'";
const mainRel = 'web/src/main.tsx';
function abort(message) { console.error('\nERRO: ' + message); process.exit(1); }
function mustExist(file) { if (!fs.existsSync(file)) abort(`Não encontrei ${file}. Confira se extraiu o ZIP na pasta C:\\Fofuxos-PetShop.`); }
for (const rel of files) mustExist(path.join(sourceRoot, rel));
for (const rel of files) {
 if (!rel.startsWith('api/prisma/migrations/') && rel !== 'web/src/styles/fofuxos-permissions-20-29.css') mustExist(path.join(root, rel));
}
mustExist(path.join(root, mainRel));
const preflight = [
 ['api/src/bath/bath.service.ts','configureBays'],
 ['api/src/pos/cash.service.ts','currentReport'],
 ['pdv-desktop/src/App.tsx','stitch-login-screen'],
 ['pdv-desktop/src/BathBoard.tsx','saveBaySettings'],
 ['pdv-desktop/src/DeliveriesBoard.tsx','delivery-order'],
 ['web/src/pages/Profiles.tsx','managementService'],
];
for (const [rel, marker] of preflight) {
 const old = fs.readFileSync(path.join(root, rel), 'utf8');
 if (!old.includes(marker)) abort(`A versão de ${rel} não corresponde à base prevista (faltando ${marker}). Não substituí nada. Me envie esse arquivo para adaptar a atualização.`);
}
const stamp = new Date().toISOString().replace(/[:.]/g,'-');
const backupRoot = path.join(root, 'BACKUPS_FOFUXOS', 'etapa-20-29-' + stamp);
fs.mkdirSync(backupRoot, {recursive:true});
function backup(rel) {
 const dst=path.join(root,rel); if(!fs.existsSync(dst))return;
 const target=path.join(backupRoot,rel); fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(dst,target);
}
// Faz TODOS os backups antes de substituir o primeiro arquivo.
for (const rel of [...files,mainRel]) backup(rel);
let copied=0;
for(const rel of files){
 const src=path.join(sourceRoot,rel),dst=path.join(root,rel);
 fs.mkdirSync(path.dirname(dst),{recursive:true});fs.copyFileSync(src,dst);copied++;
}
const main=path.join(root,mainRel);
const old=fs.readFileSync(main,'utf8');
if(!old.includes(cssImport)) {
 const lines=old.split(/\r?\n/);
 let lastCss=-1;
 for(let i=0;i<lines.length;i++) if(/^\s*import\s+['"][^'"]*\.css['"]\s*;?\s*$/.test(lines[i])) lastCss=i;
 if(lastCss>=0) lines.splice(lastCss+1,0,cssImport);
 else lines.unshift(cssImport);
 fs.writeFileSync(main,lines.join('\n'),'utf8');
}
console.log(`\nEtapa 20.29 instalada: ${copied} arquivos copiados.`);
console.log(`Backup antes das alterações: ${backupRoot}`);
console.log('IMPORTANTE: a alteração do Prisma NÃO foi aplicada ao banco automaticamente.');
console.log('Faça backup do PostgreSQL e valide o schema antes de rodar migrate deploy.');
console.log('Leia LEIA-ME-20-29.txt e compile API, Desktop e Web.');
