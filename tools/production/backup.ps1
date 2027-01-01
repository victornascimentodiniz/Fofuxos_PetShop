#Requires -Version 5.1
$ErrorActionPreference='Stop'
$p=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
if(-not $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){
 Start-Process -Verb RunAs -FilePath "$PSHOME\powershell.exe" -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -File "'+$PSCommandPath+'"')
 exit
}
$api=Join-Path $env:ProgramFiles 'Fofuxos Gestao\api'
$config=Join-Path $api '.env'
if(-not (Test-Path -LiteralPath $config)){throw 'Configuracao do Fofuxos nao encontrada.'}
$line=Get-Content -LiteralPath $config | Where-Object {$_ -match '^DATABASE_URL='} | Select-Object -First 1
if(-not $line){throw 'Configuracao do banco ausente.'}
$uri=[uri]($line.Substring(13))
if($uri.Host -ne '127.0.0.1' -or $uri.AbsolutePath -notmatch '^/fofuxos_gestao_[a-f0-9]{10}$'){throw 'Banco diferente da instalacao gerada; backup interrompido.'}
$parts=$uri.UserInfo.Split(':',2)
$pgRoot=Join-Path $env:ProgramFiles 'PostgreSQL'
$pgExe=Get-ChildItem -LiteralPath $pgRoot -Directory -ErrorAction SilentlyContinue | Sort-Object {[int]($_.Name -replace '\D','')} -Descending | ForEach-Object { Join-Path $_.FullName 'bin\pg_dump.exe' } | Where-Object {Test-Path -LiteralPath $_} | Select-Object -First 1
if(-not $pgExe){$cmd=Get-Command pg_dump.exe -ErrorAction SilentlyContinue;if($cmd){$pgExe=$cmd.Source}}
if(-not $pgExe){throw 'pg_dump.exe nao encontrado. Verifique instalacao do PostgreSQL.'}
$dir=Join-Path $env:ProgramData 'Fofuxos\backups';New-Item -ItemType Directory -Path $dir -Force|Out-Null
& icacls.exe $dir /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F'|Out-Null
if($LASTEXITCODE -ne 0){throw 'Falha ao proteger pasta de backup.'}
$file=Join-Path $dir ('Fofuxos-'+(Get-Date -Format 'yyyyMMdd-HHmmss')+'.backup')
try{
 $env:PGPASSWORD=[uri]::UnescapeDataString($parts[1])
 & $pgExe -h 127.0.0.1 -p $uri.Port -U ([uri]::UnescapeDataString($parts[0])) -d ($uri.AbsolutePath.TrimStart('/')) -Fc -f $file
 if($LASTEXITCODE -ne 0){throw 'Falha no pg_dump. Nao use o arquivo parcial.'}
 $restore=Join-Path (Split-Path $pgExe -Parent) 'pg_restore.exe'
 if(-not (Test-Path -LiteralPath $restore)){throw 'pg_restore nao encontrado para conferir o arquivo.'}
 & $restore -l $file | Out-Null
 if($LASTEXITCODE -ne 0){throw 'Backup nao passou na verificacao de leitura.'}
 Write-Host "Backup criado: $file. Copie para armazenamento seguro; ele contem dados reais."
 Write-Host 'A leitura do catalogo foi verificada; isso nao substitui um teste de restauracao.'
 Start-Process explorer.exe -ArgumentList ('/select,"'+$file+'"')
}catch{if(Test-Path -LiteralPath $file){Move-Item -LiteralPath $file -Destination ($file+'.incompleto') -ErrorAction SilentlyContinue};throw}finally{Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue}
