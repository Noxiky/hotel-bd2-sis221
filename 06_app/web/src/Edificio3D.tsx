import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { colorToken, orientacionDe, type Orientacion } from './vista';

export interface Hab3D { id: number; numero: string; piso: number; color: string; activa: boolean; pulso?: boolean; texto?: string }

const W = 18, D = 12, FH = 3.2, PROF_EO = 5, PROF_NS = 4;

interface Nodo { id: number; malla: THREE.Mesh; borde: THREE.LineSegments; luz: THREE.Mesh; piso: number; datos: Hab3D }

// distribuye las habitaciones de un piso en sus cuatro lados según la orientación
function cajas(habs: Hab3D[]) {
  const porLado = new Map<Orientacion, Hab3D[]>();
  for (const h of habs) { const o = orientacionDe(h.numero); porLado.set(o, [...(porLado.get(o) ?? []), h]); }
  const out: { h: Hab3D; x: number; z: number; sx: number; sz: number; o: Orientacion }[] = [];
  for (const [o, lista] of porLado) {
    const n = lista.length;
    lista.forEach((h, i) => {
      if (o === 'ESTE' || o === 'OESTE') {
        const largo = (D - 0.4) / n;
        const z = -D / 2 + 0.2 + largo * (i + 0.5);
        out.push({ h, o, x: (o === 'ESTE' ? 1 : -1) * (W / 2 - PROF_EO / 2), z, sx: PROF_EO - 0.25, sz: largo - 0.25 });
      } else {
        const ancho = W - 2 * PROF_EO - 0.4;
        const largo = ancho / n;
        const x = -ancho / 2 + largo * (i + 0.5);
        out.push({ h, o, x, z: (o === 'SUR' ? 1 : -1) * (D / 2 - PROF_NS / 2), sx: largo - 0.25, sz: PROF_NS - 0.25 });
      }
    });
  }
  return out;
}

export function Edificio3D({ habitaciones, seleccion, onElegir, pisoInicial = null, alto }: {
  habitaciones: Hab3D[]; seleccion?: number | null; onElegir?: (id: number) => void; pisoInicial?: number | null; alto?: number;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const etiqueta = useRef<HTMLDivElement>(null);
  const estado = useRef<{ nodos: Nodo[]; pisos: Map<number, THREE.Group>; seleccion: number | null; piso: number | null; volar: (() => void) | null; colorSel: number; habs: Hab3D[] }>({
    nodos: [], pisos: new Map(), seleccion: null, piso: pisoInicial, volar: null, colorSel: 0xffffff, habs: habitaciones
  });
  const [piso, setPiso] = useState<number | null>(pisoInicial);
  // la escena se rearma al cambiar de tema: suelo, ciudad, montañas y niebla dependen de él
  const [tema, setTema] = useState(() => document.documentElement.dataset.tema ?? 'noche');
  useEffect(() => {
    const mo = new MutationObserver(() => setTema(document.documentElement.dataset.tema ?? 'noche'));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });
    return () => mo.disconnect();
  }, []);
  const pisos = [...new Set(habitaciones.map((h) => h.piso))].sort((a, b) => a - b);
  const clave = habitaciones.map((h) => `${h.id}:${h.piso}:${h.numero}`).join('|');
  const elegirRef = useRef(onElegir);
  elegirRef.current = onElegir;
  estado.current.habs = habitaciones;

  // escena (se arma una vez por conjunto de habitaciones)
  useEffect(() => {
    const cont = caja.current!;
    const st = estado.current;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(1.25, window.devicePixelRatio));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    cont.prepend(renderer.domElement);
    const escena = new THREE.Scene();
    const claro = document.documentElement.dataset.tema === 'marfil';
    escena.fog = new THREE.Fog(claro ? 0xe8ece6 : 0x04090a, 60, 170);
    const camara = new THREE.PerspectiveCamera(36, 1, 0.1, 500);
    camara.position.set(34, 26, 40);
    const controles = new OrbitControls(camara, renderer.domElement);
    controles.enableDamping = true;
    controles.dampingFactor = 0.07;
    controles.maxPolarAngle = Math.PI * 0.47;
    controles.minDistance = 14;
    controles.maxDistance = 95;
    controles.autoRotate = true;
    controles.autoRotateSpeed = 0.45;
    const nPisos = Math.max(...st.habs.map((h) => h.piso), 1);
    controles.target.set(0, (nPisos * FH) / 2, 0);

    // luz: luna fría + farol cálido
    escena.add(new THREE.HemisphereLight(claro ? 0xfff6e6 : 0x6c86a0, claro ? 0xc8b48a : 0x1a140a, claro ? 1.3 : 0.75));
    const sol = new THREE.DirectionalLight(claro ? 0xfff0d8 : 0xb8c8ff, claro ? 1.6 : 0.9);
    sol.position.set(30, 50, 20);
    sol.castShadow = true;
    sol.shadow.mapSize.set(1024, 1024);
    sol.shadow.camera.left = -30; sol.shadow.camera.right = 30; sol.shadow.camera.top = 30; sol.shadow.camera.bottom = -30;
    escena.add(sol);
    const oro = colorToken('var(--color-accent)');
    const calido = new THREE.PointLight(0xffb45a, 120, 40, 2);
    calido.position.set(0, 1.5, D / 2 + 4);
    escena.add(calido);

    // suelo y entorno
    const suelo = new THREE.Mesh(new THREE.CircleGeometry(160, 64), new THREE.MeshStandardMaterial({ color: claro ? 0xd9d2c0 : 0x070d0b, roughness: 0.95 }));
    suelo.rotation.x = -Math.PI / 2;
    suelo.receiveShadow = true;
    escena.add(suelo);
    const rejilla = new THREE.GridHelper(120, 60, oro, oro);
    (rejilla.material as THREE.Material).transparent = true;
    (rejilla.material as THREE.Material).opacity = claro ? 0.12 : 0.07;
    rejilla.position.y = 0.01;
    escena.add(rejilla);
    // ciudad alrededor (manzanas bajas)
    const rnd = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
    const geoCubo = new THREE.BoxGeometry(1, 1, 1);
    const matCiudad = new THREE.MeshStandardMaterial({ color: claro ? 0xbdb6a4 : 0x0f1a16, roughness: 0.9 });
    const ciudad = new THREE.InstancedMesh(geoCubo, matCiudad, 140);
    const m4 = new THREE.Matrix4();
    let k = 0;
    for (let i = 0; i < 400 && k < 140; i++) {
      const x = (rnd() - 0.5) * 150, z = (rnd() - 0.5) * 150;
      if (Math.hypot(x, z) < 42) continue;
      if (Math.abs(z - 4) < 3.5 && z > 0 && Math.abs(x) < 70) continue; // la avenida
      const h = 2 + rnd() * (Math.abs(z) < 30 ? 14 : 8);
      m4.compose(new THREE.Vector3(x, h / 2, z), new THREE.Quaternion(), new THREE.Vector3(3 + rnd() * 5, h, 3 + rnd() * 5));
      ciudad.setMatrixAt(k++, m4);
    }
    ciudad.count = k;
    ciudad.receiveShadow = true;
    escena.add(ciudad);
    // ventanas encendidas de la ciudad
    const puntos: number[] = [];
    for (let i = 0; i < 500; i++) {
      const x = (rnd() - 0.5) * 150, z = (rnd() - 0.5) * 150;
      if (Math.hypot(x, z) < 42) continue;
      puntos.push(x, 1 + rnd() * 10, z);
    }
    const gp = new THREE.BufferGeometry();
    gp.setAttribute('position', new THREE.Float32BufferAttribute(puntos, 3));
    escena.add(new THREE.Points(gp, new THREE.PointsMaterial({ color: 0xffc070, size: 0.35, transparent: true, opacity: claro ? 0.2 : 0.85 })));
    // Illimani al este
    const nieve = new THREE.MeshStandardMaterial({ color: claro ? 0xffffff : 0xb8c4d8, roughness: 0.6, flatShading: true });
    const roca = new THREE.MeshStandardMaterial({ color: claro ? 0x8a8478 : 0x1d2430, roughness: 1, flatShading: true });
    [[0, 34, 16], [-14, 28, 13], [15, 30, 14]].forEach(([dz, h, r]) => {
      const c = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), roca);
      c.position.set(130, h / 2 - 2, dz);
      escena.add(c);
      const t = new THREE.Mesh(new THREE.ConeGeometry(r * 0.42, h * 0.42, 7), nieve);
      t.position.set(130, h - 2 - h * 0.21 + 0.4, dz);
      escena.add(t);
    });

    // el edificio
    const edificio = new THREE.Group();
    escena.add(edificio);
    const matLosa = new THREE.MeshStandardMaterial({ color: claro ? 0x2b4d40 : 0x1a2f27, roughness: 0.6, metalness: 0.2, transparent: true });
    const matNucleo = new THREE.MeshStandardMaterial({ color: claro ? 0x6f7d73 : 0x23332c, roughness: 0.8, transparent: true });
    const matBordeOro = new THREE.LineBasicMaterial({ color: oro, transparent: true, opacity: 0.55 });
    const porPiso = new Map<number, Hab3D[]>();
    st.habs.forEach((h) => porPiso.set(h.piso, [...(porPiso.get(h.piso) ?? []), h]));
    st.nodos = [];
    st.pisos = new Map();
    for (let p = 1; p <= nPisos; p++) {
      const g = new THREE.Group();
      g.position.y = (p - 1) * FH;
      g.userData = { y0: (p - 1) * FH, y: (p - 1) * FH, op: 1 };
      const losa = new THREE.Mesh(new THREE.BoxGeometry(W + 0.8, 0.22, D + 0.8), matLosa.clone());
      losa.position.y = 0.11;
      losa.receiveShadow = true; losa.castShadow = true;
      g.add(losa);
      const lb = new THREE.LineSegments(new THREE.EdgesGeometry(losa.geometry), matBordeOro.clone());
      lb.position.copy(losa.position);
      g.add(lb);
      const nucleo = new THREE.Mesh(new THREE.BoxGeometry(W - 2 * PROF_EO - 1, FH - 0.25, D - 2 * PROF_NS - 0.6), matNucleo.clone());
      nucleo.position.y = FH / 2 + 0.1;
      g.add(nucleo);
      for (const c of cajas(porPiso.get(p) ?? [])) {
        const mat = new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.9 });
        const malla = new THREE.Mesh(new THREE.BoxGeometry(c.sx, FH - 0.45, c.sz), mat);
        malla.position.set(c.x, FH / 2 + 0.12, c.z);
        malla.castShadow = true;
        malla.userData.id = c.h.id;
        const borde = new THREE.LineSegments(new THREE.EdgesGeometry(malla.geometry), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }));
        borde.position.copy(malla.position);
        // franja de ventana en la fachada exterior
        const vent = new THREE.Mesh(new THREE.PlaneGeometry(c.o === 'ESTE' || c.o === 'OESTE' ? c.sz * 0.8 : c.sx * 0.8, (FH - 0.45) * 0.55),
          new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, opacity: 0.0, side: THREE.DoubleSide }));
        const off = 0.02;
        if (c.o === 'ESTE') { vent.position.set(c.x + c.sx / 2 + off, FH / 2 + 0.25, c.z); vent.rotation.y = Math.PI / 2; }
        if (c.o === 'OESTE') { vent.position.set(c.x - c.sx / 2 - off, FH / 2 + 0.25, c.z); vent.rotation.y = -Math.PI / 2; }
        if (c.o === 'SUR') vent.position.set(c.x, FH / 2 + 0.25, c.z + c.sz / 2 + off);
        if (c.o === 'NORTE') { vent.position.set(c.x, FH / 2 + 0.25, c.z - c.sz / 2 - off); vent.rotation.y = Math.PI; }
        g.add(malla, borde, vent);
        st.nodos.push({ id: c.h.id, malla, borde, luz: vent, piso: p, datos: c.h });
      }
      edificio.add(g);
      st.pisos.set(p, g);
    }
    // techo con letrero
    const techo = new THREE.Mesh(new THREE.BoxGeometry(W + 1.2, 0.35, D + 1.2), matLosa.clone());
    techo.position.y = nPisos * FH + 0.18;
    techo.userData = { y0: techo.position.y };
    edificio.add(techo);
    const tb = new THREE.LineSegments(new THREE.EdgesGeometry(techo.geometry), new THREE.LineBasicMaterial({ color: oro }));
    techo.add(tb);
    const lienzo = document.createElement('canvas');
    lienzo.width = 512; lienzo.height = 96;
    const cx = lienzo.getContext('2d')!;
    cx.fillStyle = '#ecd08a';
    cx.font = '600 64px "Cormorant Garamond Variable", Georgia, serif';
    cx.textAlign = 'center';
    cx.textBaseline = 'middle';
    cx.fillText('H O T E L', 256, 52);
    const letrero = new THREE.Mesh(new THREE.PlaneGeometry(8, 1.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(lienzo), transparent: true }));
    letrero.position.set(0, 1.1, D / 2 + 0.6);
    techo.add(letrero);
    // marquesina de la entrada
    const marq = new THREE.Mesh(new THREE.BoxGeometry(6, 0.15, 2.2), new THREE.MeshStandardMaterial({ color: oro, metalness: 0.7, roughness: 0.3, emissive: oro, emissiveIntensity: 0.25 }));
    marq.position.set(0, 2.9, D / 2 + 1.4);
    edificio.add(marq);

    // interacción
    const ray = new THREE.Raycaster();
    const ptr = new THREE.Vector2();
    let hover: Nodo | null = null;
    let abajo: { x: number; y: number } | null = null;
    const elegibles = () => st.nodos.filter((n) => n.datos.activa && (st.piso == null || n.piso === st.piso)).map((n) => n.malla);
    // habitación bajo el puntero, calculada con la cámara de ese instante
    const tocada = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ptr, camara);
      const hit = ray.intersectObjects(elegibles())[0];
      return hit ? st.nodos.find((n) => n.malla === hit.object) ?? null : null;
    };
    const mover = (e: PointerEvent) => {
      hover = tocada(e);
      renderer.domElement.style.cursor = hover ? 'pointer' : 'grab';
    };
    // un toque de trackpad no siempre mueve el puntero antes del clic: la habitación se busca al bajar y al soltar
    let candidata: Nodo | null = null;
    const bajar = (e: PointerEvent) => { abajo = { x: e.clientX, y: e.clientY }; candidata = tocada(e); controles.autoRotate = false; st.volar = null; };
    const subir = (e: PointerEvent) => {
      if (abajo && Math.hypot(e.clientX - abajo.x, e.clientY - abajo.y) < 8) {
        const n = tocada(e) ?? candidata;
        if (n) { hover = n; elegirRef.current?.(n.id); }
      }
      abajo = null;
      candidata = null;
    };
    const salir = () => { hover = null; };
    renderer.domElement.addEventListener('pointermove', mover);
    renderer.domElement.addEventListener('pointerdown', bajar);
    renderer.domElement.addEventListener('pointerup', subir);
    renderer.domElement.addEventListener('pointerleave', salir);

    // vuelo de cámara hacia un piso (o vista general)
    const volarA = (pos: THREE.Vector3, obj: THREE.Vector3) => {
      st.volar = () => {
        camara.position.lerp(pos, 0.07);
        controles.target.lerp(obj, 0.09);
        if (camara.position.distanceTo(pos) < 0.2) st.volar = null;
      };
    };
    (st as any).volarA = volarA;

    const tam = () => {
      const w = cont.clientWidth, h = cont.clientHeight;
      renderer.setSize(w, h, false);
      camara.aspect = w / h;
      camara.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(tam);
    ro.observe(cont);
    tam();

    const v = new THREE.Vector3();
    const colSel = new THREE.Color(st.colorSel);
    let raf = 0;
    const reloj = new THREE.Clock();
    // a 30 cuadros por segundo y solo si el canvas se ve: la laptop no tiene por qué calentarse
    let visible = true, ultimo = 0;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(cont);
    const colores = new Map<string, THREE.Color>();
    const colorDe = (c: string) => { let x = colores.get(c); if (!x) { x = new THREE.Color(colorToken(c)); colores.set(c, x); } return x; };
    const gris = new THREE.Color(0x30383a), blanco = new THREE.Color(0xffffff), base = new THREE.Color();
    const animar = (ahora = 0) => {
      raf = requestAnimationFrame(animar);
      if (!visible || document.hidden || ahora - ultimo < 33) return;
      ultimo = ahora;
      const t = reloj.getElapsedTime();
      st.volar?.();
      controles.update();
      // pisos: los de arriba del elegido se levantan, los demás se vuelven fantasma
      for (const [p, g] of st.pisos) {
        const yObj = g.userData.y0 + (st.piso != null && p > st.piso ? 7 + (p - st.piso) * 1.5 : 0);
        // los pisos de arriba se levantan y desaparecen; los de abajo quedan como fantasma
        const opObj = st.piso == null || p === st.piso ? 1 : p > st.piso ? 0 : 0.12;
        g.userData.y += (yObj - g.userData.y) * 0.1;
        g.userData.op += (opObj - g.userData.op) * 0.12;
        g.position.y = g.userData.y;
        g.visible = g.userData.op > 0.03;
        g.traverse((o) => {
          const m = (o as THREE.Mesh).material as THREE.Material & { opacity: number; userData: any };
          if (!m || !('opacity' in m)) return;
          if (m.userData.base == null) m.userData.base = m.opacity;
          m.opacity = m.userData.base * g.userData.op;
        });
      }
      techo.userData.op = (techo.userData.op ?? 1) + ((st.piso == null ? 1 : 0) - (techo.userData.op ?? 1)) * 0.12;
      techo.position.y = techo.userData.y0 + (1 - techo.userData.op) * 12;
      techo.visible = techo.userData.op > 0.03;
      techo.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) { m.transparent = true; m.opacity = techo.userData.op; } });
      for (const n of st.nodos) {
        const sel = n.id === st.seleccion;
        const hov = hover?.id === n.id;
        const mat = n.malla.material as THREE.MeshStandardMaterial;
        base.copy(colorDe(n.datos.color));
        if (!n.datos.activa) base.lerp(gris, 0.75);
        mat.color.copy(base);
        mat.emissive.copy(base);
        const pulso = n.datos.pulso ? 0.35 + Math.sin(t * 4) * 0.3 : 0;
        mat.emissiveIntensity = (n.datos.activa ? 0.32 : 0.05) + (hov ? 0.45 : 0) + (sel ? 0.55 : 0) + pulso;
        const escala = sel ? 1.06 : hov ? 1.03 : 1;
        n.malla.scale.lerp(v.set(escala, escala, escala), 0.2);
        n.borde.scale.copy(n.malla.scale);
        const bm = n.borde.material as THREE.LineBasicMaterial;
        bm.color.copy(sel ? colSel.set(oro) : blanco);
        (n.luz.material as THREE.MeshBasicMaterial).opacity = (n.datos.activa ? 0.55 : 0.12) * ((n.malla.material as THREE.Material).opacity);
      }
      renderer.render(escena, camara);
      // etiqueta flotante
      const et = etiqueta.current;
      const foco = hover ?? st.nodos.find((n) => n.id === st.seleccion) ?? null;
      if (et) {
        if (foco) {
          foco.malla.getWorldPosition(v);
          v.y += FH / 2;
          v.project(camara);
          const r = renderer.domElement;
          et.style.display = 'block';
          et.style.left = `${((v.x + 1) / 2) * r.clientWidth}px`;
          et.style.top = `${((1 - v.y) / 2) * r.clientHeight}px`;
          const txt = `<b>${foco.datos.numero}</b>${foco.datos.texto ?? ''}`;
          if (et.innerHTML !== txt) et.innerHTML = txt;
        } else et.style.display = 'none';
      }
    };
    animar();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      controles.dispose();
      renderer.domElement.remove();
      escena.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose?.();
      });
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, tema]);

  // datos nuevos (colores, estado) sin rearmar la escena
  useEffect(() => {
    const m = new Map(habitaciones.map((h) => [h.id, h]));
    for (const n of estado.current.nodos) n.datos = m.get(n.id) ?? n.datos;
  }, [habitaciones]);

  // selección y piso (sin rearmar la escena)
  useEffect(() => { estado.current.seleccion = seleccion ?? null; }, [seleccion]);
  useEffect(() => {
    const st = estado.current;
    st.piso = piso;
    const volarA = (st as any).volarA as ((p: THREE.Vector3, o: THREE.Vector3) => void) | undefined;
    if (!volarA) return;
    if (piso == null) {
      const n = Math.max(...st.habs.map((h) => h.piso), 1);
      volarA(new THREE.Vector3(34, 26, 40), new THREE.Vector3(0, (n * FH) / 2, 0));
    } else {
      const y = (piso - 1) * FH;
      volarA(new THREE.Vector3(22, y + 30, 32), new THREE.Vector3(0, y + 1, 0));
    }
  }, [piso, clave, tema]);
  // si eligen una habitación desde fuera del 3D, ir a su piso
  useEffect(() => {
    if (seleccion == null) return;
    const h = habitaciones.find((x) => x.id === seleccion);
    if (h && piso != null && h.piso !== piso) setPiso(h.piso);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seleccion]);

  return (
    <div className="escena3d" ref={caja} style={alto ? { height: alto } : undefined}>
      <div className="etiqueta3d" ref={etiqueta} style={{ display: 'none' }} />
      <div className="pisos" role="group" aria-label="Pisos">
        <button aria-pressed={piso == null} onClick={() => setPiso(null)} title="Todo el edificio">⌂</button>
        {[...pisos].reverse().map((p) => <button key={p} aria-pressed={piso === p} onClick={() => setPiso(p)} aria-label={`Piso ${p}`}>{p}</button>)}
      </div>
      <span className="ayuda3d">Arrastra para girar · rueda para acercar · toca una habitación</span>
    </div>
  );
}
