import pg from 'pg';
import { MongoClient, GridFSBucket, type Db } from 'mongodb';

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AsyncLocalStorage } from 'node:async_hooks';

try { process.loadEnvFile(process.env.HOTEL_ENV ?? new URL('../.env', import.meta.url)); } catch { /* sin .env: variables del entorno */ }

// numeric -> number; date y timestamp como texto (sin corrimiento de zona horaria)
pg.types.setTypeParser(1700, (v) => parseFloat(v));
pg.types.setTypeParser(20, (v) => parseInt(v, 10));
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(1114, (v) => v.replace(' ', 'T'));

export const pool = new pg.Pool({
  host: process.env.PGHOST ?? '127.0.0.1',
  port: Number(process.env.PGPORT ?? 5432),
  database: process.env.PGDATABASE ?? 'hotel_db',
  user: process.env.PGUSER ?? 'hotel_app',
  password: process.env.PGPASSWORD,
  max: 10
});
pool.on('error', (e) => console.error('[postgres]', e.message));

// reloj de pruebas / simulacion: si esta fijado, cada transaccion lee fn_ahora() desde app.ahora.
// Se guarda en disco para que un reinicio no devuelva el hotel a la hora real a mitad de una simulacion.
const archivoEstado = process.env.HOTEL_ESTADO ?? fileURLToPath(new URL('../.estado.json', import.meta.url));
interface EstadoDisco { reloj: string | null; simulacion?: { id: string; relojAntes: string | null } | null }
let disco: EstadoDisco = { reloj: null };
try { disco = { reloj: null, ...JSON.parse(fs.readFileSync(archivoEstado, 'utf8')) }; } catch { /* sin archivo */ }
const guardar = () => { try { fs.writeFileSync(archivoEstado, JSON.stringify(disco)); } catch { /* solo memoria */ } };
export const reloj = {
  get: () => disco.reloj,
  set: (v: string | null) => { disco.reloj = v; guardar(); }
};
export const estadoSimulacion = {
  get: () => disco.simulacion ?? null,
  set: (v: EstadoDisco['simulacion']) => { disco.simulacion = v; guardar(); }
};

// ---- caja de arena: toda la base corre dentro de UNA transacción abierta ----
// Mientras está abierta, cada consulta de la app (y del simulador) usa esa conexión con un SAVEPOINT propio,
// así las pantallas ven los cambios, pero al final un ROLLBACK deja hotel_db exactamente como estaba.
let caja: pg.PoolClient | null = null;
let candado: Promise<void> = Promise.resolve();
let sp = 0;
const dentro = new AsyncLocalStorage<boolean>();
export const cajaAbierta = () => caja != null;

export async function abrirCaja() {
  if (caja) return;
  const c = await pool.connect();
  await c.query('begin');
  caja = c;
}
export async function cerrarCaja(confirmar: boolean) {
  if (!caja) return;
  const c = caja;
  await candado.catch(() => {});
  caja = null;
  try { await c.query(confirmar ? 'commit' : 'rollback'); } finally { c.release(); }
}

async function enCaja<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = caja!;
  const correr = async () => {
    const nombre = `s${++sp}`;
    await c.query(`savepoint ${nombre}`);
    if (disco.reloj) await c.query("select set_config('app.ahora', $1, true)", [disco.reloj]);
    try {
      const r = await fn(c);
      await c.query(`release savepoint ${nombre}`);
      return r;
    } catch (e) {
      await c.query(`rollback to savepoint ${nombre}`).catch(() => {});
      throw e;
    }
  };
  if (dentro.getStore()) return correr();
  let soltar!: () => void;
  const antes = candado;
  candado = new Promise<void>((ok) => { soltar = ok; });
  await antes.catch(() => {});
  try { return await dentro.run(true, correr); } finally { soltar(); }
}

export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  if (caja) return enCaja(fn);
  const c = await pool.connect();
  try {
    await c.query('begin');
    if (disco.reloj) await c.query("select set_config('app.ahora', $1, true)", [disco.reloj]);
    const r = await fn(c);
    await c.query('commit');
    return r;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

export async function q<T = Record<string, any>>(sql: string, params: unknown[] = []): Promise<T[]> {
  if (!disco.reloj && !caja) return (await pool.query(sql, params)).rows as T[];
  return tx(async (c) => (await c.query(sql, params)).rows as T[]);
}

export async function q1<T = Record<string, any>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
  return (await q<T>(sql, params))[0];
}

// CALL de un procedimiento: devuelve la fila con los parametros INOUT
export async function call<T = Record<string, any>>(sql: string, params: unknown[] = []): Promise<T> {
  return tx(async (c) => ((await c.query(sql, params)).rows[0] ?? {}) as T);
}

let mongoDb: Db | null = null;
let mongoCliente: MongoClient | null = null;

// Algunas redes (DNS del proveedor) responden mal a consultas SRV (querySrv EBADRESP).
// Plan B: resolver SRV y TXT por DNS sobre HTTPS y armar la cadena mongodb:// con los 3 nodos.
export async function uriSinSrv(uri: string): Promise<string> {
  const u = new URL(uri);
  const host = u.hostname;
  const doh = async (nombre: string, tipo: string) => {
    for (const base of ['https://dns.google/resolve', 'https://cloudflare-dns.com/dns-query']) {
      try {
        const r = await fetch(`${base}?name=${nombre}&type=${tipo}`, { headers: { accept: 'application/dns-json' } });
        const j = await r.json() as { Answer?: { data: string }[] };
        if (j.Answer?.length) return j.Answer.map((a) => a.data);
      } catch { /* siguiente */ }
    }
    throw new Error(`no se pudo resolver ${tipo} de ${nombre}`);
  };
  const nodos = (await doh(`_mongodb._tcp.${host}`, 'SRV')).map((d) => { const p = d.split(' '); return `${p[3].replace(/\.$/, '')}:${p[2]}`; });
  const txt = (await doh(host, 'TXT').catch(() => [''])).map((t) => t.replace(/"/g, '')).join('&');
  const opciones = new URLSearchParams(txt);
  new URLSearchParams(u.search).forEach((v, k) => opciones.set(k, v));
  opciones.set('tls', 'true');
  const cred = u.username ? `${u.username}${u.password ? ':' + u.password : ''}@` : '';
  return `mongodb://${cred}${nodos.join(',')}${u.pathname || '/'}?${opciones.toString()}`;
}

export async function conectarMongo(): Promise<Db> {
  if (mongoDb) return mongoDb;
  let uri = process.env.MONGO_URI;
  if (!uri) throw new Error('falta MONGO_URI en .env');
  const abrir = async (u: string) => {
    const c = new MongoClient(u, { serverSelectionTimeoutMS: 10000, appName: 'hotel-app' });
    await c.connect();
    return c;
  };
  try {
    mongoCliente = await abrir(uri);
  } catch (e: any) {
    if (!uri.startsWith('mongodb+srv://') || !/querySrv|ENOTFOUND|EBADRESP|ECONNREFUSED/.test(String(e?.code ?? e?.message))) throw e;
    uri = await uriSinSrv(uri);
    console.log('[mongo] DNS SRV fallo; conectando por la lista de nodos (DoH)');
    mongoCliente = await abrir(uri);
  }
  mongoDb = mongoCliente.db(process.env.MONGO_DB ?? 'hotel_nosql');
  return mongoDb;
}

export function mdb(): Db {
  if (!mongoDb) throw new Error('MongoDB no conectado');
  return mongoDb;
}

export function fotosBucket(): GridFSBucket {
  return new GridFSBucket(mdb(), { bucketName: 'fotos' });
}

export async function cerrar() {
  await pool.end().catch(() => {});
  await mongoCliente?.close().catch(() => {});
}
