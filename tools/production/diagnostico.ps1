#Requires -Version 5.1
$ErrorActionPreference='Stop'
$p=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
if(-not $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){
 Start-Process -Verb RunAs -FilePath "$PSHOME\powershell.exe" -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -File "'+$PSCommandPath+'"')
 exit
}
$desktop=[Environment]::GetFolderPath('DesktopDirectory')
$stamp=Get-Date -Format 'yyyyMMdd-HHmmss'
$temp=Join-Path ([IO.Path]::GetTempPath()) ('FofuxosDiagnostico-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $temp | Out-Null
try{
 $sources=@(@{dir=(Join-Path $env:ProgramData 'Fofuxos\logs');name='servidor';match='^(api|servidor|instalacao)\.jsonl(\.[1-4])?$'},@{dir=(Join-Path $env:LOCALAPPDATA 'Fofuxos\logs');name='pdv';match='^pdv\.jsonl(\.[1-4])?$'})
 foreach($src in $sources){
  if(Test-Path -LiteralPath $src.dir){
   $dest=Join-Path $temp $src.name;New-Item -ItemType Directory -Path $dest | Out-Null
   Get-ChildItem -LiteralPath $src.dir -File | Where-Object {$_.Name -match $src.match -and $_.Length -le 3MB} | ForEach-Object {Copy-Item -LiteralPath $_.FullName -Destination $dest}
  }
 }
 $service=Get-Service FofuxosServidor -ErrorAction SilentlyContinue
 $status=[ordered]@{capturedAt=[DateTime]::UtcNow.ToString('o');windowsService=$(if($service){$service.Status.ToString()}else{'not-installed'});api='offline';web='offline';version='unknown';postgresServices=@(Get-Service 'postgresql*' -ErrorAction SilentlyContinue|ForEach-Object {$_.Status.ToString()})}
 try{$a=Invoke-RestMethod 'http://127.0.0.1:3001/api' -TimeoutSec 3;$status.api=$a.status;$status.version=$a.version;$status.database=$a.database}catch{}
 try{$w=Invoke-RestMethod 'http://127.0.0.1:5173/__fofuxos/health' -TimeoutSec 3;$status.web=$w.status}catch{}
 $status|ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $temp 'status.json') -Encoding UTF8
 $zip=Join-Path $desktop ("Fofuxos-Diagnostico-$stamp.zip")
 Compress-Archive -Path (Join-Path $temp '*') -DestinationPath $zip
 Write-Host "Diagnostico salvo: $zip"
 Write-Host 'O arquivo contem eventos tecnicos permitidos, nao inclui banco de dados, config, senhas, cookies ou backups.'
 Write-Host 'Envie ao suporte junto com o horario e a tela em que ocorreu o problema.'
 Start-Process explorer.exe -ArgumentList ('/select,"'+$zip+'"')
}finally{Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue}
