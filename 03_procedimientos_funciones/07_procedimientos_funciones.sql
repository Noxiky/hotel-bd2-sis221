-- Proyecto final Base de Datos II (SIS-221) - Hotel
-- Fase 2: procedimientos, funciones y triggers
-- Integrantes: Anton Jimenez, Kael Lopez, Jhon Huayhua
-- Ejecutar sobre hotel_db despues de 01_modelo_hotel.sql y 02_datos_prueba.sql

-- codigos de error propios (sqlstate)
-- HT001 saldo insuficiente
-- HT002 sin disponibilidad
-- HT003 estado o transicion de habitacion no permitido
-- HT004 operacion no permitida (rol, inmutabilidad, cambio sin responsable)
-- HT005 el estado de la reserva no permite la operacion
-- HT006 datos invalidos o inexistentes
-- HT007 cuenta bloqueada o dada de baja


-- 1. funciones auxiliares

create or replace function fn_ahora()
returns timestamp
language sql
stable
as $$
    select coalesce(nullif(current_setting('app.ahora', true), '')::timestamp, localtimestamp(0));
$$;

create or replace function fn_hoy()
returns date
language sql
stable
as $$
    select fn_ahora()::date;
$$;

create or replace function fn_noches(p_llegada date, p_salida date)
returns integer
language sql
immutable
as $$
    select p_salida - p_llegada;
$$;

create or replace function fn_set_usuario_actual(p_id_usuario integer)
returns void
language plpgsql
as $$
begin
    perform set_config('app.id_usuario', p_id_usuario::text, true);
end;
$$;

create or replace function fn_rol_usuario(p_id_usuario integer)
returns varchar
language sql
stable
as $$
    select r.nombre
    from usuario u
    join rol r on r.id_rol = u.id_rol
    where u.id_usuario = p_id_usuario;
$$;

create or replace function fn_exigir_rol(p_id_usuario integer, variadic p_roles text[])
returns varchar
language plpgsql
as $$
declare
    v_estado varchar;
    v_rol varchar;
begin
    select
		u.estado,
		r.nombre
    into v_estado, v_rol
    from usuario u
    join rol r on r.id_rol = u.id_rol
    where u.id_usuario = p_id_usuario;

    if not found then
        raise exception 'el usuario % no existe', p_id_usuario using errcode = 'HT006';
    end if;
    if v_estado <> 'ACTIVA' then
        raise exception 'RN-05: la cuenta % esta % y no puede operar', p_id_usuario, v_estado using errcode = 'HT007';
    end if;
    if not (v_rol = any(p_roles)) then
        raise exception 'el rol % no esta autorizado para esta operacion', v_rol using errcode = 'HT004';
    end if;
    return v_rol;
end;
$$;


-- 2. funciones de negocio

create or replace function fn_calcular_total(p_id_tipo integer, p_llegada date, p_salida date)
returns numeric
language sql
stable
as $$
    select tarifa_noche * (p_salida - p_llegada)
    from tipo_habitacion
    where id_tipo = p_id_tipo;
$$;

create or replace function fn_habitaciones_disponibles(
    p_llegada date,
    p_salida date,
    p_id_tipo integer default null,
    p_personas integer default 1
)
returns table (
    id_habitacion integer,
    numero varchar,
    tipo varchar,
    capacidad smallint,
    tarifa_noche numeric,
    noches integer,
    total numeric
)
language sql
stable
as $$
    select
		h.id_habitacion,
		h.numero,
		t.nombre,
		t.capacidad,
		t.tarifa_noche,
		p_salida - p_llegada,
		t.tarifa_noche * (p_salida - p_llegada)
    from habitacion h
    join tipo_habitacion t on t.id_tipo = h.id_tipo
    where (p_id_tipo is null or h.id_tipo = p_id_tipo)
    and t.capacidad >= p_personas
    and h.estado <> 'FUERA_DE_SERVICIO'
    and not exists (
		select 1
		from reserva r
		where r.id_habitacion = h.id_habitacion
		and r.estado in ('CONFIRMADA', 'EN_CURSO')
		and daterange(r.fecha_llegada, r.fecha_salida) && daterange(p_llegada, p_salida)
    )
    and not exists (
		select 1
		from mantenimiento m
		where m.id_habitacion = h.id_habitacion
		and daterange(m.fecha_inicio, m.fecha_fin, '[]') && daterange(p_llegada, p_salida)
    )
    order by t.tarifa_noche, h.numero;
$$;

-- politica de reembolso (RN-35): la unica funcion que hay que cambiar si cambia la politica
create or replace function fn_porcentaje_reembolso(p_llegada date, p_momento timestamp default fn_ahora())
returns numeric
language sql
stable
as $$
    select case
		when (p_llegada + time '14:00') - p_momento >= interval '48 hours' then 1.00
		else 0.50
    end;
$$;

create or replace function fn_saldo(p_id_usuario integer)
returns numeric
language sql
stable
as $$
    select saldo
    from billetera
    where id_usuario = p_id_usuario;
$$;

create or replace function fn_conciliar_billetera(p_id_usuario integer default null)
returns table (
    id_usuario integer,
    huesped text,
    saldo numeric,
    saldo_movimientos numeric,
    diferencia numeric,
    cuadra boolean
)
language sql
stable
as $$
    select
		b.id_usuario,
		u.nombres || ' ' || u.apellidos,
		b.saldo,
		coalesce(sum(case when m.tipo in ('RECARGA', 'REEMBOLSO') then m.monto else -m.monto end), 0),
		b.saldo - coalesce(sum(case when m.tipo in ('RECARGA', 'REEMBOLSO') then m.monto else -m.monto end), 0),
		b.saldo = coalesce(sum(case when m.tipo in ('RECARGA', 'REEMBOLSO') then m.monto else -m.monto end), 0)
    from billetera b
    join usuario u on u.id_usuario = b.id_usuario
    left join movimiento_billetera m on m.id_billetera = b.id_billetera
    where p_id_usuario is null or b.id_usuario = p_id_usuario
    group by b.id_usuario, u.nombres, u.apellidos, b.saldo
    order by b.id_usuario;
$$;

create or replace function fn_ocupacion_dia(p_fecha date)
returns numeric
language sql
stable
as $$
    select round(100.0 * count(distinct r.id_habitacion)
		/ nullif((select count(*) from habitacion where estado <> 'FUERA_DE_SERVICIO'), 0), 2)
    from reserva r
    where r.estado in ('CONFIRMADA', 'EN_CURSO', 'FINALIZADA')
    and p_fecha >= r.fecha_llegada
    and p_fecha < r.fecha_salida;
$$;

-- maquina de estados de la habitacion (RN-27, RN-28)
create or replace function fn_transicion_habitacion_valida(p_de varchar, p_a varchar)
returns boolean
language sql
immutable
as $$
    select (p_de::text, p_a::text) in (
		('DISPONIBLE', 'OCUPADA'),
		('OCUPADA', 'EN_LIMPIEZA'),
		('EN_LIMPIEZA', 'DISPONIBLE'),
		('DISPONIBLE', 'MANTENIMIENTO'),
		('EN_LIMPIEZA', 'MANTENIMIENTO'),
		('MANTENIMIENTO', 'DISPONIBLE'),
		('DISPONIBLE', 'FUERA_DE_SERVICIO'),
		('MANTENIMIENTO', 'FUERA_DE_SERVICIO'),
		('FUERA_DE_SERVICIO', 'DISPONIBLE')
    );
$$;


-- 3. triggers

create or replace function fn_trg_habitacion_validar_transicion()
returns trigger
language plpgsql
as $$
begin
    if new.estado = old.estado then
        return new;
    end if;
    if old.estado = 'OCUPADA' and new.estado in ('MANTENIMIENTO', 'FUERA_DE_SERVICIO') then
        raise exception 'RN-28: habitacion % OCUPADA -> % requiere trasladar antes al huesped', old.numero, new.estado
            using errcode = 'HT003';
    end if;
    if not fn_transicion_habitacion_valida(old.estado, new.estado) then
        raise exception 'transicion no permitida en la habitacion %: % -> %', old.numero, old.estado, new.estado
            using errcode = 'HT003';
    end if;
    return new;
end;
$$;

create or replace trigger trg_habitacion_validar_transicion
before update of estado on habitacion
for each row
execute function fn_trg_habitacion_validar_transicion();

-- el responsable viaja en una variable de sesion local a la transaccion (app.id_usuario)
create or replace function fn_trg_habitacion_historial()
returns trigger
language plpgsql
as $$
declare
    v_usuario integer := nullif(current_setting('app.id_usuario', true), '')::integer;
begin
    if v_usuario is null then
        raise exception 'RN-29: cambio de estado de la habitacion % sin usuario responsable; usar los procedimientos sp_*', new.numero
            using errcode = 'HT004';
    end if;
    insert into historial_estado_habitacion (id_habitacion, id_usuario, estado_anterior, estado_nuevo, fecha_hora)
    values (new.id_habitacion, v_usuario, old.estado, new.estado, fn_ahora());
    return null;
end;
$$;

create or replace trigger trg_habitacion_historial
after update of estado on habitacion
for each row
when (old.estado is distinct from new.estado)
execute function fn_trg_habitacion_historial();

-- maquina de estados de la reserva (RN-30 a RN-34)
create or replace function fn_trg_reserva_transicion()
returns trigger
language plpgsql
as $$
begin
    if old.estado in ('FINALIZADA', 'CANCELADA', 'NO_PRESENTADA') then
        raise exception 'RN-34: la reserva % esta % y no admite cambios', old.id_reserva, old.estado
            using errcode = 'HT005';
    end if;
    if new.estado <> old.estado and (old.estado::text, new.estado::text) not in (
		('CONFIRMADA', 'EN_CURSO'),
		('CONFIRMADA', 'CANCELADA'),
		('CONFIRMADA', 'NO_PRESENTADA'),
		('EN_CURSO', 'FINALIZADA')
    ) then
        raise exception 'transicion de reserva no permitida: % -> %', old.estado, new.estado
            using errcode = 'HT005';
    end if;
    return new;
end;
$$;

create or replace trigger trg_reserva_transicion
before update on reserva
for each row
execute function fn_trg_reserva_transicion();

-- capacidad, tarifa vigente y estado inicial aunque no se use sp_reservar (RN-17, RN-19, RN-22)
create or replace function fn_trg_reserva_validar_insert()
returns trigger
language plpgsql
as $$
declare
    v_capacidad smallint;
    v_tarifa numeric;
begin
    select
		t.capacidad,
		t.tarifa_noche
    into v_capacidad, v_tarifa
    from habitacion h
    join tipo_habitacion t on t.id_tipo = h.id_tipo
    where h.id_habitacion = new.id_habitacion;

    if not found then
        raise exception 'la habitacion % no existe', new.id_habitacion using errcode = 'HT006';
    end if;
    if new.cantidad_personas > v_capacidad then
        raise exception 'RN-17: % personas superan la capacidad (%) de la habitacion', new.cantidad_personas, v_capacidad
            using errcode = 'HT006';
    end if;
    if new.tarifa_aplicada <> v_tarifa then
        raise exception 'RN-19: tarifa aplicada % distinta de la tarifa vigente %', new.tarifa_aplicada, v_tarifa
            using errcode = 'HT006';
    end if;
    if new.estado <> 'CONFIRMADA' then
        raise exception 'RN-22: una reserva nueva se registra CONFIRMADA' using errcode = 'HT005';
    end if;
    return new;
end;
$$;

create or replace trigger trg_reserva_validar_insert
before insert on reserva
for each row
execute function fn_trg_reserva_validar_insert();

-- tablas de solo insercion (RN-12, RN-29)
create or replace function fn_trg_solo_insercion()
returns trigger
language plpgsql
as $$
begin
    raise exception '% es de solo insercion; no se permite %', tg_table_name, tg_op
        using errcode = 'HT004';
end;
$$;

create or replace trigger trg_movimiento_inmutable
before update or delete on movimiento_billetera
for each row
execute function fn_trg_solo_insercion();

create or replace trigger trg_historial_inmutable
before update or delete on historial_estado_habitacion
for each row
execute function fn_trg_solo_insercion();


-- 4. procedimientos: dinero

-- unico punto que hace insert movimiento + update saldo (RN-10, RN-11)
create or replace procedure sp_registrar_movimiento(
    p_id_billetera integer,
    p_tipo varchar,
    p_monto numeric,
    p_id_responsable integer,
    p_id_reserva integer default null,
    p_detalle varchar default null,
    inout p_id_movimiento integer default null
)
language plpgsql
as $$
declare
    v_saldo numeric;
    v_nuevo numeric;
begin
    if p_monto is null or p_monto <= 0 then
        raise exception 'RN-11: el monto debe ser positivo' using errcode = 'HT006';
    end if;

    select saldo
    into v_saldo
    from billetera
    where id_billetera = p_id_billetera
    for update;

    if not found then
        raise exception 'la billetera % no existe', p_id_billetera using errcode = 'HT006';
    end if;

    v_nuevo := case
		when p_tipo in ('RECARGA', 'REEMBOLSO') then v_saldo + p_monto
		when p_tipo in ('PAGO', 'RETIRO') then v_saldo - p_monto
    end;

    if v_nuevo is null then
        raise exception 'tipo de movimiento % no soportado', p_tipo using errcode = 'HT006';
    end if;
    if v_nuevo < 0 then
        raise exception 'RN-10: saldo insuficiente: disponible %, requerido %', v_saldo, p_monto
            using errcode = 'HT001';
    end if;

    insert into movimiento_billetera (id_billetera, id_reserva, id_responsable, tipo, monto, fecha_hora, detalle)
    values (p_id_billetera, p_id_reserva, p_id_responsable, p_tipo, p_monto, fn_ahora(), p_detalle)
    returning id_movimiento into p_id_movimiento;

    update billetera
    set saldo = v_nuevo
    where id_billetera = p_id_billetera;
end;
$$;

create or replace procedure sp_recargar_billetera(
    p_id_huesped integer,
    p_monto numeric,
    p_id_recepcionista integer,
    inout p_saldo numeric default null
)
language plpgsql
as $$
declare
    v_billetera integer;
    v_movimiento integer;
begin
    perform fn_exigir_rol(p_id_recepcionista, 'RECEPCIONISTA', 'ADMINISTRADOR');
    perform fn_exigir_rol(p_id_huesped, 'HUESPED');

    select id_billetera
    into v_billetera
    from billetera
    where id_usuario = p_id_huesped;

    if not found then
        raise exception 'el huesped % no tiene billetera', p_id_huesped using errcode = 'HT006';
    end if;

    call sp_registrar_movimiento(v_billetera, 'RECARGA', p_monto, p_id_recepcionista, null, 'Recarga en efectivo', v_movimiento);
    p_saldo := fn_saldo(p_id_huesped);
end;
$$;

create or replace procedure sp_retirar_efectivo(
    p_id_huesped integer,
    p_monto numeric,
    p_id_recepcionista integer,
    inout p_saldo numeric default null
)
language plpgsql
as $$
declare
    v_billetera integer;
    v_movimiento integer;
begin
    perform fn_exigir_rol(p_id_recepcionista, 'RECEPCIONISTA', 'ADMINISTRADOR');
    perform fn_exigir_rol(p_id_huesped, 'HUESPED');

    select id_billetera
    into v_billetera
    from billetera
    where id_usuario = p_id_huesped;

    if not found then
        raise exception 'el huesped % no tiene billetera', p_id_huesped using errcode = 'HT006';
    end if;

    call sp_registrar_movimiento(v_billetera, 'RETIRO', p_monto, p_id_recepcionista, null, 'Retiro en efectivo', v_movimiento);
    p_saldo := fn_saldo(p_id_huesped);
end;
$$;


-- 5. procedimientos: reservas

-- RN-15, RN-17, RN-18, RN-19, RN-20, RN-22, RN-38: un call = una transaccion
create or replace procedure sp_reservar(
    p_id_huesped integer,
    p_id_tipo integer,
    p_llegada date,
    p_salida date,
    p_personas integer,
    p_id_registrado_por integer,
    inout p_id_reserva integer default null
)
language plpgsql
as $$
declare
    v_rol varchar;
    v_capacidad smallint;
    v_tarifa numeric;
    v_habitacion integer;
    v_total numeric;
    v_billetera integer;
    v_movimiento integer;
begin
    perform fn_exigir_rol(p_id_huesped, 'HUESPED');
    v_rol := fn_exigir_rol(p_id_registrado_por, 'HUESPED', 'RECEPCIONISTA', 'ADMINISTRADOR');
    if v_rol = 'HUESPED' and p_id_registrado_por <> p_id_huesped then
        raise exception 'un huesped solo puede reservar a su nombre' using errcode = 'HT004';
    end if;

    if p_llegada is null or p_salida is null or p_salida <= p_llegada then
        raise exception 'RN-15: la fecha de salida debe ser posterior a la de llegada' using errcode = 'HT006';
    end if;
    if p_llegada < fn_hoy() then
        raise exception 'RN-15: la fecha de llegada % ya paso', p_llegada using errcode = 'HT006';
    end if;
    if p_salida - p_llegada > 30 then
        raise exception 'RN-15: maximo 30 noches por reserva' using errcode = 'HT006';
    end if;

    select
		capacidad,
		tarifa_noche
    into v_capacidad, v_tarifa
    from tipo_habitacion
    where id_tipo = p_id_tipo;

    if not found then
        raise exception 'el tipo de habitacion % no existe', p_id_tipo using errcode = 'HT006';
    end if;
    if p_personas is null or p_personas < 1 or p_personas > v_capacidad then
        raise exception 'RN-17: % personas para un tipo con capacidad %', p_personas, v_capacidad using errcode = 'HT006';
    end if;

    select h.id_habitacion
    into v_habitacion
    from habitacion h
    where h.id_tipo = p_id_tipo
    and h.estado <> 'FUERA_DE_SERVICIO'
    and not exists (
		select 1
		from reserva r
		where r.id_habitacion = h.id_habitacion
		and r.estado in ('CONFIRMADA', 'EN_CURSO')
		and daterange(r.fecha_llegada, r.fecha_salida) && daterange(p_llegada, p_salida)
    )
    and not exists (
		select 1
		from mantenimiento m
		where m.id_habitacion = h.id_habitacion
		and daterange(m.fecha_inicio, m.fecha_fin, '[]') && daterange(p_llegada, p_salida)
    )
    order by h.numero
    limit 1
    for update skip locked;

    if v_habitacion is null then
        raise exception 'RN-18: no hay habitaciones libres del tipo % del % al %', p_id_tipo, p_llegada, p_salida
            using errcode = 'HT002';
    end if;

    v_total := fn_calcular_total(p_id_tipo, p_llegada, p_salida);

    insert into reserva (id_huesped, id_habitacion, id_registrado_por, fecha_llegada, fecha_salida,
                         cantidad_personas, tarifa_aplicada, total, estado, fecha_registro)
    values (p_id_huesped, v_habitacion, p_id_registrado_por, p_llegada, p_salida,
            p_personas, v_tarifa, v_total, 'CONFIRMADA', fn_ahora())
    returning id_reserva into p_id_reserva;

    select id_billetera
    into v_billetera
    from billetera
    where id_usuario = p_id_huesped;

    if not found then
        raise exception 'el huesped % no tiene billetera', p_id_huesped using errcode = 'HT006';
    end if;

    call sp_registrar_movimiento(v_billetera, 'PAGO', v_total, p_id_registrado_por, p_id_reserva,
                                 'Pago reserva ' || p_id_reserva, v_movimiento);
end;
$$;

-- RN-32, RN-35, RN-36: 100 % con 48 h o mas, 50 % con menos, 100 % si cancela el hotel
create or replace procedure sp_cancelar(
    p_id_reserva integer,
    p_id_usuario integer,
    p_por_hotel boolean default false,
    inout p_reembolso numeric default null
)
language plpgsql
as $$
declare
    v_reserva reserva%rowtype;
    v_rol varchar;
    v_porcentaje numeric;
    v_billetera integer;
    v_movimiento integer;
begin
    select *
    into v_reserva
    from reserva
    where id_reserva = p_id_reserva
    for update;

    if not found then
        raise exception 'la reserva % no existe', p_id_reserva using errcode = 'HT006';
    end if;

    v_rol := fn_exigir_rol(p_id_usuario, 'HUESPED', 'RECEPCIONISTA', 'ADMINISTRADOR');
    if v_rol = 'HUESPED' and (v_reserva.id_huesped <> p_id_usuario or p_por_hotel) then
        raise exception 'solo el titular cancela su reserva' using errcode = 'HT004';
    end if;
    if v_reserva.estado <> 'CONFIRMADA' then
        raise exception 'RN-32: la reserva % esta % y no se puede cancelar', p_id_reserva, v_reserva.estado
            using errcode = 'HT005';
    end if;
    if fn_ahora() >= v_reserva.fecha_llegada + time '14:00' then
        raise exception 'RN-32: la cancelacion debe hacerse antes del ingreso (% 14:00)', v_reserva.fecha_llegada
            using errcode = 'HT005';
    end if;

    v_porcentaje := case when p_por_hotel then 1.00 else fn_porcentaje_reembolso(v_reserva.fecha_llegada) end;
    p_reembolso := round(v_reserva.total * v_porcentaje, 2);

    update reserva
    set estado = 'CANCELADA'
    where id_reserva = p_id_reserva;

    select id_billetera
    into v_billetera
    from billetera
    where id_usuario = v_reserva.id_huesped;

    call sp_registrar_movimiento(v_billetera, 'REEMBOLSO', p_reembolso, p_id_usuario, p_id_reserva,
                                 'Reembolso ' || (v_porcentaje * 100)::integer || ' % reserva ' || p_id_reserva, v_movimiento);
end;
$$;

-- RN-16, RN-23, RN-24, RN-25, RN-30
create or replace procedure sp_registrar_ingreso(
    p_id_reserva integer,
    p_id_recepcionista integer,
    p_documento varchar,
    inout p_numero_habitacion varchar default null
)
language plpgsql
as $$
declare
    v_reserva reserva%rowtype;
    v_documento varchar;
    v_estado varchar;
    v_tipo integer;
    v_nueva integer;
begin
    perform fn_exigir_rol(p_id_recepcionista, 'RECEPCIONISTA', 'ADMINISTRADOR');

    select *
    into v_reserva
    from reserva
    where id_reserva = p_id_reserva
    for update;

    if not found then
        raise exception 'la reserva % no existe', p_id_reserva using errcode = 'HT006';
    end if;
    if v_reserva.estado <> 'CONFIRMADA' then
        raise exception 'RN-24: la reserva % esta % ', p_id_reserva, v_reserva.estado using errcode = 'HT005';
    end if;
    if fn_hoy() <> v_reserva.fecha_llegada then
        raise exception 'RN-24: el ingreso se registra en la fecha de llegada (%)', v_reserva.fecha_llegada
            using errcode = 'HT005';
    end if;
    if fn_ahora()::time < time '14:00' then
        raise exception 'RN-16: el ingreso se registra desde las 14:00' using errcode = 'HT005';
    end if;

    select documento
    into v_documento
    from usuario
    where id_usuario = v_reserva.id_huesped;

    if p_documento is distinct from v_documento then
        raise exception 'RN-23: el documento no corresponde al titular de la reserva' using errcode = 'HT006';
    end if;

    select
		estado,
		id_tipo
    into v_estado, v_tipo
    from habitacion
    where id_habitacion = v_reserva.id_habitacion
    for update;

    if v_estado <> 'DISPONIBLE' then
        select h.id_habitacion
        into v_nueva
        from habitacion h
        where h.id_tipo = v_tipo
        and h.estado = 'DISPONIBLE'
        and h.id_habitacion <> v_reserva.id_habitacion
        and not exists (
			select 1
			from reserva r
			where r.id_habitacion = h.id_habitacion
			and r.id_reserva <> p_id_reserva
			and r.estado in ('CONFIRMADA', 'EN_CURSO')
			and daterange(r.fecha_llegada, r.fecha_salida) && daterange(v_reserva.fecha_llegada, v_reserva.fecha_salida)
        )
        and not exists (
			select 1
			from mantenimiento m
			where m.id_habitacion = h.id_habitacion
			and daterange(m.fecha_inicio, m.fecha_fin, '[]') && daterange(v_reserva.fecha_llegada, v_reserva.fecha_salida)
        )
        order by h.numero
        limit 1
        for update skip locked;

        if v_nueva is null then
            raise exception 'RN-25: la habitacion asignada esta % y no hay otra del mismo tipo disponible', v_estado
                using errcode = 'HT002';
        end if;

        update reserva
        set id_habitacion = v_nueva
        where id_reserva = p_id_reserva;

        v_reserva.id_habitacion := v_nueva;
    end if;

    perform fn_set_usuario_actual(p_id_recepcionista);

    update habitacion
    set estado = 'OCUPADA'
    where id_habitacion = v_reserva.id_habitacion;

    update reserva
    set estado = 'EN_CURSO'
    where id_reserva = p_id_reserva;

    insert into estancia (id_reserva, id_habitacion, id_recepcionista_ingreso, fecha_hora_ingreso)
    values (p_id_reserva, v_reserva.id_habitacion, p_id_recepcionista, fn_ahora());

    select numero
    into p_numero_habitacion
    from habitacion
    where id_habitacion = v_reserva.id_habitacion;
end;
$$;

-- RN-26, RN-31
create or replace procedure sp_registrar_salida(
    p_id_reserva integer,
    p_id_recepcionista integer
)
language plpgsql
as $$
declare
    v_estado varchar;
    v_habitacion integer;
begin
    perform fn_exigir_rol(p_id_recepcionista, 'RECEPCIONISTA', 'ADMINISTRADOR');

    select estado
    into v_estado
    from reserva
    where id_reserva = p_id_reserva
    for update;

    if not found then
        raise exception 'la reserva % no existe', p_id_reserva using errcode = 'HT006';
    end if;
    if v_estado <> 'EN_CURSO' then
        raise exception 'RN-31: solo una reserva EN_CURSO registra salida (esta %)', v_estado using errcode = 'HT005';
    end if;

    update estancia
    set fecha_hora_salida = fn_ahora(),
		id_recepcionista_salida = p_id_recepcionista
    where id_reserva = p_id_reserva
    and fecha_hora_salida is null
    returning id_habitacion into v_habitacion;

    update reserva
    set estado = 'FINALIZADA'
    where id_reserva = p_id_reserva;

    perform fn_set_usuario_actual(p_id_recepcionista);

    update habitacion
    set estado = 'EN_LIMPIEZA'
    where id_habitacion = v_habitacion;
end;
$$;

-- RN-33: se ejecuta a las 23:59 (programable con pg_cron o con el programador de tareas)
create or replace procedure sp_marcar_no_presentadas(
    p_fecha date default null,
    inout p_cantidad integer default null
)
language plpgsql
as $$
declare
    v_fecha date := coalesce(p_fecha, fn_hoy());
begin
    if v_fecha >= fn_hoy() and fn_ahora()::time < time '23:59' then
        raise exception 'RN-33: el dia % se cierra a las 23:59', v_fecha using errcode = 'HT005';
    end if;

    update reserva
    set estado = 'NO_PRESENTADA'
    where estado = 'CONFIRMADA'
    and fecha_llegada <= v_fecha;

    get diagnostics p_cantidad = row_count;
    raise notice 'RN-33: % reservas pasaron a NO_PRESENTADA (sin reembolso)', p_cantidad;
end;
$$;

-- select cron.schedule('hotel_no_show', '59 23 * * *', 'call sp_marcar_no_presentadas()');


-- 6. procedimientos: habitaciones y mantenimiento (relacion N:M habitacion - tipo_mantenimiento)

create or replace procedure sp_terminar_limpieza(
    p_id_habitacion integer,
    p_id_usuario integer
)
language plpgsql
as $$
declare
    v_estado varchar;
begin
    perform fn_exigir_rol(p_id_usuario, 'RECEPCIONISTA', 'ADMINISTRADOR');

    select estado
    into v_estado
    from habitacion
    where id_habitacion = p_id_habitacion
    for update;

    if not found then
        raise exception 'la habitacion % no existe', p_id_habitacion using errcode = 'HT006';
    end if;
    if v_estado <> 'EN_LIMPIEZA' then
        raise exception 'la habitacion % esta %, no EN_LIMPIEZA', p_id_habitacion, v_estado using errcode = 'HT003';
    end if;

    perform fn_set_usuario_actual(p_id_usuario);

    update habitacion
    set estado = 'DISPONIBLE'
    where id_habitacion = p_id_habitacion;
end;
$$;

-- RN-28, RN-40
create or replace procedure sp_programar_mantenimiento(
    p_id_habitacion integer,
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
    v_conflictos integer;
begin
    perform fn_exigir_rol(p_id_administrador, 'ADMINISTRADOR');

    perform 1
    from tipo_mantenimiento
    where id_tipo_mantenimiento = p_id_tipo_mantenimiento;

    if not found then
        raise exception 'el tipo de mantenimiento % no existe', p_id_tipo_mantenimiento using errcode = 'HT006';
    end if;

    perform 1
    from habitacion
    where id_habitacion = p_id_habitacion
    for update;

    if not found then
        raise exception 'la habitacion % no existe', p_id_habitacion using errcode = 'HT006';
    end if;
    if p_inicio is null or p_fin is null or p_fin < p_inicio or p_inicio < fn_hoy() then
        raise exception 'fechas de mantenimiento invalidas' using errcode = 'HT006';
    end if;

    if p_inicio = fn_hoy() then
        perform fn_set_usuario_actual(p_id_administrador);

        update habitacion
        set estado = 'MANTENIMIENTO'
        where id_habitacion = p_id_habitacion
        and estado <> 'MANTENIMIENTO';
    end if;

    select count(*)
    into v_conflictos
    from reserva r
    where r.id_habitacion = p_id_habitacion
    and r.estado in ('CONFIRMADA', 'EN_CURSO')
    and daterange(r.fecha_llegada, r.fecha_salida) && daterange(p_inicio, p_fin, '[]');

    if v_conflictos > 0 then
        raise exception 'RN-40: % reservas activas se cruzan con el mantenimiento; reasignarlas antes', v_conflictos
            using errcode = 'HT005';
    end if;

    insert into mantenimiento (id_habitacion, id_tipo_mantenimiento, id_administrador, fecha_inicio, fecha_fin, observacion)
    values (p_id_habitacion, p_id_tipo_mantenimiento, p_id_administrador, p_inicio, p_fin, p_observacion)
    returning id_mantenimiento into p_id_mantenimiento;
end;
$$;

create or replace procedure sp_finalizar_mantenimiento(
    p_id_mantenimiento integer,
    p_id_administrador integer
)
language plpgsql
as $$
declare
    v_mantenimiento mantenimiento%rowtype;
begin
    perform fn_exigir_rol(p_id_administrador, 'ADMINISTRADOR');

    select *
    into v_mantenimiento
    from mantenimiento
    where id_mantenimiento = p_id_mantenimiento
    for update;

    if not found then
        raise exception 'el mantenimiento % no existe', p_id_mantenimiento using errcode = 'HT006';
    end if;

    if v_mantenimiento.fecha_fin > fn_hoy() then
        update mantenimiento
        set fecha_fin = greatest(fn_hoy(), fecha_inicio)
        where id_mantenimiento = p_id_mantenimiento;
    end if;

    if not exists (
		select 1
		from mantenimiento m
		where m.id_habitacion = v_mantenimiento.id_habitacion
		and m.id_mantenimiento <> p_id_mantenimiento
		and m.fecha_inicio <= fn_hoy()
		and m.fecha_fin > fn_hoy()
    ) then
        perform fn_set_usuario_actual(p_id_administrador);

        update habitacion
        set estado = 'DISPONIBLE'
        where id_habitacion = v_mantenimiento.id_habitacion
        and estado = 'MANTENIMIENTO';
    end if;
end;
$$;

create or replace procedure sp_fuera_de_servicio(
    p_id_habitacion integer,
    p_id_administrador integer,
    p_retirar boolean default true
)
language plpgsql
as $$
begin
    perform fn_exigir_rol(p_id_administrador, 'ADMINISTRADOR');
    perform fn_set_usuario_actual(p_id_administrador);

    update habitacion
    set estado = case when p_retirar then 'FUERA_DE_SERVICIO' else 'DISPONIBLE' end
    where id_habitacion = p_id_habitacion;

    if not found then
        raise exception 'la habitacion % no existe', p_id_habitacion using errcode = 'HT006';
    end if;
end;
$$;


-- 7. procedimientos: cuentas (RN-04, RN-05)

-- no lanza excepcion: un raise desharia el registro del intento fallido
create or replace procedure sp_registrar_acceso(
    p_correo varchar,
    p_contrasena text,
    inout p_resultado varchar default null
)
language plpgsql
as $$
declare
    v_usuario usuario%rowtype;
begin
    select *
    into v_usuario
    from usuario
    where correo = lower(trim(p_correo))
    for update;

    if not found then
        p_resultado := 'CREDENCIALES_INVALIDAS';
        return;
    end if;

    if v_usuario.estado <> 'ACTIVA' then
        insert into registro_acceso (id_usuario, fecha_hora, exitoso)
        values (v_usuario.id_usuario, fn_ahora(), false);
        p_resultado := 'HT007 CUENTA_' || v_usuario.estado;
        return;
    end if;

    if v_usuario.contrasena_hash = crypt(p_contrasena, v_usuario.contrasena_hash) then
        insert into registro_acceso (id_usuario, fecha_hora, exitoso)
        values (v_usuario.id_usuario, fn_ahora(), true);

        update usuario
        set intentos_fallidos = 0
        where id_usuario = v_usuario.id_usuario;

        p_resultado := 'OK';
    else
        insert into registro_acceso (id_usuario, fecha_hora, exitoso)
        values (v_usuario.id_usuario, fn_ahora(), false);

        update usuario
        set intentos_fallidos = intentos_fallidos + 1,
			estado = case when intentos_fallidos + 1 >= 5 then 'BLOQUEADA' else estado end
        where id_usuario = v_usuario.id_usuario;

        p_resultado := case
			when v_usuario.intentos_fallidos + 1 >= 5 then 'HT007 CUENTA_BLOQUEADA'
			else 'CONTRASENA_INCORRECTA ' || (v_usuario.intentos_fallidos + 1) || '/5'
        end;
    end if;
end;
$$;

create or replace procedure sp_desbloquear_usuario(
    p_id_usuario integer,
    p_id_administrador integer
)
language plpgsql
as $$
begin
    perform fn_exigir_rol(p_id_administrador, 'ADMINISTRADOR');

    update usuario
    set estado = 'ACTIVA',
		intentos_fallidos = 0
    where id_usuario = p_id_usuario
    and estado = 'BLOQUEADA';

    if not found then
        raise exception 'el usuario % no esta bloqueado', p_id_usuario using errcode = 'HT006';
    end if;
end;
$$;


-- 8. inventario de lo creado

select
	p.proname as nombre,
	case p.prokind when 'p' then 'PROCEDIMIENTO' when 'f' then 'FUNCION' end as tipo,
	pg_get_function_identity_arguments(p.oid) as parametros
from pg_proc p
where p.pronamespace = 'public'::regnamespace
and (p.proname like 'sp\_%' or p.proname like 'fn\_%')
and p.proname not like 'fn\_trg\_%'
order by tipo desc, nombre;

select
	event_object_table as tabla,
	trigger_name as trigger,
	action_timing as momento,
	string_agg(event_manipulation, ', ') as evento
from information_schema.triggers
where trigger_schema = 'public'
group by event_object_table, trigger_name, action_timing
order by tabla, trigger;
