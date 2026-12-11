import { cajaAbierta } from './db.js';
import type { Request, Response, NextFunction } from 'express';
import { exigir, sesionDe } from './base.js';

// canal en vivo (Server-Sent Events): cada cambio en la base se avisa a todas las pantallas abiertas
export interface Novedad { id: number; tipo: string; texto: string; hora: string; monto?: number; nivel?: 'ok' | 'info' | 'aviso' | 'alerta'; origen: 'app' | 'simulador' }

const clientes = new Set<Response>();
const recientes: Novedad[] = [];
let n = 0;

export function publicar(nv: Omit<Novedad, 'id'>) {
  const x = { ...nv, id: ++n };
  recientes.unshift(x);
  if (recientes.length > 60) recientes.pop();
  const datos = `event: novedad\ndata: ${JSON.stringify(x)}\n\n`;
  for (const c of clientes) c.write(datos);
}

let pendiente: NodeJS.Timeout | null = null;
export function avisarCambio() {
  if (pendiente) return;
  pendiente = setTimeout(() => {
    pendiente = null;
    for (const c of clientes) c.write(`event: cambio\ndata: {}\n\n`);
  }, cajaAbierta() ? 1500 : 250);
}

export const rutaVivo = [exigir(), (req: Request, res: Response) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write(`event: hola\ndata: ${JSON.stringify(recientes.slice(0, 25))}\n\n`);
  clientes.add(res);
  const latido = setInterval(() => res.write(': ok\n\n'), 25000);
  req.on('close', () => { clearInterval(latido); clientes.delete(res); });
}];

// toda escritura exitosa de un usuario avisa a las demás pantallas
export function avisarEscrituras(req: Request, res: Response, next: NextFunction) {
  if (req.method !== 'GET' && req.path.startsWith('/api/') && !req.path.startsWith('/api/sesion')) {
    res.on('finish', () => {
      if (res.statusCode < 400) {
        avisarCambio();
        const s = sesionDe(req);
        const texto = DESCRIPCION.find(([re]) => re.test(req.method + ' ' + req.path))?.[1];
        if (s && texto) publicar({ tipo: 'APP', texto: `${s.nombre.split(' ')[0]}: ${texto}`, hora: new Date().toISOString(), nivel: 'info', origen: 'app' });
      }
    });
  }
  next();
}

const DESCRIPCION: [RegExp, string][] = [
  [/^POST \/api\/(huesped|recepcion)\/reservas$/, 'nueva reserva'],
  [/^POST \/api\/(huesped|recepcion)\/reservas\/\d+\/cancelar$/, 'reserva cancelada'],
  [/^POST \/api\/recepcion\/ingreso$/, 'ingreso registrado'],
  [/^POST \/api\/recepcion\/salida$/, 'salida registrada'],
  [/^POST \/api\/recepcion\/limpieza\/\d+$/, 'limpieza terminada'],
  [/^POST \/api\/recepcion\/recarga$/, 'recarga de billetera'],
  [/^POST \/api\/recepcion\/retiro$/, 'retiro de billetera'],
  [/^POST \/api\/incidencias$/, 'incidencia reportada'],
  [/^POST \/api\/incidencias\/.+\/atender$/, 'mantenimiento por incidencia'],
  [/^POST \/api\/admin\/mantenimientos$/, 'mantenimiento programado'],
  [/^POST \/api\/admin\/mantenimientos\/\d+\/finalizar$/, 'mantenimiento finalizado'],
  [/^POST \/api\/resenas$/, 'reseña publicada'],
  [/^POST \/api\/admin\/habitaciones$/, 'habitación creada'],
  [/^POST \/api\/admin\/usuarios\/\d+\/desbloquear$/, 'cuenta desbloqueada'],
  [/^POST \/api\/tareas$/, 'tarea asignada a un empleado'],
  [/^POST \/api\/tareas\/\d+\/terminar$/, 'tarea terminada'],
  [/^POST \/api\/tareas\/empleados$/, 'empleado registrado']
];
