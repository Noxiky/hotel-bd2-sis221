import { Router } from 'express';
import { z } from 'zod';
import { call, mdb, q, q1 } from '../db.js';
import { ErrorApp, evento, exigir, h, validar, yo } from '../base.js';

export const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'fecha AAAA-MM-DD');

export const SQL_RESERVAS = `
  select r.id_reserva, r.id_huesped, u.nombres || ' ' || u.apellidos as huesped, u.documento,
    r.fecha_llegada, r.fecha_salida, r.fecha_salida - r.fecha_llegada as noches, r.cantidad_personas,
    r.tarifa_aplicada, r.total, r.estado, r.fecha_registro, h.id_habitacion, h.numero, h.piso, t.nombre as tipo,
    case when rr.nombre = 'HUESPED' then 'AUTOSERVICIO' else 'RECEPCION' end as canal,
    case when r.estado = 'CONFIRMADA' then fn_porcentaje_reembolso(r.fecha_llegada) end as reembolso_pct,
    (select m.monto from movimiento_billetera m where m.id_reserva = r.id_reserva and m.tipo = 'REEMBOLSO') as reembolsado
  from reserva r
  join usuario u on u.id_usuario = r.id_huesped
  join usuario ur on ur.id_usuario = r.id_registrado_por
  join rol rr on rr.id_rol = ur.id_rol
  join habitacion h on h.id_habitacion = r.id_habitacion
  join tipo_habitacion t on t.id_tipo = h.id_tipo`;

export async function disponibilidad(llegada: string, salida: string, personas: number) {
  return q(`
    select t.id_tipo, t.nombre, t.capacidad, t.tarifa_noche, t.descripcion,
      count(d.id_habitacion)::int as libres,
      ($2::date - $1::date) as noches,
      t.tarifa_noche * ($2::date - $1::date) as total
    from tipo_habitacion t
    left join fn_habitaciones_disponibles($1::date, $2::date, null, $3) d on d.tipo = t.nombre
    where t.capacidad >= $3
    group by t.id_tipo
    order by t.tarifa_noche`, [llegada, salida, personas]);
}

export async function calificacionesPorTipo() {
  const filas = await mdb().collection('resenas').aggregate([
    { $match: { visible: { $ne: false } } },
    { $group: { _id: '$tipo_habitacion', promedio: { $avg: '$calificacion' }, cantidad: { $sum: 1 } } }
  ]).toArray().catch(() => []);
  return Object.fromEntries(filas.map((f) => [f._id, { promedio: Math.round(f.promedio * 10) / 10, cantidad: f.cantidad }]));
}

const busqueda = z.object({ llegada: fecha, salida: fecha, personas: z.coerce.number().int().min(1).max(6) });
const nuevaReserva = z.object({ id_tipo: z.number().int().positive().optional(), id_habitacion: z.number().int().positive().optional(), llegada: fecha, salida: fecha, personas: z.number().int().min(1).max(6) })
  .refine((x) => x.id_tipo || x.id_habitacion, 'Elige una habitación.');

// cada habitación con su estado para esas fechas (para elegirla en el plano 3D)
export interface HabLibre { id_habitacion: number; numero: string; piso: number; id_tipo: number; tipo: string; capacidad: number; tarifa_noche: number; descripcion: string; noches: number; total: number; libre: boolean; cabe: boolean }
export async function habitacionesLibres(llegada: string, salida: string, personas: number) {
  const filas = await q<HabLibre>(`
    select h.id_habitacion, h.numero, h.piso, t.id_tipo, t.nombre as tipo, t.capacidad, t.tarifa_noche, t.descripcion,
      ($2::date - $1::date) as noches, t.tarifa_noche * ($2::date - $1::date) as total,
      (h.estado <> 'FUERA_DE_SERVICIO' and t.capacidad >= $3
        and not exists (select 1 from reserva r where r.id_habitacion = h.id_habitacion and r.estado in ('CONFIRMADA', 'EN_CURSO')
          and daterange(r.fecha_llegada, r.fecha_salida) && daterange($1::date, $2::date))
        and not exists (select 1 from mantenimiento m where m.id_habitacion = h.id_habitacion
          and daterange(m.fecha_inicio, m.fecha_fin, '[]') && daterange($1::date, $2::date))) as libre,
      t.capacidad >= $3 as cabe
    from habitacion h join tipo_habitacion t on t.id_tipo = h.id_tipo
    where h.estado <> 'FUERA_DE_SERVICIO'
    order by h.piso, h.numero`, [llegada, salida, personas]);
  const notas = await mdb().collection('resenas').aggregate([
    { $match: { visible: { $ne: false } } },
    { $group: { _id: '$id_habitacion', p: { $avg: '$calificacion' }, n: { $sum: 1 }, s: { $avg: '$aspectos.silencio' } } }
  ]).toArray().catch(() => []);
  const m = Object.fromEntries(notas.map((x) => [x._id, x]));
  return filas.map((f) => ({ ...f, calificacion: m[f.id_habitacion] ? { promedio: Math.round(m[f.id_habitacion].p * 10) / 10, cantidad: m[f.id_habitacion].n, silencio: Math.round((m[f.id_habitacion].s ?? 0) * 10) / 10 } : null }));
}

export async function reservar(id_huesped: number, registrado_por: number, d: z.infer<typeof nuevaReserva>) {
  const r = d.id_habitacion
    ? await call<{ p_id_reserva: number }>('call sp_reservar_habitacion($1,$2,$3,$4,$5,$6,null)', [id_huesped, d.id_habitacion, d.llegada, d.salida, d.personas, registrado_por])
    : await call<{ p_id_reserva: number }>('call sp_reservar($1,$2,$3,$4,$5,$6,null)', [id_huesped, d.id_tipo, d.llegada, d.salida, d.personas, registrado_por]);
  return r.p_id_reserva;
}
export { nuevaReserva };

export const rutasHuesped = Router();
rutasHuesped.use(exigir('HUESPED'));

rutasHuesped.get('/resumen', h(async (_req, res) => {
  const s = yo(res);
  const perfil = await q1(`select u.id_usuario, u.nombres, u.apellidos, u.correo, u.documento, u.telefono, b.saldo
    from usuario u join billetera b on b.id_usuario = u.id_usuario where u.id_usuario = $1`, [s.id_usuario]);
  const reservas = await q(`${SQL_RESERVAS} where r.id_huesped = $1 order by r.fecha_llegada desc`, [s.id_usuario]);
  const movimientos = await q(`select m.id_movimiento, m.tipo, m.monto, m.fecha_hora, m.detalle, m.id_reserva
    from movimiento_billetera m join billetera b on b.id_billetera = m.id_billetera
    where b.id_usuario = $1 order by m.fecha_hora desc, m.id_movimiento desc limit 40`, [s.id_usuario]);
  res.json({ perfil, reservas, movimientos });
}));

rutasHuesped.get('/disponibilidad', h(async (req, res) => {
  const b = validar(busqueda, req.query);
  const tipos = await disponibilidad(b.llegada, b.salida, b.personas);
  const notas = await calificacionesPorTipo();
  const libres = tipos.reduce((a, t) => a + Number(t.libres), 0);
  evento('BUSQUEDA', yo(res), { llegada: b.llegada, salida: b.salida, personas: b.personas, resultados: libres,
    tipos_sin_cupo: tipos.filter((t) => Number(t.libres) === 0).map((t) => t.nombre) });
  res.json(tipos.map((t) => ({ ...t, calificacion: notas[t.nombre] ?? null })));
}));

rutasHuesped.get('/habitaciones', h(async (req, res) => {
  const b = validar(busqueda, req.query);
  const habs = await habitacionesLibres(b.llegada, b.salida, b.personas);
  const libres = habs.filter((x) => x.libre);
  evento('BUSQUEDA', yo(res), { llegada: b.llegada, salida: b.salida, personas: b.personas, resultados: libres.length,
    tipos_sin_cupo: [...new Set(habs.filter((x) => x.cabe).map((x) => x.tipo))].filter((t) => !libres.some((l) => l.tipo === t)) });
  res.json(habs);
}));

rutasHuesped.post('/reservas', h(async (req, res) => {
  const s = yo(res);
  const d = validar(nuevaReserva, req.body);
  try {
    const p_id_reserva = await reservar(s.id_usuario, s.id_usuario, d);
    const r = await q1(`${SQL_RESERVAS} where r.id_reserva = $1`, [p_id_reserva]);
    evento('RESERVA', s, { id_reserva: p_id_reserva, id_tipo: d.id_tipo ?? null, id_habitacion: r?.id_habitacion, tipo: r?.tipo, total: r?.total, llegada: d.llegada, noches: r?.noches, eligio_habitacion: !!d.id_habitacion });
    res.status(201).json(r);
  } catch (e: any) {
    evento('RESERVA_FALLIDA', s, { id_tipo: d.id_tipo, llegada: d.llegada, salida: d.salida, codigo: e?.code ?? null });
    throw e;
  }
}));

rutasHuesped.post('/reservas/:id/cancelar', h(async (req, res) => {
  const s = yo(res);
  const id = z.coerce.number().int().parse(req.params.id);
  const r = await q1('select id_huesped from reserva where id_reserva = $1', [id]);
  if (!r || r.id_huesped !== s.id_usuario) throw new ErrorApp(404, 'Reserva no encontrada.');
  const { p_reembolso } = await call<{ p_reembolso: number }>('call sp_cancelar($1,$2,false,null)', [id, s.id_usuario]);
  evento('CANCELACION', s, { id_reserva: id, reembolso: p_reembolso });
  res.json({ reembolso: p_reembolso });
}));

// disponibilidad noche por noche para el calendario de reserva (sin desplegables)
export async function calendarioDisponibilidad(desde: string, dias: number, personas: number) {
  return q(`
    select d::date::text as fecha,
      count(h.id_habitacion) filter (where not exists (
        select 1 from reserva r where r.id_habitacion = h.id_habitacion and r.estado in ('CONFIRMADA', 'EN_CURSO')
        and d::date >= r.fecha_llegada and d::date < r.fecha_salida)
        and not exists (select 1 from mantenimiento m where m.id_habitacion = h.id_habitacion and d::date between m.fecha_inicio and m.fecha_fin))::int as libres,
      min(t.tarifa_noche) as desde
    from generate_series($1::date, $1::date + ($2::int - 1), interval '1 day') d
    cross join habitacion h
    join tipo_habitacion t on t.id_tipo = h.id_tipo and t.capacidad >= $3 and h.estado <> 'FUERA_DE_SERVICIO'
    group by d order by d`, [desde, dias, personas]);
}

rutasHuesped.get('/calendario', h(async (req, res) => {
  const b = validar(z.object({ desde: fecha, dias: z.coerce.number().int().min(7).max(90).default(62), personas: z.coerce.number().int().min(1).max(6).default(1) }), req.query);
  res.json(await calendarioDisponibilidad(b.desde, b.dias, b.personas));
}));
