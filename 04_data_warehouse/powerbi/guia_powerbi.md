# Guía para armar el tablero de Power BI

Hotel · Base de Datos II (SIS-221) · Fase 3

## 0. El tablero ya está armado

| Archivo | Qué es |
|---|---|
| `hotel_dw.pbix` | El tablero: 2 páginas, 9 relaciones y 15 medidas. Se abre con Power BI Desktop y **ya trae los datos adentro**, no hace falta PostgreSQL para verlo |
| `captura_1_ingresos_y_reservas.jpg`, `captura_2_ocupacion.jpg` | Cómo se ve cada página (para la presentación o para quien no tenga Power BI) |
| `hotel_dw_oro.xlsx` | Copia de la capa oro de la que lee el tablero |
| `tema_hotel.json` | Tema de colores (dorado y turquesa, como las presentaciones de las fases 1 y 2) |

El `.pbix` lee del Excel con la ruta `C:\Parcial\hotel\repo\04_data_warehouse\powerbi\hotel_dw_oro.xlsx`. Para **Actualizar** en otra PC: *Transformar datos → Configuración de origen de datos → Cambiar origen* y elegir el Excel de esta carpeta. Para verlo no hace falta cambiar nada.

El resto de esta guía explica cómo está construido (sirve para defenderlo o para rehacerlo conectado a PostgreSQL).

## Versión conectada a PostgreSQL (proyecto `.pbip`)

`pbip/hotel.pbip` es el mismo tablero (las mismas 2 páginas y visuales) con el modelo semántico en texto (TMDL) y conectado directo a `hotel_dw` en PostgreSQL. Lo genera `generar_pbip_postgres.py` a partir del reporte que trae `hotel_dw.pbix`: las 7 tablas del schema `dw`, las 9 relaciones y las 15 medidas de abajo.

1. Correr los scripts 10 a 15 (ver `../README.md`).
2. Abrir `pbip/hotel.pbip` con Power BI Desktop y pulsar **Actualizar**.
3. La primera vez pide credenciales: pestaña **Base de datos**, usuario `postgres` y tu contraseña local (Power BI la guarda en tu PC, no en el repositorio). Si da error de SSL: *Archivo → Opciones → Configuración de origen de datos → Editar permisos* y desmarcar **Cifrar conexiones**.
4. Demo en vivo: bloque 2 y bloque 4 de `19_dw_demo_defensa.sql` → **Actualizar** → `Reservas` pasa de 357 a 358.

El servidor y la base son parámetros (`Servidor` = `localhost`, `BaseDatos` = `hotel_dw`): se cambian en *Transformar datos → Editar parámetros*, o regenerando con `python generar_pbip_postgres.py localhost:5433`.

Power BI Desktop abre el proyecto, carga el modelo y enlaza todos los visuales (verificado); los datos aparecen después de ingresar la contraseña y actualizar.

## 1. Cargar los datos (elegir una opción)

### Opción A · Sin base de datos: el Excel de esta carpeta

`hotel_dw_oro.xlsx` es una copia de la capa oro (5 dimensiones y 2 tablas de hechos, una hoja por tabla) tomada después de la última carga. Sirve para armar el tablero en cualquier PC sin instalar PostgreSQL.

1. Power BI Desktop → **Obtener datos → Libro de Excel** → elegir `hotel_dw_oro.xlsx`.
2. Marcar las 7 hojas → **Cargar**.

### Opción B · Conectado a PostgreSQL (la que se muestra en la defensa)

Requiere haber corrido los scripts 10 a 15 (ver `../README.md`).

1. **Obtener datos → Base de datos PostgreSQL** → Servidor `localhost` · Base de datos `hotel_dw` · modo **Importar**.
2. Usuario `postgres` y la contraseña local. Si da error de SSL: *Archivo → Opciones → Configuración de origen de datos → Editar permisos* y desmarcar **Cifrar conexiones**.
3. Marcar las 7 tablas `dw.dim_*` y `dw.fact_*` → **Cargar**.
4. Power BI las nombra `dw dim_tiempo`, `dw fact_reservas`, etc. Renombrarlas quitando `dw ` (doble clic sobre el nombre) para que las medidas de abajo funcionen tal cual.

Con la opción B, después de `call dw.etl_ejecutar_todo();` basta pulsar **Actualizar** y el tablero muestra los datos nuevos (eso es la demo en vivo).

## 2. Relaciones (vista de modelo)

Todas de **varios a uno**, dirección de filtro única (de la dimensión al hecho). Borrar cualquier relación que Power BI haya detectado y no esté en esta lista.

| Desde (varios) | Hacia (uno) | Estado |
|---|---|---|
| `fact_reservas[id_dim_tiempo]` | `dim_tiempo[id_dim_tiempo]` | Activa (fecha de llegada) |
| `fact_reservas[id_dim_tiempo_reserva]` | `dim_tiempo[id_dim_tiempo]` | **Inactiva** (fecha en que se reservó) |
| `fact_reservas[id_dim_huesped]` | `dim_huesped[id_dim_huesped]` | Activa |
| `fact_reservas[id_dim_habitacion]` | `dim_habitacion[id_dim_habitacion]` | Activa |
| `fact_reservas[id_dim_tipo]` | `dim_tipo_habitacion[id_dim_tipo]` | Activa |
| `fact_reservas[id_dim_estado]` | `dim_estado_reserva[id_dim_estado]` | Activa |
| `fact_ocupacion_diaria[id_dim_tiempo]` | `dim_tiempo[id_dim_tiempo]` | Activa |
| `fact_ocupacion_diaria[id_dim_habitacion]` | `dim_habitacion[id_dim_habitacion]` | Activa |
| `fact_ocupacion_diaria[id_dim_tipo]` | `dim_tipo_habitacion[id_dim_tipo]` | Activa |

No relacionar las dos tablas de hechos entre sí ni `dim_habitacion` con `dim_tipo_habitacion`: las dimensiones compartidas ya hacen que un mismo filtro (mes, tipo, habitación) afecte a los dos hechos.

Ajustes en `dim_tiempo` (vista de datos → seleccionar la columna → **Ordenar por columna**):

- `nombre_mes` ordenar por `mes`.
- `nombre_dia` ordenar por `dia_semana`.
- `anio_mes` ya ordena bien solo (`2026-05`, `2026-06`, …).

## 3. Medidas DAX

Crear una tabla vacía llamada `Medidas` (*Especificar datos → Cargar*) y dentro de ella **Nueva medida**:

```dax
Reservas = COUNTROWS(fact_reservas)

Monto Reservado = SUM(fact_reservas[total])

Monto Reembolsado = SUM(fact_reservas[monto_reembolsado])

Ingreso Neto = SUM(fact_reservas[ingreso_neto])

Ticket Promedio = DIVIDE([Ingreso Neto], [Reservas])

Tasa de Cancelacion = DIVIDE(SUM(fact_reservas[es_cancelada]), [Reservas])

Tasa de No Presentacion = DIVIDE(SUM(fact_reservas[es_no_presentada]), [Reservas])

Noches Ocupadas = SUM(fact_ocupacion_diaria[noche_ocupada])

Noches Disponibles = SUM(fact_ocupacion_diaria[noche_disponible])

Noches en Mantenimiento = SUM(fact_ocupacion_diaria[noche_mantenimiento])

Ocupacion = DIVIDE([Noches Ocupadas], [Noches Disponibles])

Ingreso Alojamiento = SUM(fact_ocupacion_diaria[ingreso_noche])

ADR = DIVIDE([Ingreso Alojamiento], [Noches Ocupadas])

RevPAR = DIVIDE([Ingreso Alojamiento], [Noches Disponibles])

Reservas por Fecha de Reserva =
CALCULATE(
    [Reservas],
    USERELATIONSHIP(fact_reservas[id_dim_tiempo_reserva], dim_tiempo[id_dim_tiempo])
)
```

Formato: `Tasa de Cancelacion`, `Tasa de No Presentacion` y `Ocupacion` como **porcentaje** con 1 decimal; los montos, `ADR` y `RevPAR` como número con 2 decimales.

`DIVIDE` en vez de `/` evita el error cuando un filtro deja el denominador en cero. `USERELATIONSHIP` activa la relación inactiva solo para esa medida.

### Valores de control

Sin ningún filtro, las tarjetas tienen que mostrar exactamente esto (son los mismos números de `16_dw_verificacion.sql` y `18_dw_consultas_analiticas.sql`):

| Medida | Valor |
|---|---|
| Reservas | 357 |
| Monto Reservado | 291 020,00 |
| Monto Reembolsado | 47 845,00 |
| Ingreso Neto | 243 175,00 |
| Ticket Promedio | 681,16 |
| Tasa de Cancelacion | 17,6 % |
| Tasa de No Presentacion | 6,4 % |
| Noches Ocupadas / Disponibles | 671 / 1 959 |
| Ocupacion | 34,3 % |
| Ingreso Alojamiento | 212 280,00 |
| ADR | 316,36 |
| RevPAR | 108,36 |

Si un número no coincide, casi siempre es una relación mal puesta o duplicada.

## 4. Las 2 páginas del tablero

### Página 1 · Ingresos y reservas

| Visual | Campos | Qué muestra |
|---|---|---|
| 5 tarjetas | `Ingreso Neto`, `Reservas`, `Ticket Promedio`, `Tasa de Cancelacion`, `Tasa de No Presentacion` | Resumen |
| Gráfico de líneas | Eje `dim_tiempo[anio_mes]` · Valores `Ingreso Neto` y `Monto Reembolsado` | Temporada alta en julio y agosto; cuánto se devuelve cada mes |
| Columnas agrupadas | Eje `dim_tipo_habitacion[nombre]` · Valor `Ingreso Neto` | La SUITE es la que más aporta |
| Anillo | Leyenda `dim_estado_reserva[grupo]` · Valor `Reservas` | Concretadas, pendientes y perdidas |
| Barras agrupadas | Eje `fact_reservas[canal]` · Valores `Tasa de Cancelacion` y `Tasa de No Presentacion` | El autoservicio cancela y falta más |
| Tabla | `dim_huesped[nombre_completo]`, `dim_huesped[segmento]`, `Reservas`, `Ingreso Neto`, `Tasa de Cancelacion` (ordenada por ingreso) | Mejores huéspedes |
| Segmentaciones | `dim_tiempo[temporada]`, `dim_tipo_habitacion[nombre]` | Filtros |

### Página 2 · Ocupación

| Visual | Campos | Qué muestra |
|---|---|---|
| 5 tarjetas | `Ocupacion`, `ADR`, `RevPAR`, `Noches Ocupadas`, `Noches en Mantenimiento` | Indicadores hoteleros |
| Líneas y columnas | Eje `dim_tiempo[anio_mes]` · Columnas `RevPAR` · Línea `Ocupacion` | Evolución mensual |
| Columnas | Eje `dim_tiempo[nombre_dia]` · Valor `Ocupacion` | Viernes y sábado llenos; miércoles y jueves flojos |
| 2 gráficos de barras | Eje `dim_tipo_habitacion[nombre]` · Valor `Ocupacion` en uno y `RevPAR` en el otro | SIMPLE: la más ocupada; SUITE: la que más rinde |
| Tabla | `dim_habitacion[tipo]`, `dim_habitacion[numero]`, `Ocupacion`, `Noches Ocupadas`, `Noches en Mantenimiento`, `Ingreso Alojamiento` | Uso desigual: la 103 al 52 % y la 201 al 12 % |
| Segmentaciones | `dim_tiempo[temporada]`, `dim_tipo_habitacion[nombre]` | Filtros |

La interpretación de cada hallazgo y la decisión de negocio que proponemos están en la tabla «Qué dicen los datos» de `../README.md`.

## 5. Para la defensa

1. Mostrar el tablero con los valores de control.
2. Correr el bloque 2 y el bloque 4 de `19_dw_demo_defensa.sql` (reserva nueva + ETL).
3. Pulsar **Actualizar** en Power BI: `Reservas` pasa de 357 a 358. Esto solo funciona con el tablero conectado a PostgreSQL (opción B); el `.pbix` de esta carpeta lee del Excel y muestra la foto de 357 reservas.
