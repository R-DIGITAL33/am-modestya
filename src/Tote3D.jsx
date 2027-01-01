import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

// Unité = 1 cm. Dimensions réelles du tote : 54 x 35, anses de 30.
const H = 35;
const HALF = 27;
const RINGS = 24;
const SIDES = 48; // pair : la première moitié du tour est le devant
const PINK = '#ef9ab2';
const mix = THREE.MathUtils.lerp;

const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.92, ...extra });

// Forme du sac à la hauteur v (0 = fond, 1 = ouverture), selon le remplissage f.
function point(t, v, f, out) {
  const c = Math.cos(t);
  const s = Math.sin(t);
  const a = HALF * mix(1, 0.95 + 0.05 * (1 - v), f);
  const full = 8.5 * Math.pow(Math.sin(Math.PI * (0.16 + v * 0.72)), 0.6);
  const b = mix(0.55 + 0.25 * Math.sin(t * 5 + v * 7), full, f);
  return out.set(
    a * Math.sign(c) * Math.abs(c) ** 0.42,
    v * H - f * v * 1.6 * Math.sin(t) ** 2,
    b * Math.sign(s) * Math.abs(s) ** 0.6,
  );
}

function panel(from, to) {
  const g = new THREE.BufferGeometry();
  const n = to - from;
  const index = [];
  for (let j = 0; j < RINGS; j++) {
    for (let i = 0; i < n; i++) {
      const p = j * (n + 1) + i;
      index.push(p, p + n + 1, p + 1, p + 1, p + n + 1, p + n + 2);
    }
  }
  g.setIndex(index);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((RINGS + 1) * (n + 1) * 3), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((RINGS + 1) * (n + 1) * 2), 2));
  g.userData = { from, n };
  return g;
}

function shape(g, f) {
  const { from, n } = g.userData;
  const v3 = new THREE.Vector3();
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let j = 0; j <= RINGS; j++) {
    for (let i = 0; i <= n; i++) {
      const k = j * (n + 1) + i;
      point(((from + i) / SIDES) * Math.PI * 2, j / RINGS, f, v3);
      pos.setXYZ(k, v3.x, v3.y, v3.z);
      uv.setXY(k, (v3.x + HALF) / (HALF * 2), j / RINGS);
    }
  }
  pos.needsUpdate = uv.needsUpdate = true;
  g.computeVertexNormals();
}

// Toile rose avec un léger grain, et le lettrage relevé sur la photo du vrai sac.
function fabric(letters) {
  const c = document.createElement('canvas');
  c.width = 1080;
  c.height = 700;
  const x = c.getContext('2d');
  x.fillStyle = PINK;
  x.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 9000; i++) {
    x.fillStyle = i % 2 ? 'rgba(255,255,255,.09)' : 'rgba(120,20,60,.07)';
    x.fillRect(Math.random() * c.width, Math.random() * c.height, i % 3 ? 5 : 1.5, i % 3 ? 1.5 : 5);
  }
  if (letters) {
    const w = 520;
    const h = (w * letters.height) / letters.width;
    x.drawImage(letters, (c.width - w) / 2, c.height * 0.57 - h / 2, w, h);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Silhouette sans visage, en abaya et voile, pour donner l'échelle.
function silhouette() {
  const group = new THREE.Group();
  const lathe = (pts, color, depth) => {
    const m = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 48), mat(color, { side: THREE.DoubleSide, transparent: true }));
    m.scale.z = depth;
    group.add(m);
    return m;
  };
  lathe([[0, 2], [25, 2], [21, 30], [16.5, 70], [14.5, 95], [16, 114], [19, 126], [17, 133], [6, 139]], '#4a1a2a', 0.62);
  lathe([[21.5, 113], [20, 124], [16, 133], [10.5, 141], [11.6, 150], [11.2, 158], [8, 164], [0, 167]], '#d9b8ae', 0.72);
  const ball = (color, scale, position) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), mat(color, { transparent: true }));
    m.scale.set(...scale);
    m.position.set(...position);
    group.add(m);
    return m;
  };
  ball('#c99a80', [6, 8, 3], [0, 152, 6.6]);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 3, 54, 20), mat('#431726', { transparent: true }));
    arm.position.set(side * 18.5, 103, 0);
    arm.rotation.z = side * 0.07;
    group.add(arm);
    ball('#c99a80', [2.2, 4, 1.6], [side * 20.5, 73, 0]);
  }
  const feet = [-1, 1].map((side) => ball('#2a0c16', [4.5, 2.5, 9], [side * 7, 2, 7]));
  return { group, feet };
}

function contents() {
  const group = new THREE.Group();
  const add = (geometry, color, position, rotation = [0, 0, 0]) => {
    const m = new THREE.Mesh(geometry, mat(color));
    m.position.set(...position);
    m.rotation.set(...rotation);
    group.add(m);
  };
  add(new THREE.BoxGeometry(15, 24, 4), '#5b1e31', [-11, 26, 1.5], [0, 0, 0.14]);
  add(new THREE.BoxGeometry(13, 21, 3), '#f6ead0', [-6, 25, -2], [0, 0, -0.06]);
  add(new THREE.CapsuleGeometry(4.2, 15, 8, 20), '#c9a99a', [10, 31, 0], [0, 0, 1.25]);
  add(new THREE.CylinderGeometry(3.6, 3.6, 24, 24), '#fbf6ee', [18, 25, -1], [0, 0, -0.1]);
  add(new THREE.CylinderGeometry(2, 2, 3, 20), '#b89463', [19.4, 38.5, -1], [0, 0, -0.1]);
  return group;
}

function build(canvas, letters) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 1, 2000);
  scene.add(new THREE.HemisphereLight('#fff8f4', '#a87786', 2));
  const sun = new THREE.DirectionalLight('#ffffff', 1.3);
  sun.position.set(60, 140, 120);
  scene.add(sun);

  const root = new THREE.Group();
  scene.add(root);
  const print = fabric(letters);
  const plain = fabric(null);
  const front = panel(0, SIDES / 2);
  const back = panel(SIDES / 2, SIDES);
  const bag = new THREE.Group();
  bag.add(new THREE.Mesh(front, mat('#ffffff', { map: print })), new THREE.Mesh(back, mat('#ffffff', { map: plain })));
  const inside = mat('#c9718c', { side: THREE.BackSide });
  bag.add(new THREE.Mesh(front, inside), new THREE.Mesh(back, inside));
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(1, 48), mat('#d9819c', { side: THREE.DoubleSide }));
  bottom.rotation.x = -Math.PI / 2;
  bottom.position.y = 0.2;
  const strap = mat('#ea8faa');
  const handles = [new THREE.Mesh(undefined, strap), new THREE.Mesh(undefined, strap)];
  const stuff = contents();
  bag.add(bottom, stuff, ...handles);
  const person = silhouette();
  root.add(person.group, bag);

  const shade = document.createElement('canvas');
  shade.width = shade.height = 128;
  const sx = shade.getContext('2d');
  const gradient = sx.createRadialGradient(64, 64, 4, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(58,15,29,.35)');
  gradient.addColorStop(1, 'rgba(58,15,29,0)');
  sx.fillStyle = gradient;
  sx.fillRect(0, 0, 128, 128);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shade), transparent: true, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);

  let fill = 0;
  let worn = 0;
  let shaped = -1;
  const shoulder = new THREE.Vector3(18.5, 134, 0);

  function draw(time, goal, yaw, still) {
    const ease = still ? 1 : 0.07;
    fill += (goal.fill - fill) * ease;
    worn += (goal.worn - worn) * ease;
    const walk = still ? 0 : Math.sin(time * 3.4) * worn;

    bag.position.set(26 * worn, 65 * worn + Math.abs(walk) * 1.4, walk * 1.8);
    bag.rotation.set(walk * 0.03, 1.02 * worn, 0);

    if (Math.abs(fill - shaped) > 0.002) {
      shaped = fill;
      shape(front, fill);
      shape(back, fill);
    }
    bottom.scale.set(HALF * 0.9, mix(0.4, 6, fill), 1);
    stuff.visible = fill > 0.04;
    stuff.position.y = (fill - 1) * 22;
    stuff.scale.z = Math.max(0.05, fill);

    // Les anses restent accrochées à l'épaule quand le sac est porté.
    bag.updateMatrix();
    const apex = shoulder.clone().applyMatrix4(bag.matrix.clone().invert());
    const edge = mix(0.8, 6, fill);
    handles.forEach((h, i) => {
      const s = i ? -1 : 1;
      const z = s * edge;
      const at = (x, y0, z0, x1, y1, z1) => new THREE.Vector3(mix(x, x1, worn), mix(y0, y1, worn), mix(z0, z1, worn));
      const lift = mix(0, 1, worn);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-10, H - 4, z),
        new THREE.Vector3(-10, H, z),
        at(-9, 55, z * 1.5, -6, mix(H, apex.y, 0.6), mix(z, apex.z, 0.6)),
        at(0, 65 - i * 2, z * 2, -2.5 * lift, apex.y + 0.6, apex.z + s * 1.2),
        at(9, 55, z * 1.5, 6, mix(H, apex.y, 0.6), mix(z, apex.z, 0.6)),
        new THREE.Vector3(10, H, z),
        new THREE.Vector3(10, H - 4, z),
      ]);
      h.geometry.dispose();
      h.geometry = new THREE.TubeGeometry(curve, 48, 0.85, 8);
    });

    person.group.visible = worn > 0.03;
    person.group.traverse((o) => { if (o.material) o.material.opacity = Math.min(1, worn * 1.2); });
    person.group.position.y = Math.abs(walk) * 0.9;
    person.feet.forEach((foot, i) => { foot.position.z = 7 + (i ? -walk : walk) * 4; });
    floor.scale.set(mix(74, 80, worn), mix(30, 60, worn), 1);

    root.rotation.y = yaw - 0.45 * worn + (still || goal.held ? 0 : Math.sin(time * 0.6) * 0.18 * (1 - worn));

    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    const tall = mix(76, 196, worn);
    const wide = mix(66, 90, worn);
    const dist = Math.max(tall, wide / camera.aspect) / 2 / Math.tan(THREE.MathUtils.degToRad(14));
    const middle = mix(31, 84, worn);
    camera.position.set(0, middle + dist * 0.16, dist);
    camera.lookAt(0, middle, 0);
    renderer.render(scene, camera);
  }

  function dispose() {
    scene.traverse((o) => {
      o.geometry?.dispose();
      o.material?.map?.dispose();
      o.material?.dispose();
    });
    renderer.dispose();
  }

  return { draw, dispose };
}

const MODES = [
  ['vide', 'Vide', { fill: 0, worn: 0 }],
  ['rempli', 'Rempli', { fill: 1, worn: 0 }],
  ['porte', 'Porté', { fill: 0.75, worn: 1 }],
];

export default function Tote3D() {
  const canvas = useRef(null);
  const [mode, setMode] = useState('vide');
  const [broken, setBroken] = useState(false);
  const goal = useRef({ ...MODES[0][2] });
  const drag = useRef({ x: null, yaw: 0 });

  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let scene;
    let frame = 0;
    let seen = false;
    let alive = true;
    const tick = (ms) => {
      scene.draw(ms / 1000, { ...goal.current, held: drag.current.held }, drag.current.yaw, still);
      frame = seen ? requestAnimationFrame(tick) : 0;
    };
    const start = () => { if (scene && seen && !frame) frame = requestAnimationFrame(tick); };
    // Rien ne tourne quand le sac est hors de l'écran (batterie).
    const watcher = new IntersectionObserver(([e]) => { seen = e.isIntersecting; start(); });
    watcher.observe(canvas.current);
    const letters = new Image();
    const ready = () => {
      if (!alive || scene) return;
      try {
        scene = build(canvas.current, letters.naturalWidth ? letters : null);
        start();
      } catch {
        setBroken(true); // pas de 3D sur cet appareil : on montre la photo
      }
    };
    letters.onload = letters.onerror = ready;
    letters.src = '/img/pray.png';
    return () => {
      alive = false;
      watcher.disconnect();
      cancelAnimationFrame(frame);
      scene?.dispose();
    };
  }, []);

  if (broken) return <img className="tote-photo" src="/img/tote-1.webp" alt="Tote bag rose Pray about it" />;

  return (
    <div className="tote3d">
      <canvas
        ref={canvas}
        tabIndex={0}
        role="img"
        aria-label={`Tote bag en 3D, vue ${MODES.find((m) => m[0] === mode)[1].toLowerCase()}. Les flèches gauche et droite le font pivoter.`}
        onPointerDown={(e) => { drag.current.x = e.clientX; drag.current.held = true; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => {
          if (drag.current.x === null) return;
          drag.current.yaw += (e.clientX - drag.current.x) * 0.012;
          drag.current.x = e.clientX;
        }}
        onPointerUp={() => { drag.current.x = null; }}
        onPointerCancel={() => { drag.current.x = null; }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') drag.current.yaw -= 0.25;
          if (e.key === 'ArrowRight') drag.current.yaw += 0.25;
        }}
      />
      <div className="modes" role="group" aria-label="Vue du sac">
        {MODES.map(([id, name, value]) => (
          <button key={id} aria-pressed={mode === id} onClick={() => { setMode(id); goal.current = { ...value }; drag.current.yaw = 0; drag.current.held = false; }}>
            {name}
          </button>
        ))}
      </div>
      <p className="tip">Illustration 3D. Glissez pour tourner.</p>
    </div>
  );
}
