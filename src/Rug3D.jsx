import { useRef, useState } from 'react';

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
  const drag = useRef(null);
  const angle = useRef({ x: 22, y: -18 });

  const turn = (dx, dy) => {
    angle.current = { x: clamp(angle.current.x + dx, -10, 55), y: angle.current.y + dy }; // tour complet, sans butée
    el.current.style.setProperty('--rx', `${angle.current.x}deg`);
    el.current.style.setProperty('--ry', `${angle.current.y}deg`);
    el.current.classList.add('held');
  };

  const [flipped, setFlipped] = useState(false);
  const flip = () => {
    el.current.classList.add('flipping');
    turn(0, (flipped ? -18 : 162) - angle.current.y);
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
      onPointerDown={(e) => { e.currentTarget.classList.remove('flipping'); drag.current = [e.clientX, e.clientY]; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerUp={() => { drag.current = null; }}
      onPointerCancel={() => { drag.current = null; }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const [x, y] = drag.current;
        drag.current = [e.clientX, e.clientY];
        turn((y - e.clientY) * 0.3, (e.clientX - x) * 0.4);
      }}
      onKeyDown={(e) => {
        const step = { ArrowLeft: [0, -8], ArrowRight: [0, 8], ArrowUp: [8, 0], ArrowDown: [-8, 0] }[e.key];
        if (step) { e.preventDefault(); turn(...step); }
      }}
    >
      <div className="sway">
        <div className="rug" key={rug.id} style={{ '--n': STRIPS, '--img': `url(${rug.flat})`, '--back': rug.back, aspectRatio: `${rug.size[0]} / ${rug.size[1]}` }}>
          <Strip i={0} />
        </div>
      </div>
    </div>
    <button className="flip" aria-pressed={flipped} onClick={flip}>{flipped ? 'Voir l’endroit' : 'Voir l’arrière'}</button>
    </div>
  );
}
