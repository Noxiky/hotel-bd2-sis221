# Hotel · Fase 3 · Data Warehouse (defensa 17 nov)

Base de Datos II · SIS-221 · PostgreSQL 18 · bases `hotel_db` (OLTP) y `hotel_dw` (DW, schema `dw`)

Arquitectura medallón: **bronce** (copia cruda con `dblink`) → **plata** (limpieza y calidad) → **oro** (modelo estrella con 5 dimensiones y 2 tablas de hechos). El diseño y sus decisiones están en [`diseno.md`](diseno.md).

## Orden de ejecución

En pgAdmin, después de los scripts 00–07 de las fases anteriores:

| # | Script | Base | Qué hace |
|---|---|---|---|
| 10 | `10_datos_historicos.sql` | hotel_db | Simula la operación del hotel del 1/05 al 16/11/2026 usando los procedimientos de la fase 2 (reloj con `app.ahora`, semilla fija). **Una sola vez** |
| 11 | `11_dw_crear_base.sql` | postgres | Crea `hotel_dw` |
| 12 | `12_dw_bronce.sql` | hotel_dw | Schema `dw`, `dblink`, parámetros, `log_etl`, 10 tablas `bronce_*` y `dw.etl_cargar_bronce()` |
| 13 | `13_dw_plata.sql` | hotel_dw | Funciones de limpieza, `errores_calidad`, `log_calidad`, 6 tablas `plata_*` y `dw.etl_cargar_plata()` |
| 14 | `14_dw_oro.sql` | hotel_dw | 5 dimensiones, 2 tablas de hechos, `dw.etl_cargar_dimensiones()` y `dw.etl_cargar_hechos()` |
| 15 | `15_dw_etl.sql` | hotel_dw | `dw.etl_ejecutar_todo()`: ejecuta las 4 cargas y deja el log |
| 16 | `16_dw_verificacion.sql` | hotel_dw | 17 pruebas OK / FALLO contra el OLTP y los conteos esperados. Solo consulta |
| 17 | `17_dw_prueba_calidad.sql` | hotel_dw | 21 registros sucios en bronce para demostrar la calidad de datos (`begin … rollback`) |
| 18 | `18_dw_consultas_analiticas.sql` | hotel_dw | 11 preguntas de negocio |
| 19 | `19_dw_demo_defensa.sql` | hotel_dw | Demo en vivo por bloques (seleccionar + F5) |

- **Conexión `dblink`:** el script lleva `password=CAMBIAR`. Si tu PostgreSQL pide contraseña, ponla solo en tu base local con el `update dw.parametro_etl …` que está comentado en `12` (no se sube al repo).
- `12` a `16` se pueden volver a ejecutar sin errores. `10` no: si ya corrió, avisa y se detiene.
- `10` deja `hotel_db` al 16/11/2026 (cierra las estancias que el script `02` dejó abiertas). Por eso **`08` y `09` de la fase 2 se ejecutan antes de `10`**; después esperan datos que ya cambiaron. Para repetirlos, recrear `hotel_db` con 00, 01, 02 y 07.
- Después de la primera vez, para refrescar el DW basta: `call dw.etl_ejecutar_todo();`

## Resultado verificado

Corrido de principio a fin sobre `hotel_db` y `hotel_dw` recién creadas:

| Qué | Resultado |
|---|---|
| `10` | 357 reservas (258 finalizadas, 63 canceladas, 23 no presentadas, 12 confirmadas, 1 en curso), 782 movimientos, 16 mantenimientos. `fn_conciliar_billetera()`: las 30 billeteras cuadran. Ninguna habitación con dos estancias la misma noche |
| Bronce | 1 499 filas en 10 tablas |
| Plata | 29 huéspedes (30 cuentas, 1 duplicada unificada), 357 reservas, 782 movimientos, 16 mantenimientos. 11 problemas registrados (10 corregidos, 1 unificado), calidad 100 % |
| Oro | `dim_tiempo` 245 · `dim_huesped` 29 · `dim_habitacion` 10 · `dim_tipo_habitacion` 4 · `dim_estado_reserva` 5 · `fact_reservas` 357 · `fact_ocupacion_diaria` 1 990 |
| `15` | ETL completo en 3 a 7 segundos; 24 registros en `log_etl` por ejecución |
| `16` | **17 de 17 pruebas OK** y 13 de 13 conteos esperados |
| `17` | Detecta los 21 registros sucios; después del `rollback` no queda ninguno |
| ETL con error forzado | Queda `ERROR` en `log_etl` y el DW conserva la última carga correcta |

## Decisiones de carga

| Tema | Regla |
|---|---|
| Fecha de corte del DW | Es el último día con actividad (última reserva registrada, última salida o última llegada atendida), no el reloj del equipo; `16` usa la misma regla, así `fact_ocupacion_diaria` no cambia de tamaño según el día en que se ejecute |
| Conexión al OLTP | Antes de cargar, `12` prueba la conexión `dblink`; si falla, indica que hay que configurar la contraseña en `dw.parametro_etl` |

Resultado sobre bases recién creadas: `08` 53/53, `16` **17/17 OK y 13/13 conteos**, ninguna anticipación negativa y una auditoría de reglas de negocio sobre los datos de `10` sin ninguna violación (horarios de ingreso y salida, reembolsos 100/50 % según la anticipación, no-show sin estancia, mantenimientos sin reservas cruzadas, capacidad, billeteras que cuadran).

## Qué hay

### Procedimientos y funciones (schema `dw`)

| Objeto | Qué hace |
|---|---|
| `etl_cargar_bronce()` | `truncate` + `insert` desde el OLTP con `dblink`; conteo por tabla con `get diagnostics` |
| `etl_cargar_plata()` | Registra los problemas, inserta limpio lo no descartado, unifica cuentas duplicadas con `row_number()` y calcula el % de calidad |
| `etl_cargar_dimensiones()` | Carga las 5 dimensiones (segmento y categoría de precio con `case`) |
| `etl_cargar_hechos()` | Carga las 2 tablas de hechos y verifica que cuadren con plata; si no, cancela la carga |
| `etl_ejecutar_todo()` | Orquesta todo. Carga atómica: si un paso falla, el DW queda como estaba y el error queda en el log |
| `fn_limpiar_texto`, `fn_limpiar_documento`, `fn_limpiar_telefono`, `fn_conexion_oltp` | Auxiliares |

### Tablas de control

| Tabla | Para qué |
|---|---|
| `log_etl` | Paso, estado, mensaje, registros, inicio y fin de cada tabla cargada y de cada ejecución |
| `errores_calidad` | Registro, problema, acción (`DESCARTADO`, `CORREGIDO`, `UNIFICADO`, `OBSERVADO`) y dato original |
| `log_calidad` | Registros totales, válidos, inválidos y % de calidad por tabla en cada carga |
| `parametro_etl` | Cadena de conexión al OLTP |

## Qué dicen los datos (interpretación para la defensa)

Resultados de `18_dw_consultas_analiticas.sql` con los datos del repositorio:

| Hallazgo | Dato | Decisión que proponemos |
|---|---|---|
| El hotel tiene temporada alta marcada | Julio y agosto: 42–45 % de ocupación y RevPAR de Bs 141–149; mayo y junio: 21–22 % y Bs 61–68 | Mantener la tarifa alta en julio y agosto; en mayo y junio lanzar promociones en vez de subir precios |
| La semana está desbalanceada | Viernes 49,6 % y sábado 42,2 %; miércoles y jueves 25 % | Paquete «entre semana» (tercera noche con descuento) para miércoles y jueves |
| La SUITE es la que más rinde | 2 habitaciones generan el 33 % del ingreso (RevPAR Bs 179 contra Bs 84 de la SIMPLE) | Si se amplía o remodela, priorizar suites |
| La SIMPLE es la más pedida y la que menos deja | 45 % de ocupación, la más alta, con solo 2 habitaciones | Revisar su tarifa: hay demanda para subirla |
| Reservar con anticipación trae cancelaciones | 0–2 días antes: 2 % de cancelación; 3 días o más: 21–24 %. Se devolvieron Bs 47 845 | Recordatorio 3 días antes y política de reembolso más estricta para reservas anticipadas |
| El autoservicio falla más | Cancela 20 % y no se presenta 8 %; por recepción, 13 % y 4 % | Confirmación por correo o teléfono el día anterior para reservas hechas por el huésped |
| Las no presentaciones dejan dinero pero vacían la habitación | 23 reservas, Bs 19 070 cobrados sin dar el servicio | Liberar y revender la habitación después de las 23:59 |
| Pocos huéspedes sostienen el hotel | 7 huéspedes FRECUENTES (24 %) aportan el 55 % del ingreso neto | Programa de fidelidad para el segmento FRECUENTE; cupón de regreso para los OCASIONALES |
| Las habitaciones no se usan por igual | DOBLE: la 103 al 52 % y la 201 al 12 %. `sp_reservar` asigna siempre el número más bajo | Rotar la asignación para repartir el desgaste |

## Power BI y presentación

- Tablero: [`powerbi/pbip/hotel.pbip`](powerbi/pbip/) conectado directo a `hotel_dw` en PostgreSQL (modo Import; ver `guia_powerbi.md`). [`powerbi/hotel_dw.pbix`](powerbi/) es la misma versión leyendo `hotel_dw_oro.xlsx`.
- Presentación y guion de la defensa: `presentacion/presentacion_fase3_dw.html` y `presentacion/Guion de Defensa - Fase 3.pdf`.
