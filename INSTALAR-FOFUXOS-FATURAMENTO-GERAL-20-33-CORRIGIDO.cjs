// Instalador autonomo: o pacote vem incorporado neste arquivo; nao requer PACOTE_20_33.
/**
 * Fofuxos Gestão — Etapa 20.33. Instalador autocontido: não cria migrations,
 * não altera o PDV Desktop e faz backup antes de escrever.
 * Executar na raiz do projeto: node .\INSTALAR-FOFUXOS-FATURAMENTO-GERAL-20-33.cjs
 */
'use strict'
const fs = require('node:fs')
const path = require('node:path')

const root = process.cwd()
const zlib = require('node:zlib')
const internalFiles = Object.freeze({
  'web/src/pages/RevenueOverview.tsx': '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',
  'web/src/services/finance-general-report.service.ts': 'H4sIAAAAAAAC/31Su27DMAzc8xXcnABp0qmD+5iKdC26Fh0YmXYE2JQg0UmDwP9emUltF0jjxRLvSJ3uZBvvggB6C2VwDWSrdVpnsxl9K2BZKJRoCN6IKWC9sYxs6IMUPs0APAXrihxOEAWD5OkXLFePQFz8bqBLxIg1xZ5XBRfjyCtsNK5lmZSYJnMUzIHbZktBJwUyZL3oMF/sR2qp6izWY0mcjNuxe4/bixrniV9bunWex+P/dI+2uNVsMO42tTv0zZN7KcZOaLj259esG4zHeGQDZctGrGMoSczu4v0liXME8z+mL6emL3J4T5naSE/XwnvR9IzjKMmS6NOC4BnwgFYfxKoiud44z9Zno2ldnfG7oEi21Jm9YQGbOLwJlQXdUjGxDbk2SX64T19f6xaairSBByWrAgWTHz+TqcDToQIAAA==',
  'web/src/styles/revenue-general-20-33.css': 'H4sIAAAAAAAC/8VWUXLaMBD9zyk00x/IIGIbQomY6fSnBxHWYlSMpJFkIM3kMD1LL9a1DMWAE2yaTj8ted/uvt23q4d78s1zw0kSDUcjRvja5JITTQQ4malwnAyIBWdAeq6EJhtu5a+fG5COGG458bDmjqQ5t/oBXFpYPST3D3fDxY5a2IAqgGagwPKc1M9WBgFeSGaloAhhcu6Bpjov1soxCwa4740Ga6nWfNeLBvHC9vsz8toGF2HRji5BZkvP4tGj2bW0HCrIuJcbQIi5tgIs9dqUYWnLPon0MZkkbaDmFvhK6K0qQ+E2w2jm2nu9ZvG4DMZwIaTKWPxUflWeWGx2xOlcipLiHkUwQ6ur/uEfarmQhWPx52DH01VmdaEEO1q4wi54CsFkR92SYxj163DQ75QEMskFZiKkwzI9s0UO6P174bxcPCM5yoPyzBl0S+fgtwBqRjJuWJyUYfIcO4lKLLILptR5bv2MVKweQzNWIlfPGNsZZS3rdxbvMsGQz31ItUL8BYZMnfwBLJ6U2OF7W7XLNIoOAbDoBremweu68CBO/QZm9nlii7Fx1xwDn7WilEKavS+n5EJOoUjRba6/oOvNRVcExFCwK/1R74oU78G2FMI7TU+dXvhLsUQnkkPmSaXCckhspfDLroWuCMCEVIdi3+DAW62yNl0cCN8u0YwGmpnSW8vNLU6b77z2aPdyfeQE4t9W9sfG84egGhVhMu4HdjyaTifwb7yWf9S2xd5jCmNotyKw+eRhCXbQ8KhZw6PaOOk4No+BHBR9wz4atdhHfxQYxHc6NsJeENJC6qVWrEq6ym3SNY29Ls/195ZOO0E3NNxTE3il0OvQAjyXOd1yq2QAPqWlaUiWnEyP5WYRiUhV64+bRG6prU8LX/ZEeb7/p3Z+5eU2bni5fV2DkLyHp/upG8cJjuY+ebkj5COei0mD0+vIlyu12QlCtgP8a/Ka8migb/LYib0B6TKS/hsHrV289R4Jo6TcfuywAl/vfgObXCh/5wwAAA==',
  'api/patches/finance-general-report-method.ts.part': 'H4sIAAAAAAAC/81X704cNxD/zlNMpEi32x7LBaKoOgrRhTsipBBOQGgrShOzOxyudu2t7YVQOKkP0RdA/VD1A09xb9In6dj7nztIW7VVEdq9tefPb34ej8cAKyuwvbf97uu9g+XVXrC21odtZjLFEhRGwmtULIbff/oZtLQjCDFyOx0sATB9JUKYoLBC+5hKZTxtmDIv+6CN4mLSBRRR9eXDNWkBhFJoA1xcsJhHY1RcRrABng8bm3AN5lzJSxB4Ca9YtI8/ZKjN6GOIqeFSeJ0dcSZVghAxwzRczG7JBv3wBvS3vLu7PBz6gAlkCaSoZncykhAhMDP7DdZevICIMx10/HWYrjewpExpHDIKj3AQrAxr0H3IJzYL9KVOwkx4TvIr33nfRtfPp/6yfa/W76crAX7EMLcHL19Ch/wWJvgZeE+cBR8UEqGizYdXSebOohybZcWi8ewjeHe45b3NklNUnjN1/OzE70JrZPXEh2V4dm907cT3W1Cs+cDInYO9Axe05wc65iF6vS486/nwZGMDXBifQlvMWnv5UIvmM660GbIriqRiPM8YvykWs3kpyqOWTMTPzlChCC0thUIwQXPIE/RszKWvejBXd+HWyl9CD25umuY2N1yifAZfvHjes3/+fLDOEu2cIxZLhRooyUKWpBKGg8MR6Nkv9C0TQs8iqW060lKtgyEYFG2SappVpJdKEdEkkzYtbZoeWM0xy2IZLLUX/ysuItoWG1USTgz2qyC7xWBs+nWOzLPyeR1Td351KniLfVV2Pzy9dms2Pez1+u5/ubdGzw/+QhhNPVrFea1PAGwgPNYsRt2FNLoYsytbj+hDmnNU+xgiT+2nRmNijGienTphmaJw0xeNgXL6hKJkl4wbGCuZcI0Bi2PvuIjDnHMdpIrrhAXWdcAmE4UTG0xJDcAluSd6rqleUOHUfehs7e2O34wOR8NOF0KFJB4NiJH7/E67lY33OkuciezUSMNiElYZdiktdCgzYQaJfZajTqQ5RKbgfZh/X8N7CqEaL1xMq7W5H1NB5OOhPRwFEU5GHggfpouCZG3kjyI844KJkLN4JIy6ehykuUrp3dkfbY12jgav3oyI/grUeLBjlyNl/M+uxb8Mczz45n+PcTGVe+PRW/qOMleZ+83y9GmIfytP/xl6/wvcJ+1DCkOeUP9UNhV9qjIuoGExcQMii+0ro4OAosTINUFVx2BrZ1vF67U8ML0rBV79ZQ8FslzJp6N/m3/EyFttGVeuaqJtzkr5RuUNLFNBTpMfsCjySqFWRW6J+e2mizdN3yvcLb1crWguykVP3XFclB5lXK9Zr4g7KvpQZ8hESU0DBWOem8+dlFXXr7OgLLyLFdpluaEm0CxUaFTshnSRUYWc+wpsclVJ1a26qpzLZji0ErWrh5al9lVtoVrp4WWq1YrTqMyERqIsBpmfsXZN7Ck7tAlZuWufw22HJRdzQjUrtae0SJEmHQvdLcylOf7bkvPLAC5T++75GAEh0+fbsby00btEqFijBPOsdnOj1XpCGhvLceWu07yBcRHGGa+uXxeU5Mz2j3Z4dmd/IwjbNtIFh4So4aR+Ujvfp9yZoPtOHUpnvzFh+9bx8Oh+N6op1AkrRKjScroJ2UbWNleJc81jzma/Wq/UtBJ/dlqxlVNKMdnytiWFvaZZs3T9MNJtfR6RQmJDCXMgZIUKu7RwqksbgqaLZuGF+GDxIsMJExnjOmcgpQ2ekauL2Z0IqYcGlhmZzG4ND10/XpInJCQywriw28+1iTFGs0ahFcj3C3JCRVfJBpvw/ezWRmHYKbHwI3OYY8djDfCk0V5Pl5b+ABcaKf5mDwAA',
})
const unpack = (relative) => {
  const base64 = internalFiles[relative]
  if (!base64) stop(`Arquivo interno ausente: ${relative}.`)
  return zlib.gunzipSync(Buffer.from(base64, 'base64'))
}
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
const read = (relative) => fs.readFileSync(absolute(relative), 'utf8')

if (path.basename(root).toLowerCase() !== 'fofuxos-petshop') {
  stop('Execute na pasta raiz C:\\Fofuxos-PetShop.')
}
for (const relative of required) {
  if (!fs.existsSync(absolute(relative))) stop(`Arquivo necessário não encontrado: ${relative}. Confirme a Etapa 20.32.`)
}
for (const relative of [...payload, methodFile]) {
  if (!(relative in internalFiles)) stop(`Arquivo interno não encontrado: ${relative}. Baixe o instalador completo.`)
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
  const method = unpack(methodFile).toString('utf8')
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
  ...payload.map((relative) => [relative, unpack(relative)]),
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
