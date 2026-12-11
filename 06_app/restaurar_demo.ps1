# restaurar_demo.ps1 - deja hotel_db como recien montada (scripts 01, 02, 07, 10, 20, 23 y 24), vuelve a sembrar MongoDB
# y quita el reloj de pruebas. hotel_dw y Power BI no se tocan. La contrasena de postgres se escribe aqui, oculta.
$ErrorActionPreference = 'Stop'
$app = $PSScriptRoot
$repo = Split-Path $app -Parent
$psql = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\psql.exe' | Sort-Object { [int]($_.Directory.Parent.Name -replace '\D', '') } -Descending | Select-Object -First 1 -ExpandProperty FullName
$log = Join-Path $app 'restaurar_demo.log'
"inicio $(Get-Date -Format s)" | Set-Content -Encoding utf8 $log

Write-Host ''
Write-Host 'Restaurar la base de demostracion: hotel_db vuelve a su estado inicial.' -ForegroundColor Cyan
Write-Host 'Se pierde todo lo creado desde la app o la simulacion (reservas, recargas, incidencias...).' -ForegroundColor Yellow
if ((Read-Host 'Escribe SI para continuar') -ne 'SI') { Write-Host 'Cancelado.'; Read-Host 'Enter para cerrar'; exit }

try {
    # 1. apagar el servidor de la app si esta corriendo
    Get-CimInstance Win32_Process -Filter "name='node.exe'" | Where-Object { $_.CommandLine -like '*server/index.ts*' -or $_.CommandLine -like '*server\index.ts*' } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Remove-Item (Join-Path $app '.estado.json') -ErrorAction SilentlyContinue

    # 2. reconstruir hotel_db
    $s = Read-Host 'Contrasena del usuario postgres' -AsSecureString
    $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
    try { $env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }
    $env:PGCLIENTENCODING = 'UTF8'
    $env:PGOPTIONS = '-c client_min_messages=warning'
    # psql escribe avisos (NOTICE) por stderr: con 'Stop' PowerShell los toma como error y corta
    $ErrorActionPreference = 'Continue'
    try {
        Write-Host '  1/3 recreando hotel_db'
        & $psql -h 127.0.0.1 -p 5432 -U postgres -d postgres -q -c 'drop database if exists hotel_db with (force)' -c "create database hotel_db encoding 'UTF8' template template0"
        if ($LASTEXITCODE -ne 0) { throw 'no se pudo recrear hotel_db (revisa la contrasena)' }
        $scripts = @('02_modelo_transaccional\01_modelo_hotel.sql', '02_modelo_transaccional\02_datos_prueba.sql',
                     '03_procedimientos_funciones\07_procedimientos_funciones.sql', '04_data_warehouse\10_datos_historicos.sql', '05_nosql\20_soporte_app.sql', '05_nosql\23_personal_tareas.sql', '05_nosql\24_diccionario_datos.sql')
        foreach ($f in $scripts) {
            Write-Host "       $f"
            & $psql -h 127.0.0.1 -p 5432 -U postgres -d hotel_db -v ON_ERROR_STOP=1 -q -f (Join-Path $repo $f) 2>&1 | Out-File -Append -Encoding utf8 $log
            if ($LASTEXITCODE -ne 0) { throw "fallo $f (detalle en restaurar_demo.log)" }
        }
        $n = & $psql -h 127.0.0.1 -p 5432 -U postgres -d hotel_db -At -c 'select count(*) from reserva'
        Write-Host "       hotel_db con $n reservas" -ForegroundColor Green
        "hotel_db $n reservas" | Add-Content -Encoding utf8 $log
    } finally { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue; Remove-Item Env:PGOPTIONS -ErrorAction SilentlyContinue; $ErrorActionPreference = 'Stop' }

    # 3. MongoDB: se vacia y se vuelve a sembrar enlazado a la base nueva; reloj a la hora real
    Set-Location $app
    Write-Host '  2/3 MongoDB'
    npx tsx scripts/limpiar_simulacion.ts --todo
    if ($LASTEXITCODE -ne 0) { throw 'no se pudo limpiar MongoDB' }
    npm run sembrar
    if ($LASTEXITCODE -ne 0) { throw 'no se pudo sembrar MongoDB' }
    'mongo ok' | Add-Content -Encoding utf8 $log

    Write-Host '  3/3 abriendo la app' -ForegroundColor Green
    Start-Process -FilePath (Join-Path $app 'iniciar.cmd') -WorkingDirectory $app
    'fin ok' | Add-Content -Encoding utf8 $log
    Write-Host ''
    Write-Host 'Listo.' -ForegroundColor Green
    Start-Sleep 4
} catch {
    "ERROR: $($_.Exception.Message)" | Add-Content -Encoding utf8 $log
    Write-Host ''
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
    Read-Host 'Enter para cerrar'
}
