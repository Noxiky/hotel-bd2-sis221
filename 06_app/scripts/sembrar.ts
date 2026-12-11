// Siembra MongoDB con datos simulados enlazados a hotel_db (mismo criterio que 10_datos_historicos.sql: semilla fija).
// Reseñas de estadías FINALIZADAS, conversaciones, incidencias (con su fila en PostgreSQL) y eventos de comportamiento.
// Uso: npm run sembrar        (borra lo sembrado antes y vuelve a crearlo; lo creado desde la app no se toca)
import { ObjectId } from 'mongodb';
import { conectarMongo, cerrar, q, tx } from '../server/db.js';

let semilla = 2026;
const rnd = () => { semilla = (semilla * 1664525 + 1013904223) % 4294967296; return semilla / 4294967296; };
const elegir = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
const entre = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const lim = (n: number) => Math.max(1, Math.min(5, Math.round(n)));
const dia = (s: string, horas = 12, minutos = 0) => { const d = new Date(`${s}T00:00:00`); d.setHours(horas, minutos); return d; };
const masMin = (d: Date, m: number) => new Date(d.getTime() + m * 60000);

const COMENTARIOS: Record<number, string[]> = {
  5: ['Todo impecable, volvería sin dudar.', 'La atención en recepción fue excelente.', 'Cama muy cómoda y habitación limpia.', 'Muy buena relación precio y calidad.', 'El desayuno, lo mejor de la estadía.'],
  4: ['Buena estadía, algún detalle menor.', 'Cómodo y limpio; el desayuno podría variar más.', 'Bien ubicado, personal atento.', 'Habitación amplia, el wifi a veces lento.'],
  3: ['Correcto, sin más.', 'La habitación bien, pero se escuchaba la calle.', 'Tardaron en atender en recepción.', 'Aceptable por el precio.'],
  2: ['Mucho ruido de noche, difícil dormir.', 'La ducha perdía agua y nadie vino a revisarla.', 'Esperé casi una hora para el ingreso.'],
  1: ['No recomendable: ruido toda la noche y la calefacción no funcionaba.', 'Mala experiencia con la limpieza.']
};
const ETIQUETAS_POS = ['limpieza', 'cama', 'desayuno', 'atencion', 'ubicacion', 'vista', 'precio'];
const ETIQUETAS_NEG = ['ruido', 'wifi', 'ducha', 'calefaccion', 'espera'];
const BASE_TIPO: Record<string, number> = { SIMPLE: 3.8, DOBLE: 4.0, MATRIMONIAL: 4.3, SUITE: 4.6 };
// 103 y 104 dan a la calle (piso 1): menos silencio
const RUIDO_HAB: Record<string, number> = { '103': -1.4, '104': -0.9, '101': -0.5, '102': -0.4 };

async function main() {
  const db = await conectarMongo();
  const marca = { sembrado: true };
  // las incidencias no se borran: tienen su fila en PostgreSQL; al repetir solo se agregan las que falten
  for (const c of ['resenas', 'conversaciones', 'eventos']) await db.collection(c).deleteMany(marca);

  const recep = await q<{ id_usuario: number; nombre: string }>(`select u.id_usuario, u.nombres || ' ' || u.apellidos as nombre
    from usuario u join rol r on r.id_rol = u.id_rol where r.nombre = 'RECEPCIONISTA' and u.estado = 'ACTIVA' order by 1`);
  const admin = (await q<{ id_usuario: number; nombre: string }>(`select u.id_usuario, u.nombres || ' ' || u.apellidos as nombre
    from usuario u join rol r on r.id_rol = u.id_rol where r.nombre = 'ADMINISTRADOR' order by 1 limit 1`))[0];

  // ---------- reseñas ----------
  const fin = await q(`select r.id_reserva, r.id_huesped, u.nombres || ' ' || u.apellidos as huesped, r.fecha_llegada, r.fecha_salida,
      h.id_habitacion, h.numero, t.nombre as tipo
    from reserva r join usuario u on u.id_usuario = r.id_huesped join habitacion h on h.id_habitacion = r.id_habitacion
    join tipo_habitacion t on t.id_tipo = h.id_tipo where r.estado = 'FINALIZADA' order by r.id_reserva`);
  const yaResenadas = new Set((await db.collection('resenas').find({}, { projection: { id_reserva: 1 } }).toArray()).map((d) => d.id_reserva));
  const resenas: any[] = [];
  for (const r of fin) {
    if (yaResenadas.has(r.id_reserva) || rnd() > 0.55) continue;
    const mes = Number(r.fecha_llegada.slice(5, 7));
    const alta = mes === 7 || mes === 8;
    const base = BASE_TIPO[r.tipo] ?? 4;
    const silencio = lim(4.3 + (RUIDO_HAB[r.numero] ?? 0) + (rnd() - 0.5) * 1.6);
    const atencion = lim(4.4 - (alta ? 0.7 : 0) + (rnd() - 0.5) * 1.4);
    const limpieza = lim(base + 0.2 + (rnd() - 0.5) * 1.2);
    const comodidad = lim(base + (rnd() - 0.5) * 1.2);
    const desayuno = lim(4.1 + (rnd() - 0.5) * 1.6);
    const cal = lim((silencio + atencion + limpieza + comodidad + desayuno) / 5 + (rnd() - 0.5) * 0.8);
    const etiquetas = new Set<string>();
    if (silencio <= 3) etiquetas.add('ruido');
    if (atencion <= 3 && alta) etiquetas.add('espera');
    if (limpieza >= 5) etiquetas.add('limpieza');
    if (desayuno >= 5) etiquetas.add('desayuno');
    if (rnd() < 0.35) etiquetas.add(elegir(cal >= 4 ? ETIQUETAS_POS : ETIQUETAS_NEG));
    if (r.tipo === 'SUITE' && rnd() < 0.5) etiquetas.add('vista');
    const salida = dia(r.fecha_salida, 12);
    const fecha = masMin(salida, entre(120, 60 * 72));
    const doc: any = {
      id_reserva: r.id_reserva, id_huesped: r.id_huesped, nombre_huesped: r.huesped,
      id_habitacion: r.id_habitacion, numero_habitacion: r.numero, tipo_habitacion: r.tipo,
      estancia: { llegada: dia(r.fecha_llegada, 14), salida },
      calificacion: cal, comentario: rnd() < 0.8 ? elegir(COMENTARIOS[cal]) : '',
      aspectos: { limpieza, atencion, comodidad, silencio, desayuno },
      etiquetas: [...etiquetas], fotos: [], respuestas: [], visible: true, fecha, ...marca
    };
    if ((cal <= 3 && rnd() < 0.8) || rnd() < 0.15) {
      const quien = elegir(recep);
      doc.respuestas.push({ id_usuario: quien.id_usuario, nombre: quien.nombre, rol: 'RECEPCIONISTA',
        texto: cal <= 3 ? 'Gracias por avisarnos. Ya revisamos la habitación y lo tomamos en cuenta.' : '¡Gracias por elegirnos! Lo esperamos pronto.',
        fecha: masMin(fecha, entre(30, 60 * 20)) });
    }
    resenas.push(doc);
  }
  if (resenas.length) await db.collection('resenas').insertMany(resenas);

  // ---------- conversaciones ----------
  const TEMAS = [
    ['Ingreso anticipado', '¿Puedo ingresar antes de las 14:00?', 'El ingreso es desde las 14:00; puede dejar su equipaje en recepción desde la mañana.'],
    ['Factura', 'Necesito la factura a nombre de mi empresa.', 'Claro, envíenos el NIT y razón social y la preparamos al salir.'],
    ['Almohada extra', '¿Me pueden subir una almohada extra?', 'En unos minutos se la llevamos.'],
    ['Estacionamiento', '¿Tienen estacionamiento?', 'Sí, en el subsuelo, sin costo para huéspedes.'],
    ['Cambio de fechas', 'Quiero mover mi reserva un día.', 'Se cancela y se vuelve a reservar; con más de 48 h el reembolso es total.'],
    ['Ruido', 'Hay mucho ruido en la habitación de al lado.', 'Disculpe, ya hablamos con la habitación vecina.'],
    ['Traslado', '¿Ofrecen traslado al aeropuerto?', 'Podemos pedirle un taxi de confianza a la hora que necesite.']
  ] as const;
  const conRes = await q(`select r.id_reserva, r.id_huesped, u.nombres || ' ' || u.apellidos as huesped, r.fecha_llegada, r.fecha_registro, r.estado
    from reserva r join usuario u on u.id_usuario = r.id_huesped where r.estado in ('FINALIZADA', 'EN_CURSO', 'CONFIRMADA') order by r.id_reserva`);
  const convs: any[] = [];
  for (const r of conRes) {
    if (rnd() > 0.09) continue;
    const t = elegir(TEMAS);
    const ini = masMin(new Date(r.fecha_registro), entre(60, 60 * 48));
    const quien = elegir(recep);
    const abierta = r.estado !== 'FINALIZADA' && rnd() < 0.5;
    const mensajes: any[] = [{ autor: { id_usuario: r.id_huesped, nombre: r.huesped, rol: 'HUESPED' }, texto: t[1], fecha: ini }];
    if (!abierta) mensajes.push({ autor: { id_usuario: quien.id_usuario, nombre: quien.nombre, rol: 'RECEPCIONISTA' }, texto: t[2], fecha: masMin(ini, entre(4, 180)) });
    if (!abierta && rnd() < 0.5) mensajes.push({ autor: { id_usuario: r.id_huesped, nombre: r.huesped, rol: 'HUESPED' }, texto: 'Perfecto, gracias.', fecha: masMin(mensajes[1].fecha, entre(5, 90)) });
    convs.push({ id_huesped: r.id_huesped, nombre_huesped: r.huesped, id_reserva: r.id_reserva, asunto: t[0],
      estado: abierta ? 'ABIERTA' : 'CERRADA', creado: ini, actualizado: mensajes[mensajes.length - 1].fecha,
      no_leidos: { huesped: 0, recepcion: abierta ? 1 : 0 }, mensajes, ...marca });
  }
  if (convs.length) await db.collection('conversaciones').insertMany(convs);

  // ---------- incidencias: una por mantenimiento correctivo + abiertas ----------
  const CAT: Record<string, string> = { PLOMERIA: 'PLOMERIA', ELECTRICIDAD: 'ELECTRICIDAD', CLIMATIZACION: 'CLIMATIZACION', MOBILIARIO: 'MOBILIARIO', PINTURA: 'OTRO' };
  const TIT: Record<string, string[]> = {
    PLOMERIA: ['La ducha pierde agua', 'Inodoro no descarga bien', 'Grifo del lavamanos gotea'],
    ELECTRICIDAD: ['Tomacorriente sin energía', 'Foco del velador quemado'],
    CLIMATIZACION: ['La calefacción no enciende', 'Aire acondicionado hace ruido'],
    MOBILIARIO: ['Cortina descolgada', 'Cajón del armario roto'],
    OTRO: ['Mancha de humedad en la pared', 'Pintura descascarada en el techo']
  };
  const mants = await q(`select m.id_mantenimiento, m.id_habitacion, h.numero, h.piso, h.estado, tm.nombre as tipo, m.fecha_inicio, m.fecha_fin
    from mantenimiento m join habitacion h on h.id_habitacion = m.id_habitacion join tipo_mantenimiento tm on tm.id_tipo_mantenimiento = m.id_tipo_mantenimiento
    where not exists (select 1 from incidencia i where i.id_mantenimiento = m.id_mantenimiento) order by m.fecha_inicio`);
  const hoy = (await q<{ hoy: string }>('select fn_hoy()::text as hoy'))[0].hoy;
  const incs: any[] = [];
  const nuevaInc = async (h: any, categoria: string, titulo: string, gravedad: string, fecha: Date, estado: string, id_mantenimiento: number | null) => {
    const quien = elegir(recep);
    const _id = new ObjectId();
    const id_incidencia = await tx(async (c) => (await c.query(
      `insert into incidencia (id_habitacion, id_reportado_por, id_documento, fecha_hora, id_mantenimiento) values ($1,$2,$3,$4,$5) returning id_incidencia`,
      [h.id_habitacion, quien.id_usuario, _id.toHexString(), fecha, id_mantenimiento])).rows[0].id_incidencia);
    const historial: any[] = [{ estado: 'ABIERTA', fecha, id_usuario: quien.id_usuario, nombre: quien.nombre, rol: 'RECEPCIONISTA' }];
    if (estado !== 'ABIERTA') historial.push({ estado: 'EN_MANTENIMIENTO', fecha: masMin(fecha, entre(20, 240)), id_usuario: admin.id_usuario, nombre: admin.nombre, rol: 'ADMINISTRADOR' });
    if (estado === 'RESUELTA') historial.push({ estado: 'RESUELTA', fecha: dia(h.fecha_fin, 17), id_usuario: admin.id_usuario, nombre: admin.nombre, rol: 'ADMINISTRADOR' });
    incs.push({ _id, id_incidencia, id_habitacion: h.id_habitacion, numero_habitacion: h.numero, piso: h.piso, estado_habitacion: h.estado,
      categoria, gravedad, titulo, descripcion: '', estado, reportado_por: { id_usuario: quien.id_usuario, nombre: quien.nombre, rol: 'RECEPCIONISTA' },
      fecha, fotos: [], comentarios: [], historial, id_mantenimiento, ...marca });
  };
  // si hotel_db se volvió a crear, las incidencias de antes quedan sin su fila en PostgreSQL: se borran y se siembran de nuevo
  const enPg = new Set((await q<{ id_documento: string }>('select id_documento from incidencia')).map((x) => x.id_documento));
  const huerfanas = (await db.collection('incidencias').find({}, { projection: { _id: 1 } }).toArray()).filter((d) => !enPg.has(String(d._id))).map((d) => d._id);
  if (huerfanas.length) await db.collection('incidencias').deleteMany({ _id: { $in: huerfanas } });
  const yaSembradas = await db.collection('incidencias').countDocuments(marca);
  for (const m of yaSembradas ? [] : mants) {
    if (m.tipo === 'PINTURA' && rnd() < 0.6) continue;
    const categoria = CAT[m.tipo] ?? 'OTRO';
    const estado = m.fecha_fin < hoy ? 'RESUELTA' : 'EN_MANTENIMIENTO';
    const reporte = m.fecha_inicio > hoy ? masMin(dia(hoy, 9), -entre(60 * 24, 60 * 24 * 6)) : masMin(dia(m.fecha_inicio, 9), -entre(60, 60 * 30));
    await nuevaInc(m, categoria, elegir(TIT[categoria]), elegir(['BAJA', 'MEDIA', 'MEDIA', 'ALTA']), reporte, estado, m.id_mantenimiento);
  }
  const habs = await q(`select id_habitacion, numero, piso, estado from habitacion order by numero`);
  const abiertas = [['103', 'RUIDO', 'Huéspedes reportan ruido de la calle por la ventana', 'MEDIA'], ['202', 'CERRADURA', 'La tarjeta no abre a la primera', 'BAJA'], ['301', 'CLIMATIZACION', 'La calefacción de la sala tarda en calentar', 'MEDIA']];
  for (const [num, cat, tit, grav] of yaSembradas ? [] : abiertas) {
    const h = habs.find((x) => x.numero === num);
    if (h && !(await db.collection('incidencias').findOne({ numero_habitacion: num, sembrado: true, estado: 'ABIERTA' }))) await nuevaInc({ ...h, fecha_fin: hoy }, cat, tit, grav, masMin(dia(hoy, 8), -entre(60, 60 * 40)), 'ABIERTA', null);
  }
  if (incs.length) await db.collection('incidencias').insertMany(incs);

  // ---------- eventos: búsquedas antes de cada reserva + búsquedas sin reserva ----------
  const res = await q(`select r.id_reserva, r.id_huesped, r.fecha_registro, r.fecha_llegada, r.fecha_salida, r.estado, t.nombre as tipo, t.id_tipo, r.total,
      (select ur.id_rol from usuario ur where ur.id_usuario = r.id_registrado_por) as rol_registra
    from reserva r join habitacion h on h.id_habitacion = r.id_habitacion join tipo_habitacion t on t.id_tipo = h.id_tipo`);
  const huespedes = (await q<{ id_usuario: number }>(`select u.id_usuario from usuario u join rol r on r.id_rol = u.id_rol where r.nombre = 'HUESPED'`)).map((x) => x.id_usuario);
  const eventos: any[] = [];
  const ev = (tipo: string, id: number | null, fecha: Date, datos: object) => eventos.push({ tipo, id_usuario: id, rol: id ? 'HUESPED' : null, fecha, datos, ...marca });
  for (const r of res) {
    const t0 = new Date(r.fecha_registro);
    if (r.rol_registra === 1) {
      ev('SESION', r.id_huesped, masMin(t0, -entre(8, 30)), {});
      for (let i = 0; i < entre(1, 3); i++) ev('BUSQUEDA', r.id_huesped, masMin(t0, -entre(1, 7)), { llegada: r.fecha_llegada, salida: r.fecha_salida, personas: entre(1, 2), resultados: entre(1, 8), tipos_sin_cupo: [] });
      ev('RESERVA', r.id_huesped, t0, { id_reserva: r.id_reserva, id_tipo: r.id_tipo, tipo: r.tipo, total: r.total, llegada: r.fecha_llegada });
    }
    if (r.estado === 'CANCELADA') ev('CANCELACION', r.id_huesped, masMin(t0, entre(60, 60 * 24 * 5)), { id_reserva: r.id_reserva });
  }
  // búsquedas que no terminaron en reserva: más en julio-agosto y fines de semana; parte sin cupo
  const inicio = dia('2026-05-01', 0);
  const fin_ = dia(hoy, 0);
  for (let d = new Date(inicio); d < fin_; d.setDate(d.getDate() + 1)) {
    const mes = d.getMonth() + 1;
    const alta = mes === 7 || mes === 8;
    for (let i = 0; i < entre(alta ? 2 : 0, alta ? 6 : 3); i++) {
      const llegada = new Date(d); llegada.setDate(llegada.getDate() + entre(0, 20));
      if (rnd() < 0.45) llegada.setDate(llegada.getDate() + ((5 - llegada.getDay() + 7) % 7));
      const salida = new Date(llegada); salida.setDate(salida.getDate() + entre(1, 3));
      const sinCupo = alta && llegada.getDay() >= 5 ? rnd() < 0.55 : rnd() < 0.08;
      const tipos = sinCupo ? (rnd() < 0.6 ? ['SUITE', 'MATRIMONIAL'] : ['SUITE', 'MATRIMONIAL', 'DOBLE', 'SIMPLE']) : (alta && rnd() < 0.4 ? ['SUITE'] : []);
      const f = new Date(d); f.setHours(entre(8, 23), entre(0, 59));
      ev('BUSQUEDA', rnd() < 0.7 ? elegir(huespedes) : null, f, {
        llegada: llegada.toISOString().slice(0, 10), salida: salida.toISOString().slice(0, 10), personas: entre(1, 3),
        resultados: sinCupo && tipos.length === 4 ? 0 : entre(1, 6), tipos_sin_cupo: tipos });
    }
  }
  if (eventos.length) await db.collection('eventos').insertMany(eventos);

  console.log(`resenas ${resenas.length} · conversaciones ${convs.length} · incidencias ${incs.length} · eventos ${eventos.length}`);
  await cerrar();
}

main().catch(async (e) => { console.error(e); await cerrar(); process.exit(1); });
