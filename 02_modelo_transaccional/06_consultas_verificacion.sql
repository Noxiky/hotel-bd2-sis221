-- consulta 1: habitaciones libres por tipo para un rango de fechas (RN-18, RN-27)

select
	t.nombre as tipo,
	h.numero,
	h.piso,
	t.capacidad,
	t.tarifa_noche
from habitacion h
join tipo_habitacion t on t.id_tipo = h.id_tipo
where h.estado <> 'FUERA_DE_SERVICIO'
and not exists (
	select 1
	from reserva r
	where r.id_habitacion = h.id_habitacion
	and r.estado in ('CONFIRMADA', 'EN_CURSO')
	and daterange(r.fecha_llegada, r.fecha_salida) && daterange('2026-11-08', '2026-11-12')
)
and not exists (
	select 1
	from mantenimiento m
	where m.id_habitacion = h.id_habitacion
	and daterange(m.fecha_inicio, m.fecha_fin, '[]') && daterange('2026-11-08', '2026-11-12')
)
order by t.tarifa_noche, h.numero;


-- consulta 2: saldo de cada billetera contra la suma de sus movimientos (RN-10, RN-12)

select
	u.nombres || ' ' || u.apellidos as huesped,
	b.saldo,
	coalesce(sum(case when m.tipo in ('RECARGA', 'REEMBOLSO') then m.monto else -m.monto end), 0) as saldo_por_movimientos,
	b.saldo = coalesce(sum(case when m.tipo in ('RECARGA', 'REEMBOLSO') then m.monto else -m.monto end), 0) as cuadra
from billetera b
join usuario u on u.id_usuario = b.id_usuario
left join movimiento_billetera m on m.id_billetera = b.id_billetera
group by u.nombres, u.apellidos, b.saldo
order by huesped;


-- consulta 3: reservas con huesped, habitacion, noches y pago

select
	r.id_reserva,
	u.nombres || ' ' || u.apellidos as huesped,
	h.numero as habitacion,
	t.nombre as tipo,
	r.fecha_llegada,
	r.fecha_salida,
	r.fecha_salida - r.fecha_llegada as noches,
	r.total,
	r.estado,
	m.monto as pagado
from reserva r
join usuario u on u.id_usuario = r.id_huesped
join habitacion h on h.id_habitacion = r.id_habitacion
join tipo_habitacion t on t.id_tipo = h.id_tipo
left join movimiento_billetera m on m.id_reserva = r.id_reserva and m.tipo = 'PAGO'
order by r.fecha_llegada;


-- consulta 4: estado actual de las habitaciones

select
	estado,
	count(*) as habitaciones,
	string_agg(numero, ', ' order by numero) as numeros
from habitacion
group by estado
order by habitaciones desc;


-- consulta 5: historial de estados con usuario responsable (RN-07, RN-29)

select
	h.numero,
	he.estado_anterior,
	he.estado_nuevo,
	u.nombres || ' ' || u.apellidos as responsable,
	ro.nombre as rol,
	he.fecha_hora
from historial_estado_habitacion he
join habitacion h on h.id_habitacion = he.id_habitacion
join usuario u on u.id_usuario = he.id_usuario
join rol ro on ro.id_rol = u.id_rol
order by he.fecha_hora;


-- consulta 6: relacion muchos a muchos habitacion - tipo_mantenimiento

select
	h.numero,
	tm.nombre as tipo_mantenimiento,
	m.fecha_inicio,
	m.fecha_fin,
	m.observacion
from mantenimiento m
join habitacion h on h.id_habitacion = m.id_habitacion
join tipo_mantenimiento tm on tm.id_tipo_mantenimiento = m.id_tipo_mantenimiento
order by h.numero, m.fecha_inicio;

select
	tm.nombre as tipo_mantenimiento,
	count(m.id_mantenimiento) as mantenimientos,
	count(distinct m.id_habitacion) as habitaciones,
	string_agg(distinct h.numero, ', ') as numeros
from tipo_mantenimiento tm
left join mantenimiento m on m.id_tipo_mantenimiento = tm.id_tipo_mantenimiento
left join habitacion h on h.id_habitacion = m.id_habitacion
group by tm.nombre
order by mantenimientos desc, tm.nombre;


-- consulta 7: restricciones del modelo leidas del catalogo de postgresql

select
	conrelid::regclass as tabla,
	conname as restriccion,
	case contype
		when 'p' then 'PRIMARY KEY'
		when 'f' then 'FOREIGN KEY'
		when 'u' then 'UNIQUE'
		when 'c' then 'CHECK'
		when 'x' then 'EXCLUDE'
	end as tipo,
	pg_get_constraintdef(oid) as definicion
from pg_constraint
where connamespace = 'public'::regnamespace
and contype in ('p', 'f', 'u', 'c', 'x')
order by conrelid::regclass::text, contype, conname;


-- consulta 8: resumen de restricciones por tipo

select
	case contype
		when 'p' then 'PRIMARY KEY'
		when 'f' then 'FOREIGN KEY'
		when 'u' then 'UNIQUE'
		when 'c' then 'CHECK'
		when 'x' then 'EXCLUDE'
	end as tipo,
	count(*) as cantidad
from pg_constraint
where connamespace = 'public'::regnamespace
and contype in ('p', 'f', 'u', 'c', 'x')
group by contype
order by cantidad desc;
