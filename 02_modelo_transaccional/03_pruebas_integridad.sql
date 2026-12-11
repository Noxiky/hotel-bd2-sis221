-- Cada sentencia debe ser RECHAZADA por la base de datos. Ejecutarlas una por una.

-- RN-01: correo repetido
insert into usuario (id_rol, nombres, apellidos, documento, correo, contrasena_hash)
values (1, 'Ana', 'Copia', '9999999', 'ana.quispe@gmail.com', 'x');

-- RN-08: segunda billetera para el mismo huesped
insert into billetera (id_usuario) values (4);

-- RN-10: saldo negativo
update billetera set saldo = saldo - 5000 where id_billetera = 1;

-- RN-14: segundo pago para la misma reserva
insert into movimiento_billetera (id_billetera, id_reserva, id_responsable, tipo, monto)
values (1, 1, 4, 'PAGO', 100);

-- RN-15: salida antes de la llegada
insert into reserva (id_huesped, id_habitacion, id_registrado_por, fecha_llegada, fecha_salida, cantidad_personas, tarifa_aplicada, total)
values (6, 2, 6, '2026-12-10', '2026-12-08', 1, 180, 360);

-- RN-38: habitacion 301 ya reservada del 10 al 13 de noviembre
insert into reserva (id_huesped, id_habitacion, id_registrado_por, fecha_llegada, fecha_salida, cantidad_personas, tarifa_aplicada, total)
values (7, 9, 7, '2026-11-12', '2026-11-14', 2, 550, 1100);

-- RN-37: numero de habitacion repetido
insert into habitacion (numero, piso, id_tipo) values ('101', 1, 1);

-- RN-39: segunda estancia en curso en la habitacion 201
insert into estancia (id_reserva, id_habitacion, id_recepcionista_ingreso, fecha_hora_ingreso)
values (3, 5, 2, '2026-11-03 14:00');

-- Estado fuera del catalogo
update habitacion set estado = 'RESERVADA' where numero = '101';

-- La habitacion 301 SI admite una reserva que empieza el dia de salida de la anterior (13 de noviembre)
begin;
insert into reserva (id_huesped, id_habitacion, id_registrado_por, fecha_llegada, fecha_salida, cantidad_personas, tarifa_aplicada, total)
values (7, 9, 7, '2026-11-13', '2026-11-15', 2, 550, 1100);
rollback;
