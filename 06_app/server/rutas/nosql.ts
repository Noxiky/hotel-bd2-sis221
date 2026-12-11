import { Router } from 'express';
import { z } from 'zod';
import { ObjectId } from 'mongodb';
import { call, mdb, q, q1, tx } from '../db.js';
import { ErrorApp, evento, exigir, h, validar, yo, type Sesion } from '../base.js';
import { borrarFotos, guardarFotos, subida } from '../fotos.js';

const oid = (v: unknown) => {
  const s = String(v);
  if (!ObjectId.isValid(s)) throw new ErrorApp(404, 'No encontrado.');
  return new ObjectId(s);
};
const autor = (s: Sesion) => ({ id_usuario: s.id_usuario, nombre: s.nombre, rol: s.rol });
const json = <T>(v: unknown, def: T): T => { try { return v ? JSON.parse(String(v)) as T : def; } catch { return def; } };

// ---------- reseñas ----------
export const rutasResenas = Router();

rutasResenas.get('/pendientes', exigir('HUESPED'), h(async (_req, res) => {
  const s = yo(res);
  const fin = await q(`select r.id_reserva, r.fecha_llegada, r.fecha_salida, r.fecha_salida - r.fecha_llegada as noches, h.numero, t.nombre as tipo
    from reserva r join habitacion h on h.id_habitacion = r.id_habitacion join tipo_habitacion t on t.id_tipo = h.id_tipo
    where r.id_huesped = $1 and r.estado = 'FINALIZADA' order by r.fecha_salida desc`, [s.id_usuario]);
  const hechas = new Set((await mdb().collection('resenas').find({ id_huesped: s.id_usuario }, { projection: { id_reserva: 1 } }).toArray()).map((d) => d.id_reserva));
  res.json(fin.filter((r) => !hechas.has(r.id_reserva)));
}));

rutasResenas.get('/', exigir(), h(async (req, res) => {
  const s = yo(res);
  const filtro: Record<string, unknown> = {};
  if (s.rol === 'HUESPED') {
    if (req.query.mias === '1') filtro.id_huesped = s.id_usuario; else filtro.visible = { $ne: false };
  }
  if (req.query.tipo) filtro.tipo_habitacion = String(req.query.tipo);
  if (req.query.sin_respuesta === '1') filtro['respuestas.0'] = { $exists: false };
  if (req.query.max) filtro.calificacion = { $lte: Number(req.query.max) };
  if (req.query.texto) filtro.$text = { $search: String(req.query.texto) };
  const docs = await mdb().collection('resenas').find(filtro).sort({ fecha: -1 }).limit(Math.min(Number(req.query.limite ?? 40), 100)).toArray();
  res.json(docs);
}));

const nuevaResena = z.object({
  id_reserva: z.coerce.number().int().positive(),
  calificacion: z.coerce.number().int().min(1).max(5),
  comentario: z.string().trim().max(1500).default(''),
  aspectos: z.record(z.enum(['limpieza', 'atencion', 'comodidad', 'silencio', 'desayuno']), z.number().int().min(1).max(5)).default({}),
  etiquetas: z.array(z.string().trim().toLowerCase().min(2).max(24)).max(8).default([])
});

rutasResenas.post('/', exigir('HUESPED'), subida.array('fotos', 4), h(async (req, res) => {
  const s = yo(res);
  const d = validar(nuevaResena, { ...req.body, aspectos: json(req.body.aspectos, {}), etiquetas: json(req.body.etiquetas, []) });
  const r = await q1(`select r.id_reserva, r.estado, r.id_huesped, r.fecha_llegada, r.fecha_salida, h.id_habitacion, h.numero, t.nombre as tipo
    from reserva r join habitacion h on h.id_habitacion = r.id_habitacion join tipo_habitacion t on t.id_tipo = h.id_tipo where r.id_reserva = $1`, [d.id_reserva]);
  if (!r || r.id_huesped !== s.id_usuario) throw new ErrorApp(404, 'Reserva no encontrada.');
  if (r.estado !== 'FINALIZADA') throw new ErrorApp(409, 'Solo se reseña una estadía finalizada.');
  const fotos = await guardarFotos(req.files as Express.Multer.File[], s, 'resena');
  const doc = {
    id_reserva: r.id_reserva, id_huesped: s.id_usuario, nombre_huesped: s.nombre,
    id_habitacion: r.id_habitacion, numero_habitacion: r.numero, tipo_habitacion: r.tipo,
    estancia: { llegada: new Date(r.fecha_llegada), salida: new Date(r.fecha_salida) },
    calificacion: d.calificacion, comentario: d.comentario, aspectos: d.aspectos,
    etiquetas: [...new Set(d.etiquetas)], fotos, respuestas: [], visible: true, fecha: new Date()
  };
  try {
    const ins = await mdb().collection('resenas').insertOne(doc);
    evento('RESENA', s, { id_reserva: r.id_reserva, calificacion: d.calificacion, fotos: fotos.length });
    res.status(201).json({ _id: ins.insertedId, ...doc });
  } catch (e: any) {
    await borrarFotos(fotos);
    if (e?.code === 11000) throw new ErrorApp(409, 'Esa estadía ya tiene reseña.');
    throw e;
  }
}));

rutasResenas.post('/:id/respuestas', exigir('RECEPCIONISTA', 'ADMINISTRADOR'), h(async (req, res) => {
  const { texto } = validar(z.object({ texto: z.string().trim().min(2).max(800) }), req.body);
  const r = await mdb().collection('resenas').updateOne({ _id: oid(req.params.id) },
    { $push: { respuestas: { ...autor(yo(res)), texto, fecha: new Date() } } as any });
  if (!r.matchedCount) throw new ErrorApp(404, 'Reseña no encontrada.');
  res.json({ ok: true });
}));

rutasResenas.patch('/:id/visible', exigir('ADMINISTRADOR'), h(async (req, res) => {
  const { visible } = validar(z.object({ visible: z.boolean() }), req.body);
  await mdb().collection('resenas').updateOne({ _id: oid(req.params.id) }, { $set: { visible } });
  res.json({ ok: true });
}));

// ---------- conversaciones huésped - recepción ----------
export const rutasConversaciones = Router();
rutasConversaciones.use(exigir());

const lado = (s: Sesion) => (s.rol === 'HUESPED' ? 'huesped' : 'recepcion');
const otroLado = (s: Sesion) => (s.rol === 'HUESPED' ? 'recepcion' : 'huesped');

async function conversacionVisible(id: ObjectId, s: Sesion) {
  const c = await mdb().collection('conversaciones').findOne({ _id: id });
  if (!c || (s.rol === 'HUESPED' && c.id_huesped !== s.id_usuario)) throw new ErrorApp(404, 'Conversación no encontrada.');
  return c;
}

rutasConversaciones.get('/', h(async (req, res) => {
  const s = yo(res);
  const filtro: Record<string, unknown> = s.rol === 'HUESPED' ? { id_huesped: s.id_usuario } : {};
  if (req.query.estado) filtro.estado = String(req.query.estado);
  const docs = await mdb().collection('conversaciones')
    .find(filtro, { projection: { mensajes: { $slice: -1 } } }).sort({ actualizado: -1 }).limit(60).toArray();
  res.json(docs);
}));

rutasConversaciones.post('/', exigir('HUESPED'), h(async (req, res) => {
  const s = yo(res);
  const d = validar(z.object({ asunto: z.string().trim().min(2).max(80), texto: z.string().trim().min(1).max(1000), id_reserva: z.number().int().positive().nullable().default(null) }), req.body);
  if (d.id_reserva) {
    const r = await q1('select id_huesped from reserva where id_reserva = $1', [d.id_reserva]);
    if (!r || r.id_huesped !== s.id_usuario) throw new ErrorApp(404, 'Reserva no encontrada.');
  }
  const ahora = new Date();
  const doc = {
    id_huesped: s.id_usuario, nombre_huesped: s.nombre, id_reserva: d.id_reserva, asunto: d.asunto,
    estado: 'ABIERTA', creado: ahora, actualizado: ahora, no_leidos: { huesped: 0, recepcion: 1 },
    mensajes: [{ autor: autor(s), texto: d.texto, fecha: ahora }]
  };
  const ins = await mdb().collection('conversaciones').insertOne(doc);
  evento('MENSAJE', s, { asunto: d.asunto, id_reserva: d.id_reserva });
  res.status(201).json({ _id: ins.insertedId, ...doc });
}));

rutasConversaciones.get('/:id', h(async (req, res) => {
  const s = yo(res);
  const id = oid(req.params.id);
  const c = await conversacionVisible(id, s);
  await mdb().collection('conversaciones').updateOne({ _id: id }, { $set: { [`no_leidos.${lado(s)}`]: 0 } });
  res.json(c);
}));

rutasConversaciones.post('/:id/mensajes', h(async (req, res) => {
  const s = yo(res);
  const id = oid(req.params.id);
  const { texto } = validar(z.object({ texto: z.string().trim().min(1).max(1000) }), req.body);
  const c = await conversacionVisible(id, s);
  if (c.estado === 'CERRADA' && s.rol === 'HUESPED') throw new ErrorApp(409, 'La conversación está cerrada.');
  const ahora = new Date();
  await mdb().collection('conversaciones').updateOne({ _id: id }, {
    $push: { mensajes: { autor: autor(s), texto, fecha: ahora } } as any,
    $set: { actualizado: ahora, estado: 'ABIERTA', [`no_leidos.${lado(s)}`]: 0 },
    $inc: { [`no_leidos.${otroLado(s)}`]: 1 }
  });
  res.json({ ok: true });
}));

rutasConversaciones.post('/:id/cerrar', exigir('RECEPCIONISTA', 'ADMINISTRADOR'), h(async (req, res) => {
  await mdb().collection('conversaciones').updateOne({ _id: oid(req.params.id) }, { $set: { estado: 'CERRADA', actualizado: new Date() } });
  res.json({ ok: true });
}));

// ---------- incidencias: referencia en PostgreSQL, detalle en MongoDB ----------
export const rutasIncidencias = Router();
rutasIncidencias.use(exigir('RECEPCIONISTA', 'ADMINISTRADOR'));

const CATEGORIAS = ['PLOMERIA', 'ELECTRICIDAD', 'CLIMATIZACION', 'MOBILIARIO', 'CERRADURA', 'LIMPIEZA', 'RUIDO', 'OTRO'] as const;

rutasIncidencias.get('/', h(async (req, res) => {
  const filtro: Record<string, unknown> = {};
  if (req.query.estado === 'activas') filtro.estado = { $ne: 'RESUELTA' };
  else if (req.query.estado) filtro.estado = String(req.query.estado);
  if (req.query.id_habitacion) filtro.id_habitacion = Number(req.query.id_habitacion);
  res.json(await mdb().collection('incidencias').find(filtro).sort({ fecha: -1 }).limit(80).toArray());
}));

rutasIncidencias.get('/:id', h(async (req, res) => {
  const d = await mdb().collection('incidencias').findOne({ _id: oid(req.params.id) });
  if (!d) throw new ErrorApp(404, 'Incidencia no encontrada.');
  const sql = await q1(`select i.id_incidencia, i.fecha_hora, i.id_mantenimiento, m.fecha_inicio, m.fecha_fin, tm.nombre as tipo_mantenimiento
    from incidencia i left join mantenimiento m on m.id_mantenimiento = i.id_mantenimiento
    left join tipo_mantenimiento tm on tm.id_tipo_mantenimiento = m.id_tipo_mantenimiento where i.id_documento = $1`, [d._id.toHexString()]);
  res.json({ ...d, sql });
}));

const nuevaIncidencia = z.object({
  id_habitacion: z.coerce.number().int().positive(),
  categoria: z.enum(CATEGORIAS),
  gravedad: z.enum(['BAJA', 'MEDIA', 'ALTA']),
  titulo: z.string().trim().min(3).max(90),
  descripcion: z.string().trim().max(1500).default('')
});

rutasIncidencias.post('/', subida.array('fotos', 4), h(async (req, res) => {
  const s = yo(res);
  const d = validar(nuevaIncidencia, req.body);
  const hab = await q1('select id_habitacion, numero, piso, estado from habitacion where id_habitacion = $1', [d.id_habitacion]);
  if (!hab) throw new ErrorApp(404, 'Habitación no encontrada.');
  const fotos = await guardarFotos(req.files as Express.Multer.File[], s, 'incidencia');
  const _id = new ObjectId();
  const ahora = new Date();
  try {
    // una sola transaccion: si MongoDB falla, la fila de PostgreSQL se revierte
    const doc = await tx(async (c) => {
      const { p_id_incidencia } = (await c.query('call sp_reportar_incidencia($1,$2,$3,null)', [d.id_habitacion, s.id_usuario, _id.toHexString()])).rows[0];
      const doc = {
        _id, id_incidencia: p_id_incidencia, id_habitacion: hab.id_habitacion, numero_habitacion: hab.numero, piso: hab.piso,
        estado_habitacion: hab.estado, categoria: d.categoria, gravedad: d.gravedad, titulo: d.titulo, descripcion: d.descripcion,
        estado: 'ABIERTA', reportado_por: autor(s), fecha: ahora, fotos, comentarios: [],
        historial: [{ estado: 'ABIERTA', fecha: ahora, ...autor(s) }], id_mantenimiento: null
      };
      await mdb().collection('incidencias').insertOne(doc);
      return doc;
    });
    res.status(201).json(doc);
  } catch (e) {
    await borrarFotos(fotos);
    throw e;
  }
}));

rutasIncidencias.post('/:id/comentarios', h(async (req, res) => {
  const { texto } = validar(z.object({ texto: z.string().trim().min(1).max(800) }), req.body);
  const r = await mdb().collection('incidencias').updateOne({ _id: oid(req.params.id) },
    { $push: { comentarios: { ...autor(yo(res)), texto, fecha: new Date() } } as any });
  if (!r.matchedCount) throw new ErrorApp(404, 'Incidencia no encontrada.');
  res.json({ ok: true });
}));

async function cambiarEstado(id: ObjectId, s: Sesion, estado: string, extra: Record<string, unknown> = {}) {
  await mdb().collection('incidencias').updateOne({ _id: id }, {
    $set: { estado, ...extra },
    $push: { historial: { estado, fecha: new Date(), ...autor(s) } } as any
  });
}

rutasIncidencias.post('/:id/atender', exigir('ADMINISTRADOR'), h(async (req, res) => {
  const s = yo(res);
  const id = oid(req.params.id);
  const d = validar(z.object({ id_tipo_mantenimiento: z.number().int().positive(), inicio: z.string(), fin: z.string(), observacion: z.string().trim().max(200).default('') }), req.body);
  const doc = await mdb().collection('incidencias').findOne({ _id: id });
  if (!doc) throw new ErrorApp(404, 'Incidencia no encontrada.');
  const { p_id_mantenimiento } = await call<{ p_id_mantenimiento: number }>('call sp_atender_incidencia($1,$2,$3,$4,$5,$6,null)',
    [doc.id_incidencia, d.id_tipo_mantenimiento, d.inicio, d.fin, s.id_usuario, d.observacion || doc.titulo.slice(0, 200)]);
  await cambiarEstado(id, s, 'EN_MANTENIMIENTO', { id_mantenimiento: p_id_mantenimiento });
  res.json({ id_mantenimiento: p_id_mantenimiento });
}));

rutasIncidencias.post('/:id/fuera-de-servicio', exigir('ADMINISTRADOR'), h(async (req, res) => {
  const s = yo(res);
  const id = oid(req.params.id);
  const doc = await mdb().collection('incidencias').findOne({ _id: id });
  if (!doc) throw new ErrorApp(404, 'Incidencia no encontrada.');
  await call('call sp_fuera_de_servicio($1,$2,true)', [doc.id_habitacion, s.id_usuario]);
  await cambiarEstado(id, s, 'FUERA_DE_SERVICIO');
  res.json({ ok: true });
}));

rutasIncidencias.post('/:id/resolver', h(async (req, res) => {
  const s = yo(res);
  const id = oid(req.params.id);
  const { reactivar } = validar(z.object({ reactivar: z.boolean().default(false) }), req.body ?? {});
  const doc = await mdb().collection('incidencias').findOne({ _id: id });
  if (!doc) throw new ErrorApp(404, 'Incidencia no encontrada.');
  if (reactivar) {
    if (s.rol !== 'ADMINISTRADOR') throw new ErrorApp(403, 'Solo administración devuelve una habitación al servicio.');
    await call('call sp_fuera_de_servicio($1,$2,false)', [doc.id_habitacion, s.id_usuario]);
  }
  await cambiarEstado(id, s, 'RESUELTA', { resuelta: new Date() });
  res.json({ ok: true });
}));

export async function incidenciasActivasPorHabitacion(): Promise<Record<number, { n: number; alta: boolean; titulo: string }>> {
  const filas = await mdb().collection('incidencias').aggregate([
    { $match: { estado: { $ne: 'RESUELTA' } } },
    { $sort: { fecha: -1 } },
    { $group: { _id: { $toInt: '$id_habitacion' }, n: { $sum: 1 }, alta: { $max: { $cond: [{ $eq: ['$gravedad', 'ALTA'] }, 1, 0] } }, titulo: { $first: '$titulo' } } }
  ]).toArray().catch(() => []);
  return Object.fromEntries(filas.map((f) => [f._id, { n: f.n, alta: f.alta === 1, titulo: f.titulo }]));
}

