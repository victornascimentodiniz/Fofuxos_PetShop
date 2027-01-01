#Requires -Version 5.1
$ErrorActionPreference='Stop'
$root=Join-Path $env:ProgramFiles 'Fofuxos Gestao'
$data=Join-Path $env:ProgramData 'Fofuxos'
$logs=Join-Path $data 'logs'
$service='FofuxosServidor'
$step='verificacao'
$admin=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
if(-not $admin.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){throw 'Clique com o botao direito em INSTALAR-FOFUXOS.cmd e selecione Executar como administrador.'}
function Assert-Ok($condition,[string]$message){if(-not $condition){throw $message}}
function Protect-Folder([string]$folder){
 New-Item -ItemType Directory -Force -Path $folder | Out-Null
 & icacls.exe $folder /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
 Assert-Ok ($LASTEXITCODE -eq 0) 'Falha ao proteger pasta de dados.'
}
function Log-Step([string]$event,[string]$code=''){
 try {$record=@{time=[DateTime]::UtcNow.ToString('o');app='instalacao';event=$event;step=$script:step;code=$code}|ConvertTo-Json -Compress;Add-Content -LiteralPath (Join-Path $logs 'instalacao.jsonl') -Value $record -Encoding UTF8}catch{}
}
function Run-Node([string]$label,[string[]]$arguments){
 $script:step=$label;Log-Step 'inicio';Write-Host ">> $label"
 $old=$ErrorActionPreference
 try{$ErrorActionPreference='Continue';$output=@(& $script:node @arguments 2>&1 | ForEach-Object { "$_" });$exit=$LASTEXITCODE}finally{$ErrorActionPreference=$old}
 if($exit -ne 0){
  $codes=([regex]::Matches(($output -join "`n"),'\b(?:P[0-9]{4}|DB_SETUP|DB_VERIFY|[0-9]{2}[0-9A-Z]{3})\b')|ForEach-Object {$_.Value}|Select-Object -Unique -First 12)-join ','
  Log-Step 'falha' ("exit="+$exit+" codes="+$codes)
  throw "Falha em $label. Codigo: $exit ($codes). Consulte o diagnostico."
 }
 Log-Step 'ok'
}
function Plain([Security.SecureString]$secure){
 $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
 try{return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)}
}
function Xml([string]$str){return [Security.SecurityElement]::Escape($str)}
try{
 Assert-Ok (-not (Test-Path -LiteralPath $root)) "Ja existe uma instalacao em $root. Nao substitua nem apague: solicite procedimento de atualizacao/recuperacao."
 Assert-Ok (-not (Get-Service $service -ErrorAction SilentlyContinue)) 'Ja existe o servico FofuxosServidor.'
 $oldService=Get-CimInstance Win32_Service -Filter "Name='FofuxosServidorLocalTeste'" -ErrorAction SilentlyContinue
 if($oldService -and ($oldService.State -ne 'Stopped' -or $oldService.StartMode -ne 'Disabled')){throw 'O servico antigo de teste ainda esta ativo/automatico. Pare e desabilite-o somente neste notebook antes de prosseguir.'}
 foreach($port in @(3001,5173)){Assert-Ok (-not (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)) "Porta $port ocupada. Encerre a API/Web anterior."}
 $release=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'release.json') -Raw | ConvertFrom-Json
 Assert-Ok ($release.version -eq '1.0.0' -and $release.architecture -eq 'win-x64') 'Pacote invalido.'
 foreach($f in $release.hashes.PSObject.Properties){
  $p=Join-Path $PSScriptRoot $f.Name;Assert-Ok (Test-Path -LiteralPath $p) "Arquivo ausente: $($f.Name)"
  Assert-Ok ((Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLowerInvariant() -eq $f.Value) "Integridade invalida: $($f.Name)"
 }
 $pg=@(Get-Service -Name 'postgresql*' -ErrorAction SilentlyContinue | Where-Object Status -eq 'Running')
 Assert-Ok ($pg.Count -ge 1) 'PostgreSQL nao esta em execucao. Instale/inicie o PostgreSQL antes da instalacao.'
 Write-Host 'Instalacao do Fofuxos Gestao 1.0.0 em uma base NOVA e separada.'
 $pgPort=Read-Host 'Porta do PostgreSQL [5432]';if(-not $pgPort){$pgPort='5432'};Assert-Ok ($pgPort -match '^\d{1,5}$' -and [int]$pgPort -gt 0 -and [int]$pgPort -le 65535) 'Porta invalida.'
 $pgAdmin=Read-Host 'Usuario administrador do PostgreSQL [postgres]';if(-not $pgAdmin){$pgAdmin='postgres'}
 $pgSecret=Read-Host 'Senha do PostgreSQL (nao sera gravada no log)' -AsSecureString
 $adminName=Read-Host 'Nome do administrador do Fofuxos'
 $adminUser=Read-Host 'Login do administrador do Fofuxos (ex.: administrador)'
 $adminSecret=Read-Host 'Senha do administrador do Fofuxos (minimo 12 caracteres)' -AsSecureString
 Assert-Ok ($adminName.Trim().Length -ge 3 -and $adminName.Trim().Length -le 120 -and $adminUser -match '^[a-zA-Z0-9._-]{3,50}$' -and $adminSecret.Length -ge 12 -and $adminSecret.Length -le 128) 'Nome, login ou senha do Fofuxos invalidos.'
 $confirm=Read-Host 'Confirme que esta no notebook de homologacao, NAO no servidor real de um cliente. Digite INSTALAR'
 Assert-Ok ($confirm -eq 'INSTALAR') 'Instalacao cancelada.'
 Protect-Folder $logs
 $script:step='copia';Log-Step 'inicio'
 New-Item -ItemType Directory -Path $root | Out-Null
 & robocopy.exe (Join-Path $PSScriptRoot 'app') $root /E /R:2 /W:2 /NFL /NDL /NJH /NJS /NP | Out-Null
 Assert-Ok ($LASTEXITCODE -lt 8) 'Falha ao copiar os arquivos.'
 $api=Join-Path $root 'api';Protect-Folder $api
 $script:node=Join-Path $root 'runtime\node.exe'
 $env:FOFUXOS_LOG_DIR=$logs
 $env:FOFUXOS_VERSION=$release.version
 $env:FOFUXOS_PG_ADMIN=$pgAdmin;$env:FOFUXOS_PG_PORT=$pgPort;$env:FOFUXOS_PG_PASSWORD=Plain $pgSecret
 Push-Location $api
 try{
  try{Run-Node 'criar_banco_separado' @('bootstrap\setup-db.cjs')}finally{Remove-Item Env:FOFUXOS_PG_PASSWORD,Env:FOFUXOS_PG_ADMIN,Env:FOFUXOS_PG_PORT -ErrorAction SilentlyContinue}
  # Elimina qualquer configuracao herdada de outro projeto; usa apenas a nova base.
  foreach($key in @('DATABASE_URL','SHADOW_DATABASE_URL')){
   $line=Get-Content -LiteralPath (Join-Path $api '.env') | Where-Object {$_ -match ('^'+$key+'=')} | Select-Object -First 1
   Assert-Ok ($line) ('Configuracao ausente: '+$key)
   [Environment]::SetEnvironmentVariable($key,$line.Substring($key.Length+1),'Process')
  }
  Run-Node 'aplicar_migrations' @('node_modules\prisma\build\index.js','migrate','deploy','--config','prisma7.config.ts')
  $env:ADMIN_NAME=$adminName;$env:ADMIN_USERNAME=$adminUser;$env:ADMIN_PASSWORD=Plain $adminSecret
  try{Run-Node 'criar_administrador' @('bootstrap\create-admin.cjs')}finally{Remove-Item Env:ADMIN_PASSWORD,Env:ADMIN_NAME,Env:ADMIN_USERNAME -ErrorAction SilentlyContinue}
  Run-Node 'criar_perfis_e_permissoes' @('bootstrap\seed-permissions.cjs')
  Run-Node 'verificar_base_sem_movimentos' @('bootstrap\verify-db.cjs')
 }finally{Pop-Location}
 $script:step='servico_windows';Log-Step 'inicio'
 $wrapper=Join-Path $root 'service\FofuxosServidor.exe'
 $dep=''
 if($pg.Count -eq 1){$dep='<depend>'+(Xml $pg[0].Name)+'</depend>'}
 $server=Join-Path $root 'tools\production\server.cjs'
 $config=@"
<service>
 <id>$service</id>
 <name>Fofuxos Gestao - Servidor Local</name>
 <description>Gerencial e API Fofuxos Gestao</description>
 <executable>$(Xml $script:node)</executable>
 <arguments>&quot;$(Xml $server)&quot;</arguments>
 <workingdirectory>$(Xml $root)</workingdirectory>
 <env name="NODE_ENV" value="production"/>
 <env name="FOFUXOS_LOG_DIR" value="$(Xml $logs)"/>
 <env name="FOFUXOS_VERSION" value="$(Xml $release.version)"/>
 <startmode>Automatic</startmode>
 <delayedAutoStart>true</delayedAutoStart>
 $dep
 <onfailure action="restart" delay="10 sec"/>
 <logpath>$(Xml $logs)</logpath>
 <log mode="roll-by-size"><sizeThreshold>2048</sizeThreshold><keepFiles>4</keepFiles></log>
</service>
"@
 [IO.File]::WriteAllText((Join-Path $root 'service\FofuxosServidor.xml'),$config,[Text.UTF8Encoding]::new($false))
 & $wrapper install;Assert-Ok ($LASTEXITCODE -eq 0) 'Falha instalando o servico.'
 & $wrapper start;Assert-Ok ($LASTEXITCODE -eq 0) 'Falha iniciando o servico.'
 $script:step='verificar_servidor';$ready=$false
 for($i=0;$i -lt 30;$i++){try{$health=Invoke-RestMethod 'http://127.0.0.1:3001/api' -TimeoutSec 2; $web=Invoke-RestMethod 'http://127.0.0.1:5173/__fofuxos/health' -TimeoutSec 2;if($health.database -eq 'connected' -and $web.status -eq 'online'){$ready=$true;break}}catch{};Start-Sleep -Seconds 2}
 Assert-Ok $ready 'API ou Gerencial nao respondeu. Consulte os logs; nao reinstale sobre a base existente.'
 Assert-Ok ($health.version -eq $release.version) 'Versao da API diferente do pacote.'
 $script:step='atalhos'
 $desktop=[Environment]::GetFolderPath('DesktopDirectory');$shell=New-Object -ComObject WScript.Shell
 $link=$shell.CreateShortcut((Join-Path $desktop 'Fofuxos Gestao.url'));$link.TargetPath='http://localhost:5173';$link.Save()
 foreach($item in @(@('Fofuxos - Diagnostico','diagnostico.ps1'),@('Fofuxos - Backup','backup.ps1'))){
  $link=$shell.CreateShortcut((Join-Path $desktop ($item[0]+'.lnk')));$link.TargetPath="$PSHOME\powershell.exe";$link.Arguments='-NoProfile -ExecutionPolicy Bypass -File "'+(Join-Path $root ('tools\production\'+$item[1]))+'"';$link.WorkingDirectory=$root;$link.Save()
 }
 Log-Step 'ok';$script:step='instalador_pdv';Log-Step 'inicio'
 Write-Host 'O servidor esta funcionando! Agora siga a tela de instalacao do PDV.'
 $process=Start-Process -FilePath (Join-Path $PSScriptRoot 'FOFUXOS-PDV-INSTALADOR.exe') -Wait -PassThru
 Assert-Ok ($process.ExitCode -eq 0) 'Instalacao do PDV nao concluida. O servidor esta instalado; execute o instalador do PDV separadamente.'
 Log-Step 'ok';Write-Host 'FOFUXOS INSTALADO. Abra os atalhos Fofuxos Gestao e Fofuxos PDV na area de trabalho.'
}catch{
 Log-Step 'instalacao_interrompida'
 Write-Host ('ERRO: '+$_.Exception.Message) -ForegroundColor Red
 Write-Host ('Logs: '+$logs)
 Write-Host 'Se a pasta de instalacao ou banco ja foi criado, nao apague/reexecute por conta propria. Envie o erro para suporte.'
 exit 1
}finally{Remove-Item Env:FOFUXOS_PG_PASSWORD,Env:ADMIN_PASSWORD,Env:DATABASE_URL,Env:SHADOW_DATABASE_URL -ErrorAction SilentlyContinue}
