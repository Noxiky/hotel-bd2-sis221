import { Router } from 'express';
import { z } from 'zod';
import { call, q, q1 } from '../db.js';
import { exigir, h, validar, yo } from '../base.js';

// personal de piso (tabla empleado) y tareas con plazo (tabla tarea, vista v_tarea) · script 05_nosql/23_personal_tareas.sql
export const rutasTareas = Router();
rutasTareas.use(exigir('RECEPCIONISTA', 'ADMINISTRADOR'));

const SQL_TAREA = `select id_tarea, id_empleado, empleado, cargo, id_habitacion, habitacion, tipo, descripcion, id_mantenimiento,
  fecha_asignacion, minutos_plazo, fecha_limite, fecha_fin, estado, situacion, minutos_usados from v_tarea`;

// equipo con su tarea abierta y cómo cumple los plazos (últimos 30 días)
rutasTareas.get('/empleados', h(async (_req, res) => {
  const empleados = await q(`
    select e.id_empleado, e.nombres, e.apellidos, e.documento, e.telefono, e.cargo, e.turno, e.estado, e.fecha_ingreso,
      (select row_to_json(v) from (${SQL_TAREA}) v where v.id_empleado = e.id_empleado and v.estado = 'PENDIENTE' limit 1) as tarea,
      (select count(*) from v_tarea v where v.id_empleado = e.id_empleado and v.estado = 'TERMINADA' and v.fecha_fin >= fn_ahora() - interval '30 days')::int as terminadas,
      (select round(100.0 * avg((v.situacion = 'A_TIEMPO')::int)) from v_tarea v where v.id_empleado = e.id_empleado and v.estado = 'TERMINADA' and v.fecha_fin >= fn_ahora() - interval '30 days')::int as a_tiempo,
      (select round(avg(v.minutos_usados)) from v_tarea v where v.id_empleado = e.id_empleado and v.estado = 'TERMINADA' and v.tipo <> 'MANTENIMIENTO' and v.fecha_fin >= fn_ahora() - interval '30 days')::int as promedio_min
    from empleado e
    order by e.estado, e.cargo, e.nombres`);
  const ahora = await q1<{ ahora: string }>('select fn_ahora() as ahora');
  res.json({ empleados, ahora: ahora?.ahora });
}));

// tareas abiertas y las cerradas en las últimas 48 h del hotel
rutasTareas.get('/', h(async (req, res) => {
  const { id_habitacion } = validar(z.object({ id_habitacion: z.coerce.number().int().optional() }), req.query);
  const filtro = id_habitacion ? 'and id_habitacion = $1' : '';
  const params = id_habitacion ? [id_habitacion] : [];
  const abiertas = await q(`${SQL_TAREA} where estado = 'PENDIENTE' ${filtro} order by fecha_limite`, params);
  const cerradas = await q(`${SQL_TAREA} where estado <> 'PENDIENTE' and fecha_fin >= fn_ahora() - interval '48 hours' ${filtro} order by fecha_fin desc limit 20`, params);
  const resumen = await q1(`select
      count(*) filter (where estado = 'PENDIENTE')::int as abiertas,
      count(*) filter (where situacion = 'VENCIDA')::int as vencidas,
      count(*) filter (where situacion = 'POR_VENCER')::int as por_vencer,
      round(100.0 * avg((situacion = 'A_TIEMPO')::int) filter (where estado = 'TERMINADA' and fecha_fin >= fn_ahora() - interval '30 days'))::int as cumplimiento
    from v_tarea`);
  const ahora = await q1<{ ahora: string }>('select fn_ahora() as ahora');
  res.json({ abiertas, cerradas, resumen, ahora: ahora?.ahora });
}));

// habitaciones donde se puede asignar cada tipo de tarea
rutasTareas.get('/habitaciones', h(async (_req, res) => {
  res.json(await q(`select h.id_habitacion, h.numero, h.piso, h.estado, t.nombre as tipo,
      exists (select 1 from mantenimiento m where m.id_habitacion = h.id_habitacion and fn_hoy() between m.fecha_inicio and m.fecha_fin) as con_mantenimiento,
      array(select v.tipo from tarea v where v.id_habitacion = h.id_habitacion and v.estado = 'PENDIENTE') as tareas_abiertas
    from habitacion h join tipo_habitacion t on t.id_tipo = h.id_tipo
    where h.estado <> 'FUERA_DE_SERVICIO' order by h.piso, h.numero`));
}));

rutasTareas.post('/', h(async (req, res) => {
  const d = validar(z.object({
    id_empleado: z.number().int().positive(),
    id_habitacion: z.number().int().positive(),
    tipo: z.enum(['LIMPIEZA', 'MANTENIMIENTO', 'CONSERJERIA']),
    minutos: z.number().int().min(10).max(10080),
    descripcion: z.string().trim().max(200).optional()
  }), req.body);
  const r = await call<{ p_id_tarea: number }>('call sp_asignar_tarea($1,$2,$3,$4,$5,$6,null)',
    [d.id_empleado, d.id_habitacion, d.tipo, d.minutos, yo(res).id_usuario, d.descripcion ?? null]);
  res.json(await q1(`${SQL_TAREA} where id_tarea = $1`, [r.p_id_tarea]));
}));

rutasTareas.post('/:id/terminar', h(async (req, res) => {
  const id = z.coerce.number().int().parse(req.params.id);
  await call('call sp_terminar_tarea($1,$2)', [id, yo(res).id_usuario]);
  res.json(await q1(`${SQL_TAREA} where id_tarea = $1`, [id]));
}));

rutasTareas.post('/:id/cancelar', h(async (req, res) => {
  const id = z.coerce.number().int().parse(req.params.id);
  await call('call sp_cancelar_tarea($1,$2)', [id, yo(res).id_usuario]);
  res.json({ ok: true });
}));

// alta y baja de empleados: solo administración
rutasTareas.post('/empleados', exigir('ADMINISTRADOR'), h(async (req, res) => {
  const d = validar(z.object({
    nombres: z.string().trim().min(2).max(60),
    apellidos: z.string().trim().min(2).max(60),
    documento: z.string().trim().min(4).max(20),
    telefono: z.string().trim().max(20).optional(),
    cargo: z.enum(['LIMPIEZA', 'MANTENIMIENTO', 'CONSERJE']),
    turno: z.enum(['MANANA', 'TARDE', 'NOCHE'])
  }), req.body);
  const r = await call<{ p_id_empleado: number }>('call sp_registrar_empleado($1,$2,$3,$4,$5,$6,$7,null)',
    [d.nombres, d.apellidos, d.documento, d.telefono ?? null, d.cargo, d.turno, yo(res).id_usuario]);
  res.json({ id_empleado: r.p_id_empleado });
}));

rutasTareas.post('/empleados/:id/estado', exigir('ADMINISTRADOR'), h(async (req, res) => {
  const id = z.coerce.number().int().parse(req.params.id);
  const { activo } = validar(z.object({ activo: z.boolean() }), req.body);
  await call('call sp_cambiar_estado_empleado($1,$2,$3)', [id, activo, yo(res).id_usuario]);
  res.json({ ok: true });
}));
