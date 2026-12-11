// Hacia dónde mira cada habitación y cómo se ve la ciudad desde su ventana.
// La orientación sale de la posición en el piso (último dígito del número), igual en todo el hotel:
// x01 este (Illimani) · x02 sur (Zona Sur) · x03 norte (avenida, la que más ruido recibe) · x04 oeste (El Alto)

export type Orientacion = 'ESTE' | 'SUR' | 'NORTE' | 'OESTE';
export interface Vista { orientacion: Orientacion; titulo: string; detalle: string; nota: string; ruido: 'bajo' | 'medio' | 'alto'; sol: string }

const VISTAS: Record<Orientacion, Omit<Vista, 'orientacion'>> = {
  ESTE: { titulo: 'Vista al Illimani', detalle: 'El nevado de frente, sobre los techos del centro.', nota: 'Sol de la mañana', ruido: 'bajo', sol: 'mañana' },
  SUR: { titulo: 'Vista a la Zona Sur', detalle: 'El valle bajando hacia la Muela del Diablo.', nota: 'Luz todo el día', ruido: 'bajo', sol: 'todo el día' },
  NORTE: { titulo: 'Vista a la avenida', detalle: 'El Prado y su movimiento, luces de noche.', nota: 'Más ruido de la calle', ruido: 'alto', sol: 'poca' },
  OESTE: { titulo: 'Vista a El Alto', detalle: 'La ladera, las luces de El Alto y el teleférico.', nota: 'Atardeceres', ruido: 'medio', sol: 'tarde' }
};
const ORDEN: Orientacion[] = ['OESTE', 'ESTE', 'SUR', 'NORTE'];

export function orientacionDe(numero: string): Orientacion {
  const n = parseInt(numero.slice(-2), 10) || 1;
  return ORDEN[n % 4];
}
export const vistaDe = (numero: string): Vista => { const o = orientacionDe(numero); return { orientacion: o, ...VISTAS[o] }; };

// ---------- pintor del paisaje (canvas 2D) ----------
function azar(semilla: number) {
  let s = semilla >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const mezcla = (a: number[], b: number[], k: number) => a.map((x, i) => Math.round(x + (b[i] - x) * k));
const rgb = (c: number[], a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

function cielo(hora: number) {
  // colores arriba / horizonte según la hora
  const noche = [[6, 12, 22], [18, 28, 44]];
  const alba = [[40, 52, 92], [236, 150, 96]];
  const dia = [[64, 128, 196], [176, 208, 228]];
  const tarde = [[52, 46, 92], [240, 120, 70]];
  const tramos: [number, number[][]][] = [[0, noche], [5.5, noche], [6.6, alba], [8.5, dia], [16.5, dia], [18.3, tarde], [19.4, noche], [24, noche]];
  for (let i = 0; i < tramos.length - 1; i++) {
    const [h0, c0] = tramos[i];
    const [h1, c1] = tramos[i + 1];
    if (hora >= h0 && hora <= h1) {
      const k = (hora - h0) / (h1 - h0 || 1);
      return { arriba: mezcla(c0[0], c1[0], k), horizonte: mezcla(c0[1], c1[1], k) };
    }
  }
  return { arriba: noche[0], horizonte: noche[1] };
}
export const esDeNoche = (hora: number) => hora < 6.4 || hora > 19.1;

export function pintarVista(ctx: CanvasRenderingContext2D, w: number, h: number, numero: string, piso: number, hora: number) {
  const o = orientacionDe(numero);
  const r = azar(parseInt(numero, 10) * 97 + 13);
  const noche = esDeNoche(hora);
  const luz = noche ? 0.25 : hora < 8 || hora > 17.5 ? 0.65 : 1;
  const { arriba, horizonte } = cielo(hora);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, rgb(arriba));
  g.addColorStop(0.62, rgb(horizonte));
  g.addColorStop(1, rgb(mezcla(horizonte, [20, 20, 24], 0.4)));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // estrellas y luna / sol
  if (noche) {
    for (let i = 0; i < 140; i++) { ctx.fillStyle = `rgba(255,255,255,${0.2 + r() * 0.7})`; ctx.fillRect(r() * w, r() * h * 0.5, 1.4, 1.4); }
    ctx.fillStyle = 'rgba(250,244,220,.92)';
    ctx.beginPath(); ctx.arc(w * 0.78, h * 0.16, h * 0.035, 0, Math.PI * 2); ctx.fill();
  } else {
    const k = (hora - 6.5) / 12.5;
    const sx = o === 'ESTE' ? w * (0.3 + k * 0.4) : o === 'OESTE' ? w * (0.2 + k * 0.6) : w * (0.15 + k * 0.7);
    const sy = h * (0.55 - Math.sin(Math.PI * Math.max(0, Math.min(1, k))) * 0.42);
    const visible = (o === 'ESTE' && hora < 13) || (o === 'OESTE' && hora > 13) || o === 'SUR';
    if (visible) {
      const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, h * 0.22);
      sg.addColorStop(0, 'rgba(255,248,220,.95)'); sg.addColorStop(0.15, 'rgba(255,230,170,.55)'); sg.addColorStop(1, 'rgba(255,220,150,0)');
      ctx.fillStyle = sg; ctx.fillRect(0, 0, w, h);
    }
  }

  const altura = Math.min(1, piso / 5); // pisos altos ven más paisaje y menos edificios
  const linea = h * (0.58 - altura * 0.08);

  // ---- fondo según orientación ----
  if (o === 'ESTE') {
    // Illimani: tres picos nevados
    const base = linea + h * 0.06;
    const picos = [[0.18, 0.3], [0.34, 0.2], [0.47, 0.24], [0.6, 0.17], [0.74, 0.27], [0.92, 0.36]];
    const m = rgb(mezcla([70, 84, 110], [24, 30, 44], noche ? 0.8 : 0.1));
    ctx.fillStyle = m;
    ctx.beginPath(); ctx.moveTo(0, base);
    ctx.lineTo(w * 0.08, base - h * 0.05);
    for (const [x, y] of picos) ctx.lineTo(w * x, h * y);
    ctx.lineTo(w, base - h * 0.04); ctx.lineTo(w, base); ctx.closePath(); ctx.fill();
    // nieve
    ctx.fillStyle = noche ? 'rgba(190,200,220,.55)' : hora > 17 ? 'rgba(255,200,170,.95)' : 'rgba(250,252,255,.97)';
    ctx.beginPath(); ctx.moveTo(w * 0.24, h * 0.27);
    for (const [x, y] of picos.slice(1, 5)) { ctx.lineTo(w * x, h * y); ctx.lineTo(w * x + w * 0.035, h * y + h * 0.07); }
    ctx.lineTo(w * 0.82, h * 0.32); ctx.lineTo(w * 0.6, h * 0.29); ctx.lineTo(w * 0.42, h * 0.31); ctx.closePath(); ctx.fill();
  } else if (o === 'SUR') {
    const capa = (y0: number, amp: number, c: number[]) => {
      ctx.fillStyle = rgb(mezcla(c, [16, 20, 28], noche ? 0.75 : 0));
      ctx.beginPath(); ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += w / 24) ctx.lineTo(x, y0 + Math.sin(x / w * 7 + y0) * amp + r() * amp * 0.4);
      ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
    };
    capa(linea - h * 0.08, h * 0.03, [150, 128, 110]);
    // Muela del Diablo
    ctx.fillStyle = rgb(mezcla([110, 88, 74], [26, 24, 30], noche ? 0.8 : 0));
    ctx.beginPath(); ctx.moveTo(w * 0.56, linea - h * 0.06); ctx.lineTo(w * 0.6, linea - h * 0.22); ctx.lineTo(w * 0.635, linea - h * 0.24); ctx.lineTo(w * 0.66, linea - h * 0.07); ctx.closePath(); ctx.fill();
    capa(linea, h * 0.025, [122, 112, 92]);
  } else if (o === 'OESTE') {
    // ladera con El Alto arriba
    ctx.fillStyle = rgb(mezcla([128, 104, 86], [22, 22, 30], noche ? 0.85 : 0));
    ctx.beginPath(); ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.24);
    for (let x = 0; x <= w; x += w / 30) ctx.lineTo(x, h * 0.24 + Math.sin(x / w * 5) * h * 0.02 + r() * h * 0.01);
    ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
    // casas de ladrillo / luces
    for (let i = 0; i < 520; i++) {
      const x = r() * w; const y = h * 0.24 + r() * (linea - h * 0.2);
      if (noche) { ctx.fillStyle = `rgba(255,${190 + r() * 50},${110 + r() * 60},${0.5 + r() * 0.5})`; ctx.fillRect(x, y, 1.6, 1.6); }
      else { ctx.fillStyle = rgb(mezcla([168, 98, 70], [120, 90, 74], r()), 0.85); ctx.fillRect(x, y, 3 + r() * 4, 2 + r() * 3); }
    }
    // teleférico
    ctx.strokeStyle = noche ? 'rgba(255,255,255,.25)' : 'rgba(40,40,40,.55)'; ctx.lineWidth = 1;
    for (const [y1, y2, c] of [[0.3, 0.52, '#d93a3a'], [0.36, 0.6, '#e6c43a']] as [number, number, string][]) {
      ctx.beginPath(); ctx.moveTo(0, h * y1); ctx.lineTo(w, h * y2); ctx.stroke();
      for (let i = 1; i < 6; i++) { const t = (i / 6 + hora / 7) % 1; ctx.fillStyle = c; ctx.fillRect(t * w - 4, h * (y1 + (y2 - y1) * t) + 1, 8, 7); }
    }
  }

  // ---- edificios de la ciudad (primer plano) ----
  const filas = o === 'NORTE' ? 2 : 3;
  for (let f = 0; f < filas; f++) {
    let x = -10;
    const y0 = linea + h * (0.08 + f * 0.12) - (o === 'NORTE' ? h * 0.06 : 0);
    while (x < w) {
      const bw = w * (0.04 + r() * 0.07);
      const bh = h * (0.08 + r() * (o === 'NORTE' ? 0.4 : 0.22)) * (1 - altura * 0.25);
      const tono = mezcla([92, 84, 78], [40, 44, 52], r() * 0.6);
      ctx.fillStyle = rgb(mezcla(tono, [10, 14, 20], noche ? 0.75 : 0.15 * f));
      ctx.fillRect(x, y0 - bh, bw, bh + h);
      // ventanas
      for (let wy = y0 - bh + 6; wy < y0 + h * 0.2; wy += 9) for (let wx = x + 4; wx < x + bw - 4; wx += 8) {
        if (noche && r() < 0.42) { ctx.fillStyle = `rgba(255,${200 + r() * 40},${120 + r() * 60},.9)`; ctx.fillRect(wx, wy, 4, 5); }
        else if (!noche && r() < 0.5) { ctx.fillStyle = `rgba(30,40,55,${0.35 * luz})`; ctx.fillRect(wx, wy, 4, 5); }
      }
      x += bw + 2 + r() * 6;
    }
  }
  if (o === 'NORTE') {
    // la avenida con autos (estelas de luz de noche)
    const ya = h * 0.86;
    ctx.fillStyle = noche ? '#14161c' : '#4a4a50';
    ctx.beginPath(); ctx.moveTo(w * 0.3, h * 0.66); ctx.lineTo(w * 0.7, h * 0.66); ctx.lineTo(w * 1.1, h); ctx.lineTo(-w * 0.1, h); ctx.closePath(); ctx.fill();
    for (let i = 0; i < 40; i++) {
      const t = r(); const lado = r() < 0.5;
      const xx = w * (lado ? 0.5 - t * 0.55 : 0.5 + t * 0.55) * 1 + (lado ? -1 : 1) * 4;
      const yy = h * 0.66 + (ya - h * 0.66) * t + r() * 8;
      ctx.fillStyle = noche ? (lado ? 'rgba(255,240,200,.9)' : 'rgba(255,70,60,.85)') : 'rgba(200,200,210,.8)';
      ctx.fillRect(xx, yy, noche ? 6 + t * 18 : 6 + t * 10, 2 + t * 3);
    }
    for (let i = 0; i < 10; i++) {
      const t = i / 10; const yy = h * 0.66 + (h - h * 0.66) * t;
      ctx.fillStyle = noche ? 'rgba(255,200,120,.95)' : 'rgba(60,60,60,.8)';
      ctx.fillRect(w * (0.3 - t * 0.38), yy - 30 * (0.4 + t), 2 + t * 2, 30 * (0.4 + t));
      ctx.fillRect(w * (0.7 + t * 0.38), yy - 30 * (0.4 + t), 2 + t * 2, 30 * (0.4 + t));
    }
  }
  // bruma a la altura del horizonte
  const bruma = ctx.createLinearGradient(0, linea - h * 0.1, 0, linea + h * 0.2);
  bruma.addColorStop(0, rgb(horizonte, 0)); bruma.addColorStop(0.5, rgb(horizonte, noche ? 0.08 : 0.18)); bruma.addColorStop(1, rgb(horizonte, 0));
  ctx.fillStyle = bruma; ctx.fillRect(0, 0, w, h);
}

export function lienzoVista(numero: string, piso: number, hora: number, w = 1024, h = 640) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  pintarVista(c.getContext('2d')!, w, h, numero, piso, hora);
  return c;
}

// color real de un token CSS (three.js no entiende var(--x))
const cacheColor = new Map<string, number>();
export function colorToken(valor: string) {
  const clave = (document.documentElement.dataset.tema ?? '') + '|' + valor;
  const c0 = cacheColor.get(clave);
  if (c0 != null) return c0;
  const n = leerColor(valor);
  cacheColor.set(clave, n);
  return n;
}
function leerColor(valor: string) {
  const el = document.createElement('span');
  el.style.color = valor;
  el.style.display = 'none';
  document.body.appendChild(el);
  const c = getComputedStyle(el).color;
  el.remove();
  const m = c.match(/[\d.]+/g)?.map(Number) ?? [200, 200, 200];
  if (c.startsWith('color(srgb')) return (Math.round(m[0] * 255) << 16) | (Math.round(m[1] * 255) << 8) | Math.round(m[2] * 255);
  return (m[0] << 16) | (m[1] << 8) | m[2];
}
