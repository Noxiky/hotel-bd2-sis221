// Simulador de operación: adelanta el reloj del hotel y ejecuta lo que haría la gente real,
// siempre a través de los procedimientos (sp_*), así que respeta las 42 reglas.
import { ObjectId } from 'mongodb';
import { abrirCaja, call, cerrarCaja, estadoSimulacion, mdb, q, q1, reloj, tx } from './db.js';
import { avisarCambio, publicar } from './vivo.js';

type Accion = { t: number; nombre: string; fn: () => Promise<void> };

const estado = {
  fase: 'libre' as 'libre' | 'corriendo' | 'pausada' | 'terminada',
  id: '',
  velocidad: 24, // minutos simulados por segundo real
  acciones: 0,
  ingresos: 0,
  conteo: {} as Record<string, number>,
  desde: '',
  hasta: 0,
  dia: '' as string,
  agenda: [] as Accion[],
  ocupado: false,
  timer: null as NodeJS.Timeout | null
};
const SIM = () => ({ simulado: true, sim: estado.id });

const pad = (n: number) => String(n).padStart(2, '0');
const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const isoDia = (d: Date) => fmt(d).slice(0, 10);
const leer = (s: string) => new Date(s.replace(' ', 'T'));
const azar = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
const elegir = <T>(l: T[]) => l[Math.floor(Math.random() * l.length)];
const enDia = (dia: string, h: number, m = 0) => leer(`${dia} ${pad(h)}:${pad(m)}:00`).getTime();
const hhmm = (t: number) => fmt(new Date(t)).slice(11, 16);
const bs = (n: number) => 'Bs ' + Math.round(n).toLocaleString('es-BO');

let personal: { recep: number[]; admin: number } | null = null;
async function cargarPersonal() {
  if (personal) return personal;
  const r = await q<{ id_usuario: number; rol: string }>(`select u.id_usuario, r.nombre as rol from usuario u join rol r on r.id_rol = u.id_rol
    where u.estado = 'ACTIVA' and r.nombre in ('RECEPCIONISTA', 'ADMINISTRADOR') order by 1`);
  personal = { recep: r.filter((x) => x.rol === 'RECEPCIONISTA').map((x) => x.id_usuario), admin: r.find((x) => x.rol === 'ADMINISTRADOR')!.id_usuario };
  return personal;
}

function programar(t: number, nombre: string, fn: () => Promise<void>) {
  estado.agenda.push({ t, nombre, fn });
  estado.agenda.sort((a, b) => a.t - b.t);
}

function contar(texto: string, nivel: 'ok' | 'info' | 'aviso' | 'alerta', t: number, tipo: string, monto?: number) {
  estado.acciones++;
  estado.conteo[tipo] = (estado.conteo[tipo] ?? 0) + 1;
  publicar({ tipo, texto: `${hhmm(t)} · ${texto}`, hora: new Date(t).toISOString(), nivel, monto, origen: 'simulador' });
}

async function evento(tipo: string, id_usuario: number | null, t: number, datos: Record<string, unknown>) {
  await mdb().collection('eventos').insertOne({ tipo, id_usuario, rol: id_usuario ? 'HUESPED' : null, fecha: new Date(t), datos, ...SIM() }).catch(() => {});
}

// ---------- plan de cada día simulado ----------
async function planificarDia(dia: string) {
  const { recep } = await cargarPersonal();
  // salidas: 07:00-12:00
  const salidas = await q<{ id_reserva: number; numero: string; huesped: string; id_habitacion: number }>(`select r.id_reserva, h.numero, h.id_habitacion, u.nombres || ' ' || u.apellidos as huesped
    from reserva r join habitacion h on h.id_habitacion = r.id_habitacion join usuario u on u.id_usuario = r.id_huesped
    where r.estado = 'EN_CURSO' and r.fecha_salida <= $1::date`, [dia]);
  for (const r of salidas) programar(enDia(dia, azar(7, 11), azar(0, 59)), 'salida', () => salida(r.id_reserva, r.numero, r.huesped, r.id_habitacion));
  // llegadas: 14:00-22:00
  const llegadas = await q<{ id_reserva: number; documento: string; huesped: string }>(`select r.id_reserva, u.documento, u.nombres || ' ' || u.apellidos as huesped
    from reserva r join usuario u on u.id_usuario = r.id_huesped where r.estado = 'CONFIRMADA' and r.fecha_llegada = $1::date`, [dia]);
  for (const r of llegadas) {
    if (Math.random() < 0.06) continue; // no se presenta
    programar(enDia(dia, azar(14, 21), azar(0, 59)), 'ingreso', () => ingreso(r.id_reserva, r.documento, r.huesped, 0));
  }
  // reservas nuevas: más demanda en julio y agosto
  const mes = Number(dia.slice(5, 7));
  const base = mes === 7 || mes === 8 ? 6 : mes === 12 ? 5 : 4;
  for (let i = 0; i < azar(Math.max(1, base - 2), base + 1); i++) programar(enDia(dia, azar(8, 22), azar(0, 59)), 'reserva', () => nuevaReserva());
  if (Math.random() < 0.45) programar(enDia(dia, azar(9, 20), azar(0, 59)), 'cancelacion', () => cancelar());
  if (Math.random() < 0.18) programar(enDia(dia, azar(8, 18), azar(0, 59)), 'incidencia', () => incidencia(elegir(recep)));
  for (let i = 0; i < azar(0, 2); i++) programar(enDia(dia, azar(9, 22), azar(0, 59)), 'mensaje', () => mensaje());
  for (let i = 0; i < azar(1, 3); i++) programar(enDia(dia, azar(9, 20), azar(0, 59)), 'recarga', () => recarga());
  if (Math.random() < 0.6) programar(enDia(dia, azar(10, 19), azar(0, 59)), 'retiro', () => retiro());
  if (Math.random() < 0.5) programar(enDia(dia, azar(8, 11), azar(0, 59)), 'mantenimiento', () => mantenimiento());
  for (let i = 0; i < azar(2, 4); i++) programar(enDia(dia, azar(8, 22), azar(0, 59)), 'conserjeria', () => conserjeria());
  // cierre del día: no presentados
  programar(enDia(dia, 23, 59) + 30000, 'cierre', async () => {
    const r = await call<{ p_cantidad: number }>('call sp_marcar_no_presentadas($1::date, null)', [dia]).catch(() => ({ p_cantidad: 0 }));
    if (r.p_cantidad) contar(`No presentados: ${r.p_cantidad} reserva${r.p_cantidad > 1 ? 's' : ''} sin reembolso`, 'aviso', enDia(dia, 23, 59), 'NO_PRESENTADA');
  });
}

async function recarga() {
  const t = leer(reloj.get()!).getTime();
  const { recep } = await cargarPersonal();
  const h = await q1<{ id_usuario: number; nombre: string }>(`select u.id_usuario, u.nombres || ' ' || u.apellidos as nombre from usuario u
    join rol r on r.id_rol = u.id_rol and r.nombre = 'HUESPED' where u.estado = 'ACTIVA' order by random() limit 1`);
  if (!h) return;
  const monto = elegir([100, 200, 300, 500]);
  try {
    await call('call sp_recargar_billetera($1,$2,$3,null)', [h.id_usuario, monto, elegir(recep)]);
    contar(`Recarga · ${h.nombre} +${bs(monto)}`, 'info', t, 'RECARGA', monto);
  } catch { /* sin efecto */ }
}

async function retiro() {
  const t = leer(reloj.get()!).getTime();
  const { recep } = await cargarPersonal();
  const h = await q1<{ id_usuario: number; nombre: string; saldo: number }>(`select u.id_usuario, u.nombres || ' ' || u.apellidos as nombre, b.saldo from usuario u
    join rol r on r.id_rol = u.id_rol and r.nombre = 'HUESPED' join billetera b on b.id_usuario = u.id_usuario where b.saldo >= 300 order by random() limit 1`);
  if (!h) return;
  const monto = Math.min(h.saldo - 100, elegir([100, 150, 200, 300]));
  try {
    await call('call sp_retirar_efectivo($1,$2,$3,null)', [h.id_usuario, monto, elegir(recep)]);
    contar(`Retiro en efectivo · ${h.nombre} −${bs(monto)}`, 'aviso', t, 'RETIRO', -monto);
  } catch { /* sin efecto */ }
}

async function mantenimiento() {
  const t = leer(reloj.get()!).getTime();
  const { admin } = await cargarPersonal();
  const h = await q1<{ id_habitacion: number; numero: string }>(`select h.id_habitacion, h.numero from habitacion h where h.estado = 'DISPONIBLE'
    and not exists (select 1 from reserva r where r.id_habitacion = h.id_habitacion and r.estado in ('CONFIRMADA', 'EN_CURSO') and fn_hoy() between r.fecha_llegada and r.fecha_salida)
    and not exists (select 1 from mantenimiento m where m.id_habitacion = h.id_habitacion and m.fecha_fin >= fn_hoy())
    order by random() limit 1`);
  const tm = await q1<{ id_tipo_mantenimiento: number; nombre: string }>('select id_tipo_mantenimiento, nombre from tipo_mantenimiento order by duracion_estimada_dias, random() limit 1');
  if (!h || !tm) return;
  try {
    const hoy = isoDia(new Date(t));
    const r = await call<{ p_id_mantenimiento: number }>('call sp_programar_mantenimiento($1,$2,$3::date,$3::date,$4,$5,null)', [h.id_habitacion, tm.id_tipo_mantenimiento, hoy, admin, 'preventivo']);
    contar(`Mantenimiento · ${h.numero} · ${tm.nombre.toLowerCase()}`, 'aviso', t, 'MANTENIMIENTO');
    await asignar('MANTENIMIENTO', h.id_habitacion, h.numero, elegir([180, 240, 300]), tm.nombre.toLowerCase(), t);
    programar(t + azar(90, 300) * 60000, 'fin-mantenimiento', async () => {
      const t2 = leer(reloj.get()!).getTime();
      try {
        await call('call sp_finalizar_mantenimiento($1,$2)', [r.p_id_mantenimiento, admin]);
        contar(`Mantenimiento terminado · ${h.numero} disponible`, 'ok', t2, 'MANTENIMIENTO_FIN');
      } catch { /* ya terminado */ }
    });
  } catch { /* se cruza con reservas */ }
}

async function salida(id_reserva: number, numero: string, huesped: string, id_habitacion: number) {
  const t = leer(reloj.get()!).getTime();
  const { recep } = await cargarPersonal();
  try {
    await call('call sp_registrar_salida($1,$2)', [id_reserva, elegir(recep)]);
    contar(`Salida · ${huesped} deja la ${numero} → limpieza`, 'info', t, 'SALIDA');
    const tarea = await asignar('LIMPIEZA', id_habitacion, numero, elegir([30, 45, 45, 60]), 'después de la salida', t);
    programar(t + (tarea ? azar(25, 70) : azar(50, 170)) * 60000, 'limpieza', () => limpieza(id_habitacion, numero, tarea));
    if (Math.random() < 0.5) programar(t + azar(2, 30) * 3600000, 'resena', () => resena(id_reserva));
  } catch (e: any) { contar(`Salida pendiente ${numero}: ${String(e.message).slice(0, 60)}`, 'aviso', t, 'ERROR'); }
}

// asigna un empleado libre del cargo que corresponde (tabla empleado, sp_asignar_tarea); null si no hay nadie libre
async function asignar(tipo: 'LIMPIEZA' | 'MANTENIMIENTO' | 'CONSERJERIA', id_habitacion: number, numero: string, minutos: number, nota: string, t: number) {
  try {
    const { recep, admin } = await cargarPersonal();
    const cargo = tipo === 'CONSERJERIA' ? 'CONSERJE' : tipo;
    const e = await q1<{ id_empleado: number; nombres: string }>(`select e.id_empleado, e.nombres from empleado e where e.cargo = $1 and e.estado = 'ACTIVO'
      and not exists (select 1 from tarea x where x.id_empleado = e.id_empleado and x.estado = 'PENDIENTE') order by random() limit 1`, [cargo]);
    if (!e) return null;
    const r = await call<{ p_id_tarea: number }>('call sp_asignar_tarea($1,$2,$3,$4,$5,$6,null)',
      [e.id_empleado, id_habitacion, tipo, minutos, tipo === 'MANTENIMIENTO' ? admin : elegir(recep), nota]);
    contar(`Tarea · ${numero} → ${e.nombres} · ${nota} · ${minutos} min`, 'info', t, 'TAREA');
    return r.p_id_tarea;
  } catch { return null; }
}

async function limpieza(id_habitacion: number, numero: string, id_tarea: number | null = null) {
  const t = leer(reloj.get()!).getTime();
  const { recep } = await cargarPersonal();
  try {
    if (id_tarea) {
      await call('call sp_terminar_tarea($1,$2)', [id_tarea, elegir(recep)]);
      const v = await q1<{ empleado: string; situacion: string; minutos_usados: number; minutos_plazo: number }>('select empleado, situacion, minutos_usados, minutos_plazo from v_tarea where id_tarea = $1', [id_tarea]);
      const tarde = v?.situacion !== 'A_TIEMPO';
      contar(`Limpieza lista · ${numero} disponible · ${v?.empleado.split(' ')[0]} ${v?.minutos_usados} de ${v?.minutos_plazo} min${tarde ? ' (con retraso)' : ''}`, tarde ? 'aviso' : 'ok', t, 'LIMPIEZA');
    } else {
      await call('call sp_terminar_limpieza($1,$2)', [id_habitacion, elegir(recep)]);
      contar(`Limpieza lista · ${numero} disponible`, 'ok', t, 'LIMPIEZA');
    }
  } catch { /* ya no estaba en limpieza */ }
}

async function conserjeria() {
  const t = leer(reloj.get()!).getTime();
  const h = await q1<{ id_habitacion: number; numero: string }>(`select id_habitacion, numero from habitacion where estado = 'OCUPADA' order by random() limit 1`);
  if (!h) return;
  const id = await asignar('CONSERJERIA', h.id_habitacion, h.numero, elegir([15, 20, 30]), elegir(['subir equipaje', 'llevar toallas extra', 'pedido a la habitación', 'revisar la calefacción']), t);
  if (!id) return;
  programar(t + azar(8, 35) * 60000, 'fin-conserjeria', async () => {
    const t2 = leer(reloj.get()!).getTime();
    const { recep } = await cargarPersonal();
    try {
      await call('call sp_terminar_tarea($1,$2)', [id, elegir(recep)]);
      const v = await q1<{ empleado: string; situacion: string }>('select empleado, situacion from v_tarea where id_tarea = $1', [id]);
      contar(`Conserjería lista · ${h.numero} · ${v?.empleado.split(' ')[0]}`, v?.situacion === 'A_TIEMPO' ? 'ok' : 'aviso', t2, 'CONSERJERIA');
    } catch { /* cerrada */ }
  });
}

async function ingreso(id_reserva: number, documento: string, huesped: string, intento: number) {
  const t = leer(reloj.get()!).getTime();
  const { recep } = await cargarPersonal();
  try {
    const r = await call<{ p_numero_habitacion: string }>('call sp_registrar_ingreso($1,$2,$3,null)', [id_reserva, elegir(recep), documento]);
    contar(`Ingreso · ${huesped} → ${r.p_numero_habitacion}`, 'ok', t, 'INGRESO');
  } catch (e: any) {
    if (intento < 3 && (e.code === 'HT003' || e.code === 'HT005')) programar(t + 60 * 60000, 'ingreso', () => ingreso(id_reserva, documento, huesped, intento + 1));
    else contar(`Ingreso rechazado #${id_reserva}: ${String(e.message).slice(0, 70)}`, 'alerta', t, 'ERROR');
  }
}

async function nuevaReserva() {
  const t = leer(reloj.get()!).getTime();
  const hoy = isoDia(new Date(t));
  const { recep } = await cargarPersonal();
  const huesped = await q1<{ id_usuario: number; nombre: string; saldo: number }>(`select u.id_usuario, u.nombres || ' ' || u.apellidos as nombre, b.saldo
    from usuario u join rol r on r.id_rol = u.id_rol and r.nombre = 'HUESPED' join billetera b on b.id_usuario = u.id_usuario
    where u.estado = 'ACTIVA' order by random() limit 1`);
  if (!huesped) return;
  const tipos = await q<{ id_tipo: number; nombre: string; capacidad: number; tarifa_noche: number }>('select id_tipo, nombre, capacidad, tarifa_noche from tipo_habitacion');
  const tipo = elegir(tipos);
  const anticipacion = Math.floor(Math.random() ** 2 * 21);
  const llegadaD = new Date(t); llegadaD.setDate(llegadaD.getDate() + anticipacion);
  if (Math.random() < 0.3) llegadaD.setDate(llegadaD.getDate() + ((5 - llegadaD.getDay() + 7) % 7));
  const llegada = isoDia(llegadaD);
  const noches = 1 + Math.floor(Math.random() ** 1.8 * 4);
  const salidaD = new Date(llegadaD); salidaD.setDate(salidaD.getDate() + noches);
  const salidaS = isoDia(salidaD);
  const personas = azar(1, tipo.capacidad);
  const propia = Math.random() < 0.6;
  const total = tipo.tarifa_noche * noches;
  const libres = await q1<{ n: number }>('select count(*)::int as n from fn_habitaciones_disponibles($1::date, $2::date, $3, $4)', [llegada, salidaS, tipo.id_tipo, personas]);
  await evento('BUSQUEDA', propia ? huesped.id_usuario : null, t - 120000, { llegada, salida: salidaS, personas, resultados: libres?.n ?? 0, tipos_sin_cupo: libres?.n ? [] : [tipo.nombre] });
  if (!libres?.n) { contar(`Sin cupo · ${tipo.nombre.toLowerCase()} ${llegada.slice(8)}/${llegada.slice(5, 7)}`, 'aviso', t, 'SIN_CUPO'); return; }
  try {
    if (huesped.saldo < total) {
      const monto = Math.ceil((total - huesped.saldo) / 100) * 100 + 100;
      await call('call sp_recargar_billetera($1,$2,$3,null)', [huesped.id_usuario, monto, elegir(recep)]);
      contar(`Recarga · ${huesped.nombre} +${bs(monto)}`, 'info', t, 'RECARGA', monto);
    }
    const r = await call<{ p_id_reserva: number }>('call sp_reservar($1,$2,$3,$4,$5,$6,null)',
      [huesped.id_usuario, tipo.id_tipo, llegada, salidaS, personas, propia ? huesped.id_usuario : elegir(recep)]);
    estado.ingresos += total;
    contar(`Reserva #${r.p_id_reserva} · ${tipo.nombre.toLowerCase()} · ${noches} n · ${huesped.nombre.split(' ')[0]}`, 'ok', t, 'RESERVA', total);
    await evento('RESERVA', huesped.id_usuario, t, { id_reserva: r.p_id_reserva, id_tipo: tipo.id_tipo, tipo: tipo.nombre, total, llegada, noches, canal: propia ? 'AUTOSERVICIO' : 'RECEPCION', simulada: true });
  } catch (e: any) {
    contar(`Reserva rechazada: ${String(e.message).slice(0, 70)}`, 'alerta', t, 'ERROR');
  }
}

async function cancelar() {
  const t = leer(reloj.get()!).getTime();
  const r = await q1<{ id_reserva: number; id_huesped: number; nombre: string }>(`select r.id_reserva, r.id_huesped, u.nombres as nombre from reserva r join usuario u on u.id_usuario = r.id_huesped
    where r.estado = 'CONFIRMADA' and r.fecha_llegada > fn_hoy() order by random() limit 1`);
  if (!r) return;
  try {
    const x = await call<{ p_reembolso: number }>('call sp_cancelar($1,$2,false,null)', [r.id_reserva, r.id_huesped]);
    estado.ingresos -= x.p_reembolso ?? 0;
    contar(`Cancelación #${r.id_reserva} · ${r.nombre} · reembolso ${bs(x.p_reembolso ?? 0)}`, 'aviso', t, 'CANCELACION', -(x.p_reembolso ?? 0));
    await evento('CANCELACION', r.id_huesped, t, { id_reserva: r.id_reserva, reembolso: x.p_reembolso });
  } catch { /* cambio de estado entre medio */ }
}

const INCIDENCIAS: [string, string, string][] = [
  ['PLOMERIA', 'La ducha pierde agua', 'MEDIA'], ['ELECTRICIDAD', 'Tomacorriente sin energía', 'BAJA'], ['CLIMATIZACION', 'La calefacción no enciende', 'ALTA'],
  ['MOBILIARIO', 'Cortina descolgada', 'BAJA'], ['CERRADURA', 'La tarjeta no abre', 'MEDIA'], ['RUIDO', 'Ruido de la calle por la ventana', 'BAJA']
];
async function incidencia(id_recep: number) {
  const t = leer(reloj.get()!).getTime();
  const h = await q1<{ id_habitacion: number; numero: string; piso: number; estado: string }>(`select id_habitacion, numero, piso, estado from habitacion where estado <> 'FUERA_DE_SERVICIO' order by random() limit 1`);
  const quien = await q1<{ nombre: string }>(`select nombres || ' ' || apellidos as nombre from usuario where id_usuario = $1`, [id_recep]);
  if (!h || !quien) return;
  const [categoria, titulo, gravedad] = elegir(INCIDENCIAS);
  const _id = new ObjectId();
  try {
    await tx(async (c) => {
      const { p_id_incidencia } = (await c.query('call sp_reportar_incidencia($1,$2,$3,null)', [h.id_habitacion, id_recep, _id.toHexString()])).rows[0];
      const autor = { id_usuario: id_recep, nombre: quien.nombre, rol: 'RECEPCIONISTA' };
      await mdb().collection('incidencias').insertOne({ _id, id_incidencia: p_id_incidencia, id_habitacion: h.id_habitacion, numero_habitacion: h.numero, piso: h.piso,
        estado_habitacion: h.estado, categoria, gravedad, titulo, descripcion: '', estado: 'ABIERTA', reportado_por: autor, fecha: new Date(t),
        fotos: [], comentarios: [], historial: [{ estado: 'ABIERTA', fecha: new Date(t), ...autor }], id_mantenimiento: null, ...SIM() });
    });
    contar(`Incidencia · ${h.numero} · ${titulo}`, gravedad === 'ALTA' ? 'alerta' : 'aviso', t, 'INCIDENCIA');
  } catch { /* sin efecto */ }
}

const PREGUNTAS = [['Ingreso anticipado', '¿Puedo dejar mi equipaje antes de las 14:00?'], ['Factura', 'Necesito factura con NIT.'], ['Almohada extra', '¿Me pueden subir una almohada?'], ['Traslado', '¿Tienen taxi al aeropuerto?']];
async function mensaje() {
  const t = leer(reloj.get()!).getTime();
  const r = await q1<{ id_reserva: number; id_huesped: number; nombre: string }>(`select r.id_reserva, r.id_huesped, u.nombres || ' ' || u.apellidos as nombre
    from reserva r join usuario u on u.id_usuario = r.id_huesped where r.estado in ('CONFIRMADA', 'EN_CURSO') order by random() limit 1`);
  if (!r) return;
  const [asunto, texto] = elegir(PREGUNTAS);
  await mdb().collection('conversaciones').insertOne({ id_huesped: r.id_huesped, nombre_huesped: r.nombre, id_reserva: r.id_reserva, asunto, estado: 'ABIERTA',
    creado: new Date(t), actualizado: new Date(t), no_leidos: { huesped: 0, recepcion: 1 },
    mensajes: [{ autor: { id_usuario: r.id_huesped, nombre: r.nombre, rol: 'HUESPED' }, texto, fecha: new Date(t) }], ...SIM() });
  contar(`Mensaje · ${r.nombre.split(' ')[0]}: ${asunto.toLowerCase()}`, 'info', t, 'MENSAJE');
}

async function resena(id_reserva: number) {
  const t = leer(reloj.get()!).getTime();
  const r = await q1(`select r.id_reserva, r.id_huesped, u.nombres || ' ' || u.apellidos as huesped, r.fecha_llegada, r.fecha_salida, h.id_habitacion, h.numero, t.nombre as tipo
    from reserva r join usuario u on u.id_usuario = r.id_huesped join habitacion h on h.id_habitacion = r.id_habitacion join tipo_habitacion t on t.id_tipo = h.id_tipo
    where r.id_reserva = $1 and r.estado = 'FINALIZADA'`, [id_reserva]);
  if (!r) return;
  const ruido = ['103', '104'].includes(r.numero) ? -1.3 : 0;
  const lim = (n: number) => Math.max(1, Math.min(5, Math.round(n)));
  const aspectos = { limpieza: lim(4.3 + Math.random() - 0.5), atencion: lim(4.2 + Math.random() - 0.5), comodidad: lim(4 + Math.random() - 0.5), silencio: lim(4.2 + ruido + Math.random() - 0.5), desayuno: lim(4 + Math.random() - 0.5) };
  const cal = lim(Object.values(aspectos).reduce((a, b) => a + b, 0) / 5 + (Math.random() - 0.5) * 0.6);
  try {
    await mdb().collection('resenas').insertOne({ id_reserva: r.id_reserva, id_huesped: r.id_huesped, nombre_huesped: r.huesped, id_habitacion: r.id_habitacion,
      numero_habitacion: r.numero, tipo_habitacion: r.tipo, estancia: { llegada: new Date(r.fecha_llegada), salida: new Date(r.fecha_salida) }, calificacion: cal,
      comentario: cal >= 4 ? 'Muy buena estadía.' : aspectos.silencio <= 3 ? 'Se escucha mucho la calle.' : 'Correcto.', aspectos,
      etiquetas: aspectos.silencio <= 3 ? ['ruido'] : cal >= 5 ? ['limpieza'] : [], fotos: [], respuestas: [], visible: true, fecha: new Date(t), ...SIM() });
    contar(`Reseña ${'★'.repeat(cal)}${'☆'.repeat(5 - cal)} · ${r.numero} · ${r.huesped.split(' ')[0]}`, cal <= 2 ? 'alerta' : cal === 3 ? 'aviso' : 'ok', t, 'RESENA');
  } catch { /* ya reseñada */ }
}

// ---------- motor ----------
async function tic() {
  if (estado.ocupado || estado.fase !== 'corriendo') return;
  estado.ocupado = true;
  try {
    const actual = leer(reloj.get()!).getTime();
    const hasta = Math.min(estado.hasta, actual + estado.velocidad * 60000);
    const diaHasta = isoDia(new Date(hasta));
    if (estado.dia !== diaHasta) {
      let d = estado.dia ? new Date(leer(estado.dia + ' 12:00:00').getTime() + 86400000) : new Date(actual);
      while (isoDia(d) <= diaHasta) { await planificarDia(isoDia(d)); d = new Date(d.getTime() + 86400000); }
      estado.dia = diaHasta;
    }
    let hubo = false;
    while (estado.agenda.length && estado.agenda[0].t <= hasta) {
      if (estado.fase !== 'corriendo') return;
      const a = estado.agenda.shift()!;
      if (a.t < actual - 86400000) continue;
      reloj.set(fmt(new Date(Math.max(a.t, actual))));
      await a.fn().catch((e) => console.error('[simulador]', a.nombre, e.message));
      hubo = true;
    }
    if (estado.fase !== 'corriendo') return;
    reloj.set(fmt(new Date(hasta)));
    if (hubo) avisarCambio();
    publicarReloj();
    if (hasta >= estado.hasta) {
      parar('terminada');
      publicar({ tipo: 'SIMULADOR', texto: 'Día simulado completo: puedes deshacerlo o conservarlo', hora: new Date().toISOString(), nivel: 'ok', origen: 'simulador' });
    }
  } finally { estado.ocupado = false; }
}

let ultimoReloj = 0;
function publicarReloj() {
  if (Date.now() - ultimoReloj < 900) return;
  ultimoReloj = Date.now();
  publicar({ tipo: 'RELOJ', texto: reloj.get() ?? '', hora: new Date().toISOString(), origen: 'simulador' });
}

function parar(fase: 'pausada' | 'terminada') {
  if (estado.timer) clearInterval(estado.timer);
  estado.timer = null;
  estado.fase = fase;
  avisarCambio();
}

const arrancar = () => { estado.timer = setInterval(() => { tic().catch((e) => console.error('[simulador]', e.message)); }, 1000); };

// simula un día completo (24 h desde la hora actual del hotel) dentro de una transacción que se puede deshacer
export async function iniciar(minutosReales: number) {
  if (estado.fase === 'corriendo') return info();
  if (estado.fase === 'pausada') { estado.fase = 'corriendo'; arrancar(); return info(); }
  if (estado.fase === 'terminada') throw new Error('Primero deshaz o conserva el día simulado.');
  const ahora = await q1<{ a: string }>(`select to_char(fn_ahora(), 'YYYY-MM-DD HH24:MI:SS') as a`);
  const relojAntes = reloj.get();
  estado.id = 'sim-' + Date.now().toString(36);
  estadoSimulacion.set({ id: estado.id, relojAntes });
  await abrirCaja();
  reloj.set(ahora!.a);
  estado.velocidad = 1440 / (Math.max(1, Math.min(10, minutosReales)) * 60);
  estado.desde = ahora!.a;
  estado.hasta = leer(ahora!.a).getTime() + 86400000;
  estado.acciones = 0; estado.ingresos = 0; estado.conteo = {};
  estado.dia = ''; estado.agenda = [];
  estado.fase = 'corriendo';
  arrancar();
  publicar({ tipo: 'SIMULADOR', texto: `Simulación de un día desde ${ahora!.a.slice(0, 16)} · dura ${minutosReales} min`, hora: new Date().toISOString(), nivel: 'info', origen: 'simulador' });
  return info();
}

export function pausar() {
  if (estado.fase === 'corriendo') parar('pausada');
  return info();
}

async function borrarMongo(id: string) {
  const db = mdb();
  await Promise.all(['resenas', 'conversaciones', 'incidencias', 'eventos'].map((c) => db.collection(c).deleteMany({ sim: id }).catch(() => null)));
}

async function esperarTic() {
  if (estado.timer) clearInterval(estado.timer);
  estado.timer = null;
  while (estado.ocupado) await new Promise((r) => setTimeout(r, 100));
}

// deshacer: ROLLBACK de la transacción + borrar los documentos de la corrida + reloj como estaba
export async function deshacer() {
  if (estado.fase === 'libre') return info();
  await esperarTic();
  const sim = estadoSimulacion.get();
  await cerrarCaja(false);
  await borrarMongo(estado.id);
  reloj.set(sim?.relojAntes ?? null);
  estadoSimulacion.set(null);
  estado.fase = 'libre'; estado.agenda = [];
  publicar({ tipo: 'SIMULADOR', texto: 'Simulación deshecha: datos y hora como antes', hora: new Date().toISOString(), nivel: 'ok', origen: 'simulador' });
  avisarCambio();
  return info();
}

export async function conservar() {
  if (estado.fase === 'libre') return info();
  await esperarTic();
  await cerrarCaja(true);
  estadoSimulacion.set(null);
  estado.fase = 'libre'; estado.agenda = [];
  publicar({ tipo: 'SIMULADOR', texto: 'Día simulado guardado en hotel_db', hora: new Date().toISOString(), nivel: 'info', origen: 'simulador' });
  avisarCambio();
  return info();
}

// si el servidor se cerró a mitad de una simulación, PostgreSQL ya la deshizo: falta Mongo y el reloj
export async function recuperar() {
  const sim = estadoSimulacion.get();
  if (!sim) return;
  await borrarMongo(sim.id).catch(() => {});
  reloj.set(sim.relojAntes);
  estadoSimulacion.set(null);
  console.log('[simulador] simulación interrumpida: se deshizo');
}

export function info() {
  const desde = estado.desde ? leer(estado.desde).getTime() : 0;
  const actual = reloj.get() ? leer(reloj.get()!).getTime() : 0;
  return {
    fase: estado.fase, activo: estado.fase === 'corriendo', velocidad: estado.velocidad, reloj: reloj.get(), desde: estado.desde,
    progreso: estado.fase === 'libre' || !desde ? 0 : Math.min(1, (actual - desde) / 86400000),
    acciones: estado.acciones, ingresos: estado.ingresos, conteo: estado.conteo, pendientes: estado.agenda.length
  };
}
