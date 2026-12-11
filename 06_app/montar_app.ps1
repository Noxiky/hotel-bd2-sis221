# montar_app.ps1 - instala el proyecto del hotel en esta PC (Windows), desde cero o sobre una hotel_db existente
#   1. hotel_db en PostgreSQL: scripts 01, 02, 07 y 10 (modelo, datos, procedimientos, historico)
#   2. scripts 20, 23 y 24 (procedimientos de la app, personal y tareas, diccionario de datos) y usuario hotel_app con contrasena aleatoria
#   3. .env con la conexion a PostgreSQL y a MongoDB (Atlas o local)
#   4. npm install, compilar la interfaz, colecciones de MongoDB y datos enlazados a hotel_db
# Las contrasenas se escriben aqui, ocultas; .env esta en .gitignore y no se sube a GitHub.
$ErrorActionPreference = 'Stop'
$app = $PSScriptRoot
$repo = Split-Path $app -Parent

function Plano([Security.SecureString]$s) {
    $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
    try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }
}
function Paso($n, $t) { Write-Host ''; Write-Host "$n  $t" -ForegroundColor Cyan }

try {
    # 0. requisitos
    $psql = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\psql.exe' -ErrorAction SilentlyContinue |
        Sort-Object { [int]($_.Directory.Parent.Name -replace '\D', '') } -Descending | Select-Object -First 1 -ExpandProperty FullName
    if (-not $psql) { throw 'No se encontro PostgreSQL (C:\Program Files\PostgreSQL\<version>\bin\psql.exe). Instalar PostgreSQL 16 o superior.' }
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'No se encontro Node.js. Instalar Node.js 20 LTS o superior desde nodejs.org y abrir esta ventana de nuevo.' }
    Write-Host ''
    Write-Host 'Instalacion del proyecto Hotel (BD2 SIS-221)' -ForegroundColor Green
    Write-Host "  PostgreSQL: $psql"
    Write-Host "  Node.js:    $(node --version)"
    $puerto = Read-Host 'Puerto de PostgreSQL (Enter = 5432)'
    if (-not $puerto) { $puerto = '5432' }

    Paso '1/6' 'PostgreSQL: base hotel_db'
    $env:PGPASSWORD = Plano (Read-Host 'Contrasena del usuario postgres' -AsSecureString)
    $env:PGCLIENTENCODING = 'UTF8'
    $env:PGOPTIONS = '-c client_min_messages=warning'
    # psql escribe avisos por stderr: con 'Stop' PowerShell los tomaria como error
    $ErrorActionPreference = 'Continue'
    try {
        $existe = & $psql -h 127.0.0.1 -p $puerto -U postgres -d postgres -At -c "select 1 from pg_database where datname = 'hotel_db'"
        if ($LASTEXITCODE -ne 0) { throw 'no se pudo conectar a PostgreSQL: revisa la contrasena y el puerto' }
        $crear = $true
        if ($existe -eq '1') {
            $crear = (Read-Host 'hotel_db ya existe. Escribe BORRAR para recrearla desde cero, o Enter para conservarla') -eq 'BORRAR'
        }
        if ($crear) {
            & $psql -h 127.0.0.1 -p $puerto -U postgres -d postgres -q -c 'drop database if exists hotel_db with (force)' -c "create database hotel_db encoding 'UTF8' template template0"
            if ($LASTEXITCODE -ne 0) { throw 'no se pudo crear hotel_db' }
            foreach ($f in @('02_modelo_transaccional\01_modelo_hotel.sql', '02_modelo_transaccional\02_datos_prueba.sql',
                             '03_procedimientos_funciones\07_procedimientos_funciones.sql', '04_data_warehouse\10_datos_historicos.sql')) {
                Write-Host "     $f"
                & $psql -h 127.0.0.1 -p $puerto -U postgres -d hotel_db -v ON_ERROR_STOP=1 -q -f (Join-Path $repo $f) | Out-Null
                if ($LASTEXITCODE -ne 0) { throw "fallo $f" }
            }
        } else { Write-Host '     se conserva hotel_db' }

        Paso '2/6' 'PostgreSQL: procedimientos de la app, personal y usuario hotel_app'
        foreach ($f in @('05_nosql\20_soporte_app.sql', '05_nosql\23_personal_tareas.sql', '05_nosql\24_diccionario_datos.sql')) {
            Write-Host "     $f"
            & $psql -h 127.0.0.1 -p $puerto -U postgres -d hotel_db -v ON_ERROR_STOP=1 -q -f (Join-Path $repo $f) | Out-Null
            if ($LASTEXITCODE -ne 0) { throw "fallo $f" }
        }
        $bytes = New-Object byte[] 24
        [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
        $claveApp = [Convert]::ToBase64String($bytes) -replace '[+/=]', ''
        & $psql -h 127.0.0.1 -p $puerto -U postgres -d hotel_db -q -c "alter role hotel_app password '$claveApp'" | Out-Null
        $n = & $psql -h 127.0.0.1 -p $puerto -U postgres -d hotel_db -At -c 'select count(*) from reserva'
        Write-Host "     listo: hotel_db con $n reservas; hotel_app con contrasena aleatoria" -ForegroundColor Green
    } finally {
        Remove-Item Env:PGPASSWORD, Env:PGOPTIONS -ErrorAction SilentlyContinue
        $ErrorActionPreference = 'Stop'
    }

    Paso '3/6' 'MongoDB: conexion'
    Write-Host '     Atlas: pega la cadena mongodb+srv://usuario:clave@cluster.../ (no se muestra al escribir)'
    Write-Host '     MongoDB instalado en esta PC: solo Enter'
    $uri = Plano (Read-Host 'Cadena de MongoDB' -AsSecureString)
    if (-not $uri) { $uri = 'mongodb://127.0.0.1:27017' }
    Write-Host '     Si comparten el mismo cluster de Atlas, cada uno usa su propia base (ej. hotel_nosql_kael)'
    $mongoDb = Read-Host 'Nombre de la base en MongoDB (Enter = hotel_nosql)'
    if (-not $mongoDb) { $mongoDb = 'hotel_nosql' }
    $env_txt = @"
PGHOST=127.0.0.1
PGPORT=$puerto
PGDATABASE=hotel_db
PGUSER=hotel_app
PGPASSWORD=$claveApp
MONGO_URI="$uri"
MONGO_DB=$mongoDb
HOST=0.0.0.0
PORT=3000
"@
    [IO.File]::WriteAllText((Join-Path $app '.env'), $env_txt, (New-Object Text.UTF8Encoding $false))
    Remove-Item (Join-Path $app '.estado.json') -ErrorAction SilentlyContinue
    Write-Host '     .env escrito' -ForegroundColor Green

    Set-Location $app
    Paso '4/6' 'Dependencias (npm install)'
    npm install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'npm install fallo (revisa la conexion a internet)' }

    Paso '5/6' 'Compilar la interfaz (npm run build)'
    npm run build
    if ($LASTEXITCODE -ne 0) { throw 'la compilacion fallo' }

    Paso '6/6' 'MongoDB: colecciones (21_mongo_colecciones.js) y datos enlazados a hotel_db'
    npx tsx scripts/preparar_mongo.ts
    if ($LASTEXITCODE -ne 0) { throw 'no se pudo preparar MongoDB (revisa la cadena y que tu IP este permitida en Atlas > Network Access)' }
    npm run sembrar
    if ($LASTEXITCODE -ne 0) { throw 'no se pudo sembrar MongoDB' }

    Write-Host ''
    Write-Host 'Listo. Abrir con iniciar.cmd (o: npm start) y entrar a http://localhost:3000' -ForegroundColor Green
    Write-Host 'Cuentas de prueba: ver 06_app\README.md'
    Write-Host 'Si Windows pregunta por el firewall de Node.js: permitir en redes privadas (para el celular / red local).'
} catch {
    Write-Host ''
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
}
Read-Host 'Enter para cerrar'
