import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ZoomButton } from './Zoom.jsx';

const STRIPS = 24;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

// Bandes emboîtées : chacune pivote sur la précédente, le tapis est roulé puis se déroule.
function Strip({ i }) {
  return (
    <div className="strip" style={{ '--i': i }}>
      {i + 1 < STRIPS && <Strip i={i + 1} />}
    </div>
  );
}

export function Rug3D({ rug }) {
  const el = useRef(null);
  const model = useRef(null);
  const drag = useRef(null);
  const spin = useRef(0); // image d'animation en cours (élan)
  const angle = useRef({ x: 12, y: -18 });
  const [flipped, setFlipped] = useState(false);
  const [full, setFull] = useState(false); // le même tapis 3D, en plein écran
  const sway = useRef(null);
  const [closes, setCloses] = useState(0); // chaque fermeture remet un tapis neuf à l'écran
  const view = useRef({ s: 1, x: 0, y: 0 });
  const pts = useRef(new Map());
  const pinch = useRef(null);
  const tap = useRef(0);

  const paint = () => {
    model.current.style.transform = `rotateX(${angle.current.x}deg) rotateY(${angle.current.y}deg)`;
  };
  // Tour complet, sans butée ; seule l'inclinaison est limitée.
  const turn = (dx, dy) => {
    angle.current = { x: clamp(angle.current.x + dx, -10, 40), y: angle.current.y + dy };
    el.current.classList.add('held');
    paint();
  };
  const settle = () => setFlipped(Math.cos((angle.current.y * Math.PI) / 180) < 0);
  const stop = () => cancelAnimationFrame(spin.current);

  // Zoom : le tapis grandit pour de vrai (les détails restent nets) et se déplace sans sortir de l'écran.
  const zoomTo = (s, x = view.current.x, y = view.current.y) => {
    const next = clamp(s, 1, 3.5);
    sway.current.style.height = `${82 * next}%`;
    const mx = Math.max(0, (model.current.offsetWidth - el.current.clientWidth) / 2);
    const my = Math.max(0, (model.current.offsetHeight - el.current.clientHeight) / 2);
    view.current = { s: next, x: clamp(x, -mx, mx), y: clamp(y, -my, my) };
    sway.current.style.translate = `${view.current.x}px ${view.current.y}px`;
  };

  const open = () => {
    stop();
    el.current.classList.remove('flipping');
    angle.current = { x: 0, y: flipped ? 180 : 0 };
    paint();
    history.pushState({ zoom: true }, ''); // « retour » ferme le zoom au lieu de quitter la page
    setFull(true);
  };
  const close = () => history.back();

  // Sur iPhone, pincer le tapis ne doit pas agrandir toute la page (elle resterait agrandie).
  useEffect(() => {
    const target = full ? document : el.current;
    const block = (e) => e.preventDefault();
    target.addEventListener('gesturestart', block, { passive: false });
    return () => target.removeEventListener('gesturestart', block);
  }, [full]);

  useLayoutEffect(() => {
    if (!full) return;
    zoomTo(1, 0, 0);
    const keys = (e) => e.key === 'Escape' && close();
    const back = () => setFull(false);
    addEventListener('keydown', keys);
    addEventListener('popstate', back);
    document.body.style.overflow = 'hidden';
    return () => {
      removeEventListener('keydown', keys);
      removeEventListener('popstate', back);
      document.body.style.overflow = '';
      view.current = { s: 1, x: 0, y: 0 };
      pts.current.clear();
      drag.current = null;
      pinch.current = null;
      angle.current = { x: 12, y: -18 };
      setFlipped(false);
      setCloses((n) => n + 1);
    };
  }, [full]);

  // Le tapis garde son orientation quand on change de couleur.
  useLayoutEffect(() => { if (el.current.classList.contains('held')) paint(); }, [rug.id]);
  useEffect(() => stop, []);

  const release = (e) => {
    pts.current.delete(e.pointerId);
    pinch.current = null;
    if (!drag.current) return;
    // Élan : le tapis continue un peu puis ralentit.
    let speed = performance.now() - drag.current.t < 80 ? clamp(drag.current.v, -18, 18) : 0;
    drag.current = null;
    const glide = () => {
      if (Math.abs(speed) < 0.3) return settle();
      turn(0, speed);
      speed *= 0.93;
      spin.current = requestAnimationFrame(glide);
    };
    glide();
  };

  const flip = () => {
    stop();
    el.current.classList.add('flipping');
    const half = (((angle.current.y % 360) + 360) % 360);
    turn(0, (flipped ? 342 : 162) - half);
    setFlipped(!flipped);
  };

  return (
    <div className="rugwrap">
    <div
      className={full ? 'rug3d full held' : 'rug3d'}
      style={full ? { background: rug.stage } : undefined}
      ref={el}
      role="img"
      aria-label={`Tapis de prière ${rug.name.toLowerCase()} en 3D. Il tourne à 360 degrés avec le doigt ou les flèches du clavier.`}
      tabIndex={0}
      onPointerDown={(e) => {
        stop();
        e.currentTarget.classList.remove('flipping');
        e.currentTarget.setPointerCapture(e.pointerId);
        pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const now = performance.now();
        if (full && pts.current.size === 2) {
          const [a, b] = [...pts.current.values()];
          pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), s: view.current.s };
          drag.current = null;
          return;
        }
        if (full && now - tap.current < 320) zoomTo(view.current.s > 1.05 ? 1 : 2.4, 0, 0);
        tap.current = now;
        drag.current = { x: e.clientX, y: e.clientY, v: 0, t: now };
      }}
      onWheel={(e) => full && zoomTo(view.current.s * (e.deltaY < 0 ? 1.15 : 0.87))}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerMove={(e) => {
        if (pts.current.has(e.pointerId)) pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pinch.current && pts.current.size >= 2) {
          const [a, b] = [...pts.current.values()];
          return zoomTo((pinch.current.s * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.current.d);
        }
        const d = drag.current;
        if (!d) return;
        // Agrandi : le doigt déplace le tapis au lieu de le tourner.
        if (full && view.current.s > 1.02) {
          zoomTo(view.current.s, view.current.x + e.clientX - d.x, view.current.y + e.clientY - d.y);
          Object.assign(d, { x: e.clientX, y: e.clientY, v: 0 });
          return;
        }
        // Un glissement sur toute la largeur fait un tour complet.
        const dy = ((e.clientX - d.x) * 360) / e.currentTarget.clientWidth;
        const dx = e.pointerType === 'mouse' ? (d.y - e.clientY) * 0.3 : 0;
        Object.assign(d, { x: e.clientX, y: e.clientY, v: dy, t: performance.now() });
        turn(dx, dy);
      }}
      onKeyDown={(e) => {
        const step = { ArrowLeft: [0, -20], ArrowRight: [0, 20], ArrowUp: [8, 0], ArrowDown: [-8, 0] }[e.key];
        if (step) { e.preventDefault(); stop(); turn(...step); settle(); }
      }}
    >
      {!full && <ZoomButton onClick={open} />}
      <div className="sway" ref={sway} key={closes}>
        <div className="rug" ref={model} key={rug.id} style={{ '--n': STRIPS, '--img': `url(${rug.flat})`, aspectRatio: `${rug.size[0]} / ${rug.size[1]}` }}>
          <Strip i={0} />
        </div>
      </div>
    </div>
    {full && (
      <div className="fullbar">
        <button onClick={close}>Fermer</button>
        <span>
          <button onClick={() => zoomTo(view.current.s / 1.5)} aria-label="Réduire">−</button>
          <button onClick={() => zoomTo(view.current.s * 1.5)} aria-label="Agrandir">+</button>
        </span>
      </div>
    )}
    <button className={full ? 'flip over' : 'flip'} aria-pressed={flipped} onClick={flip}>{flipped ? 'Voir l’endroit' : 'Voir l’arrière'}</button>
    </div>
  );
}
