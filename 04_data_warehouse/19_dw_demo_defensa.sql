-- Proyecto final Base de Datos II (SIS-221) - Hotel
-- Fase 3: data warehouse - demo en vivo para la defensa
-- Integrantes: Anton Jimenez, Kael Lopez, Jhon Huayhua
-- Ejecutar sobre hotel_dw, bloque por bloque (seleccionar + F5).
-- Nota: el bloque 2 crea una reserva real en hotel_db. Despues de la demo, los conteos fijos
-- de la seccion 2 de 16_dw_verificacion.sql ya no coinciden (la seccion 1 si debe dar OK).


-- 1. como esta el data warehouse ahora
select
    (select count(*) from dw.fact_reservas) as reservas_en_dw,
    (select sum(ingreso_neto) from dw.fact_reservas) as ingreso_neto,
    (select max(fin) from dw.log_etl where paso = 'ETL Completo' and estado = 'OK') as ultima_carga_ok;


-- 2. pasa algo nuevo en el hotel: Pedro recarga su billetera y reserva una SUITE
-- (se llama a los procedimientos de la fase 2 en hotel_db a traves de dblink)
select *
from dblink(dw.fn_conexion_oltp(), 'call sp_recargar_billetera(5, 1500, 2, null)')
    as t(saldo numeric);

select *
from dblink(dw.fn_conexion_oltp(),
        format('call sp_reservar(5, 4, %L, %L, 2, 2, null)', current_date + 3, current_date + 5))
    as t(id_reserva integer);


-- 3. el DW todavia no se entero: sigue con la misma cantidad que en el bloque 1
select count(*) as reservas_en_dw
from dw.fact_reservas;


-- 4. se ejecuta el ETL completo: bronce -> plata -> dimensiones -> hechos
call dw.etl_ejecutar_todo();


-- 5. la reserva nueva ya esta en la tabla de hechos, con todas sus dimensiones
select
    fr.id_reserva,
    dh.nombre_completo as huesped,
    dhab.numero as habitacion,
    dtipo.nombre as tipo,
    dt.fecha as llegada,
    dtr.fecha as reservada_el,
    de.estado,
    fr.canal,
    fr.noches,
    fr.total,
    fr.monto_pagado
from dw.fact_reservas fr
join dw.dim_huesped dh on dh.id_dim_huesped = fr.id_dim_huesped
join dw.dim_habitacion dhab on dhab.id_dim_habitacion = fr.id_dim_habitacion
join dw.dim_tipo_habitacion dtipo on dtipo.id_dim_tipo = fr.id_dim_tipo
join dw.dim_tiempo dt on dt.id_dim_tiempo = fr.id_dim_tiempo
join dw.dim_tiempo dtr on dtr.id_dim_tiempo = fr.id_dim_tiempo_reserva
join dw.dim_estado_reserva de on de.id_dim_estado = fr.id_dim_estado
order by fr.id_reserva desc
limit 3;


-- 6. el log: un registro por tabla cargada, con filas y tiempo
select
    paso,
    estado,
    mensaje,
    registros_procesados,
    round(extract(epoch from (fin - inicio))::numeric * 1000, 1) as milisegundos
from dw.log_etl
where inicio >= (select max(inicio) from dw.log_etl where paso = 'ETL Completo')
order by id_log;


-- 7. que pasa si el ETL falla a mitad de camino (se apunta a una base que no existe)
update dw.parametro_etl
set valor = replace(valor, 'dbname=hotel_db', 'dbname=base_que_no_existe')
where clave = 'conexion_oltp';

call dw.etl_ejecutar_todo();          -- termina con WARNING, sin romper nada

-- el error quedo guardado en el log...
select
    paso,
    estado,
    mensaje,
    fin
from dw.log_etl
order by id_log desc
limit 2;

-- ...y el DW conserva completa la ultima carga correcta (misma cantidad que en el bloque 5)
select count(*) as reservas_en_dw
from dw.fact_reservas;

-- se restaura la conexion
update dw.parametro_etl
set valor = replace(valor, 'dbname=base_que_no_existe', 'dbname=hotel_db')
where clave = 'conexion_oltp';

-- y se vuelve a cargar: la ultima ejecucion del log queda otra vez en OK
call dw.etl_ejecutar_todo();


-- 8. calidad de datos: ejecutar 17_dw_prueba_calidad.sql (21 registros sucios, begin ... rollback)

-- 9. verificacion final: la seccion 1 de 16_dw_verificacion.sql debe dar 17 de 17 en OK
