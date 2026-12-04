/* Fofuxos Gestão — Etapa 20.31: separar Contas a Pagar e Contas a Receber.
 * Apenas Web. Não executa migrations, não altera API, banco ou PDV Desktop.
 * Executar em C:\Fofuxos-PetShop após extrair o ZIP inteiro.
 */
const fs = require('node:fs');
const path = require('node:path');

const root = process.cwd();
const source = __dirname;
const pack = 'PACOTE_20_31';
const routesPath = 'web/src/routes/AppRoutes.tsx';
const navPath = 'web/src/constants/navigation.ts';
const newFiles = [
  'web/src/pages/FinanceAccounts.tsx',
  'web/src/styles/finance-accounts-20-31.css',
];
const fail = message => { console.error('ERRO: ' + message); process.exit(1); };
const fromRoot = file => path.join(root, file);
const fromPack = file => path.join(source, pack, file);
if (!fs.existsSync(fromRoot(routesPath)) || !fs.existsSync(fromRoot(navPath))) {
  fail('Execute na pasta principal C:\\Fofuxos-PetShop, com a pasta web/src presente.');
}
for (const file of newFiles) if (!fs.existsSync(fromPack(file))) {
  fail('Não encontrei ' + fromPack(file) + '. Extraia todo o ZIP na raiz do projeto.');
}
if (!fs.existsSync(fromRoot('web/src/pages/Finance.tsx')) || !fs.existsSync(fromRoot('web/src/services/finance.service.ts'))) {
  fail('Esta atualização exige a versão do Fofuxos com módulo financeiro existente. Não fiz alterações.');
}

const originalRoutes = fs.readFileSync(fromRoot(routesPath), 'utf8');
const originalNav = fs.readFileSync(fromRoot(navPath), 'utf8');
let routes = originalRoutes;
let nav = originalNav;

// IMPORT: inserido ao lado da página Finance existente, sem substituí-la.
const importAnchor = /import\s+Finance\s+from\s+['"]\.\.\/pages\/Finance['"];?/;
if (!routes.includes("from '../pages/FinanceAccounts'") && !routes.includes('from "../pages/FinanceAccounts"')) {
  if (!importAnchor.test(routes)) fail('Não encontrei o import da tela Finance em AppRoutes.tsx. Nada foi modificado.');
  routes = routes.replace(importAnchor, match => match + "\nimport { AccountsPayable, AccountsReceivable } from '../pages/FinanceAccounts'");
}

// ROTAS: reaproveitam o mesmo ProtectedRoute finance.view da página existente.
const financeRoute = /<Route\s+path=["']financeiro["']\s+element=\{<Finance\s*\/>\}\s*\/>/;
if (!routes.includes('path="financeiro/receber"') && !routes.includes("path='financeiro/receber'")) {
  if (!financeRoute.test(routes)) fail('A rota /financeiro está diferente do modelo esperado. Não fiz alterações.');
  routes = routes.replace(financeRoute, match => match + '\n              <Route path="financeiro/receber" element={<AccountsReceivable />} />\n              <Route path="financeiro/pagar" element={<AccountsPayable />} />');
}

// Em versões que montam placeholders para rotas desconhecidas, previne colisão.
if (!routes.includes("'/financeiro/receber'") && !routes.includes('"/financeiro/receber"')) {
  const implementedAnchor = /(["']\/financeiro["']\s*,)/;
  if (!implementedAnchor.test(routes)) fail('Não encontrei /financeiro no conjunto de rotas implementadas. Nada foi modificado.');
  routes = routes.replace(implementedAnchor, match => `${match}\n    '/financeiro/receber',\n    '/financeiro/pagar',`);
}

// SIDEBAR: preserva o item Financeiro, acrescenta os dois links do mesmo grupo.
if (!nav.includes("path: '/financeiro/receber'") && !nav.includes('path: "/financeiro/receber"')) {
  const financeGroup = /(title:\s*['"]FINANCEIRO['"][\s\S]*?items:\s*\[)([\s\S]*?)(\r?\n\s*\],)/;
  const match = nav.match(financeGroup);
  if (!match || !/path:\s*['"]\/financeiro['"]/.test(match[2])) {
    fail('Não encontrei o grupo FINANCEIRO na sidebar. Nada foi modificado.');
  }
  const added = `
      {
        label: 'Contas a receber',
        path: '/financeiro/receber',
        icon: Wallet,
        permission: 'finance.view',
      },
      {
        label: 'Contas a pagar',
        path: '/financeiro/pagar',
        icon: Wallet,
        permission: 'finance.view',
      },`;
  nav = nav.replace(financeGroup, (_whole, prefix, body, suffix) => prefix + body + added + suffix);
}

const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const backup = fromRoot(path.join('BACKUPS_FOFUXOS', `financeiro-telas-20-31-${timestamp}`));
// Etapa inteiramente validada acima. Agora salva cópias dos arquivos existentes.
const toBackup = [routesPath, navPath, ...newFiles];
for (const file of toBackup) {
  const target = fromRoot(file);
  if (fs.existsSync(target)) {
    const dest = path.join(backup, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(target, dest);
  }
}
const changes = [];
if (routes !== originalRoutes) { fs.writeFileSync(fromRoot(routesPath), routes, 'utf8'); changes.push(routesPath); }
if (nav !== originalNav) { fs.writeFileSync(fromRoot(navPath), nav, 'utf8'); changes.push(navPath); }
for (const file of newFiles) {
  fs.mkdirSync(path.dirname(fromRoot(file)), {recursive:true});
  fs.copyFileSync(fromPack(file), fromRoot(file));
  changes.push(file);
}
console.log('\nEtapa 20.31 instalada: Contas a Receber e Contas a Pagar separadas.');
for (const file of changes) console.log('  OK:', file);
console.log('Backup dos arquivos existentes:', backup);
console.log('Nenhuma migration; API e PDV Desktop preservados.');
console.log('Teste: cd web; npm.cmd run build; npm.cmd run dev');
console.log('URLs: /financeiro/receber e /financeiro/pagar');
