#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
$serviceId = 'FofuxosServidorLocalTeste'
$wrapperVersion = '2.14.2'
$wrapperUrl = 'https://github.com/winsw/winsw/releases/download/v2.14.2/WinSW-x64.exe'
$wrapperHash = '77bc980a0ad882ada588d7682ad4281fcdf4a540e6dd599e35d3a28d1f622448'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$scriptPath = Join-Path $root 'tools\fofuxos-servidor-local.cjs'
$wrapperPath = Join-Path $PSScriptRoot 'FofuxosServidorLocalTeste.exe'
$configPath = Join-Path $PSScriptRoot 'FofuxosServidorLocalTeste.xml'
$logsDir = Join-Path $PSScriptRoot 'logs'
function Assert-Test($ok, $message) { if (-not $ok) { throw $message } }
function Escape-Xml([string]$v) { return [System.Security.SecurityElement]::Escape($v) }
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
Assert-Test ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) 'Abra o PowerShell COMO ADMINISTRADOR antes de instalar o servico.'
Assert-Test (-not (Get-Service -Name $serviceId -ErrorAction SilentlyContinue)) "Ja existe um servico com ID $serviceId. Use o VERIFICAR ou DESINSTALAR primeiro."
foreach ($item in @(
  (Join-Path $root 'api\dist\main.js'),
  (Join-Path $root 'api\node_modules'),
  (Join-Path $root 'api\.env'),
  (Join-Path $root 'web\dist\index.html'),
  $scriptPath
)) { Assert-Test (Test-Path -LiteralPath $item) "Arquivo necessario ausente: $item" }
$nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
Assert-Test $nodeCommand 'Node.js nao esta instalado ou nao esta no PATH.'
$nodePath = $nodeCommand.Source
Assert-Test (-not ($nodePath -match '(?i)\\Users\\')) "O Node encontrado esta em perfil de usuario: $nodePath. Para este teste como servico, instale Node em local compartilhado (ex.: Program Files)."
foreach ($port in @(3001,5173)) {
  $listener = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  Assert-Test (-not $listener) "Porta $port ocupada pelo PID $($listener.OwningProcess). Feche o inicializador de teste e a API/Vite anteriores antes de instalar."
}
$pgServices = @(Get-Service -Name 'postgresql*' -ErrorAction SilentlyContinue)
$running = @($pgServices | Where-Object Status -eq 'Running')
if ($pgServices.Count -eq 0) { Write-Warning 'Nenhum servico PostgreSQL encontrado pelo nome. Certifique-se de que o banco inicia com o Windows.' }
elseif ($running.Count -eq 0) { throw 'PostgreSQL nao esta em execucao. Inicie o banco antes de instalar o servico do Fofuxos.' }
$dependTag = ''
if ($running.Count -eq 1) { $dependTag = '  <depend>'+(Escape-Xml $running[0].Name)+'</depend>' }
if ($running.Count -gt 1) { Write-Warning 'Mais de um servico PostgreSQL ativo; dependencias automaticas nao foram definidas.' }
New-Item -ItemType Directory -Force -Path $logsDir | Out-Null
if (-not (Test-Path -LiteralPath $wrapperPath)) {
  $tempPath = Join-Path $PSScriptRoot 'WinSW-x64-download.tmp'
  Write-Host "Baixando WinSW $wrapperVersion da pagina oficial..."
  try {
    Invoke-WebRequest -Uri $wrapperUrl -OutFile $tempPath -UseBasicParsing
    $hash = (Get-FileHash -LiteralPath $tempPath -Algorithm SHA256).Hash.ToLowerInvariant()
    Assert-Test ($hash -eq $wrapperHash) "Hash SHA-256 diferente do oficial ($hash). Instalacao cancelada."
    Move-Item -LiteralPath $tempPath -Destination $wrapperPath -Force
  } finally { Remove-Item -LiteralPath $tempPath -Force -ErrorAction SilentlyContinue }
}
$hash = (Get-FileHash -LiteralPath $wrapperPath -Algorithm SHA256).Hash.ToLowerInvariant()
Assert-Test ($hash -eq $wrapperHash) 'WinSW existente tem SHA-256 incorreto; instalacao cancelada.'
$xml = @"
<service>
  <id>$serviceId</id>
  <name>Fofuxos Gestao - Servidor Local (Teste)</name>
  <description>Inicializa API compilada e Gerencial Web local no mesmo PC.</description>
  <executable>$(Escape-Xml $nodePath)</executable>
  <arguments>&quot;$(Escape-Xml $scriptPath)&quot;</arguments>
  <workingdirectory>$(Escape-Xml $root)</workingdirectory>
  <env name="NODE_ENV" value="production" />
  <startmode>Automatic</startmode>
  <delayedAutoStart>true</delayedAutoStart>
$dependTag
  <onfailure action="restart" delay="10 sec" />
  <logpath>$(Escape-Xml $logsDir)</logpath>
  <log mode="roll-by-size">
    <sizeThreshold>10240</sizeThreshold>
    <keepFiles>5</keepFiles>
  </log>
</service>
"@
[IO.File]::WriteAllText($configPath, $xml, (New-Object System.Text.UTF8Encoding($false)))
Write-Host "Instalando servico de teste: $serviceId ..."
& $wrapperPath install
Assert-Test ($LASTEXITCODE -eq 0) "Falha no comando de instalacao WinSW (codigo $LASTEXITCODE)."
& $wrapperPath start
if ($LASTEXITCODE -ne 0) { Write-Warning "O servico foi instalado, mas nao iniciou. Consulte $logsDir" }
Write-Host ''
Write-Host 'Verifique o resultado:'
Write-Host '  Get-Service FofuxosServidorLocalTeste'
Write-Host "  powershell -NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $PSScriptRoot 'VERIFICAR-FOFUXOS-SERVICO-TESTE.ps1')`""
Write-Host '  Web: http://localhost:5173'
Write-Host 'Este pacote e so para teste no computador de desenvolvimento.'
