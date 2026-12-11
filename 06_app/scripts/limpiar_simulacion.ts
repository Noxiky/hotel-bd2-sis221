// limpia MongoDB después de una simulación y devuelve el reloj del hotel a la hora real
//   sin argumentos: borra solo lo que escribió el simulador (simulado: true)
//   --todo: vacía resenas, conversaciones, incidencias, eventos y fotos (lo usa restaurar_demo.ps1 antes de volver a sembrar)
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cerrar, conectarMongo } from '../server/db.js';

const todo = process.argv.includes('--todo');
const db = await conectarMongo();
for (const c of ['resenas', 'conversaciones', 'incidencias', 'eventos']) {
  const r = await db.collection(c).deleteMany(todo ? {} : { simulado: true });
  console.log(`${c}: ${r.deletedCount} documentos borrados`);
}
if (todo) for (const c of ['fotos.files', 'fotos.chunks']) await db.collection(c).deleteMany({});
const estado = process.env.HOTEL_ESTADO ?? fileURLToPath(new URL('../.estado.json', import.meta.url));
fs.rmSync(estado, { force: true });
console.log('reloj del hotel: hora real');
await cerrar();
