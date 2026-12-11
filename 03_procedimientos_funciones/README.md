# Hotel · Fase 2 · Procedimientos, funciones y triggers (10 nov)

Base de Datos II · SIS-221 · PostgreSQL 18 · base `hotel_db`

## Orden de ejecución

| # | Script | Qué hace |
|---|---|---|
| 00–06 | `../02_modelo_transaccional/` | Base, 12 tablas, datos y pruebas de la fase 1 |
| 07 | `07_procedimientos_funciones.sql` | 14 procedimientos, 13 funciones, 6 triggers; al final lista lo creado desde el catálogo |
| 08 | `08_pruebas_procedimientos.sql` | 53 pruebas OK / FALLO dentro de `begin … rollback` (no deja datos) |
| 09 | `09_demo_defensa.sql` | Demo en vivo por bloques (seleccionar + F5), también con `rollback` al final; incluye cómo probar la concurrencia con dos ventanas |

`07` se puede volver a ejecutar sin errores (`create or replace`).

## Resultado verificado

- `08`: **53 de 53 OK**, corriendo después de 00–06 y también solo con 01 + 02.
- Concurrencia con dos sesiones reales: con dos suites libres, A toma la 301 y B la 302 sin esperar; con una sola libre, B recibe `HT002` en 0.1 s.
- `09`: todos los bloques dan el resultado o el error esperado.

## Qué hay

### Procedimientos (`sp_*`)

| Procedimiento | Rol | Reglas |
|---|---|---|
| `sp_reservar` | Huésped / recepción | RN-15, 17, 18, 19, 20, 22, 38 |
| `sp_cancelar` | Titular / recepción / admin | RN-32, 35, 36 (100 % si cancela el hotel) |
| `sp_registrar_ingreso` | Recepción | RN-16, 23 (documento), 24, 25 (reasignación), 30 |
| `sp_registrar_salida` | Recepción | RN-26, 31 |
| `sp_marcar_no_presentadas` | Programado 23:59 | RN-33 |
| `sp_registrar_movimiento` | Interno | RN-10, 11 (único que toca el saldo) |
| `sp_recargar_billetera` / `sp_retirar_efectivo` | Recepción | RN-09, 13 |
| `sp_terminar_limpieza` | Recepción | RN-27, 29 |
| `sp_programar_mantenimiento` / `sp_finalizar_mantenimiento` | Administrador | RN-28, 40 · relación N:M con `tipo_mantenimiento` |
| `sp_fuera_de_servicio` | Administrador | RN-27, 28 |
| `sp_registrar_acceso` / `sp_desbloquear_usuario` | Sistema / admin | RN-04, 05, 07 |

### Funciones (`fn_*`)

`fn_habitaciones_disponibles`, `fn_calcular_total`, `fn_porcentaje_reembolso`, `fn_saldo`, `fn_conciliar_billetera`, `fn_ocupacion_dia`, `fn_transicion_habitacion_valida`, `fn_exigir_rol`, y auxiliares `fn_ahora`, `fn_hoy`, `fn_noches`, `fn_rol_usuario`, `fn_set_usuario_actual`.

`fn_ahora()` lee `app.ahora` si está definido; así las pruebas y la demo fijan el reloj (`select set_config('app.ahora', '2026-11-10 15:00', true);`).

### Triggers

| Trigger | Momento | Regla |
|---|---|---|
| `trg_habitacion_validar_transicion` | BEFORE UPDATE OF estado | Transiciones válidas; RN-28 |
| `trg_habitacion_historial` | AFTER UPDATE OF estado | RN-29; exige `app.id_usuario` (HT004 si falta) |
| `trg_reserva_transicion` | BEFORE UPDATE | RN-30 a RN-34; estados finales inmutables |
| `trg_reserva_validar_insert` | BEFORE INSERT | RN-17, 19, 22 aunque no se use `sp_reservar` |
| `trg_movimiento_inmutable`, `trg_historial_inmutable` | BEFORE UPDATE/DELETE | RN-12, 29 |

### Códigos de error

| SQLSTATE | Significado |
|---|---|
| HT001 | Saldo insuficiente |
| HT002 | Sin disponibilidad |
| HT003 | Estado o transición de habitación no permitido |
| HT004 | Operación no permitida (rol, inmutabilidad, cambio sin responsable) |
| HT005 | El estado de la reserva no permite la operación |
| HT006 | Datos inválidos o inexistentes |
| HT007 | Cuenta bloqueada o dada de baja |

## Notas de diseño

- Convenciones: nombres `sp_*` / `fn_*`, códigos HT00x, un único procedimiento para el dinero, historial por trigger y `skip locked`; todo sobre `01_modelo_hotel.sql`, verificado con `08`.
- `usuario.estado` usa `ACTIVA / BLOQUEADA / BAJA`; `mantenimiento.fecha_fin` es obligatoria y cada mantenimiento tiene `tipo_mantenimiento` (relación N:M).
- `sp_registrar_acceso` no lanza excepción: un `raise` desharía el registro del intento fallido. HT007 lo lanza `fn_exigir_rol` cuando una cuenta bloqueada intenta operar.
- En `sp_reservar` el INSERT de la reserva va antes del PAGO porque `movimiento_billetera.id_reserva` es FK; al ser una sola transacción el resultado es el mismo.
- Limitación: el tipo de movimiento `AJUSTE` no indica si suma o resta, así que ningún procedimiento lo usa.
