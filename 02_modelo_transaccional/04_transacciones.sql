-- transaccion 1: reserva confirmada con debito de billetera (RN-18, RN-19, RN-20, RN-22)
-- Ana Quispe (usuario 4, billetera 1, saldo 600) reserva una MATRIMONIAL del 25 al 27 de noviembre

begin;

insert into reserva (id_huesped, id_habitacion, id_registrado_por, fecha_llegada, fecha_salida, cantidad_personas, tarifa_aplicada, total)
select
	4,
	h.id_habitacion,
	4,
	date '2026-11-25',
	date '2026-11-27',
	2,
	t.tarifa_noche,
	t.tarifa_noche * (date '2026-11-27' - date '2026-11-25')
from habitacion h
join tipo_habitacion t on t.id_tipo = h.id_tipo
where t.nombre = 'MATRIMONIAL'
and t.capacidad >= 2
and h.estado <> 'FUERA_DE_SERVICIO'
and not exists (
	select 1
	from reserva r
	where r.id_habitacion = h.id_habitacion
	and r.estado in ('CONFIRMADA', 'EN_CURSO')
	and daterange(r.fecha_llegada, r.fecha_salida) && daterange('2026-11-25', '2026-11-27')
)
and not exists (
	select 1
	from mantenimiento m
	where m.id_habitacion = h.id_habitacion
	and daterange(m.fecha_inicio, m.fecha_fin, '[]') && daterange('2026-11-25', '2026-11-27')
)
order by h.numero
limit 1;

update billetera
set saldo = saldo - (select total from reserva where id_reserva = currval('reserva_id_reserva_seq'))
where id_usuario = 4;

insert into movimiento_billetera (id_billetera, id_reserva, id_responsable, tipo, monto, detalle)
select
	b.id_billetera,
	r.id_reserva,
	4,
	'PAGO',
	r.total,
	'Pago reserva ' || r.id_reserva
from reserva r
join billetera b on b.id_usuario = r.id_huesped
where r.id_reserva = currval('reserva_id_reserva_seq');

commit;

select
	r.id_reserva,
	u.nombres || ' ' || u.apellidos as huesped,
	h.numero as habitacion,
	r.fecha_llegada,
	r.fecha_salida,
	r.total,
	r.estado,
	b.saldo as saldo_billetera
from reserva r
join usuario u on u.id_usuario = r.id_huesped
join habitacion h on h.id_habitacion = r.id_habitacion
join billetera b on b.id_usuario = r.id_huesped
where r.id_reserva = currval('reserva_id_reserva_seq');


-- transaccion 2: salida de la reserva 1, habitacion 201 (RN-26, RN-29, RN-31)

begin;

update estancia
set fecha_hora_salida = timestamp '2026-11-05 11:30',
	id_recepcionista_salida = 2
where id_reserva = 1
and fecha_hora_salida is null;

update reserva
set estado = 'FINALIZADA'
where id_reserva = 1
and estado = 'EN_CURSO';

insert into historial_estado_habitacion (id_habitacion, id_usuario, estado_anterior, estado_nuevo, fecha_hora)
select
	id_habitacion,
	2,
	estado,
	'EN_LIMPIEZA',
	timestamp '2026-11-05 11:30'
from habitacion
where id_habitacion = 5;

update habitacion
set estado = 'EN_LIMPIEZA'
where id_habitacion = 5;

commit;

select
	r.id_reserva,
	r.estado as estado_reserva,
	h.numero,
	h.estado as estado_habitacion,
	e.fecha_hora_ingreso,
	e.fecha_hora_salida
from reserva r
join estancia e on e.id_reserva = r.id_reserva
join habitacion h on h.id_habitacion = e.id_habitacion
where r.id_reserva = 1;


-- transaccion 3: cancelacion con reembolso (RN-32, RN-35, RN-36)
-- 48 horas o mas antes del ingreso: 100 %, menos de 48 horas: 50 %

begin;

update reserva
set estado = 'CANCELADA'
where id_reserva = 6
and estado = 'CONFIRMADA';

insert into movimiento_billetera (id_billetera, id_reserva, id_responsable, tipo, monto, detalle)
select
	b.id_billetera,
	r.id_reserva,
	r.id_huesped,
	'REEMBOLSO',
	case
		when (r.fecha_llegada + time '14:00') - current_timestamp >= interval '48 hours' then r.total
		else round(r.total * 0.5, 2)
	end,
	'Cancelacion reserva ' || r.id_reserva
from reserva r
join billetera b on b.id_usuario = r.id_huesped
where r.id_reserva = 6
and r.estado = 'CANCELADA';

update billetera
set saldo = saldo + (select monto from movimiento_billetera where id_reserva = 6 and tipo = 'REEMBOLSO')
where id_usuario = (select id_huesped from reserva where id_reserva = 6);

commit;

select
	m.id_movimiento,
	m.tipo,
	m.monto,
	m.detalle,
	b.saldo as saldo_billetera
from movimiento_billetera m
join billetera b on b.id_billetera = m.id_billetera
where m.id_reserva = 6
order by m.id_movimiento;

-- la habitacion 202 queda libre del 8 al 11 de noviembre
select
	h.numero,
	r.id_reserva,
	r.fecha_llegada,
	r.fecha_salida,
	r.estado
from reserva r
join habitacion h on h.id_habitacion = r.id_habitacion
where h.numero = '202'
order by r.fecha_llegada;
