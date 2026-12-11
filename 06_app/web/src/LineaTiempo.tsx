import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock, ZoomIn, ZoomOut } from 'lucide-react';
import { sumarDias } from './api';
import { COLOR_ESTADO, IconoTipo, Pestanas, textoEstado, useDatos } from './ui';

interface Cal {
  desde: string; hasta: string; ahora: string; hoy: string;
  habitaciones: { id_habitacion: number; numero: string; piso: number; estado: string; tipo: string; capacidad: number }[];
  reservas: { id_reserva: number; id_habitacion: number; fecha_llegada: string; fecha_salida: string; estado: string; cantidad_personas: number; total: number; huesped: string; ingreso: string | null; salida: string | null }[];
  tramos: { id_habitacion: number; estado: string; inicio: string; fin: string | null }[];
  mantenimientos: { id_mantenimiento: number; id_habitacion: number; fecha_inicio: string; fecha_fin: string; tipo: string; observacion: string | null }[];
  tareas?: { id_tarea: number; id_habitacion: number; tipo: string; empleado: string; descripcion: string | null; fecha_asignacion: string; fecha_limite: string; fecha_fin: string | null; minutos_plazo: number; situacion: string }[];
}

const HORA = 3600000;
const NIVELES = { mes: 2.4, semana: 7.5, dia: 46 } as const;
type Nivel = keyof typeof NIVELES;
const t = (s: string) => new Date(s.length === 10 ? s + 'T00:00:00' : s).getTime();
const hm = (ms: number) => new Date(ms).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false });
const dur = (ms: number) => { const m = Math.round(ms / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? (m % 60) + ' min' : ''}`; };

export function LineaTiempo({ hoy, alElegirReserva, alElegirHabitacion }: { hoy: string; alElegirReserva: (id: number) => void; alElegirHabitacion: (id: number) => void }) {
  const [desde, setDesde] = useState(sumarDias(hoy, -6));
  const [pxh, setPxh] = useState<number>(NIVELES.mes);
  const dias = 35;
  const { datos: c } = useDatos<Cal>(`/personal/calendario?desde=${desde}&dias=${dias}`, { vivo: true });
  const scroll = useRef<HTMLDivElement>(null);
  const centrado = useRef(false);
  const T0 = t(desde);
  const x = (ms: number) => ((ms - T0) / HORA) * pxh;
  const anchoDia = 24 * pxh;
  const total = dias * anchoDia;
  const nivel: Nivel | null = (Object.entries(NIVELES).find(([, v]) => v === pxh)?.[0] as Nivel) ?? null;

  // centrar en "ahora" al abrir y al cambiar de zoom
  const irA = (ms: number, k = 0.3) => {
    const el = scroll.current;
    if (el) el.scrollLeft = Math.max(0, x(ms) - (el.clientWidth - 150) * k);
  };
  useEffect(() => {
    if (c && !centrado.current) { centrado.current = true; requestAnimationFrame(() => irA(t(c.ahora))); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c]);
  const zoom = (nuevo: number, anclaMs?: number) => {
    const el = scroll.current;
    const centro = anclaMs ?? (el ? T0 + ((el.scrollLeft + (el.clientWidth - 150) / 2) / pxh) * HORA : t(hoy));
    setPxh(nuevo);
    requestAnimationFrame(() => { const e = scroll.current; if (e) e.scrollLeft = Math.max(0, ((centro - T0) / HORA) * nuevo - (e.clientWidth - 150) / 2); });
  };
  // ctrl + rueda = zoom
  useEffect(() => {
    const el = scroll.current;
    if (!el) return;
    const rueda = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const ms = T0 + ((el.scrollLeft + e.clientX - r.left - 150) / pxh) * HORA;
      const n = Math.min(80, Math.max(1.6, pxh * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
      setPxh(n);
      requestAnimationFrame(() => { el.scrollLeft = ((ms - T0) / HORA) * n - (e.clientX - r.left - 150); });
    };
    el.addEventListener('wheel', rueda, { passive: false });
    return () => el.removeEventListener('wheel', rueda);
  }, [pxh, T0]);

  const diasLista = useMemo(() => Array.from({ length: dias }, (_, i) => sumarDias(desde, i)), [desde]);
  const pasoHoras = pxh >= 30 ? 1 : pxh >= 10 ? 3 : pxh >= 6 ? 6 : 0;
  const ahora = c ? t(c.ahora) : Date.now();

  return (
    <div className="pila" style={{ gap: 12 }}>
      <div className="fila">
        <Pestanas etiqueta="Escala" valor={nivel ?? ('x' as Nivel)} cambiar={(v) => zoom(NIVELES[v])} opciones={[['mes', <><CalendarDays size={15} /> Mes</>], ['semana', 'Semana'], ['dia', <><Clock size={15} /> Día por horas</>]]} />
        <div className="fila" style={{ gap: 4 }}>
          <button className="boton chico fantasma icono" aria-label="Alejar" onClick={() => zoom(Math.max(1.6, pxh / 1.5))}><ZoomOut size={16} /></button>
          <button className="boton chico fantasma icono" aria-label="Acercar" onClick={() => zoom(Math.min(80, pxh * 1.5))}><ZoomIn size={16} /></button>
        </div>
        <div className="fila" style={{ gap: 4, marginLeft: 'auto' }}>
          <button className="boton chico fantasma icono" aria-label="Antes" onClick={() => { centrado.current = true; setDesde(sumarDias(desde, -14)); }}><ChevronLeft size={16} /></button>
          <button className="boton chico" onClick={() => { if (c) { if (t(c.hoy) < T0 || t(c.hoy) > T0 + (dias - 7) * 24 * HORA) { centrado.current = false; setDesde(sumarDias(c.hoy, -6)); } else irA(ahora); } }}>Ahora</button>
          <button className="boton chico fantasma icono" aria-label="Después" onClick={() => { centrado.current = true; setDesde(sumarDias(desde, 14)); }}><ChevronRight size={16} /></button>
        </div>
      </div>
      <div className="leyenda">
        <span><i style={{ '--c': 'var(--color-info)' } as CSSProperties} />En casa</span>
        <span><i style={{ '--c': 'var(--color-info)', opacity: 0.5 } as CSSProperties} />Reservada (rayado)</span>
        <span><i style={{ '--c': 'var(--color-success)' } as CSSProperties} />Terminada</span>
        <span><i style={{ '--c': 'var(--color-warning)' } as CSSProperties} />Limpieza · mantenimiento · no se presentó</span>
        <span><i style={{ '--c': 'var(--color-error)' } as CSSProperties} />Fuera de servicio</span>
        <span className="faint">Ctrl + rueda para acercar · clic en un día para verlo por horas</span>
      </div>
      <div className="linea">
        <div className="linea-scroll" ref={scroll}>
          <div className="linea-tabla" style={{ width: total + 150 }}>
            <div className="linea-cab">
              <div className="linea-esquina">HABITACIÓN</div>
              <div style={{ position: 'relative', width: total }}>
                <div style={{ display: 'flex' }}>
                  {diasLista.map((d) => {
                    const f = new Date(d + 'T12:00:00');
                    const finde = f.getDay() === 0 || f.getDay() === 6;
                    return (
                      <button key={d} className={`linea-dia ${finde ? 'finde' : ''} ${c && d === c.hoy ? 'hoy' : ''}`} style={{ width: anchoDia, height: pasoHoras ? 40 : 54 }}
                        onClick={() => zoom(NIVELES.dia, t(d) + 12 * HORA)} title="Ver por horas">
                        <b style={pxh >= 6 ? { fontSize: 15 } : undefined}>{f.getDate()}</b>
                        <span>{pxh >= 6 ? f.toLocaleDateString('es-BO', { weekday: 'long', month: 'short' }).replace('.', '') : f.toLocaleDateString('es-BO', { month: 'short' }).replace('.', '')}</span>
                      </button>
                    );
                  })}
                </div>
                {pasoHoras > 0 && (
                  <div style={{ display: 'flex', height: 22, borderTop: '1px solid var(--color-divider)' }}>
                    {diasLista.flatMap((d) => Array.from({ length: 24 / pasoHoras }, (_, i) => (
                      <div key={d + i} className={`linea-hora ${[12, 14].includes(i * pasoHoras) ? 'clave' : ''}`} style={{ width: pasoHoras * pxh, height: 22, paddingBottom: 3 }}>
                        {String(i * pasoHoras).padStart(2, '0')}{pxh >= 30 ? ':00' : ''}
                      </div>
                    )))}
                  </div>
                )}
              </div>
            </div>
            {c?.habitaciones.map((h) => (
              <div key={h.id_habitacion} className="linea-fila">
                <button className="linea-hab" style={{ '--c': COLOR_ESTADO[h.estado] } as CSSProperties} onClick={() => alElegirHabitacion(h.id_habitacion)} title={textoEstado(h.estado)}>
                  <IconoTipo tipo={h.tipo} />
                  <span><b>{h.numero}</b><small>{h.tipo}</small></span>
                  <span className="est" />
                </button>
                <div className="linea-carril" style={{ width: total, backgroundSize: `${anchoDia}px 100%`, backgroundImage: `linear-gradient(90deg, var(--color-divider) 1px, transparent 1px)` }}>
                  {c.mantenimientos.filter((m) => m.id_habitacion === h.id_habitacion).map((m) => {
                    const a = Math.max(0, x(t(m.fecha_inicio))), b = Math.min(total, x(t(m.fecha_fin) + 24 * HORA));
                    return b > a && <div key={'m' + m.id_mantenimiento} className="bloque mant" style={{ left: a, width: b - a }} title={`${m.tipo.toLowerCase()} · ${m.fecha_inicio} → ${m.fecha_fin}${m.observacion ? ' · ' + m.observacion : ''}`}>{b - a > 60 && m.tipo.toLowerCase()}</div>;
                  })}
                  {c.tramos.filter((s) => s.id_habitacion === h.id_habitacion && s.estado !== 'MANTENIMIENTO').map((s, i) => {
                    const ini = t(s.inicio), fin = s.fin ? t(s.fin) : ahora;
                    const a = Math.max(0, x(ini)), b = Math.min(total, Math.max(x(fin), x(ini) + 3));
                    if (b <= 0 || a >= total) return null;
                    const limpieza = s.estado === 'EN_LIMPIEZA';
                    return <div key={'t' + i} className={`bloque ${limpieza ? 'limpieza chico' : 'fuera'}`} style={{ left: a, width: b - a }}
                      title={`${textoEstado(s.estado)} · ${hm(ini)} → ${s.fin ? hm(fin) : 'ahora'} (${dur(fin - ini)})`}>{b - a > 70 && (limpieza ? `limpieza ${dur(fin - ini)}` : 'fuera de servicio')}</div>;
                  })}
                  {(c.tareas ?? []).filter((k) => k.id_habitacion === h.id_habitacion).map((k) => {
                    // tarea del personal: línea fina de la asignación al cierre y una marca en el plazo
                    const ini = t(k.fecha_asignacion), fin = k.fecha_fin ? t(k.fecha_fin) : ahora, lim = t(k.fecha_limite);
                    const a = Math.max(0, x(ini)), b = Math.min(total, Math.max(x(fin), x(ini) + 3));
                    if (b <= 0 || a >= total) return null;
                    const tono = k.situacion === 'A_TIEMPO' || k.situacion === 'EN_PLAZO' ? 'var(--color-success)' : k.situacion === 'POR_VENCER' || k.situacion === 'CON_RETRASO' ? 'var(--color-warning)' : 'var(--color-error)';
                    return <div key={'k' + k.id_tarea} className="bloque tarea" style={{ left: a, width: b - a, '--c': tono } as CSSProperties}
                      title={`${k.tipo.toLowerCase()} · ${k.empleado} · ${hm(ini)} → ${k.fecha_fin ? hm(fin) : 'en curso'} · plazo ${k.minutos_plazo} min (vence ${hm(lim)})${k.descripcion ? ' · ' + k.descripcion : ''}`}>
                      {x(lim) > a && x(lim) < total && <i className="plazo" style={{ left: x(lim) - a }} />}
                    </div>;
                  })}
                  {c.reservas.filter((r) => r.id_habitacion === h.id_habitacion).map((r) => {
                    const plan0 = t(r.fecha_llegada) + 14 * HORA, plan1 = t(r.fecha_salida) + 12 * HORA;
                    const ini = r.ingreso ? t(r.ingreso) : plan0;
                    const fin = r.salida ? t(r.salida) : r.estado === 'EN_CURSO' ? Math.max(plan1, ahora) : plan1;
                    const a = x(ini), b = x(fin);
                    if (b <= 0 || a >= total) return null;
                    const cls = r.estado === 'CONFIRMADA' ? 'confirmada' : r.estado === 'FINALIZADA' ? 'fin' : r.estado === 'NO_PRESENTADA' ? 'no-show' : '';
                    const tarde = r.estado === 'EN_CURSO' && !r.salida && ahora > plan1;
                    return (
                      <button key={r.id_reserva} className={`bloque ${cls}`} style={{ left: a, width: Math.max(8, b - a), '--c': tarde ? 'var(--color-warning)' : 'var(--color-info)' } as CSSProperties}
                        onClick={() => alElegirReserva(r.id_reserva)}
                        title={`#${r.id_reserva} · ${r.huesped} · ${textoEstado(r.estado)}\nLlegada ${r.fecha_llegada} ${r.ingreso ? '· ingresó ' + hm(t(r.ingreso)) : '14:00'}\nSalida ${r.fecha_salida} ${r.salida ? '· salió ' + hm(t(r.salida)) : '12:00'}`}>
                        {r.ingreso && Math.abs(t(r.ingreso) - plan0) > 20 * 60000 && pxh >= 6 && <span className="marca-real" style={{ left: x(plan0) - a }} title="Hora prevista 14:00" />}
                        {b - a > 50 && <span className="tx">{r.huesped.split(' ').slice(0, 2).join(' ')}{b - a > 150 && <span className="faint mono" style={{ fontSize: 11 }}>#{r.id_reserva}{pxh >= 6 && r.ingreso ? ` · ${hm(t(r.ingreso))}` : ''}</span>}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            {c && x(ahora) > 0 && x(ahora) < total && <div className="ahora-linea" data-hora={hm(ahora)} style={{ left: 150 + x(ahora) }} />}
          </div>
        </div>
      </div>
    </div>
  );
}
