-- Proyecto final Base de Datos II (SIS-221) - Hotel
-- Fase 2: demostracion en vivo (pgAdmin)
-- Seleccionar cada bloque y ejecutar con F5. Todo queda dentro de begin ... rollback: la base no cambia.

-- bloque 0: fijar el reloj de la demo (10 nov 10:00)
begin;
select set_config('app.ahora', '2026-11-10 10:00', true);


-- bloque 1: que hay libre (funcion)
select *
from fn_habitaciones_disponibles('2026-11-20', '2026-11-22', null, 2);


-- bloque 2: reserva con saldo (COMMIT logico) y sin saldo (HT001)
call sp_recargar_billetera(4, 1000, 2);
call sp_reservar(4, 3, '2026-11-20', '2026-11-22', 2, 4, null);

select
	r.id_reserva,
	h.numero,
	r.total,
	r.estado,
	fn_saldo(4) as saldo_ana
from reserva r
join habitacion h on h.id_habitacion = r.id_habitacion
where r.id_huesped = 4
order by r.id_reserva desc
limit 1;

savepoint antes_diego;
call sp_reservar(7, 4, '2026-11-20', '2026-11-22', 2, 7, null);
rollback to savepoint antes_diego;


-- bloque 3: cancelacion 100 % (10 dias) y 50 % (28 horas)
do $$
declare
    v_reserva integer;
    v_reembolso numeric;
    v_saldo numeric;
begin
    select max(id_reserva) into v_reserva from reserva where id_huesped = 4;
    call sp_cancelar(v_reserva, 4, false, v_reembolso);
    raise notice 'reserva % de Ana cancelada con 10 dias: reembolso %', v_reserva, v_reembolso;

    call sp_recargar_billetera(5, 2000, 3, v_saldo);
    call sp_reservar(5, 4, '2026-11-11', '2026-11-13', 2, 5, v_reserva);
    call sp_cancelar(v_reserva, 5, false, v_reembolso);
    raise notice 'reserva % de Pedro cancelada con 28 horas: reembolso %', v_reserva, v_reembolso;
end;
$$;

select
	tipo,
	monto,
	detalle
from movimiento_billetera
order by id_movimiento desc
limit 4;


-- bloque 4: estado final inmutable (HT005, trigger RN-34)
savepoint antes_rn34;
update reserva set estado = 'CONFIRMADA' where id_reserva = (select max(id_reserva) from reserva where id_huesped = 5);
rollback to savepoint antes_rn34;


-- bloque 5: ingreso de Maria a las 15:00 y historial escrito por el trigger
select set_config('app.ahora', '2026-11-10 15:00', true);
call sp_registrar_ingreso(3, 2, '9012367', null);

select
	h.numero,
	he.estado_anterior,
	he.estado_nuevo,
	u.nombres as responsable,
	he.fecha_hora
from historial_estado_habitacion he
join habitacion h on h.id_habitacion = he.id_habitacion
join usuario u on u.id_usuario = he.id_usuario
order by he.id_historial desc
limit 3;


-- bloque 6: RN-28 rechazado por trigger (HT003) y cambio sin responsable (HT004)
savepoint antes_rn28;
call sp_programar_mantenimiento(9, 1, '2026-11-10', '2026-11-11', 1, null, null);
rollback to savepoint antes_rn28;

savepoint antes_rn29;
select set_config('app.id_usuario', '', true);
update habitacion set estado = 'FUERA_DE_SERVICIO' where numero = '102';
rollback to savepoint antes_rn29;


-- bloque 7: mantenimiento N:M, dos tipos a la vez en la 102
call sp_programar_mantenimiento(2, 3, '2026-11-10', '2026-11-11', 1, 'Pintura', null);
call sp_programar_mantenimiento(2, 1, '2026-11-10', '2026-11-11', 1, 'Grifo', null);

select
	h.numero,
	h.estado,
	tm.nombre as tipo_mantenimiento,
	m.fecha_inicio,
	m.fecha_fin
from mantenimiento m
join habitacion h on h.id_habitacion = m.id_habitacion
join tipo_mantenimiento tm on tm.id_tipo_mantenimiento = m.id_tipo_mantenimiento
where h.numero = '102';


-- bloque 8: auditoria del dinero
select *
from fn_conciliar_billetera();


-- bloque 9: cerrar sin dejar cambios
rollback;


-- concurrencia (dos ventanas de Query Tool sobre hotel_db)
-- ventana A:
--   begin;
--   call sp_reservar(5, 4, '2026-11-20', '2026-11-22', 2, 5, null);   -- toma la 301 y la deja bloqueada
-- ventana B (sin esperar a A):
--   begin;
--   call sp_reservar(4, 4, '2026-11-20', '2026-11-22', 2, 4, null);   -- skip locked: salta la 301 y toma la 302
-- con una sola suite libre, B recibe HT002 al instante en vez de quedarse esperando
-- terminar con rollback; en ambas ventanas
