-- Proyecto final Base de Datos II (SIS-221) - Hotel
-- Fase 3: data warehouse - consultas analiticas (preguntas de negocio)
-- Integrantes: Anton Jimenez, Kael Lopez, Jhon Huayhua
-- Ejecutar sobre hotel_dw despues de 15_dw_etl.sql, una consulta a la vez.

-- Indicadores hoteleros que se usan abajo:
--   ocupacion = noches ocupadas / noches disponibles
--   ADR       = ingreso por alojamiento / noches ocupadas   (tarifa promedio realmente cobrada)
--   RevPAR    = ingreso por alojamiento / noches disponibles (ingreso por habitacion disponible)
-- Las mismas consultas son la base de las medidas del tablero de Power BI.


-- P1. Cuanto ingresa por mes y cuanto se pierde por cancelaciones?
-- ingreso_neto = lo cobrado menos lo devuelto. El mes es el de llegada.
select
    dt.anio,
    dt.mes,
    dt.nombre_mes,
    count(distinct fr.id_reserva) as reservas,
    sum(fr.total) as monto_reservado,
    sum(fr.monto_reembolsado) as monto_reembolsado,
    sum(fr.ingreso_neto) as ingreso_neto,
    round(sum(fr.ingreso_neto) / count(distinct fr.id_reserva), 2) as ticket_promedio
from dw.fact_reservas fr
join dw.dim_tiempo dt on dt.id_dim_tiempo = fr.id_dim_tiempo
group by dt.anio, dt.mes, dt.nombre_mes
order by dt.anio, dt.mes;


-- P2. Como evoluciona la ocupacion, la tarifa promedio (ADR) y el RevPAR?
-- Julio y agosto (temporada alta) duplican la ocupacion de mayo y junio con tarifa mas cara.
select
    dt.anio,
    dt.mes,
    dt.nombre_mes,
    dt.temporada,
    sum(fo.noche_disponible) as noches_disponibles,
    sum(fo.noche_ocupada) as noches_ocupadas,
    round(100.0 * sum(fo.noche_ocupada) / sum(fo.noche_disponible), 1) as ocupacion_pct,
    round(sum(fo.ingreso_noche) / nullif(sum(fo.noche_ocupada), 0), 2) as adr,
    round(sum(fo.ingreso_noche) / sum(fo.noche_disponible), 2) as revpar
from dw.fact_ocupacion_diaria fo
join dw.dim_tiempo dt on dt.id_dim_tiempo = fo.id_dim_tiempo
group by dt.anio, dt.mes, dt.nombre_mes, dt.temporada
order by dt.anio, dt.mes;


-- P3. Que tipo de habitacion rinde mas?
-- La SIMPLE es la mas ocupada pero la SUITE es la que mas ingreso deja por habitacion.
select
    dtipo.nombre as tipo,
    dtipo.categoria_precio,
    count(distinct fo.id_dim_habitacion) as habitaciones,
    round(100.0 * sum(fo.noche_ocupada) / sum(fo.noche_disponible), 1) as ocupacion_pct,
    round(sum(fo.ingreso_noche) / nullif(sum(fo.noche_ocupada), 0), 2) as adr,
    round(sum(fo.ingreso_noche) / sum(fo.noche_disponible), 2) as revpar,
    sum(fo.ingreso_noche) as ingreso_alojamiento,
    round(100.0 * sum(fo.ingreso_noche) / sum(sum(fo.ingreso_noche)) over (), 1) as participacion_pct
from dw.fact_ocupacion_diaria fo
join dw.dim_tipo_habitacion dtipo on dtipo.id_dim_tipo = fo.id_dim_tipo
group by dtipo.nombre, dtipo.categoria_precio
order by revpar desc;


-- P4. Que dias de la semana se llena el hotel y cuales quedan vacios?
-- Viernes y sabado son los fuertes; miercoles y jueves, los flojos (candidatos a promocion).
select
    dt.dia_semana,
    dt.nombre_dia,
    dt.es_fin_de_semana,
    round(100.0 * sum(fo.noche_ocupada) / sum(fo.noche_disponible), 1) as ocupacion_pct,
    round(sum(fo.ingreso_noche) / sum(fo.noche_disponible), 2) as revpar
from dw.fact_ocupacion_diaria fo
join dw.dim_tiempo dt on dt.id_dim_tiempo = fo.id_dim_tiempo
group by dt.dia_semana, dt.nombre_dia, dt.es_fin_de_semana
order by dt.dia_semana;


-- P5. Cuantas reservas se pierden y por que canal?
-- Quien reserva por su cuenta cancela y falta mas que quien reserva en recepcion.
select
    fr.canal,
    count(*) as reservas,
    sum(fr.es_cancelada) as canceladas,
    round(100.0 * sum(fr.es_cancelada) / count(*), 1) as cancelacion_pct,
    sum(fr.es_no_presentada) as no_presentadas,
    round(100.0 * sum(fr.es_no_presentada) / count(*), 1) as no_presentacion_pct,
    round(avg(fr.dias_anticipacion), 1) as anticipacion_promedio_dias
from dw.fact_reservas fr
group by fr.canal
order by fr.canal;


-- P6. Reservar con mucha anticipacion aumenta las cancelaciones?
-- Division condicional con case (semana 9): cada reserva cae en un tramo de anticipacion.
select
    case
        when fr.dias_anticipacion <= 2 then '1. Ultimo momento (0 a 2 dias)'
        when fr.dias_anticipacion <= 7 then '2. Una semana (3 a 7 dias)'
        when fr.dias_anticipacion <= 14 then '3. Dos semanas (8 a 14 dias)'
        else '4. Mas de dos semanas (15 o mas)'
    end as tramo_anticipacion,
    count(*) as reservas,
    sum(fr.es_cancelada) as canceladas,
    round(100.0 * sum(fr.es_cancelada) / count(*), 1) as cancelacion_pct,
    sum(fr.monto_reembolsado) as monto_reembolsado
from dw.fact_reservas fr
group by 1
order by 1;


-- P7. Que pasa con el dinero de cada reserva segun como termino?
-- Una cancelacion devuelve casi todo; una no presentacion deja el 100 % sin dar el servicio.
select
    de.grupo,
    de.estado,
    count(*) as reservas,
    sum(fr.total) as monto_reservado,
    sum(fr.monto_reembolsado) as monto_reembolsado,
    sum(fr.ingreso_neto) as ingreso_neto,
    round(100.0 * sum(fr.ingreso_neto) / sum(sum(fr.ingreso_neto)) over (), 1) as participacion_pct
from dw.fact_reservas fr
join dw.dim_estado_reserva de on de.id_dim_estado = fr.id_dim_estado
group by de.grupo, de.estado
order by de.grupo, de.estado;


-- P8. Quienes son los mejores huespedes y cuanto pesan? (ranking con funciones de ventana)
select
    rank() over (order by sum(fr.ingreso_neto) desc) as puesto,
    dh.nombre_completo,
    dh.segmento,
    count(*) as reservas,
    sum(fr.noches_ocupadas) as noches,
    sum(fr.ingreso_neto) as ingreso_neto,
    round(100.0 * sum(fr.ingreso_neto) / sum(sum(fr.ingreso_neto)) over (), 1) as participacion_pct,
    round(100.0 * sum(sum(fr.ingreso_neto)) over (order by sum(fr.ingreso_neto) desc) / sum(sum(fr.ingreso_neto)) over (), 1) as acumulado_pct
from dw.fact_reservas fr
join dw.dim_huesped dh on dh.id_dim_huesped = fr.id_dim_huesped
group by dh.nombre_completo, dh.segmento
order by puesto
limit 10;

-- resumen por segmento: cuantos huespedes hay en cada uno y cuanto aportan
select
    dh.segmento,
    count(distinct dh.id_dim_huesped) as huespedes,
    count(fr.id_fact_reserva) as reservas,
    coalesce(sum(fr.ingreso_neto), 0) as ingreso_neto,
    round(coalesce(sum(fr.ingreso_neto), 0) / count(distinct dh.id_dim_huesped), 2) as ingreso_por_huesped
from dw.dim_huesped dh
left join dw.fact_reservas fr on fr.id_dim_huesped = dh.id_dim_huesped
group by dh.segmento
order by ingreso_neto desc;


-- P9. Se usan todas las habitaciones por igual?
-- sp_reservar asigna siempre la habitacion libre de numero mas bajo: dentro de un mismo tipo
-- unas se desgastan mucho mas que otras. Tambien muestra las noches perdidas por mantenimiento.
select
    dhab.numero,
    dhab.tipo,
    dhab.piso,
    sum(fo.noche_ocupada) as noches_ocupadas,
    sum(fo.noche_mantenimiento) as noches_mantenimiento,
    round(100.0 * sum(fo.noche_ocupada) / nullif(sum(fo.noche_disponible), 0), 1) as ocupacion_pct,
    sum(fo.ingreso_noche) as ingreso_alojamiento
from dw.fact_ocupacion_diaria fo
join dw.dim_habitacion dhab on dhab.id_dim_habitacion = fo.id_dim_habitacion
group by dhab.numero, dhab.tipo, dhab.piso
order by dhab.tipo, dhab.numero;


-- P10. Tendencia: ingreso de cada mes contra el mes anterior (lag) y acumulado del periodo
select
    anio_mes,
    ingreso_alojamiento,
    lag(ingreso_alojamiento) over (order by anio_mes) as mes_anterior,
    round(100.0 * (ingreso_alojamiento - lag(ingreso_alojamiento) over (order by anio_mes))
        / nullif(lag(ingreso_alojamiento) over (order by anio_mes), 0), 1) as variacion_pct,
    sum(ingreso_alojamiento) over (order by anio_mes) as acumulado
from (
    select
        dt.anio_mes,
        sum(fo.ingreso_noche) as ingreso_alojamiento
    from dw.fact_ocupacion_diaria fo
    join dw.dim_tiempo dt on dt.id_dim_tiempo = fo.id_dim_tiempo
    group by dt.anio_mes
) mensual
order by anio_mes;


-- P11. Con cuanta anticipacion se reserva? (usa la segunda fecha: el dia en que se hizo la reserva)
select
    dtr.nombre_dia as dia_en_que_se_reserva,
    count(*) as reservas,
    round(avg(fr.dias_anticipacion), 1) as anticipacion_promedio_dias,
    sum(fr.total) as monto_reservado
from dw.fact_reservas fr
join dw.dim_tiempo dtr on dtr.id_dim_tiempo = fr.id_dim_tiempo_reserva
group by dtr.dia_semana, dtr.nombre_dia
order by dtr.dia_semana;
