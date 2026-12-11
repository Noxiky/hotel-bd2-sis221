-- Proyecto final Base de Datos II (SIS-221) - Hotel
-- Fase 3: data warehouse - prueba de la calidad de datos (demo)
-- Integrantes: Anton Jimenez, Kael Lopez, Jhon Huayhua
-- Ejecutar sobre hotel_dw despues de 15_dw_etl.sql, por bloques (seleccionar + F5).
-- Todo va dentro de begin ... rollback: al terminar el DW queda igual que antes.

-- El OLTP esta protegido por 22 check, 19 FK y los triggers de la fase 2, asi que casi no
-- deja pasar datos malos. Para demostrar que la capa plata los detecta igual, aqui se simula
-- una extraccion defectuosa: se meten registros sucios directo en bronce (que no tiene
-- restricciones) y se vuelve a cargar plata.

begin;

-- 1. registros sucios en bronce (ids desde 9001 para reconocerlos)

insert into dw.bronce_usuario (id_usuario, id_rol, nombres, apellidos, documento, correo, telefono, estado, fecha_registro) values
(9001, 1, '   ', 'Sin Nombre', '9990001', 'sin.nombre@gmail.com', '70000001', 'ACTIVA', '2026-11-10 10:00'),
(9002, 1, 'Mario', 'Rios Vaca', '9990002', 'correo-sin-arroba', '70000002', 'ACTIVA', '2026-11-10 10:05'),
(9003, 1, 'JUAN   CARLOS', 'perez   LOZA', '9990003 SC', ' Juan.Perez@GMAIL.com ', '+591 76543210', 'activa', '2026-11-10 10:10'),
(9004, 1, 'Ana', 'Quispe Rojas', '7890145-LP', 'ana.quispe2@gmail.com', null, 'ACTIVA', '2026-11-10 10:15');

insert into dw.bronce_habitacion (id_habitacion, numero, piso, id_tipo, estado) values
(9001, '901', 9, 99, 'DISPONIBLE'),
(9002, '  ', 0, 1, 'CERRADA');

insert into dw.bronce_reserva (id_reserva, id_huesped, id_habitacion, id_registrado_por, fecha_llegada, fecha_salida,
                               cantidad_personas, tarifa_aplicada, total, estado, fecha_registro) values
(9001, 4, 1, 4, '2026-11-12', '2026-11-10', 1, 180.00, 360.00, 'FINALIZADA', '2026-11-01 09:00'),
(9002, 4, 1, 4, '2026-11-12', '2026-11-14', 1, 180.00, 999.00, 'FINALIZADA', '2026-11-01 09:00'),
(9003, 99999, 1, 2, '2026-11-12', '2026-11-14', 1, 180.00, 360.00, 'FINALIZADA', '2026-11-01 09:00'),
(9004, 4, 99999, 4, '2026-11-12', '2026-11-14', 1, 180.00, 360.00, 'FINALIZADA', '2026-11-01 09:00'),
(9005, 4, 1, 4, '2026-11-12', '2026-11-14', 0, 180.00, 360.00, 'PENDIENTE', '2026-11-01 09:00'),
(9006, 4, 1, 4, '2027-03-01', '2027-03-03', 1, 180.00, 360.00, 'CONFIRMADA', '2027-01-15 09:00'),
(9007, 4, 1, 4, '2026-04-10', '2026-04-12', 1, 180.00, 360.00, ' finalizada ', '2026-04-05 09:00');

insert into dw.bronce_movimiento_billetera (id_movimiento, id_billetera, id_reserva, id_responsable, tipo, monto, fecha_hora, detalle) values
(9001, 1, null, 2, 'RECARGA', -500.00, '2026-11-10 10:00', 'monto negativo'),
(9002, 1, null, 2, 'PROPINA', 50.00, '2026-11-10 10:00', 'tipo que no existe'),
(9003, 1, null, 4, 'PAGO', 360.00, '2026-11-10 10:00', 'pago sin reserva'),
(9004, 999, null, 2, 'RECARGA', 100.00, '2026-11-10 10:00', 'billetera que no existe');

insert into dw.bronce_estancia (id_estancia, id_reserva, id_habitacion, id_recepcionista_ingreso, fecha_hora_ingreso,
                                id_recepcionista_salida, fecha_hora_salida) values
(9001, 1, 5, 2, '2026-11-05 15:00', 3, '2026-11-04 11:00'),
(9002, 99999, 5, 2, '2026-11-05 15:00', null, null);

insert into dw.bronce_mantenimiento (id_mantenimiento, id_habitacion, id_tipo_mantenimiento, id_administrador, fecha_inicio, fecha_fin, observacion) values
(9001, 1, 1, 1, '2026-11-10', '2026-11-08', 'fin antes del inicio'),
(9002, 1, 77, 1, '2026-11-10', '2026-11-11', 'tipo que no existe');


-- 2. volver a cargar plata: no debe fallar, debe apartar lo malo y explicar por que

call dw.etl_cargar_plata();


-- 3. que detecto: 21 registros sucios, cada uno con su motivo y la accion tomada

select
    tabla,
    id_registro,
    accion,
    problema,
    datos
from dw.errores_calidad
where id_registro >= 9001
or accion = 'UNIFICADO'
order by tabla, id_registro, accion;

-- la 9007 es valida aunque venia como ' finalizada ': entra a plata ya limpia (FINALIZADA)
-- y queda OBSERVADA porque no tiene estancia ni pago; las otras 6 no entran
select
    id_reserva,
    estado,
    noches,
    total
from dw.plata_reservas
where id_reserva >= 9001;

-- limpieza y unificacion de huespedes:
--   9003 entra corregido (nombre, documento, correo y telefono)
--   9004 tiene el mismo documento que Ana (cuenta 4): quedan como una sola persona
select
    id_huesped,
    nombre_completo,
    documento,
    correo,
    telefono,
    estado_cuenta,
    cuentas_unificadas
from dw.plata_huespedes
where id_huesped >= 9001;

-- reporte de calidad de esta carga: ahora el porcentaje baja de 100
select
    tabla,
    registros_totales,
    registros_validos,
    registros_invalidos,
    porcentaje_calidad
from dw.log_calidad
where fecha_ejecucion = (select max(fecha_ejecucion) from dw.log_calidad)
order by id_log;


-- 4. dejar todo como estaba

rollback;

-- comprobacion: 0 registros de prueba y la calidad otra vez en 100 %
select count(*) as registros_de_prueba
from dw.plata_reservas
where id_reserva >= 9001;
