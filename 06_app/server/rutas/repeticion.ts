import { Router } from 'express';
import { z } from 'zod';
import { mdb, q } from '../db.js';
import { exigir, h, validar } from '../base.js';
import { fecha } from './huesped.js';

// Repetición de un día ya ocurrido: solo lectura. Reconstruye, desde los registros de hotel_db y MongoDB,
// todo lo que pasó ese día en orden de hora, más el estado de cada habitación al empezar el día.
export const rutasRepeticion = Router();
rutasRepeticion.use(exigir('ADMINISTRADOR', 'RECEPCIONISTA'));

interface Ev { t: string; tipo: string; texto: string; nivel: 'ok' | 'info' | 'aviso' | 'alerta'; id_habitacion?: number; estado?: string; monto?: number; huesped?: string }

const bs = (n: number) => 'Bs ' + Math.round(n).toLocaleString('es-BO');
const iso = (d: Date) => { const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };

// días recientes con su cantidad de movimientos, para elegir uno con actividad
rutasRepeticion.get('/dias', h(async (_req, res) => {
  res.json(await q(`
    select d::date::text as dia,
      (select count(*) from historial_estado_habitacion x where x.fecha_hora >= d and x.fecha_hora < d + interval '1 day')::int
      + (select count(*) from movimiento_billetera m where m.fecha_hora >= d and m.fecha_hora < d + interval '1 day')::int as eventos
    from generate_series(fn_hoy() - 240, fn_hoy(), interval '1 day') d
    order by d desc`).then((l) => l.filter((x) => x.eventos > 0).slice(0, 14)));
}));

rutasRepeticion.get('/', h(async (req, res) => {
  const { dia } = validar(z.object({ dia: fecha }), req.query);
  const habitaciones = await q(`
    select h.id_habitacion, h.numero, h.piso, t.nombre as tipo,
      coalesce(
        (select x.estado_nuevo from historial_estado_habitacion x where x.id_habitacion = h.id_habitacion and x.fecha_hora < $1::date order by x.fecha_hora desc, x.id_historial desc limit 1),
        (select x.estado_anterior from historial_estado_habitacion x where x.id_habitacion = h.id_habitacion order by x.fecha_hora, x.id_historial limit 1),
        h.estado) as estado,
      (select u.nombres || ' ' || u.apellidos from estancia e join reserva r on r.id_reserva = e.id_reserva join usuario u on u.id_usuario = r.id_huesped
        where e.id_habitacion = h.id_habitacion and e.fecha_hora_ingreso < $1::date and (e.fecha_hora_salida is null or e.fecha_hora_salida >= $1::date) limit 1) as huesped
    from habitacion h join tipo_habitacion t on t.id_tipo = h.id_tipo
    order by h.piso, h.numero`, [dia]);
  const ev: Ev[] = [];
  const nom = new Map(habitaciones.map((x) => [x.id_habitacion, x.numero]));

  for (const x of await q(`select x.id_habitacion, x.estado_anterior, x.estado_nuevo, x.fecha_hora, u.nombres as usuario from historial_estado_habitacion x
      join usuario u on u.id_usuario = x.id_usuario where x.fecha_hora >= $1::date and x.fecha_hora < $1::date + 1 order by x.fecha_hora, x.id_historial`, [dia])) {
    const txt: Record<string, string> = { EN_LIMPIEZA: 'pasa a limpieza', DISPONIBLE: x.estado_anterior === 'EN_LIMPIEZA' ? 'limpieza terminada, disponible' : 'vuelve a disponible', OCUPADA: 'ocupada', MANTENIMIENTO: 'entra a mantenimiento', FUERA_DE_SERVICIO: 'fuera de servicio' };
    ev.push({ t: x.fecha_hora, tipo: 'ESTADO', id_habitacion: x.id_habitacion, estado: x.estado_nuevo, nivel: x.estado_nuevo === 'DISPONIBLE' ? 'ok' : x.estado_nuevo === 'OCUPADA' ? 'info' : x.estado_nuevo === 'FUERA_DE_SERVICIO' ? 'alerta' : 'aviso',
      texto: `${nom.get(x.id_habitacion)} ${txt[x.estado_nuevo] ?? x.estado_nuevo.toLowerCase()} · ${x.usuario}` });
  }
  for (const x of await q(`select e.id_habitacion, e.fecha_hora_ingreso as t, u.nombres || ' ' || u.apellidos as huesped, r.id_reserva, rr.nombres as recep
      from estancia e join reserva r on r.id_reserva = e.id_reserva join usuario u on u.id_usuario = r.id_huesped join usuario rr on rr.id_usuario = e.id_recepcionista_ingreso
      where e.fecha_hora_ingreso >= $1::date and e.fecha_hora_ingreso < $1::date + 1`, [dia]))
    ev.push({ t: x.t, tipo: 'INGRESO', id_habitacion: x.id_habitacion, huesped: x.huesped, nivel: 'ok', texto: `Ingreso · ${x.huesped} → ${nom.get(x.id_habitacion)} (#${x.id_reserva}) · ${x.recep}` });
  for (const x of await q(`select e.id_habitacion, e.fecha_hora_salida as t, u.nombres || ' ' || u.apellidos as huesped, r.id_reserva
      from estancia e join reserva r on r.id_reserva = e.id_reserva join usuario u on u.id_usuario = r.id_huesped
      where e.fecha_hora_salida >= $1::date and e.fecha_hora_salida < $1::date + 1`, [dia]))
    ev.push({ t: x.t, tipo: 'SALIDA', id_habitacion: x.id_habitacion, huesped: x.huesped, nivel: 'info', texto: `Salida · ${x.huesped} deja la ${nom.get(x.id_habitacion)}` });
  for (const x of await q(`select m.tipo, m.monto, m.fecha_hora as t, m.id_reserva, u.nombres || ' ' || u.apellidos as huesped, rr.nombres as responsable, rol.nombre as rol_resp
      from movimiento_billetera m join billetera b on b.id_billetera = m.id_billetera join usuario u on u.id_usuario = b.id_usuario
      join usuario rr on rr.id_usuario = m.id_responsable join rol on rol.id_rol = rr.id_rol
      where m.fecha_hora >= $1::date and m.fecha_hora < $1::date + 1 order by m.fecha_hora`, [dia])) {
    const txt: Record<string, string> = {
      PAGO: `Reserva #${x.id_reserva} pagada · ${x.huesped}${x.rol_resp === 'HUESPED' ? ' (por la app)' : ` (en recepción, ${x.responsable})`}`,
      REEMBOLSO: `Cancelación #${x.id_reserva} · reembolso a ${x.huesped}`,
      RECARGA: `Recarga · ${x.huesped} · ${x.responsable}`, RETIRO: `Retiro en efectivo · ${x.huesped}`, AJUSTE: `Ajuste · ${x.huesped}`
    };
    ev.push({ t: x.t, tipo: x.tipo, monto: x.tipo === 'RETIRO' || x.tipo === 'REEMBOLSO' ? -x.monto : x.monto, nivel: x.tipo === 'PAGO' || x.tipo === 'RECARGA' ? 'ok' : 'aviso',
      texto: `${txt[x.tipo]} · ${bs(x.monto)}` });
  }
  for (const x of await q(`select r.id_reserva, r.id_habitacion, u.nombres || ' ' || u.apellidos as huesped from reserva r join usuario u on u.id_usuario = r.id_huesped
      where r.estado = 'NO_PRESENTADA' and r.fecha_llegada = $1::date`, [dia]))
    ev.push({ t: `${dia}T23:59:00`, tipo: 'NO_PRESENTADA', id_habitacion: x.id_habitacion, nivel: 'aviso', texto: `No se presentó · ${x.huesped} (#${x.id_reserva}) · sin reembolso` });
  for (const x of await q(`select a.fecha_hora as t, u.nombres || ' ' || u.apellidos as usuario from registro_acceso a join usuario u on u.id_usuario = a.id_usuario
      where not a.exitoso and a.fecha_hora >= $1::date and a.fecha_hora < $1::date + 1`, [dia]))
    ev.push({ t: x.t, tipo: 'ACCESO_FALLIDO', nivel: 'aviso', texto: `Contraseña incorrecta · ${x.usuario}` });

  const NOMBRE_TAREA: Record<string, string> = { LIMPIEZA: 'limpieza', MANTENIMIENTO: 'mantenimiento', CONSERJERIA: 'conserjería' };
  for (const x of await q(`select id_habitacion, habitacion, tipo, empleado, minutos_plazo, fecha_asignacion, fecha_fin, estado, situacion, minutos_usados
      from v_tarea where (fecha_asignacion >= $1::date and fecha_asignacion < $1::date + 1) or (fecha_fin >= $1::date and fecha_fin < $1::date + 1)`, [dia])) {
    const asig = String(x.fecha_asignacion).replace(' ', 'T');
    if (asig.slice(0, 10) === dia)
      ev.push({ t: asig, tipo: 'TAREA', id_habitacion: x.id_habitacion, nivel: 'info', texto: `Tarea · ${NOMBRE_TAREA[x.tipo]} de la ${x.habitacion} para ${x.empleado} · plazo ${x.minutos_plazo} min` });
    const fin = x.fecha_fin ? String(x.fecha_fin).replace(' ', 'T') : null;
    if (fin && fin.slice(0, 10) === dia && x.estado === 'TERMINADA')
      ev.push({ t: fin, tipo: 'TAREA_FIN', id_habitacion: x.id_habitacion, nivel: x.situacion === 'A_TIEMPO' ? 'ok' : 'aviso',
        texto: `${x.empleado.split(' ')[0]} terminó la ${NOMBRE_TAREA[x.tipo]} de la ${x.habitacion} · ${x.minutos_usados} de ${x.minutos_plazo} min${x.situacion === 'A_TIEMPO' ? '' : ' · con retraso'}` });
  }

  // MongoDB
  const ini = new Date(`${dia}T00:00:00`), fin = new Date(ini.getTime() + 86400000);
  const db = mdb();
  const [inc, conv, rsn] = await Promise.all([
    db.collection('incidencias').find({ fecha: { $gte: ini, $lt: fin } }).toArray().catch(() => []),
    db.collection('conversaciones').find({ creado: { $gte: ini, $lt: fin } }).toArray().catch(() => []),
    db.collection('resenas').find({ fecha: { $gte: ini, $lt: fin } }).toArray().catch(() => [])
  ]);
  inc.forEach((x) => ev.push({ t: iso(x.fecha), tipo: 'INCIDENCIA', id_habitacion: Number(x.id_habitacion), nivel: x.gravedad === 'ALTA' ? 'alerta' : 'aviso', texto: `Incidencia · ${x.numero_habitacion} · ${x.titulo}` }));
  conv.forEach((x) => ev.push({ t: iso(x.creado), tipo: 'MENSAJE', nivel: 'info', texto: `Mensaje · ${x.nombre_huesped}: ${String(x.asunto).toLowerCase()}` }));
  rsn.forEach((x) => ev.push({ t: iso(x.fecha), tipo: 'RESENA', id_habitacion: Number(x.id_habitacion), nivel: x.calificacion <= 2 ? 'alerta' : x.calificacion === 3 ? 'aviso' : 'ok',
    texto: `Reseña ${'★'.repeat(x.calificacion)}${'☆'.repeat(5 - x.calificacion)} · ${x.numero_habitacion} · ${String(x.nombre_huesped).split(' ')[0]}` }));

  ev.sort((a, b) => a.t.localeCompare(b.t));
  res.json({ dia, habitaciones, eventos: ev });
}));
