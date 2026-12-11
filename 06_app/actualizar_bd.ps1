# actualizar_bd.ps1 - vuelve a aplicar 05_nosql/20_soporte_app.sql, 23_personal_tareas.sql y 24_diccionario_datos.sql en hotel_db
# y reinicia la app con el codigo nuevo. No toca datos ni el .env. La contrasena de postgres se escribe aqui, oculta.
$ErrorActionPreference = 'Stop'
$app = $PSScriptRoot
$repo = Split-Path $app -Parent
$psql = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\psql.exe' | Sort-Object { [int]($_.Directory.Parent.Name -replace '\D', '') } -Descending | Select-Object -First 1 -ExpandProperty FullName
Write-Host ''
Write-Host 'Actualizar hotel_db: procedimientos de la app, personal y tareas, diccionario de datos' -ForegroundColor Cyan
$s = Read-Host 'Contrasena del usuario postgres' -AsSecureString
$p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
try { $env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }
$env:PGCLIENTENCODING = 'UTF8'
$env:PGOPTIONS = '-c client_min_messages=warning'
$ErrorActionPreference = 'Continue'
$ok = $true
foreach ($f in @('05_nosql\20_soporte_app.sql', '05_nosql\23_personal_tareas.sql', '05_nosql\24_diccionario_datos.sql')) {
    Write-Host "  $f"
    & $psql -h 127.0.0.1 -p 5432 -U postgres -d hotel_db -v ON_ERROR_STOP=1 -q -f (Join-Path $repo $f) | Out-Null
    if ($LASTEXITCODE -ne 0) { $ok = $false; break }
}
Remove-Item Env:PGOPTIONS, Env:PGPASSWORD -ErrorAction SilentlyContinue
if (-not $ok) {
    Write-Host 'fallo: revisa la contrasena' -ForegroundColor Red
    Read-Host 'Enter para cerrar'
    exit
}
Write-Host '  listo: hotel_db actualizada' -ForegroundColor Green

# reiniciar la app si estaba abierta, para que use el codigo nuevo
$abierta = Get-CimInstance Win32_Process -Filter "name='node.exe'" | Where-Object { $_.CommandLine -like '*server/index.ts*' -or $_.CommandLine -like '*server\index.ts*' }
$abierta | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Write-Host '  abriendo la app (iniciar.cmd)...' -ForegroundColor Green
Start-Process -FilePath (Join-Path $app 'iniciar.cmd') -WorkingDirectory $app
Start-Sleep 3
