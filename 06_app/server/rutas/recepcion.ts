import { Router } from 'express';
import { z } from 'zod';
import { call, q, q1 } from '../db.js';
import { evento, exigir, h, validar, yo } from '../base.js';
import { SQL_RESERVAS, calendarioDisponibilidad, habitacionesLibres, nuevaReserva, reservar, calificacionesPorTipo, disponibilidad, fecha } from './huesped.js';
import { incidenciasActivasPorHabitacion } from './nosql.js';

export const rutasRecepcion = Router();
rutasRecepcion.use(exigir('RECEPCIONISTA', 'ADMINISTRADOR'));

rutasRecepcion.get('/tablero', h(async (_req, res) => {
  const habitaciones = await q(`
    select h.id_habitacion, h.numero, h.piso, h.estado, t.nombre as tipo, t.capacidad,
      r.id_reserva, r.fecha_salida, u.nombres || ' ' || u.apellidos as huesped,
      (select tm.nombre || ' hasta ' || to_char(m.fecha_fin, 'DD/MM') from mantenimiento m
        join tipo_mantenimiento tm on tm.id_tipo_mantenimiento = m.id_tipo_mantenimiento
        where m.id_habitacion = h.id_habitacion and fn_hoy() between m.fecha_inicio and m.fecha_fin limit 1) as mantenimiento,
      (select min(r2.fecha_llegada) from reserva r2 where r2.id_habitacion = h.id_habitacion and r2.estado = 'CONFIRMADA' and r2.fecha_llegada >= fn_hoy()) as proxima_llegada,
      (select json_build_object('id_tarea', v.id_tarea, 'tipo', v.tipo, 'empleado', v.empleado, 'fecha_limite', v.fecha_limite, 'minutos_plazo', v.minutos_plazo, 'situacion', v.situacion)
        from v_tarea v where v.id_habitacion = h.id_habitacion and v.estado = 'PENDIENTE' order by v.fecha_limite limit 1) as tarea
    from habitacion h
    join tipo_habitacion t on t.id_tipo = h.id_tipo
    left join reserva r on r.id_habitacion = h.id_habitacion and r.estado = 'EN_CURSO'
    left join usuario u on u.id_usuario = r.id_huesped
    order by h.piso, h.numero`);
  const inc = await incidenciasActivasPorHabitacion();
  const llegadas = await q(`${SQL_RESERVAS} where r.estado = 'CONFIRMADA' and r.fecha_llegada = fn_hoy() order by h.numero`);
  const salidas = await q(`${SQL_RESERVAS} where r.estado = 'EN_CURSO' and r.fecha_salida <= fn_hoy() order by r.fecha_salida, h.numero`);
  const proximas = await q(`${SQL_RESERVAS} where r.estado = 'CONFIRMADA' and r.fecha_llegada > fn_hoy() and r.fecha_llegada <= fn_hoy() + 7 order by r.fecha_llegada, h.numero`);
  const ocupacion = await q1('select fn_ocupacion_dia(fn_hoy()) as hoy, fn_hoy() as fecha, fn_ahora() as ahora');
  res.json({ habitaciones: habitaciones.map((h) => ({ ...h, incidencias: inc[h.id_habitacion]?.n ?? 0, incidencia_alta: inc[h.id_habitacion]?.alta ?? false, incidencia_titulo: inc[h.id_habitacion]?.titulo ?? null })), llegadas, salidas, proximas, ocupacion });
}));

const idReserva = z.object({ id_reserva: z.number().int().positive() });

rutasRecepcion.post('/ingreso', h(async (req, res) => {
  const d = validar(idReserva.extend({ documento: z.string().trim().min(3).max(20) }), req.body);
  const { p_numero_habitacion } = await call<{ p_numero_habitacion: string }>('call sp_registrar_ingreso($1,$2,$3,null)', [d.id_reserva, yo(res).id_usuario, d.documento]);
  res.json({ numero: p_numero_habitacion });
}));

rutasRecepcion.post('/salida', h(async (req, res) => {
  const d = validar(idReserva, req.body);
  await call('call sp_registrar_salida($1,$2)', [d.id_reserva, yo(res).id_usuario]);
  res.json({ ok: true });
}));

rutasRecepcion.post('/limpieza/:id', h(async (req, res) => {
  await call('call sp_terminar_limpieza($1,$2)', [z.coerce.number().int().parse(req.params.id), yo(res).id_usuario]);
  res.json({ ok: true });
}));

rutasRecepcion.get('/huespedes', h(async (req, res) => {
  const texto = `%${String(req.query.q ?? '').trim().toLowerCase()}%`;
  res.json(await q(`
    select u.id_usuario, u.nombres, u.apellidos, u.documento, u.correo, u.telefono, u.estado, b.saldo,
      (select count(*) from reserva r where r.id_huesped = u.id_usuario and r.estado = 'FINALIZADA')::int as estancias,
      (select count(*) from reserva r where r.id_huesped = u.id_usuario and r.estado in ('CONFIRMADA', 'EN_CURSO'))::int as vigentes
    from usuario u
    join rol r on r.id_rol = u.id_rol and r.nombre = 'HUESPED'
    join billetera b on b.id_usuario = u.id_usuario
    where lower(u.nombres || ' ' || u.apellidos || ' ' || u.documento || ' ' || u.correo) like $1
    order by u.apellidos, u.nombres
    limit 40`, [texto]));
}));

rutasRecepcion.get('/huespedes/:id', h(async (req, res) => {
  const id = z.coerce.number().int().parse(req.params.id);
  const perfil = await q1(`select u.id_usuario, u.nombres, u.apellidos, u.documento, u.correo, u.telefono, u.estado, b.saldo
    from usuario u join billetera b on b.id_usuario = u.id_usuario where u.id_usuario = $1`, [id]);
  const reservas = await q(`${SQL_RESERVAS} where r.id_huesped = $1 order by r.fecha_llegada desc limit 20`, [id]);
  const movimientos = await q(`select m.id_movimiento, m.tipo, m.monto, m.fecha_hora, m.detalle, m.id_reserva
    from movimiento_billetera m join billetera b on b.id_billetera = m.id_billetera where b.id_usuario = $1
    order by m.fecha_hora desc, m.id_movimiento desc limit 15`, [id]);
  res.json({ perfil, reservas, movimientos });
}));

const monto = z.object({ id_huesped: z.number().int().positive(), monto: z.number().positive().max(20000) });

rutasRecepcion.post('/recarga', h(async (req, res) => {
  const d = validar(monto, req.body);
  const { p_saldo } = await call<{ p_saldo: number }>('call sp_recargar_billetera($1,$2,$3,null)', [d.id_huesped, d.monto, yo(res).id_usuario]);
  res.json({ saldo: p_saldo });
}));

rutasRecepcion.post('/retiro', h(async (req, res) => {
  const d = validar(monto, req.body);
  const { p_saldo } = await call<{ p_saldo: number }>('call sp_retirar_efectivo($1,$2,$3,null)', [d.id_huesped, d.monto, yo(res).id_usuario]);
  res.json({ saldo: p_saldo });
}));

rutasRecepcion.post('/huespedes', h(async (req, res) => {
  const d = validar(z.object({
    nombres: z.string().trim().min(2).max(80), apellidos: z.string().trim().min(2).max(80),
    documento: z.string().trim().min(5).max(20), correo: z.string().trim().email().max(120),
    telefono: z.string().trim().max(20).default(''), contrasena: z.string().min(8).max(200)
  }), req.body);
  const { p_id_usuario } = await call<{ p_id_usuario: number }>('call sp_registrar_usuario($1,$2,$3,$4,$5,$6,$7,$8,null)',
    [d.nombres, d.apellidos, d.documento, d.correo, d.telefono, d.contrasena, 'HUESPED', yo(res).id_usuario]);
  res.status(201).json({ id_usuario: p_id_usuario });
}));

rutasRecepcion.get('/disponibilidad', h(async (req, res) => {
  const b = validar(z.object({ llegada: fecha, salida: fecha, personas: z.coerce.number().int().min(1).max(6) }), req.query);
  const notas = await calificacionesPorTipo();
  res.json((await disponibilidad(b.llegada, b.salida, b.personas)).map((t) => ({ ...t, calificacion: notas[t.nombre] ?? null })));
}));

rutasRecepcion.post('/reservas', h(async (req, res) => {
  const s = yo(res);
  const d = validar(nuevaReserva.and(z.object({ id_huesped: z.number().int().positive() })), req.body);
  const p_id_reserva = await reservar(d.id_huesped, s.id_usuario, d);
  evento('RESERVA', { id_usuario: d.id_huesped, rol: 'HUESPED' }, { id_reserva: p_id_reserva, id_tipo: d.id_tipo, canal: 'RECEPCION', registrado_por: s.id_usuario });
  res.status(201).json(await q1(`${SQL_RESERVAS} where r.id_reserva = $1`, [p_id_reserva]));
}));

rutasRecepcion.post('/reservas/:id/cancelar', h(async (req, res) => {
  const id = z.coerce.number().int().parse(req.params.id);
  const { por_hotel } = validar(z.object({ por_hotel: z.boolean().default(false) }), req.body ?? {});
  const { p_reembolso } = await call<{ p_reembolso: number }>('call sp_cancelar($1,$2,$3,null)', [id, yo(res).id_usuario, por_hotel]);
  res.json({ reembolso: p_reembolso });
}));

rutasRecepcion.get('/calendario-disponibilidad', h(async (req, res) => {
  const b = validar(z.object({ desde: fecha, dias: z.coerce.number().int().min(7).max(90).default(62), personas: z.coerce.number().int().min(1).max(6).default(1) }), req.query);
  res.json(await calendarioDisponibilidad(b.desde, b.dias, b.personas));
}));

rutasRecepcion.get('/habitaciones-libres', h(async (req, res) => {
  const b = validar(z.object({ llegada: fecha, salida: fecha, personas: z.coerce.number().int().min(1).max(6) }), req.query);
  res.json(await habitacionesLibres(b.llegada, b.salida, b.personas));
}));
