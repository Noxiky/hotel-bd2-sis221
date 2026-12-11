// Genera el diccionario de datos desde las bases reales:
//   PostgreSQL hotel_db: tablas, columnas, claves, reglas (check), triggers, comentarios (05_nosql/24_diccionario_datos.sql) y rutinas
//   MongoDB hotel_nosql: colecciones, validacion $jsonSchema (05_nosql/21_mongo_colecciones.js), indices y cantidad de documentos
// Escribe docs/DICCIONARIO_DATOS.md (se lee en GitHub) y docs/mapa/diccionario.js (lo usa docs/mapa/index.html).
// Uso: npm run diccionario
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cerrar, conectarMongo, q } from '../server/db.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const docs = path.join(raiz, 'docs');

// qué hace cada rutina (inventario de la lógica de negocio para el manual técnico)
const RUTINAS: Record<string, [string, string]> = {
  fn_ahora: ['Reloj', 'Hora del hotel: la real o la del reloj de pruebas (app.ahora); todas las reglas la usan'],
  fn_hoy: ['Reloj', 'Fecha del hotel (fn_ahora()::date)'],
  fn_noches: ['Reservas', 'Noches entre llegada y salida'],
  fn_set_usuario_actual: ['Seguridad', 'Guarda en la sesión quién hace el cambio (lo lee el historial de estados)'],
  fn_rol_usuario: ['Seguridad', 'Rol de un usuario activo'],
  fn_exigir_rol: ['Seguridad', 'Corta con HT004 si el usuario no tiene uno de los roles pedidos'],
  fn_calcular_total: ['Reservas', 'Tarifa por noches'],
  fn_habitaciones_disponibles: ['Reservas', 'Habitaciones libres de un tipo en un rango (sin reservas activas ni mantenimiento)'],
  fn_porcentaje_reembolso: ['Reservas', 'Reembolso al cancelar: 100 % con 48 h o más de anticipación, 50 % con menos'],
  fn_saldo: ['Billetera', 'Saldo actual de un usuario'],
  fn_conciliar_billetera: ['Billetera', 'Compara el saldo con la suma de movimientos (auditoría)'],
  fn_ocupacion_dia: ['Reportes', 'Porcentaje de habitaciones ocupadas en una fecha'],
  fn_transicion_habitacion_valida: ['Habitaciones', 'Matriz de transiciones permitidas entre estados de habitación'],
  fn_trg_habitacion_validar_transicion: ['Trigger', 'Rechaza cambios de estado de habitación no permitidos (HT003)'],
  fn_trg_habitacion_historial: ['Trigger', 'Escribe cada cambio de estado en historial_estado_habitacion'],
  fn_trg_reserva_transicion: ['Trigger', 'Valida el ciclo de vida de la reserva'],
  fn_trg_reserva_validar_insert: ['Trigger', 'Valida capacidad, fechas y disponibilidad al insertar una reserva'],
  fn_trg_solo_insercion: ['Trigger', 'Hace inmutables el historial y los movimientos (no se editan ni borran)'],
  fn_trg_tarea_cerrar_por_estado: ['Trigger', 'Cierra la tarea abierta cuando la habitación sale de limpieza o mantenimiento'],
  fn_cargo_de_tarea: ['Personal', 'Qué cargo hace cada tipo de tarea'],
  sp_registrar_movimiento: ['Billetera', 'Movimiento genérico con bloqueo de fila y control de saldo'],
  sp_recargar_billetera: ['Billetera', 'Recarga en recepción'],
  sp_retirar_efectivo: ['Billetera', 'Retiro en efectivo en recepción (no deja saldo negativo)'],
  sp_reservar: ['Reservas', 'Reserva por tipo: elige habitación libre, cobra de la billetera y congela la tarifa'],
  sp_reservar_habitacion: ['Reservas', 'Reserva de una habitación concreta (la que el huésped eligió en el 3D); usa sp_reservar'],
  sp_cancelar: ['Reservas', 'Cancela y reembolsa según fn_porcentaje_reembolso'],
  sp_registrar_ingreso: ['Estancias', 'Check-in desde las 14:00 con documento; habitación a OCUPADA'],
  sp_registrar_salida: ['Estancias', 'Check-out; reserva FINALIZADA y habitación a EN_LIMPIEZA'],
  sp_marcar_no_presentadas: ['Reservas', 'Reservas que no llegaron pasan a NO_PRESENTADA sin reembolso'],
  sp_terminar_limpieza: ['Habitaciones', 'EN_LIMPIEZA a DISPONIBLE'],
  sp_programar_mantenimiento: ['Mantenimiento', 'Programa y bloquea fechas; falla si se cruza con reservas activas (RN-40)'],
  sp_finalizar_mantenimiento: ['Mantenimiento', 'Cierra el mantenimiento y libera la habitación'],
  sp_fuera_de_servicio: ['Habitaciones', 'Retira o reactiva una habitación (FUERA_DE_SERVICIO)'],
  sp_registrar_acceso: ['Seguridad', 'Login: compara el hash, cuenta intentos y bloquea al quinto (RN-05)'],
  sp_desbloquear_usuario: ['Seguridad', 'El administrador desbloquea una cuenta'],
  sp_registrar_usuario: ['Cuentas', 'Alta de cuenta con contraseña bcrypt y billetera en cero'],
  sp_crear_tipo_habitacion: ['Catálogo', 'Nuevo tipo de habitación'],
  sp_actualizar_tipo_habitacion: ['Catálogo', 'Cambia tarifa o capacidad (las reservas ya hechas conservan su tarifa)'],
  sp_crear_habitacion: ['Catálogo', 'Nueva habitación'],
  sp_eliminar_habitacion: ['Catálogo', 'Borra una habitación que todavía no tiene historia'],
  sp_crear_tipo_mantenimiento: ['Catálogo', 'Nuevo tipo de mantenimiento'],
  sp_reportar_incidencia: ['Incidencias', 'Fila puente en PostgreSQL con el _id del documento de MongoDB'],
  sp_atender_incidencia: ['Incidencias', 'Programa el mantenimiento y lo enlaza a la incidencia en la misma transacción'],
  sp_registrar_empleado: ['Personal', 'Alta de empleado (solo administración)'],
  sp_cambiar_estado_empleado: ['Personal', 'Baja o reactivación; no deja dar de baja a quien tiene una tarea abierta'],
  sp_asignar_tarea: ['Personal', 'Asigna empleado a habitación con plazo; valida cargo, que esté libre y el estado de la habitación'],
  sp_terminar_tarea: ['Personal', 'Cierra la tarea; si es limpieza deja la habitación DISPONIBLE'],
  sp_cancelar_tarea: ['Personal', 'Cancela para reasignar']
};

const COLECCIONES: Record<string, string> = {
  resenas: 'Una reseña por estadía FINALIZADA: calificación, aspectos (limpieza, atención, comodidad, silencio, desayuno), comentario, fotos y respuestas del hotel embebidas. Enlace: id_reserva, id_huesped, id_habitacion.',
  conversaciones: 'Lo que la app muestra como «Mensajes»: un documento por hilo huésped ↔ recepción con los mensajes embebidos en el arreglo «mensajes». Enlace: id_huesped, id_reserva.',
  incidencias: 'Detalle de cada incidencia: categoría, gravedad, descripción, fotos, comentarios e historial de estados. Su _id está en incidencia.id_documento de PostgreSQL.',
  eventos: 'Comportamiento en la app (búsquedas, sesiones, reservas fallidas…); cada tipo trae datos distintos; se borran solos al año (índice TTL).',
  'fotos.files': 'GridFS: metadatos de cada foto subida (reseñas e incidencias).',
  'fotos.chunks': 'GridFS: la foto partida en trozos de 255 KB.'
};

interface Col { tabla: string; columna: string; tipo: string; nulo: boolean; defecto: string | null; descripcion: string | null; pk: boolean; fk: string | null; unico: boolean }

function campos(schema: any, prefijo = '', req: string[] = []): { campo: string; tipo: string; requerido: boolean; detalle: string }[] {
  const out: { campo: string; tipo: string; requerido: boolean; detalle: string }[] = [];
  for (const [k, v] of Object.entries<any>(schema?.properties ?? {})) {
    const tipo = v.enum ? 'enum' : Array.isArray(v.bsonType) ? v.bsonType.join(' | ') : v.bsonType ?? '';
    const det = [v.description, v.enum && v.enum.join(', '), v.minimum != null && `${v.minimum} a ${v.maximum}`, v.maxLength && `máx. ${v.maxLength} car.`, v.maxItems && `máx. ${v.maxItems}`].filter(Boolean).join(' · ');
    out.push({ campo: prefijo + k, tipo, requerido: req.includes(k), detalle: det });
    if (v.bsonType === 'object') out.push(...campos(v, `${prefijo}${k}.`, v.required ?? []));
    if (v.bsonType === 'array' && v.items?.bsonType === 'object') out.push(...campos(v.items, `${prefijo}${k}[].`, v.items.required ?? []));
  }
  return out;
}

async function main() {
  const tablas = await q<{ tabla: string; descripcion: string | null; filas: number }>(`
    select c.relname as tabla, obj_description(c.oid, 'pg_class') as descripcion, c.reltuples::bigint as filas
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by c.relname`);
  const cols = await q<Col>(`
    select c.table_name as tabla, c.column_name as columna,
      case when c.data_type = 'character varying' then 'varchar(' || c.character_maximum_length || ')'
           when c.data_type = 'character' then 'char(' || c.character_maximum_length || ')'
           when c.data_type = 'numeric' then 'numeric(' || c.numeric_precision || ',' || c.numeric_scale || ')'
           when c.data_type like 'timestamp%' then 'timestamp'
           else c.data_type end as tipo,
      c.is_nullable = 'YES' as nulo,
      case when c.is_generated = 'ALWAYS' then 'calculada: ' || c.generation_expression else c.column_default end as defecto,
      col_description(('public.' || c.table_name)::regclass, c.ordinal_position) as descripcion,
      exists (select 1 from pg_constraint k where k.conrelid = ('public.' || c.table_name)::regclass and k.contype = 'p'
              and (select attnum from pg_attribute where attrelid = k.conrelid and attname = c.column_name) = any (k.conkey)) as pk,
      (select confrelid::regclass::text || '.' || (select attname from pg_attribute where attrelid = k.confrelid and attnum = k.confkey[1])
         from pg_constraint k where k.conrelid = ('public.' || c.table_name)::regclass and k.contype = 'f'
         and k.conkey = array[(select attnum from pg_attribute where attrelid = k.conrelid and attname = c.column_name)] limit 1) as fk,
      exists (select 1 from pg_constraint k where k.conrelid = ('public.' || c.table_name)::regclass and k.contype = 'u'
              and k.conkey = array[(select attnum from pg_attribute where attrelid = k.conrelid and attname = c.column_name)]) as unico
    from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
    where c.table_schema = 'public' order by c.table_name, c.ordinal_position`);
  const reglas = await q<{ tabla: string; nombre: string; def: string }>(`
    select conrelid::regclass::text as tabla, conname as nombre, pg_get_constraintdef(oid) as def
    from pg_constraint where connamespace = 'public'::regnamespace and contype in ('c', 'x') order by 1, 2`);
  const triggers = await q<{ tabla: string; nombre: string; funcion: string }>(`
    select tgrelid::regclass::text as tabla, tgname as nombre, tgfoid::regproc::text as funcion from pg_trigger where not tgisinternal order by 1, 2`);
  const vistas = await q<{ vista: string; descripcion: string | null }>(`
    select c.relname as vista, obj_description(c.oid, 'pg_class') as descripcion from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'v' order by 1`);
  const rutinas = await q<{ nombre: string; clase: string; parametros: string }>(`
    select p.proname as nombre, case p.prokind when 'p' then 'procedimiento' else 'función' end as clase, pg_get_function_identity_arguments(p.oid) as parametros
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ '^(sp_|fn_)' order by p.prokind desc, p.proname`);
  const filas = Object.fromEntries(await Promise.all(tablas.map(async (t) => [t.tabla, Number((await q<{ n: number }>(`select count(*)::int as n from ${t.tabla}`))[0].n)])));

  const db = await conectarMongo();
  const infos = await db.listCollections().toArray();
  const mongo = [];
  for (const c of infos.sort((a, b) => a.name.localeCompare(b.name))) {
    const schema = (c as any).options?.validator?.$jsonSchema;
    const indices = await db.collection(c.name).indexes();
    mongo.push({
      coleccion: c.name, descripcion: COLECCIONES[c.name] ?? '', documentos: await db.collection(c.name).estimatedDocumentCount(),
      campos: schema ? campos(schema, '', schema.required ?? []) : [],
      indices: indices.filter((i) => i.name !== '_id_').map((i) => `${Object.entries(i.key).map(([k, v]) => `${k}:${v}`).join(', ')}${i.unique ? ' (único)' : ''}${i.expireAfterSeconds ? ` (TTL ${Math.round(i.expireAfterSeconds / 86400)} días)` : ''}`)
    });
  }

  const datos = {
    generado: new Date().toISOString().slice(0, 16).replace('T', ' '),
    postgres: tablas.map((t) => ({
      tabla: t.tabla, descripcion: t.descripcion, filas: filas[t.tabla],
      columnas: cols.filter((c) => c.tabla === t.tabla),
      reglas: reglas.filter((r) => r.tabla === t.tabla),
      triggers: triggers.filter((r) => r.tabla === t.tabla)
    })),
    vistas,
    rutinas: rutinas.map((r) => ({ ...r, grupo: RUTINAS[r.nombre]?.[0] ?? '', que_hace: RUTINAS[r.nombre]?.[1] ?? '' })),
    mongo
  };

  // ---------- markdown ----------
  const L: string[] = [];
  const esc = (s: unknown) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const defLegible = (d: string) => d.replace(/::(character varying|text|numeric|date)(\[\])?/g, '').replace(/\(\(/g, '(').replace(/\)\)/g, ')');
  L.push('# Diccionario de datos', '');
  L.push(`Generado con \`npm run diccionario\` (06_app) leyendo las bases reales el ${datos.generado}. Los comentarios de PostgreSQL vienen de \`05_nosql/24_diccionario_datos.sql\` y se ven también en pgAdmin (Propiedades → Comentario).`, '');
  L.push('| Dónde | Qué guarda |', '|---|---|');
  L.push('| **PostgreSQL · `hotel_db`** | Sistema de registro: cuentas, billetera, reservas, estancias, estados de habitación, mantenimiento, personal y tareas. Reglas de negocio en procedimientos y triggers. |');
  L.push('| **MongoDB · `hotel_nosql`** | Texto libre y datos de forma variable: reseñas, mensajes (`conversaciones`), detalle de incidencias, eventos de uso y fotos (GridFS). |');
  L.push('| **PostgreSQL · `hotel_dw`** | Data warehouse (bronce → plata → oro). Ver `04_data_warehouse/README.md`. |', '');
  L.push('## PostgreSQL · hotel_db', '');
  L.push('| Tabla | Descripción |', '|---|---|');
  for (const t of datos.postgres) L.push(`| [\`${t.tabla}\`](#${t.tabla}) | ${esc(t.descripcion)} |`);
  L.push('');
  for (const t of datos.postgres) {
    L.push(`### ${t.tabla}`, '', esc(t.descripcion), '');
    L.push('| Columna | Tipo | Nulo | Clave | Por defecto | Descripción |', '|---|---|:-:|---|---|---|');
    for (const c of t.columnas) {
      const clave = [c.pk && 'PK', c.fk && `FK → \`${c.fk}\``, c.unico && 'único'].filter(Boolean).join(' · ');
      L.push(`| \`${c.columna}\` | ${c.tipo} | ${c.nulo ? 'sí' : 'no'} | ${clave} | ${c.defecto ? `\`${esc(c.defecto).slice(0, 60)}\`` : ''} | ${esc(c.descripcion)} |`);
    }
    if (t.reglas.length) { L.push('', '**Reglas:**'); for (const r of t.reglas) L.push(`- \`${r.nombre}\`: \`${esc(defLegible(r.def)).slice(0, 220)}\``); }
    if (t.triggers.length) { L.push('', '**Triggers:** ' + t.triggers.map((r) => `\`${r.nombre}\` → \`${r.funcion}\``).join(', ')); }
    L.push('');
  }
  if (vistas.length) { L.push('### Vistas', ''); for (const v of vistas) L.push(`- \`${v.vista}\`: ${esc(v.descripcion)}`); L.push(''); }
  L.push('### Procedimientos y funciones', '', '| Grupo | Nombre | Tipo | Parámetros | Qué hace |', '|---|---|---|---|---|');
  for (const r of [...datos.rutinas].sort((a, b) => a.grupo.localeCompare(b.grupo) || a.nombre.localeCompare(b.nombre)))
    L.push(`| ${r.grupo} | \`${r.nombre}\` | ${r.clase} | ${esc(r.parametros.replace(/\b(IN|INOUT|OUT) /g, (m) => m.toLowerCase())).slice(0, 140)} | ${esc(r.que_hace)} |`);
  L.push('', '## MongoDB · hotel_nosql', '');
  if (!mongo.some((m) => m.coleccion === 'fotos.files')) for (const c of ['fotos.files', 'fotos.chunks']) mongo.push({ coleccion: c, descripcion: COLECCIONES[c] + ' Se crea con la primera foto.', documentos: 0, campos: [], indices: [] });
  L.push('| Colección | Qué guarda |', '|---|---|');
  for (const m of mongo) L.push(`| [\`${m.coleccion}\`](#${m.coleccion.replace('.', '')}) | ${esc(m.descripcion)} |`);
  L.push('');
  for (const m of mongo) {
    L.push(`### ${m.coleccion}`, '', esc(m.descripcion), '');
    if (m.campos.length) {
      L.push('| Campo | Tipo BSON | Requerido | Detalle |', '|---|---|:-:|---|');
      for (const c of m.campos) L.push(`| \`${c.campo}\` | ${c.tipo} | ${c.requerido ? 'sí' : ''} | ${esc(c.detalle)} |`);
    }
    if (m.indices.length) L.push('', '**Índices:** ' + m.indices.map((i: string) => `\`${i}\``).join(' · '));
    L.push('');
  }
  fs.mkdirSync(path.join(docs, 'mapa'), { recursive: true });
  fs.writeFileSync(path.join(docs, 'DICCIONARIO_DATOS.md'), L.join('\n'), 'utf8');
  fs.writeFileSync(path.join(docs, 'mapa', 'diccionario.js'), `window.DICCIONARIO = ${JSON.stringify(datos)};\n`, 'utf8');
  console.log(`diccionario: ${datos.postgres.length} tablas, ${cols.length} columnas, ${rutinas.length} rutinas, ${mongo.length} colecciones -> docs/DICCIONARIO_DATOS.md`);
  await cerrar();
}
main().catch(async (e) => { console.error(e.message); await cerrar(); process.exit(1); });
