-- Proyecto final Base de Datos II (SIS-221) - Hotel
-- Fase 3: data warehouse - capa PLATA (limpieza, validacion y calidad de datos)
-- Integrantes: Anton Jimenez, Kael Lopez, Jhon Huayhua
-- Ejecutar sobre hotel_dw despues de 12_dw_bronce.sql

-- Plata toma bronce y deja datos confiables: limpia (trim, mayusculas, nulos), unifica
-- duplicados y descarta lo invalido. Nada se pierde en silencio: cada registro corregido,
-- unificado o descartado queda en dw.errores_calidad con su motivo, y el porcentaje de
-- registros validos por tabla queda en dw.log_calidad.


-- 1. funciones de limpieza (se usan igual en todas las tablas)

-- 'LOPEZ   VEGA' y ' carlos ' quedan como 'Lopez Vega' y 'Carlos'; vacio pasa a null
create or replace function dw.fn_limpiar_texto(p_texto text)
returns text
language sql
immutable
as $$
    select nullif(initcap(trim(regexp_replace(p_texto, '\s+', ' ', 'g'))), '');
$$;

-- '6677889 LP' y '6677889' son el mismo documento: solo quedan los digitos
create or replace function dw.fn_limpiar_documento(p_documento text)
returns text
language sql
immutable
as $$
    select nullif(regexp_replace(p_documento, '[^0-9]', '', 'g'), '');
$$;

-- '+591 70333444', '7066-6777' y '(2) 2441234' quedan solo con digitos y sin el codigo de pais
create or replace function dw.fn_limpiar_telefono(p_telefono text)
returns text
language sql
immutable
as $$
    select case
        when regexp_replace(coalesce(p_telefono, ''), '[^0-9]', '', 'g') = '' then 'SIN TELEFONO'
        when regexp_replace(p_telefono, '[^0-9]', '', 'g') ~ '^591[0-9]{8}$' then substr(regexp_replace(p_telefono, '[^0-9]', '', 'g'), 4)
        else regexp_replace(p_telefono, '[^0-9]', '', 'g')
    end;
$$;


-- 2. tablas de calidad

-- accion: DESCARTADO (no pasa a plata), CORREGIDO (pasa limpio), UNIFICADO (cuenta duplicada
-- que se junta con otra) u OBSERVADO (pasa, pero conviene revisarlo en el OLTP)
create table if not exists dw.errores_calidad (
    id_error serial primary key,
    tabla varchar(100) not null,
    id_registro integer,
    problema varchar(200) not null,
    accion varchar(12) not null,
    datos text,
    fecha_deteccion timestamp default current_timestamp,
    constraint ck_errores_accion check (accion in ('DESCARTADO', 'CORREGIDO', 'UNIFICADO', 'OBSERVADO'))
);

create table if not exists dw.log_calidad (
    id_log serial primary key,
    tabla varchar(100) not null,
    registros_totales integer not null,
    registros_validos integer not null,
    registros_invalidos integer not null,
    porcentaje_calidad numeric(5,2) not null,
    fecha_ejecucion timestamp default current_timestamp
);


-- 3. tablas plata: con PK y check (lo que entra aqui ya es confiable)

drop table if exists dw.plata_tipos_habitacion;
create table dw.plata_tipos_habitacion (
    id_tipo integer primary key,
    nombre varchar(40) not null unique,
    capacidad smallint not null,
    tarifa_noche numeric(10,2) not null,
    descripcion text not null,
    fecha_carga timestamp default current_timestamp,
    constraint ck_plata_tipo_capacidad check (capacidad between 1 and 6),
    constraint ck_plata_tipo_tarifa check (tarifa_noche > 0)
);

drop table if exists dw.plata_habitaciones;
create table dw.plata_habitaciones (
    id_habitacion integer primary key,
    numero varchar(5) not null unique,
    piso smallint not null,
    id_tipo integer not null,
    estado varchar(20) not null,
    fecha_carga timestamp default current_timestamp,
    constraint ck_plata_habitacion_piso check (piso >= 1),
    constraint ck_plata_habitacion_estado check (estado in ('DISPONIBLE', 'OCUPADA', 'EN_LIMPIEZA', 'MANTENIMIENTO', 'FUERA_DE_SERVICIO'))
);

-- un huesped por persona: si tiene dos cuentas (mismo documento) queda una sola fila
drop table if exists dw.plata_huespedes;
create table dw.plata_huespedes (
    id_huesped integer primary key,
    nombres varchar(80) not null,
    apellidos varchar(80) not null,
    nombre_completo varchar(170) not null,
    documento varchar(20) not null unique,
    correo varchar(120) not null,
    telefono varchar(20) not null,
    estado_cuenta varchar(12) not null,
    fecha_registro timestamp not null,
    cuentas_unificadas smallint not null default 1,
    fecha_carga timestamp default current_timestamp,
    constraint ck_plata_huesped_correo check (correo ~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$'),
    constraint ck_plata_huesped_estado check (estado_cuenta in ('ACTIVA', 'BLOQUEADA', 'BAJA'))
);

drop table if exists dw.plata_movimientos;
create table dw.plata_movimientos (
    id_movimiento integer primary key,
    id_huesped integer not null,
    id_reserva integer,
    tipo varchar(10) not null,
    monto numeric(10,2) not null,
    fecha_hora timestamp not null,
    fecha_carga timestamp default current_timestamp,
    constraint ck_plata_movimiento_tipo check (tipo in ('RECARGA', 'PAGO', 'REEMBOLSO', 'RETIRO', 'AJUSTE')),
    constraint ck_plata_movimiento_monto check (monto > 0)
);

-- la reserva ya llega enriquecida: noches, canal, lo pagado, lo reembolsado y la estancia real
drop table if exists dw.plata_reservas;
create table dw.plata_reservas (
    id_reserva integer primary key,
    id_huesped integer not null,
    id_habitacion integer not null,
    canal varchar(15) not null,
    fecha_reserva date not null,
    fecha_llegada date not null,
    fecha_salida date not null,
    noches integer not null,
    cantidad_personas smallint not null,
    tarifa_aplicada numeric(10,2) not null,
    total numeric(10,2) not null,
    estado varchar(15) not null,
    monto_pagado numeric(10,2) not null default 0,
    monto_reembolsado numeric(10,2) not null default 0,
    fecha_hora_ingreso timestamp,
    fecha_hora_salida timestamp,
    fecha_carga timestamp default current_timestamp,
    constraint ck_plata_reserva_fechas check (fecha_salida > fecha_llegada),
    constraint ck_plata_reserva_noches check (noches = fecha_salida - fecha_llegada),
    constraint ck_plata_reserva_total check (total = tarifa_aplicada * noches),
    constraint ck_plata_reserva_personas check (cantidad_personas > 0),
    constraint ck_plata_reserva_canal check (canal in ('AUTOSERVICIO', 'RECEPCION')),
    constraint ck_plata_reserva_estado check (estado in ('CONFIRMADA', 'EN_CURSO', 'FINALIZADA', 'CANCELADA', 'NO_PRESENTADA'))
);

drop table if exists dw.plata_mantenimientos;
create table dw.plata_mantenimientos (
    id_mantenimiento integer primary key,
    id_habitacion integer not null,
    tipo_mantenimiento varchar(40) not null,
    fecha_inicio date not null,
    fecha_fin date not null,
    dias integer not null,
    observacion varchar(200) not null,
    fecha_carga timestamp default current_timestamp,
    constraint ck_plata_mantenimiento_fechas check (fecha_fin >= fecha_inicio),
    constraint ck_plata_mantenimiento_dias check (dias = fecha_fin - fecha_inicio + 1)
);


-- 4. carga de plata
-- Patron por tabla: (a) registrar los problemas, (b) insertar limpio todo lo que no fue
-- descartado, (c) guardar el porcentaje de calidad. Las reglas se escriben una sola vez:
-- el insert de (b) solo pregunta si el registro quedo como DESCARTADO en (a).

create or replace procedure dw.etl_cargar_plata()
language plpgsql
as $$
declare
    v_inicio timestamp;
    v_registros integer := 0;
    v_problemas integer := 0;
    v_total integer := 0;
    r record;
begin
    raise notice 'INICIANDO CARGA DE CAPA PLATA';

    -- los errores describen la carga actual; el historico de porcentajes queda en log_calidad
    truncate table dw.errores_calidad restart identity;
    truncate table dw.plata_tipos_habitacion, dw.plata_habitaciones, dw.plata_huespedes,
        dw.plata_movimientos, dw.plata_reservas, dw.plata_mantenimientos;

    -- 4.1 tipos de habitacion
    v_inicio := clock_timestamp();

    insert into dw.errores_calidad (tabla, id_registro, problema, accion, datos)
    select 'bronce_tipo_habitacion', id_tipo, 'Nombre de tipo vacio', 'DESCARTADO', format('nombre: [%s]', nombre)
    from dw.bronce_tipo_habitacion
    where coalesce(trim(nombre), '') = ''
    union all
    select 'bronce_tipo_habitacion', id_tipo, 'Capacidad fuera de rango (1 a 6)', 'DESCARTADO', format('capacidad: %s', capacidad)
    from dw.bronce_tipo_habitacion
    where capacidad is null or capacidad not between 1 and 6
    union all
    select 'bronce_tipo_habitacion', id_tipo, 'Tarifa no positiva', 'DESCARTADO', format('tarifa_noche: %s', tarifa_noche)
    from dw.bronce_tipo_habitacion
    where tarifa_noche is null or tarifa_noche <= 0;

    insert into dw.plata_tipos_habitacion (id_tipo, nombre, capacidad, tarifa_noche, descripcion)
    select
        bt.id_tipo,
        upper(trim(bt.nombre)),
        bt.capacidad,
        bt.tarifa_noche,
        coalesce(nullif(trim(bt.descripcion), ''), 'SIN DESCRIPCION')
    from dw.bronce_tipo_habitacion bt
    where not exists (
        select 1
        from dw.errores_calidad e
        where e.tabla = 'bronce_tipo_habitacion'
        and e.id_registro = bt.id_tipo
        and e.accion = 'DESCARTADO'
    );
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;
    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Plata', 'OK', 'plata_tipos_habitacion', v_registros, v_inicio);
    raise notice ' % filas en plata_tipos_habitacion', v_registros;

    -- 4.2 habitaciones
    v_inicio := clock_timestamp();

    insert into dw.errores_calidad (tabla, id_registro, problema, accion, datos)
    select 'bronce_habitacion', id_habitacion, 'Numero de habitacion vacio', 'DESCARTADO', format('numero: [%s]', numero)
    from dw.bronce_habitacion
    where coalesce(trim(numero), '') = ''
    union all
    select 'bronce_habitacion', bh.id_habitacion, 'Tipo de habitacion inexistente', 'DESCARTADO', format('id_tipo: %s', bh.id_tipo)
    from dw.bronce_habitacion bh
    left join dw.plata_tipos_habitacion pt on pt.id_tipo = bh.id_tipo
    where pt.id_tipo is null
    union all
    select 'bronce_habitacion', id_habitacion, 'Piso invalido', 'DESCARTADO', format('piso: %s', piso)
    from dw.bronce_habitacion
    where piso is null or piso < 1
    union all
    select 'bronce_habitacion', id_habitacion, 'Estado fuera de catalogo', 'DESCARTADO', format('estado: %s', estado)
    from dw.bronce_habitacion
    where upper(trim(coalesce(estado, ''))) not in ('DISPONIBLE', 'OCUPADA', 'EN_LIMPIEZA', 'MANTENIMIENTO', 'FUERA_DE_SERVICIO');

    insert into dw.plata_habitaciones (id_habitacion, numero, piso, id_tipo, estado)
    select
        bh.id_habitacion,
        trim(bh.numero),
        bh.piso,
        bh.id_tipo,
        upper(trim(bh.estado))
    from dw.bronce_habitacion bh
    where not exists (
        select 1
        from dw.errores_calidad e
        where e.tabla = 'bronce_habitacion'
        and e.id_registro = bh.id_habitacion
        and e.accion = 'DESCARTADO'
    );
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;
    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Plata', 'OK', 'plata_habitaciones', v_registros, v_inicio);
    raise notice ' % filas en plata_habitaciones', v_registros;

    -- 4.3 huespedes (solo cuentas con rol HUESPED)
    v_inicio := clock_timestamp();

    insert into dw.errores_calidad (tabla, id_registro, problema, accion, datos)
    select 'bronce_usuario', bu.id_usuario, 'Nombre o apellido vacio', 'DESCARTADO', format('nombres: [%s] apellidos: [%s]', bu.nombres, bu.apellidos)
    from dw.bronce_usuario bu
    join dw.bronce_rol br on br.id_rol = bu.id_rol and br.nombre = 'HUESPED'
    where dw.fn_limpiar_texto(bu.nombres) is null or dw.fn_limpiar_texto(bu.apellidos) is null
    union all
    select 'bronce_usuario', bu.id_usuario, 'Documento vacio', 'DESCARTADO', format('documento: [%s]', bu.documento)
    from dw.bronce_usuario bu
    join dw.bronce_rol br on br.id_rol = bu.id_rol and br.nombre = 'HUESPED'
    where dw.fn_limpiar_documento(bu.documento) is null
    union all
    select 'bronce_usuario', bu.id_usuario, 'Correo invalido', 'DESCARTADO', format('correo: [%s]', bu.correo)
    from dw.bronce_usuario bu
    join dw.bronce_rol br on br.id_rol = bu.id_rol and br.nombre = 'HUESPED'
    where lower(trim(coalesce(bu.correo, ''))) !~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$'
    union all
    select 'bronce_usuario', bu.id_usuario, 'Estado de cuenta fuera de catalogo', 'DESCARTADO', format('estado: %s', bu.estado)
    from dw.bronce_usuario bu
    join dw.bronce_rol br on br.id_rol = bu.id_rol and br.nombre = 'HUESPED'
    where upper(trim(coalesce(bu.estado, ''))) not in ('ACTIVA', 'BLOQUEADA', 'BAJA')
    union all
    select 'bronce_usuario', bu.id_usuario, 'Nombre con espacios o mayusculas irregulares', 'CORREGIDO',
        format('[%s %s] -> [%s %s]', bu.nombres, bu.apellidos, dw.fn_limpiar_texto(bu.nombres), dw.fn_limpiar_texto(bu.apellidos))
    from dw.bronce_usuario bu
    join dw.bronce_rol br on br.id_rol = bu.id_rol and br.nombre = 'HUESPED'
    where bu.nombres <> dw.fn_limpiar_texto(bu.nombres) or bu.apellidos <> dw.fn_limpiar_texto(bu.apellidos)
    union all
    select 'bronce_usuario', bu.id_usuario, 'Telefono vacio', 'CORREGIDO', '-> SIN TELEFONO'
    from dw.bronce_usuario bu
    join dw.bronce_rol br on br.id_rol = bu.id_rol and br.nombre = 'HUESPED'
    where dw.fn_limpiar_telefono(bu.telefono) = 'SIN TELEFONO'
    union all
    select 'bronce_usuario', bu.id_usuario, 'Telefono con formato distinto', 'CORREGIDO',
        format('[%s] -> [%s]', bu.telefono, dw.fn_limpiar_telefono(bu.telefono))
    from dw.bronce_usuario bu
    join dw.bronce_rol br on br.id_rol = bu.id_rol and br.nombre = 'HUESPED'
    where dw.fn_limpiar_telefono(bu.telefono) not in ('SIN TELEFONO', bu.telefono)
    union all
    select 'bronce_usuario', bu.id_usuario, 'Documento con texto adicional', 'CORREGIDO',
        format('[%s] -> [%s]', bu.documento, dw.fn_limpiar_documento(bu.documento))
    from dw.bronce_usuario bu
    join dw.bronce_rol br on br.id_rol = bu.id_rol and br.nombre = 'HUESPED'
    where bu.documento <> dw.fn_limpiar_documento(bu.documento);

    -- deduplicacion por documento (semana 10): row_number() deja la cuenta mas reciente con
    -- numero_fila = 1; las demas se registran como UNIFICADO y sus reservas pasan a la que queda
    with cuentas_numeradas as (
        select
            bu.id_usuario,
            dw.fn_limpiar_documento(bu.documento) as documento,
            row_number() over (
                partition by dw.fn_limpiar_documento(bu.documento)
                order by bu.fecha_registro desc, bu.id_usuario desc
            ) as numero_fila,
            first_value(bu.id_usuario) over (
                partition by dw.fn_limpiar_documento(bu.documento)
                order by bu.fecha_registro desc, bu.id_usuario desc
            ) as id_usuario_vigente
        from dw.bronce_usuario bu
        join dw.bronce_rol br on br.id_rol = bu.id_rol and br.nombre = 'HUESPED'
        where not exists (
            select 1
            from dw.errores_calidad e
            where e.tabla = 'bronce_usuario'
            and e.id_registro = bu.id_usuario
            and e.accion = 'DESCARTADO'
        )
    )
    insert into dw.errores_calidad (tabla, id_registro, problema, accion, datos)
    select
        'bronce_usuario',
        id_usuario,
        'Cuenta duplicada: mismo documento que otra cuenta',
        'UNIFICADO',
        format('documento %s: se conserva la cuenta %s', documento, id_usuario_vigente)
    from cuentas_numeradas
    where numero_fila > 1;

    with cuentas_numeradas as (
        select
            bu.*,
            dw.fn_limpiar_documento(bu.documento) as documento_limpio,
            row_number() over (
                partition by dw.fn_limpiar_documento(bu.documento)
                order by bu.fecha_registro desc, bu.id_usuario desc
            ) as numero_fila,
            count(*) over (partition by dw.fn_limpiar_documento(bu.documento)) as cuentas,
            min(bu.fecha_registro) over (partition by dw.fn_limpiar_documento(bu.documento)) as primer_registro
        from dw.bronce_usuario bu
        join dw.bronce_rol br on br.id_rol = bu.id_rol and br.nombre = 'HUESPED'
        where not exists (
            select 1
            from dw.errores_calidad e
            where e.tabla = 'bronce_usuario'
            and e.id_registro = bu.id_usuario
            and e.accion = 'DESCARTADO'
        )
    )
    insert into dw.plata_huespedes (id_huesped, nombres, apellidos, nombre_completo, documento, correo, telefono,
                                    estado_cuenta, fecha_registro, cuentas_unificadas)
    select
        id_usuario,
        dw.fn_limpiar_texto(nombres),
        dw.fn_limpiar_texto(apellidos),
        dw.fn_limpiar_texto(nombres) || ' ' || dw.fn_limpiar_texto(apellidos),
        documento_limpio,
        lower(trim(correo)),
        dw.fn_limpiar_telefono(telefono),
        upper(trim(estado)),
        primer_registro,
        cuentas
    from cuentas_numeradas
    where numero_fila = 1;
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;
    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Plata', 'OK', 'plata_huespedes', v_registros, v_inicio);
    raise notice ' % filas en plata_huespedes', v_registros;

    -- 4.4 movimientos de billetera (el huesped sale de billetera -> usuario -> documento)
    v_inicio := clock_timestamp();

    insert into dw.errores_calidad (tabla, id_registro, problema, accion, datos)
    select 'bronce_movimiento_billetera', id_movimiento, 'Monto no positivo', 'DESCARTADO', format('monto: %s', monto)
    from dw.bronce_movimiento_billetera
    where monto is null or monto <= 0
    union all
    select 'bronce_movimiento_billetera', id_movimiento, 'Tipo de movimiento fuera de catalogo', 'DESCARTADO', format('tipo: %s', tipo)
    from dw.bronce_movimiento_billetera
    where upper(trim(coalesce(tipo, ''))) not in ('RECARGA', 'PAGO', 'REEMBOLSO', 'RETIRO', 'AJUSTE')
    union all
    select 'bronce_movimiento_billetera', id_movimiento, 'Pago o reembolso sin reserva', 'DESCARTADO', format('tipo: %s', tipo)
    from dw.bronce_movimiento_billetera
    where upper(trim(tipo)) in ('PAGO', 'REEMBOLSO') and id_reserva is null
    union all
    select 'bronce_movimiento_billetera', id_movimiento, 'Fecha del movimiento vacia o futura', 'DESCARTADO', format('fecha_hora: %s', fecha_hora)
    from dw.bronce_movimiento_billetera
    where fecha_hora is null or fecha_hora > localtimestamp
    union all
    select 'bronce_movimiento_billetera', bm.id_movimiento, 'Billetera sin huesped valido', 'DESCARTADO', format('id_billetera: %s', bm.id_billetera)
    from dw.bronce_movimiento_billetera bm
    left join dw.bronce_billetera bb on bb.id_billetera = bm.id_billetera
    left join dw.bronce_usuario bu on bu.id_usuario = bb.id_usuario
    left join dw.plata_huespedes ph on ph.documento = dw.fn_limpiar_documento(bu.documento)
    where ph.id_huesped is null;

    insert into dw.plata_movimientos (id_movimiento, id_huesped, id_reserva, tipo, monto, fecha_hora)
    select
        bm.id_movimiento,
        ph.id_huesped,
        bm.id_reserva,
        upper(trim(bm.tipo)),
        bm.monto,
        bm.fecha_hora
    from dw.bronce_movimiento_billetera bm
    join dw.bronce_billetera bb on bb.id_billetera = bm.id_billetera
    join dw.bronce_usuario bu on bu.id_usuario = bb.id_usuario
    join dw.plata_huespedes ph on ph.documento = dw.fn_limpiar_documento(bu.documento)
    where not exists (
        select 1
        from dw.errores_calidad e
        where e.tabla = 'bronce_movimiento_billetera'
        and e.id_registro = bm.id_movimiento
        and e.accion = 'DESCARTADO'
    );
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;
    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Plata', 'OK', 'plata_movimientos', v_registros, v_inicio);
    raise notice ' % filas en plata_movimientos', v_registros;

    -- 4.5 estancias: no tienen tabla propia en plata, se validan y se unen a su reserva
    insert into dw.errores_calidad (tabla, id_registro, problema, accion, datos)
    select 'bronce_estancia', id_estancia, 'Salida no posterior al ingreso', 'DESCARTADO',
        format('ingreso: %s salida: %s', fecha_hora_ingreso, fecha_hora_salida)
    from dw.bronce_estancia
    where fecha_hora_ingreso is null or fecha_hora_salida <= fecha_hora_ingreso
    union all
    select 'bronce_estancia', be.id_estancia, 'Estancia sin reserva (huerfana)', 'DESCARTADO', format('id_reserva: %s', be.id_reserva)
    from dw.bronce_estancia be
    left join dw.bronce_reserva br on br.id_reserva = be.id_reserva
    where br.id_reserva is null;

    -- 4.6 reservas
    v_inicio := clock_timestamp();

    insert into dw.errores_calidad (tabla, id_registro, problema, accion, datos)
    select 'bronce_reserva', id_reserva, 'Fechas invalidas: la salida no es posterior a la llegada', 'DESCARTADO',
        format('llegada: %s salida: %s', fecha_llegada, fecha_salida)
    from dw.bronce_reserva
    where fecha_llegada is null or fecha_salida is null or fecha_salida <= fecha_llegada
    union all
    select 'bronce_reserva', id_reserva, 'Tarifa o total no positivos', 'DESCARTADO',
        format('tarifa: %s total: %s', tarifa_aplicada, total)
    from dw.bronce_reserva
    where tarifa_aplicada is null or total is null or tarifa_aplicada <= 0 or total <= 0
    union all
    select 'bronce_reserva', id_reserva, 'El total no coincide con tarifa por noches', 'DESCARTADO',
        format('total: %s tarifa: %s noches: %s', total, tarifa_aplicada, fecha_salida - fecha_llegada)
    from dw.bronce_reserva
    where fecha_salida > fecha_llegada
    and total <> tarifa_aplicada * (fecha_salida - fecha_llegada)
    union all
    select 'bronce_reserva', id_reserva, 'Cantidad de personas invalida', 'DESCARTADO', format('personas: %s', cantidad_personas)
    from dw.bronce_reserva
    where cantidad_personas is null or cantidad_personas <= 0
    union all
    select 'bronce_reserva', id_reserva, 'Estado fuera de catalogo', 'DESCARTADO', format('estado: %s', estado)
    from dw.bronce_reserva
    where upper(trim(coalesce(estado, ''))) not in ('CONFIRMADA', 'EN_CURSO', 'FINALIZADA', 'CANCELADA', 'NO_PRESENTADA')
    union all
    select 'bronce_reserva', id_reserva, 'Fecha de registro vacia o futura', 'DESCARTADO', format('fecha_registro: %s', fecha_registro)
    from dw.bronce_reserva
    where fecha_registro is null or fecha_registro > localtimestamp
    union all
    select 'bronce_reserva', br.id_reserva, 'Huesped inexistente o descartado (reserva huerfana)', 'DESCARTADO', format('id_huesped: %s', br.id_huesped)
    from dw.bronce_reserva br
    left join dw.bronce_usuario bu on bu.id_usuario = br.id_huesped
    left join dw.plata_huespedes ph on ph.documento = dw.fn_limpiar_documento(bu.documento)
    where ph.id_huesped is null
    union all
    select 'bronce_reserva', br.id_reserva, 'Habitacion inexistente o descartada', 'DESCARTADO', format('id_habitacion: %s', br.id_habitacion)
    from dw.bronce_reserva br
    left join dw.plata_habitaciones ph on ph.id_habitacion = br.id_habitacion
    where ph.id_habitacion is null;

    -- observaciones: la reserva es valida y pasa a plata, pero le falta algo que deberia tener
    insert into dw.errores_calidad (tabla, id_registro, problema, accion, datos)
    select 'bronce_reserva', br.id_reserva, 'Reserva en curso o finalizada sin estancia registrada', 'OBSERVADO', format('estado: %s', trim(br.estado))
    from dw.bronce_reserva br
    left join dw.bronce_estancia be on be.id_reserva = br.id_reserva
    where upper(trim(br.estado)) in ('EN_CURSO', 'FINALIZADA')
    and be.id_estancia is null
    and not exists (
        select 1
        from dw.errores_calidad e
        where e.tabla = 'bronce_reserva'
        and e.id_registro = br.id_reserva
        and e.accion = 'DESCARTADO'
    )
    union all
    select 'bronce_reserva', br.id_reserva, 'Reserva sin pago registrado', 'OBSERVADO', format('total: %s', br.total)
    from dw.bronce_reserva br
    left join dw.plata_movimientos pm on pm.id_reserva = br.id_reserva and pm.tipo = 'PAGO'
    where pm.id_movimiento is null
    and not exists (
        select 1
        from dw.errores_calidad e
        where e.tabla = 'bronce_reserva'
        and e.id_registro = br.id_reserva
        and e.accion = 'DESCARTADO'
    );

    insert into dw.plata_reservas (id_reserva, id_huesped, id_habitacion, canal, fecha_reserva, fecha_llegada, fecha_salida,
                                   noches, cantidad_personas, tarifa_aplicada, total, estado, monto_pagado,
                                   monto_reembolsado, fecha_hora_ingreso, fecha_hora_salida)
    select
        br.id_reserva,
        ph.id_huesped,
        br.id_habitacion,
        -- canal: lo registro el propio huesped o lo hizo recepcion
        case when br.id_registrado_por = br.id_huesped then 'AUTOSERVICIO' else 'RECEPCION' end,
        br.fecha_registro::date,
        br.fecha_llegada,
        br.fecha_salida,
        br.fecha_salida - br.fecha_llegada,
        br.cantidad_personas,
        br.tarifa_aplicada,
        br.total,
        upper(trim(br.estado)),
        coalesce(mv.pagado, 0),
        coalesce(mv.reembolsado, 0),
        be.fecha_hora_ingreso,
        be.fecha_hora_salida
    from dw.bronce_reserva br
    join dw.bronce_usuario bu on bu.id_usuario = br.id_huesped
    join dw.plata_huespedes ph on ph.documento = dw.fn_limpiar_documento(bu.documento)
    left join dw.bronce_estancia be on be.id_reserva = br.id_reserva
        and not exists (
            select 1
            from dw.errores_calidad e
            where e.tabla = 'bronce_estancia'
            and e.id_registro = be.id_estancia
            and e.accion = 'DESCARTADO'
        )
    left join (
        select
            id_reserva,
            sum(monto) filter (where tipo = 'PAGO') as pagado,
            sum(monto) filter (where tipo = 'REEMBOLSO') as reembolsado
        from dw.plata_movimientos
        where id_reserva is not null
        group by id_reserva
    ) mv on mv.id_reserva = br.id_reserva
    where not exists (
        select 1
        from dw.errores_calidad e
        where e.tabla = 'bronce_reserva'
        and e.id_registro = br.id_reserva
        and e.accion = 'DESCARTADO'
    );
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;
    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Plata', 'OK', 'plata_reservas', v_registros, v_inicio);
    raise notice ' % filas en plata_reservas', v_registros;

    -- 4.7 mantenimientos (ya con el nombre del tipo)
    v_inicio := clock_timestamp();

    insert into dw.errores_calidad (tabla, id_registro, problema, accion, datos)
    select 'bronce_mantenimiento', id_mantenimiento, 'Fechas invalidas: el fin es anterior al inicio', 'DESCARTADO',
        format('inicio: %s fin: %s', fecha_inicio, fecha_fin)
    from dw.bronce_mantenimiento
    where fecha_inicio is null or fecha_fin is null or fecha_fin < fecha_inicio
    union all
    select 'bronce_mantenimiento', bm.id_mantenimiento, 'Habitacion inexistente o descartada', 'DESCARTADO', format('id_habitacion: %s', bm.id_habitacion)
    from dw.bronce_mantenimiento bm
    left join dw.plata_habitaciones ph on ph.id_habitacion = bm.id_habitacion
    where ph.id_habitacion is null
    union all
    select 'bronce_mantenimiento', bm.id_mantenimiento, 'Tipo de mantenimiento inexistente', 'DESCARTADO', format('id_tipo_mantenimiento: %s', bm.id_tipo_mantenimiento)
    from dw.bronce_mantenimiento bm
    left join dw.bronce_tipo_mantenimiento bt on bt.id_tipo_mantenimiento = bm.id_tipo_mantenimiento
    where bt.id_tipo_mantenimiento is null;

    insert into dw.plata_mantenimientos (id_mantenimiento, id_habitacion, tipo_mantenimiento, fecha_inicio, fecha_fin, dias, observacion)
    select
        bm.id_mantenimiento,
        bm.id_habitacion,
        upper(trim(bt.nombre)),
        bm.fecha_inicio,
        bm.fecha_fin,
        bm.fecha_fin - bm.fecha_inicio + 1,
        coalesce(nullif(trim(bm.observacion), ''), 'SIN OBSERVACION')
    from dw.bronce_mantenimiento bm
    join dw.bronce_tipo_mantenimiento bt on bt.id_tipo_mantenimiento = bm.id_tipo_mantenimiento
    where not exists (
        select 1
        from dw.errores_calidad e
        where e.tabla = 'bronce_mantenimiento'
        and e.id_registro = bm.id_mantenimiento
        and e.accion = 'DESCARTADO'
    );
    get diagnostics v_registros = row_count;
    v_total := v_total + v_registros;
    insert into dw.log_etl (paso, estado, mensaje, registros_procesados, inicio)
    values ('Carga Plata', 'OK', 'plata_mantenimientos', v_registros, v_inicio);
    raise notice ' % filas en plata_mantenimientos', v_registros;

    -- 4.8 metricas de calidad: % de registros validos por tabla de origen
    insert into dw.log_calidad (tabla, registros_totales, registros_validos, registros_invalidos, porcentaje_calidad)
    select
        t.tabla,
        t.totales,
        t.totales - coalesce(d.descartados, 0),
        coalesce(d.descartados, 0),
        case when t.totales > 0 then round((t.totales - coalesce(d.descartados, 0)) * 100.0 / t.totales, 2) else 0 end
    from (
        select 'bronce_tipo_habitacion' as tabla, count(*)::integer as totales from dw.bronce_tipo_habitacion
        union all select 'bronce_habitacion', count(*) from dw.bronce_habitacion
        union all select 'bronce_usuario', count(*) from dw.bronce_usuario bu join dw.bronce_rol br on br.id_rol = bu.id_rol and br.nombre = 'HUESPED'
        union all select 'bronce_movimiento_billetera', count(*) from dw.bronce_movimiento_billetera
        union all select 'bronce_estancia', count(*) from dw.bronce_estancia
        union all select 'bronce_reserva', count(*) from dw.bronce_reserva
        union all select 'bronce_mantenimiento', count(*) from dw.bronce_mantenimiento
    ) t
    left join (
        select
            tabla,
            count(distinct id_registro)::integer as descartados
        from dw.errores_calidad
        where accion = 'DESCARTADO'
        group by tabla
    ) d on d.tabla = t.tabla;

    select count(*) into v_problemas from dw.errores_calidad;

    for r in
        select
            tabla,
            registros_validos,
            registros_totales,
            porcentaje_calidad
        from dw.log_calidad
        where fecha_ejecucion = current_timestamp
        order by id_log
    loop
        raise notice ' calidad %: % validos de % (% %%)', r.tabla, r.registros_validos, r.registros_totales, r.porcentaje_calidad;
    end loop;

    raise notice 'CARGA PLATA COMPLETADA: % filas en 6 tablas, % problemas de calidad registrados', v_total, v_problemas;
end;
$$;

-- prueba de la capa
call dw.etl_cargar_plata();

-- problemas encontrados en los datos reales del OLTP
select
    tabla,
    problema,
    accion,
    count(*) as cantidad
from dw.errores_calidad
group by tabla, problema, accion
order by tabla, accion, problema;

-- reporte de calidad: % de registros validos por tabla
select
    tabla,
    registros_totales,
    registros_validos,
    registros_invalidos,
    porcentaje_calidad
from dw.log_calidad
where fecha_ejecucion = (select max(fecha_ejecucion) from dw.log_calidad)
order by id_log;
