-- Proyecto final Base de Datos II (SIS-221) - Hotel
-- Fase 1: modelo transaccional
-- Integrantes: Anton Jimenez, Kael Lopez, Jhon Huayhua
-- Ejecutar sobre la base: create database hotel_db;

create extension if not exists btree_gist;
create extension if not exists pgcrypto;

create table rol (
    id_rol serial primary key,
    nombre varchar(20) not null unique,
    constraint ck_rol_nombre check (nombre in ('HUESPED', 'RECEPCIONISTA', 'ADMINISTRADOR'))
);

create table usuario (
    id_usuario serial primary key,
    id_rol integer not null references rol(id_rol),
    nombres varchar(80) not null,
    apellidos varchar(80) not null,
    documento varchar(20) not null unique,
    correo varchar(120) not null unique,
    telefono varchar(20),
    contrasena_hash text not null,
    estado varchar(12) not null default 'ACTIVA',
    intentos_fallidos smallint not null default 0,
    fecha_registro timestamp not null default current_timestamp,
    constraint ck_usuario_correo check (correo ~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$'),
    constraint ck_usuario_estado check (estado in ('ACTIVA', 'BLOQUEADA', 'BAJA')),
    constraint ck_usuario_intentos check (intentos_fallidos between 0 and 5)
);

create table registro_acceso (
    id_acceso serial primary key,
    id_usuario integer not null references usuario(id_usuario),
    fecha_hora timestamp not null default current_timestamp,
    exitoso boolean not null
);

create table billetera (
    id_billetera serial primary key,
    id_usuario integer not null unique references usuario(id_usuario),
    saldo numeric(10,2) not null default 0,
    fecha_creacion timestamp not null default current_timestamp,
    constraint ck_billetera_saldo check (saldo >= 0)
);

create table tipo_habitacion (
    id_tipo serial primary key,
    nombre varchar(40) not null unique,
    capacidad smallint not null,
    tarifa_noche numeric(10,2) not null,
    descripcion text,
    constraint ck_tipo_capacidad check (capacidad between 1 and 6),
    constraint ck_tipo_tarifa check (tarifa_noche > 0)
);

create table habitacion (
    id_habitacion serial primary key,
    numero varchar(5) not null unique,
    piso smallint not null,
    id_tipo integer not null references tipo_habitacion(id_tipo),
    estado varchar(20) not null default 'DISPONIBLE',
    constraint ck_habitacion_piso check (piso >= 1),
    constraint ck_habitacion_estado check (estado in ('DISPONIBLE', 'OCUPADA', 'EN_LIMPIEZA', 'MANTENIMIENTO', 'FUERA_DE_SERVICIO'))
);

create table historial_estado_habitacion (
    id_historial serial primary key,
    id_habitacion integer not null references habitacion(id_habitacion),
    id_usuario integer not null references usuario(id_usuario),
    estado_anterior varchar(20) not null,
    estado_nuevo varchar(20) not null,
    fecha_hora timestamp not null default current_timestamp,
    constraint ck_historial_cambio check (estado_anterior <> estado_nuevo)
);

create table reserva (
    id_reserva serial primary key,
    id_huesped integer not null references usuario(id_usuario),
    id_habitacion integer not null references habitacion(id_habitacion),
    id_registrado_por integer not null references usuario(id_usuario),
    fecha_llegada date not null,
    fecha_salida date not null,
    cantidad_personas smallint not null,
    tarifa_aplicada numeric(10,2) not null,
    total numeric(10,2) not null,
    estado varchar(15) not null default 'CONFIRMADA',
    fecha_registro timestamp not null default current_timestamp,
    constraint ck_reserva_fechas check (fecha_salida > fecha_llegada),
    constraint ck_reserva_noches check (fecha_salida - fecha_llegada <= 30),
    constraint ck_reserva_personas check (cantidad_personas > 0),
    constraint ck_reserva_total check (total = tarifa_aplicada * (fecha_salida - fecha_llegada)),
    constraint ck_reserva_estado check (estado in ('CONFIRMADA', 'EN_CURSO', 'FINALIZADA', 'CANCELADA', 'NO_PRESENTADA')),
    constraint ex_reserva_sin_superposicion exclude using gist (
        id_habitacion with =,
        daterange(fecha_llegada, fecha_salida, '[)') with &&
    ) where (estado in ('CONFIRMADA', 'EN_CURSO'))
);

create table movimiento_billetera (
    id_movimiento serial primary key,
    id_billetera integer not null references billetera(id_billetera),
    id_reserva integer references reserva(id_reserva),
    id_responsable integer not null references usuario(id_usuario),
    tipo varchar(10) not null,
    monto numeric(10,2) not null,
    fecha_hora timestamp not null default current_timestamp,
    detalle varchar(200),
    constraint ck_movimiento_tipo check (tipo in ('RECARGA', 'PAGO', 'REEMBOLSO', 'RETIRO', 'AJUSTE')),
    constraint ck_movimiento_monto check (monto > 0),
    constraint ck_movimiento_reserva check ((tipo in ('PAGO', 'REEMBOLSO')) = (id_reserva is not null))
);

create unique index uq_un_pago_por_reserva on movimiento_billetera(id_reserva) where tipo = 'PAGO';
create unique index uq_un_reembolso_por_reserva on movimiento_billetera(id_reserva) where tipo = 'REEMBOLSO';

create table estancia (
    id_estancia serial primary key,
    id_reserva integer not null unique references reserva(id_reserva),
    id_habitacion integer not null references habitacion(id_habitacion),
    id_recepcionista_ingreso integer not null references usuario(id_usuario),
    fecha_hora_ingreso timestamp not null,
    id_recepcionista_salida integer references usuario(id_usuario),
    fecha_hora_salida timestamp,
    constraint ck_estancia_salida check (fecha_hora_salida is null or fecha_hora_salida > fecha_hora_ingreso),
    constraint ck_estancia_responsable_salida check ((fecha_hora_salida is null) = (id_recepcionista_salida is null))
);

create unique index uq_una_estancia_en_curso on estancia(id_habitacion) where fecha_hora_salida is null;

create table tipo_mantenimiento (
    id_tipo_mantenimiento serial primary key,
    nombre varchar(40) not null unique,
    descripcion text,
    duracion_estimada_dias smallint not null,
    constraint ck_tipo_mantenimiento_duracion check (duracion_estimada_dias between 1 and 30)
);

create table mantenimiento (
    id_mantenimiento serial primary key,
    id_habitacion integer not null references habitacion(id_habitacion),
    id_tipo_mantenimiento integer not null references tipo_mantenimiento(id_tipo_mantenimiento),
    id_administrador integer not null references usuario(id_usuario),
    fecha_inicio date not null,
    fecha_fin date not null,
    observacion varchar(200),
    constraint ck_mantenimiento_fechas check (fecha_fin >= fecha_inicio),
    constraint ex_mantenimiento_sin_superposicion exclude using gist (
        id_habitacion with =,
        id_tipo_mantenimiento with =,
        daterange(fecha_inicio, fecha_fin, '[]') with &&
    )
);

create index idx_usuario_rol on usuario(id_rol);
create index idx_acceso_usuario on registro_acceso(id_usuario);
create index idx_habitacion_tipo on habitacion(id_tipo);
create index idx_reserva_huesped on reserva(id_huesped);
create index idx_reserva_fechas on reserva(fecha_llegada, fecha_salida);
create index idx_movimiento_billetera on movimiento_billetera(id_billetera);
create index idx_historial_habitacion on historial_estado_habitacion(id_habitacion);
