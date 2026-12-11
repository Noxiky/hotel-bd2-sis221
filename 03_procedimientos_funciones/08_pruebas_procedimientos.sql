-- Proyecto final Base de Datos II (SIS-221) - Hotel
-- Fase 2: pruebas de procedimientos, funciones y triggers
-- Corre dentro de begin ... rollback: no deja datos. Resultado: tabla resultado_prueba (OK / FALLO)
-- Usuarios de 02_datos_prueba: 1 Rosa (admin), 2 Luis y 3 Carla (recepcion), 4 Ana, 5 Pedro, 6 Maria, 7 Diego (huespedes)
-- Tipos: 1 SIMPLE 180, 2 DOBLE 260, 3 MATRIMONIAL 300, 4 SUITE 550. Mantenimiento: 1 PLOMERIA, 3 PINTURA

begin;

select set_config('app.ahora', '2026-11-10 10:00', true);

create temp table resultado_prueba (
    id serial primary key,
    prueba varchar(90),
    resultado varchar(5),
    detalle text
);

create temp table memo (
    clave varchar(40) primary key,
    valor numeric
);

create function pg_temp.verificar(p_prueba text, p_condicion boolean, p_detalle text default null)
returns void
language plpgsql
as $$
begin
    insert into resultado_prueba (prueba, resultado, detalle)
    values (p_prueba, case when coalesce(p_condicion, false) then 'OK' else 'FALLO' end, p_detalle);
end;
$$;

create function pg_temp.esperar_error(p_prueba text, p_sql text, p_sqlstate text)
returns void
language plpgsql
as $$
declare
    v_estado text;
    v_mensaje text;
begin
    begin
        execute p_sql;
        raise exception 'no hubo error' using errcode = 'HTZZZ';
    exception when others then
        get stacked diagnostics v_estado = returned_sqlstate, v_mensaje = message_text;
    end;
    insert into resultado_prueba (prueba, resultado, detalle)
    values (p_prueba, case when v_estado = p_sqlstate then 'OK' else 'FALLO' end, v_estado || ': ' || v_mensaje);
end;
$$;

create function pg_temp.m(p_clave text)
returns numeric
language sql
as $$
    select valor from memo where clave = p_clave;
$$;


-- A. funciones

select pg_temp.verificar('A1 fn_calcular_total matrimonial 2 noches = 600',
    fn_calcular_total(3, '2026-11-20', '2026-11-22') = 600);

select pg_temp.verificar('A2 fn_habitaciones_disponibles suite 11-13 nov: solo la 302',
    (select string_agg(numero, ',') from fn_habitaciones_disponibles('2026-11-11', '2026-11-13', 4)) = '302');

select pg_temp.verificar('A3 fn_porcentaje_reembolso con 10 dias = 1.00',
    fn_porcentaje_reembolso('2026-11-20') = 1.00);

select pg_temp.verificar('A4 fn_porcentaje_reembolso con 28 horas = 0.50',
    fn_porcentaje_reembolso('2026-11-11') = 0.50);

select pg_temp.verificar('A5 fn_porcentaje_reembolso con 48 horas exactas = 1.00',
    fn_porcentaje_reembolso('2026-11-12', '2026-11-10 14:00') = 1.00);

select pg_temp.verificar('A6 fn_transicion_habitacion_valida OCUPADA -> MANTENIMIENTO = false',
    not fn_transicion_habitacion_valida('OCUPADA', 'MANTENIMIENTO'));

select pg_temp.verificar('A7 fn_conciliar_billetera: las 4 billeteras cuadran',
    (select bool_and(cuadra) from fn_conciliar_billetera()));


-- B. billetera y reserva atomica

insert into memo values ('saldo_ana_0', fn_saldo(4)), ('saldo_diego_0', fn_saldo(7)), ('reservas_diego_0', (select count(*) from reserva where id_huesped = 7));

call sp_recargar_billetera(4, 1000, 2);
select pg_temp.verificar('B1 sp_recargar_billetera Ana +1000', fn_saldo(4) = pg_temp.m('saldo_ana_0') + 1000);

do $$
declare
    v integer;
begin
    call sp_reservar(4, 3, '2026-11-20', '2026-11-22', 2, 4, v);
    insert into memo values ('reserva_ana', v);
end;
$$;

select pg_temp.verificar('B2 sp_reservar Ana matrimonial: CONFIRMADA, total 600',
    (select estado = 'CONFIRMADA' and total = 600 from reserva where id_reserva = pg_temp.m('reserva_ana')));
select pg_temp.verificar('B3 sp_reservar descuenta 600 de la billetera', fn_saldo(4) = pg_temp.m('saldo_ana_0') + 400);
select pg_temp.verificar('B4 sp_reservar registra un solo PAGO',
    (select count(*) = 1 from movimiento_billetera where id_reserva = pg_temp.m('reserva_ana') and tipo = 'PAGO'));

select pg_temp.esperar_error('B5 Diego (saldo 400) reserva suite de 1100: HT001',
    'call sp_reservar(7, 4, ''2026-11-20'', ''2026-11-22'', 2, 7)', 'HT001');
select pg_temp.verificar('B6 ROLLBACK: Diego sin reserva nueva y con el mismo saldo',
    (select count(*) from reserva where id_huesped = 7) = pg_temp.m('reservas_diego_0') and fn_saldo(7) = pg_temp.m('saldo_diego_0'));

call sp_recargar_billetera(5, 2000, 3);
do $$
declare
    v integer;
begin
    call sp_reservar(5, 4, '2026-11-11', '2026-11-13', 2, 5, v);
    insert into memo values ('reserva_pedro', v);
end;
$$;
select pg_temp.verificar('B7 sp_reservar suite 11-13 nov asigna la 302 (la 301 esta ocupada)',
    (select h.numero = '302' from reserva r join habitacion h on h.id_habitacion = r.id_habitacion where r.id_reserva = pg_temp.m('reserva_pedro')));
select pg_temp.esperar_error('B8 otra suite 11-13 nov: HT002 sin disponibilidad',
    'call sp_reservar(4, 4, ''2026-11-11'', ''2026-11-13'', 2, 4)', 'HT002');
select pg_temp.esperar_error('B9 2 personas en SIMPLE: HT006 (RN-17)',
    'call sp_reservar(4, 1, ''2026-11-25'', ''2026-11-26'', 2, 4)', 'HT006');
select pg_temp.esperar_error('B10 llegada en el pasado: HT006 (RN-15)',
    'call sp_reservar(4, 1, ''2026-11-05'', ''2026-11-06'', 1, 4)', 'HT006');
select pg_temp.esperar_error('B11 un huesped reserva a nombre de otro: HT004',
    'call sp_reservar(5, 1, ''2026-11-25'', ''2026-11-26'', 1, 4)', 'HT004');
select pg_temp.esperar_error('B12 sp_retirar_efectivo mas que el saldo: HT001',
    'call sp_retirar_efectivo(7, 5000, 2)', 'HT001');


-- C. cancelacion y estados finales

do $$
declare
    v numeric;
begin
    call sp_cancelar(pg_temp.m('reserva_ana')::integer, 4, false, v);
    insert into memo values ('reembolso_ana', v);
end;
$$;
select pg_temp.verificar('C1 sp_cancelar con 10 dias: reembolso 100 % = 600', pg_temp.m('reembolso_ana') = 600);
select pg_temp.verificar('C2 saldo de Ana vuelve al valor despues de la recarga', fn_saldo(4) = pg_temp.m('saldo_ana_0') + 1000);

do $$
declare
    v numeric;
begin
    call sp_cancelar(pg_temp.m('reserva_pedro')::integer, 5, false, v);
    insert into memo values ('reembolso_pedro', v);
end;
$$;
select pg_temp.verificar('C3 sp_cancelar con 28 horas: reembolso 50 % = 550', pg_temp.m('reembolso_pedro') = 550);

select pg_temp.esperar_error('C4 cancelar una reserva CANCELADA: HT005',
    format('call sp_cancelar(%s, 4)', pg_temp.m('reserva_ana')), 'HT005');
select pg_temp.esperar_error('C5 UPDATE directo CANCELADA -> CONFIRMADA: trigger HT005 (RN-34)',
    format('update reserva set estado = ''CONFIRMADA'' where id_reserva = %s', pg_temp.m('reserva_ana')), 'HT005');
select pg_temp.esperar_error('C6 Ana cancela una reserva de Maria: HT004',
    'call sp_cancelar(3, 4)', 'HT004');


-- D. ingreso, triggers de habitacion y salida

select pg_temp.esperar_error('D1 ingreso antes de las 14:00: HT005 (RN-16)',
    'call sp_registrar_ingreso(3, 2, ''9012367'')', 'HT005');

select set_config('app.ahora', '2026-11-10 15:00', true);

select pg_temp.esperar_error('D2 documento que no es del titular: HT006 (RN-23)',
    'call sp_registrar_ingreso(3, 2, ''0000000'')', 'HT006');

insert into memo values ('historial_0', (select count(*) from historial_estado_habitacion));
call sp_registrar_ingreso(3, 2, '9012367');
select pg_temp.verificar('D3 sp_registrar_ingreso: reserva EN_CURSO, 301 OCUPADA, estancia creada',
    (select r.estado = 'EN_CURSO' and h.estado = 'OCUPADA' and e.id_estancia is not null
     from reserva r join habitacion h on h.id_habitacion = r.id_habitacion join estancia e on e.id_reserva = r.id_reserva
     where r.id_reserva = 3));
select pg_temp.verificar('D4 trg_habitacion_historial registro DISPONIBLE -> OCUPADA con Luis (2)',
    (select estado_anterior = 'DISPONIBLE' and estado_nuevo = 'OCUPADA' and id_usuario = 2
     from historial_estado_habitacion order by id_historial desc limit 1));

select pg_temp.esperar_error('D5 mantenimiento hoy en la 301 OCUPADA: trigger HT003 (RN-28)',
    'call sp_programar_mantenimiento(9, 1, ''2026-11-10'', ''2026-11-11'', 1)', 'HT003');

select set_config('app.id_usuario', '', true);
select pg_temp.esperar_error('D6 UPDATE directo de estado sin responsable: trigger HT004 (RN-29)',
    'update habitacion set estado = ''FUERA_DE_SERVICIO'' where numero = ''102''', 'HT004');
select pg_temp.esperar_error('D7 UPDATE directo OCUPADA -> DISPONIBLE: trigger HT003',
    'update habitacion set estado = ''DISPONIBLE'' where numero = ''301''', 'HT003');

do $$
declare
    v integer;
begin
    call sp_reservar(7, 2, '2026-11-10', '2026-11-11', 1, 2, v);
    insert into memo values ('reserva_diego', v);
end;
$$;
select pg_temp.esperar_error('D8 mantenimiento en la 103 con reserva activa: HT005 (RN-40)',
    'call sp_programar_mantenimiento(3, 3, ''2026-11-10'', ''2026-11-10'', 1)', 'HT005');

call sp_fuera_de_servicio(3, 1);
select pg_temp.esperar_error('D9 ingreso con la 103 fuera de servicio y sin otra doble libre: HT002 (RN-25)',
    format('call sp_registrar_ingreso(%s, 2, ''1234578'')', pg_temp.m('reserva_diego')), 'HT002');
call sp_terminar_limpieza(4, 3);
call sp_registrar_ingreso(pg_temp.m('reserva_diego')::integer, 2, '1234578');
select pg_temp.verificar('D10 RN-25 reasigna a la 104 (mismo tipo, sin cambio de precio)',
    (select h.numero = '104' and r.total = 260 from reserva r join habitacion h on h.id_habitacion = r.id_habitacion where r.id_reserva = pg_temp.m('reserva_diego')));

select set_config('app.ahora', '2026-11-13 11:00', true);
call sp_registrar_salida(3, 3);
call sp_terminar_limpieza(9, 3);
select pg_temp.verificar('D11 salida y limpieza: reserva FINALIZADA, 301 DISPONIBLE',
    (select r.estado = 'FINALIZADA' and h.estado = 'DISPONIBLE' from reserva r join habitacion h on h.id_habitacion = r.id_habitacion where r.id_reserva = 3));
select pg_temp.verificar('D12 el trigger dejo 3 filas para la 301 (ocupada, limpieza, disponible)',
    (select count(*) = 3 from historial_estado_habitacion where id_habitacion = 9 and fecha_hora >= '2026-11-10 15:00'));


-- E. mantenimiento N:M (habitacion - tipo_mantenimiento)

do $$
declare
    v integer;
begin
    call sp_programar_mantenimiento(2, 3, '2026-11-13', '2026-11-14', 1, 'Pintura de paredes', v);
    insert into memo values ('mant_pintura', v);
    call sp_programar_mantenimiento(2, 1, '2026-11-13', '2026-11-14', 1, 'Cambio de grifo', v);
    insert into memo values ('mant_plomeria', v);
end;
$$;
select pg_temp.verificar('E1 dos tipos de mantenimiento a la vez en la 102 (N:M), habitacion en MANTENIMIENTO',
    (select count(*) = 2 from mantenimiento where id_habitacion = 2 and fecha_inicio = '2026-11-13')
    and (select estado = 'MANTENIMIENTO' from habitacion where id_habitacion = 2));
select pg_temp.esperar_error('E2 mismo tipo, misma habitacion, fechas cruzadas: EXCLUDE 23P01',
    'call sp_programar_mantenimiento(2, 3, ''2026-11-14'', ''2026-11-15'', 1)', '23P01');

call sp_finalizar_mantenimiento(pg_temp.m('mant_pintura')::integer, 1);
select pg_temp.verificar('E3 finaliza pintura: sigue en MANTENIMIENTO por la plomeria',
    (select estado = 'MANTENIMIENTO' from habitacion where id_habitacion = 2));
call sp_finalizar_mantenimiento(pg_temp.m('mant_plomeria')::integer, 1);
select pg_temp.verificar('E4 finaliza plomeria: la 102 vuelve a DISPONIBLE',
    (select estado = 'DISPONIBLE' from habitacion where id_habitacion = 2));

select pg_temp.esperar_error('E5 Ana (huesped) programa un mantenimiento: HT004',
    'call sp_programar_mantenimiento(2, 3, ''2026-11-20'', ''2026-11-20'', 4)', 'HT004');


-- F. inmutabilidad, cuentas y no-show

select pg_temp.esperar_error('F1 UPDATE en movimiento_billetera: trigger HT004 (RN-12)',
    'update movimiento_billetera set monto = 1 where id_movimiento = 1', 'HT004');
select pg_temp.esperar_error('F2 DELETE en historial_estado_habitacion: trigger HT004 (RN-29)',
    'delete from historial_estado_habitacion where id_historial = 1', 'HT004');

do $$
declare
    v varchar;
    i integer;
begin
    for i in 1..5 loop
        call sp_registrar_acceso('diego.rojas@gmail.com', 'clave_mala', v);
    end loop;
    insert into memo values ('bloqueo', case when v = 'HT007 CUENTA_BLOQUEADA' then 1 else 0 end);
end;
$$;
select pg_temp.verificar('F3 5 intentos fallidos bloquean la cuenta (RN-04)',
    pg_temp.m('bloqueo') = 1 and (select estado = 'BLOQUEADA' from usuario where id_usuario = 7));
select pg_temp.verificar('F4 los 5 intentos quedaron en registro_acceso',
    (select count(*) >= 5 from registro_acceso where id_usuario = 7 and not exitoso and fecha_hora = '2026-11-13 11:00'));
select pg_temp.esperar_error('F5 cuenta bloqueada intenta reservar: HT007 (RN-05)',
    'call sp_reservar(7, 1, ''2026-11-25'', ''2026-11-26'', 1, 7)', 'HT007');

call sp_desbloquear_usuario(7, 1);
do $$
declare
    v varchar;
begin
    call sp_registrar_acceso('diego.rojas@gmail.com', 'Huesped04!', v);
    insert into memo values ('login_ok', case when v = 'OK' then 1 else 0 end);
end;
$$;
select pg_temp.verificar('F6 desbloqueo del admin y acceso correcto', pg_temp.m('login_ok') = 1);

select set_config('app.ahora', '2026-11-20 10:00', true);
select pg_temp.esperar_error('F7 no-show antes de las 23:59: HT005 (RN-33)',
    'call sp_marcar_no_presentadas()', 'HT005');

select set_config('app.ahora', '2026-11-20 23:59', true);
call sp_marcar_no_presentadas();
select pg_temp.verificar('F8 la reserva 5 de Ana (llegada 20 nov) pasa a NO_PRESENTADA sin reembolso',
    (select estado = 'NO_PRESENTADA' from reserva where id_reserva = 5)
    and not exists (select 1 from movimiento_billetera where id_reserva = 5 and tipo = 'REEMBOLSO'));


-- G. las restricciones de la fase 1 siguen siendo la ultima barrera

select pg_temp.esperar_error('G1 INSERT directo con tarifa distinta: trigger HT006 (RN-19)',
    'insert into reserva (id_huesped, id_habitacion, id_registrado_por, fecha_llegada, fecha_salida, cantidad_personas, tarifa_aplicada, total) values (6, 10, 6, ''2026-12-10'', ''2026-12-12'', 2, 500, 1000)', 'HT006');
insert into reserva (id_huesped, id_habitacion, id_registrado_por, fecha_llegada, fecha_salida, cantidad_personas, tarifa_aplicada, total)
values (6, 10, 6, '2026-12-10', '2026-12-12', 2, 550, 1100);
select pg_temp.esperar_error('G2 INSERT directo superpuesto en la 302: EXCLUDE 23P01 (RN-38)',
    'insert into reserva (id_huesped, id_habitacion, id_registrado_por, fecha_llegada, fecha_salida, cantidad_personas, tarifa_aplicada, total) values (5, 10, 5, ''2026-12-11'', ''2026-12-13'', 2, 550, 1100)', '23P01');
select pg_temp.verificar('G3 fn_conciliar_billetera al final: todo cuadra',
    (select bool_and(cuadra) from fn_conciliar_billetera()));


-- resultado

select
	id,
	resultado,
	prueba,
	detalle
from resultado_prueba
order by id;

select
	count(*) filter (where resultado = 'OK') as ok,
	count(*) filter (where resultado = 'FALLO') as fallo,
	count(*) as total
from resultado_prueba;

do $$
declare
    r record;
begin
    for r in select * from resultado_prueba order by id loop
        raise notice '% | % | %', r.resultado, r.prueba, r.detalle;
    end loop;
    raise notice 'TOTAL: % OK de %', (select count(*) from resultado_prueba where resultado = 'OK'), (select count(*) from resultado_prueba);
end;
$$;

rollback;
