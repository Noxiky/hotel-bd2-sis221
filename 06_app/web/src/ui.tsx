import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AlertTriangle, BedDouble, BedSingle, CheckCircle2, ChevronLeft, ChevronRight, Crown, Heart, ImagePlus, Info, Minus, Plus, Star, X, XCircle } from 'lucide-react';
import { api, comprimir } from './api';

// ---------- canal en vivo (Server-Sent Events) ----------
export interface Novedad { id: number; tipo: string; texto: string; hora: string; monto?: number; nivel?: 'ok' | 'info' | 'aviso' | 'alerta'; origen: 'app' | 'simulador' }
interface Vivo { version: number; novedades: Novedad[]; reloj: string | null; conectado: boolean }
const CtxVivo = createContext<Vivo>({ version: 0, novedades: [], reloj: null, conectado: false });
export const useVivo = () => useContext(CtxVivo);

export function VivoProvider({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<Vivo>({ version: 0, novedades: [], reloj: null, conectado: false });
  useEffect(() => {
    let es: EventSource | null = null;
    let cerrado = false;
    let reintento: ReturnType<typeof setTimeout>;
    const abrir = () => {
      if (document.hidden) return;
      es = new EventSource('/api/vivo');
      es.addEventListener('hola', (e) => {
        const lista = JSON.parse((e as MessageEvent).data) as Novedad[];
        setEstado((s) => ({ ...s, conectado: true, novedades: lista.filter((n) => n.tipo !== 'RELOJ') }));
      });
      es.addEventListener('cambio', () => setEstado((s) => ({ ...s, version: s.version + 1 })));
      es.addEventListener('novedad', (e) => {
        const n = JSON.parse((e as MessageEvent).data) as Novedad;
        setEstado((s) => n.tipo === 'RELOJ'
          ? { ...s, reloj: n.texto }
          : { ...s, novedades: [n, ...s.novedades].slice(0, 60) });
      });
      es.onerror = () => {
        es?.close();
        setEstado((s) => ({ ...s, conectado: false }));
        if (!cerrado) reintento = setTimeout(abrir, 4000);
      };
    };
    // una pestaña oculta suelta su conexión: el navegador solo abre 6 por servidor y,
    // con varias pestañas de la app, los botones (como Detener) quedaban en cola
    const visibilidad = () => {
      if (document.hidden) { clearTimeout(reintento); es?.close(); es = null; }
      else if (!es) { abrir(); setEstado((s) => ({ ...s, version: s.version + 1 })); }
    };
    if (!document.hidden) abrir();
    document.addEventListener('visibilitychange', visibilidad);
    return () => { cerrado = true; clearTimeout(reintento); es?.close(); document.removeEventListener('visibilitychange', visibilidad); };
  }, []);
  return <CtxVivo.Provider value={estado}>{children}</CtxVivo.Provider>;
}

// ---------- datos ----------
// vivo=true: se recarga sola cuando otra pantalla (o el simulador) cambia algo
export function useDatos<T>(url: string | null, opciones: { vivo?: boolean } = {}) {
  const { version } = useVivo();
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [n, setN] = useState(0);
  const v = opciones.vivo ? version : 0;
  useEffect(() => {
    if (!url) { setCargando(false); return; }
    let activo = true;
    const ctl = new AbortController();
    setCargando(true);
    api.get<T>(url, ctl.signal).then((d) => { if (activo) { setDatos(d); setError(null); } })
      .catch((e) => { if (activo && e.name !== 'AbortError') setError(e.message); })
      .finally(() => { if (activo) setCargando(false); });
    return () => { activo = false; ctl.abort(); };
  }, [url, n, v]);
  const recargar = useCallback(() => setN((x) => x + 1), []);
  return { datos, error, cargando, recargar };
}

// ---------- avisos ----------
type TipoAviso = 'ok' | 'error' | 'info' | 'aviso';
interface Aviso { id: number; tipo: TipoAviso; texto: string }
const CtxAvisos = createContext<(tipo: TipoAviso, texto: string) => void>(() => {});
export const useAviso = () => useContext(CtxAvisos);
export const COLOR_TONO = { ok: 'var(--color-success)', error: 'var(--color-error)', alerta: 'var(--color-error)', info: 'var(--color-info)', aviso: 'var(--color-warning)' };

export function Avisos({ children }: { children: ReactNode }) {
  const [lista, setLista] = useState<Aviso[]>([]);
  const avisar = useCallback((tipo: TipoAviso, texto: string) => {
    const id = Date.now() + Math.random();
    setLista((l) => [...l, { id, tipo, texto }]);
    setTimeout(() => setLista((l) => l.filter((a) => a.id !== id)), tipo === 'error' ? 7000 : 4000);
  }, []);
  const Icono = { ok: CheckCircle2, error: XCircle, info: Info, aviso: AlertTriangle };
  return (
    <CtxAvisos.Provider value={avisar}>
      {children}
      <div className="avisos" role="status" aria-live="polite">
        {lista.map((a) => {
          const I = Icono[a.tipo];
          return <div key={a.id} className="aviso" style={{ '--c': COLOR_TONO[a.tipo] } as CSSProperties}><I size={18} aria-hidden /> <span>{a.texto}</span></div>;
        })}
      </div>
    </CtxAvisos.Provider>
  );
}

export function useAccion() {
  const avisar = useAviso();
  const [ocupado, setOcupado] = useState(false);
  const ejecutar = useCallback(async <T,>(fn: () => Promise<T>, exito?: string): Promise<T | undefined> => {
    setOcupado(true);
    try {
      const r = await fn();
      if (exito) avisar('ok', exito);
      return r ?? (true as unknown as T);
    } catch (e: any) {
      avisar('error', e.message ?? 'No se pudo completar.');
      return undefined;
    } finally { setOcupado(false); }
  }, [avisar]);
  return { ocupado, ejecutar };
}

// ---------- piezas ----------
export function Tarjeta({ titulo, kicker, acciones, children, hud, className = '', style }: {
  titulo?: ReactNode; kicker?: string; acciones?: ReactNode; children: ReactNode; hud?: boolean; className?: string; style?: CSSProperties;
}) {
  return (
    <section className={`tarjeta ${hud ? 'hud' : ''} ${className}`} style={style}>
      {(titulo || acciones || kicker) && (
        <header>
          <div className="pila" style={{ gap: 4 }}>
            {kicker && <span className="kicker">{kicker}</span>}
            {titulo && <h2>{titulo}</h2>}
          </div>
          {acciones && <div className="acciones">{acciones}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export type Tono = 'brillo' | 'oro' | 'ok' | 'aviso' | 'alerta' | 'info';
export function Dato({ etiqueta, valor, unidad, sub, tono }: { etiqueta: string; valor: ReactNode; unidad?: string; sub?: ReactNode; tono?: Tono }) {
  return (
    <div className={`tarjeta dato ${tono ? 't-' + tono : ''}`}>
      <span className="etq">{etiqueta}</span>
      <span className="val">{valor}{unidad && <small>{unidad}</small>}</span>
      {sub && <span className="sub">{sub}</span>}
    </div>
  );
}

export function Campo({ etiqueta, ayuda, error, children, como = 'label' }: { etiqueta: string; ayuda?: string; error?: string; children: ReactNode; como?: 'label' | 'div' }) {
  const C = como;
  return (
    <C className="campo">
      <span>{etiqueta}</span>
      {children}
      {error ? <span className="err" role="alert">{error}</span> : ayuda ? <span className="ayuda">{ayuda}</span> : null}
    </C>
  );
}

// semántica fija: verde correcto, amarillo aviso, rojo alerta, azul énfasis, gris neutro
export const COLOR_ESTADO: Record<string, string> = {
  DISPONIBLE: 'var(--color-success)', OCUPADA: 'var(--color-info)', EN_LIMPIEZA: 'var(--color-warning)', MANTENIMIENTO: 'var(--color-warning)',
  FUERA_DE_SERVICIO: 'var(--color-error)', CONFIRMADA: 'var(--color-info)', EN_CURSO: 'var(--color-info)', FINALIZADA: 'var(--color-success)',
  CANCELADA: 'var(--color-text-tertiary)', NO_PRESENTADA: 'var(--color-warning)', ACTIVA: 'var(--color-success)', BLOQUEADA: 'var(--color-error)',
  BAJA: 'var(--color-text-tertiary)', ABIERTA: 'var(--color-warning)', EN_MANTENIMIENTO: 'var(--color-warning)', RESUELTA: 'var(--color-success)',
  CERRADA: 'var(--color-text-tertiary)', G_BAJA: 'var(--color-warning)', G_MEDIA: 'var(--color-warning)', G_ALTA: 'var(--color-error)',
  RECARGA: 'var(--color-success)', REEMBOLSO: 'var(--color-success)', PAGO: 'var(--color-info)', RETIRO: 'var(--color-warning)', AJUSTE: 'var(--color-text-tertiary)',
  PROGRAMADO: 'var(--color-info)', TERMINADO: 'var(--color-text-tertiary)', HUESPED: 'var(--color-text-secondary)', RECEPCIONISTA: 'var(--color-text-secondary)', ADMINISTRADOR: 'var(--color-accent)'
};
export const textoEstado = (e: string) => e.replaceAll('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
export function Estado({ valor, texto }: { valor: string; texto?: string }) {
  return <span className="insignia" style={{ '--c': COLOR_ESTADO[valor] ?? 'var(--color-text-tertiary)' } as CSSProperties}>{texto ?? textoEstado(valor)}</span>;
}

export function Vacio({ icono, texto }: { icono?: ReactNode; texto: string }) {
  return <div className="vacio">{icono}<span>{texto}</span></div>;
}

export function AvisoLinea({ tono = 'info', children }: { tono?: 'info' | 'aviso' | 'error' | 'ok'; children: ReactNode }) {
  const I = { info: Info, aviso: AlertTriangle, error: XCircle, ok: CheckCircle2 }[tono];
  return <div className="aviso-linea" style={{ '--c': COLOR_TONO[tono] } as CSSProperties}><I size={18} aria-hidden /><div>{children}</div></div>;
}

export function Pestanas<T extends string>({ opciones, valor, cambiar, etiqueta }: { opciones: [T, ReactNode][]; valor: T; cambiar: (v: T) => void; etiqueta: string }) {
  return (
    <div className="pestanas" role="tablist" aria-label={etiqueta}>
      {opciones.map(([v, t]) => <button key={v} role="tab" aria-selected={valor === v} onClick={() => cambiar(v)}>{t}</button>)}
    </div>
  );
}

// selección única con chips (reemplaza los desplegables)
export function Chips<T extends string | number>({ opciones, valor, cambiar, etiqueta }: { opciones: [T, ReactNode][]; valor: T | null; cambiar: (v: T) => void; etiqueta: string }) {
  return (
    <div className="chips" role="radiogroup" aria-label={etiqueta}>
      {opciones.map(([v, t]) => <button key={String(v)} type="button" role="radio" className="chip" aria-checked={valor === v} onClick={() => cambiar(v)}>{t}</button>)}
    </div>
  );
}

// tarjetas de opción grandes (tipo de habitación, tipo de mantenimiento, rol)
export function Opciones<T extends string | number>({ opciones, valor, cambiar, etiqueta }: {
  opciones: { v: T; titulo: ReactNode; sub?: ReactNode; icono?: ReactNode; deshabilitada?: boolean }[]; valor: T | null; cambiar: (v: T) => void; etiqueta: string;
}) {
  return (
    <div className="opciones" role="radiogroup" aria-label={etiqueta}>
      {opciones.map((o) => (
        <button key={String(o.v)} type="button" role="radio" className="opcion" aria-checked={valor === o.v} disabled={o.deshabilitada} onClick={() => cambiar(o.v)}>
          {o.icono}<b>{o.titulo}</b>{o.sub && <span>{o.sub}</span>}
        </button>
      ))}
    </div>
  );
}

export function Pasos({ valor, cambiar, min = 1, max = 10, etiqueta, sufijo }: { valor: number; cambiar: (n: number) => void; min?: number; max?: number; etiqueta: string; sufijo?: string }) {
  return (
    <div className="paso" role="group" aria-label={etiqueta}>
      <button type="button" aria-label="Menos" disabled={valor <= min} onClick={() => cambiar(valor - 1)}><Minus size={16} /></button>
      <output aria-live="polite">{valor}{sufijo && <small className="faint" style={{ fontSize: 11, marginLeft: 4 }}>{sufijo}</small>}</output>
      <button type="button" aria-label="Más" disabled={valor >= max} onClick={() => cambiar(valor + 1)}><Plus size={16} /></button>
    </div>
  );
}

export function IconoTipo({ tipo, tam = 16 }: { tipo: string; tam?: number }) {
  const t = tipo.toUpperCase();
  if (t === 'SIMPLE') return <BedSingle size={tam} aria-hidden />;
  if (t === 'MATRIMONIAL') return <Heart size={tam} aria-hidden />;
  if (t === 'SUITE') return <Crown size={tam} aria-hidden />;
  return <BedDouble size={tam} aria-hidden />;
}

// ---------- calendario de rango (sin input date) ----------
const DSEM = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function CalendarioRango({ desde, hasta, cambiar, min, meses = 2, info, maxNoches = 30, unico, inclusivo }: {
  desde: string | null; hasta: string | null; cambiar: (desde: string | null, hasta: string | null) => void; min: string; meses?: number;
  info?: Record<string, { libres: number; desde?: number }>; maxNoches?: number; unico?: boolean; inclusivo?: boolean;
}) {
  const [base, setBase] = useState(() => { const d = new Date((desde ?? min) + 'T12:00:00'); d.setDate(1); return d; });
  const [hover, setHover] = useState<string | null>(null);
  const elegir = (dia: string) => {
    if (unico) { cambiar(dia, dia); return; }
    if (!desde || (desde && hasta && !(inclusivo && hasta === desde && dia >= desde)) || (inclusivo ? dia < desde : dia <= desde)) cambiar(dia, inclusivo ? dia : null);
    else cambiar(desde, dia);
  };
  const fin = hasta ?? (desde && hover && hover > desde ? hover : null);
  const lista = Array.from({ length: meses }, (_, i) => new Date(base.getFullYear(), base.getMonth() + i, 1));
  const limite = desde && !hasta ? iso(new Date(new Date(desde + 'T12:00:00').getTime() + maxNoches * 86400000)) : null;
  return (
    <div className="pila" style={{ gap: 10 }}>
      <div className="fila">
        <button type="button" className="boton chico fantasma icono" aria-label="Mes anterior" onClick={() => setBase(new Date(base.getFullYear(), base.getMonth() - 1, 1))}><ChevronLeft size={16} /></button>
        <button type="button" className="boton chico fantasma icono" aria-label="Mes siguiente" onClick={() => setBase(new Date(base.getFullYear(), base.getMonth() + 1, 1))}><ChevronRight size={16} /></button>
        {info && <span className="leyenda" style={{ marginLeft: 'auto' }}><span><i style={{ '--c': 'var(--color-success)' } as CSSProperties} />con cupo</span><span><i style={{ '--c': 'var(--color-warning)' } as CSSProperties} />últimas</span><span><i style={{ '--c': 'var(--color-error)' } as CSSProperties} />lleno</span></span>}
      </div>
      <div className="cal">
        {lista.map((m) => {
          const primero = (m.getDay() + 6) % 7;
          const dias = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
          return (
            <div key={m.toISOString()} className="cal-mes">
              <h4>{m.toLocaleDateString('es-BO', { month: 'long', year: 'numeric' }).replace(/^./, (c) => c.toUpperCase())}</h4>
              <div className="cal-grid" onMouseLeave={() => setHover(null)}>
                {DSEM.map((d, i) => <span key={i} className="cal-dsem">{d}</span>)}
                {Array.from({ length: primero }, (_, i) => <span key={'v' + i} />)}
                {Array.from({ length: dias }, (_, i) => {
                  const dia = iso(new Date(m.getFullYear(), m.getMonth(), i + 1));
                  const inf = info?.[dia];
                  const pasado = dia < min || (limite != null && dia > limite);
                  const lleno = inf && inf.libres === 0 && !(desde && !hasta && dia > desde);
                  const enRango = desde && fin && dia > desde && dia < fin;
                  const extremo = dia === desde || dia === fin;
                  const c = inf ? (inf.libres === 0 ? 'var(--color-error)' : inf.libres <= 2 ? 'var(--color-warning)' : 'var(--color-success)') : null;
                  return (
                    <button key={dia} type="button" className={`cal-dia ${enRango ? 'rango' : ''} ${extremo ? 'extremo' : ''} ${dia === min ? 'hoy' : ''}`}
                      disabled={pasado || !!lleno} onClick={() => elegir(dia)} onMouseEnter={() => setHover(dia)}
                      aria-label={`${dia}${inf ? `, ${inf.libres} libres` : ''}`} aria-pressed={!!extremo}>
                      {i + 1}
                      {inf && !extremo && <span className="barrita" style={{ '--c': c } as CSSProperties} />}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- modal y cajón (dialog nativo: foco atrapado y Esc) ----------
export function Modal({ abierto, cerrar, titulo, children, pie, ancho }: { abierto: boolean; cerrar: () => void; titulo: ReactNode; children: ReactNode; pie?: ReactNode; ancho?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);
  return (
    <dialog ref={ref} className={`modal ${ancho ? 'ancho' : ''}`} aria-labelledby={id} onClose={cerrar} onClick={(e) => { if (e.target === ref.current) cerrar(); }}>
      {abierto && (
        <>
          <header><h2 id={id}>{titulo}</h2><button className="boton fantasma icono" onClick={cerrar} aria-label="Cerrar"><X size={18} /></button></header>
          <div className="cuerpo">{children}</div>
          {pie && <footer>{pie}</footer>}
        </>
      )}
    </dialog>
  );
}

export function Cajon({ abierto, cerrar, cabecera, children }: { abierto: boolean; cerrar: () => void; cabecera: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);
  return (
    <dialog ref={ref} className="cajon" onClose={cerrar} onClick={(e) => { if (e.target === ref.current) cerrar(); }}>
      {abierto && (
        <>
          <div className="cajon-cab">{cabecera}<button className="boton fantasma icono" style={{ marginLeft: 'auto' }} onClick={cerrar} aria-label="Cerrar"><X size={18} /></button></div>
          <div className="cajon-cuerpo">{children}</div>
        </>
      )}
    </dialog>
  );
}

export function useConfirmar() {
  const [estado, setEstado] = useState<{ titulo: string; texto: ReactNode; boton: string; peligro?: boolean; ok: () => void } | null>(null);
  const confirmar = (titulo: string, texto: ReactNode, boton: string, ok: () => void, peligro = false) => setEstado({ titulo, texto, boton, ok, peligro });
  const nodo = (
    <Modal abierto={!!estado} cerrar={() => setEstado(null)} titulo={estado?.titulo ?? ''}
      pie={<><button className="boton fantasma" onClick={() => setEstado(null)}>Volver</button>
        <button className={`boton ${estado?.peligro ? 'peligro' : 'primario'}`} onClick={() => { estado?.ok(); setEstado(null); }}>{estado?.boton}</button></>}>
      <div className="muted">{estado?.texto}</div>
    </Modal>
  );
  return { confirmar, nodo };
}

// ---------- estrellas ----------
export function Estrellas({ valor, tam = 14 }: { valor: number; tam?: number }) {
  return (
    <span className="estrellas" aria-label={`${valor} de 5`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} size={tam} className={i <= Math.round(valor) ? '' : 'apagada'} fill={i <= Math.round(valor) ? 'currentColor' : 'none'} />)}
    </span>
  );
}
export function EstrellasEntrada({ valor, cambiar, etiqueta }: { valor: number; cambiar: (n: number) => void; etiqueta: string }) {
  return (
    <span className="estrellas-entrada" role="radiogroup" aria-label={etiqueta}>
      {[1, 2, 3, 4, 5].map((i) => (
        <button key={i} type="button" role="radio" aria-checked={valor === i} aria-label={`${i}`} className={i <= valor ? 'on' : ''} onClick={() => cambiar(i)}>
          <Star size={22} fill={i <= valor ? 'currentColor' : 'none'} />
        </button>
      ))}
    </span>
  );
}

// ---------- fotos ----------
export function SelectorFotos({ fotos, cambiar }: { fotos: File[]; cambiar: (f: File[]) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const urls = useMemo(() => fotos.map((f) => URL.createObjectURL(f)), [fotos]);
  useEffect(() => () => urls.forEach((x) => URL.revokeObjectURL(x)), [urls]);
  return (
    <div className="fotos">
      {urls.map((u, i) => (
        <div className="foto-prev" key={u}>
          <img src={u} alt={`Foto ${i + 1}`} />
          <button type="button" aria-label={`Quitar foto ${i + 1}`} onClick={() => cambiar(fotos.filter((_, j) => j !== i))}><X size={14} /></button>
        </div>
      ))}
      {fotos.length < 4 && <button type="button" className="foto-nueva" onClick={() => ref.current?.click()} aria-label="Agregar foto"><ImagePlus size={22} /></button>}
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden
        onChange={async (e) => {
          const nuevas = await Promise.all([...(e.target.files ?? [])].slice(0, 4 - fotos.length).map(comprimir));
          cambiar([...fotos, ...nuevas]);
          e.target.value = '';
        }} />
    </div>
  );
}
export function Fotos({ refs }: { refs?: { id_archivo: string; nombre?: string }[] }) {
  if (!refs?.length) return null;
  return (
    <div className="fotos">
      {refs.map((f) => (
        <a key={f.id_archivo} href={`/api/fotos/${f.id_archivo}`} target="_blank" rel="noreferrer">
          <img src={`/api/fotos/${f.id_archivo}`} alt={f.nombre ?? 'Foto'} loading="lazy" />
        </a>
      ))}
    </div>
  );
}

// ---------- gráficos ----------
export function BarrasH({ filas, max, formato = (n) => String(n), destacar }: {
  filas: { etiqueta: string; valor: number; color?: string }[]; max?: number; formato?: (n: number) => string; destacar?: string;
}) {
  const m = max ?? Math.max(1, ...filas.map((f) => f.valor));
  return (
    <div className="barras">
      {filas.map((f) => (
        <div key={f.etiqueta} className={`barra-h ${destacar === f.etiqueta ? 'destacada' : ''}`} style={{ '--c': f.color ?? (destacar === f.etiqueta ? 'var(--color-info)' : 'var(--color-accent)') } as CSSProperties}>
          <span className="muted">{f.etiqueta}</span>
          <div className="pista"><div className="relleno" style={{ width: `${(f.valor / m) * 100}%` }} /></div>
          <span className="v">{formato(f.valor)}</span>
        </div>
      ))}
    </div>
  );
}

export function Columnas({ puntos, alto = 170, formato = (n) => String(n), marcar, linea }: {
  puntos: { etiqueta: string; valor: number; extra?: number }[]; alto?: number; formato?: (n: number) => string; marcar?: string; linea?: boolean;
}) {
  const ancho = 640;
  const max = Math.max(1, ...puntos.map((p) => Math.max(p.valor, p.extra ?? 0)));
  const paso = ancho / Math.max(1, puntos.length);
  const bw = Math.min(42, paso * 0.62);
  const y = (v: number) => alto - 22 - (v / max) * (alto - 44);
  return (
    <div className="grafico">
      <svg viewBox={`0 0 ${ancho} ${alto}`} role="img" aria-label="Gráfico">
        {[0.25, 0.5, 0.75, 1].map((k) => <line key={k} x1="0" x2={ancho} y1={y(max * k)} y2={y(max * k)} stroke="var(--color-divider)" strokeDasharray="2 4" />)}
        {linea ? (
          <>
            <path d={`M${paso / 2},${alto - 22} ` + puntos.map((p, i) => `L${i * paso + paso / 2},${y(p.valor)}`).join(' ') + ` L${(puntos.length - 1) * paso + paso / 2},${alto - 22} Z`} fill="var(--color-glow-soft)" />
            <path d={puntos.map((p, i) => `${i ? 'L' : 'M'}${i * paso + paso / 2},${y(p.valor)}`).join(' ')} fill="none" stroke="var(--color-accent)" strokeWidth="2" />
            {puntos.map((p, i) => (
              <circle key={p.etiqueta} cx={i * paso + paso / 2} cy={y(p.valor)} r={marcar === p.etiqueta ? 6 : 3}
                fill={marcar === p.etiqueta ? 'var(--color-info)' : 'var(--color-accent)'}><title>{`${p.etiqueta}: ${formato(p.valor)}`}</title></circle>
            ))}
          </>
        ) : puntos.map((p, i) => {
          const x = i * paso + (paso - bw) / 2;
          return (
            <g key={p.etiqueta}>
              {p.extra != null && <rect x={x} y={y(p.extra)} width={bw} height={alto - 22 - y(p.extra)} rx="3" fill="var(--color-accent-soft)" />}
              <rect x={x} y={y(p.valor)} width={bw} height={Math.max(0, alto - 22 - y(p.valor))} rx="3" fill={marcar === p.etiqueta ? 'var(--color-info)' : 'var(--color-accent)'}><title>{`${p.etiqueta}: ${formato(p.valor)}`}</title></rect>
              <text x={x + bw / 2} y={y(Math.max(p.valor, p.extra ?? 0)) - 6} textAnchor="middle">{formato(p.valor)}</text>
            </g>
          );
        })}
        {puntos.map((p, i) => (puntos.length <= 14 || i % Math.ceil(puntos.length / 10) === 0) && <text key={'e' + p.etiqueta} x={i * paso + paso / 2} y={alto - 4} textAnchor="middle">{p.etiqueta}</text>)}
      </svg>
    </div>
  );
}

// calificaciones 1-5 sobre una regla: la escala se ajusta al rango de los datos y se rotula,
// así 3.9 contra 4.2 se distingue a simple vista (verde ≥ 4, amarillo ≥ 3.5, rojo menos)
export function Regla({ filas, referencia, max = 5 }: { filas: { etiqueta: string; valor: number; n?: number }[]; referencia?: { valor: number; etiqueta: string }; max?: number }) {
  const valores = filas.map((f) => f.valor).concat(referencia ? [referencia.valor] : []);
  const min = Math.max(1, Math.floor((Math.min(...valores, max) - 0.25) * 2) / 2);
  const paso = max - min <= 1 ? 0.25 : 0.5;
  const W = 640, IZQ = 150, DER = 56, FILA = 34, ARR = 10, ABA = 26;
  const H = ARR + filas.length * FILA + ABA;
  const x = (v: number) => IZQ + ((v - min) / (max - min)) * (W - IZQ - DER);
  const marcas: number[] = [];
  for (let v = min; v <= max + 1e-9; v += paso) marcas.push(Math.round(v * 100) / 100);
  const color = (v: number) => (v >= 4 ? 'var(--color-success)' : v >= 3.5 ? 'var(--color-warning)' : 'var(--color-error)');
  return (
    <div className="grafico">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Calificaciones sobre una regla">
        {marcas.map((m) => (
          <g key={m}>
            <line x1={x(m)} x2={x(m)} y1={ARR - 4} y2={H - ABA + 4} stroke="var(--color-divider)" strokeDasharray={Number.isInteger(m) ? undefined : '2 4'} />
            <text x={x(m)} y={H - 6} textAnchor="middle" style={{ fill: Number.isInteger(m) ? 'var(--color-text-secondary)' : undefined }}>{m % 1 ? m.toFixed(paso === 0.25 ? 2 : 1) : m}</text>
          </g>
        ))}
        {referencia && (
          <g>
            <line x1={x(referencia.valor)} x2={x(referencia.valor)} y1={ARR - 6} y2={H - ABA + 6} stroke="var(--color-info)" strokeWidth="1.5" strokeDasharray="5 3" />
            <text x={x(referencia.valor) + 4} y={H - ABA + 2} style={{ fill: 'var(--color-info)' }}>{referencia.etiqueta}</text>
          </g>
        )}
        {filas.map((f, i) => {
          const y = ARR + i * FILA + FILA / 2;
          return (
            <g key={f.etiqueta}>
              <text x={IZQ - 12} y={y + 4} textAnchor="end" style={{ fill: 'var(--color-text-secondary)', font: '500 13px var(--font-body)' }}>{f.etiqueta}</text>
              <line x1={x(min)} x2={x(max)} y1={y} y2={y} stroke="var(--color-bg-hover)" strokeWidth="6" strokeLinecap="round" />
              <line x1={x(min)} x2={x(f.valor)} y1={y} y2={y} stroke={color(f.valor)} strokeWidth="6" strokeLinecap="round" opacity=".55" />
              <circle cx={x(f.valor)} cy={y} r="7" fill={color(f.valor)} stroke="var(--color-bg-card)" strokeWidth="2"><title>{`${f.etiqueta}: ${f.valor.toFixed(2)}${f.n ? ` (${f.n})` : ''}`}</title></circle>
              <text x={W - DER + 10} y={y + 5} style={{ fill: color(f.valor), font: '600 14px var(--font-mono)' }}>{f.valor.toFixed(1)}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// número que cuenta hacia el valor nuevo (para las métricas en vivo)
export function Contador({ valor, formato = (n: number) => Math.round(n).toLocaleString('es-BO') }: { valor: number; formato?: (n: number) => string }) {
  const [mostrado, setMostrado] = useState(valor);
  const desde = useRef(valor);
  useEffect(() => {
    const ini = desde.current;
    const t0 = performance.now();
    let raf = 0;
    const paso = (t: number) => {
      const k = Math.min(1, (t - t0) / 700);
      const e = 1 - Math.pow(1 - k, 3);
      setMostrado(ini + (valor - ini) * e);
      if (k < 1) raf = requestAnimationFrame(paso);
      else desde.current = valor;
    };
    raf = requestAnimationFrame(paso);
    return () => { cancelAnimationFrame(raf); desde.current = valor; };
  }, [valor]);
  return <>{formato(mostrado)}</>;
}
