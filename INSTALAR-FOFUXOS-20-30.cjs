'use strict'
// Atualização seletiva: mantém arquivos desconhecidos intactos, sempre faz backup.
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const root = process.cwd()
const source = path.join(root, 'PACOTE_20_30')
const manifestFile = path.join(root, 'BASE-HASHES-20-30.json')
if (!fs.existsSync(manifestFile) || !fs.existsSync(source)) {
  console.error('ERRO: extraia TODO o ZIP da Etapa 20.30 diretamente em C:\\Fofuxos-PetShop antes de executar.')
  process.exit(1)
}
const hashes = JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
const normalize = value => value.replace(/\r\n/g, '\n')
const sha = value => crypto.createHash('sha256').update(normalize(value)).digest('hex')
const targets = [
  'pdv-desktop/src/App.tsx',
  'pdv-desktop/src/BathBoard.tsx',
  'pdv-desktop/src/DeliveriesBoard.tsx',
  'web/src/pages/Profiles.tsx',
  'web/src/pages/Users.tsx',
]
const additions = [
  'pdv-desktop/src/PosConfirmDialog.tsx',
  'pdv-desktop/src/fofuxos-20-30.css',
  'web/src/styles/fofuxos-modal-layout-20-30.css',
]
const planned = []
let issue = false
for (const rel of [...targets, ...additions]) {
  const dst = path.join(root, rel)
  const pkg = path.join(source, rel)
  if (!fs.existsSync(pkg)) { console.error('Falta no pacote:', rel); issue = true; continue }
  const expected = fs.readFileSync(pkg, 'utf8')
  if (fs.existsSync(dst)) {
    const current = fs.readFileSync(dst, 'utf8')
    if (sha(current) === sha(expected)) { console.log('Já atualizado:', rel); continue }
    if (targets.includes(rel) && sha(current) !== hashes[rel]) {
      console.error('ARQUIVO DIFERENTE da Etapa 20.29:', rel)
      console.error('Para evitar perder suas personalizações, pare aqui e envie esse arquivo para ajustar a correção.')
      issue = true; continue
    }
    if (additions.includes(rel)) {
      console.error('Arquivo da atualização com conteúdo diferente:', rel)
      issue = true; continue
    }
  }
  planned.push([rel, dst, expected])
}
const mainRel = 'web/src/main.tsx'
const mainPath = path.join(root,mainRel)
if (!fs.existsSync(mainPath)) { console.error('Não encontrei:',mainPath); issue = true }
else {
  const oldMain=fs.readFileSync(mainPath,'utf8')
  const cssImport="import './styles/fofuxos-modal-layout-20-30.css'"
  if (!oldMain.includes('fofuxos-modal-layout-20-30.css')) {
    const lines=oldMain.split(/\r?\n/)
    const cssIndexes=lines.map((line,index)=>/^\s*import\s+['"].*\.css['"]\s*;?\s*$/.test(line)?index:-1).filter(i=>i>=0)
    if (cssIndexes.length===0) {console.error('Não encontrei as importações CSS do web/src/main.tsx.');issue=true}
    else {
      lines.splice(cssIndexes[cssIndexes.length-1]+1,0,cssImport)
      planned.push([mainRel, mainPath, lines.join(oldMain.includes('\r\n')?'\r\n':'\n')])
    }
  } else console.log('Já atualizado:',mainRel)
}
if (issue) {console.error('\nInstalação cancelada. Nenhum arquivo foi modificado.');process.exit(1)}
if (!planned.length) {console.log('\nA Etapa 20.30 já está instalada.');process.exit(0)}
const timestamp = new Date().toISOString().replace(/[:.]/g,'-')
const backupDir=path.join(root,'BACKUPS_FOFUXOS',`popups-20-30-${timestamp}`)
for(const [rel,dst] of planned){
 if(!fs.existsSync(dst))continue
 const b=path.join(backupDir,rel)
 fs.mkdirSync(path.dirname(b),{recursive:true})
 fs.copyFileSync(dst,b)
}
for(const [rel,dst,text] of planned){
 fs.mkdirSync(path.dirname(dst),{recursive:true})
 const tmp=dst+'.fofuxos20-30.tmp'
 fs.writeFileSync(tmp,text,'utf8')
 fs.renameSync(tmp,dst)
 console.log('Atualizado:',rel)
}
console.log('\nEtapa 20.30 instalada com sucesso. Backup:',backupDir)
console.log('Próximo: cd web; npm.cmd run build  e  cd pdv-desktop; npm.cmd run build')
