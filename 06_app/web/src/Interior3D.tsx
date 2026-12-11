import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { esDeNoche, pintarVista } from './vista';

// Interior de la habitación armado con piezas simples; la ventana muestra la vista real de esa habitación a la hora elegida.
const AN = 6.4, PR = 7, AL = 3;

function lienzo(w: number, h: number, pintar: (c: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  pintar(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function Interior3D({ numero, piso, tipo, hora, alto = 460 }: { numero: string; piso: number; tipo: string; hora: number; alto?: number }) {
  const caja = useRef<HTMLDivElement>(null);
  const ctl = useRef<{ setHora: (h: number) => void } | null>(null);

  useEffect(() => {
    const cont = caja.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(1.25, window.devicePixelRatio));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    cont.prepend(renderer.domElement);
    const escena = new THREE.Scene();
    escena.background = new THREE.Color(0x050807);
    const camara = new THREE.PerspectiveCamera(58, 1, 0.05, 60);
    camara.position.set(2.1, 1.75, 3.1);
    const controles = new OrbitControls(camara, renderer.domElement);
    controles.target.set(-0.2, 1.1, -0.8);
    controles.enableDamping = true;
    controles.minDistance = 1.5; controles.maxDistance = 4.6;
    controles.minPolarAngle = Math.PI * 0.28; controles.maxPolarAngle = Math.PI * 0.56;
    controles.minAzimuthAngle = -0.85; controles.maxAzimuthAngle = 0.85;
    controles.enablePan = false;

    const mat = (color: number, rough = 0.7, metal = 0, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
    const caja3 = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, padre: THREE.Object3D = escena) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      b.castShadow = true; b.receiveShadow = true;
      padre.add(b);
      return b;
    };

    // ---- superficies ----
    const madera = lienzo(512, 512, (c) => {
      for (let i = 0; i < 16; i++) {
        const t = 60 + Math.random() * 30;
        c.fillStyle = `rgb(${t + 40},${t + 14},${t - 18})`;
        c.fillRect(0, i * 32, 512, 31);
        c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(0, i * 32 + 31, 512, 1);
        for (let k = 0; k < 30; k++) { c.fillStyle = 'rgba(30,15,5,.08)'; c.fillRect(Math.random() * 512, i * 32 + Math.random() * 31, 60 + Math.random() * 120, 1); }
      }
    });
    madera.wrapS = madera.wrapT = THREE.RepeatWrapping;
    madera.repeat.set(2, 2);
    const piso3 = new THREE.Mesh(new THREE.PlaneGeometry(AN, PR), mat(0xffffff, 0.55, 0, { map: madera }));
    piso3.rotation.x = -Math.PI / 2; piso3.receiveShadow = true;
    escena.add(piso3);
    const papel = lienzo(256, 256, (c) => {
      c.fillStyle = '#1c3029'; c.fillRect(0, 0, 256, 256);
      c.strokeStyle = 'rgba(221,183,99,.10)'; c.lineWidth = 2;
      for (let x = 0; x < 256; x += 32) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 256); c.stroke(); }
    });
    papel.wrapS = papel.wrapT = THREE.RepeatWrapping; papel.repeat.set(4, 2);
    const matPared = mat(0xffffff, 0.9, 0, { map: papel });
    const pared = (w: number, x: number, z: number, ry: number) => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, AL), matPared);
      p.position.set(x, AL / 2, z); p.rotation.y = ry; p.receiveShadow = true;
      escena.add(p);
    };
    pared(PR, -AN / 2, 0, Math.PI / 2);
    pared(PR, AN / 2, 0, -Math.PI / 2);
    pared(AN, 0, PR / 2, Math.PI);
    const techo = new THREE.Mesh(new THREE.PlaneGeometry(AN, PR), mat(0xe9e1cf, 1));
    techo.rotation.x = Math.PI / 2; techo.position.y = AL;
    escena.add(techo);
    // zócalo y moldura dorada
    const oro = mat(0xc79d45, 0.3, 0.8);
    caja3(AN, 0.12, 0.04, mat(0x0d1a15), 0, 0.06, PR / 2 - 0.02);
    caja3(0.04, 0.12, PR, mat(0x0d1a15), -AN / 2 + 0.02, 0.06, 0);
    caja3(0.04, 0.12, PR, mat(0x0d1a15), AN / 2 - 0.02, 0.06, 0);
    caja3(0.03, 0.04, PR, oro, -AN / 2 + 0.02, AL - 0.25, 0);
    caja3(0.03, 0.04, PR, oro, AN / 2 - 0.02, AL - 0.25, 0);

    // ---- pared de la ventana ----
    const zv = -PR / 2;
    const vw = 4.2, vh = 2.05, vy = 1.45;
    const matMuro = mat(0x1c3029, 0.9);
    caja3(AN, vy - vh / 2, 0.2, matMuro, 0, (vy - vh / 2) / 2, zv);
    caja3(AN, AL - (vy + vh / 2), 0.2, matMuro, 0, (AL + vy + vh / 2) / 2, zv);
    caja3((AN - vw) / 2, vh, 0.2, matMuro, -(AN + vw) / 4, vy, zv);
    caja3((AN - vw) / 2, vh, 0.2, matMuro, (AN + vw) / 4, vy, zv);
    const marco = mat(0x0b0f0d, 0.4, 0.6);
    caja3(vw, 0.06, 0.08, marco, 0, vy - vh / 2, zv + 0.06);
    caja3(vw, 0.06, 0.08, marco, 0, vy + vh / 2, zv + 0.06);
    for (const x of [-vw / 2, -vw / 6, vw / 6, vw / 2]) caja3(0.05, vh, 0.08, marco, x, vy, zv + 0.06);
    caja3(vw + 0.3, 0.06, 0.32, mat(0xd8cdb4, 0.5), 0, vy - vh / 2 - 0.03, zv + 0.14);
    // paisaje
    const cv = document.createElement('canvas');
    cv.width = 1600; cv.height = 900;
    const texVista = new THREE.CanvasTexture(cv);
    texVista.colorSpace = THREE.SRGBColorSpace;
    const vista = new THREE.Mesh(new THREE.PlaneGeometry(vw * 2.6, vh * 2.6), new THREE.MeshBasicMaterial({ map: texVista }));
    vista.position.set(0, vy + 0.2, zv - 2.2);
    escena.add(vista);
    // vidrio con reflejo leve
    const vidrio = new THREE.Mesh(new THREE.PlaneGeometry(vw, vh), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.06, roughness: 0.05, metalness: 0.2 }));
    vidrio.position.set(0, vy, zv + 0.02);
    escena.add(vidrio);
    // cortinas
    const tela = mat(0x6b1f2a, 0.95);
    for (const lado of [-1, 1]) for (let i = 0; i < 5; i++) {
      const c = caja3(0.13, AL - 0.3, 0.12 + (i % 2) * 0.06, tela, lado * (vw / 2 + 0.2 + i * 0.12), (AL - 0.3) / 2 + 0.02, zv + 0.25);
      c.castShadow = false;
    }
    caja3(AN - 0.2, 0.05, 0.05, oro, 0, AL - 0.18, zv + 0.25);

    // ---- muebles ----
    const nogal = mat(0x3a2416, 0.55);
    const blanco = mat(0xf4efe6, 0.85);
    const verde = mat(0x1f4a3a, 0.9);
    const lamparas: THREE.PointLight[] = [];
    const lampara = (x: number, y: number, z: number) => {
      caja3(0.12, 0.32, 0.12, oro, x, y + 0.16, z);
      const pant = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.24, 0.3, 24, 1, true), mat(0xf6e3b0, 0.9, 0, { emissive: 0xffc777, emissiveIntensity: 0.6, side: THREE.DoubleSide }));
      pant.position.set(x, y + 0.45, z);
      escena.add(pant);
      const l = new THREE.PointLight(0xffb866, 6, 5.5, 2);
      l.position.set(x, y + 0.42, z);
      l.castShadow = true;
      l.shadow.mapSize.set(512, 512);
      escena.add(l);
      lamparas.push(l);
    };
    const cama = (ancho: number, z: number) => {
      const largo = 2.1, x0 = -AN / 2 + largo / 2 + 0.08;
      caja3(largo, 0.32, ancho, nogal, x0, 0.2, z);
      caja3(largo - 0.05, 0.26, ancho - 0.05, blanco, x0, 0.49, z);
      caja3(largo * 0.62, 0.08, ancho + 0.04, verde, x0 + largo * 0.18, 0.64, z);
      caja3(0.12, 1.25, ancho + 0.2, mat(0x10241c, 0.8), -AN / 2 + 0.06, 0.66, z);
      for (let i = 0; i < Math.max(1, Math.round(ancho / 0.8)); i++) {
        const pz = z - ancho / 2 + (ancho / Math.max(1, Math.round(ancho / 0.8))) * (i + 0.5);
        const p = caja3(0.36, 0.16, Math.min(0.62, ancho / Math.round(ancho / 0.8) - 0.08), blanco, -AN / 2 + 0.38, 0.7, pz);
        p.rotation.z = -0.25;
      }
    };
    const velador = (z: number) => { caja3(0.48, 0.55, 0.48, nogal, -AN / 2 + 0.3, 0.28, z); caja3(0.03, 0.03, 0.2, oro, -AN / 2 + 0.55, 0.42, z); lampara(-AN / 2 + 0.3, 0.56, z); };
    const t = tipo.toUpperCase();
    if (t === 'SIMPLE') { cama(1.05, -0.7); velador(0.25); }
    else if (t === 'DOBLE') { cama(1.05, -1.75); cama(1.05, 0.45); velador(-0.65); velador(1.35); }
    else { cama(1.9, -0.6); velador(-1.95); velador(0.75); }
    // cuadro sobre el respaldo
    const arte = lienzo(400, 260, (c) => {
      const g = c.createLinearGradient(0, 0, 400, 260); g.addColorStop(0, '#0d1a15'); g.addColorStop(1, '#2b4d40');
      c.fillStyle = g; c.fillRect(0, 0, 400, 260);
      c.strokeStyle = '#ddb763'; c.lineWidth = 3;
      for (let i = 0; i < 7; i++) { c.beginPath(); c.arc(200, 300, 60 + i * 26, Math.PI, 0); c.stroke(); }
      c.fillStyle = '#ecd08a'; c.beginPath(); c.arc(290, 80, 24, 0, Math.PI * 2); c.fill();
    });
    const zc = t === 'DOBLE' ? -0.65 : t === 'SIMPLE' ? -0.7 : -0.6;
    caja3(0.04, 0.82, 1.24, oro, -AN / 2 + 0.03, 1.95, zc);
    const cuadro = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 0.72), new THREE.MeshStandardMaterial({ map: arte, roughness: 0.6 }));
    cuadro.position.set(-AN / 2 + 0.06, 1.95, zc); cuadro.rotation.y = Math.PI / 2;
    escena.add(cuadro);
    // escritorio con silla y lámpara
    caja3(0.62, 0.05, 1.4, nogal, AN / 2 - 0.36, 0.76, 0.6);
    for (const dz of [-0.62, 0.62]) caja3(0.55, 0.74, 0.05, nogal, AN / 2 - 0.36, 0.37, 0.6 + dz);
    caja3(0.5, 0.06, 0.5, verde, AN / 2 - 1.0, 0.48, 0.6);
    caja3(0.06, 0.55, 0.5, verde, AN / 2 - 1.24, 0.78, 0.6);
    lampara(AN / 2 - 0.36, 0.78, 1.05);
    // ropero
    caja3(0.62, 2.3, 1.6, nogal, AN / 2 - 0.32, 1.15, PR / 2 - 1.0);
    caja3(0.02, 2.1, 0.02, oro, AN / 2 - 0.64, 1.15, PR / 2 - 1.0);
    // alfombra
    const alf = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.0), mat(0x5a1a24, 1));
    alf.rotation.x = -Math.PI / 2; alf.position.set(0.4, 0.01, 1.0);
    alf.receiveShadow = true;
    escena.add(alf);
    if (t === 'SUITE' || t === 'MATRIMONIAL') {
      // sillón junto a la ventana
      caja3(0.9, 0.42, 0.85, verde, AN / 2 - 1.2, 0.21, -2.4);
      caja3(0.9, 0.5, 0.15, verde, AN / 2 - 1.2, 0.62, -2.75);
      if (t === 'SUITE') {
        caja3(2.1, 0.42, 0.85, verde, 0.6, 0.21, 2.6);
        caja3(2.1, 0.5, 0.18, verde, 0.6, 0.62, 2.95);
        caja3(1.1, 0.04, 0.6, mat(0x111111, 0.15, 0.4), 0.6, 0.42, 1.6);
        caja3(0.9, 0.4, 0.4, oro, 0.6, 0.2, 1.6);
        lampara(1.95, 0.0, 2.8);
      }
    }
    // lámpara de techo
    const aranha = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 16), mat(0xf6e3b0, 0.4, 0, { emissive: 0xffd28a, emissiveIntensity: 0.8 }));
    aranha.position.set(0.3, AL - 0.4, 0.4);
    escena.add(aranha);
    const luzTecho = new THREE.PointLight(0xffd8a0, 8, 9, 2);
    luzTecho.position.copy(aranha.position);
    escena.add(luzTecho);

    // ---- luz del día por la ventana ----
    const amb = new THREE.HemisphereLight(0xbcd0ff, 0x2a1c10, 0.3);
    escena.add(amb);
    const dia = new THREE.DirectionalLight(0xfff0d6, 2.4);
    dia.position.set(1.5, 4, zv - 4);
    dia.target.position.set(0, 0, 1);
    dia.castShadow = true;
    dia.shadow.mapSize.set(1024, 1024);
    dia.shadow.camera.left = -5; dia.shadow.camera.right = 5; dia.shadow.camera.top = 5; dia.shadow.camera.bottom = -5;
    escena.add(dia, dia.target);

    const setHora = (h: number) => {
      pintarVista(cv.getContext('2d')!, cv.width, cv.height, numero, piso, h);
      texVista.needsUpdate = true;
      const noche = esDeNoche(h);
      const k = noche ? 0 : Math.sin(Math.PI * Math.min(1, Math.max(0, (h - 6.3) / 12.8)));
      dia.intensity = 0.2 + k * 3.2;
      dia.color.set(h > 16.5 || h < 8 ? 0xffb37a : 0xfff0d6);
      amb.intensity = 0.15 + k * 0.5;
      lamparas.forEach((l) => { l.intensity = noche ? 9 : 2.5; });
      luzTecho.intensity = noche ? 7 : 1.2;
      renderer.toneMappingExposure = noche ? 1.25 : 1.0;
    };
    setHora(hora);
    ctl.current = { setHora };

    const tam = () => { const w = cont.clientWidth, hh = cont.clientHeight; renderer.setSize(w, hh, false); camara.aspect = w / hh; camara.updateProjectionMatrix(); };
    const ro = new ResizeObserver(tam);
    ro.observe(cont);
    tam();
    let raf = 0;
    let ultimo = 0;
    const animar = (ahora = 0) => { raf = requestAnimationFrame(animar); if (document.hidden || ahora - ultimo < 33) return; ultimo = ahora; controles.update(); renderer.render(escena, camara); };
    animar();
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); controles.dispose(); renderer.domElement.remove();
      escena.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const mt = m.material as THREE.Material | undefined; (mt as any)?.map?.dispose?.(); mt?.dispose?.(); });
      renderer.dispose();
      ctl.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [numero, piso, tipo]);

  useEffect(() => { ctl.current?.setHora(hora); }, [hora]);

  return (
    <div className="escena3d" ref={caja} style={{ height: alto }}>
      <span className="ayuda3d">Arrastra para mirar la habitación</span>
    </div>
  );
}
