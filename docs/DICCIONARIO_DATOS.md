# Diccionario de datos

Generado con `npm run diccionario` (06_app) leyendo las bases reales el 2026-11-24 12:32. Los comentarios de PostgreSQL vienen de `05_nosql/24_diccionario_datos.sql` y se ven también en pgAdmin (Propiedades → Comentario).

| Dónde | Qué guarda |
|---|---|
| **PostgreSQL · `hotel_db`** | Sistema de registro: cuentas, billetera, reservas, estancias, estados de habitación, mantenimiento, personal y tareas. Reglas de negocio en procedimientos y triggers. |
| **MongoDB · `hotel_nosql`** | Texto libre y datos de forma variable: reseñas, mensajes (`conversaciones`), detalle de incidencias, eventos de uso y fotos (GridFS). |
| **PostgreSQL · `hotel_dw`** | Data warehouse (bronce → plata → oro). Ver `04_data_warehouse/README.md`. |

## PostgreSQL · hotel_db

| Tabla | Descripción |
|---|---|
| [`billetera`](#billetera) | Saldo interno de cada huesped: con el se pagan las reservas |
| [`empleado`](#empleado) | Personal de piso sin acceso a la app: limpieza, mantenimiento y conserjes; lo registra el administrador |
| [`estancia`](#estancia) | Ingreso y salida reales de una reserva (check-in / check-out) |
| [`habitacion`](#habitacion) | Habitaciones fisicas del hotel |
| [`historial_estado_habitacion`](#historial_estado_habitacion) | Cada cambio de estado de una habitacion (lo llena trg_habitacion_historial; inmutable) |
| [`incidencia`](#incidencia) | Puente con MongoDB: la incidencia existe aqui para las FK y su detalle (texto, fotos, comentarios) vive en hotel_nosql.incidencias |
| [`mantenimiento`](#mantenimiento) | Mantenimientos programados; bloquean la habitacion y no se cruzan con reservas activas (RN-40) |
| [`movimiento_billetera`](#movimiento_billetera) | Libro de movimientos de la billetera (inmutable: trigger trg_movimiento_inmutable) |
| [`registro_acceso`](#registro_acceso) | Bitacora de inicios de sesion (solo insercion) |
| [`reserva`](#reserva) | Reservas pagadas con la billetera; una habitacion no tiene dos reservas activas que se crucen (exclusion gist) |
| [`rol`](#rol) | Roles de la aplicacion: HUESPED, RECEPCIONISTA, ADMINISTRADOR |
| [`tarea`](#tarea) | Trabajo asignado a un empleado en una habitacion con plazo en minutos (limpieza 30 min, 2 h...) |
| [`tipo_habitacion`](#tipo_habitacion) | Catalogo de tipos: SIMPLE, DOBLE, MATRIMONIAL, SUITE |
| [`tipo_mantenimiento`](#tipo_mantenimiento) | Catalogo de mantenimientos (pintura, plomeria...) con su duracion estimada |
| [`usuario`](#usuario) | Cuentas de huespedes y del personal con acceso a la app |

### billetera

Saldo interno de cada huesped: con el se pagan las reservas

| Columna | Tipo | Nulo | Clave | Por defecto | Descripción |
|---|---|:-:|---|---|---|
| `id_billetera` | integer | no | PK | `nextval('billetera_id_billetera_seq'::regclass)` | Identificador de la billetera |
| `id_usuario` | integer | no | FK → `usuario.id_usuario` · único |  | Dueno de la billetera (FK usuario, una por cuenta) |
| `saldo` | numeric(10,2) | no |  | `0` | Saldo en Bs; nunca negativo; igual a la suma de sus movimientos (fn_conciliar_billetera) |
| `fecha_creacion` | timestamp | no |  | `CURRENT_TIMESTAMP` | Fecha de apertura |

**Reglas:**
- `ck_billetera_saldo`: `CHECK (saldo >= (0))`

### empleado

Personal de piso sin acceso a la app: limpieza, mantenimiento y conserjes; lo registra el administrador

| Columna | Tipo | Nulo | Clave | Por defecto | Descripción |
|---|---|:-:|---|---|---|
| `id_empleado` | integer | no | PK | `nextval('empleado_id_empleado_seq'::regclass)` | Identificador del empleado |
| `nombres` | varchar(60) | no |  |  | Nombres |
| `apellidos` | varchar(60) | no |  |  | Apellidos |
| `documento` | varchar(20) | no | único |  | CI (unico) |
| `telefono` | varchar(20) | sí |  |  | Telefono |
| `cargo` | varchar(20) | no |  |  | LIMPIEZA, MANTENIMIENTO o CONSERJE; define que tareas puede recibir |
| `turno` | varchar(10) | no |  | `'MANANA'::character varying` | MANANA, TARDE o NOCHE |
| `estado` | varchar(10) | no |  | `'ACTIVO'::character varying` | ACTIVO o INACTIVO (baja logica, conserva su historial) |
| `fecha_ingreso` | date | no |  |  | Fecha de alta en el hotel |
| `id_registrado_por` | integer | no | FK → `usuario.id_usuario` |  | Administrador que lo registro (FK usuario) |

**Reglas:**
- `ck_empleado_cargo`: `CHECK ((cargo) = ANY (ARRAY['LIMPIEZA', 'MANTENIMIENTO', 'CONSERJE']))`
- `ck_empleado_estado`: `CHECK ((estado) = ANY (ARRAY['ACTIVO', 'INACTIVO']))`
- `ck_empleado_turno`: `CHECK ((turno) = ANY (ARRAY['MANANA', 'TARDE', 'NOCHE']))`

### estancia

Ingreso y salida reales de una reserva (check-in / check-out)

| Columna | Tipo | Nulo | Clave | Por defecto | Descripción |
|---|---|:-:|---|---|---|
| `id_estancia` | integer | no | PK | `nextval('estancia_id_estancia_seq'::regclass)` | Identificador de la estancia |
| `id_reserva` | integer | no | FK → `reserva.id_reserva` · único |  | Reserva (FK reserva, una estancia por reserva) |
| `id_habitacion` | integer | no | FK → `habitacion.id_habitacion` |  | Habitacion ocupada (FK habitacion) |
| `id_recepcionista_ingreso` | integer | no | FK → `usuario.id_usuario` |  | Recepcionista que registro el ingreso (FK usuario) |
| `fecha_hora_ingreso` | timestamp | no |  |  | Hora real del ingreso |
| `id_recepcionista_salida` | integer | sí | FK → `usuario.id_usuario` |  | Recepcionista que registro la salida (FK usuario) |
| `fecha_hora_salida` | timestamp | sí |  |  | Hora real de la salida; null mientras el huesped sigue adentro |

**Reglas:**
- `ck_estancia_responsable_salida`: `CHECK ((fecha_hora_salida IS NULL) = (id_recepcionista_salida IS NULL))`
- `ck_estancia_salida`: `CHECK ((fecha_hora_salida IS NULL) OR (fecha_hora_salida > fecha_hora_ingreso))`

### habitacion

Habitaciones fisicas del hotel

| Columna | Tipo | Nulo | Clave | Por defecto | Descripción |
|---|---|:-:|---|---|---|
| `id_habitacion` | integer | no | PK | `nextval('habitacion_id_habitacion_seq'::regclass)` | Identificador de la habitacion |
| `numero` | varchar(5) | no | único |  | Numero visible (ej. 204); el ultimo digito indica la orientacion en la app |
| `piso` | smallint | no |  |  | Piso (1 o mas) |
| `id_tipo` | integer | no | FK → `tipo_habitacion.id_tipo` |  | Tipo de habitacion (FK tipo_habitacion) |
| `estado` | varchar(20) | no |  | `'DISPONIBLE'::character varying` | DISPONIBLE, OCUPADA, EN_LIMPIEZA, MANTENIMIENTO o FUERA_DE_SERVICIO; las transiciones las valida trg_habitacion_validar_transicion |

**Reglas:**
- `ck_habitacion_estado`: `CHECK ((estado) = ANY (ARRAY['DISPONIBLE', 'OCUPADA', 'EN_LIMPIEZA', 'MANTENIMIENTO', 'FUERA_DE_SERVICIO']))`
- `ck_habitacion_piso`: `CHECK (piso >= 1)`

**Triggers:** `trg_habitacion_historial` → `fn_trg_habitacion_historial`, `trg_habitacion_validar_transicion` → `fn_trg_habitacion_validar_transicion`, `trg_tarea_cerrar_por_estado` → `fn_trg_tarea_cerrar_por_estado`

### historial_estado_habitacion

Cada cambio de estado de una habitacion (lo llena trg_habitacion_historial; inmutable)

| Columna | Tipo | Nulo | Clave | Por defecto | Descripción |
|---|---|:-:|---|---|---|
| `id_historial` | integer | no | PK | `nextval('historial_estado_habitacion_id_historial_seq'::regc` | Identificador del cambio |
| `id_habitacion` | integer | no | FK → `habitacion.id_habitacion` |  | Habitacion (FK habitacion) |
| `id_usuario` | integer | no | FK → `usuario.id_usuario` |  | Quien provoco el cambio (FK usuario, via fn_set_usuario_actual) |
| `estado_anterior` | varchar(20) | no |  |  | Estado antes del cambio |
| `estado_nuevo` | varchar(20) | no |  |  | Estado despues del cambio |
| `fecha_hora` | timestamp | no |  | `CURRENT_TIMESTAMP` | Momento del cambio |

**Reglas:**
- `ck_historial_cambio`: `CHECK ((estado_anterior) <> (estado_nuevo))`

**Triggers:** `trg_historial_inmutable` → `fn_trg_solo_insercion`

### incidencia

Puente con MongoDB: la incidencia existe aqui para las FK y su detalle (texto, fotos, comentarios) vive en hotel_nosql.incidencias

| Columna | Tipo | Nulo | Clave | Por defecto | Descripción |
|---|---|:-:|---|---|---|
| `id_incidencia` | integer | no | PK | `nextval('incidencia_id_incidencia_seq'::regclass)` | Identificador relacional |
| `id_habitacion` | integer | no | FK → `habitacion.id_habitacion` |  | Habitacion afectada (FK habitacion) |
| `id_reportado_por` | integer | no | FK → `usuario.id_usuario` |  | Quien la reporto (FK usuario) |
| `id_documento` | char(24) | no | único |  | _id (ObjectId hex de 24 caracteres) del documento en la coleccion incidencias de MongoDB |
| `fecha_hora` | timestamp | no |  | `CURRENT_TIMESTAMP` | Momento del reporte |
| `id_mantenimiento` | integer | sí | FK → `mantenimiento.id_mantenimiento` · único |  | Mantenimiento que la atiende (FK mantenimiento, sp_atender_incidencia) |

**Reglas:**
- `ck_incidencia_documento`: `CHECK (id_documento ~ '^[0-9a-f]{24}$')`

### mantenimiento

Mantenimientos programados; bloquean la habitacion y no se cruzan con reservas activas (RN-40)

| Columna | Tipo | Nulo | Clave | Por defecto | Descripción |
|---|---|:-:|---|---|---|
| `id_mantenimiento` | integer | no | PK | `nextval('mantenimiento_id_mantenimiento_seq'::regclass)` | Identificador del mantenimiento |
| `id_habitacion` | integer | no | FK → `habitacion.id_habitacion` |  | Habitacion (FK habitacion) |
| `id_tipo_mantenimiento` | integer | no | FK → `tipo_mantenimiento.id_tipo_mantenimiento` |  | Tipo (FK tipo_mantenimiento) |
| `id_administrador` | integer | no | FK → `usuario.id_usuario` |  | Administrador que lo programo (FK usuario) |
| `fecha_inicio` | date | no |  |  | Primer dia |
| `fecha_fin` | date | no |  |  | Ultimo dia (se acorta si se finaliza antes) |
| `observacion` | varchar(200) | sí |  |  | Nota libre |

**Reglas:**
- `ck_mantenimiento_fechas`: `CHECK (fecha_fin >= fecha_inicio)`
- `ex_mantenimiento_sin_superposicion`: `EXCLUDE USING gist (id_habitacion WITH =, id_tipo_mantenimiento WITH =, daterange(fecha_inicio, fecha_fin, '[]') WITH &&)`

### movimiento_billetera

Libro de movimientos de la billetera (inmutable: trigger trg_movimiento_inmutable)

| Columna | Tipo | Nulo | Clave | Por defecto | Descripción |
|---|---|:-:|---|---|---|
| `id_movimiento` | integer | no | PK | `nextval('movimiento_billetera_id_movimiento_seq'::regclass)` | Identificador del movimiento |
| `id_billetera` | integer | no | FK → `billetera.id_billetera` |  | Billetera afectada (FK billetera) |
| `id_reserva` | integer | sí | FK → `reserva.id_reserva` |  | Reserva asociada; obligatoria solo en PAGO y REEMBOLSO |
| `id_responsable` | integer | no | FK → `usuario.id_usuario` |  | Quien hizo el movimiento: el huesped desde la app o un recepcionista (FK usuario) |
| `tipo` | varchar(10) | no |  |  | RECARGA, PAGO, REEMBOLSO, RETIRO o AJUSTE |
| `monto` | numeric(10,2) | no |  |  | Monto en Bs, siempre positivo; el signo lo da el tipo |
| `fecha_hora` | timestamp | no |  | `CURRENT_TIMESTAMP` | Momento del movimiento |
| `detalle` | varchar(200) | sí |  |  | Texto libre (ej. motivo del ajuste) |

**Reglas:**
- `ck_movimiento_monto`: `CHECK (monto > (0))`
- `ck_movimiento_reserva`: `CHECK ((tipo) = ANY (ARRAY['PAGO', 'REEMBOLSO'])) = (id_reserva IS NOT NULL))`
- `ck_movimiento_tipo`: `CHECK ((tipo) = ANY (ARRAY['RECARGA', 'PAGO', 'REEMBOLSO', 'RETIRO', 'AJUSTE']))`

**Triggers:** `trg_movimiento_inmutable` → `fn_trg_solo_insercion`

### registro_acceso

Bitacora de inicios de sesion (solo insercion)

| Columna | Tipo | Nulo | Clave | Por defecto | Descripción |
|---|---|:-:|---|---|---|
| `id_acceso` | integer | no | PK | `nextval('registro_acceso_id_acceso_seq'::regclass)` | Identificador del intento |
| `id_usuario` | integer | no | FK → `usuario.id_usuario` |  | Cuenta que intento entrar (FK usuario) |
| `fecha_hora` | timestamp | no |  | `CURRENT_TIMESTAMP` | Momento del intento |
| `exitoso` | boolean | no |  |  | true si la contrasena fue correcta |

### reserva

Reservas pagadas con la billetera; una habitacion no tiene dos reservas activas que se crucen (exclusion gist)

| Columna | Tipo | Nulo | Clave | Por defecto | Descripción |
|---|---|:-:|---|---|---|
| `id_reserva` | integer | no | PK | `nextval('reserva_id_reserva_seq'::regclass)` | Identificador de la reserva |
| `id_huesped` | integer | no | FK → `usuario.id_usuario` |  | Huesped que se aloja (FK usuario) |
| `id_habitacion` | integer | no | FK → `habitacion.id_habitacion` |  | Habitacion asignada (FK habitacion) |
| `id_registrado_por` | integer | no | FK → `usuario.id_usuario` |  | Quien la registro: el huesped (canal web) o un recepcionista (FK usuario) |
| `fecha_llegada` | date | no |  |  | Dia de llegada (ingreso desde las 14:00) |
| `fecha_salida` | date | no |  |  | Dia de salida (hasta las 12:00); maximo 30 noches |
| `cantidad_personas` | smallint | no |  |  | Personas; no supera la capacidad del tipo |
| `tarifa_aplicada` | numeric(10,2) | no |  |  | Tarifa por noche congelada al reservar |
| `total` | numeric(10,2) | no |  |  | tarifa_aplicada x noches (check ck_reserva_total) |
| `estado` | varchar(15) | no |  | `'CONFIRMADA'::character varying` | CONFIRMADA, EN_CURSO, FINALIZADA, CANCELADA o NO_PRESENTADA; transiciones en trg_reserva_transicion |
| `fecha_registro` | timestamp | no |  | `CURRENT_TIMESTAMP` | Momento en que se hizo la reserva |

**Reglas:**
- `ck_reserva_estado`: `CHECK ((estado) = ANY (ARRAY['CONFIRMADA', 'EN_CURSO', 'FINALIZADA', 'CANCELADA', 'NO_PRESENTADA']))`
- `ck_reserva_fechas`: `CHECK (fecha_salida > fecha_llegada)`
- `ck_reserva_noches`: `CHECK ((fecha_salida - fecha_llegada) <= 30)`
- `ck_reserva_personas`: `CHECK (cantidad_personas > 0)`
- `ck_reserva_total`: `CHECK (total = (tarifa_aplicada * (fecha_salida - fecha_llegada)))`
- `ex_reserva_sin_superposicion`: `EXCLUDE USING gist (id_habitacion WITH =, daterange(fecha_llegada, fecha_salida, '[)') WITH &&) WHERE ((estado) = ANY (ARRAY['CONFIRMADA', 'EN_CURSO']))`

**Triggers:** `trg_reserva_transicion` → `fn_trg_reserva_transicion`, `trg_reserva_validar_insert` → `fn_trg_reserva_validar_insert`

### rol

Roles de la aplicacion: HUESPED, RECEPCIONISTA, ADMINISTRADOR

| Columna | Tipo | Nulo | Clave | Por defecto | Descripción |
|---|---|:-:|---|---|---|
| `id_rol` | integer | no | PK | `nextval('rol_id_rol_seq'::regclass)` | Identificador del rol |
| `nombre` | varchar(20) | no | único |  | HUESPED, RECEPCIONISTA o ADMINISTRADOR (unico) |

**Reglas:**
- `ck_rol_nombre`: `CHECK ((nombre) = ANY (ARRAY['HUESPED', 'RECEPCIONISTA', 'ADMINISTRADOR']))`

### tarea

Trabajo asignado a un empleado en una habitacion con plazo en minutos (limpieza 30 min, 2 h...)

| Columna | Tipo | Nulo | Clave | Por defecto | Descripción |
|---|---|:-:|---|---|---|
| `id_tarea` | integer | no | PK | `nextval('tarea_id_tarea_seq'::regclass)` | Identificador de la tarea |
| `id_empleado` | integer | no | FK → `empleado.id_empleado` |  | Empleado asignado (FK empleado); uno con una sola tarea abierta a la vez |
| `id_habitacion` | integer | no | FK → `habitacion.id_habitacion` |  | Habitacion donde se trabaja (FK habitacion) |
| `tipo` | varchar(20) | no |  |  | LIMPIEZA, MANTENIMIENTO o CONSERJERIA; debe coincidir con el cargo (fn_cargo_de_tarea) |
| `descripcion` | varchar(200) | sí |  |  | Detalle (ej. subir dos maletas) |
| `id_mantenimiento` | integer | sí | FK → `mantenimiento.id_mantenimiento` |  | Mantenimiento del dia al que pertenece (FK mantenimiento), solo en MANTENIMIENTO |
| `id_asignado_por` | integer | no | FK → `usuario.id_usuario` |  | Recepcionista o administrador que la asigno (FK usuario) |
| `fecha_asignacion` | timestamp | no |  |  | Momento de la asignacion (fn_ahora) |
| `minutos_plazo` | smallint | no |  |  | Tiempo que tiene para terminar (10 a 10080 minutos) |
| `fecha_limite` | timestamp | sí |  | `calculada: (fecha_asignacion + ((minutos_plazo)::double prec` | Columna calculada: fecha_asignacion + minutos_plazo |
| `fecha_fin` | timestamp | sí |  |  | Momento de cierre; null mientras esta PENDIENTE |
| `estado` | varchar(12) | no |  | `'PENDIENTE'::character varying` | PENDIENTE, TERMINADA o CANCELADA; terminar una limpieza deja la habitacion DISPONIBLE |

**Reglas:**
- `ck_tarea_estado`: `CHECK ((estado) = ANY (ARRAY['PENDIENTE', 'TERMINADA', 'CANCELADA']))`
- `ck_tarea_fin`: `CHECK (((estado) = 'PENDIENTE') = (fecha_fin IS NULL) AND (fecha_fin IS NULL) OR (fecha_fin >= fecha_asignacion))`
- `ck_tarea_plazo`: `CHECK ((minutos_plazo >= 10) AND (minutos_plazo <= 10080))`
- `ck_tarea_tipo`: `CHECK ((tipo) = ANY (ARRAY['LIMPIEZA', 'MANTENIMIENTO', 'CONSERJERIA']))`

### tipo_habitacion

Catalogo de tipos: SIMPLE, DOBLE, MATRIMONIAL, SUITE

| Columna | Tipo | Nulo | Clave | Por defecto | Descripción |
|---|---|:-:|---|---|---|
| `id_tipo` | integer | no | PK | `nextval('tipo_habitacion_id_tipo_seq'::regclass)` | Identificador del tipo |
| `nombre` | varchar(40) | no | único |  | Nombre del tipo (unico) |
| `capacidad` | smallint | no |  |  | Personas maximas (1 a 6) |
| `tarifa_noche` | numeric(10,2) | no |  |  | Tarifa vigente por noche en Bs |
| `descripcion` | text | sí |  |  | Descripcion comercial |

**Reglas:**
- `ck_tipo_capacidad`: `CHECK ((capacidad >= 1) AND (capacidad <= 6))`
- `ck_tipo_tarifa`: `CHECK (tarifa_noche > (0))`

### tipo_mantenimiento

Catalogo de mantenimientos (pintura, plomeria...) con su duracion estimada

| Columna | Tipo | Nulo | Clave | Por defecto | Descripción |
|---|---|:-:|---|---|---|
| `id_tipo_mantenimiento` | integer | no | PK | `nextval('tipo_mantenimiento_id_tipo_mantenimiento_seq'::regc` | Identificador del tipo |
| `nombre` | varchar(40) | no | único |  | Nombre (unico) |
| `descripcion` | text | sí |  |  | Que incluye |
| `duracion_estimada_dias` | smallint | no |  |  | Dias estimados (1 a 30) |

**Reglas:**
- `ck_tipo_mantenimiento_duracion`: `CHECK ((duracion_estimada_dias >= 1) AND (duracion_estimada_dias <= 30))`

### usuario

Cuentas de huespedes y del personal con acceso a la app

| Columna | Tipo | Nulo | Clave | Por defecto | Descripción |
|---|---|:-:|---|---|---|
| `id_usuario` | integer | no | PK | `nextval('usuario_id_usuario_seq'::regclass)` | Identificador de la cuenta |
| `id_rol` | integer | no | FK → `rol.id_rol` |  | Rol de la cuenta (FK rol) |
| `nombres` | varchar(80) | no |  |  | Nombres |
| `apellidos` | varchar(80) | no |  |  | Apellidos |
| `documento` | varchar(20) | no | único |  | CI o pasaporte (unico); se pide en el ingreso |
| `correo` | varchar(120) | no | único |  | Correo de inicio de sesion (unico, minusculas) |
| `telefono` | varchar(20) | sí |  |  | Telefono de contacto |
| `contrasena_hash` | text | no |  |  | Hash bcrypt de la contrasena (pgcrypto crypt/gen_salt); nunca texto plano |
| `estado` | varchar(12) | no |  | `'ACTIVA'::character varying` | ACTIVA, BLOQUEADA (RN-05: 5 intentos fallidos) o BAJA |
| `intentos_fallidos` | smallint | no |  | `0` | Intentos fallidos seguidos (0 a 5); al llegar a 5 la cuenta se bloquea |
| `fecha_registro` | timestamp | no |  | `CURRENT_TIMESTAMP` | Fecha y hora de alta de la cuenta |

**Reglas:**
- `ck_usuario_correo`: `CHECK ((correo) ~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$')`
- `ck_usuario_estado`: `CHECK ((estado) = ANY (ARRAY['ACTIVA', 'BLOQUEADA', 'BAJA']))`
- `ck_usuario_intentos`: `CHECK ((intentos_fallidos >= 0) AND (intentos_fallidos <= 5))`

### Vistas

- `v_tarea`: Tareas con nombre del empleado, numero de habitacion y situacion del plazo: EN_PLAZO, POR_VENCER, VENCIDA, A_TIEMPO, CON_RETRASO, CANCELADA

### Procedimientos y funciones

| Grupo | Nombre | Tipo | Parámetros | Qué hace |
|---|---|---|---|---|
| Billetera | `fn_conciliar_billetera` | función | p_id_usuario integer | Compara el saldo con la suma de movimientos (auditoría) |
| Billetera | `fn_saldo` | función | p_id_usuario integer | Saldo actual de un usuario |
| Billetera | `sp_recargar_billetera` | procedimiento | in p_id_huesped integer, in p_monto numeric, in p_id_recepcionista integer, inout p_saldo numeric | Recarga en recepción |
| Billetera | `sp_registrar_movimiento` | procedimiento | in p_id_billetera integer, in p_tipo character varying, in p_monto numeric, in p_id_responsable integer, in p_id_reserva integer, in p_detal | Movimiento genérico con bloqueo de fila y control de saldo |
| Billetera | `sp_retirar_efectivo` | procedimiento | in p_id_huesped integer, in p_monto numeric, in p_id_recepcionista integer, inout p_saldo numeric | Retiro en efectivo en recepción (no deja saldo negativo) |
| Catálogo | `sp_actualizar_tipo_habitacion` | procedimiento | in p_id_tipo integer, in p_capacidad integer, in p_tarifa numeric, in p_descripcion text, in p_id_administrador integer | Cambia tarifa o capacidad (las reservas ya hechas conservan su tarifa) |
| Catálogo | `sp_crear_habitacion` | procedimiento | in p_numero character varying, in p_piso integer, in p_id_tipo integer, in p_id_administrador integer, inout p_id_habitacion integer | Nueva habitación |
| Catálogo | `sp_crear_tipo_habitacion` | procedimiento | in p_nombre character varying, in p_capacidad integer, in p_tarifa numeric, in p_descripcion text, in p_id_administrador integer, inout p_id | Nuevo tipo de habitación |
| Catálogo | `sp_crear_tipo_mantenimiento` | procedimiento | in p_nombre character varying, in p_descripcion text, in p_duracion_dias integer, in p_id_administrador integer, inout p_id_tipo_mantenimien | Nuevo tipo de mantenimiento |
| Catálogo | `sp_eliminar_habitacion` | procedimiento | in p_id_habitacion integer, in p_id_administrador integer | Borra una habitación que todavía no tiene historia |
| Cuentas | `sp_registrar_usuario` | procedimiento | in p_nombres character varying, in p_apellidos character varying, in p_documento character varying, in p_correo character varying, in p_tele | Alta de cuenta con contraseña bcrypt y billetera en cero |
| Estancias | `sp_registrar_ingreso` | procedimiento | in p_id_reserva integer, in p_id_recepcionista integer, in p_documento character varying, inout p_numero_habitacion character varying | Check-in desde las 14:00 con documento; habitación a OCUPADA |
| Estancias | `sp_registrar_salida` | procedimiento | in p_id_reserva integer, in p_id_recepcionista integer | Check-out; reserva FINALIZADA y habitación a EN_LIMPIEZA |
| Habitaciones | `fn_transicion_habitacion_valida` | función | p_de character varying, p_a character varying | Matriz de transiciones permitidas entre estados de habitación |
| Habitaciones | `sp_fuera_de_servicio` | procedimiento | in p_id_habitacion integer, in p_id_administrador integer, in p_retirar boolean | Retira o reactiva una habitación (FUERA_DE_SERVICIO) |
| Habitaciones | `sp_terminar_limpieza` | procedimiento | in p_id_habitacion integer, in p_id_usuario integer | EN_LIMPIEZA a DISPONIBLE |
| Incidencias | `sp_atender_incidencia` | procedimiento | in p_id_incidencia integer, in p_id_tipo_mantenimiento integer, in p_inicio date, in p_fin date, in p_id_administrador integer, in p_observa | Programa el mantenimiento y lo enlaza a la incidencia en la misma transacción |
| Incidencias | `sp_reportar_incidencia` | procedimiento | in p_id_habitacion integer, in p_id_usuario integer, in p_id_documento character varying, inout p_id_incidencia integer | Fila puente en PostgreSQL con el _id del documento de MongoDB |
| Mantenimiento | `sp_finalizar_mantenimiento` | procedimiento | in p_id_mantenimiento integer, in p_id_administrador integer | Cierra el mantenimiento y libera la habitación |
| Mantenimiento | `sp_programar_mantenimiento` | procedimiento | in p_id_habitacion integer, in p_id_tipo_mantenimiento integer, in p_inicio date, in p_fin date, in p_id_administrador integer, in p_observa | Programa y bloquea fechas; falla si se cruza con reservas activas (RN-40) |
| Personal | `fn_cargo_de_tarea` | función | p_tipo character varying | Qué cargo hace cada tipo de tarea |
| Personal | `sp_asignar_tarea` | procedimiento | in p_id_empleado integer, in p_id_habitacion integer, in p_tipo character varying, in p_minutos integer, in p_id_usuario integer, in p_descr | Asigna empleado a habitación con plazo; valida cargo, que esté libre y el estado de la habitación |
| Personal | `sp_cambiar_estado_empleado` | procedimiento | in p_id_empleado integer, in p_activo boolean, in p_id_administrador integer | Baja o reactivación; no deja dar de baja a quien tiene una tarea abierta |
| Personal | `sp_cancelar_tarea` | procedimiento | in p_id_tarea integer, in p_id_usuario integer | Cancela para reasignar |
| Personal | `sp_registrar_empleado` | procedimiento | in p_nombres character varying, in p_apellidos character varying, in p_documento character varying, in p_telefono character varying, in p_ca | Alta de empleado (solo administración) |
| Personal | `sp_terminar_tarea` | procedimiento | in p_id_tarea integer, in p_id_usuario integer | Cierra la tarea; si es limpieza deja la habitación DISPONIBLE |
| Reloj | `fn_ahora` | función |  | Hora del hotel: la real o la del reloj de pruebas (app.ahora); todas las reglas la usan |
| Reloj | `fn_hoy` | función |  | Fecha del hotel (fn_ahora()::date) |
| Reportes | `fn_ocupacion_dia` | función | p_fecha date | Porcentaje de habitaciones ocupadas en una fecha |
| Reservas | `fn_calcular_total` | función | p_id_tipo integer, p_llegada date, p_salida date | Tarifa por noches |
| Reservas | `fn_habitaciones_disponibles` | función | p_llegada date, p_salida date, p_id_tipo integer, p_personas integer | Habitaciones libres de un tipo en un rango (sin reservas activas ni mantenimiento) |
| Reservas | `fn_noches` | función | p_llegada date, p_salida date | Noches entre llegada y salida |
| Reservas | `fn_porcentaje_reembolso` | función | p_llegada date, p_momento timestamp without time zone | Reembolso al cancelar: 100 % con 48 h o más de anticipación, 50 % con menos |
| Reservas | `sp_cancelar` | procedimiento | in p_id_reserva integer, in p_id_usuario integer, in p_por_hotel boolean, inout p_reembolso numeric | Cancela y reembolsa según fn_porcentaje_reembolso |
| Reservas | `sp_marcar_no_presentadas` | procedimiento | in p_fecha date, inout p_cantidad integer | Reservas que no llegaron pasan a NO_PRESENTADA sin reembolso |
| Reservas | `sp_reservar` | procedimiento | in p_id_huesped integer, in p_id_tipo integer, in p_llegada date, in p_salida date, in p_personas integer, in p_id_registrado_por integer, i | Reserva por tipo: elige habitación libre, cobra de la billetera y congela la tarifa |
| Reservas | `sp_reservar_habitacion` | procedimiento | in p_id_huesped integer, in p_id_habitacion integer, in p_llegada date, in p_salida date, in p_personas integer, in p_id_registrado_por inte | Reserva de una habitación concreta (la que el huésped eligió en el 3D); usa sp_reservar |
| Seguridad | `fn_exigir_rol` | función | p_id_usuario integer, VARIADIC p_roles text[] | Corta con HT004 si el usuario no tiene uno de los roles pedidos |
| Seguridad | `fn_rol_usuario` | función | p_id_usuario integer | Rol de un usuario activo |
| Seguridad | `fn_set_usuario_actual` | función | p_id_usuario integer | Guarda en la sesión quién hace el cambio (lo lee el historial de estados) |
| Seguridad | `sp_desbloquear_usuario` | procedimiento | in p_id_usuario integer, in p_id_administrador integer | El administrador desbloquea una cuenta |
| Seguridad | `sp_registrar_acceso` | procedimiento | in p_correo character varying, in p_contrasena text, inout p_resultado character varying | Login: compara el hash, cuenta intentos y bloquea al quinto (RN-05) |
| Trigger | `fn_trg_habitacion_historial` | función |  | Escribe cada cambio de estado en historial_estado_habitacion |
| Trigger | `fn_trg_habitacion_validar_transicion` | función |  | Rechaza cambios de estado de habitación no permitidos (HT003) |
| Trigger | `fn_trg_reserva_transicion` | función |  | Valida el ciclo de vida de la reserva |
| Trigger | `fn_trg_reserva_validar_insert` | función |  | Valida capacidad, fechas y disponibilidad al insertar una reserva |
| Trigger | `fn_trg_solo_insercion` | función |  | Hace inmutables el historial y los movimientos (no se editan ni borran) |
| Trigger | `fn_trg_tarea_cerrar_por_estado` | función |  | Cierra la tarea abierta cuando la habitación sale de limpieza o mantenimiento |

## MongoDB · hotel_nosql

| Colección | Qué guarda |
|---|---|
| [`conversaciones`](#conversaciones) | Lo que la app muestra como «Mensajes»: un documento por hilo huésped ↔ recepción con los mensajes embebidos en el arreglo «mensajes». Enlace: id_huesped, id_reserva. |
| [`eventos`](#eventos) | Comportamiento en la app (búsquedas, sesiones, reservas fallidas…); cada tipo trae datos distintos; se borran solos al año (índice TTL). |
| [`incidencias`](#incidencias) | Detalle de cada incidencia: categoría, gravedad, descripción, fotos, comentarios e historial de estados. Su _id está en incidencia.id_documento de PostgreSQL. |
| [`resenas`](#resenas) | Una reseña por estadía FINALIZADA: calificación, aspectos (limpieza, atención, comodidad, silencio, desayuno), comentario, fotos y respuestas del hotel embebidas. Enlace: id_reserva, id_huesped, id_habitacion. |
| [`fotos.files`](#fotosfiles) | GridFS: metadatos de cada foto subida (reseñas e incidencias). Se crea con la primera foto. |
| [`fotos.chunks`](#fotoschunks) | GridFS: la foto partida en trozos de 255 KB. Se crea con la primera foto. |

### conversaciones

Lo que la app muestra como «Mensajes»: un documento por hilo huésped ↔ recepción con los mensajes embebidos en el arreglo «mensajes». Enlace: id_huesped, id_reserva.

| Campo | Tipo BSON | Requerido | Detalle |
|---|---|:-:|---|
| `id_huesped` | number | sí |  |
| `nombre_huesped` | string |  |  |
| `id_reserva` | number | null |  |  |
| `asunto` | string | sí | máx. 80 car. |
| `estado` | enum | sí | ABIERTA, CERRADA |
| `no_leidos` | object |  |  |
| `no_leidos.huesped` | number |  |  |
| `no_leidos.recepcion` | number |  |  |
| `mensajes` | array | sí |  |
| `mensajes[].autor` | object | sí |  |
| `mensajes[].autor.rol` | enum | sí | HUESPED, RECEPCIONISTA, ADMINISTRADOR |
| `mensajes[].texto` | string | sí | máx. 1000 car. |
| `mensajes[].fecha` | date | sí |  |
| `creado` | date |  |  |
| `actualizado` | date | sí |  |

**Índices:** `id_huesped:1, actualizado:-1` · `estado:1, actualizado:-1`

### eventos

Comportamiento en la app (búsquedas, sesiones, reservas fallidas…); cada tipo trae datos distintos; se borran solos al año (índice TTL).

| Campo | Tipo BSON | Requerido | Detalle |
|---|---|:-:|---|
| `tipo` | enum | sí | SESION, BUSQUEDA, RESERVA, RESERVA_FALLIDA, CANCELACION, RESENA, MENSAJE |
| `id_usuario` | number | null |  |  |
| `rol` | string | null |  |  |
| `fecha` | date | sí |  |
| `datos` | object |  |  |

**Índices:** `tipo:1, fecha:-1` · `id_usuario:1, fecha:-1` · `fecha:1 (TTL 365 días)`

### incidencias

Detalle de cada incidencia: categoría, gravedad, descripción, fotos, comentarios e historial de estados. Su _id está en incidencia.id_documento de PostgreSQL.

| Campo | Tipo BSON | Requerido | Detalle |
|---|---|:-:|---|
| `id_incidencia` | number | sí | incidencia.id_incidencia en PostgreSQL |
| `id_habitacion` | number | sí |  |
| `numero_habitacion` | string |  |  |
| `piso` | number |  |  |
| `categoria` | enum | sí | PLOMERIA, ELECTRICIDAD, CLIMATIZACION, MOBILIARIO, CERRADURA, LIMPIEZA, RUIDO, OTRO |
| `gravedad` | enum | sí | BAJA, MEDIA, ALTA |
| `titulo` | string | sí | máx. 90 car. |
| `descripcion` | string |  | máx. 1500 car. |
| `estado` | enum | sí | ABIERTA, EN_MANTENIMIENTO, FUERA_DE_SERVICIO, RESUELTA |
| `reportado_por` | object | sí |  |
| `fotos` | array |  | máx. 4 |
| `comentarios` | array |  |  |
| `historial` | array |  |  |
| `id_mantenimiento` | number | null |  |  |
| `fecha` | date | sí |  |

**Índices:** `id_incidencia:1 (único)` · `id_habitacion:1, estado:1`

### resenas

Una reseña por estadía FINALIZADA: calificación, aspectos (limpieza, atención, comodidad, silencio, desayuno), comentario, fotos y respuestas del hotel embebidas. Enlace: id_reserva, id_huesped, id_habitacion.

| Campo | Tipo BSON | Requerido | Detalle |
|---|---|:-:|---|
| `id_reserva` | number | sí | reserva.id_reserva en PostgreSQL (estado FINALIZADA) |
| `id_huesped` | number | sí |  |
| `nombre_huesped` | string |  |  |
| `id_habitacion` | number | sí |  |
| `numero_habitacion` | string |  |  |
| `tipo_habitacion` | string | sí | tipo_habitacion.nombre en PostgreSQL |
| `estancia` | object |  |  |
| `estancia.llegada` | date |  |  |
| `estancia.salida` | date |  |  |
| `calificacion` | number | sí | 1 a 5 |
| `comentario` | string |  | máx. 1500 car. |
| `aspectos` | object |  |  |
| `aspectos.limpieza` | number |  | 1 a 5 |
| `aspectos.atencion` | number |  | 1 a 5 |
| `aspectos.comodidad` | number |  | 1 a 5 |
| `aspectos.silencio` | number |  | 1 a 5 |
| `aspectos.desayuno` | number |  | 1 a 5 |
| `etiquetas` | array |  | máx. 8 |
| `fotos` | array |  | máx. 4 |
| `fotos[].id_archivo` | objectId | sí |  |
| `fotos[].nombre` | string |  |  |
| `respuestas` | array |  |  |
| `respuestas[].rol` | enum |  | RECEPCIONISTA, ADMINISTRADOR |
| `respuestas[].texto` | string | sí |  |
| `respuestas[].fecha` | date | sí |  |
| `visible` | bool |  |  |
| `fecha` | date | sí |  |

**Índices:** `id_reserva:1 (único)` · `tipo_habitacion:1, calificacion:-1` · `etiquetas:1` · `id_huesped:1` · `_fts:text, _ftsx:1`

### fotos.files

GridFS: metadatos de cada foto subida (reseñas e incidencias). Se crea con la primera foto.


### fotos.chunks

GridFS: la foto partida en trozos de 255 KB. Se crea con la primera foto.

