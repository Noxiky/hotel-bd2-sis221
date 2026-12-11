# Hotel · Proyecto final Base de Datos II (SIS-221)

Universidad Católica Boliviana · La Paz · 2-2026
Integrantes: **Anton Jimenez, Kael Lopez, Jhon Huayhua**
Repositorio: **https://github.com/Noxiky/hotel-bd2-sis221** (rama `main`)

Sistema de un hotel en tres bases: **PostgreSQL** (`hotel_db`) con las reglas de negocio en procedimientos y triggers, un **data warehouse** (`hotel_dw`) para Power BI y **MongoDB Atlas** (`hotel_nosql`) para reseñas, mensajes, incidencias, eventos y fotos. La app web de `06_app/` une todo: huésped, recepción y administración, con edificio 3D, calendario por horas, personal con tareas y plazos, simulación de un día y actualización en vivo.

## Documentación

| Documento | Qué tiene |
|---|---|
| [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md) | Cómo funciona la app, diagramas (arquitectura, entidad-relación, colecciones, estados) y **qué pantalla lee qué tabla o colección** |
| [`docs/DICCIONARIO_DATOS.md`](docs/DICCIONARIO_DATOS.md) | Todas las tablas, columnas, claves, reglas, triggers, procedimientos y colecciones con su descripción (generado desde las bases) |
| [`docs/mapa/index.html`](docs/mapa/index.html) | Lo mismo en versión visual con buscador y diagramas con zoom (descargar el repo y abrirlo en el navegador) |
| [`07_manuales/Manual_Tecnico_HOTEL.pdf`](07_manuales/Manual_Tecnico_HOTEL.pdf) | **Manual técnico**: arquitectura, modelo lógico y físico, diccionario, instalación, puertos y roles, resolución de fallos |
| [`07_manuales/Manual_Usuario_HOTEL.pdf`](07_manuales/Manual_Usuario_HOTEL.pdf) | **Manual de usuario**: acceso, guías paso a paso con capturas por perfil, reglas, permisos y ayuda |
| [`01_reglas_de_negocio/05_Reglas_de_negocio_HOTEL.pdf`](01_reglas_de_negocio/05_Reglas_de_negocio_HOTEL.pdf) | Lista de reglas de negocio RN-01 a RN-51 con estados, reembolsos y permisos por rol |
| [`06_app/README.md`](06_app/README.md) | Paneles, cuentas de prueba, seguridad y diseño de la app |

## Qué hay en cada carpeta

```
01_reglas_de_negocio/        reglas de negocio RN-01 a RN-51
02_modelo_transaccional/     00 crear base · 01 modelo (12 tablas) · 02 datos de prueba · 03-06 pruebas de la fase 1
03_procedimientos_funciones/ 07 procedimientos, funciones y triggers · 08 pruebas (53/53)
04_data_warehouse/           10 histórico · 11-15 DW bronce/plata/oro y ETL · 16-19 verificación y consultas · powerbi/ · presentacion/
05_nosql/                    20 soporte de la app · 21 colecciones MongoDB · 22 consultas MongoDB
                             23 personal y tareas con plazo · 24 diccionario de datos (comentarios)
06_app/                      app web: server/ (API Node), web/ (React), scripts/ (sembrar, diccionario), *.ps1 de instalación
docs/                        arquitectura, diccionario de datos, diagramas y mapa visual
07_manuales/                 manual técnico y manual de usuario (PDF + fuente HTML con capturas)
08_defensa_final/            guion de la defensa final, portada y demo del DW
```

## Fases

| Fase | Carpeta | Defensa | Estado |
|---|---|---|---|
| Reglas de negocio | `01_reglas_de_negocio/` | — | ✅ RN-01 a RN-51 |
| 1 · Modelo transaccional ER | `02_modelo_transaccional/` | 3 nov | ✅ Defendida |
| 2 · Procedimientos, funciones y triggers | `03_procedimientos_funciones/` | 10 nov | ✅ Defendida · 53/53 pruebas OK |
| 3 · Data Warehouse | `04_data_warehouse/` | 17 nov | ✅ 17/17 verificaciones OK · Power BI conectado a `hotel_dw` |
| 4 · NoSQL y app | `05_nosql/` + `06_app/` | 24 nov | ✅ Presentada · incluye personal y tareas con plazo (23), diccionario de datos (24) y mapa de datos (`docs/`) |

## Instalar en tu PC

Probado en Windows 11. Todo se instala con un solo script; las contraseñas se escriben ocultas y no se suben a GitHub.

### 1. Programas (una vez)

| Programa | Versión | Nota |
|---|---|---|
| [Git](https://git-scm.com/download/win) | cualquiera | o GitHub Desktop |
| [Node.js](https://nodejs.org) | 20 LTS o más | trae `npm` |
| [PostgreSQL](https://www.postgresql.org/download/windows/) | 16, 17 o 18 | anotar la contraseña del usuario `postgres`; puerto 5432 |
| MongoDB | Atlas (nube) o [Community Server](https://www.mongodb.com/try/download/community) (local) | ver el paso 3 |

### 2. Bajar el proyecto

```bash
git clone https://github.com/Noxiky/hotel-bd2-sis221.git
cd hotel-bd2-sis221
```

### 3. MongoDB: elegir una opción

- **MongoDB Atlas (gratis):** crear un cluster M0, un usuario de base de datos y permitir la IP del equipo en *Network Access* (o `0.0.0.0/0`); copiar la cadena `mongodb+srv://...` de *Connect → Drivers*. Si varias personas usan el mismo cluster, cada una indica en el instalador un nombre de base distinto (por ejemplo `hotel_nosql_2`).
- **MongoDB local:** instalar MongoDB Community Server; en el instalador solo pulsar Enter (usa `mongodb://127.0.0.1:27017`).

### 4. Instalar

En el Explorador: carpeta `06_app`, clic derecho en **`montar_app.ps1` → Ejecutar con PowerShell**. Si Windows no lo deja, en una terminal dentro de `06_app`:

```powershell
powershell -ExecutionPolicy Bypass -File .\montar_app.ps1
```

El script hace todo en orden y se detiene con un mensaje en rojo si algo falla:

1. Busca PostgreSQL y Node.js, pide el puerto (Enter = 5432) y la contraseña de `postgres`.
2. Crea `hotel_db` con `01_modelo_hotel.sql`, `02_datos_prueba.sql`, `07_procedimientos_funciones.sql` y `10_datos_historicos.sql` (si ya existe, pregunta antes de borrarla).
3. Aplica `20_soporte_app.sql`, `23_personal_tareas.sql` y `24_diccionario_datos.sql` y crea el usuario `hotel_app` con una contraseña aleatoria.
4. Pide la cadena de MongoDB y el nombre de la base, y escribe `06_app/.env`.
5. `npm install` y `npm run build`.
6. Crea las colecciones con su validación e índices (`21_mongo_colecciones.js`) y las llena con datos enlazados a `hotel_db` (`npm run sembrar`).

### 5. Abrir

Doble clic en **`06_app/iniciar.cmd`**: recompila y abre `http://localhost:3000`. No cerrar la ventana negra mientras se usa la app. Cuentas de prueba en [`06_app/README.md`](06_app/README.md#cuentas-de-prueba) (administración: `rosa.mamani@hotel.bo`).

Desde el celular: misma red Wi-Fi o punto de acceso y la dirección `http://192.168.x.x:3000` que muestra la consola.

### Después de un `git pull`

1. `06_app/actualizar_bd.ps1` si cambió algo en `05_nosql/` (vuelve a aplicar 20, 23 y 24 sin tocar datos).
2. `06_app/iniciar.cmd` (siempre recompila).

Para volver a los datos de demostración: `06_app/restaurar_demo.ps1`.

### Sin Windows (macOS o Linux)

```bash
createdb -U postgres hotel_db
for f in 02_modelo_transaccional/01_modelo_hotel.sql 02_modelo_transaccional/02_datos_prueba.sql \
         03_procedimientos_funciones/07_procedimientos_funciones.sql 04_data_warehouse/10_datos_historicos.sql \
         05_nosql/20_soporte_app.sql 05_nosql/23_personal_tareas.sql 05_nosql/24_diccionario_datos.sql; do
  psql -U postgres -d hotel_db -v ON_ERROR_STOP=1 -q -f "$f"
done
psql -U postgres -d hotel_db -c "alter role hotel_app password 'una-clave-larga'"
cd 06_app
cat > .env <<'EOF'
PGHOST=127.0.0.1
PGPORT=5432
PGDATABASE=hotel_db
PGUSER=hotel_app
PGPASSWORD=una-clave-larga
MONGO_URI="mongodb://127.0.0.1:27017"
MONGO_DB=hotel_nosql
HOST=0.0.0.0
PORT=3000
EOF
npm install && npm run build
npx tsx scripts/preparar_mongo.ts && npm run sembrar
npm start
```

### Si algo falla

| Mensaje | Qué hacer |
|---|---|
| `no se pudo conectar a PostgreSQL` | Contraseña o puerto de `postgres`; el servicio de PostgreSQL debe estar iniciado |
| `querySrv ...` o no conecta a Atlas | La red bloquea DNS SRV: la app ya prueba sola por DNS sobre HTTPS; si sigue, revisar *Network Access* en Atlas |
| `bad auth` en MongoDB | Usuario o contraseña de la cadena de Atlas |
| `EADDRINUSE :3000` | Ya hay una app abierta: cerrar la otra ventana negra |
| La página se ve vieja | `Ctrl + F5` |

## Data warehouse

Sobre `hotel_db` ya montada: `11_dw_crear_base.sql` conectado a `postgres`, luego `12` a `15` sobre `hotel_dw` (en `12`, la fila `conexion_oltp` de `dw.parametro_etl` trae `password=CAMBIAR`: poner la contraseña local con el `update` comentado en el script) y `16_dw_verificacion.sql` debe dar 17 de 17. Detalle en [`04_data_warehouse/README.md`](04_data_warehouse/README.md).

## Convenciones

- Scripts numerados en orden de ejecución, en minúsculas y con `create or replace` o `if not exists` para poder volver a ejecutarlos.
- Ninguna contraseña real en los scripts ni en Git (`.env` está en `.gitignore`); los instaladores las piden ocultas.
