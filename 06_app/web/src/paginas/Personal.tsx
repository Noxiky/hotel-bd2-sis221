import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { BellRing, Check, Clock, Hammer, Plus, Power, Sparkles, UserPlus, X, HardHat, Timer } from 'lucide-react';
import { api, iniciales } from '../api';
import { abrir, type Sesion } from '../App';
import { AvisoLinea, Campo, Chips, Contador, Dato, Modal, Opciones, Tarjeta, Vacio, useAccion, useConfirmar, useDatos } from '../ui';

// ---------- tipos ----------
export type TipoTarea = 'LIMPIEZA' | 'MANTENIMIENTO' | 'CONSERJERIA';
export interface Tarea {
  id_tarea: number; id_empleado: number; empleado: string; cargo?: string; id_habitacion: number; habitacion: string; tipo: TipoTarea; descripcion: string | null;
  fecha_asignacion: string; minutos_plazo: number; fecha_limite: string; fecha_fin?: string | null; estado?: string; situacion: string; minutos_usados?: number;
}
interface Empleado {
  id_empleado: number; nombres: string; apellidos: string; documento: string; telefono: string | null; cargo: 'LIMPIEZA' | 'MANTENIMIENTO' | 'CONSERJE';
  turno: string; estado: string; tarea: Tarea | null; terminadas: number; a_tiempo: number | null; promedio_min: number | null;
}
interface HabTarea { id_habitacion: number; numero: string; piso: number; estado: string; tipo: string; con_mantenimiento: boolean; tareas_abiertas: string[] }

export const CARGO_DE: Record<TipoTarea, Empleado['cargo']> = { LIMPIEZA: 'LIMPIEZA', MANTENIMIENTO: 'MANTENIMIENTO', CONSERJERIA: 'CONSERJE' };
export const NOMBRE_TAREA: Record<TipoTarea, string> = { LIMPIEZA: 'Limpieza', MANTENIMIENTO: 'Mantenimiento', CONSERJERIA: 'Conserjería' };
const NOMBRE_CARGO: Record<string, string> = { LIMPIEZA: 'Limpieza', MANTENIMIENTO: 'Mantenimiento', CONSERJE: 'Conserjería' };
const TURNO: Record<string, string> = { MANANA: 'mañana', TARDE: 'tarde', NOCHE: 'noche' };
export const IconoTarea = ({ tipo, tam = 16 }: { tipo: string; tam?: number }) =>
  tipo === 'LIMPIEZA' ? <Sparkles size={tam} /> : tipo === 'MANTENIMIENTO' ? <Hammer size={tam} /> : <BellRing size={tam} />;
const PLAZOS: Record<TipoTarea, number[]> = { LIMPIEZA: [20, 30, 45, 60, 90, 120], CONSERJERIA: [10, 15, 20, 30, 60], MANTENIMIENTO: [60, 120, 180, 240, 480, 1440] };

// ---------- reloj del hotel (puede ir simulado) ----------
const ms = (s: string) => new Date(String(s).replace(' ', 'T')).getTime();
export function useAhoraHotel(base?: string) {
  const [, setTic] = useState(0);
  const recibido = useMemo(() => Date.now(), [base]);
  useEffect(() => { const i = setInterval(() => setTic((x) => x + 1), 15000); return () => clearInterval(i); }, []);
  return base ? ms(base) + (Date.now() - recibido) : Date.now();
}
export const durTexto = (min: number) => {
  const m = Math.round(Math.abs(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${String(r).padStart(2, '0')}` : `${h} h`;
};
const horaDe = (s: string | number) => new Date(typeof s === 'number' ? s : ms(s)).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false });

// verde en plazo · amarillo por vencer · rojo vencida
export function plazo(t: { fecha_limite: string; minutos_plazo: number }, ahora: number) {
  const resta = (ms(t.fecha_limite) - ahora) / 60000;
  const usado = Math.min(1, Math.max(0, 1 - resta / t.minutos_plazo));
  if (resta < 0) return { c: 'var(--color-error)', texto: `vencida hace ${durTexto(resta)}`, corto: `-${durTexto(resta)}`, usado: 1, nivel: 'alerta' as const };
  if (resta < Math.min(15, t.minutos_plazo * 0.2)) return { c: 'var(--color-warning)', texto: `quedan ${durTexto(resta)}`, corto: durTexto(resta), usado, nivel: 'aviso' as const };
  return { c: 'var(--color-success)', texto: `quedan ${durTexto(resta)}`, corto: durTexto(resta), usado, nivel: 'ok' as const };
}

// ---------- una tarea abierta (lista, ficha de habitación) ----------
export function FilaTarea({ t, ahora, cambio, conHabitacion = true }: { t: Tarea; ahora: number; cambio: () => void; conHabitacion?: boolean }) {
  const p = plazo(t, ahora);
  const { ocupado, ejecutar } = useAccion();
  const { confirmar, nodo } = useConfirmar();
  return (
    <div className="tarea-fila" style={{ '--c': p.c } as CSSProperties}>
      <span className="tarea-icono"><IconoTarea tipo={t.tipo} tam={18} /></span>
      <div className="pila" style={{ gap: 3, minWidth: 0, flex: '1 1 240px' }}>
        <span className="fila" style={{ gap: 8 }}>
          {conHabitacion && <button className="num-link" onClick={() => abrir({ tipo: 'habitacion', id: t.id_habitacion })}>{t.habitacion}</button>}
          <b>{NOMBRE_TAREA[t.tipo]}</b><span className="faint">· {t.empleado}</span>
        </span>
        <span className="faint" style={{ fontSize: 12 }}>{t.descripcion ? `${t.descripcion} · ` : ''}desde {horaDe(t.fecha_asignacion)} · plazo {durTexto(t.minutos_plazo)} · vence {horaDe(t.fecha_limite)}</span>
        <span className="tarea-barra"><i style={{ width: `${p.usado * 100}%` }} /></span>
      </div>
      <span className="tarea-resta mono">{p.corto}<small>{p.nivel === 'alerta' ? 'vencida' : 'restante'}</small></span>
      <div className="fila" style={{ gap: 6 }}>
        <button className="boton chico exito" disabled={ocupado} onClick={() => ejecutar(() => api.post(`/tareas/${t.id_tarea}/terminar`), t.tipo === 'LIMPIEZA' ? `Limpieza terminada. ${t.habitacion} disponible.` : 'Tarea terminada.').then(cambio)}>
          <Check size={14} /> Terminar
        </button>
        <button className="boton chico fantasma icono" aria-label="Cancelar tarea" title="Cancelar (para reasignar)" disabled={ocupado}
          onClick={() => confirmar('Cancelar tarea', `${t.empleado} queda libre y la ${t.habitacion} sin asignar.`, 'Cancelar tarea', () => ejecutar(() => api.post(`/tareas/${t.id_tarea}/cancelar`), 'Tarea cancelada.').then(cambio), true)}>
          <X size={14} />
        </button>
      </div>
      {nodo}
    </div>
  );
}

// ---------- asignar: tipo, habitación, empleado, plazo ----------
export function AsignarTarea({ abierto, sesion, habitacion, cerrar, listo }: {
  abierto: boolean; sesion: Sesion; habitacion?: { id_habitacion: number; numero: string; estado: string; con_mantenimiento?: boolean }; cerrar: () => void; listo: () => void;
}) {
  const admin = sesion.rol === 'ADMINISTRADOR';
  const eq = useDatos<{ empleados: Empleado[]; ahora: string }>(abierto ? '/tareas/empleados' : null);
  const habs = useDatos<HabTarea[]>(abierto && !habitacion ? '/tareas/habitaciones' : null);
  const inicial: TipoTarea = !habitacion || habitacion.estado === 'EN_LIMPIEZA' ? 'LIMPIEZA' : habitacion.estado === 'MANTENIMIENTO' && admin ? 'MANTENIMIENTO' : 'CONSERJERIA';
  const [tipo, setTipo] = useState<TipoTarea>(inicial);
  const [hab, setHab] = useState<number | null>(habitacion?.id_habitacion ?? null);
  const [emp, setEmp] = useState<number | null>(null);
  const [min, setMin] = useState<number>(45);
  const [nota, setNota] = useState('');
  const { ocupado, ejecutar } = useAccion();
  const ahora = useAhoraHotel(eq.datos?.ahora);
  useEffect(() => { if (abierto) { setTipo(inicial); setHab(habitacion?.id_habitacion ?? null); setEmp(null); setNota(''); } }, [abierto]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setEmp(null); setMin(tipo === 'LIMPIEZA' ? 45 : tipo === 'CONSERJERIA' ? 20 : 240); if (!habitacion) setHab(null); }, [tipo]); // eslint-disable-line react-hooks/exhaustive-deps

  const elegible = (h: { estado: string; con_mantenimiento?: boolean }) =>
    tipo === 'LIMPIEZA' ? ['EN_LIMPIEZA', 'OCUPADA'].includes(h.estado) : tipo === 'MANTENIMIENTO' ? !!h.con_mantenimiento || h.estado === 'MANTENIMIENTO' : h.estado !== 'FUERA_DE_SERVICIO';
  const habsOk = (habs.datos ?? []).filter((h) => elegible(h) && !h.tareas_abiertas.includes(tipo));
  const equipo = (eq.datos?.empleados ?? []).filter((e) => e.cargo === CARGO_DE[tipo] && e.estado === 'ACTIVO');
  const motivoHab = habitacion && !elegible(habitacion)
    ? tipo === 'LIMPIEZA' ? 'Solo se limpia una habitación en limpieza u ocupada.' : tipo === 'MANTENIMIENTO' ? 'La habitación no tiene un mantenimiento programado para hoy.' : 'Habitación fuera de servicio.'
    : null;
  const vence = ahora + min * 60000;

  return (
    <Modal abierto={abierto} cerrar={cerrar} ancho titulo={<span className="fila" style={{ gap: 10 }}><HardHat size={20} /> Asignar personal{habitacion ? <span className="mono" style={{ color: 'var(--color-accent-strong)' }}>· {habitacion.numero}</span> : null}</span>}
      pie={<>
        <span className="faint" style={{ marginRight: 'auto', fontSize: 13 }}>{emp && hab ? <>Vence a las <b className="mono" style={{ color: 'var(--color-accent-strong)' }}>{horaDe(vence)}</b> · lo registra sp_asignar_tarea</> : 'Elige habitación, empleado y plazo'}</span>
        <button className="boton fantasma" onClick={cerrar}>Cancelar</button>
        <button className="boton primario" disabled={!emp || !hab || !!motivoHab || ocupado}
          onClick={() => ejecutar(() => api.post('/tareas', { id_empleado: emp, id_habitacion: hab, tipo, minutos: min, descripcion: nota || undefined }), 'Tarea asignada.').then((r) => { if (r) listo(); })}>
          <Timer size={16} /> Asignar
        </button>
      </>}>
      <div className="pila" style={{ gap: 18 }}>
        <Campo etiqueta="Tarea" como="div">
          <Opciones etiqueta="Tipo de tarea" valor={tipo} cambiar={setTipo} opciones={[
            { v: 'LIMPIEZA', titulo: 'Limpieza', sub: 'Personal de limpieza', icono: <Sparkles size={20} /> },
            { v: 'MANTENIMIENTO', titulo: 'Mantenimiento', sub: admin ? 'Técnico · con mantenimiento de hoy' : 'Solo administración', icono: <Hammer size={20} />, deshabilitada: !admin },
            { v: 'CONSERJERIA', titulo: 'Conserjería', sub: 'Equipaje, pedidos, encargos', icono: <BellRing size={20} /> }
          ]} />
        </Campo>
        {motivoHab && <AvisoLinea tono="aviso">{motivoHab}</AvisoLinea>}
        {!habitacion && (
          <Campo etiqueta="Habitación" como="div" ayuda={habsOk.length ? undefined : 'Ninguna habitación necesita esta tarea ahora.'}>
            <Chips etiqueta="Habitación" valor={hab} cambiar={setHab} opciones={habsOk.map((h) => [h.id_habitacion, <span key={h.id_habitacion}><b className="mono">{h.numero}</b> <small className="faint">{h.estado.replace('_', ' ').toLowerCase()}</small></span>])} />
          </Campo>
        )}
        <Campo etiqueta={`Empleado · ${NOMBRE_CARGO[CARGO_DE[tipo]].toLowerCase()}`} como="div">
          {equipo.length === 0 ? <span className="faint">No hay personal activo de este cargo.</span> : (
            <div className="empleados-elegir" role="radiogroup" aria-label="Empleado">
              {equipo.map((e) => {
                const libre = !e.tarea;
                const p = e.tarea ? plazo(e.tarea, ahora) : null;
                return (
                  <button key={e.id_empleado} type="button" role="radio" aria-checked={emp === e.id_empleado} disabled={!libre} className="empleado-op" onClick={() => setEmp(e.id_empleado)}>
                    <span className="avatar">{iniciales(`${e.nombres} ${e.apellidos}`)}</span>
                    <span className="pila" style={{ gap: 2, minWidth: 0 }}>
                      <b>{e.nombres} {e.apellidos.split(' ')[0]}</b>
                      {libre
                        ? <small style={{ color: 'var(--color-success)' }}>Libre · turno {TURNO[e.turno]}</small>
                        : <small style={{ color: p!.c }}>En la {e.tarea!.habitacion} · {p!.texto}</small>}
                      <small className="faint">{e.a_tiempo != null ? `${e.a_tiempo}% a tiempo · ${e.terminadas} en 30 días` : 'sin historial'}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </Campo>
        <Campo etiqueta="Plazo para terminar" como="div">
          <Chips etiqueta="Plazo" valor={min} cambiar={setMin} opciones={PLAZOS[tipo].map((m) => [m, durTexto(m)])} />
        </Campo>
        <Campo etiqueta="Nota (opcional)">
          <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={200} placeholder={tipo === 'CONSERJERIA' ? 'Ej. subir dos maletas' : tipo === 'MANTENIMIENTO' ? 'Ej. revisar la ducha' : 'Ej. cambiar sábanas y toallas'} />
        </Campo>
      </div>
    </Modal>
  );
}

// ---------- sección Personal ----------
export function PaginaPersonal({ sesion }: { sesion: Sesion }) {
  const admin = sesion.rol === 'ADMINISTRADOR';
  const t = useDatos<{ abiertas: Tarea[]; cerradas: Tarea[]; resumen: { abiertas: number; vencidas: number; por_vencer: number; cumplimiento: number | null }; ahora: string }>('/tareas', { vivo: true });
  const eq = useDatos<{ empleados: Empleado[]; ahora: string }>('/tareas/empleados', { vivo: true });
  const ahora = useAhoraHotel(t.datos?.ahora);
  const [asignar, setAsignar] = useState(false);
  const [nuevo, setNuevo] = useState(false);
  const { ocupado, ejecutar } = useAccion();
  const cambio = () => { t.recargar(); eq.recargar(); };
  const empleados = eq.datos?.empleados ?? [];
  const activos = empleados.filter((e) => e.estado === 'ACTIVO');
  const r = t.datos?.resumen;

  return (
    <>
      <div className="rejilla r4">
        <Dato etiqueta="Tareas abiertas" valor={<Contador valor={r?.abiertas ?? 0} />} tono="brillo" sub={`${activos.filter((e) => e.tarea).length} de ${activos.length} empleados ocupados`} />
        <Dato etiqueta="Libres ahora" valor={<Contador valor={activos.filter((e) => !e.tarea).length} />} tono="ok" sub="Se les puede asignar una tarea" />
        <Dato etiqueta="Vencidas" valor={<Contador valor={r?.vencidas ?? 0} />} tono={r?.vencidas ? 'alerta' : r?.por_vencer ? 'aviso' : undefined} sub={r?.por_vencer ? `${r.por_vencer} por vencer` : 'Pasaron su plazo sin terminar'} />
        <Dato etiqueta="A tiempo · 30 días" valor={<Contador valor={r?.cumplimiento ?? 0} />} unidad="%" tono={(r?.cumplimiento ?? 100) >= 85 ? 'ok' : 'aviso'} sub="Tareas terminadas dentro del plazo" />
      </div>

      <Tarjeta kicker="PostgreSQL · tabla tarea (vista v_tarea)" titulo="Tareas abiertas"
        acciones={<button className="boton primario" onClick={() => setAsignar(true)}><Plus size={16} /> Asignar tarea</button>}>
        {(t.datos?.abiertas ?? []).length === 0 ? <Vacio icono={<Clock size={26} />} texto="Nadie tiene tareas abiertas. Asigna una desde aquí o desde la ficha de la habitación." /> : (
          <div className="pila" style={{ gap: 8 }}>{t.datos!.abiertas.map((x) => <FilaTarea key={x.id_tarea} t={x} ahora={ahora} cambio={cambio} />)}</div>
        )}
      </Tarjeta>

      <Tarjeta kicker="PostgreSQL · tabla empleado" titulo="Equipo"
        acciones={admin && <button className="boton" onClick={() => setNuevo(true)}><UserPlus size={16} /> Nuevo empleado</button>}>
        <div className="rejilla" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', alignItems: 'start' }}>
          {(['LIMPIEZA', 'MANTENIMIENTO', 'CONSERJE'] as const).map((cargo) => (
            <div key={cargo} className="pila" style={{ gap: 8 }}>
              <span className="kicker" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><IconoTarea tipo={cargo === 'CONSERJE' ? 'CONSERJERIA' : cargo} tam={13} /> {NOMBRE_CARGO[cargo]} · {empleados.filter((e) => e.cargo === cargo && e.estado === 'ACTIVO').length}</span>
              {empleados.filter((e) => e.cargo === cargo).map((e) => {
                const p = e.tarea ? plazo(e.tarea, ahora) : null;
                const c = e.estado !== 'ACTIVO' ? 'var(--color-text-tertiary)' : p ? p.c : 'var(--color-success)';
                return (
                  <div key={e.id_empleado} className="empleado" style={{ '--c': c, opacity: e.estado === 'ACTIVO' ? 1 : 0.5 } as CSSProperties}>
                    <span className="avatar">{iniciales(`${e.nombres} ${e.apellidos}`)}</span>
                    <div className="pila" style={{ gap: 2, minWidth: 0, flex: 1 }}>
                      <b>{e.nombres} {e.apellidos}</b>
                      <span style={{ fontSize: 12.5, color: c }}>
                        {e.estado !== 'ACTIVO' ? 'Inactivo' : e.tarea
                          ? <button className="num-link" style={{ color: 'inherit' }} onClick={() => abrir({ tipo: 'habitacion', id: e.tarea!.id_habitacion })}>{NOMBRE_TAREA[e.tarea.tipo]} en la {e.tarea.habitacion} · {p!.texto}</button>
                          : 'Libre'}
                      </span>
                      <span className="faint" style={{ fontSize: 11.5 }}>turno {TURNO[e.turno]} · {e.a_tiempo != null ? `${e.a_tiempo}% a tiempo (${e.terminadas})` : 'sin tareas en 30 días'}{e.promedio_min ? ` · ${durTexto(e.promedio_min)} promedio` : ''}</span>
                    </div>
                    {admin && (
                      <button className="boton fantasma icono chico" title={e.estado === 'ACTIVO' ? 'Dar de baja' : 'Reactivar'} aria-label={e.estado === 'ACTIVO' ? 'Dar de baja' : 'Reactivar'} disabled={ocupado}
                        onClick={() => ejecutar(() => api.post(`/tareas/empleados/${e.id_empleado}/estado`, { activo: e.estado !== 'ACTIVO' }), e.estado === 'ACTIVO' ? 'Empleado dado de baja.' : 'Empleado activo.').then(cambio)}>
                        <Power size={14} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </Tarjeta>

      <Tarjeta kicker="Últimas 48 horas" titulo="Terminadas">
        {(t.datos?.cerradas ?? []).length === 0 ? <Vacio texto="Todavía no hay tareas cerradas." /> : (
          <div className="desplazable"><table className="tabla">
            <thead><tr><th>Hab.</th><th>Tarea</th><th>Empleado</th><th>Asignada</th><th>Plazo</th><th>Usó</th><th>Resultado</th></tr></thead>
            <tbody>
              {t.datos!.cerradas.map((x) => (
                <tr key={x.id_tarea}>
                  <td className="mono"><button className="num-link" onClick={() => abrir({ tipo: 'habitacion', id: x.id_habitacion })}>{x.habitacion}</button></td>
                  <td><span className="fila" style={{ gap: 6 }}><IconoTarea tipo={x.tipo} tam={14} /> {NOMBRE_TAREA[x.tipo]}</span></td>
                  <td>{x.empleado}</td>
                  <td className="mono">{horaDe(x.fecha_asignacion)}</td>
                  <td className="mono">{durTexto(x.minutos_plazo)}</td>
                  <td className="mono">{x.minutos_usados != null ? durTexto(x.minutos_usados) : '—'}</td>
                  <td><span style={{ color: x.situacion === 'A_TIEMPO' ? 'var(--color-success)' : x.situacion === 'CANCELADA' ? 'var(--color-text-tertiary)' : 'var(--color-warning)' }}>
                    {x.situacion === 'A_TIEMPO' ? 'A tiempo' : x.situacion === 'CANCELADA' ? 'Cancelada' : 'Con retraso'}</span></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </Tarjeta>

      <AsignarTarea abierto={asignar} sesion={sesion} cerrar={() => setAsignar(false)} listo={() => { setAsignar(false); cambio(); }} />
      {admin && <NuevoEmpleado abierto={nuevo} cerrar={() => setNuevo(false)} listo={() => { setNuevo(false); cambio(); }} />}
    </>
  );
}

function NuevoEmpleado({ abierto, cerrar, listo }: { abierto: boolean; cerrar: () => void; listo: () => void }) {
  const [f, setF] = useState({ nombres: '', apellidos: '', documento: '', telefono: '', cargo: 'LIMPIEZA', turno: 'MANANA' });
  const { ocupado, ejecutar } = useAccion();
  useEffect(() => { if (abierto) setF({ nombres: '', apellidos: '', documento: '', telefono: '', cargo: 'LIMPIEZA', turno: 'MANANA' }); }, [abierto]);
  const campo = (k: keyof typeof f, etq: string, extra?: ReactNode) => (
    <Campo etiqueta={etq}>{extra ?? <input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}</Campo>
  );
  const valido = f.nombres.trim().length >= 2 && f.apellidos.trim().length >= 2 && f.documento.trim().length >= 4;
  return (
    <Modal abierto={abierto} cerrar={cerrar} titulo="Nuevo empleado" pie={<>
      <button className="boton fantasma" onClick={cerrar}>Cancelar</button>
      <button className="boton primario" disabled={!valido || ocupado} onClick={() => ejecutar(() => api.post('/tareas/empleados', { ...f, telefono: f.telefono || undefined }), 'Empleado registrado.').then((r) => { if (r) listo(); })}><UserPlus size={16} /> Registrar</button>
    </>}>
      <div className="pila" style={{ gap: 14 }}>
        <div className="rejilla r2" style={{ gap: 12 }}>{campo('nombres', 'Nombres')}{campo('apellidos', 'Apellidos')}{campo('documento', 'Documento (CI)')}{campo('telefono', 'Teléfono')}</div>
        <Campo etiqueta="Cargo" como="div">
          <Opciones etiqueta="Cargo" valor={f.cargo} cambiar={(v) => setF({ ...f, cargo: v })} opciones={[
            { v: 'LIMPIEZA', titulo: 'Limpieza', icono: <Sparkles size={20} /> },
            { v: 'MANTENIMIENTO', titulo: 'Mantenimiento', icono: <Hammer size={20} /> },
            { v: 'CONSERJE', titulo: 'Conserje', icono: <BellRing size={20} /> }
          ]} />
        </Campo>
        <Campo etiqueta="Turno" como="div"><Chips etiqueta="Turno" valor={f.turno} cambiar={(v) => setF({ ...f, turno: v })} opciones={[['MANANA', 'Mañana'], ['TARDE', 'Tarde'], ['NOCHE', 'Noche']]} /></Campo>
      </div>
    </Modal>
  );
}
