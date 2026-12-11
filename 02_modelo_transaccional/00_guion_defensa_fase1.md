# Guion de la defensa: Modelo transaccional ER (10 min)

Abrir `presentacion_modelo_er_hotel.html` en Chrome. **F** pantalla completa · **→ / ←** avanzar y retroceder · **1–9** saltar a una diapositiva · **L** modo claro.

| # | Diapositiva | Tiempo |
|---|---|---|
| 1 | Portada | 0:20 |
| 2 | Alcance del modelo | 0:50 |
| 3 | Entidades | 0:50 |
| 4 | Diagrama ER | 1:40 |
| 5 | Billetera | 1:10 |
| 6 | Habitaciones | 1:10 |
| 7 | Reservas y estancias | 1:20 |
| 8 | Integridad | 0:50 |
| 9 | Transacción de reserva | 1:10 |
| 10 | Siguientes fases | 0:30 |

## 1. Portada
Integrantes y tema: modelo transaccional del hotel en PostgreSQL.

## 2. Alcance del modelo
- Flujo: cuenta → billetera → reserva → ingreso → salida.
- Huésped: registra su cuenta, consulta disponibilidad, reserva y paga con billetera, cancela.
- Recepcionista: cambia estados de habitación (Disponible → Ocupada → En limpieza → Disponible), verifica identidad, registra ingreso y salida, recargas y retiros.
- Administrador: habitaciones, tipos y tarifas, mantenimientos por tipo, fuera de servicio, cuentas del personal, ajustes.
- Supuestos: un hotel, billetera interna, confirmación automática, historial de cambios, un rol por cuenta y bloqueo tras 5 intentos.

## 3. Entidades
- 42 reglas de negocio → 12 tablas en 4 dominios: cuentas, dinero, habitaciones y operación.
- 19 FK, 22 CHECK, 11 UNIQUE, 2 EXCLUDE.
- Clic en «42 reglas de negocio» o en una tarjeta: popup con las reglas por categoría.

## 4. Diagrama ER
Botones: cada dominio y al final «Usuario responsable».
- usuario N:1 rol: un rol por cuenta.
- usuario 1:1 billetera; billetera 1:N movimiento_billetera.
- habitacion 1:N reserva; reserva 1:1 estancia (opcional: NO_PRESENTADA no genera estancia).
- tipo_habitacion 1:N habitacion: capacidad y tarifa por tipo, no por habitación.
- habitacion N:M tipo_mantenimiento, resuelta con la tabla intermedia mantenimiento (fechas, administrador, observación). Un tipo se repite en muchas habitaciones y una habitación recibe muchos tipos.
- «Usuario responsable»: movimiento, estancia, cambio de estado y mantenimiento guardan quién ejecutó la operación.

## 5. Billetera
Clic: «Recarga 500», luego «Pagar reserva 900».
- Operación = INSERT en movimiento_billetera + UPDATE del saldo, en la misma transacción.
- CHECK saldo ≥ 0: un pago sin fondos se rechaza y no queda movimiento.
- Movimientos inmutables: las correcciones se hacen con un movimiento AJUSTE.
- UNIQUE parcial: un solo PAGO por reserva.

## 6. Habitaciones
Clic: seleccionar la 201 → «Programar mantenimiento» (rechazado) → «Registrar salida» → «Limpieza terminada».
- 5 estados: DISPONIBLE, OCUPADA, EN_LIMPIEZA, MANTENIMIENTO, FUERA_DE_SERVICIO.
- OCUPADA → MANTENIMIENTO no se permite sin traslado previo (RN-28).
- Cada cambio genera una fila en historial_estado_habitacion con usuario y hora (RN-29).
- El recepcionista hace los cambios de la operación diaria; MANTENIMIENTO y FUERA_DE_SERVICIO los asigna el administrador.

## 7. Reservas y estancias
Clic: «12 al 14» (rechazada), luego «13 al 15» (aceptada).
- EXCLUDE USING gist sobre (id_habitacion, daterange(llegada, salida)).
- Rango [llegada, salida): [10,13) y [13,15) no se cruzan; check-out 12:00, check-in 14:00.
- La restricción aplica solo a CONFIRMADA y EN_CURSO; CANCELADA libera la habitación.
- Estados finales sin cambios: FINALIZADA, CANCELADA, NO_PRESENTADA (RN-34).
- Máximo una estancia abierta por habitación (RN-39).

## 8. Integridad
- Cada fila: regla → restricción → error real devuelto por PostgreSQL.
- `03_pruebas_integridad.sql`: 9 violaciones intentadas, 9 rechazadas.

## 9. Transacción de reserva
Clic: «Ana · saldo 600», luego «Diego · saldo 400».
- BEGIN → disponibilidad → total = noches × tarifa → débito → PAGO → reserva CONFIRMADA → COMMIT.
- Ana: COMMIT, saldo 0.
- Diego: falla el CHECK de saldo en el paso 4 → ROLLBACK; no queda reserva ni movimiento.

## 10. Siguientes fases
- 10/11: procedimientos reservar(), registrar_ingreso(), cancelar() con reembolso del 100 % o del 50 %; triggers de historial y no-show.
- 17/11: DW bronce/plata/oro, fact_reservas, Power BI.
- 24/11: NoSQL, perfil del huésped.

## Preguntas probables
- **¿Por qué una sola tabla usuario para tres roles?** Comparten login, bloqueo y accesos; cada cuenta tiene un solo rol (RN-03). Tres tablas repetirían columnas.
- **¿Por qué tarifa_aplicada en reserva?** Un cambio de tarifa no altera las reservas ya pagadas (RN-19).
- **¿Por qué estancia aparte de reserva?** La reserva es un compromiso; la estancia es el hecho real: hora, recepcionista y habitación. NO_PRESENTADA no tiene estancia.
- **¿3FN?** Capacidad y tarifa dependen del tipo y por eso están en tipo_habitacion. El saldo en billetera es un dato derivado guardado por rendimiento; se actualiza en la misma transacción que el movimiento.
- **¿Por qué mantenimiento es N:M?** Un tipo de mantenimiento (PLOMERIA, PINTURA…) se aplica a muchas habitaciones y una habitación recibe muchos tipos a lo largo del tiempo. tipo_mantenimiento es el catálogo y mantenimiento es la tabla intermedia, con sus propios atributos: fechas, administrador y observación. El EXCLUDE impide repetir el mismo tipo en la misma habitación con fechas superpuestas.
