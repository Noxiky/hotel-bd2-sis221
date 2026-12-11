-- 24_diccionario_datos.sql
-- diccionario de datos dentro de la base: comment on table / column
-- se ve en pgAdmin (pestana Propiedades > Comentario) y lo lee docs/generar_diccionario para armar docs/DICCIONARIO_DATOS.md
-- se ejecuta sobre hotel_db despues de 23_personal_tareas.sql; se puede volver a ejecutar


-- seguridad y cuentas

comment on table rol is 'Roles de la aplicacion: HUESPED, RECEPCIONISTA, ADMINISTRADOR';
comment on column rol.id_rol is 'Identificador del rol';
comment on column rol.nombre is 'HUESPED, RECEPCIONISTA o ADMINISTRADOR (unico)';

comment on table usuario is 'Cuentas de huespedes y del personal con acceso a la app';
comment on column usuario.id_usuario is 'Identificador de la cuenta';
comment on column usuario.id_rol is 'Rol de la cuenta (FK rol)';
comment on column usuario.nombres is 'Nombres';
comment on column usuario.apellidos is 'Apellidos';
comment on column usuario.documento is 'CI o pasaporte (unico); se pide en el ingreso';
comment on column usuario.correo is 'Correo de inicio de sesion (unico, minusculas)';
comment on column usuario.telefono is 'Telefono de contacto';
comment on column usuario.contrasena_hash is 'Hash bcrypt de la contrasena (pgcrypto crypt/gen_salt); nunca texto plano';
comment on column usuario.estado is 'ACTIVA, BLOQUEADA (RN-05: 5 intentos fallidos) o BAJA';
comment on column usuario.intentos_fallidos is 'Intentos fallidos seguidos (0 a 5); al llegar a 5 la cuenta se bloquea';
comment on column usuario.fecha_registro is 'Fecha y hora de alta de la cuenta';

comment on table registro_acceso is 'Bitacora de inicios de sesion (solo insercion)';
comment on column registro_acceso.id_acceso is 'Identificador del intento';
comment on column registro_acceso.id_usuario is 'Cuenta que intento entrar (FK usuario)';
comment on column registro_acceso.fecha_hora is 'Momento del intento';
comment on column registro_acceso.exitoso is 'true si la contrasena fue correcta';


-- billetera

comment on table billetera is 'Saldo interno de cada huesped: con el se pagan las reservas';
comment on column billetera.id_billetera is 'Identificador de la billetera';
comment on column billetera.id_usuario is 'Dueno de la billetera (FK usuario, una por cuenta)';
comment on column billetera.saldo is 'Saldo en Bs; nunca negativo; igual a la suma de sus movimientos (fn_conciliar_billetera)';
comment on column billetera.fecha_creacion is 'Fecha de apertura';

comment on table movimiento_billetera is 'Libro de movimientos de la billetera (inmutable: trigger trg_movimiento_inmutable)';
comment on column movimiento_billetera.id_movimiento is 'Identificador del movimiento';
comment on column movimiento_billetera.id_billetera is 'Billetera afectada (FK billetera)';
comment on column movimiento_billetera.id_reserva is 'Reserva asociada; obligatoria solo en PAGO y REEMBOLSO';
comment on column movimiento_billetera.id_responsable is 'Quien hizo el movimiento: el huesped desde la app o un recepcionista (FK usuario)';
comment on column movimiento_billetera.tipo is 'RECARGA, PAGO, REEMBOLSO, RETIRO o AJUSTE';
comment on column movimiento_billetera.monto is 'Monto en Bs, siempre positivo; el signo lo da el tipo';
comment on column movimiento_billetera.fecha_hora is 'Momento del movimiento';
comment on column movimiento_billetera.detalle is 'Texto libre (ej. motivo del ajuste)';


-- habitaciones

comment on table tipo_habitacion is 'Catalogo de tipos: SIMPLE, DOBLE, MATRIMONIAL, SUITE';
comment on column tipo_habitacion.id_tipo is 'Identificador del tipo';
comment on column tipo_habitacion.nombre is 'Nombre del tipo (unico)';
comment on column tipo_habitacion.capacidad is 'Personas maximas (1 a 6)';
comment on column tipo_habitacion.tarifa_noche is 'Tarifa vigente por noche en Bs';
comment on column tipo_habitacion.descripcion is 'Descripcion comercial';

comment on table habitacion is 'Habitaciones fisicas del hotel';
comment on column habitacion.id_habitacion is 'Identificador de la habitacion';
comment on column habitacion.numero is 'Numero visible (ej. 204); el ultimo digito indica la orientacion en la app';
comment on column habitacion.piso is 'Piso (1 o mas)';
comment on column habitacion.id_tipo is 'Tipo de habitacion (FK tipo_habitacion)';
comment on column habitacion.estado is 'DISPONIBLE, OCUPADA, EN_LIMPIEZA, MANTENIMIENTO o FUERA_DE_SERVICIO; las transiciones las valida trg_habitacion_validar_transicion';

comment on table historial_estado_habitacion is 'Cada cambio de estado de una habitacion (lo llena trg_habitacion_historial; inmutable)';
comment on column historial_estado_habitacion.id_historial is 'Identificador del cambio';
comment on column historial_estado_habitacion.id_habitacion is 'Habitacion (FK habitacion)';
comment on column historial_estado_habitacion.id_usuario is 'Quien provoco el cambio (FK usuario, via fn_set_usuario_actual)';
comment on column historial_estado_habitacion.estado_anterior is 'Estado antes del cambio';
comment on column historial_estado_habitacion.estado_nuevo is 'Estado despues del cambio';
comment on column historial_estado_habitacion.fecha_hora is 'Momento del cambio';


-- reservas y estancias

comment on table reserva is 'Reservas pagadas con la billetera; una habitacion no tiene dos reservas activas que se crucen (exclusion gist)';
comment on column reserva.id_reserva is 'Identificador de la reserva';
comment on column reserva.id_huesped is 'Huesped que se aloja (FK usuario)';
comment on column reserva.id_habitacion is 'Habitacion asignada (FK habitacion)';
comment on column reserva.id_registrado_por is 'Quien la registro: el huesped (canal web) o un recepcionista (FK usuario)';
comment on column reserva.fecha_llegada is 'Dia de llegada (ingreso desde las 14:00)';
comment on column reserva.fecha_salida is 'Dia de salida (hasta las 12:00); maximo 30 noches';
comment on column reserva.cantidad_personas is 'Personas; no supera la capacidad del tipo';
comment on column reserva.tarifa_aplicada is 'Tarifa por noche congelada al reservar';
comment on column reserva.total is 'tarifa_aplicada x noches (check ck_reserva_total)';
comment on column reserva.estado is 'CONFIRMADA, EN_CURSO, FINALIZADA, CANCELADA o NO_PRESENTADA; transiciones en trg_reserva_transicion';
comment on column reserva.fecha_registro is 'Momento en que se hizo la reserva';

comment on table estancia is 'Ingreso y salida reales de una reserva (check-in / check-out)';
comment on column estancia.id_estancia is 'Identificador de la estancia';
comment on column estancia.id_reserva is 'Reserva (FK reserva, una estancia por reserva)';
comment on column estancia.id_habitacion is 'Habitacion ocupada (FK habitacion)';
comment on column estancia.id_recepcionista_ingreso is 'Recepcionista que registro el ingreso (FK usuario)';
comment on column estancia.fecha_hora_ingreso is 'Hora real del ingreso';
comment on column estancia.id_recepcionista_salida is 'Recepcionista que registro la salida (FK usuario)';
comment on column estancia.fecha_hora_salida is 'Hora real de la salida; null mientras el huesped sigue adentro';


-- mantenimiento e incidencias

comment on table tipo_mantenimiento is 'Catalogo de mantenimientos (pintura, plomeria...) con su duracion estimada';
comment on column tipo_mantenimiento.id_tipo_mantenimiento is 'Identificador del tipo';
comment on column tipo_mantenimiento.nombre is 'Nombre (unico)';
comment on column tipo_mantenimiento.descripcion is 'Que incluye';
comment on column tipo_mantenimiento.duracion_estimada_dias is 'Dias estimados (1 a 30)';

comment on table mantenimiento is 'Mantenimientos programados; bloquean la habitacion y no se cruzan con reservas activas (RN-40)';
comment on column mantenimiento.id_mantenimiento is 'Identificador del mantenimiento';
comment on column mantenimiento.id_habitacion is 'Habitacion (FK habitacion)';
comment on column mantenimiento.id_tipo_mantenimiento is 'Tipo (FK tipo_mantenimiento)';
comment on column mantenimiento.id_administrador is 'Administrador que lo programo (FK usuario)';
comment on column mantenimiento.fecha_inicio is 'Primer dia';
comment on column mantenimiento.fecha_fin is 'Ultimo dia (se acorta si se finaliza antes)';
comment on column mantenimiento.observacion is 'Nota libre';

comment on table incidencia is 'Puente con MongoDB: la incidencia existe aqui para las FK y su detalle (texto, fotos, comentarios) vive en hotel_nosql.incidencias';
comment on column incidencia.id_incidencia is 'Identificador relacional';
comment on column incidencia.id_habitacion is 'Habitacion afectada (FK habitacion)';
comment on column incidencia.id_reportado_por is 'Quien la reporto (FK usuario)';
comment on column incidencia.id_documento is '_id (ObjectId hex de 24 caracteres) del documento en la coleccion incidencias de MongoDB';
comment on column incidencia.fecha_hora is 'Momento del reporte';
comment on column incidencia.id_mantenimiento is 'Mantenimiento que la atiende (FK mantenimiento, sp_atender_incidencia)';


-- personal de piso y tareas

comment on table empleado is 'Personal de piso sin acceso a la app: limpieza, mantenimiento y conserjes; lo registra el administrador';
comment on column empleado.id_empleado is 'Identificador del empleado';
comment on column empleado.nombres is 'Nombres';
comment on column empleado.apellidos is 'Apellidos';
comment on column empleado.documento is 'CI (unico)';
comment on column empleado.telefono is 'Telefono';
comment on column empleado.cargo is 'LIMPIEZA, MANTENIMIENTO o CONSERJE; define que tareas puede recibir';
comment on column empleado.turno is 'MANANA, TARDE o NOCHE';
comment on column empleado.estado is 'ACTIVO o INACTIVO (baja logica, conserva su historial)';
comment on column empleado.fecha_ingreso is 'Fecha de alta en el hotel';
comment on column empleado.id_registrado_por is 'Administrador que lo registro (FK usuario)';

comment on table tarea is 'Trabajo asignado a un empleado en una habitacion con plazo en minutos (limpieza 30 min, 2 h...)';
comment on column tarea.id_tarea is 'Identificador de la tarea';
comment on column tarea.id_empleado is 'Empleado asignado (FK empleado); uno con una sola tarea abierta a la vez';
comment on column tarea.id_habitacion is 'Habitacion donde se trabaja (FK habitacion)';
comment on column tarea.tipo is 'LIMPIEZA, MANTENIMIENTO o CONSERJERIA; debe coincidir con el cargo (fn_cargo_de_tarea)';
comment on column tarea.descripcion is 'Detalle (ej. subir dos maletas)';
comment on column tarea.id_mantenimiento is 'Mantenimiento del dia al que pertenece (FK mantenimiento), solo en MANTENIMIENTO';
comment on column tarea.id_asignado_por is 'Recepcionista o administrador que la asigno (FK usuario)';
comment on column tarea.fecha_asignacion is 'Momento de la asignacion (fn_ahora)';
comment on column tarea.minutos_plazo is 'Tiempo que tiene para terminar (10 a 10080 minutos)';
comment on column tarea.fecha_limite is 'Columna calculada: fecha_asignacion + minutos_plazo';
comment on column tarea.fecha_fin is 'Momento de cierre; null mientras esta PENDIENTE';
comment on column tarea.estado is 'PENDIENTE, TERMINADA o CANCELADA; terminar una limpieza deja la habitacion DISPONIBLE';

comment on view v_tarea is 'Tareas con nombre del empleado, numero de habitacion y situacion del plazo: EN_PLAZO, POR_VENCER, VENCIDA, A_TIEMPO, CON_RETRASO, CANCELADA';

select count(*) as comentarios
from pg_description d
join pg_class c on c.oid = d.objoid
where c.relnamespace = 'public'::regnamespace;
