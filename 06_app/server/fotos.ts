import { Router } from 'express';
import multer from 'multer';
import { ObjectId } from 'mongodb';
import { fotosBucket, mdb } from './db.js';
import { ErrorApp, exigir, h, yo, type Sesion } from './base.js';

export const subida = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024, files: 4 }
});

function mimeReal(b: Buffer): string | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export interface FotoRef { id_archivo: ObjectId; nombre: string; tipo: string; bytes: number }

// guarda las fotos en GridFS (bucket fotos) y devuelve las referencias para el documento
export async function guardarFotos(archivos: Express.Multer.File[] | undefined, s: Sesion, contexto: 'resena' | 'incidencia'): Promise<FotoRef[]> {
  const refs: FotoRef[] = [];
  for (const f of archivos ?? []) {
    const tipo = mimeReal(f.buffer);
    if (!tipo) throw new ErrorApp(400, `${f.originalname}: solo JPG, PNG o WebP.`);
    const nombre = f.originalname.replace(/[^\w.\- ]+/g, '_').slice(0, 80) || 'foto';
    const subida = fotosBucket().openUploadStream(nombre, {
      metadata: { contexto, tipo, subido_por: s.id_usuario, rol: s.rol, fecha: new Date() }
    });
    await new Promise<void>((ok, mal) => { subida.on('finish', () => ok()); subida.on('error', mal); subida.end(f.buffer); });
    refs.push({ id_archivo: subida.id as ObjectId, nombre, tipo, bytes: f.size });
  }
  return refs;
}

export async function borrarFotos(refs: FotoRef[]) {
  for (const r of refs) await fotosBucket().delete(r.id_archivo).catch(() => {});
}

export const rutasFotos = Router();

rutasFotos.get('/:id', exigir(), h(async (req, res) => {
  if (!ObjectId.isValid(String(req.params.id))) throw new ErrorApp(404, 'Foto no encontrada.');
  const id = new ObjectId(String(req.params.id));
  const archivo = await mdb().collection('fotos.files').findOne({ _id: id });
  if (!archivo) throw new ErrorApp(404, 'Foto no encontrada.');
  if (archivo.metadata?.contexto === 'incidencia' && yo(res).rol === 'HUESPED') throw new ErrorApp(403, 'Sin acceso a esta foto.');
  res.setHeader('Content-Type', archivo.metadata?.tipo ?? 'image/jpeg');
  res.setHeader('Cache-Control', 'private, max-age=86400');
  fotosBucket().openDownloadStream(id).on('error', () => res.end()).pipe(res);
}));
