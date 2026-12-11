import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BedDouble, CalendarRange, Database, DoorOpen, LogOut, Menu, MessageSquare, Moon, Search, Sun, User, Wrench, type LucideIcon } from 'lucide-react';
import { api, bs, fechaCorta, iniciales } from './api';
import { AvisoLinea, Campo, Estado, Pestanas, VivoProvider, useAccion, useVivo } from './ui';
import { PanelHuesped } from './paginas/Huesped';
import { PanelRecepcion } from './paginas/Recepcion';
import { BarraSimulacion, PanelAdmin } from './paginas/Admin';

export interface Sesion { id_usuario: number; rol: 'HUESPED' | 'RECEPCIONISTA' | 'ADMINISTRADOR'; nombre: string; correo: string; ahora?: string; hoy?: string; reloj_pruebas?: string | null }
export interface Seccion { id: string; etiqueta: string; icono: LucideIcon; grupo?: string; contador?: number; contadorTono?: 'info' | 'aviso' | 'alerta'; render: () => ReactNode }

// destino al que salta el buscador universal
export type Destino = { tipo: 'reserva'; id: number } | { tipo: 'huesped'; id: number } | { tipo: 'habitacion'; id: number } | { tipo: 'incidencia'; id: string } | { tipo: 'conversacion'; id: string };

export function App() {
  const [sesion, setSesion] = useState<Sesion | null | undefined>(undefined);
  useEffect(() => {
    api.get<Sesion>('/sesion').then(setSesion).catch(() => setSesion(null));
    const vencida = () => setSesion(null);
    window.addEventListener('sesion-vencida', vencida);
    return () => window.removeEventListener('sesion-vencida', vencida);
  }, []);
  if (sesion === undefined) return null;
  if (!sesion) return <Ingreso entrar={() => api.get<Sesion>('/sesion').then((s) => { sessionStorage.setItem('usuario', String(s.id_usuario)); history.replaceState(null, '', location.pathname); setSesion(s); })} />;
  const salir = async () => {
    await api.del('/sesion').catch(() => {});
    sessionStorage.removeItem('usuario');
    history.replaceState(null, '', location.pathname);
    setSesion(null);
  };
  const panel = sesion.rol === 'HUESPED' ? <PanelHuesped sesion={sesion} salir={salir} />
    : sesion.rol === 'RECEPCIONISTA' ? <PanelRecepcion sesion={sesion} salir={salir} />
    : <PanelAdmin sesion={sesion} salir={salir} />;
  return <VivoProvider key={sesion.id_usuario}>{panel}</VivoProvider>;
}

export function Marca({ tam = 34 }: { tam?: number }) {
  return (
    <svg width={tam} height={tam} viewBox="0 0 64 64" aria-hidden>
      <defs>
        <linearGradient id="oro-marca" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--gold-200)" /><stop offset="1" stopColor="var(--gold-500)" /></linearGradient>
      </defs>
      <rect x="1.5" y="1.5" width="61" height="61" rx="15" fill="var(--forest-800)" stroke="url(#oro-marca)" strokeWidth="1.5" />
      <path d="M14 52 V26 Q32 6 50 26 V52" fill="none" stroke="url(#oro-marca)" strokeWidth="2.2" />
      <path d="M24 46 V27 M40 46 V27 M24 36 H40" stroke="url(#oro-marca)" strokeWidth="3.4" strokeLinecap="round" />
      <circle cx="32" cy="17" r="2.2" fill="var(--gold-300)" style={{ filter: 'drop-shadow(0 0 4px var(--gold-300))' }} />
    </svg>
  );
}

function useTema() {
  const [tema, setTema] = useState(document.documentElement.dataset.tema ?? 'noche');
  const cambiar = () => {
    const t = tema === 'noche' ? 'marfil' : 'noche';
    document.documentElement.dataset.tema = t;
    localStorage.setItem('tema', t);
    setTema(t);
  };
  return { tema, cambiar };
}

function Reloj({ sesion }: { sesion: Sesion }) {
  const { reloj: relojVivo } = useVivo();
  const [info, setInfo] = useState({ base: sesion.ahora ? new Date(sesion.ahora) : new Date(), desde: Date.now(), pruebas: sesion.reloj_pruebas });
  const [, tic] = useState(0);
  const ultimo = useRef(0);
  useEffect(() => {
    const t = setInterval(() => tic((x) => x + 1), 15000);
    const s = setInterval(() => api.get<Sesion>('/sesion').then((r) => setInfo({ base: new Date(r.ahora!), desde: Date.now(), pruebas: r.reloj_pruebas })).catch(() => {}), 60000);
    return () => { clearInterval(t); clearInterval(s); };
  }, []);
  const simulando = !!relojVivo && Date.now() - ultimo.current < 3000;
  useEffect(() => { if (relojVivo) ultimo.current = Date.now(); }, [relojVivo]);
  const ahora = relojVivo && simulando ? new Date(relojVivo.replace(' ', 'T')) : new Date(info.base.getTime() + (info.pruebas ? 0 : Date.now() - info.desde));
  const txt = ahora.toLocaleString('es-BO', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).replace('.', '');
  return (
    <div className={`reloj ${simulando ? 'simulando' : info.pruebas ? 'pruebas' : ''}`} title={simulando ? 'Simulación en marcha' : info.pruebas ? 'Reloj de pruebas activo' : 'Hora del servidor'}>
      <span className="punto" aria-hidden />
      <span>{txt}</span>
      {simulando ? <span>· simulación</span> : info.pruebas ? <span>· pruebas</span> : null}
    </div>
  );
}

const ROL_TXT = { HUESPED: 'Huésped', RECEPCIONISTA: 'Recepción', ADMINISTRADOR: 'Administración' };

export const abrir = (d: Destino) => window.dispatchEvent(new CustomEvent('hotel:abrir', { detail: d }));
export const irSeccion = (id: string) => window.dispatchEvent(new CustomEvent('hotel:seccion', { detail: id }));

// de dónde sale lo que muestra cada pantalla (para encontrarlo en pgAdmin o en MongoDB Atlas)
const ORIGEN: Record<string, { pg?: string[]; mongo?: string[]; nota?: string }> = {
  tablero: { pg: ['habitacion', 'reserva', 'estancia', 'v_tarea'], mongo: ['incidencias'], nota: 'acciones: sp_registrar_ingreso, sp_registrar_salida, sp_terminar_limpieza' },
  huespedes: { pg: ['usuario', 'billetera', 'movimiento_billetera', 'reserva'], nota: 'sp_registrar_usuario, sp_recargar_billetera, sp_retirar_efectivo' },
  mensajes: { mongo: ['conversaciones'], pg: ['usuario'], nota: 'cada documento de conversaciones guarda sus mensajes en el arreglo «mensajes»' },
  incidencias: { mongo: ['incidencias', 'fotos.files', 'fotos.chunks'], pg: ['incidencia', 'mantenimiento'], nota: 'incidencia.id_documento = _id del documento en MongoDB' },
  resenas: { mongo: ['resenas'], pg: ['reserva'], nota: 'resenas.id_reserva apunta a reserva.id_reserva' },
  personal: { pg: ['empleado', 'tarea', 'v_tarea'], nota: 'sp_asignar_tarea, sp_terminar_tarea, sp_cancelar_tarea · script 23' },
  resumen: { pg: ['reserva', 'movimiento_billetera', 'fn_ocupacion_dia'], mongo: ['eventos'] },
  repeticion: { pg: ['historial_estado_habitacion', 'estancia', 'movimiento_billetera', 'tarea', 'registro_acceso'], mongo: ['incidencias', 'conversaciones', 'resenas'], nota: 'solo lectura' },
  mantenimiento: { pg: ['mantenimiento', 'tipo_mantenimiento', 'incidencia'], nota: 'sp_programar_mantenimiento, sp_finalizar_mantenimiento' },
  clientes: { mongo: ['resenas', 'eventos'], pg: ['reserva'] },
  cuentas: { pg: ['usuario', 'rol', 'registro_acceso'], nota: 'sp_registrar_acceso, sp_desbloquear_usuario' },
  ajustes: { pg: ['tipo_habitacion', 'habitacion', 'tipo_mantenimiento'] },
  inicio: { pg: ['reserva', 'billetera'] },
  reservar: { pg: ['tipo_habitacion', 'habitacion', 'reserva'], nota: 'fn_habitaciones_disponibles, sp_reservar_habitacion' },
  reservas: { pg: ['reserva', 'movimiento_billetera'], nota: 'sp_cancelar' },
  billetera: { pg: ['billetera', 'movimiento_billetera'] }
};

function FranjaOrigen({ id }: { id: string }) {
  const o = ORIGEN[id];
  if (!o) return null;
  return (
    <div className="origen" role="note" aria-label="Origen de los datos">
      <Database size={14} />
      {o.pg && <><b>PostgreSQL · hotel_db</b>{o.pg.map((t) => <span key={t} className="fuente pg">{t}</span>)}</>}
      {o.mongo && <><b style={{ marginLeft: o.pg ? 10 : 0 }}>MongoDB Atlas · hotel_nosql</b>{o.mongo.map((t) => <span key={t} className="fuente mongo">{t}</span>)}</>}
      {o.nota && <span className="faint" style={{ marginLeft: 8 }}>{o.nota}</span>}
    </div>
  );
}

export function Shell({ sesion, salir, secciones, children }: { sesion: Sesion; salir: () => void; secciones: Seccion[]; children?: ReactNode }) {
  // la sección se recuerda solo dentro de la misma sesión (recargar la página), nunca entre ingresos
  const inicial = sessionStorage.getItem('usuario') === String(sesion.id_usuario) ? location.hash.slice(1) : '';
  const [actual, setActual] = useState(secciones.some((s) => s.id === inicial) ? inicial : secciones[0].id);
  const [abierto, setAbierto] = useState(false);
  const [buscar, setBuscar] = useState(false);
  const { tema, cambiar } = useTema();
  const [verOrigen, setVerOrigen] = useState(() => localStorage.getItem('ver-origen') === '1');
  useEffect(() => { localStorage.setItem('ver-origen', verOrigen ? '1' : '0'); }, [verOrigen]);
  useEffect(() => { sessionStorage.setItem('usuario', String(sesion.id_usuario)); history.replaceState(null, '', '#' + actual); window.scrollTo({ top: 0 }); }, [actual, sesion.id_usuario]);
  const personal = sesion.rol !== 'HUESPED';
  useEffect(() => {
    const ir = (e: Event) => { const id = (e as CustomEvent<string>).detail; if (secciones.some((s) => s.id === id)) setActual(id); };
    window.addEventListener('hotel:seccion', ir);
    return () => window.removeEventListener('hotel:seccion', ir);
  }, [secciones]);
  useEffect(() => {
    if (!personal) return;
    const tecla = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setBuscar(true); } };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [personal]);
  const sec = secciones.find((s) => s.id === actual) ?? secciones[0];
  const grupos = useMemo(() => {
    const m = new Map<string, Seccion[]>();
    for (const s of secciones) { const g = s.grupo ?? ''; m.set(g, [...(m.get(g) ?? []), s]); }
    return [...m.entries()];
  }, [secciones]);
  const tonos = { info: 'var(--color-info)', aviso: 'var(--color-warning)', alerta: 'var(--color-error)' };
  return (
    <div className={`shell ${abierto ? 'abierto' : ''}`}>
      <aside className="lateral" aria-label="Navegación">
        <div className="marca"><Marca /><div><b>HOTEL</b><small>{ROL_TXT[sesion.rol].toUpperCase()}</small></div></div>
        <div className="nav-scroll">
          <nav className="nav">
            {grupos.map(([g, lista]) => (
              <div key={g || 'principal'} className="nav">
                {g && <div className="nav-grupo">{g.toUpperCase()}</div>}
                {lista.map((s) => {
                  const I = s.icono;
                  return (
                    <button key={s.id} aria-current={s.id === actual ? 'page' : undefined} onClick={() => { setActual(s.id); setAbierto(false); }}>
                      <I size={18} aria-hidden /> {s.etiqueta}
                      {!!s.contador && <span className="contador" style={{ '--c': tonos[s.contadorTono ?? 'info'] } as React.CSSProperties} aria-label={`${s.contador} pendientes`}>{s.contador}</span>}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>
        <div className="yo">
          <span className="avatar" aria-hidden>{iniciales(sesion.nombre)}</span>
          <div className="datos"><b title={sesion.nombre}>{sesion.nombre}</b><span>{ROL_TXT[sesion.rol].toUpperCase()}</span></div>
          <button className="boton fantasma icono" onClick={salir} aria-label="Cerrar sesión" title="Cerrar sesión"><LogOut size={18} /></button>
        </div>
      </aside>
      <div className="principal">
        <header className="barra">
          <button className="boton fantasma icono menu" aria-label="Abrir menú" onClick={() => setAbierto(!abierto)}><Menu size={20} /></button>
          <h1>{sec.etiqueta}</h1>
          <div className="derecha">
            {personal && (
              <button className="lanzador" onClick={() => setBuscar(true)} aria-label="Buscar en todo el hotel">
                <Search size={16} /><span>Nombre, documento, fecha, habitación…</span><kbd>Ctrl K</kbd>
              </button>
            )}
            <Reloj sesion={sesion} />
            <button className="boton fantasma icono" onClick={() => setVerOrigen(!verOrigen)} aria-pressed={verOrigen} title="Ver de qué tabla o colección sale esta pantalla"
              style={verOrigen ? { color: 'var(--color-info)', borderColor: 'color-mix(in oklab, var(--color-info) 50%, transparent)' } : undefined}><Database size={18} /></button>
            <button className="boton fantasma icono" onClick={cambiar} aria-label={tema === 'noche' ? 'Tema claro' : 'Tema oscuro'} title="Cambiar tema">
              {tema === 'noche' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </header>
        {verOrigen && <FranjaOrigen id={sec.id} />}
        <main className="contenido" key={sec.id}>{sec.render()}</main>
      </div>
      {abierto && <div onClick={() => setAbierto(false)} style={{ position: 'fixed', inset: 0, zIndex: 20, background: 'var(--color-bg-overlay)' }} />}
      {personal && <Buscador abierto={buscar} cerrar={() => setBuscar(false)} ir={(d) => { setBuscar(false); if (d.tipo === 'conversacion') setActual('mensajes'); setTimeout(() => abrir(d), 60); }} />}
      {sesion.rol === 'ADMINISTRADOR' && <BarraSimulacion />}
      {children}
    </div>
  );
}

// ---------- buscador universal (todo el hotel, PostgreSQL + MongoDB) ----------
interface ResBusqueda {
  fecha?: string | null;
  huespedes: { id_usuario: number; nombre: string; documento: string; correo: string; telefono: string | null; estado: string; rol: string; saldo: number | null }[];
  reservas: { id_reserva: number; huesped: string; documento: string; fecha_llegada: string; fecha_salida: string; numero: string; tipo: string; estado: string; total: number }[];
  habitaciones: { id_habitacion: number; numero: string; piso: number; estado: string; tipo: string }[];
  incidencias: { _id: string; titulo: string; numero_habitacion: string; estado: string; gravedad: string }[];
  conversaciones: { _id: string; nombre_huesped: string; asunto: string; estado: string }[];
}

function Resaltar({ texto, q }: { texto: string; q: string }) {
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const i = q.length >= 2 ? norm(texto).indexOf(norm(q)) : -1;
  if (i < 0) return <>{texto}</>;
  return <>{texto.slice(0, i)}<mark>{texto.slice(i, i + q.length)}</mark>{texto.slice(i + q.length)}</>;
}

function Buscador({ abierto, cerrar, ir }: { abierto: boolean; cerrar: () => void; ir: (d: Destino) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState('');
  const [r, setR] = useState<ResBusqueda | null>(null);
  const [sel, setSel] = useState(0);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierto && !d.open) { d.showModal(); setSel(0); }
    if (!abierto && d.open) d.close();
  }, [abierto]);
  useEffect(() => {
    if (q.trim().length < 2) { setR(null); return; }
    const t = setTimeout(() => api.get<ResBusqueda>(`/personal/buscar?q=${encodeURIComponent(q.trim())}`).then((x) => { setR(x); setSel(0); }).catch(() => {}), 160);
    return () => clearTimeout(t);
  }, [q]);
  const items: { clave: string; grupo: string; icono: ReactNode; titulo: ReactNode; sub: ReactNode; derecha?: ReactNode; d: Destino }[] = [];
  r?.huespedes.forEach((x) => items.push({ clave: 'h' + x.id_usuario, grupo: 'Personas', icono: <User size={17} />,
    titulo: <Resaltar texto={x.nombre} q={q} />, sub: <span className="mono"><Resaltar texto={x.documento} q={q} /> · <Resaltar texto={x.correo} q={q} />{x.saldo != null ? ` · ${bs(x.saldo)}` : ''}</span>,
    derecha: x.estado !== 'ACTIVA' ? <Estado valor={x.estado} /> : <span className="faint" style={{ fontSize: 12 }}>{x.rol.toLowerCase()}</span>, d: { tipo: 'huesped', id: x.id_usuario } }));
  r?.reservas.forEach((x) => items.push({ clave: 'r' + x.id_reserva, grupo: r.fecha ? `Reservas el ${fechaCorta(r.fecha)}` : 'Reservas', icono: <CalendarRange size={17} />,
    titulo: <><Resaltar texto={x.huesped} q={q} /> <span className="faint mono">#{x.id_reserva}</span></>,
    sub: <span className="mono">{fechaCorta(x.fecha_llegada)} → {fechaCorta(x.fecha_salida)} · hab. {x.numero} · {x.tipo.toLowerCase()} · <Resaltar texto={x.documento} q={q} /></span>,
    derecha: <Estado valor={x.estado} />, d: { tipo: 'reserva', id: x.id_reserva } }));
  r?.habitaciones.forEach((x) => items.push({ clave: 'x' + x.id_habitacion, grupo: 'Habitaciones', icono: <DoorOpen size={17} />,
    titulo: <>Habitación <Resaltar texto={x.numero} q={q} /></>, sub: `piso ${x.piso} · ${x.tipo.toLowerCase()}`, derecha: <Estado valor={x.estado} />, d: { tipo: 'habitacion', id: x.id_habitacion } }));
  r?.incidencias.forEach((x) => items.push({ clave: 'i' + x._id, grupo: 'Incidencias (MongoDB)', icono: <Wrench size={17} />,
    titulo: <Resaltar texto={x.titulo} q={q} />, sub: `hab. ${x.numero_habitacion} · gravedad ${x.gravedad.toLowerCase()}`, derecha: <Estado valor={x.estado} />, d: { tipo: 'incidencia', id: x._id } }));
  r?.conversaciones.forEach((x) => items.push({ clave: 'c' + x._id, grupo: 'Mensajes (MongoDB)', icono: <MessageSquare size={17} />,
    titulo: <Resaltar texto={x.nombre_huesped} q={q} />, sub: <Resaltar texto={x.asunto} q={q} />, derecha: <Estado valor={x.estado} />, d: { tipo: 'conversacion', id: x._id } }));
  const tecla = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    if (e.key === 'Enter' && items[sel]) { e.preventDefault(); ir(items[sel].d); }
  };
  let grupoPrevio = '';
  return (
    <dialog ref={ref} className="paleta" onClose={cerrar} onClick={(e) => { if (e.target === ref.current) cerrar(); }} aria-label="Buscador">
      {abierto && (
        <>
          <div className="paleta-entrada">
            <Search size={20} className="faint" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={tecla} placeholder="Nombre, documento, pasaporte, correo, #reserva, habitación o fecha (20/11)" aria-label="Buscar" />
            {r && <span className="faint mono" style={{ fontSize: 12 }}>{items.length}</span>}
          </div>
          <div className="paleta-res" role="listbox">
            {q.trim().length < 2 && (
              <div className="pila" style={{ padding: 16, gap: 8 }}>
                <span className="faint">Busca en reservas, personas, habitaciones, incidencias y mensajes a la vez.</span>
                <div className="chips">{['quispe', '20/11', '103', 'suite', 'ducha'].map((x) => <button key={x} className="chip" onClick={() => setQ(x)}>{x}</button>)}</div>
              </div>
            )}
            {r && items.length === 0 && <div className="vacio"><span>Sin resultados para «{q}».</span></div>}
            {items.map((it, i) => {
              const cab = it.grupo !== grupoPrevio ? <div className="paleta-grupo">{it.grupo.toUpperCase()}</div> : null;
              grupoPrevio = it.grupo;
              return (
                <div key={it.clave}>
                  {cab}
                  <button className="paleta-item" role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)} onClick={() => ir(it.d)}>
                    <span className="ico">{it.icono}</span>
                    <span className="tx"><b>{it.titulo}</b><span>{it.sub}</span></span>
                    {it.derecha}
                  </button>
                </div>
              );
            })}
          </div>
          <div className="paleta-pie"><span>↑ ↓ moverse</span><span>Enter abrir</span><span>Esc cerrar</span></div>
        </>
      )}
    </dialog>
  );
}

// ---------- pantalla de ingreso ----------
function Escena() {
  const ventanas = useMemo(() => {
    const v: { x: number; y: number; on: boolean; d: number }[] = [];
    for (let piso = 0; piso < 7; piso++) for (let c = 0; c < 6; c++) v.push({ x: 132 + c * 46, y: 210 + piso * 62, on: Math.random() < 0.5, d: Math.random() * 8 });
    return v;
  }, []);
  const estrellas = useMemo(() => Array.from({ length: 60 }, () => ({ x: Math.random() * 600, y: Math.random() * 320, r: Math.random() * 1.2 + 0.3, d: Math.random() * 4 })), []);
  return (
    <svg className="escena" viewBox="0 0 600 800" preserveAspectRatio="xMidYMax slice" aria-hidden>
      <defs>
        <linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--forest-975)" /><stop offset="1" stopColor="var(--forest-700)" /></linearGradient>
        <linearGradient id="fachada" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--forest-800)" /><stop offset="1" stopColor="var(--forest-950)" /></linearGradient>
        <filter id="brillo"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      </defs>
      <rect width="600" height="800" fill="url(#cielo)" />
      {estrellas.map((e, i) => <circle key={i} cx={e.x} cy={e.y} r={e.r} fill="var(--ivory-50)" opacity=".6"><animate attributeName="opacity" values=".7;.15;.7" dur={`${3 + e.d}s`} repeatCount="indefinite" /></circle>)}
      <path d="M0 520 L80 440 L130 470 L190 380 L250 430 L300 360 L360 420 L430 370 L520 450 L600 410 L600 800 L0 800 Z" fill="var(--forest-900)" opacity=".8" />
      <path d="M170 398 L190 380 L206 396 Z M282 376 L300 360 L318 378 Z M414 382 L430 370 L446 384 Z" fill="var(--ivory-100)" opacity=".7" />
      <g transform="translate(120 0)">
        <path d="M110 800 L110 190 Q250 120 410 190 L410 800 Z" fill="url(#fachada)" stroke="var(--gold-600)" strokeWidth="1.5" />
        <path d="M126 196 Q250 136 394 196" fill="none" stroke="var(--gold-400)" strokeWidth="1" opacity=".6" />
        {ventanas.map((w, i) => (
          <rect key={i} x={w.x} y={w.y} width="30" height="40" rx="15" ry="15" fill={w.on ? 'var(--gold-300)' : 'var(--forest-700)'} opacity={w.on ? 0.85 : 0.6}>
            {w.on && <animate attributeName="opacity" values=".85;.35;.85" dur={`${6 + w.d}s`} begin={`${w.d}s`} repeatCount="indefinite" />}
          </rect>
        ))}
        <rect x="225" y="660" width="70" height="140" rx="35" fill="var(--gold-400)" opacity=".9" />
        <rect x="230" y="666" width="60" height="134" rx="30" fill="var(--forest-900)" opacity=".55" />
        <g filter="url(#brillo)">
          <rect x="430" y="210" width="34" height="210" rx="6" fill="none" stroke="var(--gold-300)" strokeWidth="2" />
          {'HOTEL'.split('').map((l, i) => <text key={i} x="447" y={248 + i * 38} textAnchor="middle" fill="var(--gold-200)" style={{ font: '600 26px var(--font-display)' }}>{l}</text>)}
        </g>
      </g>
      <rect y="780" width="600" height="20" fill="var(--forest-975)" />
    </svg>
  );
}

function Ingreso({ entrar }: { entrar: () => void }) {
  const [modo, setModo] = useState<'ingresar' | 'registro'>('ingresar');
  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [reg, setReg] = useState({ nombres: '', apellidos: '', documento: '', correo: '', telefono: '', contrasena: '' });
  const { ocupado, ejecutar } = useAccion();
  const ingresar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try { await api.post('/sesion', { correo, contrasena: clave }); entrar(); }
    catch (er: any) { setError(er.message); }
  };
  const registrar = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await ejecutar(() => api.post('/sesion/registro', reg), 'Cuenta creada. Ya puedes ingresar.');
    if (ok) { setCorreo(reg.correo); setModo('ingresar'); }
  };
  const r = (k: keyof typeof reg) => ({ value: reg[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setReg({ ...reg, [k]: e.target.value }) });
  return (
    <div className="ingreso">
      <div className="ingreso-arte">
        <Escena />
        <div className="marca" style={{ position: 'relative' }}><Marca tam={42} /><div><b>HOTEL</b><small>LA PAZ · BOLIVIA</small></div></div>
        <div className="titular pila" style={{ gap: 10 }}>
          <span className="kicker">Reservas · Billetera · Recepción</span>
          <p className="serif" style={{ fontSize: 40, lineHeight: 1.05, maxWidth: 420 }}>Elige tu ventana a la ciudad.</p>
        </div>
      </div>
      <div className="ingreso-form">
        <div className="tarjeta hud">
          <div className="pila" style={{ gap: 20 }}>
            <Pestanas etiqueta="Acceso" valor={modo} cambiar={setModo} opciones={[['ingresar', 'Ingresar'], ['registro', 'Crear cuenta']]} />
            {modo === 'ingresar' ? (
              <form className="pila" style={{ gap: 16 }} onSubmit={ingresar}>
                <Campo etiqueta="Correo"><input className="entrada" type="email" autoComplete="username" required value={correo} onChange={(e) => setCorreo(e.target.value)} /></Campo>
                <Campo etiqueta="Contraseña"><input className="entrada" type="password" autoComplete="current-password" required value={clave} onChange={(e) => setClave(e.target.value)} /></Campo>
                {error && <AvisoLinea tono={error.includes('bloqueada') ? 'error' : 'aviso'}>{error}</AvisoLinea>}
                <button className="boton primario grande" type="submit">Ingresar</button>
              </form>
            ) : (
              <form className="pila" style={{ gap: 14 }} onSubmit={registrar}>
                <div className="rejilla r2">
                  <Campo etiqueta="Nombres"><input className="entrada" required {...r('nombres')} /></Campo>
                  <Campo etiqueta="Apellidos"><input className="entrada" required {...r('apellidos')} /></Campo>
                </div>
                <div className="rejilla r2">
                  <Campo etiqueta="Documento o pasaporte"><input className="entrada mono" required minLength={5} {...r('documento')} /></Campo>
                  <Campo etiqueta="Teléfono"><input className="entrada mono" inputMode="tel" {...r('telefono')} /></Campo>
                </div>
                <Campo etiqueta="Correo"><input className="entrada" type="email" autoComplete="email" required {...r('correo')} /></Campo>
                <Campo etiqueta="Contraseña" ayuda="Mínimo 8 caracteres."><input className="entrada" type="password" autoComplete="new-password" minLength={8} required {...r('contrasena')} /></Campo>
                <button className="boton primario grande" type="submit" disabled={ocupado}>Crear cuenta</button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export const IconoCama = BedDouble;
