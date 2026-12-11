import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Square, Play, RotateCcw, LogIn, Sparkles, Wallet, ArrowDownToLine, Wrench, CalendarDays } from 'lucide-react';
import { bs } from '../api';
import { CalendarioRango, Chips, COLOR_ESTADO, Contador, IconoTipo, Tarjeta, Vacio, textoEstado, useDatos } from '../ui';
import { Edificio3D, type Hab3D } from '../Edificio3D';
import { abrir } from '../App';

interface Ev { t: string; tipo: string; texto: string; nivel: 'ok' | 'info' | 'aviso' | 'alerta'; id_habitacion?: number; estado?: string; monto?: number; huesped?: string }
interface Rep { dia: string; habitaciones: { id_habitacion: number; numero: string; piso: number; tipo: string; estado: string; huesped: string | null }[]; eventos: Ev[] }

const TONO = { ok: 'var(--color-success)', info: 'var(--color-info)', aviso: 'var(--color-warning)', alerta: 'var(--color-error)' };
const minDe = (t: string) => { const h = Number(t.slice(11, 13)), m = Number(t.slice(14, 16)); return h * 60 + m + Number(t.slice(17, 19) || 0) / 60; };
const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(Math.floor(min % 60)).padStart(2, '0')}`;

// Repetición de un día que ya pasó: solo lectura, nada se escribe en la base
export function Repeticion({ hoy }: { hoy: string }) {
  const dias = useDatos<{ dia: string; eventos: number }[]>('/repeticion/dias');
  const [dia, setDia] = useState<string | null>(null);
  const [verCal, setVerCal] = useState(false);
  useEffect(() => { if (!dia && dias.datos?.length) setDia([...dias.datos].sort((a, b) => b.eventos - a.eventos)[0].dia); }, [dias.datos, dia]);
  const { datos: r } = useDatos<Rep>(dia ? `/repeticion?dia=${dia}` : null);
  const [min, setMin] = useState(0);
  const [corriendo, setCorriendo] = useState(false);
  const [dur, setDur] = useState(2);
  const ult = useRef(0);
  useEffect(() => { setMin(0); setCorriendo(false); }, [dia]);
  // avanza 8 veces por segundo (no en cada cuadro): suficiente para ver el día y liviano para la laptop
  useEffect(() => {
    if (!corriendo) return;
    ult.current = performance.now();
    const id = setInterval(() => {
      const t = performance.now();
      const dt = (t - ult.current) / 1000;
      ult.current = t;
      setMin((m) => { const n = m + dt * (1440 / (dur * 60)); if (n >= 1440) { setCorriendo(false); return 1440; } return n; });
    }, 125);
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setCorriendo(false); };
    window.addEventListener('keydown', tecla);
    return () => { clearInterval(id); window.removeEventListener('keydown', tecla); };
  }, [corriendo, dur]);

  // estado del hotel en el minuto actual
  const vista = useMemo(() => {
    if (!r) return null;
    const estado = new Map(r.habitaciones.map((h) => [h.id_habitacion, h.estado]));
    const huesped = new Map(r.habitaciones.map((h) => [h.id_habitacion, h.huesped]));
    const reciente = new Map<number, string>();
    const c = { pagos: 0, reembolsos: 0, recargas: 0, retiros: 0, ingresos: 0, salidas: 0, limpiezas: 0, mant: 0 };
    const pasados: Ev[] = [];
    for (const e of r.eventos) {
      const m = minDe(e.t);
      if (m > min) break;
      pasados.push(e);
      if (e.tipo === 'ESTADO' && e.id_habitacion) {
        estado.set(e.id_habitacion, e.estado!);
        if (e.estado === 'DISPONIBLE' && e.texto.includes('limpieza')) c.limpiezas++;
        if (e.estado === 'MANTENIMIENTO') c.mant++;
      }
      if (e.tipo === 'INGRESO' && e.id_habitacion) { huesped.set(e.id_habitacion, e.huesped ?? null); c.ingresos++; }
      if (e.tipo === 'SALIDA' && e.id_habitacion) { huesped.set(e.id_habitacion, null); c.salidas++; }
      if (e.tipo === 'PAGO') c.pagos += e.monto ?? 0;
      if (e.tipo === 'REEMBOLSO') c.reembolsos += -(e.monto ?? 0);
      if (e.tipo === 'RECARGA') c.recargas += e.monto ?? 0;
      if (e.tipo === 'RETIRO') c.retiros += -(e.monto ?? 0);
      if (e.id_habitacion && min - m < 45) reciente.set(e.id_habitacion, e.tipo);
    }
    return { estado, huesped, reciente, c, pasados };
  }, [r, min]);

  const modelo: Hab3D[] = (r?.habitaciones ?? []).map((h) => {
    const e = vista?.estado.get(h.id_habitacion) ?? h.estado;
    const g = vista?.huesped.get(h.id_habitacion);
    return { id: h.id_habitacion, numero: h.numero, piso: h.piso, activa: true, color: COLOR_ESTADO[e], pulso: vista?.reciente.has(h.id_habitacion),
      texto: ` ${textoEstado(e).toLowerCase()}${g ? ' · ' + g : ''}` };
  });
  const etiquetaDia = (d: string) => {
    const f = new Date(d + 'T12:00:00');
    const dif = Math.round((new Date(hoy + 'T12:00:00').getTime() - f.getTime()) / 86400000);
    return dif === 0 ? 'Hoy' : dif === 1 ? 'Ayer' : f.toLocaleDateString('es-BO', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '');
  };
  const c = vista?.c;

  return (
    <>
      <Tarjeta kicker="Solo lectura · reconstruido de hotel_db y MongoDB" titulo="Repetir un día"
        acciones={<button className="boton chico" onClick={() => setVerCal(!verCal)}><CalendarDays size={14} /> Otro día</button>}>
        <div className="pila" style={{ gap: 12 }}>
          <Chips etiqueta="Día" valor={dia} cambiar={setDia} opciones={(dias.datos ?? []).slice(0, 10).map((d) => [d.dia, <span key={d.dia}>{etiquetaDia(d.dia)} <small className="faint mono">{d.eventos}</small></span>])} />
          {verCal && <CalendarioRango unico meses={2} min="2026-05-01" desde={dia} hasta={dia} cambiar={(a) => { if (a) { setDia(a); setVerCal(false); } }} />}
          <div className="fila" style={{ gap: 16 }}>
            <button className={`boton grande ${corriendo ? 'peligro' : 'primario'}`} disabled={!r} onClick={() => { if (min >= 1440) setMin(0); setCorriendo(!corriendo); }}>
              {corriendo ? <><Square size={18} /> Detener</> : <><Play size={18} /> {min > 0 && min < 1440 ? 'Seguir' : 'Reproducir'}</>}
            </button>
            <button className="boton fantasma icono" aria-label="Volver al inicio del día" onClick={() => { setMin(0); setCorriendo(false); }}><RotateCcw size={18} /></button>
            <span className="mono" style={{ fontSize: 40, fontWeight: 600, color: 'var(--color-accent-strong)', minWidth: 120 }}>{hhmm(Math.min(min, 1439.9))}</span>
            <Chips etiqueta="Duración" valor={dur} cambiar={setDur} opciones={[[1, 'el día en 1 min'], [2, 'en 2 min'], [5, 'en 5 min']]} />
          </div>
          {r && <LineaDia eventos={r.eventos} min={min} cambiar={(m) => { setMin(m); setCorriendo(false); }} />}
        </div>
      </Tarjeta>

      {corriendo && (
        <div className="barra-sim" data-fase="corriendo" role="status">
          <i /><span><b>Repitiendo {dia && etiquetaDia(dia).toLowerCase()}</b> <span className="mono">{hhmm(Math.min(min, 1439.9))}</span></span>
          <button className="boton peligro chico" onClick={() => setCorriendo(false)}><Square size={14} /> Detener <kbd>Esc</kbd></button>
        </div>
      )}
      {r && vista && c && (
        <>
          <div className="rejilla" style={{ gridTemplateColumns: 'repeat(6, minmax(0, 1fr))' }}>
            <MiniDato icono={<Wallet size={16} />} etq="Ventas netas" valor={<Contador valor={c.pagos - c.reembolsos} formato={(n) => bs(Math.round(n))} />} c="var(--color-success)" />
            <MiniDato icono={<Wallet size={16} />} etq="Recargas" valor={<Contador valor={c.recargas} formato={(n) => bs(Math.round(n))} />} c="var(--color-info)" />
            <MiniDato icono={<ArrowDownToLine size={16} />} etq="Retiros y reembolsos" valor={<Contador valor={c.retiros + c.reembolsos} formato={(n) => bs(Math.round(n))} />} c="var(--color-warning)" />
            <MiniDato icono={<LogIn size={16} />} etq="Ingresos · salidas" valor={<><Contador valor={c.ingresos} /> · <Contador valor={c.salidas} /></>} c="var(--color-info)" />
            <MiniDato icono={<Sparkles size={16} />} etq="Limpiezas listas" valor={<Contador valor={c.limpiezas} />} c="var(--color-success)" />
            <MiniDato icono={<Wrench size={16} />} etq="A mantenimiento" valor={<Contador valor={c.mant} />} c="var(--color-warning)" />
          </div>
          <div className="rejilla" style={{ gridTemplateColumns: 'minmax(0, 1.6fr) minmax(0, 1fr)', alignItems: 'start' }}>
            <div className="pila">
              <Edificio3D habitaciones={modelo} onElegir={(id) => abrir({ tipo: 'habitacion', id })} alto={520} />
              <div className="rejilla r-auto" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
                {r.habitaciones.map((h) => {
                  const e = vista.estado.get(h.id_habitacion) ?? h.estado;
                  const g = vista.huesped.get(h.id_habitacion);
                  return (
                    <div key={h.id_habitacion} className="hab" data-estado={e} style={{ minHeight: 84, transform: vista.reciente.has(h.id_habitacion) ? 'translateY(-3px)' : undefined, boxShadow: vista.reciente.has(h.id_habitacion) ? '0 0 0 1px var(--c), 0 10px 24px rgba(0,0,0,.35)' : undefined }}>
                      <span className="n" style={{ fontSize: 20 }}><IconoTipo tipo={h.tipo} tam={14} /> {h.numero}</span>
                      <span className="e">{textoEstado(e)}</span>
                      <span className="q">{g ?? ' '}</span>
                    </div>
                  );
                })}
              </div>
            </div>
            <Tarjeta kicker={`${vista.pasados.length} de ${r.eventos.length} eventos`} titulo="Lo que va pasando">
              {r.eventos.length === 0 ? <Vacio texto="Ese día no tiene movimientos registrados." /> : (
                <div className="feed" style={{ maxHeight: 640 }}>
                  {[...vista.pasados].reverse().map((e, i) => (
                    <div key={vista.pasados.length - i} className="feed-item" style={{ '--c': TONO[e.nivel], gridTemplateColumns: '10px 44px 1fr auto' } as CSSProperties}>
                      <i /><span className="mono faint">{e.t.slice(11, 16)}</span><span>{e.texto}</span>
                      {e.monto != null && <span className="m" style={{ color: e.monto < 0 ? 'var(--color-warning)' : 'var(--color-success)' }}>{e.monto < 0 ? '−' : '+'}{bs(Math.abs(e.monto))}</span>}
                    </div>
                  ))}
                  {vista.pasados.length === 0 && <Vacio texto={corriendo ? 'Madrugada tranquila: todavía no pasó nada.' : 'Dale a reproducir: el día empieza a las 00:00.'} />}
                </div>
              )}
            </Tarjeta>
          </div>
        </>
      )}
    </>
  );
}

function MiniDato({ icono, etq, valor, c }: { icono: React.ReactNode; etq: string; valor: React.ReactNode; c: string }) {
  return (
    <div className="tarjeta dato" style={{ padding: '14px 16px', gap: 6 }}>
      <span className="etq" style={{ display: 'flex', gap: 6, alignItems: 'center', color: c }}>{icono} {etq}</span>
      <span className="val" style={{ fontSize: 22, color: c }}>{valor}</span>
    </div>
  );
}

// tira del día: 24 h con una marca por evento; se puede arrastrar
function LineaDia({ eventos, min, cambiar }: { eventos: Ev[]; min: number; cambiar: (m: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const mover = (x: number) => { const r = ref.current!.getBoundingClientRect(); cambiar(Math.max(0, Math.min(1440, ((x - r.left) / r.width) * 1440))); };
  return (
    <div ref={ref} style={{ position: 'relative', height: 58, cursor: 'pointer', userSelect: 'none' }}
      onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); mover(e.clientX); }}
      onPointerMove={(e) => { if (e.buttons) mover(e.clientX); }}
      role="slider" aria-label="Hora del día" aria-valuemin={0} aria-valuemax={1440} aria-valuenow={Math.round(min)} tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'ArrowRight') cambiar(Math.min(1440, min + 15)); if (e.key === 'ArrowLeft') cambiar(Math.max(0, min - 15)); }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 10, height: 26, borderRadius: 8, background: 'var(--color-bg-surface)', border: '1px solid var(--color-border)', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${(min / 1440) * 100}%`, background: 'var(--color-glow-soft)' }} />
        {[14, 12].map((h) => <div key={h} style={{ position: 'absolute', left: `${(h / 24) * 100}%`, top: 0, bottom: 0, width: 1, background: 'var(--color-accent)', opacity: 0.5 }} />)}
        {eventos.map((e, i) => (
          <div key={i} title={`${e.t.slice(11, 16)} ${e.texto}`} style={{ position: 'absolute', left: `${(minDe(e.t) / 1440) * 100}%`, top: 4, bottom: 4, width: 2, borderRadius: 1, background: TONO[e.nivel], opacity: minDe(e.t) <= min ? 1 : 0.35 }} />
        ))}
      </div>
      <div style={{ position: 'absolute', left: `calc(${(min / 1440) * 100}% - 1px)`, top: 4, height: 38, width: 3, borderRadius: 2, background: 'var(--color-info)', boxShadow: '0 0 10px var(--color-info)' }} />
      {[0, 3, 6, 9, 12, 14, 15, 18, 21, 24].map((h) => (
        <span key={h} className="mono" style={{ position: 'absolute', left: `${(h / 24) * 100}%`, top: 40, transform: 'translateX(-50%)', fontSize: 10.5, color: [12, 14].includes(h) ? 'var(--color-accent)' : 'var(--color-text-tertiary)' }}>{String(h).padStart(2, '0')}</span>
      ))}
    </div>
  );
}

