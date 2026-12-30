#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Execute o PowerShell como administrador.' }
$svc = Get-Service -Name 'FofuxosServidorLocalTeste' -ErrorAction SilentlyContinue
if (-not $svc) { Write-Host 'Servico de teste nao esta instalado. Nada a remover.'; exit 0 }
$exe = Join-Path $PSScriptRoot 'FofuxosServidorLocalTeste.exe'
if (-not (Test-Path -LiteralPath $exe)) { throw 'WinSW nao encontrado na pasta de instalacao. Nao remova os arquivos do projeto.' }
if ($svc.Status -ne 'Stopped') { & $exe stop; if ($LASTEXITCODE -ne 0) { Write-Warning 'Nao foi possivel parar usando WinSW; verifique o status antes de prosseguir.'; exit 1 } }
& $exe uninstall
if ($LASTEXITCODE -ne 0) { throw 'Falha ao desinstalar o servico.' }
Write-Host 'Servico de teste removido. API, Web, PostgreSQL e dados nao foram apagados.'
