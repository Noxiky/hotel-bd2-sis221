import { useEffect, useState } from 'react';
import { Activity, Brain, Settings, ShieldCheck, Plus, Trash2, Power, Unlock, Clock, Pencil, Hammer, Play, Square, RotateCcw, Save, Gauge, Building2, Crown, Lock, AlertTriangle, History } from 'lucide-react';
import { api, bs, fechaCorta, fechaHora } from '../api';
import { Shell, abrir, type Sesion } from '../App';
import {
  AvisoLinea, BarrasH, Campo, Chips, Columnas, Contador, Dato, Estado, IconoTipo, Modal, Opciones, Pasos, Pestanas, Regla, Tarjeta, Vacio, COLOR_ESTADO, textoEstado,
  useAccion, useConfirmar, useDatos, useVivo
} from '../ui';
import { Abridor, Actividad, ProgramarMantenimiento, seccionesRecepcion, useContadoresRecepcion } from './Recepcion';
import { TarjetaResena, type Resena } from './Comun';
import { Edificio3D, type Hab3D } from '../Edificio3D';
import { Repeticion } from './Repeticion';

export function PanelAdmin({ sesion, salir }: { sesion: Sesion; salir: () => void }) {
  const c = useContadoresRecepcion();
  const operacion = seccionesRecepcion(sesion, c).map((s) => ({ ...s, grupo: 'Operación' }));
  return (
    <Shell sesion={sesion} salir={salir} secciones={[
      { id: 'resumen', etiqueta: 'Resumen', icono: Activity, grupo: 'Gestión', render: () => <Resumen /> },
      operacion[0],
      { id: 'repeticion', etiqueta: 'Repetir un día', icono: History, grupo: 'Gestión', render: () => <Repeticion hoy={sesion.hoy!} /> },
      { id: 'mantenimiento', etiqueta: 'Mantenimiento', icono: Hammer, grupo: 'Gestión', render: () => <Mantenimiento sesion={sesion} /> },
      { id: 'clientes', etiqueta: 'Clientes', icono: Brain, grupo: 'Gestión', render: () => <Clientes /> },
      { id: 'cuentas', etiqueta: 'Cuentas', icono: ShieldCheck, grupo: 'Gestión', render: () => <Cuentas /> },
      { id: 'ajustes', etiqueta: 'Ajustes', icono: Settings, grupo: 'Gestión', render: () => <Ajustes sesion={sesion} /> },
      ...operacion.slice(1)
    ]}><Abridor sesion={sesion} /></Shell>
  );
}

// ================= simulador: un día, dentro de una transacción que se puede deshacer =================
interface Sim { fase: 'libre' | 'corriendo' | 'pausada' | 'terminada'; reloj: string | null; desde: string; progreso: number; acciones: number; ingresos: number; conteo: Record<string, number> }
function Motor() {
  const { version, reloj: relojVivo } = useVivo();
  const { datos: s, recargar } = useDatos<Sim>(`/admin/simulador?v=${version}`);
  const [dur, setDur] = useState(2);
  const { ocupado, ejecutar } = useAccion();
  const { confirmar, nodo } = useConfirmar();
  const fase = s?.fase ?? 'libre';
  const enCurso = fase !== 'libre';
  const hora = (relojVivo ?? s?.reloj ?? '').slice(11, 16);
  const k = s?.conteo ?? {};
  const progreso = fase === 'corriendo' && relojVivo && s?.desde ? Math.min(1, (new Date(relojVivo.replace(' ', 'T')).getTime() - new Date(s.desde.replace(' ', 'T')).getTime()) / 86400000) : s?.progreso ?? 0;
  const post = (url: string, msg: string, cuerpo?: unknown) => ejecutar(() => api.post(url, cuerpo), msg).then(recargar);
  return (
    <div className={`motor ${fase === 'corriendo' ? 'activo' : ''}`} style={{ flexDirection: 'column', alignItems: 'stretch' }}>
      <div className="fila" style={{ gap: 14 }}>
        <Gauge size={26} style={{ color: fase === 'corriendo' ? 'var(--color-live)' : 'var(--color-accent)' }} />
        <div className="pila" style={{ gap: 2, minWidth: 240, flex: 1 }}>
          <b style={{ fontSize: 16 }}>Simular un día {fase === 'corriendo' && <span className="ok">· en marcha</span>}{fase === 'pausada' && <span className="aviso-t">· detenida</span>}{fase === 'terminada' && <span className="info-t">· terminado</span>}</b>
          <span className="faint" style={{ fontSize: 12.5 }}>{enCurso
            ? 'Todo ocurre dentro de una transacción abierta: las pantallas lo ven, pero hotel_db no cambia hasta que elijas conservarlo.'
            : '24 horas del hotel: reservas, recargas, retiros, ingresos, salidas, limpiezas, mantenimientos, incidencias y reseñas, por los procedimientos. Al final se puede deshacer.'}</span>
        </div>
        {!enCurso && <Chips etiqueta="Duración" valor={dur} cambiar={setDur} opciones={[[1, 'en 1 min'], [2, 'en 2 min'], [5, 'en 5 min']]} />}
        {fase === 'libre' && <button className="boton primario" disabled={ocupado} onClick={() => post('/admin/simulador/iniciar', 'Simulación iniciada.', { minutos: dur })}><Play size={15} /> Simular 1 día</button>}
        {fase === 'corriendo' && <button className="boton peligro" onClick={() => post('/admin/simulador/pausar', 'Simulación detenida.')}><Square size={15} /> Detener</button>}
        {fase === 'pausada' && <button className="boton primario" disabled={ocupado} onClick={() => post('/admin/simulador/iniciar', 'Sigue la simulación.', { minutos: dur })}><Play size={15} /> Seguir</button>}
        {enCurso && fase !== 'corriendo' && <button className="boton exito" disabled={ocupado} onClick={() => post('/admin/simulador/deshacer', 'Deshecho: datos y hora como antes.')}><RotateCcw size={15} /> Deshacer todo</button>}
        {enCurso && fase !== 'corriendo' && <button className="boton fantasma" disabled={ocupado} onClick={() => confirmar('Conservar el día simulado', 'Los cambios se guardan en hotel_db (COMMIT) y ya no se pueden deshacer desde aquí.', 'Conservar', () => post('/admin/simulador/conservar', 'Guardado en hotel_db.'), true)}><Save size={15} /> Conservar</button>}
      </div>
      {enCurso && (
        <>
          <div style={{ position: 'relative', height: 8, borderRadius: 4, background: 'var(--color-bg-hover)', overflow: 'hidden' }}>
            <div style={{ position: 'absolute', inset: 0, width: `${progreso * 100}%`, background: 'linear-gradient(90deg, var(--color-live), var(--color-accent))', transition: 'width .9s linear' }} />
          </div>
          <div className="fila" style={{ gap: 22, fontSize: 13 }}>
            <span className="mono" style={{ fontSize: 22, color: 'var(--color-accent-strong)' }}>{hora}</span>
            <span><span className="faint">ventas </span><b className="mono ok"><Contador valor={s?.ingresos ?? 0} formato={(n) => bs(Math.round(n))} /></b></span>
            {[['RESERVA', 'reservas'], ['INGRESO', 'ingresos'], ['SALIDA', 'salidas'], ['LIMPIEZA', 'limpiezas'], ['RECARGA', 'recargas'], ['RETIRO', 'retiros'], ['CANCELACION', 'cancelaciones'], ['MANTENIMIENTO', 'mantenimientos'], ['INCIDENCIA', 'incidencias']].map(([t, n]) => (
              <span key={t}><b className="mono"><Contador valor={k[t] ?? 0} /></b> <span className="faint">{n}</span></span>
            ))}
          </div>
        </>
      )}
      {nodo}
    </div>
  );
}

// ================= resumen =================
interface Res { kpi: Record<string, number | null>; ocupacion: { fecha: string; ocupacion: number }[]; ingresos: { mes: string; neto: number }[] }
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const mes = (m: string) => MESES[Number(m.slice(5, 7)) - 1];

function Resumen() {
  const { datos: d } = useDatos<Res>('/admin/resumen', { vivo: true });
  if (!d) return <Motor />;
  const k = d.kpi;
  const hoy = d.ocupacion[6]?.fecha;
  const pico = [...d.ingresos].sort((a, b) => b.neto - a.neto)[0];
  return (
    <>
      <Motor />
      <div className="rejilla r4">
        <Dato etiqueta="Ocupación hoy" valor={<Contador valor={Number(k.ocupacion_hoy ?? 0)} />} unidad="%" tono="brillo" sub={`${k.en_casa} en casa · ${k.llegadas_hoy} llegan hoy`} />
        <Dato etiqueta="Ingreso neto 30 días" valor={<Contador valor={Number(k.ingreso_30d ?? 0)} formato={(n) => bs(Math.round(n))} />} tono="ok" sub="Pagos − reembolsos" />
        <Dato etiqueta="Calificación" valor={k.calificacion ?? '—'} unidad="/ 5" tono="oro" sub={`${k.resenas} reseñas (MongoDB)`} />
        <Dato etiqueta="Por resolver" valor={<Contador valor={Number(k.incidencias) + Number(k.sin_leer) + Number(k.bloqueadas)} />} tono={Number(k.bloqueadas) || Number(k.incidencias) ? 'aviso' : 'ok'}
          sub={`${k.incidencias} incidencias · ${k.sin_leer} chats · ${k.bloqueadas} bloqueadas`} />
      </div>
      <div className="rejilla" style={{ gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)' }}>
        <div className="pila">
          <Tarjeta kicker="fn_ocupacion_dia · −6 a +13 días" titulo="Ocupación">
            <Columnas linea puntos={d.ocupacion.map((o) => ({ etiqueta: fechaCorta(o.fecha), valor: Number(o.ocupacion ?? 0) }))} formato={(n) => `${Math.round(n)}%`} marcar={hoy ? fechaCorta(hoy) : undefined} />
            <p className="conclusion">El punto azul es hoy. A la derecha solo cuentan reservas confirmadas: <b>lo que falta vender</b>.</p>
          </Tarjeta>
          <Tarjeta kicker="movimiento_billetera" titulo="Ingreso neto por mes">
            <Columnas puntos={d.ingresos.map((i) => ({ etiqueta: mes(i.mes), valor: Number(i.neto) }))} formato={(n) => `${Math.round(n / 1000)}k`} marcar={pico ? mes(pico.mes) : undefined} />
            {pico && <p className="conclusion">Mes más alto: <b>{mes(pico.mes)}</b> con {bs(pico.neto)}.</p>}
          </Tarjeta>
        </div>
        <Actividad alto={640} />
      </div>
      <div className="rejilla r3">
        <Dato etiqueta="Reservas futuras" valor={<Contador valor={Number(k.futuras ?? 0)} />} tono="info" />
        <Dato etiqueta="Saldo en billeteras" valor={bs(Number(k.saldo_billeteras))} sub="Dinero de huéspedes en custodia" />
        <Dato etiqueta="Fuera de servicio" valor={k.fuera_de_servicio} tono={Number(k.fuera_de_servicio) ? 'alerta' : undefined} sub="Habitaciones retiradas" />
      </div>
    </>
  );
}

// ================= clientes (MongoDB) =================
interface Cli {
  resenas: { por_tipo: { tipo: string; promedio: number; cantidad: number }[]; aspectos: { aspecto: string; promedio: number }[]; etiquetas: { etiqueta: string; cantidad: number; nota: number }[];
    por_mes: { mes: string; promedio: number; cantidad: number }[]; silencio: { habitacion: string; promedio: number; cantidad: number }[]; distribucion: { estrellas: number; cantidad: number }[]; bajas: Resena[] };
  incidencias: { categoria: { categoria: string; cantidad: number }[]; habitacion: { habitacion: string; cantidad: number }[] };
  eventos: { busquedas: number; reservas: number; fallidas: number; cancelaciones: number; por_mes: { mes: string; busquedas: number; sin_cupo: number }[]; tipos_sin_cupo: { tipo: string; cantidad: number }[] };
  conversaciones: { total: number; asuntos: { asunto: string; cantidad: number }[]; respuesta_mediana_min: number | null };
}
const ASP: Record<string, string> = { limpieza: 'Limpieza', atencion: 'Atención', comodidad: 'Comodidad', silencio: 'Silencio', desayuno: 'Desayuno' };

function Clientes() {
  const { datos: d } = useDatos<Cli>('/admin/clientes', { vivo: true });
  if (!d) return null;
  const r = d.resenas;
  const peor = r.aspectos[0];
  const ruidosa = r.silencio[0];
  const conversion = d.eventos.busquedas ? Math.round((d.eventos.reservas / d.eventos.busquedas) * 100) : 0;
  const tipoFalta = d.eventos.tipos_sin_cupo[0];
  const pico = [...d.eventos.por_mes].sort((a, b) => b.sin_cupo - a.sin_cupo)[0];
  const total = r.distribucion.reduce((a, x) => a + x.cantidad, 0);
  const prom = total ? (r.distribucion.reduce((a, x) => a + x.estrellas * x.cantidad, 0) / total).toFixed(1) : '—';
  return (
    <>
      <div className="rejilla r4">
        <Dato etiqueta="Reseñas" valor={total} sub={`promedio ${prom} / 5`} tono="oro" />
        <Dato etiqueta="Búsquedas → reserva" valor={conversion} unidad="%" tono="info" sub={`${d.eventos.reservas} de ${d.eventos.busquedas} búsquedas`} />
        <Dato etiqueta="Respuesta en chat" valor={d.conversaciones.respuesta_mediana_min ?? '—'} unidad="min" sub={`mediana · ${d.conversaciones.total} conversaciones`} />
        <Dato etiqueta="Aspecto más débil" valor={peor ? ASP[peor.aspecto] : '—'} tono="aviso" sub={peor ? `${peor.promedio} / 5` : ''} />
      </div>
      <div className="rejilla r2">
        <Tarjeta kicker="resenas · $group por tipo" titulo="Calificación por tipo">
          <Regla filas={r.por_tipo.map((x) => ({ etiqueta: `${x.tipo.toLowerCase()} (${x.cantidad})`, valor: x.promedio }))} referencia={{ valor: Number(prom), etiqueta: `general ${prom}` }} />
          <p className="conclusion">Escala de las estrellas ampliada para ver diferencias: verde 4 o más, amarillo 3.5 a 4, rojo menos de 3.5. La línea azul es el promedio general. Mejor valorada: <b>{r.por_tipo[0]?.tipo.toLowerCase()}</b>.</p>
        </Tarjeta>
        <Tarjeta kicker="resenas · $objectToArray + $unwind" titulo="Aspectos">
          <Regla filas={r.aspectos.map((x) => ({ etiqueta: ASP[x.aspecto] ?? x.aspecto, valor: x.promedio }))} referencia={{ valor: Number(prom), etiqueta: `general ${prom}` }} />
          <p className="conclusion">El más bajo es <b>{peor && ASP[peor.aspecto].toLowerCase()}</b>: es donde invertir primero.</p>
        </Tarjeta>
        <Tarjeta kicker="resenas · aspectos.silencio por habitación" titulo="Silencio por habitación">
          <Regla filas={r.silencio.slice(0, 8).map((x) => ({ etiqueta: `hab. ${x.habitacion}`, valor: x.promedio, n: x.cantidad }))} />
          {ruidosa && <p className="conclusion"><b>{ruidosa.habitacion}</b> concentra las quejas de ruido ({ruidosa.promedio} / 5): da a la avenida → aislar la ventana o asignarla al final.</p>}
        </Tarjeta>
        <Tarjeta kicker="resenas · $unwind etiquetas" titulo="Etiquetas más usadas">
          <BarrasH filas={r.etiquetas.slice(0, 8).map((x) => ({ etiqueta: `#${x.etiqueta}`, valor: x.cantidad, color: x.nota < 4 ? 'var(--color-warning)' : undefined }))} />
          <p className="conclusion">En amarillo, etiquetas con nota promedio menor a 4.</p>
        </Tarjeta>
        <Tarjeta kicker="eventos · BUSQUEDA por mes" titulo="Demanda sin atender">
          <Columnas puntos={d.eventos.por_mes.map((x) => ({ etiqueta: mes(x.mes), valor: x.sin_cupo, extra: x.busquedas }))} marcar={pico ? mes(pico.mes) : undefined} />
          <p className="conclusion">Barras claras: búsquedas; sólidas: búsquedas sin cupo. {tipoFalta && <>El tipo que más falta es <b>{tipoFalta.tipo.toLowerCase()}</b> → subir su tarifa en temporada alta.</>}</p>
        </Tarjeta>
        <Tarjeta kicker="incidencias · $facet" titulo="Incidencias">
          <BarrasH filas={d.incidencias.categoria.map((x) => ({ etiqueta: x.categoria.toLowerCase(), valor: x.cantidad }))} />
          <p className="conclusion">Habitaciones con más reportes: {d.incidencias.habitacion.slice(0, 3).map((x) => <b key={x.habitacion}>{x.habitacion} </b>)}</p>
        </Tarjeta>
      </div>
      <div className="rejilla r2">
        <Tarjeta kicker="conversaciones" titulo="Lo que más preguntan"><BarrasH filas={d.conversaciones.asuntos.map((x) => ({ etiqueta: x.asunto, valor: x.cantidad }))} /></Tarjeta>
        <Tarjeta kicker="calificacion ≤ 2" titulo="Reseñas críticas recientes">
          {r.bajas.length === 0 ? <Vacio texto="Sin reseñas críticas." /> : <div className="pila">{r.bajas.slice(0, 3).map((x) => <TarjetaResena key={x._id} r={x} />)}</div>}
        </Tarjeta>
      </div>
    </>
  );
}

// ================= mantenimiento: el edificio como tablero de juego =================
interface Mant { id_mantenimiento: number; fecha_inicio: string; fecha_fin: string; observacion: string | null; id_habitacion: number; numero: string; estado_habitacion: string; tipo: string; administrador: string; situacion: string; id_documento: string | null }
interface Config { tipos: { id_tipo: number; nombre: string; capacidad: number; tarifa_noche: number; descripcion: string | null; habitaciones: number }[]; habitaciones: { id_habitacion: number; numero: string; piso: number; estado: string; id_tipo: number; tipo: string; con_historial: boolean }[]; tipos_mantenimiento: { id_tipo_mantenimiento: number; nombre: string; descripcion: string | null; duracion_estimada_dias: number }[] }

function Mantenimiento({ sesion }: { sesion: Sesion }) {
  const { datos } = useDatos<Mant[]>('/admin/mantenimientos', { vivo: true });
  const cfg = useDatos<Config>('/admin/config', { vivo: true });
  const inc = useDatos<{ habitaciones: { id_habitacion: number; incidencias: number; incidencia_alta: boolean }[] }>('/recepcion/tablero', { vivo: true });
  const [hab, setHab] = useState<{ id_habitacion: number; numero: string } | null>(null);
  const [vista, setVista] = useState<'plano' | '3d'>('plano');
  const { ejecutar } = useAccion();
  const { confirmar, nodo } = useConfirmar();
  const porHab = new Map((datos ?? []).filter((m) => m.situacion !== 'TERMINADO').map((m) => [m.id_habitacion, m]));
  const incid = new Map((inc.datos?.habitaciones ?? []).map((h) => [h.id_habitacion, h]));
  const habs = cfg.datos?.habitaciones ?? [];
  const pisos = [...new Set(habs.map((h) => h.piso))].sort((a, b) => b - a);
  const modelo: Hab3D[] = habs.map((h) => ({
    id: h.id_habitacion, numero: h.numero, piso: h.piso, activa: true, pulso: (incid.get(h.id_habitacion)?.incidencias ?? 0) > 0,
    color: porHab.has(h.id_habitacion) ? 'var(--color-warning)' : COLOR_ESTADO[h.estado], texto: porHab.get(h.id_habitacion) ? ` ${porHab.get(h.id_habitacion)!.tipo.toLowerCase()} hasta ${fechaCorta(porHab.get(h.id_habitacion)!.fecha_fin)}` : ` ${textoEstado(h.estado).toLowerCase()} · toca para programar`
  }));
  const enCurso = (datos ?? []).filter((m) => m.situacion === 'EN_CURSO').length;
  const programados = (datos ?? []).filter((m) => m.situacion === 'PROGRAMADO').length;
  const conIncidencia = [...incid.values()].filter((x) => x.incidencias > 0).length;
  return (
    <>
      <div className="rejilla r3">
        <Dato etiqueta="En curso" valor={enCurso} tono={enCurso ? 'aviso' : 'ok'} sub="Habitaciones bloqueadas hoy" />
        <Dato etiqueta="Programados" valor={programados} tono="info" sub="A futuro" />
        <Dato etiqueta="Con incidencias" valor={conIncidencia} tono={conIncidencia ? 'alerta' : 'ok'} sub="Laten en el plano" />
      </div>
      <Tarjeta kicker="Toca una habitación para programarle mantenimiento" titulo="Edificio"
        acciones={<Pestanas etiqueta="Vista" valor={vista} cambiar={setVista} opciones={[['plano', 'Plano'], ['3d', <><Building2 size={15} /> 3D</>]]} />}>
        {vista === '3d' ? <Edificio3D habitaciones={modelo} onElegir={(id) => { const h = habs.find((x) => x.id_habitacion === id); if (h) setHab(h); }} /> : (
          <div className="planta">
            {pisos.map((p) => (
              <div key={p} className="piso">
                <div className="piso-n"><span>PISO</span><b>{p}</b></div>
                <div className="piso-plano">
                  {habs.filter((h) => h.piso === p).map((h) => {
                    const m = porHab.get(h.id_habitacion);
                    const i = incid.get(h.id_habitacion);
                    return (
                      <button key={h.id_habitacion} className="hab" data-estado={m ? 'MANTENIMIENTO' : h.estado} onClick={() => setHab(h)}>
                        {i && i.incidencias > 0 && <span className={`alerta ${i.incidencia_alta ? 'grave' : ''}`}><AlertTriangle size={11} /> {i.incidencias}</span>}
                        <span className="n"><IconoTipo tipo={h.tipo} /> {h.numero}</span>
                        <span className="t">{h.tipo}</span>
                        <span className="e">{m ? `${m.tipo.toLowerCase()}` : textoEstado(h.estado)}</span>
                        <span className="q">{m ? `${fechaCorta(m.fecha_inicio)} → ${fechaCorta(m.fecha_fin)} · ${m.situacion === 'EN_CURSO' ? 'en curso' : 'programado'}` : '+ programar'}</span>
                      </button>
                    );
                  })}
                  <span className="pasillo" />
                </div>
              </div>
            ))}
          </div>
        )}
      </Tarjeta>
      <Tarjeta titulo="Mantenimientos">
        {datos?.length === 0 ? <Vacio icono={<Hammer size={28} />} texto="Sin mantenimientos." /> : (
          <div className="desplazable"><table className="tabla">
            <thead><tr><th>Hab.</th><th>Tipo</th><th>Periodo</th><th>Situación</th><th>Origen</th><th /></tr></thead>
            <tbody>{datos?.slice(0, 30).map((m) => (
              <tr key={m.id_mantenimiento}>
                <td className="mono"><button className="boton chico fantasma" onClick={() => abrir({ tipo: 'habitacion', id: m.id_habitacion })}><b>{m.numero}</b></button></td>
                <td>{m.tipo.toLowerCase()}{m.observacion && <div className="faint" style={{ fontSize: 12 }}>{m.observacion}</div>}</td>
                <td className="mono">{fechaCorta(m.fecha_inicio)} → {fechaCorta(m.fecha_fin)}</td>
                <td><Estado valor={m.situacion === 'EN_CURSO' ? 'EN_MANTENIMIENTO' : m.situacion} texto={textoEstado(m.situacion)} /></td>
                <td className="faint">{m.id_documento ? 'Incidencia' : 'Preventivo'}</td>
                <td className="d">{m.situacion === 'EN_CURSO' && m.estado_habitacion === 'MANTENIMIENTO' && (
                  <button className="boton chico exito" onClick={() => confirmar('Finalizar mantenimiento', `La habitación ${m.numero} vuelve a disponible.`, 'Finalizar',
                    () => ejecutar(() => api.post(`/admin/mantenimientos/${m.id_mantenimiento}/finalizar`), 'Mantenimiento finalizado.'))}>Finalizar</button>
                )}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Tarjeta>
      {hab && <ProgramarMantenimiento abierto habitacion={hab} hoy={sesion.hoy!} cerrar={() => setHab(null)} listo={() => setHab(null)} />}
      {nodo}
    </>
  );
}

// ================= cuentas =================
interface Usuario { id_usuario: number; nombres: string; apellidos: string; correo: string; documento: string; estado: string; intentos_fallidos: number; rol: string; ultimo_acceso: string | null; fallidos_24h: number }

function Cuentas() {
  const [vista, setVista] = useState<'cuentas' | 'accesos'>('cuentas');
  const [rol, setRol] = useState('');
  const [estado, setEstado] = useState('');
  const [q, setQ] = useState('');
  const lista = useDatos<Usuario[]>(`/admin/usuarios?rol=${rol}&estado=${estado}&q=${encodeURIComponent(q)}`, { vivo: true });
  const accesos = useDatos<{ id_acceso: number; fecha_hora: string; exitoso: boolean; usuario: string; correo: string; rol: string }[]>(vista === 'accesos' ? '/admin/accesos' : null, { vivo: true });
  const [nuevo, setNuevo] = useState(false);
  const { ejecutar } = useAccion();
  const { confirmar, nodo } = useConfirmar();
  const bloqueadas = lista.datos?.filter((u) => u.estado === 'BLOQUEADA') ?? [];
  return (
    <>
      <div className="fila">
        <Pestanas etiqueta="Vista" valor={vista} cambiar={setVista} opciones={[['cuentas', 'Cuentas'], ['accesos', 'Registro de accesos']]} />
        <button className="boton primario" style={{ marginLeft: 'auto' }} onClick={() => setNuevo(true)}><Plus size={16} /> Nueva cuenta</button>
      </div>
      {vista === 'cuentas' ? (
        <>
          {bloqueadas.length > 0 && !estado && <AvisoLinea tono="error">{bloqueadas.length} cuenta{bloqueadas.length > 1 ? 's' : ''} bloqueada{bloqueadas.length > 1 ? 's' : ''} por 5 intentos fallidos (RN-05). Solo administración las desbloquea.</AvisoLinea>}
          <div className="fila">
            <input className="entrada" style={{ width: 280 }} aria-label="Buscar" placeholder="Nombre, correo o documento" value={q} onChange={(e) => setQ(e.target.value)} />
            <Chips etiqueta="Rol" valor={rol} cambiar={setRol} opciones={[['', 'Todos'], ['HUESPED', 'Huéspedes'], ['RECEPCIONISTA', 'Recepción'], ['ADMINISTRADOR', 'Administración']]} />
            <Chips etiqueta="Estado" valor={estado} cambiar={setEstado} opciones={[['', 'Cualquiera'], ['ACTIVA', 'Activas'], ['BLOQUEADA', <span key="b" className="alerta-t"><Lock size={12} /> Bloqueadas</span>], ['BAJA', 'De baja']]} />
          </div>
          <Tarjeta>
            <div className="desplazable"><table className="tabla">
              <thead><tr><th>Usuario</th><th>Rol</th><th>Estado</th><th>Intentos</th><th>Último acceso</th><th /></tr></thead>
              <tbody>{lista.datos?.map((u) => (
                <tr key={u.id_usuario}>
                  <td><b>{u.nombres} {u.apellidos}</b><div className="faint" style={{ fontSize: 12 }}>{u.correo}</div></td>
                  <td><Estado valor={u.rol} texto={u.rol.toLowerCase()} /></td><td><Estado valor={u.estado} /></td>
                  <td><span className="fila" style={{ gap: 3 }}>{[1, 2, 3, 4, 5].map((i) => <span key={i} style={{ width: 9, height: 9, borderRadius: 2, background: i <= u.intentos_fallidos ? (u.intentos_fallidos >= 5 ? 'var(--color-error)' : 'var(--color-warning)') : 'var(--color-bg-hover)' }} />)}</span></td>
                  <td className="mono faint">{u.ultimo_acceso ? fechaHora(u.ultimo_acceso) : '—'}</td>
                  <td className="d">{u.estado === 'BLOQUEADA' && (
                    <button className="boton chico exito" onClick={() => confirmar('Desbloquear cuenta', `${u.nombres} ${u.apellidos} podrá volver a ingresar. Los intentos vuelven a 0.`, 'Desbloquear',
                      () => ejecutar(() => api.post(`/admin/usuarios/${u.id_usuario}/desbloquear`), 'Cuenta desbloqueada (sp_desbloquear_usuario).'))}><Unlock size={14} /> Desbloquear</button>
                  )}</td>
                </tr>
              ))}</tbody>
            </table></div>
          </Tarjeta>
        </>
      ) : (
        <Tarjeta kicker="registro_acceso" titulo="Últimos 60 accesos">
          <div className="desplazable"><table className="tabla">
            <thead><tr><th>Fecha</th><th>Usuario</th><th>Rol</th><th>Resultado</th></tr></thead>
            <tbody>{accesos.datos?.map((a) => (
              <tr key={a.id_acceso}><td className="mono">{fechaHora(a.fecha_hora)}</td><td>{a.usuario}<div className="faint" style={{ fontSize: 12 }}>{a.correo}</div></td><td className="faint">{a.rol.toLowerCase()}</td>
                <td>{a.exitoso ? <Estado valor="ACTIVA" texto="Correcto" /> : <Estado valor="BLOQUEADA" texto="Fallido" />}</td></tr>
            ))}</tbody>
          </table></div>
        </Tarjeta>
      )}
      <NuevaCuenta abierto={nuevo} cerrar={() => setNuevo(false)} listo={() => { setNuevo(false); lista.recargar(); }} />
      {nodo}
    </>
  );
}

function NuevaCuenta({ abierto, cerrar, listo }: { abierto: boolean; cerrar: () => void; listo: () => void }) {
  const vacio = { nombres: '', apellidos: '', documento: '', correo: '', telefono: '', contrasena: '', rol: 'RECEPCIONISTA' };
  const [f, setF] = useState(vacio);
  const { ocupado, ejecutar } = useAccion();
  const c = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) });
  return (
    <Modal abierto={abierto} cerrar={cerrar} titulo="Nueva cuenta"
      pie={<><button className="boton fantasma" onClick={cerrar}>Cancelar</button><button className="boton primario" disabled={ocupado} onClick={() => ejecutar(() => api.post('/admin/usuarios', f), 'Cuenta creada.').then((r) => { if (r) { setF(vacio); listo(); } })}>Crear</button></>}>
      <Campo como="div" etiqueta="Rol">
        <Opciones etiqueta="Rol" valor={f.rol} cambiar={(v) => setF({ ...f, rol: v })} opciones={[
          { v: 'RECEPCIONISTA', titulo: 'Recepción', sub: 'Ingresos, salidas, billetera', icono: <ShieldCheck size={18} /> },
          { v: 'ADMINISTRADOR', titulo: 'Administración', sub: 'Todo, más ajustes', icono: <Crown size={18} /> },
          { v: 'HUESPED', titulo: 'Huésped', sub: 'Reserva y paga', icono: <IconoTipo tipo="DOBLE" tam={18} /> }
        ]} />
      </Campo>
      <div className="rejilla r2">
        <Campo etiqueta="Nombres"><input className="entrada" {...c('nombres')} /></Campo>
        <Campo etiqueta="Apellidos"><input className="entrada" {...c('apellidos')} /></Campo>
        <Campo etiqueta="Documento o pasaporte"><input className="entrada mono" {...c('documento')} /></Campo>
        <Campo etiqueta="Teléfono"><input className="entrada mono" {...c('telefono')} /></Campo>
      </div>
      <Campo etiqueta="Correo"><input className="entrada" type="email" {...c('correo')} /></Campo>
      <Campo etiqueta="Contraseña inicial" ayuda="Mínimo 8 caracteres."><input className="entrada" type="password" autoComplete="new-password" {...c('contrasena')} /></Campo>
    </Modal>
  );
}

// ================= ajustes =================
function Ajustes({ sesion }: { sesion: Sesion }) {
  const [tab, setTab] = useState<'habitaciones' | 'tipos' | 'mantenimiento' | 'reloj'>('habitaciones');
  const { datos: cfg, recargar } = useDatos<Config>('/admin/config', { vivo: true });
  return (
    <>
      <Pestanas etiqueta="Ajustes" valor={tab} cambiar={setTab} opciones={[['habitaciones', 'Pisos y habitaciones'], ['tipos', 'Tipos y tarifas'], ['mantenimiento', 'Tipos de mantenimiento'], ['reloj', 'Reloj y simulación']]} />
      {cfg && tab === 'habitaciones' && <AjHabitaciones cfg={cfg} recargar={recargar} />}
      {cfg && tab === 'tipos' && <AjTipos cfg={cfg} recargar={recargar} />}
      {cfg && tab === 'mantenimiento' && <AjMantenimiento cfg={cfg} recargar={recargar} />}
      {tab === 'reloj' && <AjReloj sesion={sesion} />}
    </>
  );
}

function AjHabitaciones({ cfg, recargar }: { cfg: Config; recargar: () => void }) {
  const pisos = [...new Set(cfg.habitaciones.map((h) => h.piso))].sort((a, b) => b - a);
  const [nueva, setNueva] = useState<{ piso: number } | null>(null);
  const [numero, setNumero] = useState('');
  const [tipo, setTipo] = useState<number | null>(null);
  const { ocupado, ejecutar } = useAccion();
  const { confirmar, nodo } = useConfirmar();
  const abrirNueva = (piso: number) => {
    const usados = cfg.habitaciones.filter((h) => h.piso === piso).map((h) => Number(h.numero.slice(-2)));
    const sig = Math.max(0, ...usados) + 1;
    setNumero(`${piso}${String(sig).padStart(2, '0')}`);
    setTipo(null);
    setNueva({ piso });
  };
  return (
    <>
      <div className="fila">
        <button className="boton primario" onClick={() => abrirNueva((pisos[0] ?? 0) + 1)}><Plus size={16} /> Agregar piso {(pisos[0] ?? 0) + 1}</button>
        <span className="faint">Un piso existe cuando tiene al menos una habitación.</span>
      </div>
      {pisos.map((p) => (
        <Tarjeta key={p} kicker={`Piso ${p}`} titulo={`${cfg.habitaciones.filter((h) => h.piso === p).length} habitaciones`} acciones={<button className="boton chico" onClick={() => abrirNueva(p)}><Plus size={14} /> Habitación</button>}>
          <div className="rejilla r-auto">
            {cfg.habitaciones.filter((h) => h.piso === p).map((h) => (
              <div key={h.id_habitacion} className="tarjeta pila" style={{ padding: 14, gap: 8, borderLeft: `3px solid ${COLOR_ESTADO[h.estado]}` }}>
                <div className="fila"><b className="mono" style={{ fontSize: 22 }}>{h.numero}</b><IconoTipo tipo={h.tipo} /><span className="faint">{h.tipo.toLowerCase()}</span></div>
                <Estado valor={h.estado} />
                <div className="fila" style={{ gap: 6 }}>
                  {h.estado === 'FUERA_DE_SERVICIO'
                    ? <button className="boton chico exito" onClick={() => ejecutar(() => api.post(`/admin/habitaciones/${h.id_habitacion}/servicio`, { retirar: false }), `${h.numero} vuelve a servicio.`).then(recargar)}><Power size={14} /> Reactivar</button>
                    : <button className="boton chico" disabled={!['DISPONIBLE', 'MANTENIMIENTO'].includes(h.estado)} title={['DISPONIBLE', 'MANTENIMIENTO'].includes(h.estado) ? '' : 'Solo desde disponible o mantenimiento'}
                        onClick={() => confirmar('Retirar de servicio', `La habitación ${h.numero} deja de ofrecerse para reservar. Su historial se conserva.`, 'Retirar', () => ejecutar(() => api.post(`/admin/habitaciones/${h.id_habitacion}/servicio`, { retirar: true }), `${h.numero} fuera de servicio.`).then(recargar), true)}><Power size={14} /> Retirar</button>}
                  <button className="boton chico peligro icono" disabled={h.con_historial} aria-label={`Eliminar ${h.numero}`} title={h.con_historial ? 'Tiene historial: usar Retirar' : 'Eliminar'}
                    onClick={() => confirmar('Eliminar habitación', `La habitación ${h.numero} se borra. No tiene reservas ni historial.`, 'Eliminar', () => ejecutar(() => api.del(`/admin/habitaciones/${h.id_habitacion}`), `${h.numero} eliminada.`).then(recargar), true)}><Trash2 size={14} /></button>
                </div>
              </div>
            ))}
          </div>
        </Tarjeta>
      ))}
      <Modal abierto={!!nueva} cerrar={() => setNueva(null)} titulo={nueva ? `Nueva habitación · piso ${nueva.piso}` : ''}
        pie={<><button className="boton fantasma" onClick={() => setNueva(null)}>Cancelar</button>
          <button className="boton primario" disabled={ocupado || !tipo || !numero} onClick={() => ejecutar(() => api.post('/admin/habitaciones', { numero, piso: nueva!.piso, id_tipo: tipo }), `Habitación ${numero} creada (sp_crear_habitacion).`).then((r) => { if (r) { setNueva(null); recargar(); } })}><Plus size={16} /> Crear</button></>}>
        <Campo etiqueta="Número" ayuda="El último dígito define hacia dónde mira: 1 Illimani, 2 Zona Sur, 3 avenida, 4 El Alto."><input className="entrada mono" maxLength={5} value={numero} onChange={(e) => setNumero(e.target.value)} /></Campo>
        <Campo como="div" etiqueta="Tipo">
          <Opciones etiqueta="Tipo" valor={tipo} cambiar={setTipo} opciones={cfg.tipos.map((t) => ({ v: t.id_tipo, titulo: t.nombre.toLowerCase(), sub: `${bs(t.tarifa_noche)} · hasta ${t.capacidad}`, icono: <IconoTipo tipo={t.nombre} tam={18} /> }))} />
        </Campo>
      </Modal>
      {nodo}
    </>
  );
}

function AjTipos({ cfg, recargar }: { cfg: Config; recargar: () => void }) {
  const [edit, setEdit] = useState<Config['tipos'][number] | 'nuevo' | null>(null);
  const [f, setF] = useState({ nombre: '', capacidad: 2, tarifa_noche: '', descripcion: '' });
  const { ocupado, ejecutar } = useAccion();
  const abrirT = (t: Config['tipos'][number] | 'nuevo') => {
    setEdit(t);
    setF(t === 'nuevo' ? { nombre: '', capacidad: 2, tarifa_noche: '', descripcion: '' } : { nombre: t.nombre, capacidad: t.capacidad, tarifa_noche: String(t.tarifa_noche), descripcion: t.descripcion ?? '' });
  };
  const guardar = () => {
    const cuerpo = { capacidad: f.capacidad, tarifa_noche: Number(f.tarifa_noche), descripcion: f.descripcion };
    const p = edit === 'nuevo' ? api.post('/admin/tipos', { ...cuerpo, nombre: f.nombre }) : api.patch(`/admin/tipos/${(edit as Config['tipos'][number]).id_tipo}`, cuerpo);
    ejecutar(() => p, 'Tipo guardado.').then((r) => { if (r) { setEdit(null); recargar(); } });
  };
  return (
    <>
      <div className="fila"><button className="boton primario" onClick={() => abrirT('nuevo')}><Plus size={16} /> Nuevo tipo</button></div>
      <div className="rejilla r-auto">
        {cfg.tipos.map((t) => (
          <article key={t.id_tipo} className="tarjeta pila" style={{ gap: 8 }}>
            <div className="fila"><IconoTipo tipo={t.nombre} /><span className="kicker">{t.nombre}</span><button className="boton chico fantasma icono" style={{ marginLeft: 'auto' }} aria-label={`Editar ${t.nombre}`} onClick={() => abrirT(t)}><Pencil size={14} /></button></div>
            <span className="mono" style={{ fontSize: 26, color: 'var(--color-accent-strong)' }}>{bs(t.tarifa_noche)}<small className="faint" style={{ fontSize: 13 }}> / noche</small></span>
            <span className="faint">{t.descripcion}</span>
            <span className="faint mono" style={{ fontSize: 12 }}>capacidad {t.capacidad} · {t.habitaciones} habitaciones</span>
          </article>
        ))}
      </div>
      <Modal abierto={!!edit} cerrar={() => setEdit(null)} titulo={edit === 'nuevo' ? 'Nuevo tipo de habitación' : `Editar ${edit ? edit.nombre.toLowerCase() : ''}`}
        pie={<><button className="boton fantasma" onClick={() => setEdit(null)}>Cancelar</button><button className="boton primario" disabled={ocupado || !(Number(f.tarifa_noche) > 0)} onClick={guardar}>Guardar</button></>}>
        {edit === 'nuevo' && <Campo etiqueta="Nombre"><input className="entrada" maxLength={40} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></Campo>}
        <div className="rejilla r2">
          <Campo como="div" etiqueta="Capacidad"><Pasos valor={f.capacidad} cambiar={(n) => setF({ ...f, capacidad: n })} min={1} max={6} etiqueta="Capacidad" sufijo="pers." /></Campo>
          <Campo etiqueta="Tarifa por noche (Bs)"><input className="entrada mono" inputMode="decimal" value={f.tarifa_noche} onChange={(e) => setF({ ...f, tarifa_noche: e.target.value.replace(/[^\d.]/g, '') })} /></Campo>
        </div>
        <Campo etiqueta="Descripción"><input className="entrada" maxLength={300} value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} /></Campo>
        {edit !== 'nuevo' && <AvisoLinea tono="info">La tarifa nueva aplica a reservas futuras; las hechas conservan su tarifa_aplicada.</AvisoLinea>}
      </Modal>
    </>
  );
}

function AjMantenimiento({ cfg, recargar }: { cfg: Config; recargar: () => void }) {
  const [f, setF] = useState({ nombre: '', descripcion: '', duracion_estimada_dias: 1 });
  const { ocupado, ejecutar } = useAccion();
  return (
    <div className="rejilla r2">
      <Tarjeta titulo="Catálogo">
        <table className="tabla"><tbody>{cfg.tipos_mantenimiento.map((t) => (
          <tr key={t.id_tipo_mantenimiento}><td><b>{t.nombre.toLowerCase()}</b><div className="faint" style={{ fontSize: 12 }}>{t.descripcion}</div></td><td className="mono d">{t.duracion_estimada_dias} d</td></tr>
        ))}</tbody></table>
      </Tarjeta>
      <Tarjeta kicker="sp_crear_tipo_mantenimiento" titulo="Nuevo tipo">
        <form className="pila" onSubmit={(e) => { e.preventDefault(); ejecutar(() => api.post('/admin/tipos-mantenimiento', f), 'Tipo creado.').then((r) => { if (r) { setF({ nombre: '', descripcion: '', duracion_estimada_dias: 1 }); recargar(); } }); }}>
          <Campo etiqueta="Nombre"><input className="entrada" required maxLength={40} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></Campo>
          <Campo etiqueta="Descripción"><input className="entrada" maxLength={300} value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} /></Campo>
          <Campo como="div" etiqueta="Duración estimada"><Pasos valor={f.duracion_estimada_dias} cambiar={(n) => setF({ ...f, duracion_estimada_dias: n })} min={1} max={30} etiqueta="Días" sufijo="días" /></Campo>
          <div className="fila fin"><button className="boton primario" disabled={ocupado}><Plus size={16} /> Crear</button></div>
        </form>
      </Tarjeta>
    </div>
  );
}

function AjReloj({ sesion }: { sesion: Sesion }) {
  const [valor, setValor] = useState((sesion.reloj_pruebas ?? sesion.ahora ?? '').slice(0, 16).replace(' ', 'T'));
  const { ocupado, ejecutar } = useAccion();
  const fijar = (v: string | null) => ejecutar(() => api.put('/admin/reloj', { valor: v }), v ? 'Reloj de pruebas activo.' : 'Reloj real.').then((r) => r && setTimeout(() => location.reload(), 600));
  const atajos: [string, string][] = [['13:55', 'Antes del check-in'], ['14:05', 'Check-in abierto'], ['11:55', 'Antes del check-out'], ['12:30', 'Salida vencida']];
  return (
    <>
      <Motor />
      <Tarjeta kicker="app.ahora · fn_ahora()" titulo="Reloj de pruebas">
        <div className="pila">
          <AvisoLinea tono="aviso">Fija la hora que leen los procedimientos (check-in desde 14:00, reembolso 48 h, no presentados). Se guarda aunque se reinicie el servidor.</AvisoLinea>
          <div className="chips">{atajos.map(([h, t]) => <button key={h} className="chip" onClick={() => setValor((valor || (sesion.hoy ?? '') + 'T00:00').slice(0, 11) + h)}><Clock size={13} /> {h} · {t}</button>)}</div>
          <div className="fila">
            <label className="sr" htmlFor="reloj">Fecha y hora</label>
            <input id="reloj" type="datetime-local" className="entrada mono" style={{ width: 260 }} value={valor} onChange={(e) => setValor(e.target.value)} />
            <button className="boton primario" disabled={ocupado || !valor} onClick={() => fijar(valor)}><Clock size={16} /> Fijar</button>
            <button className="boton" disabled={ocupado} onClick={() => fijar(null)}>Usar hora real</button>
          </div>
        </div>
      </Tarjeta>
    </>
  );
}


// barra fija abajo a la derecha mientras haya una simulación sin cerrar: se puede detener desde cualquier pantalla (o con Esc)
export function BarraSimulacion() {
  const { version, reloj } = useVivo();
  const { datos: s, recargar } = useDatos<Sim>(`/admin/simulador?v=${version}`);
  const { ejecutar } = useAccion();
  const [deteniendo, setDeteniendo] = useState(false);
  const fase = s?.fase ?? 'libre';
  useEffect(() => { if (fase !== 'corriendo') setDeteniendo(false); }, [fase]);
  const post = (url: string, msg: string) => { if (url.endsWith('pausar')) setDeteniendo(true); return ejecutar(() => api.post(url), msg).then(recargar); };
  useEffect(() => {
    if (fase !== 'corriendo') return;
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') post('/admin/simulador/pausar', 'Simulación detenida.'); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fase]);
  if (fase === 'libre') return null;
  return (
    <div className="barra-sim" data-fase={fase} role="status">
      <i />
      <span><b>{fase === 'corriendo' ? 'Simulando' : fase === 'pausada' ? 'Simulación detenida' : 'Día simulado'}</b> <span className="mono">{(reloj ?? s?.reloj ?? '').slice(11, 16)}</span></span>
      {fase === 'corriendo'
        ? <button className="boton peligro chico" disabled={deteniendo} onClick={() => post('/admin/simulador/pausar', 'Simulación detenida.')}><Square size={14} /> {deteniendo ? 'Deteniendo…' : <>Detener <kbd>Esc</kbd></>}</button>
        : <>
            {fase === 'pausada' && <button className="boton chico" onClick={() => post('/admin/simulador/iniciar', 'Sigue la simulación.')}><Play size={14} /> Seguir</button>}
            <button className="boton exito chico" onClick={() => post('/admin/simulador/deshacer', 'Deshecho: datos y hora como antes.')}><RotateCcw size={14} /> Deshacer todo</button>
          </>}
    </div>
  );
}
