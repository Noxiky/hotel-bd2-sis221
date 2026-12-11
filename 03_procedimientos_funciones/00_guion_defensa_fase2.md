# Guion de la defensa 2: Procedimientos, funciones y triggers (10 min)

Abrir `presentacion_fase2_procedimientos.html` en Chrome. **F** pantalla completa · **→ / ←** avanzar · **1–9** saltar · **L** modo claro.
Reparto por integrante: `Guion de Defensa - Fase 2.pdf` (Anton: 1, 2, 8 · Kael: 3, 4 · Jhon: 5, 6, 7).

| # | Diapositiva | Tiempo |
|---|---|---|
| 1 | Portada | 0:20 |
| 2 | 01 · Procedimientos | 1:10 |
| 3 | 02 · Funciones | 1:10 |
| 4 | 03 · Billetera y atomicidad | 1:10 |
| 5 | 04 · Triggers sobre habitacion | 1:20 |
| 6 | 05 · Políticas: reembolso y estados finales | 1:10 |
| 7 | 06 · sp_reservar paso a paso | 1:30 |
| 8 | 07 · Excepciones propias | 0:50 |
| 9 | 08 · Pruebas y siguientes fases | 0:50 |

## 1. Portada
- Fase 2: la lógica de negocio vive en PostgreSQL. El diagrama de la derecha es el recorrido de un `CALL sp_reservar` hasta el `COMMIT`.

## 2. Procedimientos
Clic en cada chip: `sp_reservar`, `sp_registrar_movimiento`, `sp_programar_mantenimiento`.
- 14 procedimientos en 4 grupos: operación, dinero, habitaciones y cuentas.
- Un `CALL` es una transacción: si algo lanza un error HT00x, se revierte el procedimiento entero (RN-20).
- `sp_reservar` es el más completo; `sp_registrar_movimiento` es el único que modifica el saldo.
- Cada procedimiento valida el rol con `fn_exigir_rol`.

## 3. Funciones
Mover el deslizador por debajo de 48 h; cambiar tipo y noches.
- Las funciones calculan o consultan; no modifican datos. Se usan dentro de un `select`.
- `fn_porcentaje_reembolso`: la política del 100 % / 50 % vive solo aquí; si gerencia la cambia, no se toca `sp_cancelar`.
- `fn_habitaciones_disponibles`: excluye reservas CONFIRMADA / EN_CURSO y mantenimientos que se cruzan.
- Función vs procedimiento: `select fn_saldo(4)` devuelve un valor; `call sp_reservar(…)` ejecuta la operación.

## 4. Billetera y atomicidad
Clic: Ana (COMMIT), Diego (HT001), recargar a Diego y volver a intentar.
- Diego tiene 400 y la suite cuesta 1100: `HT001` en el pago y el INSERT de la reserva también se revierte.
- `sp_registrar_movimiento` bloquea la fila de la billetera (`for update`), verifica el saldo y hace INSERT + UPDATE juntos.
- `movimiento_billetera` es de solo inserción (trigger, RN-12).

## 5. Triggers sobre habitacion
Clic: 301 → `sp_programar_mantenimiento` (HT003). 102 → mantenimiento PLOMERIA, luego PINTURA (N:M), PINTURA otra vez (EXCLUDE), finalizar dos veces. `UPDATE directo` (HT004).
- BEFORE `trg_habitacion_validar_transicion`: solo transiciones válidas; OCUPADA → MANTENIMIENTO prohibido (RN-28).
- AFTER `trg_habitacion_historial`: escribe el historial con el responsable tomado de `app.id_usuario` (RN-29). Un UPDATE fuera de los `sp_*` no tiene responsable y se rechaza.
- Mantenimiento N:M: una habitación puede tener varios tipos a la vez; el mismo tipo no se repite en fechas cruzadas.

## 6. Políticas
Mover el deslizador; clic en los cuatro botones.
- Reembolso: 100 % con 48 h o más antes del ingreso (14:00), 50 % con menos. Pruebas reales: 600 de 600 y 550 de 1100.
- `sp_cancelar` sobre una reserva cancelada: HT005 del procedimiento. UPDATE directo: HT005 del trigger (RN-34).
- No-show: `sp_marcar_no_presentadas` a las 23:59, sin reembolso; antes de esa hora se rechaza. Se programa con `pg_cron` (`59 23 * * *`) o con el programador de tareas.

## 7. sp_reservar paso a paso
Clic: Ana, Diego. Después «2 suites libres» y «1 suite libre».
- Orden real: rol → validaciones → `select … for update skip locked` → total → INSERT reserva → PAGO → COMMIT.
- La reserva se inserta antes del pago porque el movimiento tiene FK a la reserva; al ser una transacción, el resultado es el mismo.
- `skip locked`: dos sesiones a la vez no se esperan; cada una toma una habitación distinta. Con una sola libre, la segunda recibe HT002 al instante. Si aun así se cruzaran, el EXCLUDE de la fase 1 rechaza a una.

## 8. Excepciones
Clic en cada código.
- 7 códigos HT001–HT007 lanzados con `raise exception … using errcode`.
- La app captura el código y muestra un mensaje para el usuario, sin exponer el error técnico.
- Mensajes reales tomados de `08_pruebas_procedimientos.sql`.

## 9. Pruebas y cierre
- 53 pruebas en 7 grupos, todas OK, dentro de `begin … rollback`.
- Las restricciones de la fase 1 siguen siendo la última barrera (grupo G).
- Bloqueo de cuenta tras 5 intentos; no-show a las 23:59.
- Siguen el Data Warehouse (17/11) y NoSQL (24/11).

## Preguntas probables
- **¿Función o procedimiento?** La función devuelve un valor o tabla y se usa en un `select`; no debe modificar datos. El procedimiento se invoca con `call`, tiene parámetros `INOUT` y ejecuta la operación de negocio como una transacción.
- **¿Cómo es atómica la reserva?** Todo `sp_reservar` corre en la transacción del `CALL`; si el pago lanza HT001, se revierte también el INSERT de la reserva.
- **¿Por qué el historial lo escribe un trigger?** Ninguna vía de modificación puede olvidarlo; si falta el responsable, la base rechaza el cambio.
- **¿Qué es `app.id_usuario`?** Una variable de sesión que el procedimiento fija con `set_config(…, true)`; dura solo hasta el final de la transacción.
- **¿Por qué el no-show no es un trigger?** Un trigger reacciona a cambios de datos, no a la hora; se programa a las 23:59.
- **¿Por qué `sp_registrar_acceso` no lanza error?** Un `raise` desharía el INSERT del intento fallido y el contador nunca llegaría a 5.
- **¿Dos personas reservan la última habitación a la vez?** `for update skip locked`: la segunda no espera y recibe HT002; el EXCLUDE es la última barrera.
- **¿Dónde está la política de reembolso?** Solo en `fn_porcentaje_reembolso`.
