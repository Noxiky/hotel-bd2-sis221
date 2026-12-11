-- 23_personal_tareas.sql
-- personal de piso (limpieza, mantenimiento, conserjeria) y tareas con plazo asignadas a una habitacion
-- el administrador registra al empleado; recepcion o administracion le asignan una habitacion
-- y fijan cuanto tiempo tiene para terminar (ej. limpieza 30 min, 2 h)
-- se ejecuta sobre hotel_db despues de 20_soporte_app.sql; se puede volver a ejecutar


-- 1. tablas

create table if not exists empleado (
    id_empleado serial primary key,
    nombres varchar(60) not null,
    apellidos varchar(60) not null,
    documento varchar(20) not null unique,
    telefono varchar(20),
    cargo varchar(20) not null,
    turno varchar(10) not null default 'MANANA',
    estado varchar(10) not null default 'ACTIVO',
    fecha_ingreso date not null,
    id_registrado_por integer not null references usuario(id_usuario),
    constraint ck_empleado_cargo check (cargo in ('LIMPIEZA', 'MANTENIMIENTO', 'CONSERJE')),
    constraint ck_empleado_turno check (turno in ('MANANA', 'TARDE', 'NOCHE')),
    constraint ck_empleado_estado check (estado in ('ACTIVO', 'INACTIVO'))
);

create table if not exists tarea (
    id_tarea serial primary key,
    id_empleado integer not null references empleado(id_empleado),
    id_habitacion integer not null references habitacion(id_habitacion),
    tipo varchar(20) not null,
    descripcion varchar(200),
    id_mantenimiento integer references mantenimiento(id_mantenimiento),
    id_asignado_por integer not null references usuario(id_usuario),
    fecha_asignacion timestamp not null,
    minutos_plazo smallint not null,
    fecha_limite timestamp generated always as (fecha_asignacion + minutos_plazo * interval '1 minute') stored,
    fecha_fin timestamp,
    estado varchar(12) not null default 'PENDIENTE',
    constraint ck_tarea_tipo check (tipo in ('LIMPIEZA', 'MANTENIMIENTO', 'CONSERJERIA')),
    constraint ck_tarea_plazo check (minutos_plazo between 10 and 10080),
    constraint ck_tarea_estado check (estado in ('PENDIENTE', 'TERMINADA', 'CANCELADA')),
    constraint ck_tarea_fin check ((estado = 'PENDIENTE') = (fecha_fin is null) and (fecha_fin is null or fecha_fin >= fecha_asignacion))
);

-- un empleado atiende una tarea a la vez; una habitacion no tiene dos tareas abiertas del mismo tipo
create unique index if not exists ux_tarea_empleado_pendiente on tarea(id_empleado) where estado = 'PENDIENTE';
create unique index if not exists ux_tarea_habitacion_pendiente on tarea(id_habitacion, tipo) where estado = 'PENDIENTE';
create index if not exists idx_tarea_habitacion on tarea(id_habitacion);
create index if not exists idx_tarea_fecha on tarea(fecha_asignacion);


-- 2. que cargo hace que tarea

create or replace function fn_cargo_de_tarea(p_tipo varchar)
returns varchar
language sql
immutable
as $$
    select case p_tipo
        when 'LIMPIEZA' then 'LIMPIEZA'
        when 'MANTENIMIENTO' then 'MANTENIMIENTO'
        when 'CONSERJERIA' then 'CONSERJE'
    end;
$$;


-- 3. procedimientos

create or replace procedure sp_registrar_empleado(
    p_nombres varchar,
    p_apellidos varchar,
    p_documento varchar,
    p_telefono varchar,
    p_cargo varchar,
    p_turno varchar,
    p_id_administrador integer,
    inout p_id_empleado integer default null
)
language plpgsql
as $$
begin
    perform fn_exigir_rol(p_id_administrador, 'ADMINISTRADOR');

    if exists (select 1 from empleado where documento = trim(p_documento)) then
        raise exception 'ya existe un empleado con el documento %', p_documento using errcode = 'HT006';
    end if;

    insert into empleado (nombres, apellidos, documento, telefono, cargo, turno, fecha_ingreso, id_registrado_por)
    values (trim(p_nombres), trim(p_apellidos), trim(p_documento), nullif(trim(p_telefono), ''), upper(p_cargo), upper(p_turno), fn_hoy(), p_id_administrador)
    returning id_empleado into p_id_empleado;
end;
$$;

create or replace procedure sp_cambiar_estado_empleado(
    p_id_empleado integer,
    p_activo boolean,
    p_id_administrador integer
)
language plpgsql
as $$
begin
    perform fn_exigir_rol(p_id_administrador, 'ADMINISTRADOR');

    if not p_activo and exists (select 1 from tarea where id_empleado = p_id_empleado and estado = 'PENDIENTE') then
        raise exception 'el empleado % tiene una tarea abierta; terminarla o reasignarla antes', p_id_empleado using errcode = 'HT005';
    end if;

    update empleado
    set estado = case when p_activo then 'ACTIVO' else 'INACTIVO' end
    where id_empleado = p_id_empleado;

    if not found then
        raise exception 'el empleado % no existe', p_id_empleado using errcode = 'HT006';
    end if;
end;
$$;

-- asigna un empleado a una habitacion con un plazo en minutos
-- limpieza y conserjeria: recepcion o administracion; mantenimiento: solo administracion
create or replace procedure sp_asignar_tarea(
    p_id_empleado integer,
    p_id_habitacion integer,
    p_tipo varchar,
    p_minutos integer,
    p_id_usuario integer,
    p_descripcion varchar default null,
    inout p_id_tarea integer default null
)
language plpgsql
as $$
declare
    v_empleado empleado%rowtype;
    v_estado_hab varchar;
    v_id_mantenimiento integer;
begin
    if upper(p_tipo) = 'MANTENIMIENTO' then
        perform fn_exigir_rol(p_id_usuario, 'ADMINISTRADOR');
    else
        perform fn_exigir_rol(p_id_usuario, 'RECEPCIONISTA', 'ADMINISTRADOR');
    end if;

    select *
    into v_empleado
    from empleado
    where id_empleado = p_id_empleado
    for update;

    if not found then
        raise exception 'el empleado % no existe', p_id_empleado using errcode = 'HT006';
    end if;
    if v_empleado.estado <> 'ACTIVO' then
        raise exception 'el empleado % esta inactivo', p_id_empleado using errcode = 'HT005';
    end if;
    if v_empleado.cargo <> fn_cargo_de_tarea(upper(p_tipo)) then
        raise exception 'un empleado de % no puede hacer tareas de %', v_empleado.cargo, upper(p_tipo) using errcode = 'HT006';
    end if;
    if exists (select 1 from tarea where id_empleado = p_id_empleado and estado = 'PENDIENTE') then
        raise exception '% % ya tiene una tarea abierta', v_empleado.nombres, v_empleado.apellidos using errcode = 'HT005';
    end if;

    select estado
    into v_estado_hab
    from habitacion
    where id_habitacion = p_id_habitacion
    for update;

    if not found then
        raise exception 'la habitacion % no existe', p_id_habitacion using errcode = 'HT006';
    end if;
    if v_estado_hab = 'FUERA_DE_SERVICIO' then
        raise exception 'la habitacion % esta fuera de servicio', p_id_habitacion using errcode = 'HT005';
    end if;
    if upper(p_tipo) = 'LIMPIEZA' and v_estado_hab not in ('EN_LIMPIEZA', 'OCUPADA') then
        raise exception 'la habitacion % esta %: solo se limpia en EN_LIMPIEZA u OCUPADA', p_id_habitacion, v_estado_hab using errcode = 'HT003';
    end if;

    if upper(p_tipo) = 'MANTENIMIENTO' then
        select m.id_mantenimiento
        into v_id_mantenimiento
        from mantenimiento m
        where m.id_habitacion = p_id_habitacion
        and fn_hoy() between m.fecha_inicio and m.fecha_fin
        order by m.fecha_inicio
        limit 1;

        if v_id_mantenimiento is null then
            raise exception 'la habitacion % no tiene un mantenimiento programado para hoy', p_id_habitacion using errcode = 'HT005';
        end if;
    end if;

    if exists (select 1 from tarea where id_habitacion = p_id_habitacion and tipo = upper(p_tipo) and estado = 'PENDIENTE') then
        raise exception 'la habitacion % ya tiene una tarea de % abierta', p_id_habitacion, upper(p_tipo) using errcode = 'HT005';
    end if;

    insert into tarea (id_empleado, id_habitacion, tipo, descripcion, id_mantenimiento, id_asignado_por, fecha_asignacion, minutos_plazo)
    values (p_id_empleado, p_id_habitacion, upper(p_tipo), nullif(trim(p_descripcion), ''), v_id_mantenimiento, p_id_usuario, fn_ahora(), p_minutos)
    returning id_tarea into p_id_tarea;
end;
$$;

-- cierra la tarea; si era la limpieza de una habitacion EN_LIMPIEZA, la habitacion queda DISPONIBLE
create or replace procedure sp_terminar_tarea(
    p_id_tarea integer,
    p_id_usuario integer
)
language plpgsql
as $$
declare
    v_tarea tarea%rowtype;
begin
    perform fn_exigir_rol(p_id_usuario, 'RECEPCIONISTA', 'ADMINISTRADOR');

    select *
    into v_tarea
    from tarea
    where id_tarea = p_id_tarea
    for update;

    if not found then
        raise exception 'la tarea % no existe', p_id_tarea using errcode = 'HT006';
    end if;
    if v_tarea.estado <> 'PENDIENTE' then
        raise exception 'la tarea % ya esta %', p_id_tarea, v_tarea.estado using errcode = 'HT003';
    end if;

    update tarea
    set estado = 'TERMINADA',
        fecha_fin = greatest(fn_ahora(), fecha_asignacion)
    where id_tarea = p_id_tarea;

    if v_tarea.tipo = 'LIMPIEZA' and exists (select 1 from habitacion where id_habitacion = v_tarea.id_habitacion and estado = 'EN_LIMPIEZA') then
        call sp_terminar_limpieza(v_tarea.id_habitacion, p_id_usuario);
    end if;
end;
$$;

create or replace procedure sp_cancelar_tarea(
    p_id_tarea integer,
    p_id_usuario integer
)
language plpgsql
as $$
begin
    perform fn_exigir_rol(p_id_usuario, 'RECEPCIONISTA', 'ADMINISTRADOR');

    update tarea
    set estado = 'CANCELADA',
        fecha_fin = greatest(fn_ahora(), fecha_asignacion)
    where id_tarea = p_id_tarea
    and estado = 'PENDIENTE';

    if not found then
        raise exception 'la tarea % no existe o ya esta cerrada', p_id_tarea using errcode = 'HT003';
    end if;
end;
$$;


-- 4. si la habitacion sale de limpieza o mantenimiento por otro camino (boton "terminar limpieza",
-- sp_finalizar_mantenimiento), la tarea abierta de ese tipo se cierra sola

create or replace function fn_trg_tarea_cerrar_por_estado()
returns trigger
language plpgsql
as $$
begin
    if old.estado in ('EN_LIMPIEZA', 'MANTENIMIENTO') and new.estado <> old.estado then
        update tarea
        set estado = 'TERMINADA',
            fecha_fin = greatest(fn_ahora(), fecha_asignacion)
        where id_habitacion = new.id_habitacion
        and estado = 'PENDIENTE'
        and tipo = case old.estado when 'EN_LIMPIEZA' then 'LIMPIEZA' else 'MANTENIMIENTO' end;
    end if;
    return new;
end;
$$;

drop trigger if exists trg_tarea_cerrar_por_estado on habitacion;
create trigger trg_tarea_cerrar_por_estado
after update of estado on habitacion
for each row execute function fn_trg_tarea_cerrar_por_estado();


-- 5. vista con el estado del plazo (lo que muestra la app)

create or replace view v_tarea as
select
    t.*,
    e.nombres || ' ' || e.apellidos as empleado,
    e.cargo,
    h.numero as habitacion,
    case
        when t.estado = 'CANCELADA' then 'CANCELADA'
        when t.estado = 'TERMINADA' and t.fecha_fin <= t.fecha_limite then 'A_TIEMPO'
        when t.estado = 'TERMINADA' then 'CON_RETRASO'
        when fn_ahora() > t.fecha_limite then 'VENCIDA'
        when fn_ahora() > t.fecha_limite - least(interval '15 minutes', t.minutos_plazo * interval '12 seconds') then 'POR_VENCER'
        else 'EN_PLAZO'
    end as situacion,
    round(extract(epoch from (coalesce(t.fecha_fin, fn_ahora()) - t.fecha_asignacion)) / 60)::int as minutos_usados
from tarea t
join empleado e on e.id_empleado = t.id_empleado
join habitacion h on h.id_habitacion = t.id_habitacion;


-- 6. personal de ejemplo y tareas historicas reconstruidas desde el historial de estados
-- (cada paso EN_LIMPIEZA -> DISPONIBLE y cada mantenimiento terminado tiene su empleado y su plazo)

insert into empleado (nombres, apellidos, documento, telefono, cargo, turno, fecha_ingreso, id_registrado_por)
select v.nombres, v.apellidos, v.documento, v.telefono, v.cargo, v.turno, date '2025-01-06',
       (select u.id_usuario from usuario u join rol r on r.id_rol = u.id_rol where r.nombre = 'ADMINISTRADOR' order by u.id_usuario limit 1)
from (values
    ('Juana', 'Condori Mamani', '6011234', '71234501', 'LIMPIEZA', 'MANANA'),
    ('Rosa', 'Huanca Quispe', '6011235', '71234502', 'LIMPIEZA', 'MANANA'),
    ('Celia', 'Apaza Choque', '6011236', '71234503', 'LIMPIEZA', 'TARDE'),
    ('Marcelo', 'Ticona Limachi', '6011237', '71234504', 'LIMPIEZA', 'TARDE'),
    ('Wilfredo', 'Mamani Copa', '6011238', '71234505', 'MANTENIMIENTO', 'MANANA'),
    ('Freddy', 'Callisaya Alanoca', '6011239', '71234506', 'MANTENIMIENTO', 'TARDE'),
    ('Edwin', 'Poma Laura', '6011240', '71234507', 'MANTENIMIENTO', 'MANANA'),
    ('Germán', 'Quisbert Nina', '6011241', '71234508', 'CONSERJE', 'MANANA'),
    ('Nelson', 'Chura Flores', '6011242', '71234509', 'CONSERJE', 'NOCHE')
) as v(nombres, apellidos, documento, telefono, cargo, turno)
where not exists (select 1 from empleado);

insert into tarea (id_empleado, id_habitacion, tipo, descripcion, id_asignado_por, fecha_asignacion, minutos_plazo, fecha_fin, estado)
select
    (array(select id_empleado from empleado where cargo = 'LIMPIEZA' order by id_empleado))[1 + (l.n % 4)],
    l.id_habitacion,
    'LIMPIEZA',
    'limpieza despues de la salida',
    l.id_usuario,
    l.inicio,
    case when l.n % 6 = 0 then 30 when l.tipo = 'SUITE' then 60 else 45 end,
    l.fin,
    'TERMINADA'
from (
    select x.id_habitacion, x.fecha_hora as inicio, x.id_usuario, t.nombre as tipo,
           lead(x.fecha_hora) over (partition by x.id_habitacion order by x.fecha_hora, x.id_historial) as fin,
           lead(x.estado_nuevo) over (partition by x.id_habitacion order by x.fecha_hora, x.id_historial) as siguiente,
           x.estado_nuevo,
           row_number() over (order by x.fecha_hora, x.id_historial) as n
    from historial_estado_habitacion x
    join habitacion h on h.id_habitacion = x.id_habitacion
    join tipo_habitacion t on t.id_tipo = h.id_tipo
) l
where l.estado_nuevo = 'EN_LIMPIEZA'
and l.siguiente = 'DISPONIBLE'
and l.fin > l.inicio
and not exists (select 1 from tarea);

insert into tarea (id_empleado, id_habitacion, tipo, descripcion, id_mantenimiento, id_asignado_por, fecha_asignacion, minutos_plazo, fecha_fin, estado)
select
    (array(select id_empleado from empleado where cargo = 'MANTENIMIENTO' order by id_empleado))[1 + (m.id_mantenimiento % 3)],
    m.id_habitacion,
    'MANTENIMIENTO',
    tm.nombre,
    m.id_mantenimiento,
    m.id_administrador,
    m.fecha_inicio + time '08:00',
    least(10080, (m.fecha_fin - m.fecha_inicio + 1) * 600),
    m.fecha_fin + time '08:00' + ((m.id_mantenimiento % 7) * 70) * interval '1 minute',
    'TERMINADA'
from mantenimiento m
join tipo_mantenimiento tm on tm.id_tipo_mantenimiento = m.id_tipo_mantenimiento
where m.fecha_fin < fn_hoy()
and not exists (select 1 from tarea where tipo = 'MANTENIMIENTO');


-- 7. permisos de la app

grant select, insert, update on empleado, tarea to hotel_app;
grant select on v_tarea to hotel_app;
grant usage, select on all sequences in schema public to hotel_app;
grant execute on all functions in schema public to hotel_app;
grant execute on all procedures in schema public to hotel_app;


-- 8. verificacion

select cargo, count(*) as empleados from empleado group by cargo order by cargo;

select tipo, situacion, count(*) as tareas
from v_tarea
group by tipo, situacion
order by tipo, situacion;
