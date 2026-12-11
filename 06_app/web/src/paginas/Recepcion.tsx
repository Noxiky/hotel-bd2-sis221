import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import {
  AlertTriangle, ArrowLeft, Ban, Box, CalendarDays, CalendarPlus, DoorOpen, Hammer, LayoutGrid, LogIn, LogOut as Salida, MessageSquare, Minus, Plus,
  Power, ShieldAlert, Sparkles, Star, UserPlus, Users, Wrench, BellRing, History, Activity, HardHat
} from 'lucide-react';
import { api, bs, fechaCorta, fechaHora, fechaLarga } from '../api';
import { Shell, abrir, irSeccion, type Destino, type Sesion, type Seccion } from '../App';
import {
  AvisoLinea, CalendarioRango, Cajon, Campo, Contador, Dato, Estado, Estrellas, IconoTipo, Modal, Opciones, Pestanas, Tarjeta, Vacio, COLOR_ESTADO, textoEstado,
  useAccion, useAviso, useConfirmar, useDatos, useVivo, type Novedad
} from '../ui';
import { Conversaciones, DetalleIncidencia, Gravedad, Incidencias, NuevaIncidencia, ResenasPersonal } from './Comun';
import { Reservar, type Reserva } from './Huesped';
import { Edificio3D, type Hab3D } from '../Edificio3D';
import { LineaTiempo } from '../LineaTiempo';
import { vistaDe } from '../vista';
import { AsignarTarea, FilaTarea, IconoTarea, PaginaPersonal, plazo, useAhoraHotel, type Tarea } from './Personal';

export interface Hab { id_habitacion: number; numero: string; piso: number; estado: string; tipo: string; capacidad: number; id_reserva: number | null; fecha_salida: string | null; huesped: string | null; mantenimiento: string | null; proxima_llegada: string | null; incidencias: number; incidencia_alta: boolean; incidencia_titulo: string | null; tarea: { id_tarea: number; tipo: string; empleado: string; fecha_limite: string; minutos_plazo: number; situacion: string } | null }
interface Tablero { habitaciones: Hab[]; llegadas: Reserva[]; salidas: Reserva[]; proximas: Reserva[]; ocupacion: { hoy: number; fecha: string; ahora: string } }
interface Atencion { llegadas: number; salidas_vencidas: number; salidas_hoy: number; limpieza: number; bloqueadas: number; hora: number; incidencias_altas: number; incidencias: number; mensajes: number; tareas_vencidas: number; tareas_abiertas: number }

export function seccionesRecepcion(sesion: Sesion, contadores: { mensajes: number; incidencias: number; altas: number; vencidas?: number }): Seccion[] {
  return [
    { id: 'tablero', etiqueta: 'Tablero', icono: LayoutGrid, grupo: 'Recepción', render: () => <TableroRecepcion sesion={sesion} /> },
    { id: 'personal', etiqueta: 'Personal', icono: HardHat, grupo: 'Recepción', contador: contadores.vencidas, contadorTono: 'alerta', render: () => <PaginaPersonal sesion={sesion} /> },
    { id: 'huespedes', etiqueta: 'Huéspedes', icono: Users, grupo: 'Recepción', render: () => <Huespedes sesion={sesion} /> },
    { id: 'mensajes', etiqueta: 'Mensajes', icono: MessageSquare, grupo: 'Recepción', contador: contadores.mensajes, contadorTono: 'info', render: () => <Conversaciones sesion={sesion} /> },
    { id: 'incidencias', etiqueta: 'Incidencias', icono: Wrench, grupo: 'Recepción', contador: contadores.incidencias, contadorTono: contadores.altas ? 'alerta' : 'aviso', render: () => <Incidencias sesion={sesion} /> },
    { id: 'resenas', etiqueta: 'Reseñas', icono: Star, grupo: 'Recepción', render: () => <ResenasPersonal sesion={sesion} /> }
  ];
}

export function useContadoresRecepcion() {
  const a = useDatos<Atencion>('/personal/atencion', { vivo: true });
  return { mensajes: a.datos?.mensajes ?? 0, incidencias: a.datos?.incidencias ?? 0, altas: a.datos?.incidencias_altas ?? 0, vencidas: a.datos?.tareas_vencidas ?? 0 };
}

export function PanelRecepcion({ sesion, salir }: { sesion: Sesion; salir: () => void }) {
  const c = useContadoresRecepcion();
  return <Shell sesion={sesion} salir={salir} secciones={seccionesRecepcion(sesion, c)}><Abridor sesion={sesion} /></Shell>;
}

// abre fichas desde cualquier lado (buscador, calendario, 3D)
export function Abridor({ sesion }: { sesion: Sesion }) {
  const [d, setD] = useState<Destino | null>(null);
  useEffect(() => {
    const f = (e: Event) => { const x = (e as CustomEvent<Destino>).detail; if (x.tipo !== 'conversacion') setD(x); };
    window.addEventListener('hotel:abrir', f);
    return () => window.removeEventListener('hotel:abrir', f);
  }, []);
  const cerrar = () => setD(null);
  if (!d) return null;
  if (d.tipo === 'habitacion') return <FichaHabitacion id={d.id} sesion={sesion} cerrar={cerrar} />;
  if (d.tipo === 'reserva') return <DetalleReserva id={d.id} cerrar={cerrar} />;
  if (d.tipo === 'huesped') return <FichaHuesped id={d.id} cerrar={cerrar} cambio={() => {}} />;
  if (d.tipo === 'incidencia') return <DetalleIncidencia id={d.id} admin={sesion.rol === 'ADMINISTRADOR'} cerrar={cerrar} cambio={() => {}} />;
  return null;
}

const ESTADOS = ['DISPONIBLE', 'OCUPADA', 'EN_LIMPIEZA', 'MANTENIMIENTO', 'FUERA_DE_SERVICIO'];
type Foco = 'llegadas' | 'salidas' | 'limpieza' | 'tareas' | 'incidencias' | null;

// ---------- tablero ----------
export function TableroRecepcion({ sesion }: { sesion: Sesion }) {
  const { datos: t } = useDatos<Tablero>('/recepcion/tablero', { vivo: true });
  const at = useDatos<Atencion>('/personal/atencion', { vivo: true });
  const [vista, setVista] = useState<'plano' | '3d' | 'calendario'>((localStorage.getItem('vista-tablero') as any) ?? 'plano');
  const [foco, setFoco] = useState<Foco>(null);
  const [ingreso, setIngreso] = useState<Reserva | null>(null);
  const { ejecutar } = useAccion();
  const { confirmar, nodo } = useConfirmar();
  useEffect(() => { localStorage.setItem('vista-tablero', vista); }, [vista]);
  const ahoraHotel = useAhoraHotel(t?.ocupacion.ahora);
  if (!t) return null;
  const a = at.datos;
  const llegaHoy = new Map(t.llegadas.map((r) => [r.id_habitacion, r]));
  const saleHoy = new Map(t.salidas.map((r) => [r.id_habitacion, r]));
  const cuenta = (e: string) => t.habitaciones.filter((h) => h.estado === e).length;
  const coincide = (h: Hab) => foco == null || (foco === 'llegadas' && llegaHoy.has(h.id_habitacion)) || (foco === 'salidas' && saleHoy.has(h.id_habitacion))
    || (foco === 'limpieza' && h.estado === 'EN_LIMPIEZA') || (foco === 'tareas' && h.tarea != null) || (foco === 'incidencias' && h.incidencias > 0);
  const salida = (r: Reserva) => confirmar('Registrar salida', <>Habitación <b>{r.numero}</b> · {r.huesped}. Pasa a limpieza (sp_registrar_salida).</>, 'Registrar salida',
    () => ejecutar(() => api.post('/recepcion/salida', { id_reserva: r.id_reserva }), `Salida registrada. ${r.numero} en limpieza.`));
  const pisos = [...new Set(t.habitaciones.map((h) => h.piso))].sort((x, y) => y - x);
  const tarde = (a?.hora ?? 0) >= 12;

  const focos: { id: Foco | 'mensajes' | 'bloqueadas'; n: number; texto: string; c: string; icono: ReactNode }[] = [
    { id: 'llegadas', n: a?.llegadas ?? t.llegadas.length, texto: (a?.hora ?? 0) >= 14 ? 'Llegadas por registrar' : 'Llegan hoy (desde 14:00)', c: 'var(--color-info)', icono: <LogIn size={18} /> },
    { id: 'salidas', n: (a?.salidas_vencidas ?? 0) + (a?.salidas_hoy ?? 0), texto: a?.salidas_vencidas ? `${a.salidas_vencidas} salida(s) vencida(s)` : tarde ? 'Salidas pasadas las 12:00' : 'Salen hoy (hasta 12:00)', c: a?.salidas_vencidas || (tarde && a?.salidas_hoy) ? 'var(--color-error)' : 'var(--color-warning)', icono: <Salida size={18} /> },
    { id: 'limpieza', n: a?.limpieza ?? cuenta('EN_LIMPIEZA'), texto: 'En limpieza', c: 'var(--color-warning)', icono: <Sparkles size={18} /> },
    { id: 'tareas', n: a?.tareas_abiertas ?? 0, texto: a?.tareas_vencidas ? `Tareas · ${a.tareas_vencidas} vencida${a.tareas_vencidas > 1 ? 's' : ''}` : 'Personal trabajando', c: a?.tareas_vencidas ? 'var(--color-error)' : 'var(--color-info)', icono: <HardHat size={18} /> },
    { id: 'incidencias', n: a?.incidencias ?? 0, texto: a?.incidencias_altas ? `Incidencias · ${a.incidencias_altas} grave${a.incidencias_altas > 1 ? 's' : ''}` : 'Incidencias abiertas', c: a?.incidencias_altas ? 'var(--color-error)' : 'var(--color-warning)', icono: <AlertTriangle size={18} /> },
    { id: 'mensajes', n: a?.mensajes ?? 0, texto: 'Mensajes sin responder', c: 'var(--color-info)', icono: <MessageSquare size={18} /> },
    ...(sesion.rol === 'ADMINISTRADOR' ? [{ id: 'bloqueadas' as const, n: a?.bloqueadas ?? 0, texto: 'Cuentas bloqueadas', c: 'var(--color-error)', icono: <ShieldAlert size={18} /> }] : [])
  ];

  const modelo: Hab3D[] = t.habitaciones.map((h) => ({
    id: h.id_habitacion, numero: h.numero, piso: h.piso, activa: coincide(h), color: COLOR_ESTADO[h.estado], pulso: h.incidencias > 0,
    texto: ` ${textoEstado(h.estado).toLowerCase()}${h.huesped ? ' · ' + h.huesped : ''}${h.incidencias ? ` · ⚠ ${h.incidencias}` : ''}${llegaHoy.has(h.id_habitacion) ? ' · llega hoy' : ''}`
  }));

  return (
    <>
      <div className="atencion">
        {focos.map((f) => (
          <button key={String(f.id)} className={`foco ${f.n === 0 ? 'cero' : ''}`} style={{ '--c': f.c } as CSSProperties} aria-pressed={foco === f.id}
            onClick={() => f.id === 'mensajes' ? irSeccion('mensajes') : f.id === 'bloqueadas' ? irSeccion('cuentas') : setFoco(foco === f.id ? null : f.id as Foco)}>
            {f.icono}<b>{f.n}</b><span>{f.n === 0 ? 'Al día' : f.texto}</span>
          </button>
        ))}
      </div>

      <div className="rejilla r4">
        <Dato etiqueta="Ocupación hoy" valor={<Contador valor={Number(t.ocupacion.hoy ?? 0)} />} unidad="%" tono="brillo" sub={`Reservas de hoy · ${cuenta('OCUPADA')} con huésped adentro`} />
        <Dato etiqueta="Libres ahora" valor={<Contador valor={cuenta('DISPONIBLE')} />} tono="ok" sub="Listas para ingresar" />
        <Dato etiqueta="Llegan · salen hoy" valor={<><Contador valor={t.llegadas.length} /> · <Contador valor={t.salidas.length} /></>} tono="info" sub="Ingreso 14:00 · salida 12:00" />
        <Dato etiqueta="Fuera de uso" valor={<Contador valor={cuenta('MANTENIMIENTO') + cuenta('FUERA_DE_SERVICIO')} />} tono={cuenta('FUERA_DE_SERVICIO') ? 'alerta' : cuenta('MANTENIMIENTO') ? 'aviso' : undefined} sub={`${cuenta('MANTENIMIENTO')} mantenimiento · ${cuenta('FUERA_DE_SERVICIO')} retiradas`} />
      </div>

      <Tarjeta kicker={foco ? `Resaltado: ${foco}` : 'Estado en vivo'} titulo="Habitaciones"
        acciones={<>
          <div className="leyenda">{ESTADOS.map((e) => <span key={e}><i style={{ '--c': COLOR_ESTADO[e] } as CSSProperties} />{textoEstado(e)}</span>)}</div>
          <Pestanas etiqueta="Vista" valor={vista} cambiar={setVista} opciones={[['plano', <><LayoutGrid size={15} /> Plano</>], ['3d', <><Box size={15} /> Edificio 3D</>], ['calendario', <><CalendarDays size={15} /> Calendario</>]]} />
        </>}>
        {vista === 'plano' && (
          <div className="planta">
            {pisos.map((p) => (
              <div key={p} className="piso">
                <div className="piso-n"><span>PISO</span><b>{p}</b></div>
                <div className="piso-plano">
                  {t.habitaciones.filter((h) => h.piso === p).map((h) => {
                    const ll = llegaHoy.get(h.id_habitacion);
                    const sa = saleHoy.get(h.id_habitacion);
                    return (
                      <button key={h.id_habitacion} className="hab" data-estado={h.estado} onClick={() => abrir({ tipo: 'habitacion', id: h.id_habitacion })}
                        style={{ opacity: coincide(h) ? 1 : 0.28 }} aria-label={`Habitación ${h.numero}, ${textoEstado(h.estado)}${h.incidencias ? `, ${h.incidencias} incidencias` : ''}`}>
                        {h.incidencias > 0 && <span className={`alerta ${h.incidencia_alta ? 'grave' : ''}`} title={h.incidencia_titulo ?? ''}><AlertTriangle size={11} /> {h.incidencias}</span>}
                        <span className="n"><IconoTipo tipo={h.tipo} /> {h.numero}</span>
                        <span className="t">{h.tipo} · {vistaDe(h.numero).orientacion.toLowerCase()}</span>
                        <span className="e">{textoEstado(h.estado)}</span>
                        <span className="q">{h.huesped ? `${h.huesped}` : h.mantenimiento ? h.mantenimiento.toLowerCase() : h.proxima_llegada ? `próxima: ${fechaCorta(h.proxima_llegada)}` : ' '}</span>
                        {h.tarea && (() => { const p = plazo(h.tarea, ahoraHotel); return (
                          <span className="tarea-hab" style={{ '--c': p.c } as CSSProperties} title={`${h.tarea.empleado} · ${p.texto}`}><IconoTarea tipo={h.tarea.tipo} tam={11} /> {h.tarea.empleado.split(' ')[0]} · {p.corto}</span>); })()}
                        {ll && <span className="accion-hoy">LLEGA HOY</span>}
                        {sa && <span className="accion-hoy" style={{ color: sa.fecha_salida < t.ocupacion.fecha ? 'var(--color-error)' : 'var(--color-warning)' }}>{sa.fecha_salida < t.ocupacion.fecha ? 'SALIDA VENCIDA' : 'SALE HOY'}</span>}
                      </button>
                    );
                  })}
                  <span className="pasillo" />
                </div>
              </div>
            ))}
          </div>
        )}
        {vista === '3d' && <Edificio3D habitaciones={modelo} onElegir={(id) => abrir({ tipo: 'habitacion', id })} />}
        {vista === 'calendario' && <LineaTiempo hoy={t.ocupacion.fecha} alElegirReserva={(id) => abrir({ tipo: 'reserva', id })} alElegirHabitacion={(id) => abrir({ tipo: 'habitacion', id })} />}
      </Tarjeta>

      <div className="rejilla" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr)' }}>
        <Tarjeta kicker="Hoy" titulo="Llegadas">
          {t.llegadas.length === 0 ? <Vacio icono={<LogIn size={26} />} texto="Sin llegadas pendientes hoy." /> : (
            <div className="pila">
              {t.llegadas.map((r) => (
                <div key={r.id_reserva} className="fila" style={{ gap: 10 }}>
                  <div className="pila" style={{ gap: 2, flex: 1, minWidth: 0 }}>
                    <b>{r.huesped}</b><span className="faint mono" style={{ fontSize: 11.5 }}>#{r.id_reserva} · hab. {r.numero} · {r.noches} n · {r.cantidad_personas} p</span>
                  </div>
                  <button className="boton chico primario" onClick={() => setIngreso(r)}><LogIn size={14} /> Ingreso</button>
                </div>
              ))}
            </div>
          )}
        </Tarjeta>
        <Tarjeta kicker="Hoy y vencidas" titulo="Salidas">
          {t.salidas.length === 0 ? <Vacio icono={<Salida size={26} />} texto="Sin salidas pendientes." /> : (
            <div className="pila">
              {t.salidas.map((r) => (
                <div key={r.id_reserva} className="fila" style={{ gap: 10 }}>
                  <div className="pila" style={{ gap: 2, flex: 1, minWidth: 0 }}>
                    <b><span className="mono">{r.numero}</span> · {r.huesped}</b>
                    <span className="faint mono" style={{ fontSize: 11.5 }}>salida {fechaCorta(r.fecha_salida)}{r.fecha_salida < t.ocupacion.fecha && <span className="alerta-t"> · vencida</span>}</span>
                  </div>
                  <button className="boton chico info" onClick={() => salida(r)}><Salida size={14} /> Salida</button>
                </div>
              ))}
            </div>
          )}
        </Tarjeta>
        <Actividad />
      </div>
      <IngresoModal reserva={ingreso} cerrar={() => setIngreso(null)} listo={() => setIngreso(null)} />
      {nodo}
    </>
  );
}

const TONO_NOVEDAD: Record<string, string> = { ok: 'var(--color-success)', info: 'var(--color-info)', aviso: 'var(--color-warning)', alerta: 'var(--color-error)' };
export function Actividad({ alto = 360 }: { alto?: number }) {
  const { novedades, conectado } = useVivo();
  const lista = novedades.filter((n: Novedad) => n.tipo !== 'RELOJ');
  return (
    <Tarjeta kicker={conectado ? 'En vivo' : 'Reconectando…'} titulo="Actividad" acciones={<span className="punto" style={{ background: conectado ? undefined : 'var(--color-warning)' }} />}>
      {lista.length === 0 ? <Vacio icono={<Activity size={26} />} texto="Aquí aparece lo que pasa en el hotel: ingresos, salidas, reservas, incidencias." /> : (
        <div className="feed" style={{ maxHeight: alto }}>
          {lista.map((n) => (
            <div key={n.id} className="feed-item" style={{ '--c': TONO_NOVEDAD[n.nivel ?? 'info'] } as CSSProperties}>
              <i /><span>{n.texto}</span>
              {n.monto != null && <span className="m" style={{ color: n.monto < 0 ? 'var(--color-warning)' : 'var(--color-success)' }}>{n.monto < 0 ? '−' : '+'}{bs(Math.abs(n.monto))}</span>}
            </div>
          ))}
        </div>
      )}
    </Tarjeta>
  );
}

// ---------- ficha de habitación (cajón lateral con acciones rápidas) ----------
interface FichaHab {
  id_habitacion: number; numero: string; piso: number; estado: string; id_tipo: number; tipo: string; capacidad: number; tarifa_noche: number;
  actual: Reserva | null; llegada_hoy: Reserva | null; proximas: Reserva[]; mantenimiento: { id_mantenimiento: number; fecha_inicio: string; fecha_fin: string; tipo: string } | null;
  historial: { estado_anterior: string; estado_nuevo: string; fecha_hora: string; usuario: string }[];
  incidencias: { _id: string; titulo: string; gravedad: string; estado: string; categoria: string; fecha: string; reportado_por: { nombre: string } }[];
  resenas: { promedio: number; cantidad: number; silencio: number | null } | null; hoy: string; ahora: string;
  tareas: Omit<Tarea, 'id_habitacion' | 'habitacion'>[];
}

export function FichaHabitacion({ id, sesion, cerrar }: { id: number; sesion: Sesion; cerrar: () => void }) {
  const { datos: h, recargar } = useDatos<FichaHab>(`/personal/habitaciones/${id}`, { vivo: true });
  const [ingreso, setIngreso] = useState<Reserva | null>(null);
  const [incidencia, setIncidencia] = useState(false);
  const [mant, setMant] = useState(false);
  const [asignar, setAsignar] = useState(false);
  const { ocupado, ejecutar } = useAccion();
  const { confirmar, nodo } = useConfirmar();
  const admin = sesion.rol === 'ADMINISTRADOR';
  const ahoraT = useAhoraHotel(h?.ahora);
  const v = h ? vistaDe(h.numero) : null;
  const hora = h ? new Date(h.ahora).getHours() : 0;
  const hecho = () => recargar();
  return (
    <Cajon abierto cerrar={cerrar} cabecera={h && v ? (
      <>
        <span className="num-hab">{h.numero}</span>
        <div className="pila" style={{ gap: 4 }}>
          <span className="fila" style={{ gap: 8 }}><Estado valor={h.estado} />{h.incidencias.length > 0 && <Estado valor={h.incidencias.some((i) => i.gravedad === 'ALTA') ? 'G_ALTA' : 'G_MEDIA'} texto={`${h.incidencias.length} incidencia${h.incidencias.length > 1 ? 's' : ''}`} />}</span>
          <span className="faint" style={{ fontSize: 12.5 }}><IconoTipo tipo={h.tipo} tam={13} /> {h.tipo.toLowerCase()} · piso {h.piso} · {v.titulo.toLowerCase()}</span>
        </div>
      </>
    ) : <b>Habitación</b>}>
      {h && v && (
        <>
          {h.incidencias.length > 0 && (
            <div className="pila" style={{ gap: 8 }}>
              {h.incidencias.map((i) => (
                <button key={i._id} className="aviso-linea" style={{ '--c': i.gravedad === 'ALTA' ? 'var(--color-error)' : 'var(--color-warning)', textAlign: 'left', cursor: 'pointer', width: '100%' } as CSSProperties}
                  onClick={() => abrir({ tipo: 'incidencia', id: i._id })}>
                  <AlertTriangle size={18} />
                  <div className="pila" style={{ gap: 2 }}><b>{i.titulo}</b><span className="faint" style={{ fontSize: 12 }}>{i.categoria.toLowerCase()} · {textoEstado(i.estado).toLowerCase()} · {i.reportado_por.nombre} · {fechaHora(i.fecha)}</span></div>
                </button>
              ))}
            </div>
          )}

          {h.tareas.length > 0 && (
            <div className="pila" style={{ gap: 8 }}>
              <span className="kicker">Personal trabajando aquí</span>
              {h.tareas.map((t) => <FilaTarea key={t.id_tarea} t={{ ...t, id_habitacion: h.id_habitacion, habitacion: h.numero }} ahora={ahoraT} cambio={hecho} conHabitacion={false} />)}
            </div>
          )}

          <div className="pila" style={{ gap: 8 }}>
            <span className="kicker">Acciones rápidas</span>
            <div className="acciones-rapidas">
              <button className="accion" style={{ '--c': 'var(--color-success)' } as CSSProperties} disabled={!h.llegada_hoy || h.estado === 'OCUPADA'} onClick={() => setIngreso(h.llegada_hoy)}>
                <LogIn size={20} /><span>Registrar ingreso<small>{h.llegada_hoy ? `${h.llegada_hoy.huesped} · desde 14:00` : 'Nadie llega hoy'}</small></span>
              </button>
              <button className="accion" style={{ '--c': 'var(--color-info)' } as CSSProperties} disabled={!h.actual || ocupado}
                onClick={() => h.actual && confirmar('Registrar salida', <>{h.actual.huesped} deja la <b>{h.numero}</b>. Pasa a limpieza.</>, 'Registrar salida',
                  () => ejecutar(() => api.post('/recepcion/salida', { id_reserva: h.actual!.id_reserva }), `Salida registrada. ${h.numero} en limpieza.`).then(hecho))}>
                <Salida size={20} /><span>Registrar salida<small>{h.actual ? `${h.actual.huesped} · sale ${fechaCorta(h.actual.fecha_salida)}` : 'Sin huésped'}</small></span>
              </button>
              <button className="accion" style={{ '--c': 'var(--color-success)' } as CSSProperties} disabled={h.estado !== 'EN_LIMPIEZA' || ocupado}
                onClick={() => ejecutar(() => api.post(`/recepcion/limpieza/${h.id_habitacion}`), `Habitación ${h.numero} disponible.`).then(hecho)}>
                <Sparkles size={20} /><span>Terminar limpieza<small>{h.estado === 'EN_LIMPIEZA' ? 'Pasa a disponible' : 'No está en limpieza'}</small></span>
              </button>
              <button className="accion" style={{ '--c': 'var(--color-info)' } as CSSProperties} disabled={h.estado === 'FUERA_DE_SERVICIO'} onClick={() => setAsignar(true)}>
                <HardHat size={20} /><span>Asignar personal<small>{h.estado === 'EN_LIMPIEZA' ? 'Limpieza con plazo' : h.estado === 'MANTENIMIENTO' ? 'Técnico con plazo' : 'Conserje con plazo'}</small></span>
              </button>
              <button className="accion" style={{ '--c': 'var(--color-warning)' } as CSSProperties} onClick={() => setIncidencia(true)}>
                <Wrench size={20} /><span>Reportar incidencia<small>Detalle y fotos en MongoDB</small></span>
              </button>
              {admin && (
                <>
                  <button className="accion" style={{ '--c': 'var(--color-warning)' } as CSSProperties} disabled={h.estado === 'FUERA_DE_SERVICIO'} onClick={() => setMant(true)}>
                    <Hammer size={20} /><span>Programar mantenimiento<small>{h.mantenimiento ? `Ya hay: ${h.mantenimiento.tipo.toLowerCase()}` : 'Bloquea las fechas'}</small></span>
                  </button>
                  {h.mantenimiento && h.estado === 'MANTENIMIENTO' ? (
                    <button className="accion" style={{ '--c': 'var(--color-success)' } as CSSProperties} disabled={ocupado}
                      onClick={() => ejecutar(() => api.post(`/admin/mantenimientos/${h.mantenimiento!.id_mantenimiento}/finalizar`), `${h.numero} vuelve a disponible.`).then(hecho)}>
                      <Power size={20} /><span>Finalizar mantenimiento<small>{h.mantenimiento.tipo.toLowerCase()}</small></span>
                    </button>
                  ) : h.estado === 'FUERA_DE_SERVICIO' ? (
                    <button className="accion" style={{ '--c': 'var(--color-success)' } as CSSProperties} disabled={ocupado}
                      onClick={() => ejecutar(() => api.post(`/admin/habitaciones/${h.id_habitacion}/servicio`, { retirar: false }), `${h.numero} vuelve a servicio.`).then(hecho)}>
                      <Power size={20} /><span>Reactivar<small>Vuelve a ofrecerse</small></span>
                    </button>
                  ) : (
                    <button className="accion" style={{ '--c': 'var(--color-error)' } as CSSProperties} disabled={ocupado || !['DISPONIBLE', 'MANTENIMIENTO'].includes(h.estado)}
                      onClick={() => confirmar('Retirar de servicio', `La ${h.numero} deja de ofrecerse. Su historial se conserva.`, 'Retirar',
                        () => ejecutar(() => api.post(`/admin/habitaciones/${h.id_habitacion}/servicio`, { retirar: true }), `${h.numero} fuera de servicio.`).then(hecho), true)}>
                      <Ban size={20} /><span>Retirar de servicio<small>{['DISPONIBLE', 'MANTENIMIENTO'].includes(h.estado) ? 'FUERA_DE_SERVICIO' : 'Solo si está libre'}</small></span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {h.actual && (
            <div className="tarjeta pila" style={{ padding: 16, gap: 6, borderColor: 'color-mix(in oklab, var(--color-info) 45%, var(--color-border))' }}>
              <span className="kicker" style={{ color: 'var(--color-info)' }}>En la habitación</span>
              <button className="fila" style={{ background: 'none', border: 0, padding: 0, color: 'inherit', cursor: 'pointer', textAlign: 'left' }} onClick={() => abrir({ tipo: 'reserva', id: h.actual!.id_reserva })}>
                <b style={{ fontSize: 17 }}>{h.actual.huesped}</b><span className="faint mono">#{h.actual.id_reserva}</span>
              </button>
              <span className="mono faint" style={{ fontSize: 12.5 }}>{h.actual.documento} · {fechaCorta(h.actual.fecha_llegada)} → {fechaCorta(h.actual.fecha_salida)} 12:00 · {h.actual.cantidad_personas} p</span>
              {h.actual.fecha_salida < h.hoy && <AvisoLinea tono="error">La salida venció el {fechaCorta(h.actual.fecha_salida)}.</AvisoLinea>}
              {h.actual.fecha_salida === h.hoy && hora >= 12 && <AvisoLinea tono="aviso">Pasó la hora de salida (12:00).</AvisoLinea>}
            </div>
          )}
          {h.llegada_hoy && h.estado !== 'OCUPADA' && (
            <AvisoLinea tono="info"><b>{h.llegada_hoy.huesped}</b> llega hoy · #{h.llegada_hoy.id_reserva} · {h.llegada_hoy.noches} noches{hora < 14 ? ' · el ingreso se habilita a las 14:00' : ''}</AvisoLinea>
          )}
          {h.mantenimiento && <AvisoLinea tono="aviso">Mantenimiento: {h.mantenimiento.tipo.toLowerCase()} · {fechaCorta(h.mantenimiento.fecha_inicio)} → {fechaCorta(h.mantenimiento.fecha_fin)}</AvisoLinea>}

          <div className="pila" style={{ gap: 8 }}>
            <span className="kicker">Próximas reservas</span>
            {h.proximas.length === 0 ? <span className="faint">Ninguna.</span> : h.proximas.map((r) => (
              <button key={r.id_reserva} className="fila" style={{ background: 'none', border: 0, padding: '4px 0', color: 'inherit', cursor: 'pointer', textAlign: 'left' }} onClick={() => abrir({ tipo: 'reserva', id: r.id_reserva })}>
                <span className="mono" style={{ width: 120 }}>{fechaCorta(r.fecha_llegada)} → {fechaCorta(r.fecha_salida)}</span><span>{r.huesped}</span><span className="faint mono" style={{ marginLeft: 'auto' }}>#{r.id_reserva}</span>
              </button>
            ))}
          </div>

          <div className="rejilla r2" style={{ gap: 10 }}>
            <div className="tarjeta pila" style={{ padding: 14, gap: 4 }}>
              <span className="kicker">Reseñas</span>
              {h.resenas ? <><span className="fila" style={{ gap: 6 }}><Estrellas valor={h.resenas.promedio} /><b className="mono">{h.resenas.promedio}</b></span>
                <span className="faint" style={{ fontSize: 12 }}>{h.resenas.cantidad} reseñas · silencio <b style={{ color: (h.resenas.silencio ?? 5) < 3.5 ? 'var(--color-warning)' : undefined }}>{h.resenas.silencio}</b></span></> : <span className="faint">Sin reseñas.</span>}
            </div>
            <div className="tarjeta pila" style={{ padding: 14, gap: 4 }}>
              <span className="kicker">Vista</span><b>{v.titulo}</b><span className="faint" style={{ fontSize: 12 }}>{v.nota} · ruido {v.ruido}</span>
            </div>
          </div>

          <div className="pila" style={{ gap: 6 }}>
            <span className="kicker" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><History size={13} /> Historial de estado</span>
            {h.historial.map((x, i) => (
              <div key={i} className="fila" style={{ gap: 8, fontSize: 12.5 }}>
                <span className="mono faint" style={{ width: 96 }}>{fechaHora(x.fecha_hora)}</span>
                <span style={{ color: COLOR_ESTADO[x.estado_nuevo] }}>●</span><span>{textoEstado(x.estado_nuevo)}</span><span className="faint">· {x.usuario}</span>
              </div>
            ))}
          </div>

          <IngresoModal reserva={ingreso} cerrar={() => setIngreso(null)} listo={() => { setIngreso(null); hecho(); }} />
          <NuevaIncidencia abierto={incidencia} habitacion={h.id_habitacion} cerrar={() => setIncidencia(false)} listo={() => { setIncidencia(false); hecho(); }} />
          <AsignarTarea abierto={asignar} sesion={sesion} habitacion={{ id_habitacion: h.id_habitacion, numero: h.numero, estado: h.estado, con_mantenimiento: !!h.mantenimiento && h.mantenimiento.fecha_inicio <= h.hoy }} cerrar={() => setAsignar(false)} listo={() => { setAsignar(false); hecho(); }} />
          {admin && <ProgramarMantenimiento abierto={mant} habitacion={h} hoy={h.hoy} cerrar={() => setMant(false)} listo={() => { setMant(false); hecho(); }} />}
          {nodo}
        </>
      )}
    </Cajon>
  );
}

export function ProgramarMantenimiento({ abierto, habitacion, hoy, cerrar, listo }: { abierto: boolean; habitacion: { id_habitacion: number; numero: string }; hoy: string; cerrar: () => void; listo: () => void }) {
  const cfg = useDatos<{ tipos_mantenimiento: { id_tipo_mantenimiento: number; nombre: string; descripcion: string | null; duracion_estimada_dias: number }[] }>(abierto ? '/admin/config' : null);
  const [tipo, setTipo] = useState<number | null>(null);
  const [rango, setRango] = useState<[string | null, string | null]>([hoy, hoy]);
  const [obs, setObs] = useState('');
  const { ocupado, ejecutar } = useAccion();
  const elegirTipo = (id: number) => {
    setTipo(id);
    const d = cfg.datos?.tipos_mantenimiento.find((x) => x.id_tipo_mantenimiento === id)?.duracion_estimada_dias ?? 1;
    const ini = rango[0] ?? hoy;
    const f = new Date(ini + 'T12:00:00'); f.setDate(f.getDate() + d - 1);
    setRango([ini, f.toISOString().slice(0, 10)]);
  };
  return (
    <Modal abierto={abierto} cerrar={cerrar} titulo={`Mantenimiento · ${habitacion.numero}`} ancho
      pie={<><button className="boton fantasma" onClick={cerrar}>Cancelar</button>
        <button className="boton primario" disabled={ocupado || !tipo || !rango[0] || !rango[1]}
          onClick={() => ejecutar(() => api.post('/admin/mantenimientos', { id_habitacion: habitacion.id_habitacion, id_tipo_mantenimiento: tipo, inicio: rango[0], fin: rango[1], observacion: obs }), 'Mantenimiento programado.').then((r) => r && listo())}>
          <Hammer size={16} /> Programar</button></>}>
      <Campo como="div" etiqueta="Tipo">
        <Opciones etiqueta="Tipo de mantenimiento" valor={tipo} cambiar={elegirTipo}
          opciones={(cfg.datos?.tipos_mantenimiento ?? []).map((x) => ({ v: x.id_tipo_mantenimiento, titulo: x.nombre.toLowerCase(), sub: `${x.duracion_estimada_dias} día${x.duracion_estimada_dias > 1 ? 's' : ''}${x.descripcion ? ' · ' + x.descripcion : ''}`, icono: <Hammer size={18} /> }))} />
      </Campo>
      <Campo como="div" etiqueta="Días" ayuda="Toca el primer y el último día (puede ser el mismo). No se puede si hay huéspedes en esas fechas (RN-40).">
        <CalendarioRango inclusivo meses={2} min={hoy} desde={rango[0]} hasta={rango[1]} cambiar={(a, b) => setRango([a, b])} />
      </Campo>
      <Campo etiqueta="Observación"><input className="entrada" maxLength={200} value={obs} onChange={(e) => setObs(e.target.value)} /></Campo>
    </Modal>
  );
}

// ---------- detalle de reserva ----------
function DetalleReserva({ id, cerrar }: { id: number; cerrar: () => void }) {
  const { datos: r, recargar } = useDatos<Reserva & { estancia: { fecha_hora_ingreso: string; fecha_hora_salida: string | null } | null; movimientos: { tipo: string; monto: number; fecha_hora: string }[]; hoy: string }>(`/personal/reservas/${id}`, { vivo: true });
  const [ingreso, setIngreso] = useState(false);
  const { ocupado, ejecutar } = useAccion();
  const { confirmar, nodo } = useConfirmar();
  return (
    <Cajon abierto cerrar={cerrar} cabecera={r ? <><span className="num-hab" style={{ fontSize: 28 }}>#{r.id_reserva}</span><div className="pila" style={{ gap: 4 }}><Estado valor={r.estado} /><span className="faint" style={{ fontSize: 12.5 }}>{r.canal.toLowerCase()}</span></div></> : <b>Reserva</b>}>
      {r && (
        <>
          <div className="pila" style={{ gap: 4 }}>
            <button className="fila" style={{ background: 'none', border: 0, padding: 0, color: 'inherit', cursor: 'pointer' }} onClick={() => abrir({ tipo: 'huesped', id: r.id_huesped })}><b className="serif" style={{ fontSize: 26 }}>{r.huesped}</b></button>
            <span className="mono faint">{r.documento}</span>
          </div>
          <div className="rejilla r2" style={{ gap: 12 }}>
            <div className="pila" style={{ gap: 2 }}><span className="faint">Llegada</span><b className="mono">{fechaLarga(r.fecha_llegada)}</b><span className="faint mono" style={{ fontSize: 12 }}>{r.estancia ? `ingresó ${fechaHora(r.estancia.fecha_hora_ingreso)}` : 'desde 14:00'}</span></div>
            <div className="pila" style={{ gap: 2 }}><span className="faint">Salida</span><b className="mono">{fechaLarga(r.fecha_salida)}</b><span className="faint mono" style={{ fontSize: 12 }}>{r.estancia?.fecha_hora_salida ? `salió ${fechaHora(r.estancia.fecha_hora_salida)}` : 'hasta 12:00'}</span></div>
            <button className="pila" style={{ gap: 2, background: 'none', border: 0, padding: 0, color: 'inherit', textAlign: 'left', cursor: 'pointer' }} onClick={() => abrir({ tipo: 'habitacion', id: r.id_habitacion })}>
              <span className="faint">Habitación</span><b className="mono"><IconoTipo tipo={r.tipo} tam={14} /> {r.numero} · {r.tipo.toLowerCase()}</b></button>
            <div className="pila" style={{ gap: 2 }}><span className="faint">Total</span><b className="mono">{bs(r.total)}</b><span className="faint mono" style={{ fontSize: 12 }}>{bs(r.tarifa_aplicada)} × {r.noches} · {r.cantidad_personas} p</span></div>
          </div>
          <div className="pila" style={{ gap: 6 }}>
            <span className="kicker">Billetera</span>
            {r.movimientos.map((m, i) => <div key={i} className="fila" style={{ gap: 8 }}><Estado valor={m.tipo} /><span className="faint mono" style={{ fontSize: 12 }}>{fechaHora(m.fecha_hora)}</span><span className="mono" style={{ marginLeft: 'auto' }}>{bs(m.monto)}</span></div>)}
          </div>
          <div className="acciones-rapidas">
            <button className="accion" style={{ '--c': 'var(--color-success)' } as CSSProperties} disabled={!(r.estado === 'CONFIRMADA' && r.fecha_llegada === r.hoy)} onClick={() => setIngreso(true)}><LogIn size={20} /><span>Registrar ingreso<small>{r.estado === 'CONFIRMADA' && r.fecha_llegada !== r.hoy ? `Llega el ${fechaCorta(r.fecha_llegada)}` : 'Con documento'}</small></span></button>
            <button className="accion" style={{ '--c': 'var(--color-info)' } as CSSProperties} disabled={r.estado !== 'EN_CURSO' || ocupado}
              onClick={() => ejecutar(() => api.post('/recepcion/salida', { id_reserva: r.id_reserva }), 'Salida registrada.').then(recargar)}><Salida size={20} /><span>Registrar salida<small>Pasa a limpieza</small></span></button>
            <button className="accion" style={{ '--c': 'var(--color-error)' } as CSSProperties} disabled={r.estado !== 'CONFIRMADA' || ocupado}
              onClick={() => confirmar('Cancelar reserva', <>Reembolso del {Math.round((r.reembolso_pct ?? 0) * 100)} % a la billetera ({bs(r.total * (r.reembolso_pct ?? 0))}).</>, 'Cancelar',
                () => ejecutar(() => api.post(`/recepcion/reservas/${r.id_reserva}/cancelar`, {}), 'Reserva cancelada.').then(recargar), true)}>
              <Ban size={20} /><span>Cancelar<small>{r.reembolso_pct != null ? `reembolso ${Math.round(r.reembolso_pct * 100)} %` : '—'}</small></span></button>
          </div>
          <IngresoModal reserva={ingreso ? r : null} cerrar={() => setIngreso(false)} listo={() => { setIngreso(false); recargar(); }} />
          {nodo}
        </>
      )}
    </Cajon>
  );
}

function IngresoModal({ reserva, cerrar, listo }: { reserva: Reserva | null; cerrar: () => void; listo: () => void }) {
  const [doc, setDoc] = useState('');
  const { ocupado, ejecutar } = useAccion();
  const avisar = useAviso();
  return (
    <Modal abierto={!!reserva} cerrar={() => { setDoc(''); cerrar(); }} titulo="Registrar ingreso"
      pie={<><button className="boton fantasma" onClick={cerrar}>Cancelar</button>
        <button className="boton primario" disabled={ocupado || doc.trim().length < 3} onClick={async () => {
          const r = await ejecutar(() => api.post<{ numero: string }>('/recepcion/ingreso', { id_reserva: reserva!.id_reserva, documento: doc }));
          if (r) { setDoc(''); listo(); avisar('ok', `Ingreso registrado. Habitación ${(r as { numero: string }).numero}.`); }
        }}><LogIn size={16} /> Registrar ingreso</button></>}>
      {reserva && (
        <>
          <div className="rejilla r2">
            <div className="pila" style={{ gap: 2 }}><span className="faint">Titular</span><b>{reserva.huesped}</b></div>
            <div className="pila" style={{ gap: 2 }}><span className="faint">Reserva</span><b className="mono">#{reserva.id_reserva} · hab. {reserva.numero} · {reserva.noches} n</b></div>
          </div>
          <Campo etiqueta="Documento o pasaporte presentado" ayuda="Debe coincidir con el del titular (RN-23). El ingreso se permite desde las 14:00.">
            <input className="entrada mono" autoFocus value={doc} onChange={(e) => setDoc(e.target.value)} placeholder={reserva.documento ? reserva.documento.replace(/./g, '•') : ''} />
          </Campo>
        </>
      )}
    </Modal>
  );
}

// ---------- huéspedes ----------
interface FilaHuesped { id_usuario: number; nombres: string; apellidos: string; documento: string; correo: string; telefono: string; estado: string; saldo: number; estancias: number; vigentes: number }

function Huespedes({ sesion }: { sesion: Sesion }) {
  const [texto, setTexto] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => { const t = setTimeout(() => setQ(texto), 200); return () => clearTimeout(t); }, [texto]);
  const lista = useDatos<FilaHuesped[]>(`/recepcion/huespedes?q=${encodeURIComponent(q)}`, { vivo: true });
  const [sel, setSel] = useState<number | null>(null);
  const [nuevo, setNuevo] = useState(false);
  const [para, setPara] = useState<FilaHuesped | null>(null);
  if (para) {
    return (
      <>
        <div className="fila">
          <button className="boton fantasma" onClick={() => setPara(null)}><ArrowLeft size={16} /> Volver</button>
          <span className="muted">Reservando para <b>{para.nombres} {para.apellidos}</b> · saldo <b className="mono">{bs(para.saldo)}</b></span>
        </div>
        <Reservar hoy={sesion.hoy!} saldo={para.saldo} base="/recepcion" idHuesped={para.id_usuario} listo={() => { setPara(null); lista.recargar(); }} />
      </>
    );
  }
  return (
    <>
      <div className="fila">
        <label className="sr" htmlFor="buscar-h">Buscar huésped</label>
        <input id="buscar-h" className="entrada" style={{ width: 380 }} placeholder="Escribe nombre, documento, pasaporte o correo" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <span className="faint" style={{ fontSize: 12 }}>o Ctrl K para buscar en todo</span>
        <button className="boton primario" style={{ marginLeft: 'auto' }} onClick={() => setNuevo(true)}><UserPlus size={16} /> Registrar huésped</button>
      </div>
      <Tarjeta>
        {lista.datos?.length === 0 ? <Vacio icono={<Users size={28} />} texto="Sin resultados." /> : (
          <div className="desplazable"><table className="tabla">
            <thead><tr><th>Huésped</th><th>Documento</th><th>Correo</th><th className="d">Estancias</th><th className="d">Saldo</th><th>Cuenta</th><th /></tr></thead>
            <tbody>{lista.datos?.map((h) => (
              <tr key={h.id_usuario} style={{ cursor: 'pointer' }} tabIndex={0} onClick={() => setSel(h.id_usuario)} onKeyDown={(e) => e.key === 'Enter' && setSel(h.id_usuario)}>
                <td><b>{h.nombres} {h.apellidos}</b>{h.vigentes > 0 && <span className="info-t"> · {h.vigentes} vigente{h.vigentes > 1 ? 's' : ''}</span>}</td>
                <td className="mono">{h.documento}</td><td className="faint">{h.correo}</td>
                <td className="mono d">{h.estancias}</td><td className="mono d">{bs(h.saldo)}</td><td><Estado valor={h.estado} /></td>
                <td className="d"><button className="boton chico" onClick={(e) => { e.stopPropagation(); setPara(h); }}><CalendarPlus size={14} /> Reservar</button></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Tarjeta>
      {sel && <FichaHuesped id={sel} cerrar={() => setSel(null)} cambio={lista.recargar} reservar={(h) => { setSel(null); setPara(h); }} />}
      <NuevoHuesped abierto={nuevo} cerrar={() => setNuevo(false)} listo={(id) => { setNuevo(false); lista.recargar(); setSel(id); }} />
    </>
  );
}

function FichaHuesped({ id, cerrar, cambio, reservar }: { id: number; cerrar: () => void; cambio: () => void; reservar?: (h: FilaHuesped) => void }) {
  const { datos: d, recargar } = useDatos<{ perfil: FilaHuesped; reservas: Reserva[]; movimientos: { id_movimiento: number; tipo: string; monto: number; fecha_hora: string; detalle: string | null }[] }>(`/recepcion/huespedes/${id}`, { vivo: true });
  const [monto, setMonto] = useState(100);
  const { ocupado, ejecutar } = useAccion();
  const mover = (tipo: 'recarga' | 'retiro') => ejecutar(() => api.post(`/recepcion/${tipo}`, { id_huesped: id, monto }), tipo === 'recarga' ? `Recarga de ${bs(monto)} registrada.` : `Retiro de ${bs(monto)} registrado.`)
    .then((r) => { if (r) { recargar(); cambio(); } });
  return (
    <Cajon abierto cerrar={cerrar} cabecera={d ? <div className="pila" style={{ gap: 4 }}><b className="serif" style={{ fontSize: 24 }}>{d.perfil.nombres} {d.perfil.apellidos}</b><span className="fila" style={{ gap: 8 }}><Estado valor={d.perfil.estado} /><span className="mono faint" style={{ fontSize: 12 }}>{d.perfil.documento}</span></span></div> : <b>Huésped</b>}>
      {d && (
        <>
          <span className="faint">{d.perfil.correo} · {d.perfil.telefono ?? 'sin teléfono'}</span>
          <div className="tarjeta pila fuerte" style={{ padding: 18 }}>
            <span className="kicker">Billetera</span>
            <span className="mono" style={{ fontSize: 34, color: 'var(--color-accent-strong)' }}><Contador valor={d.perfil.saldo} formato={(n) => bs(Math.round(n))} /></span>
            <div className="chips">{[50, 100, 200, 500, 1000].map((m) => <button key={m} className="chip" aria-pressed={monto === m} onClick={() => setMonto(m)}>{bs(m)}</button>)}</div>
            <div className="fila">
              <button className="boton exito" disabled={ocupado} onClick={() => mover('recarga')}><Plus size={15} /> Recargar {bs(monto)}</button>
              <button className="boton aviso" disabled={ocupado || d.perfil.saldo < monto} onClick={() => mover('retiro')}><Minus size={15} /> Retirar</button>
            </div>
          </div>
          {reservar && <button className="boton primario grande" onClick={() => reservar({ ...d.perfil })}><CalendarPlus size={18} /> Reservar para este huésped</button>}
          <div className="pila" style={{ gap: 6 }}>
            <span className="kicker">Reservas</span>
            {d.reservas.slice(0, 10).map((r) => (
              <button key={r.id_reserva} className="fila" style={{ gap: 8, background: 'none', border: 0, padding: '5px 0', color: 'inherit', cursor: 'pointer', textAlign: 'left' }} onClick={() => abrir({ tipo: 'reserva', id: r.id_reserva })}>
                <span className="mono faint">#{r.id_reserva}</span><span className="mono">{fechaCorta(r.fecha_llegada)} → {fechaCorta(r.fecha_salida)}</span><span className="faint">hab. {r.numero}</span>
                <span style={{ marginLeft: 'auto' }}><Estado valor={r.estado} /></span>
              </button>
            ))}
          </div>
          <div className="pila" style={{ gap: 6 }}>
            <span className="kicker">Movimientos</span>
            {d.movimientos.slice(0, 6).map((m) => <div key={m.id_movimiento} className="fila" style={{ gap: 8 }}><Estado valor={m.tipo} /><span className="mono faint" style={{ fontSize: 11.5 }}>{fechaHora(m.fecha_hora)}</span><span className="mono" style={{ marginLeft: 'auto' }}>{bs(m.monto)}</span></div>)}
          </div>
        </>
      )}
    </Cajon>
  );
}

function NuevoHuesped({ abierto, cerrar, listo }: { abierto: boolean; cerrar: () => void; listo: (id: number) => void }) {
  const vacio = { nombres: '', apellidos: '', documento: '', correo: '', telefono: '', contrasena: '' };
  const [f, setF] = useState(vacio);
  const { ocupado, ejecutar } = useAccion();
  const c = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) });
  return (
    <Modal abierto={abierto} cerrar={cerrar} titulo="Registrar huésped"
      pie={<><button className="boton fantasma" onClick={cerrar}>Cancelar</button>
        <button className="boton primario" disabled={ocupado} onClick={async () => { const r = await ejecutar(() => api.post<{ id_usuario: number }>('/recepcion/huespedes', f), 'Huésped registrado con billetera en Bs 0.'); if (r) { setF(vacio); listo((r as { id_usuario: number }).id_usuario); } }}>Registrar</button></>}>
      <div className="rejilla r2">
        <Campo etiqueta="Nombres"><input className="entrada" {...c('nombres')} /></Campo>
        <Campo etiqueta="Apellidos"><input className="entrada" {...c('apellidos')} /></Campo>
        <Campo etiqueta="Documento o pasaporte"><input className="entrada mono" {...c('documento')} /></Campo>
        <Campo etiqueta="Teléfono"><input className="entrada mono" {...c('telefono')} /></Campo>
      </div>
      <Campo etiqueta="Correo"><input className="entrada" type="email" {...c('correo')} /></Campo>
      <Campo etiqueta="Contraseña inicial" ayuda="Mínimo 8 caracteres; el huésped la usa para ingresar."><input className="entrada" type="password" autoComplete="new-password" {...c('contrasena')} /></Campo>
    </Modal>
  );
}

