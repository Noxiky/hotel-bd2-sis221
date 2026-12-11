import { Router } from 'express';
import { z } from 'zod';
import { call, q, q1, reloj } from '../db.js';
import { cerrarSesion, crearSesion, ErrorApp, evento, exigir, h, limitePorIp, sesionDe, validar, type Rol } from '../base.js';

export const rutasSesion = Router();

const credenciales = z.object({ correo: z.string().trim().min(3).max(120), contrasena: z.string().min(1).max(200) });

rutasSesion.post('/', limitePorIp(15, 60_000), h(async (req, res) => {
  const { correo, contrasena } = validar(credenciales, req.body);
  const { p_resultado } = await call<{ p_resultado: string }>('call sp_registrar_acceso($1, $2, null)', [correo, contrasena]);
  if (p_resultado !== 'OK') {
    const m = /CONTRASENA_INCORRECTA (\d)\/5/.exec(p_resultado);
    if (m) throw new ErrorApp(401, `Contraseña incorrecta. Intento ${m[1]} de 5.`);
    if (p_resultado.includes('BLOQUEADA')) throw new ErrorApp(423, 'Cuenta bloqueada por 5 intentos fallidos. Solo administración puede desbloquearla.');
    if (p_resultado.includes('BAJA')) throw new ErrorApp(423, 'Cuenta dada de baja.');
    throw new ErrorApp(401, 'Correo o contraseña incorrectos.');
  }
  const u = await q1<{ id_usuario: number; rol: Rol; nombre: string; correo: string }>(
    `select u.id_usuario, r.nombre as rol, u.nombres || ' ' || u.apellidos as nombre, u.correo
     from usuario u join rol r on r.id_rol = u.id_rol where u.correo = lower(trim($1))`, [correo]);
  if (!u) throw new ErrorApp(401, 'Correo o contraseña incorrectos.');
  crearSesion(res, u);
  evento('SESION', u, {});
  res.json(u);
}));

rutasSesion.get('/', h(async (req, res) => {
  const s = sesionDe(req);
  if (!s) { res.status(401).json({ error: 'Sin sesión.' }); return; }
  const r = await q1<{ ahora: string; hoy: string }>('select fn_ahora() as ahora, fn_hoy() as hoy');
  res.json({ id_usuario: s.id_usuario, rol: s.rol, nombre: s.nombre, correo: s.correo, ahora: r?.ahora, hoy: r?.hoy, reloj_pruebas: reloj.get() });
}));

rutasSesion.delete('/', (req, res) => { cerrarSesion(req, res); res.json({ ok: true }); });

const registro = z.object({
  nombres: z.string().trim().min(2).max(80),
  apellidos: z.string().trim().min(2).max(80),
  documento: z.string().trim().min(5).max(20),
  correo: z.string().trim().email().max(120),
  telefono: z.string().trim().max(20).optional().default(''),
  contrasena: z.string().min(8).max(200)
});

rutasSesion.post('/registro', limitePorIp(5, 60_000), h(async (req, res) => {
  const d = validar(registro, req.body);
  await call('call sp_registrar_usuario($1,$2,$3,$4,$5,$6,$7,null,null)',
    [d.nombres, d.apellidos, d.documento, d.correo, d.telefono, d.contrasena, 'HUESPED']);
  res.status(201).json({ ok: true });
}));

// tipos de habitacion visibles en la pantalla de ingreso y al reservar
export const rutasCatalogo = Router();
rutasCatalogo.get('/tipos', exigir(), h(async (_req, res) => {
  res.json(await q('select id_tipo, nombre, capacidad, tarifa_noche, descripcion from tipo_habitacion order by tarifa_noche'));
}));
