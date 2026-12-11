-- Proyecto final Base de Datos II (SIS-221) - Hotel
-- Fase 3: data warehouse - capa ORO (modelo dimensional)
-- Integrantes: Anton Jimenez, Kael Lopez, Jhon Huayhua
-- Ejecutar sobre hotel_dw despues de 13_dw_plata.sql

-- Modelo estrella con dos tablas de hechos que comparten dimensiones (ver diseno.md):
--   fact_reservas          grano: una fila por reserva
--   fact_ocupacion_diaria  grano: una fila por habitacion y por dia
-- Dimensiones: dim_tiempo, dim_huesped, dim_habitacion, dim_tipo_habitacion, dim_estado_reserva
-- Cada dimension tiene su clave subrogada (id_dim_*) y conserva la clave del OLTP.

drop table if exists dw.fact_ocupacion_diaria;
drop table if exists dw.fact_reservas;
drop table if exists dw.dim_tiempo;
drop table if exists dw.dim_huesped;
drop table if exists dw.dim_habitacion;
drop table if exists dw.dim_tipo_habitacion;
drop table if exists dw.dim_estado_reserva;


-- 1. dimensiones

-- la clave es la fecha como numero (20260715): se lee sola y no cambia entre cargas
create table dw.dim_tiempo (
    id_dim_tiempo integer primary key,
    fecha date not null unique,
    anio integer not null,
    trimestre integer not null,
    mes integer not null,
    nombre_mes varchar(20) not null,
    anio_mes char(7) not null,
    dia integer not null,
    dia_semana integer not null,
    nombre_dia varchar(20) not null,
    es_fin_de_semana boolean not null,
    temporada varchar(10) not null
);

create table dw.dim_tipo_habitacion (
    id_dim_tipo serial primary key,
    id_tipo integer not null,
    nombre varchar(40) not null,
    capacidad smallint not null,
    tarifa_noche numeric(10,2) not null,
    categoria_precio varchar(15) not null
);

create table dw.dim_habitacion (
    id_dim_habitacion serial primary key,
    id_habitacion integer not null,
    numero varchar(5) not null,
    piso smallint not null,
    id_tipo integer not null,
    tipo varchar(40) not null,
    capacidad smallint not null
);

create table dw.dim_huesped (
    id_dim_huesped serial primary key,
    id_huesped integer not null,
    nombre_completo varchar(170) not null,
    documento varchar(20) not null,
    correo varchar(120) not null,
    dominio_correo varchar(60) not null,
    telefono varchar(20) not null,
    estado_cuenta varchar(12) not null,
    fecha_registro date not null,
    estancias integer not null,
    segmento varchar(15) not null
);

create table dw.dim_estado_reserva (
    id_dim_estado serial primary key,
    estado varchar(15) not null,
    descripcion varchar(100) not null,
    grupo varchar(15) not null
);


-- 2. tablas de hechos

-- una fila por reserva; el tiempo principal es la fecha de llegada y ademas se guarda
-- la fecha en que se hizo la reserva (misma dimension usada dos veces)
create table dw.fact_reservas (
    id_fact_reserva serial primary key,
    id_dim_tiempo integer not null,
    id_dim_tiempo_reserva integer not null,
    id_dim_huesped integer not null,
    id_dim_habitacion integer not null,
    id_dim_tipo integer not null,
    id_dim_estado integer not null,
    id_reserva integer not null,
    canal varchar(15) not null,
    noches integer not null,
    cantidad_personas integer not null,
    dias_anticipacion integer not null,
    tarifa_aplicada numeric(10,2) not null,
    total numeric(10,2) not null,
    monto_pagado numeric(10,2) not null,
    monto_reembolsado numeric(10,2) not null,
    ingreso_neto numeric(10,2) not null,
    noches_ocupadas integer not null,
    es_cancelada integer not null,
    es_no_presentada integer not null,
    fecha_carga timestamp default current_timestamp,

    constraint fk_fact_reserva_tiempo foreign key (id_dim_tiempo)
        references dw.dim_tiempo(id_dim_tiempo),
    constraint fk_fact_reserva_tiempo_reserva foreign key (id_dim_tiempo_reserva)
        references dw.dim_tiempo(id_dim_tiempo),
    constraint fk_fact_reserva_huesped foreign key (id_dim_huesped)
        references dw.dim_huesped(id_dim_huesped),
    constraint fk_fact_reserva_habitacion foreign key (id_dim_habitacion)
        references dw.dim_habitacion(id_dim_habitacion),
    constraint fk_fact_reserva_tipo foreign key (id_dim_tipo)
        references dw.dim_tipo_habitacion(id_dim_tipo),
    constraint fk_fact_reserva_estado foreign key (id_dim_estado)
        references dw.dim_estado_reserva(id_dim_estado)
);

-- foto diaria: una fila por habitacion y por dia, desde la primera llegada hasta la fecha de
-- corte. Dice si esa noche la habitacion estuvo OCUPADA, en MANTENIMIENTO o LIBRE y cuanto
-- ingreso genero. De aqui salen la ocupacion, la tarifa promedio (ADR) y el RevPAR.
create table dw.fact_ocupacion_diaria (
    id_fact_ocupacion serial primary key,
    id_dim_tiempo integer not null,
    id_dim_habitacion integer not null,
    id_dim_tipo integer not null,
    id_reserva integer,
    estado_dia varchar(15) not null,
    noche_disponible integer not null,
    noche_ocupada integer not null,
    noche_mantenimiento integer not null,
    ingreso_noche numeric(10,2) not null,
    fecha_carga timestamp default current_timestamp,

    constraint fk_fact_ocupacion_tiempo foreign key (id_dim_tiempo)
        references dw.dim_tiempo(id_dim_tiempo),
    constraint fk_fact_ocupacion_habitacion foreign key (id_dim_habitacion)
        references dw.dim_habitacion(id_dim_habitacion),
    constraint fk_fact_ocupacion_tipo foreign key (id_dim_tipo)
        references dw.dim_tipo_habitacion(id_dim_tipo),
    constraint uq_fact_ocupacion_grano unique (id_dim_tiempo, id_dim_habitacion),
    constraint ck_fact_ocupacion_estado check (estado_dia in ('OCUPADA', 'MANTENIMIENTO', 'LIBRE'))
);

create index idx_fact_reservas_tiempo on dw.fact_reservas(id_dim_tiempo);
create index idx_fact_reservas_huesped on dw.fact_reservas(id_dim_huesped);
create index idx_fact_ocupacion_tiempo on dw.fact_ocupacion_diaria(id_dim_tiempo);


-- 3. carga de dimensiones

create or replace procedure dw.etl_cargar_dimensiones()
language plpgsql
as $$
declare
    v_inicio timestamp;
    v_registros integer := 0;
    v_total integer := 0;
    v_desde date;
    v_hasta date;
begin
    raise notice 'INICIANDO CARGA DE DIMENSIONES';

    -- cascade tambien vacia las tablas de hechos (dependen de las dimensiones)
    truncate table dw.dim_tiempo, dw.dim_tipo_habitacion, dw.dim_habitacion, dw.dim_huesped, dw.dim_estado_reserva
        restart identity cascade;

    -- dim_tiempo: meses completos que cubren todas las fechas de reservas y mantenimientos
    v_inicio := clock_timestamp();

    select
        date_trunc('month', min(fecha))::date,
        (date_trunc('month', max(fecha)) + interval '1 month - 1 day')::date
    into v_desde, v_hasta
    from (
        select fecha_reserva as fecha from dw.plata_reservas
        union all select fecha_llegada from dw.plata_reservas
        union all select fecha_salida from dw.plata_reservas
        union all select fecha_inicio from dw.plata_mantenimientos
        union all select fecha_fin from dw.plata_mantenimientos
    ) fechas;

    insert into dw.dim_tiempo (id_dim_tiempo, fecha, anio, trimestre, mes, nombre_mes, anio_mes, dia,
                               dia_semana, nombre_dia, es_fin_de_semana, temporada)
    select
        to_char(f, 'YYYYMMDD')::integer,
        f::date,
        extract(year from f)::integer,
        extract(quarter from f)::integer,
        extract(month from f)::integer,
        (array['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto',
               'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'])[extract(month from f)::integer],
        to_char(f, 'YYYY-MM'),
        extract(day from f)::integer,
        extract(isodow from f)::integer,
        (array['Lunes', 'Martes', 'Miercoles', 'Jueves', 'Viernes', 'Sabado', 'Domingo'])[extract(isodow from f)::integer],
        extract(isodow from f) in (5, 6),                 -- noches de viernes y sabado
        -- julio y agosto: vacaciones de invierno, el hotel cobra tarifa de temporada alta
        case when extract(month from f) in (7, 8) then 'ALTA' else 'REGULAR' end
    from generate_series(v_desde, v_hasta, interval '1 day') as f;
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;
    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Dimensiones', 'OK', 'dim_tiempo', v_registros, v_inicio);
    raise notice ' % filas en dim_tiempo (% a %)', v_registros, v_desde, v_hasta;

    -- dim_tipo_habitacion, con la categoria de precio (division condicional con case)
    v_inicio := clock_timestamp();
    insert into dw.dim_tipo_habitacion (id_tipo, nombre, capacidad, tarifa_noche, categoria_precio)
    select
        id_tipo,
        nombre,
        capacidad,
        tarifa_noche,
        case
            when tarifa_noche < 200 then 'ECONOMICA'
            when tarifa_noche < 400 then 'ESTANDAR'
            else 'PREMIUM'
        end as categoria_precio
    from dw.plata_tipos_habitacion
    order by id_tipo;
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;
    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Dimensiones', 'OK', 'dim_tipo_habitacion', v_registros, v_inicio);
    raise notice ' % filas en dim_tipo_habitacion', v_registros;

    -- dim_habitacion (lleva el tipo desnormalizado para filtrar sin mas joins)
    v_inicio := clock_timestamp();
    insert into dw.dim_habitacion (id_habitacion, numero, piso, id_tipo, tipo, capacidad)
    select
        ph.id_habitacion,
        ph.numero,
        ph.piso,
        ph.id_tipo,
        pt.nombre,
        pt.capacidad
    from dw.plata_habitaciones ph
    join dw.plata_tipos_habitacion pt on pt.id_tipo = ph.id_tipo
    order by ph.id_habitacion;
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;
    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Dimensiones', 'OK', 'dim_habitacion', v_registros, v_inicio);
    raise notice ' % filas en dim_habitacion', v_registros;

    -- dim_huesped, con el segmento segun las estancias que ya completo
    v_inicio := clock_timestamp();
    insert into dw.dim_huesped (id_huesped, nombre_completo, documento, correo, dominio_correo, telefono,
                                estado_cuenta, fecha_registro, estancias, segmento)
    select
        ph.id_huesped,
        ph.nombre_completo,
        ph.documento,
        ph.correo,
        split_part(ph.correo, '@', 2),
        ph.telefono,
        ph.estado_cuenta,
        ph.fecha_registro::date,
        coalesce(e.estancias, 0),
        case
            when coalesce(e.estancias, 0) >= 12 then 'FRECUENTE'
            when coalesce(e.estancias, 0) >= 5 then 'RECURRENTE'
            when coalesce(e.estancias, 0) >= 1 then 'OCASIONAL'
            else 'SIN ESTANCIAS'
        end as segmento
    from dw.plata_huespedes ph
    left join (
        select
            id_huesped,
            count(*)::integer as estancias
        from dw.plata_reservas
        where estado in ('FINALIZADA', 'EN_CURSO')
        group by id_huesped
    ) e on e.id_huesped = ph.id_huesped
    order by ph.id_huesped;
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;
    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Dimensiones', 'OK', 'dim_huesped', v_registros, v_inicio);
    raise notice ' % filas en dim_huesped', v_registros;

    -- dim_estado_reserva: catalogo fijo; el grupo resume si la venta se concreto o se perdio
    v_inicio := clock_timestamp();
    insert into dw.dim_estado_reserva (estado, descripcion, grupo) values
    ('CONFIRMADA', 'Pagada, el huesped todavia no llega', 'PENDIENTE'),
    ('EN_CURSO', 'El huesped esta alojado', 'CONCRETADA'),
    ('FINALIZADA', 'El huesped se alojo y ya salio', 'CONCRETADA'),
    ('CANCELADA', 'Cancelada antes del ingreso, con reembolso', 'PERDIDA'),
    ('NO_PRESENTADA', 'El huesped no llego, sin reembolso', 'PERDIDA');
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;
    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Dimensiones', 'OK', 'dim_estado_reserva', v_registros, v_inicio);
    raise notice ' % filas en dim_estado_reserva', v_registros;

    raise notice 'CARGA DIMENSIONES COMPLETADA: % filas en 5 dimensiones', v_total;
end;
$$;


-- 4. carga de hechos

create or replace procedure dw.etl_cargar_hechos()
language plpgsql
as $$
declare
    v_inicio timestamp;
    v_registros integer := 0;
    v_total integer := 0;
    v_esperado numeric;
    v_obtenido numeric;
    v_desde date;
    v_corte date;
begin
    raise notice 'INICIANDO CARGA DE HECHOS';

    truncate table dw.fact_reservas, dw.fact_ocupacion_diaria restart identity;

    -- 4.1 fact_reservas: una fila por reserva
    v_inicio := clock_timestamp();
    insert into dw.fact_reservas (id_dim_tiempo, id_dim_tiempo_reserva, id_dim_huesped, id_dim_habitacion, id_dim_tipo,
                                  id_dim_estado, id_reserva, canal, noches, cantidad_personas, dias_anticipacion,
                                  tarifa_aplicada, total, monto_pagado, monto_reembolsado, ingreso_neto,
                                  noches_ocupadas, es_cancelada, es_no_presentada)
    select
        dt.id_dim_tiempo,
        dtr.id_dim_tiempo,
        dh.id_dim_huesped,
        dhab.id_dim_habitacion,
        dtipo.id_dim_tipo,
        de.id_dim_estado,
        pr.id_reserva,
        pr.canal,
        pr.noches,
        pr.cantidad_personas,
        pr.fecha_llegada - pr.fecha_reserva,
        pr.tarifa_aplicada,
        pr.total,
        pr.monto_pagado,
        pr.monto_reembolsado,
        -- lo que de verdad le quedo al hotel: lo cobrado menos lo devuelto
        pr.monto_pagado - pr.monto_reembolsado,
        case when pr.estado in ('FINALIZADA', 'EN_CURSO') then pr.noches else 0 end,
        case when pr.estado = 'CANCELADA' then 1 else 0 end,
        case when pr.estado = 'NO_PRESENTADA' then 1 else 0 end
    from dw.plata_reservas pr
    join dw.dim_tiempo dt on dt.fecha = pr.fecha_llegada
    join dw.dim_tiempo dtr on dtr.fecha = pr.fecha_reserva
    join dw.dim_huesped dh on dh.id_huesped = pr.id_huesped
    join dw.dim_habitacion dhab on dhab.id_habitacion = pr.id_habitacion
    join dw.dim_tipo_habitacion dtipo on dtipo.id_tipo = dhab.id_tipo
    join dw.dim_estado_reserva de on de.estado = pr.estado;
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;

    -- verificacion: la tabla de hechos tiene que cuadrar con plata; si no, se cancela toda la carga
    select count(*), coalesce(sum(total), 0) into v_esperado, v_obtenido from dw.plata_reservas;
    if v_registros <> v_esperado then
        raise exception 'fact_reservas tiene % filas y plata_reservas %: alguna reserva no encontro su dimension', v_registros, v_esperado;
    end if;
    if v_obtenido <> (select coalesce(sum(total), 0) from dw.fact_reservas) then
        raise exception 'el total de fact_reservas no cuadra con plata_reservas (%)', v_obtenido;
    end if;

    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Hechos', 'OK', 'fact_reservas', v_registros, v_inicio);
    raise notice ' % filas en fact_reservas (cuadra con plata: Bs %)', v_registros, v_obtenido;

    -- 4.2 fact_ocupacion_diaria: habitacion x dia, de la primera llegada a la fecha de corte
    -- (fecha de corte = ultimo dia con actividad en los datos: la ultima reserva registrada, la ultima
    -- salida o la ultima llegada atendida. No depende del reloj: las noches futuras no se cuentan)
    v_inicio := clock_timestamp();

    select
        min(fecha_llegada),
        greatest(
            max(fecha_reserva),
            max(fecha_salida) filter (where estado = 'FINALIZADA'),
            max(fecha_llegada) filter (where estado in ('EN_CURSO', 'NO_PRESENTADA'))
        )
    into v_desde, v_corte
    from dw.plata_reservas;

    insert into dw.fact_ocupacion_diaria (id_dim_tiempo, id_dim_habitacion, id_dim_tipo, id_reserva, estado_dia,
                                          noche_disponible, noche_ocupada, noche_mantenimiento, ingreso_noche)
    select
        dt.id_dim_tiempo,
        dhab.id_dim_habitacion,
        dtipo.id_dim_tipo,
        pr.id_reserva,
        case
            when pr.id_reserva is not null then 'OCUPADA'
            when pm.id_habitacion is not null then 'MANTENIMIENTO'
            else 'LIBRE'
        end,
        -- una habitacion en mantenimiento no se puede vender esa noche
        case when pr.id_reserva is null and pm.id_habitacion is not null then 0 else 1 end,
        case when pr.id_reserva is not null then 1 else 0 end,
        case when pr.id_reserva is null and pm.id_habitacion is not null then 1 else 0 end,
        coalesce(pr.tarifa_aplicada, 0)
    from dw.dim_tiempo dt
    cross join dw.dim_habitacion dhab
    join dw.dim_tipo_habitacion dtipo on dtipo.id_tipo = dhab.id_tipo
    -- noche ocupada: reserva que se concreto y cubre esa noche (llegada <= dia < salida)
    left join dw.plata_reservas pr on pr.id_habitacion = dhab.id_habitacion
        and pr.estado in ('FINALIZADA', 'EN_CURSO')
        and dt.fecha >= pr.fecha_llegada
        and dt.fecha < pr.fecha_salida
    left join (
        select distinct
            m.id_habitacion,
            d::date as fecha
        from dw.plata_mantenimientos m
        cross join lateral generate_series(m.fecha_inicio, m.fecha_fin, interval '1 day') as d
    ) pm on pm.id_habitacion = dhab.id_habitacion and pm.fecha = dt.fecha
    where dt.fecha between v_desde and v_corte;
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;

    -- verificacion: exactamente una fila por habitacion y por dia
    select (v_corte - v_desde + 1) * count(*) into v_esperado from dw.dim_habitacion;
    if v_registros <> v_esperado then
        raise exception 'fact_ocupacion_diaria tiene % filas y se esperaban % (habitaciones x dias)', v_registros, v_esperado;
    end if;

    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Hechos', 'OK', 'fact_ocupacion_diaria', v_registros, v_inicio);
    raise notice ' % filas en fact_ocupacion_diaria (% a %)', v_registros, v_desde, v_corte;

    raise notice 'CARGA HECHOS COMPLETADA: % filas en 2 tablas de hechos', v_total;
end;
$$;

-- prueba de la capa
call dw.etl_cargar_dimensiones();
call dw.etl_cargar_hechos();

select 'dim_tiempo' as tabla, count(*) as registros from dw.dim_tiempo
union all select 'dim_tipo_habitacion', count(*) from dw.dim_tipo_habitacion
union all select 'dim_habitacion', count(*) from dw.dim_habitacion
union all select 'dim_huesped', count(*) from dw.dim_huesped
union all select 'dim_estado_reserva', count(*) from dw.dim_estado_reserva
union all select 'fact_reservas', count(*) from dw.fact_reservas
union all select 'fact_ocupacion_diaria', count(*) from dw.fact_ocupacion_diaria;
