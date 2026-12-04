/* Fofuxos Etapa 20.32 — Sidebar de relatórios sem item duplicado.
   Execute na raiz C:\Fofuxos-PetShop. Não modifica API, Desktop ou banco. */
const fs = require('node:fs');
const path = require('node:path');
const root = process.cwd();
const here = __dirname;
const files = {
  nav: 'web/src/constants/navigation.ts',
  side: 'web/src/components/layout/Sidebar.tsx',
  routes: 'web/src/routes/AppRoutes.tsx',
  analytics: 'web/src/pages/AnalyticsReports.tsx',
  service: 'web/src/services/analytics-reports.service.ts',
};
const payload = [
  'web/src/pages/RevenueOverview.tsx',
  'web/src/pages/ReportsRouter.tsx',
  'web/src/styles/revenue-overview-20-32.css',
];
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const stop = (message) => { console.error('INSTALAÇÃO INTERROMPIDA:', message); process.exit(1); };
if (path.basename(root).toLowerCase() !== 'fofuxos-petshop') {
  stop('Abra o PowerShell em C:\\Fofuxos-PetShop antes de executar este arquivo.');
}
for (const f of [...Object.values(files), ...payload.map((p) => path.join('PACOTE_20_32', p))]) {
  if (!fs.existsSync(path.join(root, f))) stop('Arquivo não encontrado: ' + f + '. Extraia TODO o ZIP da Etapa 20.32 na raiz do projeto.');
}
let nav = read(files.nav);
let side = read(files.side);
let routes = read(files.routes);
if (!side.includes('fx-side-reports') || !side.includes('reportGroups')) {
  stop('Não encontrei o menu de relatórios da Etapa 20.26. Não substituí seu Sidebar.tsx.');
}
if (!routes.includes('AnalyticsReports') && !routes.includes('ReportsRouter')) {
  stop('A rota AnalyticsReports não está instalada. Aplique primeiro a Etapa 20.26.');
}
if (!nav.includes('reports.view')) stop('O arquivo de navegação não possui a permissão reports.view.');

// Relatórios é um só módulo. A permissão de auditoria fica em Administração.
const reportBlock = /^  \{\r?\n    title: 'RELATÓRIOS(?: E AUDITORIA)?',[\s\S]*?^  \},\r?\n/gm;
const blocks = [...nav.matchAll(reportBlock)];
if (blocks.length !== 1 || !blocks[0][0].includes("path: '/relatorios'")) {
  stop('Não reconheci a seção de Relatórios em navigation.ts. Nenhum arquivo foi modificado.');
}
const newReportBlock = `  {
    title: 'RELATÓRIOS',
    icon: ChartNoAxesCombined,
    collapsible: true,
    items: [
      {
        label: 'Relatórios',
        path: '/relatorios',
        icon: ChartNoAxesCombined,
        permission: 'reports.view',
      },
    ],
  },\n`;
nav = nav.replace(blocks[0][0], newReportBlock);

// Em versões anteriores, Auditoria aparecia como grupo próprio ou como subitem de relatórios.
const auditBlock = /^  \{\r?\n    title: 'AUDITORIA',[\s\S]*?^  \},\r?\n/gm;
nav = nav.replace(auditBlock, '');
const adminHeader = /title: 'ADMINISTRAÇÃO',\s*icon: [^,]+,\s*collapsible: true,\s*items: \[/;
if (!adminHeader.test(nav)) stop('Não identifiquei Administração no menu. Nenhum arquivo foi modificado.');
if (!nav.includes("path: '/auditoria'")) {
  nav = nav.replace(adminHeader, (full) => `${full}\n      {
        label: 'Auditoria',
        path: '/auditoria',
        icon: ClipboardList,
        permission: 'audit.view',
      },`);
}
if (!nav.includes('ClipboardList,')) {
  nav = nav.replace("from 'lucide-react'", "from 'lucide-react'");
  stop('Import de ClipboardList não localizado em navigation.ts. Nenhum arquivo foi modificado.');
}

// A Etapa 20.26 já sabe ocultar o link genérico 'Relatórios' quando o grupo é RELATÓRIOS.
if (!side.includes("group.title === 'RELATÓRIOS'")) {
  stop('Seu Sidebar.tsx não possui a regra de remoção do item duplicado. Nenhum arquivo foi modificado.');
}
side = side.replace("get('tipo') || 'sales'", "get('tipo') || 'overview'");
if (!side.includes('Visão geral do faturamento')) {
  const marker = '{isSalesGroup && <button type="button" className="fx-side-report-group-button fx-side-report-sales"';
  if (!side.includes(marker)) stop('Não encontrei o grupo Faturamento / Vendas na sidebar. Nenhum arquivo foi modificado.');
  const entry = `{isSalesGroup && <NavLink to="/relatorios?tipo=overview"
                                    onClick={onClose} title="Indicadores gerais do faturamento"
                                    aria-current={location.pathname === '/relatorios' && activeReport === 'overview' ? 'page' : undefined}
                                    className={\`fx-side-report-link \${location.pathname === '/relatorios' && activeReport === 'overview' ? 'is-active' : ''}\`}>
                                    Visão geral do faturamento
                                  </NavLink>}
                                  `;
  side = side.replace(marker, entry + marker);
}
if (!side.includes("activeReport === 'overview') setReportSectionsOpen")) {
  const marker = 'if (currentGroup) setReportSectionsOpen';
  if (!side.includes(marker)) stop('Não consegui configurar a abertura automática de Faturamento.');
  side = side.replace(marker, "if (activeReport === 'overview') setReportSectionsOpen((prev) => ({ ...prev, ['Faturamento · Vendas']: true }))\n    " + marker);
}
if (!routes.includes("import ReportsRouter from '../pages/ReportsRouter'")) {
  const importRe = /import AnalyticsReports from ['"]\.\.\/pages\/AnalyticsReports['"];?/;
  if (!importRe.test(routes)) stop('Import de AnalyticsReports não localizado em AppRoutes.tsx.');
  routes = routes.replace(importRe, "import ReportsRouter from '../pages/ReportsRouter'");
} else {
  // Remover import legado que causaria TS6133 após a troca da rota.
  routes = routes.replace(/^import AnalyticsReports from ['"]\.\.\/pages\/AnalyticsReports['"];?\r?\n/m, '');
}
const routeRe = /(path=["']relatorios["']\s+element=\{)<AnalyticsReports\s*\/>/;
if (routeRe.test(routes)) routes = routes.replace(routeRe, '$1<ReportsRouter />');
else if (!/(path=["']relatorios["']\s+element=\{)<ReportsRouter\s*\/>/.test(routes)) {
  stop('Não reconheci a rota /relatorios para instalar a nova visão geral.');
}

// Todas as validações foram concluídas ANTES de escrever qualquer arquivo.
const stamp = new Date().toISOString().replace(/[:.]/g,'-');
const backup = path.join(root, 'BACKUPS_FOFUXOS', `relatorios-20-32-${stamp}`);
fs.mkdirSync(backup, {recursive:true});
for (const file of [...new Set([files.nav, files.side, files.routes, ...payload])]) {
  const original = path.join(root, file);
  if (fs.existsSync(original)) {
    const dest = path.join(backup, file);
    fs.mkdirSync(path.dirname(dest), {recursive:true});
    fs.copyFileSync(original, dest);
  }
}
for (const [file, content] of [[files.nav, nav], [files.side, side], [files.routes, routes]]) {
  fs.writeFileSync(path.join(root,file), content, 'utf8');
  console.log('Atualizado:',file);
}
for (const f of payload) {
  const dest = path.join(root, f);
  fs.mkdirSync(path.dirname(dest), {recursive:true});
  fs.copyFileSync(path.join(root,'PACOTE_20_32',f), dest);
  console.log('Instalado:',f);
}
console.log('\nETAPA 20.32 INSTALADA. Sidebar: Relatórios → Visão geral / Faturamento / Vendas / Caixa / Produtos / Atendimentos.');
console.log('Auditoria movida para Administração (permissão audit.view preservada).');
console.log('Backup:',backup);
console.log('Execute: cd web; npm.cmd run build; npm.cmd run dev');
