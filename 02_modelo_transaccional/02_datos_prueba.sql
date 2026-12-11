insert into rol (nombre) values
('HUESPED'),
('RECEPCIONISTA'),
('ADMINISTRADOR');

insert into usuario (id_rol, nombres, apellidos, documento, correo, telefono, contrasena_hash) values
(3, 'Rosa', 'Mamani Quispe', '4567812', 'rosa.mamani@hotel.bo', '71234567', crypt('Admin2026!', gen_salt('bf'))),
(2, 'Luis', 'Choque Flores', '5678923', 'luis.choque@hotel.bo', '72345678', crypt('Recep2026!', gen_salt('bf'))),
(2, 'Carla', 'Vargas Rios', '6789034', 'carla.vargas@hotel.bo', '73456789', crypt('Recep2026!', gen_salt('bf'))),
(1, 'Ana', 'Quispe Rojas', '7890145', 'ana.quispe@gmail.com', '74567890', crypt('Huesped01!', gen_salt('bf'))),
(1, 'Pedro', 'Condori Lima', '8901256', 'pedro.condori@gmail.com', '75678901', crypt('Huesped02!', gen_salt('bf'))),
(1, 'Maria', 'Torres Paz', '9012367', 'maria.torres@outlook.com', '76789012', crypt('Huesped03!', gen_salt('bf'))),
(1, 'Diego', 'Rojas Silva', '1234578', 'diego.rojas@gmail.com', '77890123', crypt('Huesped04!', gen_salt('bf')));

insert into registro_acceso (id_usuario, fecha_hora, exitoso) values
(4, '2026-10-20 09:10', true),
(5, '2026-10-21 18:02', false),
(5, '2026-10-21 18:03', true),
(2, '2026-11-01 07:55', true),
(1, '2026-11-02 08:00', true);

insert into billetera (id_usuario) values
(4),
(5),
(6),
(7);

insert into tipo_habitacion (nombre, capacidad, tarifa_noche, descripcion) values
('SIMPLE', 1, 180.00, 'Una cama de plaza y media'),
('DOBLE', 2, 260.00, 'Dos camas individuales'),
('MATRIMONIAL', 2, 300.00, 'Una cama de dos plazas'),
('SUITE', 4, 550.00, 'Dormitorio, sala y cama adicional');

insert into habitacion (numero, piso, id_tipo, estado) values
('101', 1, 1, 'DISPONIBLE'),
('102', 1, 1, 'DISPONIBLE'),
('103', 1, 2, 'DISPONIBLE'),
('104', 1, 2, 'EN_LIMPIEZA'),
('201', 2, 2, 'OCUPADA'),
('202', 2, 3, 'DISPONIBLE'),
('203', 2, 3, 'DISPONIBLE'),
('204', 2, 3, 'MANTENIMIENTO'),
('301', 3, 4, 'DISPONIBLE'),
('302', 3, 4, 'DISPONIBLE');

insert into reserva (id_huesped, id_habitacion, id_registrado_por, fecha_llegada, fecha_salida, cantidad_personas, tarifa_aplicada, total, estado, fecha_registro) values
(4, 5, 4, '2026-11-01', '2026-11-05', 2, 260.00, 1040.00, 'EN_CURSO', '2026-10-25 10:05'),
(5, 4, 2, '2026-10-28', '2026-11-02', 2, 260.00, 1300.00, 'FINALIZADA', '2026-10-27 15:10'),
(6, 9, 6, '2026-11-10', '2026-11-13', 3, 550.00, 1650.00, 'CONFIRMADA', '2026-10-29 09:20'),
(7, 6, 7, '2026-11-08', '2026-11-10', 2, 300.00, 600.00, 'CANCELADA', '2026-10-30 12:05'),
(4, 1, 4, '2026-11-20', '2026-11-22', 1, 180.00, 360.00, 'CONFIRMADA', '2026-10-30 21:00'),
(5, 6, 3, '2026-11-08', '2026-11-11', 2, 300.00, 900.00, 'CONFIRMADA', '2026-11-02 11:30');

insert into movimiento_billetera (id_billetera, id_reserva, id_responsable, tipo, monto, fecha_hora, detalle) values
(1, null, 2, 'RECARGA', 2000.00, '2026-10-25 10:00', 'Recarga en efectivo'),
(1, 1, 4, 'PAGO', 1040.00, '2026-10-25 10:05', 'Pago reserva 1'),
(1, 5, 4, 'PAGO', 360.00, '2026-10-30 21:00', 'Pago reserva 5'),
(2, null, 3, 'RECARGA', 2500.00, '2026-10-27 15:00', 'Recarga en efectivo'),
(2, 2, 2, 'PAGO', 1300.00, '2026-10-27 15:10', 'Pago reserva 2'),
(2, 6, 3, 'PAGO', 900.00, '2026-11-02 11:30', 'Pago reserva 6'),
(3, null, 2, 'RECARGA', 1800.00, '2026-10-29 09:00', 'Recarga en efectivo'),
(3, 3, 6, 'PAGO', 1650.00, '2026-10-29 09:20', 'Pago reserva 3'),
(4, null, 3, 'RECARGA', 700.00, '2026-10-30 12:00', 'Recarga en efectivo'),
(4, 4, 7, 'PAGO', 600.00, '2026-10-30 12:05', 'Pago reserva 4'),
(4, 4, 7, 'REEMBOLSO', 600.00, '2026-11-01 16:00', 'Cancelacion con 7 dias de anticipacion'),
(4, null, 3, 'RETIRO', 300.00, '2026-11-02 10:00', 'Retiro en efectivo');

update billetera set saldo = 600.00 where id_billetera = 1;
update billetera set saldo = 300.00 where id_billetera = 2;
update billetera set saldo = 150.00 where id_billetera = 3;
update billetera set saldo = 400.00 where id_billetera = 4;

insert into estancia (id_reserva, id_habitacion, id_recepcionista_ingreso, fecha_hora_ingreso, id_recepcionista_salida, fecha_hora_salida) values
(2, 4, 2, '2026-10-28 14:20', 3, '2026-11-02 11:40'),
(1, 5, 2, '2026-11-01 15:05', null, null);

insert into historial_estado_habitacion (id_habitacion, id_usuario, estado_anterior, estado_nuevo, fecha_hora) values
(4, 2, 'DISPONIBLE', 'OCUPADA', '2026-10-28 14:20'),
(5, 2, 'DISPONIBLE', 'OCUPADA', '2026-11-01 15:05'),
(4, 3, 'OCUPADA', 'EN_LIMPIEZA', '2026-11-02 11:40'),
(8, 1, 'DISPONIBLE', 'MANTENIMIENTO', '2026-11-02 08:10');

insert into tipo_mantenimiento (nombre, descripcion, duracion_estimada_dias) values
('PLOMERIA', 'Tuberias, grifos, inodoro y ducha', 2),
('ELECTRICIDAD', 'Tablero, tomas e iluminacion', 1),
('PINTURA', 'Paredes y techo', 2),
('CLIMATIZACION', 'Calefaccion y aire acondicionado', 1),
('MOBILIARIO', 'Camas, armarios y cortinas', 1);

insert into mantenimiento (id_habitacion, id_tipo_mantenimiento, id_administrador, fecha_inicio, fecha_fin, observacion) values
(1, 1, 1, '2026-10-05', '2026-10-05', 'Fuga en lavamanos'),
(4, 3, 1, '2026-10-10', '2026-10-12', null),
(8, 3, 1, '2026-10-15', '2026-10-16', null),
(8, 1, 1, '2026-11-02', '2026-11-06', 'Cambio de tuberia del bano'),
(10, 2, 1, '2026-12-01', '2026-12-02', 'Revision de tablero');

select 'rol' as tabla, count(*) as registros from rol
union all select 'usuario', count(*) from usuario
union all select 'registro_acceso', count(*) from registro_acceso
union all select 'billetera', count(*) from billetera
union all select 'movimiento_billetera', count(*) from movimiento_billetera
union all select 'tipo_habitacion', count(*) from tipo_habitacion
union all select 'habitacion', count(*) from habitacion
union all select 'historial_estado_habitacion', count(*) from historial_estado_habitacion
union all select 'reserva', count(*) from reserva
union all select 'estancia', count(*) from estancia
union all select 'tipo_mantenimiento', count(*) from tipo_mantenimiento
union all select 'mantenimiento', count(*) from mantenimiento;
