// Crea las colecciones de MongoDB con su validacion e indices, tal como estan en 05_nosql/21_mongo_colecciones.js.
// No necesita mongosh: ejecuta ese mismo script contra el driver de Node (db.createCollection / db.X.createIndex).
// Usa la base de MONGO_DB (por defecto hotel_nosql). No imprime la cadena de conexion.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cerrar, conectarMongo } from '../server/db.js';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const script = path.resolve(aqui, '../../05_nosql/21_mongo_colecciones.js');

async function main() {
  const db = await conectarMongo();
  const antes = (await db.listCollections().toArray()).map((c) => c.name);
  const pasos: (() => Promise<unknown>)[] = [];
  // "db" de mongosh: cada llamada del script se guarda y luego se ejecuta en orden con el driver
  const shell: any = new Proxy({}, {
    get(_t, nombre: string) {
      if (nombre === 'createCollection') return (n: string, o: object) => pasos.push(() => antes.includes(n)
        ? db.command({ collMod: n, ...o }).catch(() => null)   // ya existe: actualiza la validacion si el usuario puede
        : db.createCollection(n, o));
      if (nombre === 'getCollectionNames') return () => [];
      return { createIndex: (k: object, o?: object) => pasos.push(() => db.collection(nombre).createIndex(k as any, o ?? {})), getIndexes: () => [] };
    }
  });
  const codigo = fs.readFileSync(script, 'utf8').replace(/^\s*use\s+\w+\s*$/m, '');
  new Function('db', codigo)(shell);
  for (const p of pasos) await p();
  const despues = (await db.listCollections().toArray()).map((c) => c.name);
  console.log(`MongoDB ${db.databaseName}: ${despues.sort().join(', ')} · ${pasos.length} pasos de 21_mongo_colecciones.js`);
  await cerrar();
}
main().catch(async (e) => { console.error(String(e?.message ?? e).replace(/mongodb(\+srv)?:\/\/\S+/g, '<cadena>')); await cerrar(); process.exit(1); });
