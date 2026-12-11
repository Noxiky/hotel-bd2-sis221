import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ArrowRight, BedDouble, CalendarRange, Compass, Home, MessageSquare, Mountain, Star, Sunrise, Sun, Sunset, MoonStar, Users, Volume2, Wallet, Eye, Sofa } from 'lucide-react';
import { api, bs, fechaCorta, fechaHora, fechaLarga, sumarDias } from '../api';
import { Shell, type Sesion } from '../App';
import { AvisoLinea, CalendarioRango, Campo, Chips, Dato, Estado, Estrellas, EstrellasEntrada, IconoTipo, Modal, Pasos, SelectorFotos, Tarjeta, Vacio, useAccion, useConfirmar, useDatos } from '../ui';
import { Conversaciones, TarjetaResena, type Resena } from './Comun';
import { Edificio3D, type Hab3D } from '../Edificio3D';
import { Interior3D } from '../Interior3D';
import { pintarVista, vistaDe } from '../vista';

export interface Reserva { id_reserva: number; huesped: string; documento: string; fecha_llegada: string; fecha_salida: string; noches: number; cantidad_personas: number; tarifa_aplicada: number; total: number; estado: string; numero: string; piso: number; tipo: string; canal: string; reembolso_pct: number | null; reembolsado: number | null; id_habitacion: number; id_huesped: number }
interface Movimiento { id_movimiento: number; tipo: string; monto: number; fecha_hora: string; detalle: string | null; id_reserva: number | null }
interface Resumen { perfil: { nombres: string; apellidos: string; saldo: number; correo: string; documento: string }; reservas: Reserva[]; movimientos: Movimiento[] }
export interface HabLibre { id_habitacion: number; numero: string; piso: number; id_tipo: number; tipo: string; capacidad: number; tarifa_noche: number; descripcion: string; noches: number; total: number; libre: boolean; cabe: boolean; calificacion: { promedio: number; cantidad: number; silencio: number } | null }

export function PanelHuesped({ sesion, salir }: { sesion: Sesion; salir: () => void }) {
  const r = useDatos<Resumen>('/huesped/resumen', { vivo: true });
  const pend = useDatos<{ id_reserva: number }[]>('/resenas/pendientes', { vivo: true });
  const conv = useDatos<{ no_leidos: { huesped: number } }[]>('/conversaciones', { vivo: true });
  const sinLeer = conv.datos?.reduce((a, c) => a + (c.no_leidos?.huesped ?? 0), 0) ?? 0;
  const recargar = () => { r.recargar(); pend.recargar(); };
  return (
    <Shell sesion={sesion} salir={salir} secciones={[
      { id: 'inicio', etiqueta: 'Inicio', icono: Home, render: () => <Inicio r={r.datos} hoy={sesion.hoy!} /> },
      { id: 'reservar', etiqueta: 'Reservar', icono: CalendarRange, render: () => <Reservar hoy={sesion.hoy!} saldo={r.datos?.perfil.saldo ?? 0} listo={recargar} base="/huesped" /> },
      { id: 'reservas', etiqueta: 'Mis reservas', icono: BedDouble, render: () => <MisReservas reservas={r.datos?.reservas ?? []} cambio={recargar} /> },
      { id: 'billetera', etiqueta: 'Billetera', icono: Wallet, render: () => <Billetera r={r.datos} /> },
      { id: 'resenas', etiqueta: 'Reseñas', icono: Star, contador: pend.datos?.length, render: () => <MisResenas cambio={recargar} /> },
      { id: 'mensajes', etiqueta: 'Mensajes', icono: MessageSquare, contador: sinLeer, render: () => <Conversaciones sesion={sesion} alCambiar={conv.recargar} /> }
    ]} />
  );
}

function Inicio({ r, hoy }: { r: Resumen | null; hoy: string }) {
  if (!r) return null;
  const proxima = [...r.reservas].filter((x) => ['CONFIRMADA', 'EN_CURSO'].includes(x.estado)).sort((a, b) => a.fecha_llegada.localeCompare(b.fecha_llegada))[0];
  const estancias = r.reservas.filter((x) => x.estado === 'FINALIZADA').length;
  const noches = r.reservas.filter((x) => x.estado === 'FINALIZADA').reduce((a, x) => a + x.noches, 0);
  const dias = proxima ? Math.round((new Date(proxima.fecha_llegada).getTime() - new Date(hoy).getTime()) / 86400000) : null;
  const v = proxima ? vistaDe(proxima.numero) : null;
  return (
    <>
      <div className="rejilla r3">
        <Dato etiqueta="Saldo en billetera" valor={bs(r.perfil.saldo)} tono="oro" sub="Recargas y retiros en recepción" />
        <Dato etiqueta="Próxima llegada" valor={proxima ? (dias! <= 0 ? 'Hoy' : `${dias} d`) : '—'} tono={proxima ? 'info' : undefined} sub={proxima ? fechaLarga(proxima.fecha_llegada) : 'Sin reservas vigentes'} />
        <Dato etiqueta="Estancias" valor={estancias} sub={`${noches} noches en el hotel`} />
      </div>
      {proxima && v ? (
        <section className="tarjeta hud" style={{ padding: 0, overflow: 'hidden', display: 'grid', gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, 1fr)' }}>
          <VentanaVista numero={proxima.numero} piso={proxima.piso} hora={19.5} alto={300} />
          <div className="pila" style={{ padding: 28, gap: 14, alignContent: 'center' }}>
            <span className="kicker">{proxima.estado === 'EN_CURSO' ? 'Estadía en curso' : 'Próxima estadía'}</span>
            <h2 className="serif" style={{ fontSize: 34, fontWeight: 600 }}>Habitación {proxima.numero}</h2>
            <span className="muted">{v.titulo} · piso {proxima.piso} · {proxima.tipo.toLowerCase()}</span>
            <div className="rejilla r2" style={{ gap: 12 }}>
              <div className="pila" style={{ gap: 2 }}><span className="faint">Llegada</span><b className="mono">{fechaCorta(proxima.fecha_llegada)} · 14:00</b></div>
              <div className="pila" style={{ gap: 2 }}><span className="faint">Salida</span><b className="mono">{fechaCorta(proxima.fecha_salida)} · 12:00</b></div>
            </div>
            <span className="faint mono">Pagado {bs(proxima.total)}</span>
          </div>
        </section>
      ) : (
        <Tarjeta><Vacio icono={<CalendarRange size={28} />} texto="Sin reservas vigentes. En Reservar eliges fechas y la habitación en el edificio." /></Tarjeta>
      )}
    </>
  );
}

// ---------- vista desde la ventana (2D, nítida) ----------
export function VentanaVista({ numero, piso, hora, alto = 260 }: { numero: string; piso: number; hora: number; alto?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const w = c.clientWidth * Math.min(2, devicePixelRatio), h = alto * Math.min(2, devicePixelRatio);
    c.width = w; c.height = h;
    pintarVista(c.getContext('2d')!, w, h, numero, piso, hora);
  }, [numero, piso, hora, alto]);
  return <canvas ref={ref} style={{ width: '100%', height: alto, display: 'block' }} aria-label={`Vista desde la habitación ${numero}`} />;
}

const HORAS: [number, React.ReactNode][] = [[7.2, <><Sunrise size={14} /> Amanecer</>], [12.5, <><Sun size={14} /> Mediodía</>], [18.4, <><Sunset size={14} /> Atardecer</>], [21.5, <><MoonStar size={14} /> Noche</>]];

// ---------- reservar: fechas -> edificio 3D -> habitación ----------
export function Reservar({ hoy, saldo, listo, base, idHuesped }: { hoy: string; saldo: number; listo: () => void; base: '/huesped' | '/recepcion'; idHuesped?: number }) {
  const [personas, setPersonas] = useState(2);
  const [llegada, setLlegada] = useState<string | null>(null);
  const [salida, setSalida] = useState<string | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [hora, setHora] = useState(18.4);
  const [modo, setModo] = useState<'interior' | 'vista'>('vista');
  const [confirmar, setConfirmar] = useState(false);
  const cal = useDatos<{ fecha: string; libres: number; desde: number }[]>(`${base === '/huesped' ? '/huesped/calendario' : '/recepcion/calendario-disponibilidad'}?desde=${hoy}&dias=90&personas=${personas}`, { vivo: true });
  const info = useMemo(() => Object.fromEntries((cal.datos ?? []).map((d) => [d.fecha, d])), [cal.datos]);
  const listo2 = !!(llegada && salida);
  const habs = useDatos<HabLibre[]>(listo2 ? `${base === '/huesped' ? '/huesped/habitaciones' : '/recepcion/habitaciones-libres'}?llegada=${llegada}&salida=${salida}&personas=${personas}` : null, { vivo: true });
  const elegida = habs.datos?.find((h) => h.id_habitacion === sel) ?? null;
  const { ocupado, ejecutar } = useAccion();
  useEffect(() => { if (elegida && !elegida.libre) setSel(null); }, [elegida]);
  const paso2 = useRef<HTMLDivElement>(null);
  useEffect(() => { if (listo2) setTimeout(() => paso2.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250); }, [listo2]);

  const modelo: Hab3D[] = (habs.datos ?? []).map((h) => {
    const v = vistaDe(h.numero);
    return {
      id: h.id_habitacion, numero: h.numero, piso: h.piso, activa: h.libre,
      color: h.libre ? 'var(--color-success)' : 'var(--color-text-tertiary)',
      texto: h.libre ? `${h.tipo.toLowerCase()} · ${v.titulo.toLowerCase()} · ${bs(h.total)}` : h.cabe ? ' ocupada esas fechas' : ` ${h.tipo.toLowerCase()}: hasta ${h.capacidad} personas`
    };
  });
  const libres = habs.datos?.filter((h) => h.libre) ?? [];
  const reservar = async () => {
    if (!elegida || !llegada || !salida) return;
    const cuerpo = { id_habitacion: elegida.id_habitacion, llegada, salida, personas, ...(idHuesped ? { id_huesped: idHuesped } : {}) };
    const ok = await ejecutar(() => api.post(`${base}/reservas`, cuerpo), `Reserva confirmada: habitación ${elegida.numero}, pagada con la billetera.`);
    if (ok) { setConfirmar(false); setSel(null); setLlegada(null); setSalida(null); listo(); }
  };
  const v = elegida ? vistaDe(elegida.numero) : null;

  return (
    <>
      <Tarjeta hud kicker="Paso 1" titulo={listo2 ? <span className="mono" style={{ fontSize: 22 }}>{fechaLarga(llegada)} → {fechaLarga(salida)}</span> : 'Elige las fechas'}
        acciones={<div className="fila"><span className="faint">Personas</span><Pasos valor={personas} cambiar={(n) => { setPersonas(n); setSel(null); }} min={1} max={4} etiqueta="Personas" /></div>}>
        <CalendarioRango desde={llegada} hasta={salida} min={hoy} info={info} cambiar={(a, b) => { setLlegada(a); setSalida(b); setSel(null); }} />
        {listo2 && <p className="conclusion">{Math.round((new Date(salida!).getTime() - new Date(llegada!).getTime()) / 86400000)} noches · ingreso desde las 14:00, salida hasta las 12:00. <b>{libres.length}</b> habitaciones libres para {personas} persona{personas > 1 ? 's' : ''}.</p>}
      </Tarjeta>

      {listo2 && (
        <div ref={paso2} className="rejilla" style={{ gridTemplateColumns: elegida ? 'minmax(0, 1.05fr) minmax(0, 1fr)' : '1fr', alignItems: 'start', scrollMarginTop: 80 }}>
          <Tarjeta kicker="Paso 2" titulo="Elige tu habitación en el edificio"
            acciones={<div className="leyenda"><span><i style={{ '--c': 'var(--color-success)' } as CSSProperties} />Libre</span><span><i style={{ '--c': 'var(--color-text-tertiary)' } as CSSProperties} />No disponible</span></div>}>
            {habs.datos && <Edificio3D habitaciones={modelo} seleccion={sel} onElegir={(id) => { setSel(id); setModo('vista'); }} alto={elegida ? 560 : 600} />}
            <div className="chips" style={{ marginTop: 14 }} role="radiogroup" aria-label="Habitaciones libres">
              {libres.map((h) => (
                <button key={h.id_habitacion} className="chip" role="radio" aria-checked={sel === h.id_habitacion} onClick={() => setSel(h.id_habitacion)}>
                  <IconoTipo tipo={h.tipo} tam={14} /> <b className="mono">{h.numero}</b> {vistaDe(h.numero).titulo.replace('Vista ', '').replace('a la ', '').replace('al ', '')}
                </button>
              ))}
              {libres.length === 0 && <AvisoLinea tono="aviso">No quedan habitaciones para esas fechas y {personas} personas. Prueba otras fechas en el calendario.</AvisoLinea>}
            </div>
          </Tarjeta>

          {elegida && v && (
            <section className="tarjeta hud" style={{ padding: 0, overflow: 'hidden' }} key={elegida.id_habitacion}>
              <div style={{ position: 'relative' }}>
                {modo === 'vista' ? <VentanaVista numero={elegida.numero} piso={elegida.piso} hora={hora} alto={330} />
                  : <Interior3D numero={elegida.numero} piso={elegida.piso} tipo={elegida.tipo} hora={hora} alto={330} />}
                <div style={{ position: 'absolute', left: 14, top: 14, display: 'flex', gap: 6 }}>
                  <button className="chip" aria-pressed={modo === 'vista'} onClick={() => setModo('vista')} style={{ background: 'var(--color-bg-elevated)' }}><Eye size={14} /> Desde la ventana</button>
                  <button className="chip" aria-pressed={modo === 'interior'} onClick={() => setModo('interior')} style={{ background: 'var(--color-bg-elevated)' }}><Sofa size={14} /> Interior 3D</button>
                </div>
              </div>
              <div className="pila" style={{ padding: 22, gap: 16 }}>
                <Chips etiqueta="Hora del día" valor={hora} cambiar={setHora} opciones={HORAS} />
                <div className="fila" style={{ alignItems: 'baseline' }}>
                  <span className="num-hab">{elegida.numero}</span>
                  <div className="pila" style={{ gap: 2 }}>
                    <b className="serif" style={{ fontSize: 24 }}>{v.titulo}</b>
                    <span className="faint">{elegida.tipo.toLowerCase()} · piso {elegida.piso} · hasta {elegida.capacidad} personas</span>
                  </div>
                </div>
                <p className="muted">{v.detalle} {elegida.descripcion}</p>
                <div className="rejilla r3" style={{ gap: 10 }}>
                  <div className="pila" style={{ gap: 4 }}><span className="faint" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Compass size={14} /> Orientación</span><b>{v.orientacion.toLowerCase()}</b></div>
                  <div className="pila" style={{ gap: 4 }}><span className="faint" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Sun size={14} /> Sol</span><b>{v.sol}</b></div>
                  <div className="pila" style={{ gap: 4 }}><span className="faint" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Volume2 size={14} /> Ruido</span>
                    <b style={{ color: v.ruido === 'alto' ? 'var(--color-warning)' : undefined }}>{v.ruido}</b></div>
                </div>
                {elegida.calificacion && (
                  <div className="fila"><Estrellas valor={elegida.calificacion.promedio} /><span className="mono">{elegida.calificacion.promedio.toFixed(1)}</span>
                    <span className="faint">{elegida.calificacion.cantidad} reseñas · silencio {elegida.calificacion.silencio.toFixed(1)} / 5</span></div>
                )}
                {v.ruido === 'alto' && <AvisoLinea tono="aviso">Da a la avenida: {elegida.calificacion && elegida.calificacion.silencio < 3.8 ? `los huéspedes le dan ${elegida.calificacion.silencio.toFixed(1)} / 5 en silencio` : 'se escucha la calle de noche'}. Si duermes con poco ruido, mira las que dan al Illimani.</AvisoLinea>}
                <div className="fila" style={{ borderTop: '1px solid var(--color-divider)', paddingTop: 16 }}>
                  <div className="pila" style={{ gap: 2 }}>
                    <span className="mono" style={{ fontSize: 28, color: 'var(--color-accent-strong)' }}>{bs(elegida.total)}</span>
                    <span className="faint mono" style={{ fontSize: 12 }}>{bs(elegida.tarifa_noche)} × {elegida.noches} noche{elegida.noches > 1 ? 's' : ''}</span>
                  </div>
                  <button className="boton primario grande" style={{ marginLeft: 'auto' }} onClick={() => setConfirmar(true)}>Reservar la {elegida.numero} <ArrowRight size={18} /></button>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      <Modal abierto={confirmar && !!elegida} cerrar={() => setConfirmar(false)} titulo="Confirmar reserva"
        pie={<><button className="boton fantasma" onClick={() => setConfirmar(false)}>Volver</button>
          <button className="boton primario" disabled={ocupado || !elegida || saldo < elegida.total} onClick={reservar}>Pagar {elegida && bs(elegida.total)}</button></>}>
        {elegida && (
          <>
            <div className="rejilla r2">
              <div className="pila" style={{ gap: 2 }}><span className="faint">Habitación</span><b>{elegida.numero} · {elegida.tipo.toLowerCase()} · {personas} persona{personas > 1 ? 's' : ''}</b></div>
              <div className="pila" style={{ gap: 2 }}><span className="faint">Fechas</span><b className="mono">{fechaCorta(llegada)} → {fechaCorta(salida)}</b></div>
              <div className="pila" style={{ gap: 2 }}><span className="faint">Saldo actual</span><b className="mono">{bs(saldo)}</b></div>
              <div className="pila" style={{ gap: 2 }}><span className="faint">Saldo después</span><b className="mono" style={{ color: saldo < elegida.total ? 'var(--color-error)' : 'var(--color-success)' }}>{bs(saldo - elegida.total)}</b></div>
            </div>
            {saldo < elegida.total
              ? <AvisoLinea tono="error">Saldo insuficiente (RN-09). {idHuesped ? 'Recarga la billetera del huésped primero.' : 'Recarga la billetera en recepción.'}</AvisoLinea>
              : <AvisoLinea tono="info">sp_reservar_habitacion: valida que la {elegida.numero} siga libre, cobra con la billetera y la deja asignada. Cancelación: 100 % hasta 48 h antes, 50 % después.</AvisoLinea>}
          </>
        )}
      </Modal>
    </>
  );
}

function MisReservas({ reservas, cambio }: { reservas: Reserva[]; cambio: () => void }) {
  const { ejecutar } = useAccion();
  const { confirmar, nodo } = useConfirmar();
  if (!reservas.length) return <Tarjeta><Vacio icono={<BedDouble size={28} />} texto="Todavía no tienes reservas." /></Tarjeta>;
  return (
    <Tarjeta>
      <div className="desplazable">
        <table className="tabla">
          <thead><tr><th>#</th><th>Habitación</th><th>Llegada</th><th>Salida</th><th className="d">Noches</th><th className="d">Total</th><th>Estado</th><th /></tr></thead>
          <tbody>
            {reservas.map((x) => (
              <tr key={x.id_reserva}>
                <td className="mono faint">{x.id_reserva}</td>
                <td><span className="fila" style={{ gap: 8 }}><IconoTipo tipo={x.tipo} /><b className="mono">{x.numero}</b><span className="faint">{x.tipo.toLowerCase()} · {vistaDe(x.numero).titulo.toLowerCase()}</span></span></td>
                <td className="mono">{fechaCorta(x.fecha_llegada)}</td>
                <td className="mono">{fechaCorta(x.fecha_salida)}</td>
                <td className="mono d">{x.noches}</td>
                <td className="mono d">{bs(x.total)}{x.reembolsado ? <div className="ok" style={{ fontSize: 11 }}>reembolso {bs(x.reembolsado)}</div> : null}</td>
                <td><Estado valor={x.estado} /></td>
                <td className="d">
                  {x.estado === 'CONFIRMADA' && (
                    <button className="boton chico peligro" onClick={() => confirmar('Cancelar reserva',
                      <>Se reembolsa el <b>{Math.round((x.reembolso_pct ?? 0) * 100)} %</b>: {bs(x.total * (x.reembolso_pct ?? 0))} vuelven a tu billetera.</>,
                      'Cancelar reserva', () => ejecutar(() => api.post(`/huesped/reservas/${x.id_reserva}/cancelar`), 'Reserva cancelada.').then(cambio), true)}>Cancelar</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {nodo}
    </Tarjeta>
  );
}

function Billetera({ r }: { r: Resumen | null }) {
  if (!r) return null;
  const signo = (t: string) => (t === 'RECARGA' || t === 'REEMBOLSO' ? '+' : '−');
  return (
    <div className="rejilla" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 2fr)' }}>
      <Tarjeta hud kicker="Billetera interna" titulo={<span className="mono" style={{ fontSize: 36, color: 'var(--color-accent-strong)' }}>{bs(r.perfil.saldo)}</span>}>
        <p className="muted">Recargas y retiros: en recepción.</p>
      </Tarjeta>
      <Tarjeta titulo="Movimientos">
        {r.movimientos.length === 0 ? <Vacio texto="Sin movimientos." /> : (
          <table className="tabla"><tbody>
            {r.movimientos.map((m) => (
              <tr key={m.id_movimiento}>
                <td><Estado valor={m.tipo} /></td>
                <td className="faint">{m.detalle ?? (m.id_reserva ? `Reserva #${m.id_reserva}` : '')}</td>
                <td className="mono faint">{fechaHora(m.fecha_hora)}</td>
                <td className="mono d" style={{ color: signo(m.tipo) === '+' ? 'var(--color-success)' : undefined }}>{signo(m.tipo)} {bs(m.monto)}</td>
              </tr>
            ))}
          </tbody></table>
        )}
      </Tarjeta>
    </div>
  );
}

const ASPECTOS: [string, string][] = [['limpieza', 'Limpieza'], ['atencion', 'Atención'], ['comodidad', 'Comodidad'], ['silencio', 'Silencio'], ['desayuno', 'Desayuno']];
const SUGERIDAS = ['limpieza', 'cama', 'desayuno', 'atencion', 'ubicacion', 'vista', 'precio', 'ruido', 'wifi', 'ducha', 'calefaccion', 'espera'];

function MisResenas({ cambio }: { cambio: () => void }) {
  const pend = useDatos<{ id_reserva: number; fecha_llegada: string; fecha_salida: string; noches: number; numero: string; tipo: string }[]>('/resenas/pendientes');
  const mias = useDatos<Resena[]>('/resenas?mias=1');
  const [sel, setSel] = useState<number | null>(null);
  const [cal, setCal] = useState(0);
  const [asp, setAsp] = useState<Record<string, number>>({});
  const [etq, setEtq] = useState<string[]>([]);
  const [com, setCom] = useState('');
  const [fotos, setFotos] = useState<File[]>([]);
  const { ocupado, ejecutar } = useAccion();
  const actual = useMemo(() => pend.datos?.find((p) => p.id_reserva === sel), [pend.datos, sel]);
  const enviar = async () => {
    const fd = new FormData();
    fd.append('id_reserva', String(sel));
    fd.append('calificacion', String(cal));
    fd.append('comentario', com);
    fd.append('aspectos', JSON.stringify(asp));
    fd.append('etiquetas', JSON.stringify(etq));
    fotos.forEach((f) => fd.append('fotos', f));
    const ok = await ejecutar(() => api.post('/resenas', fd), 'Reseña publicada.');
    if (ok) { setSel(null); setCal(0); setAsp({}); setEtq([]); setCom(''); setFotos([]); pend.recargar(); mias.recargar(); cambio(); }
  };
  return (
    <>
      {!!pend.datos?.length && (
        <Tarjeta kicker="Estadías finalizadas" titulo="Pendientes de reseña">
          <div className="rejilla r-auto">
            {pend.datos.map((p) => (
              <button key={p.id_reserva} className="opcion" onClick={() => setSel(p.id_reserva)}>
                <span className="kicker">{p.tipo}</span>
                <b className="mono">{fechaCorta(p.fecha_llegada)} → {fechaCorta(p.fecha_salida)}</b>
                <span>Habitación {p.numero} · {p.noches} noche{p.noches > 1 ? 's' : ''}</span>
              </button>
            ))}
          </div>
        </Tarjeta>
      )}
      <Tarjeta titulo="Mis reseñas">
        {mias.datos?.length === 0 ? <Vacio icono={<Star size={28} />} texto="Aún no publicaste reseñas." /> : (
          <div className="rejilla r2">{mias.datos?.map((r) => <TarjetaResena key={r._id} r={r} />)}</div>
        )}
      </Tarjeta>
      <Modal abierto={!!sel} cerrar={() => setSel(null)} titulo="Reseña de la estadía" ancho
        pie={<><button className="boton fantasma" onClick={() => setSel(null)}>Cancelar</button><button className="boton primario" disabled={ocupado || !cal} onClick={enviar}>Publicar</button></>}>
        {actual && <span className="faint mono">Habitación {actual.numero} · {fechaCorta(actual.fecha_llegada)} → {fechaCorta(actual.fecha_salida)}</span>}
        <Campo como="div" etiqueta="Calificación general"><EstrellasEntrada valor={cal} cambiar={setCal} etiqueta="Calificación general" /></Campo>
        <div className="rejilla r3">
          {ASPECTOS.map(([k, t]) => <Campo como="div" key={k} etiqueta={t}><EstrellasEntrada valor={asp[k] ?? 0} cambiar={(n) => setAsp({ ...asp, [k]: n })} etiqueta={t} /></Campo>)}
        </div>
        <Campo como="div" etiqueta="Etiquetas">
          <div className="chips">
            {SUGERIDAS.map((e) => <button key={e} type="button" className="chip" aria-pressed={etq.includes(e)} onClick={() => setEtq(etq.includes(e) ? etq.filter((x) => x !== e) : etq.length < 8 ? [...etq, e] : etq)}>#{e}</button>)}
          </div>
        </Campo>
        <Campo etiqueta="Comentario"><textarea className="entrada" maxLength={1500} value={com} onChange={(e) => setCom(e.target.value)} /></Campo>
        <Campo como="div" etiqueta="Fotos" ayuda="Hasta 4."><SelectorFotos fotos={fotos} cambiar={setFotos} /></Campo>
      </Modal>
    </>
  );
}

