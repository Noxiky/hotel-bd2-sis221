-- transaccion rechazada por saldo insuficiente (RN-10, RN-20)
-- Diego Rojas (usuario 7, saldo 400) intenta reservar una MATRIMONIAL de 600
-- en pgAdmin ejecutar hasta el update, ver el error y luego ejecutar rollback

select
	b.saldo,
	(select count(*) from reserva where id_huesped = 7) as reservas_diego,
	(select count(*) from movimiento_billetera where id_billetera = b.id_billetera) as movimientos_diego
from billetera b
where b.id_usuario = 7;

begin;

insert into reserva (id_huesped, id_habitacion, id_registrado_por, fecha_llegada, fecha_salida, cantidad_personas, tarifa_aplicada, total)
select
	7,
	h.id_habitacion,
	7,
	date '2026-11-25',
	date '2026-11-27',
	2,
	t.tarifa_noche,
	t.tarifa_noche * 2
from habitacion h
join tipo_habitacion t on t.id_tipo = h.id_tipo
where t.nombre = 'MATRIMONIAL'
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
where id_usuario = 7;

rollback;

select
	b.saldo,
	(select count(*) from reserva where id_huesped = 7) as reservas_diego,
	(select count(*) from movimiento_billetera where id_billetera = b.id_billetera) as movimientos_diego
from billetera b
where b.id_usuario = 7;
