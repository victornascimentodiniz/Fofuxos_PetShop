#Requires -Version 5.1
$svc = Get-Service -Name 'FofuxosServidorLocalTeste' -ErrorAction SilentlyContinue
if (-not $svc) { Write-Host '[ERRO] Servico ainda nao instalado.'; exit 1 }
Write-Host "Servico: $($svc.Name) - Status: $($svc.Status)"
$targets = @(
 @{Name='Gerencial Web';Url='http://127.0.0.1:5173/__fofuxos/health'},
 @{Name='API';Url='http://127.0.0.1:3001/api'}
)
foreach ($t in $targets) {
 try { $r = Invoke-WebRequest -UseBasicParsing -Uri $t.Url -TimeoutSec 5; Write-Host "[OK] $($t.Name) HTTP $($r.StatusCode)" }
 catch { Write-Host "[ERRO] $($t.Name): $($_.Exception.Message)" }
}
Write-Host 'Para verificar os logs, abra a pasta logs junto aos scripts do servico.'
