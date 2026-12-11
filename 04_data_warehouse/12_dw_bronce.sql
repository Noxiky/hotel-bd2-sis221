-- Proyecto final Base de Datos II (SIS-221) - Hotel
-- Fase 3: data warehouse - capa BRONCE (copia cruda del OLTP)
-- Integrantes: Anton Jimenez, Kael Lopez, Jhon Huayhua
-- Ejecutar sobre hotel_dw despues de 11_dw_crear_base.sql

-- Arquitectura medallon:  hotel_db (OLTP) --dblink--> BRONCE --> PLATA --> ORO
-- Bronce guarda los datos tal como estan en el origen: sin restricciones, sin limpiar
-- y con la fecha de carga. Si algo sale mal mas adelante, aqui se ve que llego del OLTP.

create extension if not exists dblink;

create schema if not exists dw;


-- 1. parametros y log del ETL

-- La cadena de conexion al OLTP esta en un solo lugar. Ninguna contrasena real en el script:
-- cada integrante pone la suya en local con el update de abajo (no se sube al repositorio).
create table if not exists dw.parametro_etl (
    clave varchar(40) primary key,
    valor text not null,
    descripcion varchar(200)
);

insert into dw.parametro_etl (clave, valor, descripcion) values
('conexion_oltp', 'host=localhost port=5432 dbname=hotel_db user=postgres password=CAMBIAR', 'Cadena de conexion de dblink hacia el OLTP')
on conflict (clave) do nothing;

-- update dw.parametro_etl set valor = 'host=localhost port=5432 dbname=hotel_db user=postgres password=MI_CLAVE' where clave = 'conexion_oltp';

create or replace function dw.fn_conexion_oltp()
returns text
language sql
stable
as $$
    select valor
    from dw.parametro_etl
    where clave = 'conexion_oltp';
$$;

-- un registro por tabla cargada y uno por ejecucion completa; tambien guarda los errores
create table if not exists dw.log_etl (
    id_log serial primary key,
    paso varchar(100) not null,
    estado varchar(20) not null,
    mensaje text,
    registros_procesados integer,
    inicio timestamp not null,
    fin timestamp not null default clock_timestamp(),
    constraint ck_log_etl_estado check (estado in ('OK', 'ERROR'))
);


-- 2. tablas bronce: mismas columnas del OLTP, sin PK, FK ni check

drop table if exists dw.bronce_rol;
create table dw.bronce_rol (
    id_rol integer,
    nombre varchar(20),
    fecha_carga timestamp default current_timestamp
);

-- no se copian contrasena_hash ni intentos_fallidos: al DW solo llega lo que sirve para analizar
drop table if exists dw.bronce_usuario;
create table dw.bronce_usuario (
    id_usuario integer,
    id_rol integer,
    nombres varchar(80),
    apellidos varchar(80),
    documento varchar(20),
    correo varchar(120),
    telefono varchar(20),
    estado varchar(12),
    fecha_registro timestamp,
    fecha_carga timestamp default current_timestamp
);

drop table if exists dw.bronce_billetera;
create table dw.bronce_billetera (
    id_billetera integer,
    id_usuario integer,
    saldo numeric(10,2),
    fecha_creacion timestamp,
    fecha_carga timestamp default current_timestamp
);

drop table if exists dw.bronce_movimiento_billetera;
create table dw.bronce_movimiento_billetera (
    id_movimiento integer,
    id_billetera integer,
    id_reserva integer,
    id_responsable integer,
    tipo varchar(10),
    monto numeric(10,2),
    fecha_hora timestamp,
    detalle varchar(200),
    fecha_carga timestamp default current_timestamp
);

drop table if exists dw.bronce_tipo_habitacion;
create table dw.bronce_tipo_habitacion (
    id_tipo integer,
    nombre varchar(40),
    capacidad smallint,
    tarifa_noche numeric(10,2),
    descripcion text,
    fecha_carga timestamp default current_timestamp
);

drop table if exists dw.bronce_habitacion;
create table dw.bronce_habitacion (
    id_habitacion integer,
    numero varchar(5),
    piso smallint,
    id_tipo integer,
    estado varchar(20),
    fecha_carga timestamp default current_timestamp
);

drop table if exists dw.bronce_reserva;
create table dw.bronce_reserva (
    id_reserva integer,
    id_huesped integer,
    id_habitacion integer,
    id_registrado_por integer,
    fecha_llegada date,
    fecha_salida date,
    cantidad_personas smallint,
    tarifa_aplicada numeric(10,2),
    total numeric(10,2),
    estado varchar(15),
    fecha_registro timestamp,
    fecha_carga timestamp default current_timestamp
);

drop table if exists dw.bronce_estancia;
create table dw.bronce_estancia (
    id_estancia integer,
    id_reserva integer,
    id_habitacion integer,
    id_recepcionista_ingreso integer,
    fecha_hora_ingreso timestamp,
    id_recepcionista_salida integer,
    fecha_hora_salida timestamp,
    fecha_carga timestamp default current_timestamp
);

drop table if exists dw.bronce_tipo_mantenimiento;
create table dw.bronce_tipo_mantenimiento (
    id_tipo_mantenimiento integer,
    nombre varchar(40),
    descripcion text,
    duracion_estimada_dias smallint,
    fecha_carga timestamp default current_timestamp
);

drop table if exists dw.bronce_mantenimiento;
create table dw.bronce_mantenimiento (
    id_mantenimiento integer,
    id_habitacion integer,
    id_tipo_mantenimiento integer,
    id_administrador integer,
    fecha_inicio date,
    fecha_fin date,
    observacion varchar(200),
    fecha_carga timestamp default current_timestamp
);


-- 3. carga de bronce: truncate + insert desde el OLTP con dblink, con conteo por tabla

create or replace procedure dw.etl_cargar_bronce()
language plpgsql
as $$
declare
    v_conexion text := dw.fn_conexion_oltp();
    v_inicio timestamp;
    v_registros integer := 0;
    v_total integer := 0;
begin
    raise notice 'INICIANDO CARGA DE CAPA BRONCE';

    -- rol
    v_inicio := clock_timestamp();
    truncate table dw.bronce_rol;
    insert into dw.bronce_rol (id_rol, nombre)
    select
        id_rol,
        nombre
    from dblink(v_conexion, 'select id_rol, nombre from rol')
        as t(id_rol integer, nombre varchar);
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;
    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Bronce', 'OK', 'bronce_rol', v_registros, v_inicio);
    raise notice ' % filas en bronce_rol', v_registros;

    -- usuario (sin contrasena_hash)
    v_inicio := clock_timestamp();
    truncate table dw.bronce_usuario;
    insert into dw.bronce_usuario (id_usuario, id_rol, nombres, apellidos, documento, correo, telefono, estado, fecha_registro)
    select
        id_usuario,
        id_rol,
        nombres,
        apellidos,
        documento,
        correo,
        telefono,
        estado,
        fecha_registro
    from dblink(v_conexion, 'select id_usuario, id_rol, nombres, apellidos, documento, correo, telefono, estado, fecha_registro from usuario')
        as t(id_usuario integer, id_rol integer, nombres varchar, apellidos varchar, documento varchar,
             correo varchar, telefono varchar, estado varchar, fecha_registro timestamp);
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;
    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Bronce', 'OK', 'bronce_usuario', v_registros, v_inicio);
    raise notice ' % filas en bronce_usuario', v_registros;

    -- billetera
    v_inicio := clock_timestamp();
    truncate table dw.bronce_billetera;
    insert into dw.bronce_billetera (id_billetera, id_usuario, saldo, fecha_creacion)
    select
        id_billetera,
        id_usuario,
        saldo,
        fecha_creacion
    from dblink(v_conexion, 'select id_billetera, id_usuario, saldo, fecha_creacion from billetera')
        as t(id_billetera integer, id_usuario integer, saldo numeric, fecha_creacion timestamp);
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;
    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Bronce', 'OK', 'bronce_billetera', v_registros, v_inicio);
    raise notice ' % filas en bronce_billetera', v_registros;

    -- movimiento_billetera
    v_inicio := clock_timestamp();
    truncate table dw.bronce_movimiento_billetera;
    insert into dw.bronce_movimiento_billetera (id_movimiento, id_billetera, id_reserva, id_responsable, tipo, monto, fecha_hora, detalle)
    select
        id_movimiento,
        id_billetera,
        id_reserva,
        id_responsable,
        tipo,
        monto,
        fecha_hora,
        detalle
    from dblink(v_conexion, 'select id_movimiento, id_billetera, id_reserva, id_responsable, tipo, monto, fecha_hora, detalle from movimiento_billetera')
        as t(id_movimiento integer, id_billetera integer, id_reserva integer, id_responsable integer,
             tipo varchar, monto numeric, fecha_hora timestamp, detalle varchar);
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;
    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Bronce', 'OK', 'bronce_movimiento_billetera', v_registros, v_inicio);
    raise notice ' % filas en bronce_movimiento_billetera', v_registros;

    -- tipo_habitacion
    v_inicio := clock_timestamp();
    truncate table dw.bronce_tipo_habitacion;
    insert into dw.bronce_tipo_habitacion (id_tipo, nombre, capacidad, tarifa_noche, descripcion)
    select
        id_tipo,
        nombre,
        capacidad,
        tarifa_noche,
        descripcion
    from dblink(v_conexion, 'select id_tipo, nombre, capacidad, tarifa_noche, descripcion from tipo_habitacion')
        as t(id_tipo integer, nombre varchar, capacidad smallint, tarifa_noche numeric, descripcion text);
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;
    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Bronce', 'OK', 'bronce_tipo_habitacion', v_registros, v_inicio);
    raise notice ' % filas en bronce_tipo_habitacion', v_registros;

    -- habitacion
    v_inicio := clock_timestamp();
    truncate table dw.bronce_habitacion;
    insert into dw.bronce_habitacion (id_habitacion, numero, piso, id_tipo, estado)
    select
        id_habitacion,
        numero,
        piso,
        id_tipo,
        estado
    from dblink(v_conexion, 'select id_habitacion, numero, piso, id_tipo, estado from habitacion')
        as t(id_habitacion integer, numero varchar, piso smallint, id_tipo integer, estado varchar);
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;
    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Bronce', 'OK', 'bronce_habitacion', v_registros, v_inicio);
    raise notice ' % filas en bronce_habitacion', v_registros;

    -- reserva
    v_inicio := clock_timestamp();
    truncate table dw.bronce_reserva;
    insert into dw.bronce_reserva (id_reserva, id_huesped, id_habitacion, id_registrado_por, fecha_llegada, fecha_salida,
                                   cantidad_personas, tarifa_aplicada, total, estado, fecha_registro)
    select
        id_reserva,
        id_huesped,
        id_habitacion,
        id_registrado_por,
        fecha_llegada,
        fecha_salida,
        cantidad_personas,
        tarifa_aplicada,
        total,
        estado,
        fecha_registro
    from dblink(v_conexion, 'select id_reserva, id_huesped, id_habitacion, id_registrado_por, fecha_llegada, fecha_salida, cantidad_personas, tarifa_aplicada, total, estado, fecha_registro from reserva')
        as t(id_reserva integer, id_huesped integer, id_habitacion integer, id_registrado_por integer,
             fecha_llegada date, fecha_salida date, cantidad_personas smallint, tarifa_aplicada numeric,
             total numeric, estado varchar, fecha_registro timestamp);
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;
    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Bronce', 'OK', 'bronce_reserva', v_registros, v_inicio);
    raise notice ' % filas en bronce_reserva', v_registros;

    -- estancia
    v_inicio := clock_timestamp();
    truncate table dw.bronce_estancia;
    insert into dw.bronce_estancia (id_estancia, id_reserva, id_habitacion, id_recepcionista_ingreso, fecha_hora_ingreso,
                                    id_recepcionista_salida, fecha_hora_salida)
    select
        id_estancia,
        id_reserva,
        id_habitacion,
        id_recepcionista_ingreso,
        fecha_hora_ingreso,
        id_recepcionista_salida,
        fecha_hora_salida
    from dblink(v_conexion, 'select id_estancia, id_reserva, id_habitacion, id_recepcionista_ingreso, fecha_hora_ingreso, id_recepcionista_salida, fecha_hora_salida from estancia')
        as t(id_estancia integer, id_reserva integer, id_habitacion integer, id_recepcionista_ingreso integer,
             fecha_hora_ingreso timestamp, id_recepcionista_salida integer, fecha_hora_salida timestamp);
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;
    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Bronce', 'OK', 'bronce_estancia', v_registros, v_inicio);
    raise notice ' % filas en bronce_estancia', v_registros;

    -- tipo_mantenimiento
    v_inicio := clock_timestamp();
    truncate table dw.bronce_tipo_mantenimiento;
    insert into dw.bronce_tipo_mantenimiento (id_tipo_mantenimiento, nombre, descripcion, duracion_estimada_dias)
    select
        id_tipo_mantenimiento,
        nombre,
        descripcion,
        duracion_estimada_dias
    from dblink(v_conexion, 'select id_tipo_mantenimiento, nombre, descripcion, duracion_estimada_dias from tipo_mantenimiento')
        as t(id_tipo_mantenimiento integer, nombre varchar, descripcion text, duracion_estimada_dias smallint);
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;
    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Bronce', 'OK', 'bronce_tipo_mantenimiento', v_registros, v_inicio);
    raise notice ' % filas en bronce_tipo_mantenimiento', v_registros;

    -- mantenimiento
    v_inicio := clock_timestamp();
    truncate table dw.bronce_mantenimiento;
    insert into dw.bronce_mantenimiento (id_mantenimiento, id_habitacion, id_tipo_mantenimiento, id_administrador,
                                         fecha_inicio, fecha_fin, observacion)
    select
        id_mantenimiento,
        id_habitacion,
        id_tipo_mantenimiento,
        id_administrador,
        fecha_inicio,
        fecha_fin,
        observacion
    from dblink(v_conexion, 'select id_mantenimiento, id_habitacion, id_tipo_mantenimiento, id_administrador, fecha_inicio, fecha_fin, observacion from mantenimiento')
        as t(id_mantenimiento integer, id_habitacion integer, id_tipo_mantenimiento integer, id_administrador integer,
             fecha_inicio date, fecha_fin date, observacion varchar);
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;
    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Bronce', 'OK', 'bronce_mantenimiento', v_registros, v_inicio);
    raise notice ' % filas en bronce_mantenimiento', v_registros;

    raise notice 'CARGA BRONCE COMPLETADA: % filas en 10 tablas', v_total;
end;
$$;

-- antes de cargar: comprobar que dblink llega al OLTP con la cadena de parametro_etl
do $$
begin
    perform dblink_connect('prueba_oltp', dw.fn_conexion_oltp());
    perform dblink_disconnect('prueba_oltp');
exception
    when others then
        raise exception 'dblink no pudo conectarse a hotel_db: %', sqlerrm
            using hint = 'ejecuta el update de dw.parametro_etl (seccion 1) con tu contrasena local y vuelve a ejecutar desde aqui';
end;
$$;

-- prueba de la capa (el ETL completo se ejecuta con 15_dw_etl.sql)
call dw.etl_cargar_bronce();

select 'bronce_rol' as tabla, count(*) as registros from dw.bronce_rol
union all select 'bronce_usuario', count(*) from dw.bronce_usuario
union all select 'bronce_billetera', count(*) from dw.bronce_billetera
union all select 'bronce_movimiento_billetera', count(*) from dw.bronce_movimiento_billetera
union all select 'bronce_tipo_habitacion', count(*) from dw.bronce_tipo_habitacion
union all select 'bronce_habitacion', count(*) from dw.bronce_habitacion
union all select 'bronce_reserva', count(*) from dw.bronce_reserva
union all select 'bronce_estancia', count(*) from dw.bronce_estancia
union all select 'bronce_tipo_mantenimiento', count(*) from dw.bronce_tipo_mantenimiento
union all select 'bronce_mantenimiento', count(*) from dw.bronce_mantenimiento;
