import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { MessageSquare, Send, Plus, Wrench, Star as StarIcon, Ban, CheckCheck, Hammer, AlertTriangle } from 'lucide-react';
import { api, fechaCorta, fechaHora } from '../api';
import { abrir, type Destino, type Sesion } from '../App';
import { AvisoLinea, CalendarioRango, Cajon, Campo, Chips, Estado, Estrellas, Fotos, IconoTipo, Modal, Opciones, Pestanas, SelectorFotos, Tarjeta, Vacio, useAccion, useConfirmar, useDatos } from '../ui';

// ================= conversaciones =================
interface Mensaje { autor: { id_usuario: number; nombre: string; rol: string }; texto: string; fecha: string }
interface Conversacion { _id: string; id_huesped: number; nombre_huesped: string; asunto: string; estado: string; actualizado: string; id_reserva: number | null; no_leidos: { huesped: number; recepcion: number }; mensajes: Mensaje[] }

export function Conversaciones({ sesion, alCambiar }: { sesion: Sesion; alCambiar?: () => void }) {
  const huesped = sesion.rol === 'HUESPED';
  const [filtro, setFiltro] = useState<'ABIERTA' | 'todas'>(huesped ? 'todas' : 'ABIERTA');
  const lista = useDatos<Conversacion[]>(`/conversaciones${filtro === 'ABIERTA' ? '?estado=ABIERTA' : ''}`, { vivo: true });
  const [sel, setSel] = useState<string | null>(null);
  const [nueva, setNueva] = useState(false);
  const hilo = useDatos<Conversacion>(sel ? `/conversaciones/${sel}` : null, { vivo: true });
  const [texto, setTexto] = useState('');
  const { ocupado, ejecutar } = useAccion();
  const fin = useRef<HTMLDivElement>(null);
  useEffect(() => { fin.current?.scrollIntoView({ block: 'end' }); }, [hilo.datos]);
  useEffect(() => { if (!sel && lista.datos?.length) setSel(lista.datos[0]._id); }, [lista.datos, sel]);
  useEffect(() => {
    const f = (e: Event) => { const d = (e as CustomEvent<Destino>).detail; if (d.tipo === 'conversacion') { setFiltro('todas'); setSel(d.id); } };
    window.addEventListener('hotel:abrir', f);
    return () => window.removeEventListener('hotel:abrir', f);
  }, []);
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!texto.trim() || !sel) return;
    const ok = await ejecutar(() => api.post(`/conversaciones/${sel}/mensajes`, { texto }));
    if (ok) { setTexto(''); hilo.recargar(); lista.recargar(); alCambiar?.(); }
  };
  const pendiente = (c: Conversacion) => (huesped ? c.no_leidos?.huesped : c.no_leidos?.recepcion) ?? 0;
  return (
    <>
      <div className="fila">
        {!huesped && <Pestanas etiqueta="Filtro" valor={filtro} cambiar={(v) => { setFiltro(v); setSel(null); }} opciones={[['ABIERTA', 'Abiertas'], ['todas', 'Todas']]} />}
        {huesped && <button className="boton primario" onClick={() => setNueva(true)}><Plus size={16} /> Nuevo mensaje</button>}
      </div>
      <section className="tarjeta chat">
        <div className="chat-lista" role="list">
          {lista.datos?.length === 0 && <Vacio icono={<MessageSquare size={28} />} texto="Sin conversaciones." />}
          {lista.datos?.map((c) => (
            <button key={c._id} role="listitem" className="chat-item" aria-current={sel === c._id} onClick={() => { setSel(c._id); setTimeout(() => { lista.recargar(); alCambiar?.(); }, 400); }}>
              <span className="arriba">
                <b>{huesped ? c.asunto : c.nombre_huesped}</b>
                {pendiente(c) > 0 && <span className="insignia sin-punto" style={{ '--c': 'var(--color-info)' } as CSSProperties}>{pendiente(c)} nuevo{pendiente(c) > 1 ? 's' : ''}</span>}
                <span className="faint mono" style={{ marginLeft: 'auto', fontSize: 11 }}>{fechaCorta(c.actualizado)}</span>
              </span>
              <span className="faint" style={{ fontSize: 12 }}>{huesped ? (c.estado === 'CERRADA' ? 'Cerrada' : 'Abierta') : c.asunto}</span>
              <span className="prev">{c.mensajes?.[0]?.texto}</span>
            </button>
          ))}
        </div>
        <div className="hilo">
          {hilo.datos ? (
            <>
              <div className="hilo-cab">
                <div className="pila" style={{ gap: 2 }}>
                  <b>{hilo.datos.asunto}</b>
                  <span className="faint" style={{ fontSize: 12 }}>{hilo.datos.nombre_huesped}{hilo.datos.id_reserva ? <> · <button className="boton chico fantasma" style={{ height: 22, padding: '0 6px' }} onClick={() => !huesped && abrir({ tipo: 'reserva', id: hilo.datos!.id_reserva! })}>reserva #{hilo.datos.id_reserva}</button></> : ''}</span>
                </div>
                <span style={{ marginLeft: 'auto' }}><Estado valor={hilo.datos.estado} /></span>
                {!huesped && hilo.datos.estado === 'ABIERTA' && (
                  <button className="boton chico exito" onClick={() => ejecutar(() => api.post(`/conversaciones/${sel}/cerrar`), 'Conversación cerrada.').then(() => { hilo.recargar(); lista.recargar(); })}><CheckCheck size={14} /> Resuelta</button>
                )}
              </div>
              <div className="hilo-msgs" aria-live="polite">
                {hilo.datos.mensajes.map((m, i) => {
                  const mio = huesped ? m.autor.rol === 'HUESPED' : m.autor.rol !== 'HUESPED';
                  return <div key={i} className={`msg ${mio ? 'mio' : ''}`}><div className="meta">{m.autor.nombre} · {fechaHora(m.fecha)}</div><div>{m.texto}</div></div>;
                })}
                <div ref={fin} />
              </div>
              {(!huesped || hilo.datos.estado === 'ABIERTA') && (
                <>
                {!huesped && <div className="chips" style={{ padding: '10px 20px 0' }}>{['Con gusto, ya lo coordinamos.', 'Sí, sin costo adicional.', 'Le escribimos a la brevedad.'].map((r) => <button type="button" key={r} className="chip" onClick={() => setTexto(r)}>{r}</button>)}</div>}
                <form className="hilo-env" onSubmit={enviar}>
                  <label className="sr" htmlFor="msg">Mensaje</label>
                  <input id="msg" className="entrada" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={1000} placeholder="Escribe un mensaje" autoComplete="off" />
                  <button className="boton primario" disabled={ocupado || !texto.trim()} aria-label="Enviar"><Send size={16} /></button>
                </form>
                </>
              )}
            </>
          ) : <Vacio icono={<MessageSquare size={28} />} texto="Elige una conversación." />}
        </div>
      </section>
      {huesped && <NuevaConversacion abierto={nueva} cerrar={() => setNueva(false)} listo={(id) => { setNueva(false); setSel(id); lista.recargar(); }} />}
    </>
  );
}

function NuevaConversacion({ abierto, cerrar, listo }: { abierto: boolean; cerrar: () => void; listo: (id: string) => void }) {
  const [asunto, setAsunto] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const { ocupado, ejecutar } = useAccion();
  const temas = ['Ingreso anticipado', 'Factura', 'Pedido a la habitación', 'Cambio de fechas', 'Traslado', 'Otro'];
  const enviar = async () => {
    const r = await ejecutar(() => api.post<{ _id: string }>('/conversaciones', { asunto, texto }), 'Mensaje enviado a recepción.');
    if (r) { setAsunto(null); setTexto(''); listo((r as { _id: string })._id); }
  };
  return (
    <Modal abierto={abierto} cerrar={cerrar} titulo="Mensaje a recepción"
      pie={<><button className="boton fantasma" onClick={cerrar}>Cancelar</button><button className="boton primario" disabled={ocupado || !asunto || !texto.trim()} onClick={enviar}>Enviar</button></>}>
      <Campo como="div" etiqueta="Asunto"><Chips etiqueta="Asunto" valor={asunto} cambiar={setAsunto} opciones={temas.map((t) => [t, t])} /></Campo>
      <Campo etiqueta="Mensaje"><textarea className="entrada" value={texto} maxLength={1000} onChange={(e) => setTexto(e.target.value)} /></Campo>
    </Modal>
  );
}

// ================= reseñas (vista del personal) =================
export interface Resena { _id: string; id_reserva: number; nombre_huesped: string; numero_habitacion: string; tipo_habitacion: string; calificacion: number; comentario: string; aspectos?: Record<string, number>; etiquetas: string[]; fotos?: { id_archivo: string; nombre?: string }[]; respuestas: { nombre: string; rol: string; texto: string; fecha: string }[]; visible?: boolean; fecha: string; estancia?: { salida: string } }

export function TarjetaResena({ r, acciones }: { r: Resena; acciones?: React.ReactNode }) {
  const baja = r.calificacion <= 2;
  return (
    <article className="tarjeta pila" style={{ gap: 10, opacity: r.visible === false ? 0.55 : 1, borderColor: baja ? 'color-mix(in oklab, var(--color-error) 40%, var(--color-border))' : undefined }}>
      <div className="fila">
        <Estrellas valor={r.calificacion} />
        <b>{r.nombre_huesped}</b>
        <span className="faint mono" style={{ fontSize: 12 }}>hab. {r.numero_habitacion} · {r.tipo_habitacion}</span>
        <span className="faint mono" style={{ marginLeft: 'auto', fontSize: 12 }}>{fechaCorta(r.fecha)}</span>
      </div>
      {r.comentario && <p>{r.comentario}</p>}
      {r.etiquetas?.length > 0 && <div className="chips">{r.etiquetas.map((e) => <span key={e} className="insignia sin-punto">#{e}</span>)}</div>}
      <Fotos refs={r.fotos} />
      {r.respuestas?.map((x, i) => <div key={i} className="msg mio" style={{ maxWidth: '100%', alignSelf: 'stretch' }}><div className="meta">{x.nombre} · {x.rol.toLowerCase()} · {fechaHora(x.fecha)}</div>{x.texto}</div>)}
      {acciones}
    </article>
  );
}

export function ResenasPersonal({ sesion }: { sesion: Sesion }) {
  const [filtro, setFiltro] = useState<'sin' | 'bajas' | 'todas'>('sin');
  const [texto, setTexto] = useState('');
  const [buscar, setBuscar] = useState('');
  useEffect(() => { const t = setTimeout(() => setBuscar(texto), 250); return () => clearTimeout(t); }, [texto]);
  const url = `/resenas?limite=40${filtro === 'sin' ? '&sin_respuesta=1' : filtro === 'bajas' ? '&max=3' : ''}${buscar ? `&texto=${encodeURIComponent(buscar)}` : ''}`;
  const { datos, recargar } = useDatos<Resena[]>(url, { vivo: true });
  const [resp, setResp] = useState<Resena | null>(null);
  const [respuesta, setRespuesta] = useState('');
  const { ocupado, ejecutar } = useAccion();
  return (
    <>
      <div className="fila">
        <Pestanas etiqueta="Filtro de reseñas" valor={filtro} cambiar={setFiltro} opciones={[['sin', 'Sin respuesta'], ['bajas', '3 estrellas o menos'], ['todas', 'Todas']]} />
        <label className="sr" htmlFor="buscar-resena">Buscar en comentarios</label>
        <input id="buscar-resena" className="entrada" style={{ width: 280, marginLeft: 'auto' }} placeholder="Buscar en comentarios (índice de texto)" value={texto} onChange={(e) => setTexto(e.target.value)} />
      </div>
      {datos?.length === 0 && <Vacio icono={<StarIcon size={28} />} texto="Sin reseñas en este filtro." />}
      <div className="rejilla r2">
        {datos?.map((r) => (
          <TarjetaResena key={r._id} r={r} acciones={
            <div className="fila fin">
              {sesion.rol === 'ADMINISTRADOR' && (
                <button className="boton chico fantasma" onClick={() => ejecutar(() => api.patch(`/resenas/${r._id}/visible`, { visible: r.visible === false }), r.visible === false ? 'Reseña visible.' : 'Reseña oculta.').then(recargar)}>
                  {r.visible === false ? 'Mostrar' : 'Ocultar'}
                </button>
              )}
              <button className="boton chico" onClick={() => { setResp(r); setRespuesta(''); }}>Responder</button>
            </div>
          } />
        ))}
      </div>
      <Modal abierto={!!resp} cerrar={() => setResp(null)} titulo="Responder reseña"
        pie={<><button className="boton fantasma" onClick={() => setResp(null)}>Cancelar</button>
          <button className="boton primario" disabled={ocupado || respuesta.trim().length < 2} onClick={async () => { const ok = await ejecutar(() => api.post(`/resenas/${resp!._id}/respuestas`, { texto: respuesta }), 'Respuesta publicada.'); if (ok) { setResp(null); recargar(); } }}>Publicar</button></>}>
        {resp && <p className="muted">«{resp.comentario || 'Sin comentario'}» — {resp.nombre_huesped}</p>}
        <Campo etiqueta="Respuesta"><textarea className="entrada" maxLength={800} value={respuesta} onChange={(e) => setRespuesta(e.target.value)} /></Campo>
      </Modal>
    </>
  );
}

// ================= incidencias =================
interface Incidencia { _id: string; id_incidencia: number; id_habitacion: number; numero_habitacion: string; piso: number; categoria: string; gravedad: string; titulo: string; descripcion: string; estado: string; reportado_por: { nombre: string; rol: string }; fecha: string; fotos: { id_archivo: string; nombre?: string }[]; comentarios: { nombre: string; rol: string; texto: string; fecha: string }[]; historial: { estado: string; fecha: string; nombre: string }[]; id_mantenimiento: number | null; sql?: Record<string, any> }
const CATEGORIAS = ['PLOMERIA', 'ELECTRICIDAD', 'CLIMATIZACION', 'MOBILIARIO', 'CERRADURA', 'LIMPIEZA', 'RUIDO', 'OTRO'];
export const Gravedad = ({ g }: { g: string }) => <Estado valor={'G_' + g} texto={`Gravedad ${g.toLowerCase()}`} />;

export function Incidencias({ sesion }: { sesion: Sesion }) {
  const admin = sesion.rol === 'ADMINISTRADOR';
  const [filtro, setFiltro] = useState<'activas' | 'RESUELTA' | 'todas'>('activas');
  const { datos } = useDatos<Incidencia[]>(`/incidencias${filtro === 'todas' ? '' : `?estado=${filtro}`}`, { vivo: true });
  const [nueva, setNueva] = useState(false);
  return (
    <>
      <div className="fila">
        <Pestanas etiqueta="Filtro de incidencias" valor={filtro} cambiar={setFiltro} opciones={[['activas', 'Activas'], ['RESUELTA', 'Resueltas'], ['todas', 'Todas']]} />
        <button className="boton primario" style={{ marginLeft: 'auto' }} onClick={() => setNueva(true)}><Plus size={16} /> Reportar incidencia</button>
      </div>
      {datos?.length === 0 && <Tarjeta><Vacio icono={<Wrench size={28} />} texto="Sin incidencias en este filtro." /></Tarjeta>}
      <div className="rejilla r-auto" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
        {datos?.map((i) => (
          <button key={i._id} className="opcion" style={{ gap: 10, borderLeft: `3px solid ${i.estado === 'RESUELTA' ? 'var(--color-success)' : i.gravedad === 'ALTA' ? 'var(--color-error)' : 'var(--color-warning)'}` }} onClick={() => abrir({ tipo: 'incidencia', id: i._id })}>
            <span className="fila" style={{ gap: 8 }}><b className="mono" style={{ fontSize: 22 }}>{i.numero_habitacion}</b><Gravedad g={i.gravedad} /><span style={{ marginLeft: 'auto' }}><Estado valor={i.estado} /></span></span>
            <b style={{ fontSize: 15 }}>{i.titulo}</b>
            <span>{i.categoria.toLowerCase()} · {i.reportado_por.nombre} · {fechaCorta(i.fecha)}{i.fotos?.length ? ` · ${i.fotos.length} foto${i.fotos.length > 1 ? 's' : ''}` : ''}</span>
          </button>
        ))}
      </div>
      <NuevaIncidencia abierto={nueva} cerrar={() => setNueva(false)} listo={() => setNueva(false)} />
      {admin && null}
    </>
  );
}

export function NuevaIncidencia({ abierto, cerrar, listo, habitacion }: { abierto: boolean; cerrar: () => void; listo: () => void; habitacion?: number | null }) {
  const habs = useDatos<{ habitaciones: { id_habitacion: number; numero: string; tipo: string; piso: number }[] }>(abierto && !habitacion ? '/recepcion/tablero' : null);
  const vacio = { id_habitacion: habitacion ?? null as number | null, categoria: null as string | null, gravedad: 'MEDIA', titulo: '', descripcion: '' };
  const [f, setF] = useState(vacio);
  const [fotos, setFotos] = useState<File[]>([]);
  const { ocupado, ejecutar } = useAccion();
  useEffect(() => { if (habitacion) setF((x) => ({ ...x, id_habitacion: habitacion })); }, [habitacion]);
  const enviar = async () => {
    const fd = new FormData();
    fd.append('id_habitacion', String(f.id_habitacion));
    fd.append('categoria', f.categoria ?? '');
    fd.append('gravedad', f.gravedad);
    fd.append('titulo', f.titulo);
    fd.append('descripcion', f.descripcion);
    fotos.forEach((x) => fd.append('fotos', x));
    const ok = await ejecutar(() => api.post('/incidencias', fd), 'Incidencia registrada (PostgreSQL + MongoDB).');
    if (ok) { setF({ ...vacio, id_habitacion: habitacion ?? null }); setFotos([]); listo(); }
  };
  return (
    <Modal abierto={abierto} cerrar={cerrar} titulo="Reportar incidencia" ancho
      pie={<><button className="boton fantasma" onClick={cerrar}>Cancelar</button>
        <button className="boton primario" disabled={ocupado || !f.id_habitacion || !f.categoria || f.titulo.length < 3} onClick={enviar}>Registrar</button></>}>
      {!habitacion && (
        <Campo como="div" etiqueta="Habitación">
          <div className="chips" role="radiogroup" aria-label="Habitación">
            {habs.datos?.habitaciones.map((h) => (
              <button key={h.id_habitacion} type="button" role="radio" className="chip" aria-checked={f.id_habitacion === h.id_habitacion} onClick={() => setF({ ...f, id_habitacion: h.id_habitacion })}>
                <IconoTipo tipo={h.tipo} tam={14} /> <b className="mono">{h.numero}</b>
              </button>
            ))}
          </div>
        </Campo>
      )}
      <Campo como="div" etiqueta="Categoría"><Chips etiqueta="Categoría" valor={f.categoria} cambiar={(v) => setF({ ...f, categoria: v })} opciones={CATEGORIAS.map((c) => [c, c.toLowerCase()])} /></Campo>
      <Campo como="div" etiqueta="Gravedad" ayuda="Alta pinta la habitación en rojo en el tablero.">
        <Chips etiqueta="Gravedad" valor={f.gravedad} cambiar={(v) => setF({ ...f, gravedad: v })} opciones={[['BAJA', 'baja'], ['MEDIA', 'media'], ['ALTA', <span key="a" className="alerta-t"><AlertTriangle size={13} /> alta</span>]]} />
      </Campo>
      <Campo etiqueta="Título"><input className="entrada" maxLength={90} value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} placeholder="Ej.: la ducha pierde agua" /></Campo>
      <Campo etiqueta="Detalle"><textarea className="entrada" maxLength={1500} value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} /></Campo>
      <Campo como="div" etiqueta="Fotos" ayuda="Hasta 4. Se guardan en GridFS."><SelectorFotos fotos={fotos} cambiar={setFotos} /></Campo>
    </Modal>
  );
}

export function DetalleIncidencia({ id, admin, cerrar, cambio }: { id: string; admin: boolean; cerrar: () => void; cambio: () => void }) {
  const { datos: d, recargar } = useDatos<Incidencia>(`/incidencias/${id}`, { vivo: true });
  const tipos = useDatos<{ tipos_mantenimiento: { id_tipo_mantenimiento: number; nombre: string; duracion_estimada_dias: number }[] }>(admin ? '/admin/config' : null);
  const sesionHoy = useDatos<{ hoy: string }>('/sesion');
  const [comentario, setComentario] = useState('');
  const [tipo, setTipo] = useState<number | null>(null);
  const [rango, setRango] = useState<[string | null, string | null]>([null, null]);
  const { ocupado, ejecutar } = useAccion();
  const { confirmar, nodo } = useConfirmar();
  const listo = () => { recargar(); cambio(); };
  const hoy = sesionHoy.datos?.hoy ?? new Date().toISOString().slice(0, 10);
  useEffect(() => { if (!rango[0] && sesionHoy.datos) setRango([sesionHoy.datos.hoy, sesionHoy.datos.hoy]); }, [sesionHoy.datos, rango]);
  const activa = d ? d.estado !== 'RESUELTA' : false;
  return (
    <Cajon abierto cerrar={cerrar} cabecera={d ? <><span className="num-hab" style={{ fontSize: 30 }}>{d.numero_habitacion}</span><div className="pila" style={{ gap: 4 }}><span className="fila" style={{ gap: 6 }}><Estado valor={d.estado} /><Gravedad g={d.gravedad} /></span><span className="faint mono" style={{ fontSize: 12 }}>incidencia #{d.id_incidencia}</span></div></> : <b>Incidencia</b>}>
      {d && (
        <>
          <div><h3 className="serif" style={{ fontSize: 24 }}>{d.titulo}</h3><span className="faint">{d.categoria.toLowerCase()} · {d.reportado_por.nombre} · {fechaHora(d.fecha)}</span>{d.descripcion && <p className="muted" style={{ marginTop: 8 }}>{d.descripcion}</p>}</div>
          <Fotos refs={d.fotos} />
          <button className="boton chico" style={{ width: 'fit-content' }} onClick={() => abrir({ tipo: 'habitacion', id: d.id_habitacion })}>Ver la habitación {d.numero_habitacion}</button>
          <div className="rejilla r2" style={{ gap: 10 }}>
            <div className="tarjeta pila" style={{ padding: 14, gap: 6 }}>
              <span className="kicker">PostgreSQL · incidencia</span>
              <span className="mono" style={{ fontSize: 12 }}>id_incidencia = {d.sql?.id_incidencia ?? d.id_incidencia}<br />id_documento = {d._id.slice(0, 12)}…<br />id_mantenimiento = {d.sql?.id_mantenimiento ?? 'null'}</span>
              {d.sql?.tipo_mantenimiento && <span className="faint">{String(d.sql.tipo_mantenimiento).toLowerCase()} · {fechaCorta(d.sql.fecha_inicio)} → {fechaCorta(d.sql.fecha_fin)}</span>}
            </div>
            <div className="tarjeta pila" style={{ padding: 14, gap: 6 }}>
              <span className="kicker">Historial (MongoDB)</span>
              {d.historial.map((h, i) => <span key={i} className="fila" style={{ gap: 6 }}><Estado valor={h.estado} /><span className="faint" style={{ fontSize: 11.5 }}>{fechaHora(h.fecha)}</span></span>)}
            </div>
          </div>
          {admin && activa && (
            <div className="tarjeta pila fuerte" style={{ padding: 16 }}>
              <span className="kicker">Atender</span>
              {d.estado === 'ABIERTA' && (
                <>
                  <Opciones etiqueta="Tipo de mantenimiento" valor={tipo} cambiar={(v) => {
                    setTipo(v);
                    const dd = tipos.datos?.tipos_mantenimiento.find((x) => x.id_tipo_mantenimiento === v)?.duracion_estimada_dias ?? 1;
                    const ini = rango[0] ?? hoy; const f = new Date(ini + 'T12:00:00'); f.setDate(f.getDate() + dd - 1);
                    setRango([ini, f.toISOString().slice(0, 10)]);
                  }} opciones={(tipos.datos?.tipos_mantenimiento ?? []).map((t) => ({ v: t.id_tipo_mantenimiento, titulo: t.nombre.toLowerCase(), sub: `${t.duracion_estimada_dias} d`, icono: <Hammer size={16} /> }))} />
                  <CalendarioRango inclusivo meses={1} min={hoy} desde={rango[0]} hasta={rango[1]} cambiar={(a, b) => setRango([a, b])} />
                  <button className="boton primario" disabled={ocupado || !tipo || !rango[0] || !rango[1]}
                    onClick={() => ejecutar(() => api.post(`/incidencias/${id}/atender`, { id_tipo_mantenimiento: tipo, inicio: rango[0], fin: rango[1] }), 'Mantenimiento programado (sp_atender_incidencia).').then((r) => r && listo())}>
                    <Wrench size={16} /> Programar mantenimiento {rango[0] && rango[1] ? `${fechaCorta(rango[0])} → ${fechaCorta(rango[1])}` : ''}
                  </button>
                </>
              )}
              <div className="fila">
                {d.estado !== 'FUERA_DE_SERVICIO' && (
                  <button className="boton peligro" disabled={ocupado} onClick={() => confirmar('Retirar habitación', `La ${d.numero_habitacion} queda fuera de servicio y no se ofrece para reservar.`, 'Retirar',
                    () => ejecutar(() => api.post(`/incidencias/${id}/fuera-de-servicio`), 'Habitación fuera de servicio.').then((r) => r && listo()), true)}><Ban size={16} /> Fuera de servicio</button>
                )}
                <button className="boton exito" disabled={ocupado} onClick={() => ejecutar(() => api.post(`/incidencias/${id}/resolver`, { reactivar: d.estado === 'FUERA_DE_SERVICIO' }), 'Incidencia resuelta.').then((r) => r && listo())}>
                  <CheckCheck size={16} /> {d.estado === 'FUERA_DE_SERVICIO' ? 'Resolver y reactivar' : 'Marcar resuelta'}
                </button>
              </div>
            </div>
          )}
          {!admin && activa && d.estado === 'ABIERTA' && <AvisoLinea tono="info">Administración decide si se programa mantenimiento o se retira la habitación.</AvisoLinea>}
          <div className="pila">
            <span className="kicker">Comentarios</span>
            {d.comentarios.length === 0 && <span className="faint">Sin comentarios.</span>}
            {d.comentarios.map((c, i) => <div key={i} className="msg" style={{ maxWidth: '100%' }}><div className="meta">{c.nombre} · {fechaHora(c.fecha)}</div>{c.texto}</div>)}
            <form className="fila" onSubmit={async (e) => { e.preventDefault(); if (comentario.trim()) { const ok = await ejecutar(() => api.post(`/incidencias/${id}/comentarios`, { texto: comentario })); if (ok) { setComentario(''); recargar(); } } }}>
              <label className="sr" htmlFor="coment">Comentario</label>
              <input id="coment" className="entrada" style={{ flex: 1 }} value={comentario} maxLength={800} onChange={(e) => setComentario(e.target.value)} placeholder="Agregar comentario" />
              <button className="boton" disabled={ocupado || !comentario.trim()}>Agregar</button>
            </form>
          </div>
          {nodo}
        </>
      )}
    </Cajon>
  );
}
