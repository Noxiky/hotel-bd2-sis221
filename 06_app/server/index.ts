import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { call, conectarMongo, cerrar, pool } from './db.js';
import { recuperar } from './simulador.js';
import { manejadorErrores } from './base.js';
import { rutasSesion, rutasCatalogo } from './rutas/sesion.js';
import { rutasHuesped } from './rutas/huesped.js';
import { rutasRecepcion } from './rutas/recepcion.js';
import { rutasAdmin } from './rutas/admin.js';
import { rutasResenas, rutasConversaciones, rutasIncidencias } from './rutas/nosql.js';
import { rutasFotos } from './fotos.js';
import { rutasPersonal } from './rutas/personal.js';
import { rutasRepeticion } from './rutas/repeticion.js';
import { rutasTareas } from './rutas/tareas.js';
import { avisarEscrituras, rutaVivo } from './vivo.js';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));
app.use(avisarEscrituras);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'");
  next();
});

app.get('/api/salud', async (_req, res) => {
  const pg = await pool.query('select 1').then(() => true).catch(() => false);
  let mongo = false;
  try { mongo = !!(await (await conectarMongo()).command({ ping: 1 })).ok; } catch { mongo = false; }
  res.status(pg && mongo ? 200 : 503).json({ postgres: pg, mongodb: mongo });
});

app.use('/api/sesion', rutasSesion);
app.use('/api/catalogo', rutasCatalogo);
app.use('/api/huesped', rutasHuesped);
app.use('/api/recepcion', rutasRecepcion);
app.use('/api/admin', rutasAdmin);
app.use('/api/resenas', rutasResenas);
app.use('/api/conversaciones', rutasConversaciones);
app.use('/api/incidencias', rutasIncidencias);
app.use('/api/fotos', rutasFotos);
app.use('/api/personal', rutasPersonal);
app.use('/api/repeticion', rutasRepeticion);
app.use('/api/tareas', rutasTareas);
app.get('/api/vivo', ...rutaVivo);
app.use('/api', (_req, res) => { res.status(404).json({ error: 'Ruta no encontrada.' }); });

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist/web');
if (fs.existsSync(web)) {
  app.use(express.static(web, { index: false, maxAge: '1h' }));
  app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(web, 'index.html')));
}
app.use(manejadorErrores);

// RN-33: al iniciar y cada hora, las reservas confirmadas de dias ya cerrados pasan a NO_PRESENTADA
async function cerrarDias() {
  try {
    const r = await call<{ p_cantidad: number }>('call sp_marcar_no_presentadas(fn_hoy() - 1, null)');
    if (r.p_cantidad) console.log(`[RN-33] ${r.p_cantidad} reservas -> NO_PRESENTADA`);
  } catch (e: any) { console.error('[RN-33]', e.message); }
}

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? '0.0.0.0';

async function iniciar() {
  try { await pool.query('select 1'); } catch (e: any) { console.error('PostgreSQL:', e.message); process.exit(1); }
  try { await conectarMongo(); } catch (e: any) { console.error('MongoDB:', e.message, '(la app sigue; lo NoSQL fallará)'); }
  await recuperar().catch(() => {});
  await cerrarDias();
  setInterval(cerrarDias, 60 * 60 * 1000).unref();
  app.listen(PORT, HOST, () => {
    const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i!.address);
    console.log(`Hotel en http://localhost:${PORT}`);
    for (const ip of ips) console.log(`Red local: http://${ip}:${PORT}`);
  });
}

process.on('SIGINT', async () => { await cerrar(); process.exit(0); });
iniciar();
