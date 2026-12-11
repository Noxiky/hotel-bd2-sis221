-- Proyecto final Base de Datos II (SIS-221) - Hotel
-- Fase 3: data warehouse - verificacion (OK / FALLO)
-- Integrantes: Anton Jimenez, Kael Lopez, Jhon Huayhua
-- Ejecutar sobre hotel_dw despues de 15_dw_etl.sql. Solo consulta: no modifica nada.

-- Compara el data warehouse contra el OLTP en vivo (por dblink) y contra sus propias capas.
-- Si alguien cambia hotel_db despues de la ultima carga, las pruebas V dan FALLO hasta
-- volver a ejecutar:  call dw.etl_ejecutar_todo();


-- 1. el DW cuadra con el OLTP y entre capas: todas deben decir OK

with oltp as (
    select *
    from dblink(dw.fn_conexion_oltp(), $q$
        select
            (select count(*) from reserva),
            (select coalesce(sum(total), 0) from reserva),
            (select coalesce(sum(monto), 0) from movimiento_billetera where tipo = 'PAGO'),
            (select coalesce(sum(monto), 0) from movimiento_billetera where tipo = 'REEMBOLSO'),
            (select count(*) from usuario u join rol r on r.id_rol = u.id_rol where r.nombre = 'HUESPED'),
            (select count(*) from habitacion),
            (select count(*) from reserva where estado = 'CANCELADA'),
            (select count(*) from reserva where estado = 'NO_PRESENTADA'),
            (select coalesce(sum(least(fecha_salida, (select greatest(max(fecha_registro)::date, max(fecha_salida) filter (where estado = 'FINALIZADA'), max(fecha_llegada) filter (where estado in ('EN_CURSO', 'NO_PRESENTADA'))) + 1 from reserva)) - fecha_llegada), 0)
             from reserva where estado in ('FINALIZADA', 'EN_CURSO')),
            (select fn_ocupacion_dia(date '2026-08-15'))
    $q$) as t(reservas bigint, total numeric, pagos numeric, reembolsos numeric, cuentas_huesped bigint,
              habitaciones bigint, canceladas bigint, no_presentadas bigint, noches_ocupadas bigint, ocupacion_15_ago numeric)
),
pruebas as (
    select 1 as n, 'V01 bronce_reserva tiene las mismas filas que reserva (OLTP)' as prueba,
        (select reservas::text from oltp) as esperado,
        (select count(*)::text from dw.bronce_reserva) as obtenido
    union all
    select 2, 'V02 plata_reservas + descartadas = bronce_reserva',
        (select count(*)::text from dw.bronce_reserva),
        ((select count(*) from dw.plata_reservas)
            + (select count(distinct id_registro) from dw.errores_calidad where tabla = 'bronce_reserva' and accion = 'DESCARTADO'))::text
    union all
    select 3, 'V03 fact_reservas tiene una fila por cada reserva de plata',
        (select count(*)::text from dw.plata_reservas),
        (select count(*)::text from dw.fact_reservas)
    union all
    select 4, 'V04 suma de total en fact_reservas = suma de total en reserva (OLTP)',
        (select total::text from oltp),
        (select coalesce(sum(total), 0)::text from dw.fact_reservas)
    union all
    select 5, 'V05 suma de monto_pagado = movimientos PAGO (OLTP)',
        (select pagos::text from oltp),
        (select coalesce(sum(monto_pagado), 0)::text from dw.fact_reservas)
    union all
    select 6, 'V06 suma de monto_reembolsado = movimientos REEMBOLSO (OLTP)',
        (select reembolsos::text from oltp),
        (select coalesce(sum(monto_reembolsado), 0)::text from dw.fact_reservas)
    union all
    select 7, 'V07 canceladas en el DW = canceladas en el OLTP',
        (select canceladas::text from oltp),
        (select coalesce(sum(es_cancelada), 0)::text from dw.fact_reservas)
    union all
    select 8, 'V08 no presentadas en el DW = no presentadas en el OLTP',
        (select no_presentadas::text from oltp),
        (select coalesce(sum(es_no_presentada), 0)::text from dw.fact_reservas)
    union all
    select 9, 'V09 dim_huesped = cuentas de huesped - unificadas - descartadas',
        ((select cuentas_huesped from oltp)
            - (select count(distinct id_registro) from dw.errores_calidad where tabla = 'bronce_usuario' and accion in ('UNIFICADO', 'DESCARTADO')))::text,
        (select count(*)::text from dw.dim_huesped)
    union all
    select 10, 'V10 dim_habitacion tiene todas las habitaciones del OLTP',
        (select habitaciones::text from oltp),
        (select count(*)::text from dw.dim_habitacion)
    union all
    select 11, 'V11 fact_ocupacion_diaria = habitaciones x dias (una fila por habitacion y dia)',
        ((select count(*) from dw.dim_habitacion) * (select count(distinct id_dim_tiempo) from dw.fact_ocupacion_diaria))::text,
        (select count(*)::text from dw.fact_ocupacion_diaria)
    union all
    select 12, 'V12 noches ocupadas de la foto diaria = noches de estancias del OLTP',
        (select noches_ocupadas::text from oltp),
        (select coalesce(sum(noche_ocupada), 0)::text from dw.fact_ocupacion_diaria)
    union all
    select 13, 'V13 ingreso por noches de la foto diaria = noches ocupadas x tarifa (fact_reservas)',
        (select coalesce(sum(fo.ingreso_noche), 0)::text from dw.fact_ocupacion_diaria fo),
        (select coalesce(sum(fr.tarifa_aplicada), 0)::text
         from dw.fact_reservas fr
         join dw.fact_ocupacion_diaria fo on fo.id_reserva = fr.id_reserva)
    union all
    select 14, 'V14 ocupacion del 15/08 en el DW = fn_ocupacion_dia() de la fase 2',
        (select ocupacion_15_ago::text from oltp),
        (select round(100.0 * sum(fo.noche_ocupada) / count(*), 2)::text
         from dw.fact_ocupacion_diaria fo
         join dw.dim_tiempo dt on dt.id_dim_tiempo = fo.id_dim_tiempo
         where dt.fecha = date '2026-08-15')
    union all
    select 15, 'V15 ningun hecho quedo sin su dimension (FK nulas o huerfanas)',
        '0',
        (select count(*)::text
         from dw.fact_reservas fr
         left join dw.dim_huesped dh on dh.id_dim_huesped = fr.id_dim_huesped
         left join dw.dim_habitacion dhab on dhab.id_dim_habitacion = fr.id_dim_habitacion
         left join dw.dim_tiempo dt on dt.id_dim_tiempo = fr.id_dim_tiempo
         where dh.id_dim_huesped is null or dhab.id_dim_habitacion is null or dt.id_dim_tiempo is null)
    union all
    select 16, 'V16 ningun documento de huesped repetido en la dimension',
        '0',
        (select count(*)::text from (select documento from dw.dim_huesped group by documento having count(*) > 1) d)
    union all
    select 17, 'V17 la ultima ejecucion del ETL termino en OK',
        'OK',
        (select estado::text from dw.log_etl where paso = 'ETL Completo' order by id_log desc limit 1)
)
select
    prueba,
    esperado,
    obtenido,
    resultado
from (
    select
        n,
        prueba,
        esperado,
        obtenido,
        case when esperado = obtenido then 'OK' else 'FALLO' end as resultado
    from pruebas
    union all
    select
        99,
        'TOTAL: pruebas ejecutadas (esperado) y pruebas OK (obtenido)',
        count(*)::text,
        (count(*) filter (where esperado = obtenido))::text,
        case when count(*) = count(*) filter (where esperado = obtenido) then 'OK' else 'FALLO' end
    from pruebas
) r
order by n;


-- 2. conteos esperados con los datos del repositorio (02_datos_prueba + 10_datos_historicos)
-- La simulacion usa semilla fija, asi que a todos nos tiene que dar lo mismo.

select
    tabla,
    esperado,
    obtenido,
    case when esperado = obtenido then 'OK' else 'FALLO' end as resultado
from (
    select 1 as n, 'bronce_reserva' as tabla, 357 as esperado, (select count(*)::integer from dw.bronce_reserva) as obtenido
    union all select 2, 'bronce_movimiento_billetera', 782, (select count(*)::integer from dw.bronce_movimiento_billetera)
    union all select 3, 'plata_huespedes', 29, (select count(*)::integer from dw.plata_huespedes)
    union all select 4, 'plata_reservas', 357, (select count(*)::integer from dw.plata_reservas)
    union all select 5, 'plata_mantenimientos', 16, (select count(*)::integer from dw.plata_mantenimientos)
    union all select 6, 'errores_calidad', 11, (select count(*)::integer from dw.errores_calidad)
    union all select 7, 'dim_tiempo', 245, (select count(*)::integer from dw.dim_tiempo)
    union all select 8, 'dim_huesped', 29, (select count(*)::integer from dw.dim_huesped)
    union all select 9, 'dim_habitacion', 10, (select count(*)::integer from dw.dim_habitacion)
    union all select 10, 'dim_tipo_habitacion', 4, (select count(*)::integer from dw.dim_tipo_habitacion)
    union all select 11, 'dim_estado_reserva', 5, (select count(*)::integer from dw.dim_estado_reserva)
    union all select 12, 'fact_reservas', 357, (select count(*)::integer from dw.fact_reservas)
    union all select 13, 'fact_ocupacion_diaria', 1990, (select count(*)::integer from dw.fact_ocupacion_diaria)
) conteos
order by n;
