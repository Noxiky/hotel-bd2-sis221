-- Fase 4: soporte de la app en hotel_db (ejecutar despues de 07_procedimientos_funciones.sql)
-- incidencia: PostgreSQL guarda solo la referencia (habitacion, quien, cuando, mantenimiento);
-- el detalle (fotos, comentarios, estado) vive en MongoDB, coleccion incidencias, con el mismo id_documento.


-- 1. tabla puente con MongoDB

create table if not exists incidencia (
    id_incidencia serial primary key,
    id_habitacion integer not null references habitacion(id_habitacion),
    id_reportado_por integer not null references usuario(id_usuario),
    id_documento char(24) not null unique,
    fecha_hora timestamp not null default current_timestamp,
    id_mantenimiento integer unique references mantenimiento(id_mantenimiento),
    constraint ck_incidencia_documento check (id_documento ~ '^[0-9a-f]{24}$')
);

create index if not exists ix_incidencia_habitacion on incidencia(id_habitacion);


-- 2. cuentas

create or replace procedure sp_registrar_usuario(
    p_nombres varchar,
    p_apellidos varchar,
    p_documento varchar,
    p_correo varchar,
    p_telefono varchar,
    p_contrasena text,
    p_rol varchar,
    p_id_registrador integer default null,
    inout p_id_usuario integer default null
)
language plpgsql
as $$
declare
    v_id_rol integer;
begin
    if upper(p_rol) <> 'HUESPED' then
        perform fn_exigir_rol(p_id_registrador, 'ADMINISTRADOR');
    elsif p_id_registrador is not null then
        perform fn_exigir_rol(p_id_registrador, 'RECEPCIONISTA', 'ADMINISTRADOR');
    end if;

    if length(coalesce(p_contrasena, '')) < 8 then
        raise exception 'RN-04: la contrasena debe tener al menos 8 caracteres' using errcode = 'HT006';
    end if;
    if trim(coalesce(p_nombres, '')) = '' or trim(coalesce(p_apellidos, '')) = '' or trim(coalesce(p_documento, '')) = '' then
        raise exception 'nombres, apellidos y documento son obligatorios' using errcode = 'HT006';
    end if;

    select id_rol
    into v_id_rol
    from rol
    where nombre = upper(p_rol);

    if not found then
        raise exception 'el rol % no existe', p_rol using errcode = 'HT006';
    end if;

    insert into usuario (id_rol, nombres, apellidos, documento, correo, telefono, contrasena_hash, fecha_registro)
    values (v_id_rol, initcap(trim(p_nombres)), initcap(trim(p_apellidos)), upper(trim(p_documento)),
            lower(trim(p_correo)), nullif(trim(p_telefono), ''), crypt(p_contrasena, gen_salt('bf')), fn_ahora())
    returning id_usuario into p_id_usuario;

    if upper(p_rol) = 'HUESPED' then
        insert into billetera (id_usuario, fecha_creacion)
        values (p_id_usuario, fn_ahora());
    end if;
end;
$$;


-- 3. configuracion del hotel (panel de administrador)

create or replace procedure sp_crear_tipo_habitacion(
    p_nombre varchar,
    p_capacidad integer,
    p_tarifa numeric,
    p_descripcion text,
    p_id_administrador integer,
    inout p_id_tipo integer default null
)
language plpgsql
as $$
begin
    perform fn_exigir_rol(p_id_administrador, 'ADMINISTRADOR');

    insert into tipo_habitacion (nombre, capacidad, tarifa_noche, descripcion)
    values (upper(trim(p_nombre)), p_capacidad, p_tarifa, nullif(trim(p_descripcion), ''))
    returning id_tipo into p_id_tipo;
end;
$$;

-- la tarifa nueva solo afecta reservas futuras: cada reserva guarda su tarifa_aplicada
create or replace procedure sp_actualizar_tipo_habitacion(
    p_id_tipo integer,
    p_capacidad integer,
    p_tarifa numeric,
    p_descripcion text,
    p_id_administrador integer
)
language plpgsql
as $$
begin
    perform fn_exigir_rol(p_id_administrador, 'ADMINISTRADOR');

    if exists (
        select 1
        from reserva r
        join habitacion h on h.id_habitacion = r.id_habitacion
        where h.id_tipo = p_id_tipo
        and r.estado in ('CONFIRMADA', 'EN_CURSO')
        and r.cantidad_personas > p_capacidad
    ) then
        raise exception 'hay reservas vigentes con mas de % personas en este tipo', p_capacidad using errcode = 'HT006';
    end if;

    update tipo_habitacion
    set capacidad = p_capacidad,
		tarifa_noche = p_tarifa,
		descripcion = nullif(trim(p_descripcion), '')
    where id_tipo = p_id_tipo;

    if not found then
        raise exception 'el tipo % no existe', p_id_tipo using errcode = 'HT006';
    end if;
end;
$$;

create or replace procedure sp_crear_habitacion(
    p_numero varchar,
    p_piso integer,
    p_id_tipo integer,
    p_id_administrador integer,
    inout p_id_habitacion integer default null
)
language plpgsql
as $$
begin
    perform fn_exigir_rol(p_id_administrador, 'ADMINISTRADOR');

    insert into habitacion (numero, piso, id_tipo)
    values (trim(p_numero), p_piso, p_id_tipo)
    returning id_habitacion into p_id_habitacion;
end;
$$;

-- solo se borra una habitacion sin historia; con historia se usa sp_fuera_de_servicio
create or replace procedure sp_eliminar_habitacion(
    p_id_habitacion integer,
    p_id_administrador integer
)
language plpgsql
as $$
begin
    perform fn_exigir_rol(p_id_administrador, 'ADMINISTRADOR');

    if exists (select 1 from reserva where id_habitacion = p_id_habitacion)
    or exists (select 1 from mantenimiento where id_habitacion = p_id_habitacion)
    or exists (select 1 from historial_estado_habitacion where id_habitacion = p_id_habitacion)
    or exists (select 1 from incidencia where id_habitacion = p_id_habitacion) then
        raise exception 'la habitacion % tiene historial: usar fuera de servicio', p_id_habitacion using errcode = 'HT006';
    end if;

    delete from habitacion
    where id_habitacion = p_id_habitacion;

    if not found then
        raise exception 'la habitacion % no existe', p_id_habitacion using errcode = 'HT006';
    end if;
end;
$$;

create or replace procedure sp_crear_tipo_mantenimiento(
    p_nombre varchar,
    p_descripcion text,
    p_duracion_dias integer,
    p_id_administrador integer,
    inout p_id_tipo_mantenimiento integer default null
)
language plpgsql
as $$
begin
    perform fn_exigir_rol(p_id_administrador, 'ADMINISTRADOR');

    insert into tipo_mantenimiento (nombre, descripcion, duracion_estimada_dias)
    values (upper(trim(p_nombre)), nullif(trim(p_descripcion), ''), p_duracion_dias)
    returning id_tipo_mantenimiento into p_id_tipo_mantenimiento;
end;
$$;


-- 4. incidencias (puente PostgreSQL - MongoDB)

create or replace procedure sp_reportar_incidencia(
    p_id_habitacion integer,
    p_id_usuario integer,
    p_id_documento varchar,
    inout p_id_incidencia integer default null
)
language plpgsql
as $$
begin
    perform fn_exigir_rol(p_id_usuario, 'RECEPCIONISTA', 'ADMINISTRADOR');

    if not exists (select 1 from habitacion where id_habitacion = p_id_habitacion) then
        raise exception 'la habitacion % no existe', p_id_habitacion using errcode = 'HT006';
    end if;

    insert into incidencia (id_habitacion, id_reportado_por, id_documento, fecha_hora)
    values (p_id_habitacion, p_id_usuario, p_id_documento, fn_ahora())
    returning id_incidencia into p_id_incidencia;
end;
$$;

-- programa el mantenimiento real y lo enlaza a la incidencia en la misma transaccion
create or replace procedure sp_atender_incidencia(
    p_id_incidencia integer,
    p_id_tipo_mantenimiento integer,
    p_inicio date,
    p_fin date,
    p_id_administrador integer,
    p_observacion varchar default null,
    inout p_id_mantenimiento integer default null
)
language plpgsql
as $$
declare
    v_incidencia incidencia%rowtype;
begin
    perform fn_exigir_rol(p_id_administrador, 'ADMINISTRADOR');

    select *
    into v_incidencia
    from incidencia
    where id_incidencia = p_id_incidencia
    for update;

    if not found then
        raise exception 'la incidencia % no existe', p_id_incidencia using errcode = 'HT006';
    end if;
    if v_incidencia.id_mantenimiento is not null then
        raise exception 'la incidencia % ya tiene el mantenimiento %', p_id_incidencia, v_incidencia.id_mantenimiento using errcode = 'HT005';
    end if;

    call sp_programar_mantenimiento(v_incidencia.id_habitacion, p_id_tipo_mantenimiento, p_inicio, p_fin,
                                    p_id_administrador, p_observacion, p_id_mantenimiento);

    update incidencia
    set id_mantenimiento = p_id_mantenimiento
    where id_incidencia = p_id_incidencia;
end;
$$;


-- 4b. reserva de una habitacion concreta (el huesped la elige en el plano)
-- reutiliza sp_reservar (pago, tarifa, capacidad, RN-15 a RN-19) y luego fija la habitacion elegida,
-- que debe ser del mismo tipo y estar libre en esas fechas; todo en la misma transaccion

create or replace procedure sp_reservar_habitacion(
    p_id_huesped integer,
    p_id_habitacion integer,
    p_llegada date,
    p_salida date,
    p_personas integer,
    p_id_registrado_por integer,
    inout p_id_reserva integer default null
)
language plpgsql
as $$
declare
    v_tipo integer;
begin
    select id_tipo
    into v_tipo
    from habitacion
    where id_habitacion = p_id_habitacion
    and estado <> 'FUERA_DE_SERVICIO'
    for update;

    if not found then
        raise exception 'la habitacion % no existe o esta fuera de servicio', p_id_habitacion using errcode = 'HT006';
    end if;

    if exists (
        select 1
        from reserva r
        where r.id_habitacion = p_id_habitacion
        and r.estado in ('CONFIRMADA', 'EN_CURSO')
        and daterange(r.fecha_llegada, r.fecha_salida) && daterange(p_llegada, p_salida)
    ) or exists (
        select 1
        from mantenimiento m
        where m.id_habitacion = p_id_habitacion
        and daterange(m.fecha_inicio, m.fecha_fin, '[]') && daterange(p_llegada, p_salida)
    ) then
        raise exception 'RN-18: la habitacion elegida no esta libre del % al %', p_llegada, p_salida using errcode = 'HT002';
    end if;

    call sp_reservar(p_id_huesped, v_tipo, p_llegada, p_salida, p_personas, p_id_registrado_por, p_id_reserva);

    update reserva
    set id_habitacion = p_id_habitacion
    where id_reserva = p_id_reserva
    and id_habitacion <> p_id_habitacion;
end;
$$;


-- 5. usuario de la aplicacion: sin ddl, sin truncate, sin borrar (salvo habitacion sin historia)
-- la contrasena la asigna montar_app.ps1

do $$
begin
    if not exists (select 1 from pg_roles where rolname = 'hotel_app') then
        create role hotel_app login;
    end if;
end;
$$;

grant connect on database hotel_db to hotel_app;
grant usage on schema public to hotel_app;
grant select, insert, update on all tables in schema public to hotel_app;
grant delete on habitacion to hotel_app;
grant usage, select on all sequences in schema public to hotel_app;
grant execute on all functions in schema public to hotel_app;
grant execute on all procedures in schema public to hotel_app;


-- 6. verificacion

select
	p.proname as nombre,
	pg_get_function_identity_arguments(p.oid) as parametros
from pg_proc p
where p.pronamespace = 'public'::regnamespace
and p.proname in ('sp_registrar_usuario', 'sp_crear_tipo_habitacion', 'sp_actualizar_tipo_habitacion',
                  'sp_crear_habitacion', 'sp_eliminar_habitacion', 'sp_crear_tipo_mantenimiento',
                  'sp_reportar_incidencia', 'sp_atender_incidencia', 'sp_reservar_habitacion')
order by nombre;
