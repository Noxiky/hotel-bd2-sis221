# Diseño dimensional del Data Warehouse

Hotel · Base de Datos II (SIS-221) · Fase 3 · base `hotel_dw`, schema `dw`

## 1. Qué queremos responder

El OLTP (`hotel_db`) contesta «¿está libre la 301 mañana?». El DW contesta preguntas de gerencia:

| # | Pregunta de negocio | Tabla de hechos |
|---|---|---|
| P1 | ¿Cuánto ingresa por mes y cuánto se devuelve por cancelaciones? | `fact_reservas` |
| P2 | ¿Cómo evolucionan la ocupación, la tarifa promedio (ADR) y el RevPAR? | `fact_ocupacion_diaria` |
| P3 | ¿Qué tipo de habitación rinde más? | `fact_ocupacion_diaria` |
| P4 | ¿Qué días de la semana se llena el hotel y cuáles quedan vacíos? | `fact_ocupacion_diaria` |
| P5 | ¿Cuántas reservas se pierden (cancelación, no presentación) y por qué canal? | `fact_reservas` |
| P6 | ¿Reservar con mucha anticipación aumenta las cancelaciones? | `fact_reservas` |
| P7 | ¿Qué pasa con el dinero de una reserva según cómo terminó? | `fact_reservas` |
| P8 | ¿Quiénes son los mejores huéspedes y cuánto pesan en el ingreso? | `fact_reservas` |
| P9 | ¿Se usan todas las habitaciones por igual? ¿Cuántas noches se pierden por mantenimiento? | `fact_ocupacion_diaria` |

Las consultas están en `18_dw_consultas_analiticas.sql`.

## 2. Grano

Una sola tabla de hechos no alcanza: los **ingresos y las cancelaciones** se miden por reserva, pero la **ocupación** se mide por noche (una reserva de 5 noches ocupa 5 días distintos y una habitación vacía no genera ninguna reserva). Por eso hay dos tablas de hechos que comparten dimensiones:

| Tabla de hechos | Grano (qué es una fila) | Tipo |
|---|---|---|
| `fact_reservas` | **Una reserva** | Transaccional |
| `fact_ocupacion_diaria` | **Una habitación en un día** (desde la primera llegada hasta la fecha de corte) | Foto periódica diaria |

Fecha de corte = último día con actividad en los datos. Las noches futuras no entran a la foto diaria; las reservas futuras sí están en `fact_reservas` con estado `CONFIRMADA`.

## 3. Modelo estrella

```mermaid
erDiagram
    dim_tiempo ||--o{ fact_reservas : "llegada / fecha de reserva"
    dim_huesped ||--o{ fact_reservas : describe
    dim_habitacion ||--o{ fact_reservas : describe
    dim_tipo_habitacion ||--o{ fact_reservas : describe
    dim_estado_reserva ||--o{ fact_reservas : describe
    dim_tiempo ||--o{ fact_ocupacion_diaria : describe
    dim_habitacion ||--o{ fact_ocupacion_diaria : describe
    dim_tipo_habitacion ||--o{ fact_ocupacion_diaria : describe

    fact_reservas {
        int id_fact_reserva PK
        int id_dim_tiempo FK
        int id_dim_tiempo_reserva FK
        int id_dim_huesped FK
        int id_dim_habitacion FK
        int id_dim_tipo FK
        int id_dim_estado FK
        int id_reserva
        varchar canal
        int noches
        int dias_anticipacion
        numeric total
        numeric monto_pagado
        numeric monto_reembolsado
        numeric ingreso_neto
        int noches_ocupadas
        int es_cancelada
        int es_no_presentada
    }
    fact_ocupacion_diaria {
        int id_fact_ocupacion PK
        int id_dim_tiempo FK
        int id_dim_habitacion FK
        int id_dim_tipo FK
        int id_reserva
        varchar estado_dia
        int noche_disponible
        int noche_ocupada
        int noche_mantenimiento
        numeric ingreso_noche
    }
    dim_tiempo {
        int id_dim_tiempo PK
        date fecha
        int anio
        int mes
        varchar nombre_mes
        varchar nombre_dia
        boolean es_fin_de_semana
        varchar temporada
    }
    dim_huesped {
        int id_dim_huesped PK
        int id_huesped
        varchar nombre_completo
        varchar documento
        varchar dominio_correo
        int estancias
        varchar segmento
    }
    dim_habitacion {
        int id_dim_habitacion PK
        int id_habitacion
        varchar numero
        int piso
        varchar tipo
    }
    dim_tipo_habitacion {
        int id_dim_tipo PK
        int id_tipo
        varchar nombre
        int capacidad
        numeric tarifa_noche
        varchar categoria_precio
    }
    dim_estado_reserva {
        int id_dim_estado PK
        varchar estado
        varchar grupo
    }
```

## 4. Dimensiones

Todas tienen clave subrogada `id_dim_*` y conservan la clave natural del OLTP.

| Dimensión | Clave natural | Atributos | Atributo derivado (lo que agrega el DW) |
|---|---|---|---|
| `dim_tiempo` | `fecha` | año, trimestre, mes, nombre del mes, `anio_mes`, día, día de la semana, nombre del día | `es_fin_de_semana` (noches de viernes y sábado), `temporada` (ALTA en julio y agosto) |
| `dim_huesped` | `id_huesped` | nombre completo, documento, correo, teléfono, estado de la cuenta, fecha de registro | `dominio_correo`, `estancias`, `segmento` (FRECUENTE ≥ 12 estancias, RECURRENTE 5–11, OCASIONAL 1–4, SIN ESTANCIAS) |
| `dim_habitacion` | `id_habitacion` | número, piso, tipo (desnormalizado), capacidad | — |
| `dim_tipo_habitacion` | `id_tipo` | nombre, capacidad, tarifa vigente | `categoria_precio` (ECONOMICA < 200, ESTANDAR < 400, PREMIUM) |
| `dim_estado_reserva` | `estado` | descripción | `grupo` (CONCRETADA, PENDIENTE, PERDIDA) |

- `dim_tiempo` se usa **dos veces** en `fact_reservas`: `id_dim_tiempo` (fecha de llegada, la principal) e `id_dim_tiempo_reserva` (día en que se hizo la reserva). Su clave es la fecha como número (`20260715`): se lee sola y no cambia entre cargas.
- `canal` (AUTOSERVICIO / RECEPCION) e `id_reserva` quedan como **dimensiones degeneradas** dentro de la tabla de hechos: no tienen más atributos que justifiquen una tabla.
- El OLTP no guarda ciudad ni país del huésped, así que no hay dimensión geográfica.

## 5. Medidas

| Tabla | Medida | Significado | ¿Se suma? |
|---|---|---|---|
| `fact_reservas` | `total` | Monto reservado (tarifa × noches) | Sí |
| | `monto_pagado`, `monto_reembolsado` | Movimientos PAGO y REEMBOLSO de la billetera para esa reserva | Sí |
| | `ingreso_neto` | Pagado − reembolsado: lo que de verdad le quedó al hotel | Sí |
| | `noches`, `noches_ocupadas`, `cantidad_personas` | Noches reservadas y noches que sí se usaron | Sí |
| | `es_cancelada`, `es_no_presentada` | 1 o 0: sumarlas da la cantidad; dividir entre el conteo da la tasa | Sí |
| | `dias_anticipacion` | Llegada − fecha de reserva | Promedio |
| | `tarifa_aplicada` | Tarifa cobrada por noche en esa reserva | Promedio |
| `fact_ocupacion_diaria` | `noche_disponible` | 1 si la habitación se podía vender esa noche (0 si estaba en mantenimiento) | Sí |
| | `noche_ocupada`, `noche_mantenimiento` | 1 o 0 | Sí |
| | `ingreso_noche` | Tarifa cobrada si estuvo ocupada | Sí |

Indicadores que salen de ahí: **ocupación** = Σ noche_ocupada / Σ noche_disponible · **ADR** = Σ ingreso_noche / Σ noche_ocupada · **RevPAR** = Σ ingreso_noche / Σ noche_disponible.

`fact_reservas` guarda la `tarifa_aplicada` de cada reserva porque la tarifa cambia (en temporada alta sube); `dim_tipo_habitacion.tarifa_noche` es solo la tarifa vigente hoy.

## 6. Arquitectura medallón

```
hotel_db (OLTP) ──dblink──▶ BRONCE ──▶ PLATA ──▶ ORO ──▶ consultas / Power BI
                            copia cruda   limpia y    modelo
                            + fecha_carga validada    estrella
```

| Capa | Tablas | Qué hace |
|---|---|---|
| Bronce | 10 `bronce_*` | Copia tal cual del OLTP, sin restricciones. No se copia `contrasena_hash` |
| Plata | 6 `plata_*` + `errores_calidad` + `log_calidad` | Limpia, unifica duplicados, descarta lo inválido y lo deja registrado con su motivo |
| Oro | 5 `dim_*` + 2 `fact_*` | Modelo estrella listo para analizar |

## 7. Calidad de datos en plata

| Acción | Qué significa | Ejemplos |
|---|---|---|
| `CORREGIDO` | Pasa a plata ya limpio | `' carlos '` → `Carlos`, `+591 70333444` → `70333444`, teléfono vacío → `SIN TELEFONO` |
| `UNIFICADO` | Dos cuentas de la misma persona (mismo documento) quedan como un huésped; sus reservas se suman | `6677889` y `6677889 LP` |
| `DESCARTADO` | No pasa a plata | Salida anterior a la llegada, total ≠ tarifa × noches, reserva sin huésped (huérfana), correo inválido, fecha futura |
| `OBSERVADO` | Pasa, pero conviene revisarlo en el OLTP | Reserva finalizada sin estancia, reserva sin pago |

Con los datos reales del OLTP la calidad es 100 % (30 cuentas → 29 huéspedes, 10 correcciones): el OLTP ya está protegido por 22 `check`, 19 FK y los triggers de la fase 2. `17_dw_prueba_calidad.sql` mete 21 registros sucios en bronce para demostrar que plata los detecta.

## 8. Qué mejoramos respecto al ejemplo de clase (TecnoGames)

| En clase | En este proyecto | Por qué |
|---|---|---|
| El OLTP se simulaba con `union all` | Se lee el OLTP real con `dblink`, en una base aparte | Es un DW de verdad: se recarga cuando cambia el hotel |
| Una tabla de hechos | Dos tablas de hechos con dimensiones compartidas | Ingresos y ocupación tienen granos distintos |
| `total` de la cabecera repetido en cada detalle (al sumar se duplicaba) | Cada medida está en su grano; se verifica contra el OLTP | Las sumas cuadran al centavo |
| El `exception` guardaba el error y hacía `raise`: la transacción se revertía y el error se perdía | Los 4 pasos van en un bloque; si falla se revierte el bloque, se guarda el error y el DW conserva la última carga buena | Carga atómica y log confiable |
| Duración con `current_timestamp` (siempre 0, es la hora de inicio de la transacción) | `clock_timestamp()` | Mide el tiempo real de cada tabla |
| Nombre del mes con `to_char(fecha, 'Month')` (sale en inglés) | Nombres en español con un arreglo | El tablero queda en español |
| Limpieza con `update` sobre plata después de cargar | Las reglas se evalúan antes de insertar y plata tiene `check` | A plata nunca entra un dato inválido |
| Sin verificación | `16_dw_verificacion.sql`: 17 pruebas OK / FALLO contra el OLTP | Demuestra que el DW dice lo mismo que el sistema |

## 9. Limitaciones conocidas

- Carga completa (truncate + insert) en cada ejecución: con este volumen tarda unos segundos. Si creciera, el siguiente paso es carga incremental por `fecha_registro`.
- Las dimensiones se recargan enteras: no se guarda la historia de cambios de atributos (por ejemplo, si un huésped cambia de segmento).
- Las solicitudes rechazadas por falta de habitación (`HT002`) no quedan guardadas en el OLTP, así que el DW no puede medir la demanda no atendida.
- Recargas y retiros de billetera llegan hasta plata (`plata_movimientos`) pero todavía no tienen tabla de hechos propia.
