import { Router } from 'express';
import { z } from 'zod';
import { mdb, q, q1 } from '../db.js';
import { exigir, h, validar } from '../base.js';
import { SQL_RESERVAS, fecha } from './huesped.js';

export const rutasPersonal = Router();
rutasPersonal.use(exigir('RECEPCIONISTA', 'ADMINISTRADOR'));

const sinTildes = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const SQL_NORM = (c: string) => `translate(lower(${c}), 'áéíóúüñ', 'aeiouun')`;
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

// "20/11", "20-11-2026", "2026-11-20", "20 nov" -> fecha ISO
function comoFecha(t: string, anio: number): string | null {
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/.exec(t);
  if (m) { const y = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : String(anio); return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  m = /^(\d{1,2})\s*(?:de\s*)?([a-z]{3})[a-z]*$/.exec(t);
  if (m && MESES.includes(m[2])) return `${anio}-${String(MESES.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}

// ---------- buscador universal ----------
rutasPersonal.get('/buscar', h(async (req, res) => {
  const texto = sinTildes(String(req.query.q ?? '')).slice(0, 60);
  if (texto.length < 2) { res.json({ huespedes: [], reservas: [], habitaciones: [], incidencias: [], conversaciones: [] }); return; }
  const anio = Number((await q1<{ y: string }>("select to_char(fn_hoy(), 'YYYY') as y"))!.y);
  const f = comoFecha(texto, anio);
  const patron = `%${texto}%`;
  const huespedes = await q(`select u.id_usuario, u.nombres || ' ' || u.apellidos as nombre, u.documento, u.correo, u.telefono, u.estado, r.nombre as rol, b.saldo
    from usuario u join rol r on r.id_rol = u.id_rol left join billetera b on b.id_usuario = u.id_usuario
    where ${SQL_NORM("u.nombres || ' ' || u.apellidos")} like $1 or lower(u.documento) like $1 or lower(u.correo) like $1 or coalesce(u.telefono, '') like $1
    order by (r.nombre = 'HUESPED') desc, u.apellidos limit 8`, [patron]);
  const condReserva: string[] = [`${SQL_NORM("u.nombres || ' ' || u.apellidos")} like $1`, 'lower(u.documento) like $1', 'h.numero = $2'];
  const p: unknown[] = [patron, texto];
  if (/^#?\d+$/.test(texto)) { p.push(Number(texto.replace('#', ''))); condReserva.push(`r.id_reserva = $${p.length}`); }
  if (f) { p.push(f); condReserva.push(`$${p.length}::date between r.fecha_llegada and r.fecha_salida`); }
  const reservas = await q(`${SQL_RESERVAS} where ${condReserva.join(' or ')}
    order by abs(r.fecha_llegada - fn_hoy()) limit 12`, p);
  const habitaciones = await q(`select h.id_habitacion, h.numero, h.piso, h.estado, t.nombre as tipo from habitacion h join tipo_habitacion t on t.id_tipo = h.id_tipo
    where h.numero like $1 or lower(t.nombre) like $1 order by h.numero limit 6`, [`%${texto}%`]);
  const rx = new RegExp(texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const incidencias = await mdb().collection('incidencias').find({ $or: [{ titulo: rx }, { numero_habitacion: texto }, { categoria: rx }] }, { projection: { titulo: 1, numero_habitacion: 1, estado: 1, gravedad: 1, id_incidencia: 1 } }).sort({ fecha: -1 }).limit(5).toArray().catch(() => []);
  const conversaciones = await mdb().collection('conversaciones').find({ $or: [{ nombre_huesped: rx }, { asunto: rx }] }, { projection: { nombre_huesped: 1, asunto: 1, estado: 1 } }).sort({ actualizado: -1 }).limit(5).toArray().catch(() => []);
  res.json({ fecha: f, huespedes, reservas, habitaciones, incidencias, conversaciones });
}));

// ---------- calendario por habitación (reservas, estadías reales, limpiezas, mantenimiento) ----------
rutasPersonal.get('/calendario', h(async (req, res) => {
  const d = validar(z.object({ desde: fecha, dias: z.coerce.number().int().min(1).max(62).default(31) }), req.query);
  const hasta = (await q1<{ h: string }>(`select ($1::date + $2::int)::text as h`, [d.desde, d.dias]))!.h;
  const habitaciones = await q(`select h.id_habitacion, h.numero, h.piso, h.estado, t.nombre as tipo, t.capacidad
    from habitacion h join tipo_habitacion t on t.id_tipo = h.id_tipo order by h.piso, h.numero`);
  const reservas = await q(`select r.id_reserva, r.id_habitacion, r.fecha_llegada, r.fecha_salida, r.estado, r.cantidad_personas, r.total,
      u.nombres || ' ' || u.apellidos as huesped, e.fecha_hora_ingreso as ingreso, e.fecha_hora_salida as salida
    from reserva r join usuario u on u.id_usuario = r.id_huesped left join estancia e on e.id_reserva = r.id_reserva
    where r.estado <> 'CANCELADA' and r.fecha_llegada < $2::date and r.fecha_salida > $1::date
    order by r.fecha_llegada`, [d.desde, hasta]);
  // tramos de estado reales desde el historial (limpieza, mantenimiento, fuera de servicio)
  const tramos = await q(`select id_habitacion, estado, inicio, fin from (
      select x.id_habitacion, x.estado_nuevo as estado, x.fecha_hora as inicio,
        lead(x.fecha_hora) over (partition by x.id_habitacion order by x.fecha_hora, x.id_historial) as fin
      from historial_estado_habitacion x) t
    where estado in ('EN_LIMPIEZA', 'MANTENIMIENTO', 'FUERA_DE_SERVICIO')
    and inicio < $2::date and coalesce(fin, fn_ahora()) > $1::date`, [d.desde, hasta]);
  const mantenimientos = await q(`select m.id_mantenimiento, m.id_habitacion, m.fecha_inicio, m.fecha_fin, tm.nombre as tipo, m.observacion
    from mantenimiento m join tipo_mantenimiento tm on tm.id_tipo_mantenimiento = m.id_tipo_mantenimiento
    where m.fecha_inicio < $2::date and m.fecha_fin >= $1::date`, [d.desde, hasta]);
  const tareas = await q(`select id_tarea, id_habitacion, tipo, empleado, descripcion, fecha_asignacion, fecha_limite, fecha_fin, minutos_plazo, situacion
    from v_tarea where estado <> 'CANCELADA' and fecha_asignacion < $2::date and coalesce(fecha_fin, fn_ahora()) > $1::date`, [d.desde, hasta]).catch(() => []);
  const ahora = await q1<{ ahora: string; hoy: string }>('select fn_ahora() as ahora, fn_hoy() as hoy');
  res.json({ desde: d.desde, hasta, ...ahora, habitaciones, reservas, tramos, mantenimientos, tareas });
}));

// ---------- ficha de una habitación ----------
rutasPersonal.get('/habitaciones/:id', h(async (req, res) => {
  const id = z.coerce.number().int().parse(req.params.id);
  const hab = await q1(`select h.id_habitacion, h.numero, h.piso, h.estado, t.id_tipo, t.nombre as tipo, t.capacidad, t.tarifa_noche
    from habitacion h join tipo_habitacion t on t.id_tipo = h.id_tipo where h.id_habitacion = $1`, [id]);
  if (!hab) { res.status(404).json({ error: 'Habitación no encontrada.' }); return; }
  const actual = await q1(`${SQL_RESERVAS} where r.id_habitacion = $1 and r.estado = 'EN_CURSO'`, [id]);
  const llegadaHoy = await q1(`${SQL_RESERVAS} where r.id_habitacion = $1 and r.estado = 'CONFIRMADA' and r.fecha_llegada = fn_hoy()`, [id]);
  const proximas = await q(`${SQL_RESERVAS} where r.id_habitacion = $1 and r.estado = 'CONFIRMADA' and r.fecha_llegada >= fn_hoy() order by r.fecha_llegada limit 5`, [id]);
  const mantenimiento = await q1(`select m.id_mantenimiento, m.fecha_inicio, m.fecha_fin, tm.nombre as tipo from mantenimiento m
    join tipo_mantenimiento tm on tm.id_tipo_mantenimiento = m.id_tipo_mantenimiento
    where m.id_habitacion = $1 and m.fecha_fin >= fn_hoy() order by m.fecha_inicio limit 1`, [id]);
  const historial = await q(`select x.estado_anterior, x.estado_nuevo, x.fecha_hora, u.nombres as usuario from historial_estado_habitacion x
    join usuario u on u.id_usuario = x.id_usuario where x.id_habitacion = $1 order by x.fecha_hora desc, x.id_historial desc limit 8`, [id]);
  const incidencias = await mdb().collection('incidencias').find({ id_habitacion: { $in: [id, String(id)] }, estado: { $ne: 'RESUELTA' } }).sort({ fecha: -1 }).toArray().catch(() => []);
  const resenas = await mdb().collection('resenas').aggregate([{ $match: { id_habitacion: id } }, { $group: { _id: null, p: { $avg: '$calificacion' }, n: { $sum: 1 }, s: { $avg: '$aspectos.silencio' } } }]).toArray().catch(() => []);
  const ahora = await q1<{ hoy: string; ahora: string }>('select fn_hoy() as hoy, fn_ahora() as ahora');
  const tareas = await q(`select id_tarea, id_empleado, empleado, tipo, descripcion, fecha_asignacion, minutos_plazo, fecha_limite, situacion
    from v_tarea where id_habitacion = $1 and estado = 'PENDIENTE' order by fecha_limite`, [id]);
  res.json({ ...hab, actual, llegada_hoy: llegadaHoy, proximas, mantenimiento, historial, incidencias, tareas,
    resenas: resenas[0] ? { promedio: Math.round(resenas[0].p * 10) / 10, cantidad: resenas[0].n, silencio: resenas[0].s ? Math.round(resenas[0].s * 10) / 10 : null } : null, ...ahora });
}));

// ---------- detalle de una reserva ----------
rutasPersonal.get('/reservas/:id', h(async (req, res) => {
  const id = z.coerce.number().int().parse(req.params.id);
  const r = await q1(`${SQL_RESERVAS} where r.id_reserva = $1`, [id]);
  if (!r) { res.status(404).json({ error: 'Reserva no encontrada.' }); return; }
  const estancia = await q1('select fecha_hora_ingreso, fecha_hora_salida from estancia where id_reserva = $1', [id]);
  const movimientos = await q(`select tipo, monto, fecha_hora from movimiento_billetera where id_reserva = $1 order by fecha_hora`, [id]);
  const hoy = await q1<{ hoy: string }>('select fn_hoy() as hoy');
  res.json({ ...r, estancia, movimientos, hoy: hoy?.hoy });
}));

// ---------- lo que necesita atención ahora ----------
rutasPersonal.get('/atencion', h(async (_req, res) => {
  const k = await q1(`select
      (select count(*) from reserva where estado = 'CONFIRMADA' and fecha_llegada = fn_hoy())::int as llegadas,
      (select count(*) from reserva where estado = 'EN_CURSO' and fecha_salida < fn_hoy())::int as salidas_vencidas,
      (select count(*) from reserva where estado = 'EN_CURSO' and fecha_salida = fn_hoy())::int as salidas_hoy,
      (select count(*) from habitacion where estado = 'EN_LIMPIEZA')::int as limpieza,
      (select count(*) from usuario where estado = 'BLOQUEADA')::int as bloqueadas,
      (select count(*) from v_tarea where situacion = 'VENCIDA')::int as tareas_vencidas,
      (select count(*) from tarea where estado = 'PENDIENTE')::int as tareas_abiertas,
      extract(hour from fn_ahora())::int as hora`);
  const db = mdb();
  const [altas, abiertas, chats] = await Promise.all([
    db.collection('incidencias').countDocuments({ estado: 'ABIERTA', gravedad: 'ALTA' }).catch(() => 0),
    db.collection('incidencias').countDocuments({ estado: 'ABIERTA' }).catch(() => 0),
    db.collection('conversaciones').countDocuments({ estado: 'ABIERTA', 'no_leidos.recepcion': { $gt: 0 } }).catch(() => 0)
  ]);
  res.json({ ...k, incidencias_altas: altas, incidencias: abiertas, mensajes: chats });
}));
