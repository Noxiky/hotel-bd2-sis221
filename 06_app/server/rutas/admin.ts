import { Router } from 'express';
import { z } from 'zod';
import { call, mdb, q, q1, reloj } from '../db.js';
import { ErrorApp, exigir, h, validar, yo } from '../base.js';
import { fecha } from './huesped.js';
import * as simulador from '../simulador.js';

export const rutasAdmin = Router();
rutasAdmin.use(exigir('ADMINISTRADOR'));

const r1 = (n: number) => Math.round(n * 10) / 10;

rutasAdmin.get('/resumen', h(async (_req, res) => {
  const k = await q1(`select
      fn_ocupacion_dia(fn_hoy()) as ocupacion_hoy,
      (select count(*) from reserva where estado = 'EN_CURSO')::int as en_casa,
      (select count(*) from reserva where estado = 'CONFIRMADA' and fecha_llegada = fn_hoy())::int as llegadas_hoy,
      (select count(*) from reserva where estado = 'CONFIRMADA' and fecha_llegada > fn_hoy())::int as futuras,
      (select coalesce(sum(case when tipo = 'PAGO' then monto when tipo = 'REEMBOLSO' then -monto end), 0)
        from movimiento_billetera where fecha_hora >= fn_ahora() - interval '30 days') as ingreso_30d,
      (select coalesce(sum(saldo), 0) from billetera) as saldo_billeteras,
      (select count(*) from usuario where estado = 'BLOQUEADA')::int as bloqueadas,
      (select count(*) from habitacion where estado = 'FUERA_DE_SERVICIO')::int as fuera_de_servicio`);
  const ocupacion = await q(`select d::date as fecha, fn_ocupacion_dia(d::date) as ocupacion
    from generate_series(fn_hoy() - 6, fn_hoy() + 13, interval '1 day') d`);
  const ingresos = await q(`select to_char(date_trunc('month', fecha_hora), 'YYYY-MM') as mes,
      sum(case when tipo = 'PAGO' then monto when tipo = 'REEMBOLSO' then -monto else 0 end) as neto
    from movimiento_billetera where tipo in ('PAGO', 'REEMBOLSO') group by 1 order by 1`);
  const db = mdb();
  const [incidencias, sinLeer, nota] = await Promise.all([
    db.collection('incidencias').countDocuments({ estado: { $ne: 'RESUELTA' } }),
    db.collection('conversaciones').countDocuments({ 'no_leidos.recepcion': { $gt: 0 } }),
    db.collection('resenas').aggregate([{ $group: { _id: null, p: { $avg: '$calificacion' }, n: { $sum: 1 } } }]).toArray()
  ]);
  res.json({ kpi: { ...k, incidencias, sin_leer: sinLeer, calificacion: nota[0] ? r1(nota[0].p) : null, resenas: nota[0]?.n ?? 0 }, ocupacion, ingresos });
}));

// ---------- entender al cliente: agregaciones MongoDB ----------
rutasAdmin.get('/clientes', h(async (_req, res) => {
  const db = mdb();
  const resenas = db.collection('resenas');
  const [porTipo, aspectos, etiquetas, porMes, silencio, distribucion, bajas] = await Promise.all([
    resenas.aggregate([{ $group: { _id: '$tipo_habitacion', promedio: { $avg: '$calificacion' }, cantidad: { $sum: 1 } } }, { $sort: { promedio: -1 } }]).toArray(),
    resenas.aggregate([
      { $project: { a: { $objectToArray: '$aspectos' } } }, { $unwind: '$a' },
      { $group: { _id: '$a.k', promedio: { $avg: '$a.v' }, cantidad: { $sum: 1 } } }, { $sort: { promedio: 1 } }]).toArray(),
    resenas.aggregate([{ $unwind: '$etiquetas' }, { $group: { _id: '$etiquetas', cantidad: { $sum: 1 }, nota: { $avg: '$calificacion' } } }, { $sort: { cantidad: -1 } }, { $limit: 14 }]).toArray(),
    resenas.aggregate([{ $group: { _id: { $dateToString: { format: '%Y-%m', date: '$estancia.salida' } }, promedio: { $avg: '$calificacion' }, cantidad: { $sum: 1 } } }, { $sort: { _id: 1 } }]).toArray(),
    resenas.aggregate([
      { $match: { 'aspectos.silencio': { $exists: true } } },
      { $group: { _id: '$numero_habitacion', promedio: { $avg: '$aspectos.silencio' }, cantidad: { $sum: 1 } } },
      { $sort: { promedio: 1 } }]).toArray(),
    resenas.aggregate([{ $group: { _id: '$calificacion', cantidad: { $sum: 1 } } }, { $sort: { _id: -1 } }]).toArray(),
    resenas.find({ calificacion: { $lte: 2 } }).sort({ fecha: -1 }).limit(5).toArray()
  ]);
  const incidencias = await db.collection('incidencias').aggregate([
    { $facet: {
      categoria: [{ $group: { _id: '$categoria', cantidad: { $sum: 1 } } }, { $sort: { cantidad: -1 } }],
      habitacion: [{ $group: { _id: '$numero_habitacion', cantidad: { $sum: 1 } } }, { $sort: { cantidad: -1 } }, { $limit: 6 }]
    } }]).toArray();
  const eventos = db.collection('eventos');
  const [embudo, sinCupo, tiposSinCupo] = await Promise.all([
    eventos.aggregate([{ $match: { tipo: { $in: ['BUSQUEDA', 'RESERVA', 'RESERVA_FALLIDA', 'CANCELACION'] } } }, { $group: { _id: '$tipo', cantidad: { $sum: 1 } } }]).toArray(),
    eventos.aggregate([
      { $match: { tipo: 'BUSQUEDA' } },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$fecha' } }, busquedas: { $sum: 1 }, sin_cupo: { $sum: { $cond: [{ $eq: ['$datos.resultados', 0] }, 1, 0] } } } },
      { $sort: { _id: 1 } }]).toArray(),
    eventos.aggregate([{ $match: { tipo: 'BUSQUEDA' } }, { $unwind: '$datos.tipos_sin_cupo' }, { $group: { _id: '$datos.tipos_sin_cupo', cantidad: { $sum: 1 } } }, { $sort: { cantidad: -1 } }]).toArray()
  ]);
  const convs = await db.collection('conversaciones').find({}, { projection: { asunto: 1, mensajes: 1 } }).toArray();
  const asuntos = new Map<string, number>();
  const tiempos: number[] = [];
  for (const c of convs) {
    asuntos.set(c.asunto, (asuntos.get(c.asunto) ?? 0) + 1);
    const primero = c.mensajes?.[0];
    const respuesta = c.mensajes?.find((m: any) => m.autor?.rol !== 'HUESPED');
    if (primero && respuesta) tiempos.push((new Date(respuesta.fecha).getTime() - new Date(primero.fecha).getTime()) / 60000);
  }
  tiempos.sort((a, b) => a - b);
  const e = Object.fromEntries(embudo.map((x) => [x._id, x.cantidad]));
  res.json({
    resenas: {
      por_tipo: porTipo.map((x) => ({ tipo: x._id, promedio: r1(x.promedio), cantidad: x.cantidad })),
      aspectos: aspectos.map((x) => ({ aspecto: x._id, promedio: r1(x.promedio), cantidad: x.cantidad })),
      etiquetas: etiquetas.map((x) => ({ etiqueta: x._id, cantidad: x.cantidad, nota: r1(x.nota) })),
      por_mes: porMes.map((x) => ({ mes: x._id, promedio: r1(x.promedio), cantidad: x.cantidad })),
      silencio: silencio.map((x) => ({ habitacion: x._id, promedio: r1(x.promedio), cantidad: x.cantidad })),
      distribucion: distribucion.map((x) => ({ estrellas: x._id, cantidad: x.cantidad })),
      bajas
    },
    incidencias: {
      categoria: (incidencias[0]?.categoria ?? []).map((x: any) => ({ categoria: x._id, cantidad: x.cantidad })),
      habitacion: (incidencias[0]?.habitacion ?? []).map((x: any) => ({ habitacion: x._id, cantidad: x.cantidad }))
    },
    eventos: {
      busquedas: e.BUSQUEDA ?? 0, reservas: e.RESERVA ?? 0, fallidas: e.RESERVA_FALLIDA ?? 0, cancelaciones: e.CANCELACION ?? 0,
      por_mes: sinCupo.map((x) => ({ mes: x._id, busquedas: x.busquedas, sin_cupo: x.sin_cupo })),
      tipos_sin_cupo: tiposSinCupo.map((x) => ({ tipo: x._id, cantidad: x.cantidad }))
    },
    conversaciones: {
      total: convs.length,
      asuntos: [...asuntos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([asunto, cantidad]) => ({ asunto, cantidad })),
      respuesta_mediana_min: tiempos.length ? Math.round(tiempos[Math.floor(tiempos.length / 2)]) : null
    }
  });
}));

// ---------- cuentas ----------
rutasAdmin.get('/usuarios', h(async (req, res) => {
  const filtros: string[] = [];
  const p: unknown[] = [];
  if (req.query.estado) { p.push(String(req.query.estado)); filtros.push(`u.estado = $${p.length}`); }
  if (req.query.rol) { p.push(String(req.query.rol)); filtros.push(`r.nombre = $${p.length}`); }
  if (req.query.q) { p.push(`%${String(req.query.q).toLowerCase()}%`); filtros.push(`lower(u.nombres || ' ' || u.apellidos || ' ' || u.correo || ' ' || u.documento) like $${p.length}`); }
  res.json(await q(`
    select u.id_usuario, u.nombres, u.apellidos, u.correo, u.documento, u.estado, u.intentos_fallidos, r.nombre as rol,
      (select max(a.fecha_hora) from registro_acceso a where a.id_usuario = u.id_usuario and a.exitoso) as ultimo_acceso,
      (select count(*) from registro_acceso a where a.id_usuario = u.id_usuario and not a.exitoso and a.fecha_hora >= fn_ahora() - interval '24 hours')::int as fallidos_24h
    from usuario u join rol r on r.id_rol = u.id_rol
    ${filtros.length ? 'where ' + filtros.join(' and ') : ''}
    order by (u.estado = 'BLOQUEADA') desc, r.id_rol desc, u.apellidos
    limit 200`, p));
}));

rutasAdmin.get('/accesos', h(async (_req, res) => {
  res.json(await q(`select a.id_acceso, a.fecha_hora, a.exitoso, u.id_usuario, u.nombres || ' ' || u.apellidos as usuario, u.correo, r.nombre as rol
    from registro_acceso a join usuario u on u.id_usuario = a.id_usuario join rol r on r.id_rol = u.id_rol
    order by a.fecha_hora desc, a.id_acceso desc limit 60`));
}));

rutasAdmin.post('/usuarios/:id/desbloquear', h(async (req, res) => {
  await call('call sp_desbloquear_usuario($1,$2)', [z.coerce.number().int().parse(req.params.id), yo(res).id_usuario]);
  res.json({ ok: true });
}));

rutasAdmin.post('/usuarios', h(async (req, res) => {
  const d = validar(z.object({
    nombres: z.string().trim().min(2).max(80), apellidos: z.string().trim().min(2).max(80),
    documento: z.string().trim().min(5).max(20), correo: z.string().trim().email().max(120),
    telefono: z.string().trim().max(20).default(''), contrasena: z.string().min(8).max(200),
    rol: z.enum(['HUESPED', 'RECEPCIONISTA', 'ADMINISTRADOR'])
  }), req.body);
  const { p_id_usuario } = await call<{ p_id_usuario: number }>('call sp_registrar_usuario($1,$2,$3,$4,$5,$6,$7,$8,null)',
    [d.nombres, d.apellidos, d.documento, d.correo, d.telefono, d.contrasena, d.rol, yo(res).id_usuario]);
  res.status(201).json({ id_usuario: p_id_usuario });
}));

// ---------- ajustes del hotel ----------
rutasAdmin.get('/config', h(async (_req, res) => {
  const tipos = await q(`select t.id_tipo, t.nombre, t.capacidad, t.tarifa_noche, t.descripcion,
      (select count(*) from habitacion h where h.id_tipo = t.id_tipo)::int as habitaciones
    from tipo_habitacion t order by t.tarifa_noche`);
  const habitaciones = await q(`select h.id_habitacion, h.numero, h.piso, h.estado, h.id_tipo, t.nombre as tipo,
      (exists (select 1 from reserva r where r.id_habitacion = h.id_habitacion)
        or exists (select 1 from mantenimiento m where m.id_habitacion = h.id_habitacion)
        or exists (select 1 from historial_estado_habitacion x where x.id_habitacion = h.id_habitacion)
        or exists (select 1 from incidencia i where i.id_habitacion = h.id_habitacion)) as con_historial
    from habitacion h join tipo_habitacion t on t.id_tipo = h.id_tipo order by h.piso, h.numero`);
  const tiposMantenimiento = await q(`select id_tipo_mantenimiento, nombre, descripcion, duracion_estimada_dias from tipo_mantenimiento order by nombre`);
  res.json({ tipos, habitaciones, tipos_mantenimiento: tiposMantenimiento });
}));

const tipo = z.object({ capacidad: z.number().int().min(1).max(6), tarifa_noche: z.number().positive().max(100000), descripcion: z.string().trim().max(300).default('') });

rutasAdmin.post('/tipos', h(async (req, res) => {
  const d = validar(tipo.extend({ nombre: z.string().trim().min(3).max(40) }), req.body);
  const { p_id_tipo } = await call<{ p_id_tipo: number }>('call sp_crear_tipo_habitacion($1,$2,$3,$4,$5,null)', [d.nombre, d.capacidad, d.tarifa_noche, d.descripcion, yo(res).id_usuario]);
  res.status(201).json({ id_tipo: p_id_tipo });
}));

rutasAdmin.patch('/tipos/:id', h(async (req, res) => {
  const d = validar(tipo, req.body);
  await call('call sp_actualizar_tipo_habitacion($1,$2,$3,$4,$5)', [z.coerce.number().int().parse(req.params.id), d.capacidad, d.tarifa_noche, d.descripcion, yo(res).id_usuario]);
  res.json({ ok: true });
}));

rutasAdmin.post('/habitaciones', h(async (req, res) => {
  const d = validar(z.object({ numero: z.string().trim().regex(/^[0-9A-Za-z-]{1,5}$/), piso: z.number().int().min(1).max(60), id_tipo: z.number().int().positive() }), req.body);
  const { p_id_habitacion } = await call<{ p_id_habitacion: number }>('call sp_crear_habitacion($1,$2,$3,$4,null)', [d.numero, d.piso, d.id_tipo, yo(res).id_usuario]);
  res.status(201).json({ id_habitacion: p_id_habitacion });
}));

rutasAdmin.post('/habitaciones/:id/servicio', h(async (req, res) => {
  const { retirar } = validar(z.object({ retirar: z.boolean() }), req.body);
  await call('call sp_fuera_de_servicio($1,$2,$3)', [z.coerce.number().int().parse(req.params.id), yo(res).id_usuario, retirar]);
  res.json({ ok: true });
}));

rutasAdmin.delete('/habitaciones/:id', h(async (req, res) => {
  await call('call sp_eliminar_habitacion($1,$2)', [z.coerce.number().int().parse(req.params.id), yo(res).id_usuario]);
  res.json({ ok: true });
}));

rutasAdmin.post('/tipos-mantenimiento', h(async (req, res) => {
  const d = validar(z.object({ nombre: z.string().trim().min(3).max(40), descripcion: z.string().trim().max(300).default(''), duracion_estimada_dias: z.number().int().min(1).max(30) }), req.body);
  const { p_id_tipo_mantenimiento } = await call<{ p_id_tipo_mantenimiento: number }>('call sp_crear_tipo_mantenimiento($1,$2,$3,$4,null)', [d.nombre, d.descripcion, d.duracion_estimada_dias, yo(res).id_usuario]);
  res.status(201).json({ id_tipo_mantenimiento: p_id_tipo_mantenimiento });
}));

// ---------- mantenimiento ----------
rutasAdmin.get('/mantenimientos', h(async (_req, res) => {
  res.json(await q(`select m.id_mantenimiento, m.fecha_inicio, m.fecha_fin, m.observacion, h.id_habitacion, h.numero, h.estado as estado_habitacion,
      tm.nombre as tipo, u.nombres || ' ' || u.apellidos as administrador,
      case when m.fecha_fin < fn_hoy() then 'TERMINADO' when m.fecha_inicio > fn_hoy() then 'PROGRAMADO' else 'EN_CURSO' end as situacion,
      (select i.id_documento from incidencia i where i.id_mantenimiento = m.id_mantenimiento) as id_documento
    from mantenimiento m join habitacion h on h.id_habitacion = m.id_habitacion
    join tipo_mantenimiento tm on tm.id_tipo_mantenimiento = m.id_tipo_mantenimiento
    join usuario u on u.id_usuario = m.id_administrador
    order by (m.fecha_fin >= fn_hoy()) desc, m.fecha_inicio desc limit 60`));
}));

rutasAdmin.post('/mantenimientos', h(async (req, res) => {
  const d = validar(z.object({ id_habitacion: z.number().int().positive(), id_tipo_mantenimiento: z.number().int().positive(), inicio: fecha, fin: fecha, observacion: z.string().trim().max(200).default('') }), req.body);
  const { p_id_mantenimiento } = await call<{ p_id_mantenimiento: number }>('call sp_programar_mantenimiento($1,$2,$3,$4,$5,$6,null)',
    [d.id_habitacion, d.id_tipo_mantenimiento, d.inicio, d.fin, yo(res).id_usuario, d.observacion || null]);
  res.status(201).json({ id_mantenimiento: p_id_mantenimiento });
}));

rutasAdmin.post('/mantenimientos/:id/finalizar', h(async (req, res) => {
  const id = z.coerce.number().int().parse(req.params.id);
  await call('call sp_finalizar_mantenimiento($1,$2)', [id, yo(res).id_usuario]);
  await mdb().collection('incidencias').updateOne({ id_mantenimiento: id, estado: 'EN_MANTENIMIENTO' }, {
    $set: { estado: 'RESUELTA', resuelta: new Date() },
    $push: { historial: { estado: 'RESUELTA', fecha: new Date(), id_usuario: yo(res).id_usuario, nombre: yo(res).nombre, rol: 'ADMINISTRADOR' } } as any
  });
  res.json({ ok: true });
}));

// ---------- reloj de pruebas ----------
rutasAdmin.put('/reloj', h(async (req, res) => {
  const { valor } = validar(z.object({ valor: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).nullable() }), req.body);
  if (valor && Number.isNaN(Date.parse(valor))) throw new ErrorApp(400, 'Fecha inválida.');
  if (simulador.info().fase !== 'libre') throw new ErrorApp(409, 'Deshaz o conserva la simulación antes de cambiar el reloj.');
  reloj.set(valor ? valor.replace('T', ' ') + ':00' : null);
  res.json({ reloj_pruebas: reloj.get() });
}));

// ---------- simulador ----------
rutasAdmin.get('/simulador', (_req, res) => { res.json(simulador.info()); });
rutasAdmin.post('/simulador/iniciar', h(async (req, res) => {
  const { minutos } = validar(z.object({ minutos: z.number().int().min(1).max(10).default(2) }), req.body ?? {});
  try { res.json(await simulador.iniciar(minutos)); } catch (e: any) { throw new ErrorApp(409, e.message); }
}));
rutasAdmin.post('/simulador/pausar', (_req, res) => { res.json(simulador.pausar()); });
rutasAdmin.post('/simulador/deshacer', h(async (_req, res) => { res.json(await simulador.deshacer()); }));
rutasAdmin.post('/simulador/conservar', h(async (_req, res) => { res.json(await simulador.conservar()); }));
