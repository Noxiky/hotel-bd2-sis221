export class ErrorApi extends Error {
  constructor(public status: number, mensaje: string, public codigo?: string) { super(mensaje); }
}

async function pedir<T>(metodo: string, url: string, cuerpo?: unknown, signal?: AbortSignal): Promise<T> {
  const init: RequestInit = { method: metodo, credentials: 'same-origin', headers: {}, signal };
  if (cuerpo instanceof FormData) init.body = cuerpo;
  else if (cuerpo !== undefined) { init.body = JSON.stringify(cuerpo); (init.headers as Record<string, string>)['Content-Type'] = 'application/json'; }
  const r = await fetch('/api' + url, init);
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && url !== '/sesion') window.dispatchEvent(new Event('sesion-vencida'));
    throw new ErrorApi(r.status, datos.error ?? 'No se pudo completar la operación.', datos.codigo);
  }
  return datos as T;
}

export const api = {
  get: <T>(url: string, signal?: AbortSignal) => pedir<T>('GET', url, undefined, signal),
  post: <T>(url: string, cuerpo?: unknown) => pedir<T>('POST', url, cuerpo ?? {}),
  put: <T>(url: string, cuerpo?: unknown) => pedir<T>('PUT', url, cuerpo ?? {}),
  patch: <T>(url: string, cuerpo?: unknown) => pedir<T>('PATCH', url, cuerpo ?? {}),
  del: <T>(url: string) => pedir<T>('DELETE', url)
};

// reduce la foto en el navegador antes de subirla (lado mayor 1600 px, WebP)
export async function comprimir(archivo: File): Promise<File> {
  if (!archivo.type.startsWith('image/')) return archivo;
  const bmp = await createImageBitmap(archivo).catch(() => null);
  if (!bmp) return archivo;
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(bmp.width * k);
  lienzo.height = Math.round(bmp.height * k);
  lienzo.getContext('2d')!.drawImage(bmp, 0, 0, lienzo.width, lienzo.height);
  const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, 'image/webp', 0.82));
  if (!blob) return archivo;
  return new File([blob], archivo.name.replace(/\.\w+$/, '') + '.webp', { type: 'image/webp' });
}

export const bs = (n: number | null | undefined) =>
  n == null ? '—' : 'Bs ' + Number(n).toLocaleString('es-BO', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const fechaCorta = (s: string | null | undefined) => {
  if (!s) return '—';
  const d = new Date(s.length === 10 ? s + 'T12:00:00' : s);
  return d.toLocaleDateString('es-BO', { day: '2-digit', month: 'short' }).replace('.', '');
};
export const fechaLarga = (s: string | null | undefined) => {
  if (!s) return '—';
  const d = new Date(s.length === 10 ? s + 'T12:00:00' : s);
  return d.toLocaleDateString('es-BO', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
};
export const fechaHora = (s: string | Date | null | undefined) => {
  if (!s) return '—';
  const d = typeof s === 'string' ? new Date(s) : s;
  return d.toLocaleString('es-BO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).replace('.', '');
};
export const sumarDias = (iso: string, n: number) => {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
export const iniciales = (nombre: string) => nombre.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
