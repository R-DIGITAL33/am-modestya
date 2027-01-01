import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const MAX = 4;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const middle = (pts) => {
  const list = [...pts.values()];
  return [list.reduce((s, p) => s + p.x, 0) / list.length, list.reduce((s, p) => s + p.y, 0) / list.length];
};
const spread = (pts) => {
  const [a, b] = [...pts.values()];
  return Math.hypot(a.x - b.x, a.y - b.y);
};

// Plein écran : pincer pour zoomer, glisser pour se déplacer, double-toucher pour agrandir d'un coup.
export function Zoom({ photos, start = 0, onClose }) {
  const [i, setI] = useState(start);
  const [big, setBig] = useState(false);
  const img = useRef(null);
  const view = useRef({ s: 1, x: 0, y: 0 });
  const pts = useRef(new Map());
  const grab = useRef(null);
  const tap = useRef(0);

  const paint = () => {
    const { s, x, y } = view.current;
    img.current.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
    setBig(s > 1.05);
  };

  // Empêche de perdre la photo hors de l'écran.
  const fit = () => {
    const { width, height } = img.current.getBoundingClientRect();
    const box = img.current.parentElement.getBoundingClientRect();
    const mx = Math.max(0, (width - box.width) / 2);
    const my = Math.max(0, (height - box.height) / 2);
    view.current.x = clamp(view.current.x, -mx, mx);
    view.current.y = clamp(view.current.y, -my, my);
  };

  const zoomTo = (s, cx, cy) => {
    const v = view.current;
    const box = img.current.parentElement.getBoundingClientRect();
    const ox = cx - box.left - box.width / 2;
    const oy = cy - box.top - box.height / 2;
    const next = clamp(s, 1, MAX);
    const k = next / v.s;
    v.x = ox - (ox - v.x) * k;
    v.y = oy - (oy - v.y) * k;
    v.s = next;
    if (next === 1) Object.assign(v, { x: 0, y: 0 });
    fit();
    paint();
  };

  const reset = () => { view.current = { s: 1, x: 0, y: 0 }; paint(); };

  useEffect(() => {
    const keys = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === '+' || e.key === '=') zoomTo(view.current.s * 1.5, innerWidth / 2, innerHeight / 2);
      if (e.key === '-') zoomTo(view.current.s / 1.5, innerWidth / 2, innerHeight / 2);
    };
    addEventListener('keydown', keys);
    const stopScroll = (e) => e.preventDefault();
    addEventListener('touchmove', stopScroll, { passive: false });
    return () => { removeEventListener('keydown', keys); removeEventListener('touchmove', stopScroll); };
  }, [onClose]);

  const [src, alt] = photos[i];

  // Posé directement sur la page : un bloc animé autour ne peut plus l'enfermer.
  return createPortal(
    <div className="zoom" role="dialog" aria-modal="true" aria-label={`Photo en grand : ${alt}`}>
      <div
        className="pane"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pts.current.size === 2) grab.current = { d: spread(pts.current), s: view.current.s };
          else {
            grab.current = null;
            const now = performance.now();
            if (now - tap.current < 320) zoomTo(view.current.s > 1.05 ? 1 : 2.6, e.clientX, e.clientY);
            tap.current = now;
          }
        }}
        onPointerMove={(e) => {
          const was = pts.current.get(e.pointerId);
          if (!was) return;
          pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pts.current.size >= 2 && grab.current) {
            const [cx, cy] = middle(pts.current);
            zoomTo((grab.current.s * spread(pts.current)) / grab.current.d, cx, cy);
          } else if (view.current.s > 1.05) {
            view.current.x += e.clientX - was.x;
            view.current.y += e.clientY - was.y;
            fit();
            paint();
          }
        }}
        onPointerUp={(e) => { pts.current.delete(e.pointerId); grab.current = null; }}
        onPointerCancel={(e) => { pts.current.delete(e.pointerId); grab.current = null; }}
        onWheel={(e) => zoomTo(view.current.s * (e.deltaY < 0 ? 1.15 : 0.87), e.clientX, e.clientY)}
      >
        <img ref={img} key={src} src={src} alt={alt} draggable="false" onLoad={reset} />
      </div>

      <div className="zoombar">
        <button className="link" onClick={onClose}>Fermer</button>
        <p>{big ? 'Glissez pour vous déplacer' : 'Pincez ou touchez deux fois pour zoomer'}</p>
        <span>
          <button onClick={() => zoomTo(view.current.s / 1.6, innerWidth / 2, innerHeight / 2)} aria-label="Réduire">−</button>
          <button onClick={() => zoomTo(view.current.s * 1.6, innerWidth / 2, innerHeight / 2)} aria-label="Agrandir">+</button>
        </span>
      </div>

      {photos.length > 1 && (
        <div className="thumbs">
          {photos.map(([s, a], n) => (
            <button key={s} aria-pressed={n === i} aria-label={a} onClick={() => { setI(n); reset(); }}>
              <img src={s} alt="" />
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body
  );
}

// Bouton loupe posé sur une image.
export function ZoomButton({ onClick }) {
  return (
    <button type="button" className="loupe" onPointerDown={(e) => e.stopPropagation()} onClick={onClick} aria-label="Voir les détails en grand">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M16 16l5 5M11 8v6M8 11h6" /></svg>
    </button>
  );
}
