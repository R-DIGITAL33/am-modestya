import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Zoom, ZoomButton } from './Zoom.jsx';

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
  const [zoom, setZoom] = useState(false);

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

  // Le tapis garde son orientation quand on change de couleur.
  useLayoutEffect(() => { if (el.current.classList.contains('held')) paint(); }, [rug.id]);
  useEffect(() => stop, []);

  const release = () => {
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
      className="rug3d"
      ref={el}
      role="img"
      aria-label={`Tapis de prière ${rug.name.toLowerCase()} en 3D. Il tourne à 360 degrés avec le doigt ou les flèches du clavier.`}
      tabIndex={0}
      onPointerDown={(e) => {
        stop();
        e.currentTarget.classList.remove('flipping');
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, v: 0, t: performance.now() };
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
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
      <ZoomButton onClick={() => setZoom(true)} />
      <div className="sway">
        <div className="rug" ref={model} key={rug.id} style={{ '--n': STRIPS, '--img': `url(${rug.flat})`, '--back': rug.back, aspectRatio: `${rug.size[0]} / ${rug.size[1]}` }}>
          <Strip i={0} />
        </div>
      </div>
    </div>
    {zoom && <Zoom photos={rug.photos} onClose={() => setZoom(false)} />}
    <button className="flip" aria-pressed={flipped} onClick={flip}>{flipped ? 'Voir l’endroit' : 'Voir l’arrière'}</button>
    </div>
  );
}
