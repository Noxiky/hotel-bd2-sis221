import crypto from 'node:crypto';
import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { ZodError, type ZodTypeAny, type infer as Infer } from 'zod';
import { mdb } from './db.js';

export type Rol = 'HUESPED' | 'RECEPCIONISTA' | 'ADMINISTRADOR';
export interface Sesion { id_usuario: number; rol: Rol; nombre: string; correo: string; expira: number }

const sesiones = new Map<string, Sesion>();
const COOKIE = 'hotel_sesion';
const DURACION_MS = 8 * 60 * 60 * 1000;

export function crearSesion(res: Response, s: Omit<Sesion, 'expira'>) {
  const token = crypto.randomBytes(32).toString('base64url');
  sesiones.set(token, { ...s, expira: Date.now() + DURACION_MS });
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${DURACION_MS / 1000}`);
}

function leerToken(req: Request): string | undefined {
  const c = req.headers.cookie ?? '';
  const m = c.split(';').map((p) => p.trim()).find((p) => p.startsWith(COOKIE + '='));
  return m?.slice(COOKIE.length + 1);
}

export function sesionDe(req: Request): Sesion | undefined {
  const t = leerToken(req);
  if (!t) return undefined;
  const s = sesiones.get(t);
  if (!s) return undefined;
  if (s.expira < Date.now()) { sesiones.delete(t); return undefined; }
  return s;
}

export function cerrarSesion(req: Request, res: Response) {
  const t = leerToken(req);
  if (t) sesiones.delete(t);
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
}

export function exigir(...roles: Rol[]): RequestHandler {
  return (req, res, next) => {
    const s = sesionDe(req);
    if (!s) { res.status(401).json({ error: 'Sesión vencida. Vuelve a ingresar.' }); return; }
    if (roles.length && !roles.includes(s.rol)) { res.status(403).json({ error: 'Tu rol no tiene acceso a esta sección.' }); return; }
    res.locals.sesion = s;
    next();
  };
}

export const yo = (res: Response): Sesion => res.locals.sesion as Sesion;

export class ErrorApp extends Error {
  constructor(public status: number, mensaje: string) { super(mensaje); }
}

export function validar<S extends ZodTypeAny>(esquema: S, datos: unknown): Infer<S> {
  return esquema.parse(datos);
}

// envoltorio async: los errores van al manejador central
export const h = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next) => { fn(req, res).catch(next); };

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function manejadorErrores(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    const p = err.issues[0];
    res.status(400).json({ error: `Dato inválido: ${p?.path.join('.') || 'campo'} (${p?.message})` });
    return;
  }
  if (err instanceof ErrorApp) { res.status(err.status).json({ error: err.message }); return; }
  if (err?.name === 'MulterError') { res.status(400).json({ error: 'Foto inválida: máximo 4 fotos de 3 MB.' }); return; }
  const code: string | undefined = err?.code;
  if (typeof code === 'string') {
    if (code.startsWith('HT')) {
      const status = code === 'HT004' ? 403 : code === 'HT006' ? 400 : 409;
      res.status(status).json({ error: capital(String(err.message)), codigo: code });
      return;
    }
    if (code === '23505') {
      const campo = /\((\w+)\)/.exec(err.detail ?? '')?.[1] ?? 'registro';
      res.status(409).json({ error: `Ya existe un registro con ese ${campo}.`, codigo: code });
      return;
    }
    if (code === '23P01') { res.status(409).json({ error: 'Se cruza con otra reserva o mantenimiento en esas fechas.', codigo: code }); return; }
    if (code === '23514') { res.status(400).json({ error: `Valor fuera de las reglas (${err.constraint}).`, codigo: code }); return; }
    if (code === '22P02' || code === '22007' || code === '22008') { res.status(400).json({ error: 'Formato de dato inválido.', codigo: code }); return; }
    if (code === 'ECONNREFUSED') { res.status(503).json({ error: 'PostgreSQL no responde.' }); return; }
  }
  if (err?.name?.startsWith?.('Mongo')) {
    console.error('[mongo]', err.message);
    res.status(503).json({ error: 'MongoDB no respondió. Revisa la conexión a Atlas.' });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Error interno.' });
}

// eventos de comportamiento (MongoDB): nunca bloquean la operacion principal
export function evento(tipo: string, s: Pick<Sesion, 'id_usuario' | 'rol'> | null, datos: Record<string, unknown> = {}) {
  try {
    mdb().collection('eventos').insertOne({
      tipo,
      id_usuario: s?.id_usuario ?? null,
      rol: s?.rol ?? null,
      fecha: new Date(),
      datos
    }).catch(() => {});
  } catch { /* mongo no disponible */ }
}

// limite simple por ip (ingreso)
const intentos = new Map<string, number[]>();
export function limitePorIp(max: number, ventanaMs: number): RequestHandler {
  return (req, res, next) => {
    const ip = req.ip ?? 'x';
    const ahora = Date.now();
    const lista = (intentos.get(ip) ?? []).filter((t) => ahora - t < ventanaMs);
    lista.push(ahora);
    intentos.set(ip, lista);
    if (lista.length > max) { res.status(429).json({ error: 'Demasiados intentos. Espera un minuto.' }); return; }
    next();
  };
}
