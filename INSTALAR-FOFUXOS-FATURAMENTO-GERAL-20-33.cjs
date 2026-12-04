/**
 * Fofuxos Gestão — Etapa 20.33. Patch conservador: não cria migrations,
 * não altera o PDV Desktop e faz backup antes de escrever.
 * Executar na raiz do projeto: node .\INSTALAR-FOFUXOS-FATURAMENTO-GERAL-20-33.cjs
 */
'use strict'
const fs = require('node:fs')
const path = require('node:path')

const root = process.cwd()
const packageDir = path.join(root, 'PACOTE_20_33')
const required = [
  'web/src/pages/RevenueOverview.tsx',
  'web/src/pages/ReportsRouter.tsx',
  'web/src/services/api.ts',
  'web/src/services/analytics-reports.service.ts',
  'web/src/styles/revenue-overview-20-32.css',
  'api/src/finance/finance.service.ts',
  'api/src/finance/finance.controller.ts',
]
const payload = [
  'web/src/pages/RevenueOverview.tsx',
  'web/src/services/finance-general-report.service.ts',
  'web/src/styles/revenue-general-20-33.css',
]
const methodFile = 'api/patches/finance-general-report-method.ts.part'
const stop = (msg) => { console.error('\nINSTALAÇÃO CANCELADA: ' + msg); process.exit(1) }
const absolute = (relative) => path.join(root, relative)
const packagePath = (relative) => path.join(packageDir, relative)
const read = (relative) => fs.readFileSync(absolute(relative), 'utf8')

if (path.basename(root).toLowerCase() !== 'fofuxos-petshop') {
  stop('Execute na pasta raiz C:\\Fofuxos-PetShop.')
}
for (const relative of required) {
  if (!fs.existsSync(absolute(relative))) stop(`Arquivo necessário não encontrado: ${relative}. Confirme a Etapa 20.32.`)
}
for (const relative of [...payload, methodFile]) {
  if (!fs.existsSync(packagePath(relative))) stop(`Arquivo do pacote não encontrado: PACOTE_20_33/${relative}. Extraia o ZIP inteiro.`)
}

const servicePath = 'api/src/finance/finance.service.ts'
const controllerPath = 'api/src/finance/finance.controller.ts'
const serviceOriginal = read(servicePath)
const controllerOriginal = read(controllerPath)
if (!serviceOriginal.includes("from '../generated/prisma/client'")) {
  stop('A versão de finance.service.ts não corresponde à estrutura da Etapa 20.31; nada foi alterado.')
}
if (!controllerOriginal.includes("@Controller('finance')") || !controllerOriginal.includes("@UseGuards(AuthGuard, PermissionsGuard)")) {
  stop('O controller financeiro não possui os guards esperados; nada foi alterado.')
}
if (!serviceOriginal.includes('FOFUXOS-20.33: Faturamento Geral') && !/async\s+summary\s*\(/.test(serviceOriginal)) {
  stop('Não localizei o método summary() em finance.service.ts; nada foi alterado.')
}
if (!controllerOriginal.includes("@Get('general-report')") && !controllerOriginal.includes("@Get('summary')")) {
  stop('Não localizei a rota summary no controller financeiro; nada foi alterado.')
}
let serviceUpdated = serviceOriginal
let controllerUpdated = controllerOriginal
if (!serviceOriginal.includes('FOFUXOS-20.33: Faturamento Geral')) {
  const method = fs.readFileSync(packagePath(methodFile), 'utf8')
  serviceUpdated = serviceUpdated.replace(/(\s+async\s+summary\s*\()/, '\n' + method + '$1')
}
if (!controllerOriginal.includes("@Get('general-report')")) {
  controllerUpdated = controllerUpdated.replace(/(\s+@Get\('summary'\))/, `
  // FOFUXOS-20.33: exige permissões de relatórios E de financeiro.
  @Get('general-report')
  @RequirePermissions('reports.view', 'finance.view')
  generalReport(@Query('start') start?: string, @Query('end') end?: string) {
    return this.service.generalReport(start, end);
  }
$1`)
}
if (!serviceUpdated.includes('async generalReport(') || !controllerUpdated.includes("@Get('general-report')")) {
  stop('Não foi possível preparar as alterações de API; nenhum arquivo foi alterado.')
}
if (!read('web/src/pages/ReportsRouter.tsx').includes('RevenueOverview')) {
  stop('A rota /relatorios não aponta para RevenueOverview. A Etapa 20.32 precisa estar instalada.')
}

const edits = [
  [servicePath, serviceUpdated],
  [controllerPath, controllerUpdated],
  ...payload.map((relative) => [relative, fs.readFileSync(packagePath(relative))]),
]
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const backupDir = absolute(path.join('BACKUPS_FOFUXOS', `faturamento-geral-20-33-${stamp}`))
fs.mkdirSync(backupDir, {recursive:true})
for (const [relative] of edits) {
  const existing = absolute(relative)
  if (fs.existsSync(existing)) {
    const backup = path.join(backupDir, relative)
    fs.mkdirSync(path.dirname(backup), {recursive:true})
    fs.copyFileSync(existing, backup)
  }
}
for (const [relative, data] of edits) {
  const target = absolute(relative)
  fs.mkdirSync(path.dirname(target), {recursive:true})
  const tmp = target + '.20-33-tmp'
  fs.writeFileSync(tmp, data)
  fs.renameSync(tmp, target)
  console.log('Atualizado:', relative)
}
console.log('\nETAPA 20.33 INSTALADA.')
console.log('Relatórios → Visão geral do faturamento agora contém também contas a pagar, a receber e fluxo de caixa.')
console.log('Endpoint somente leitura: GET /finance/general-report?start=AAAA-MM-DD&end=AAAA-MM-DD')
console.log('Backup:', backupDir)
console.log('\nVerifique:')
console.log('  cd C:\\Fofuxos-PetShop\\api; npm.cmd run build; npm.cmd run start:dev')
console.log('  cd C:\\Fofuxos-PetShop\\web; npm.cmd run build; npm.cmd run dev')
console.log('  http://localhost:5173/relatorios')
console.log('Nenhuma migration; sem alterações no PDV Desktop.')
