import { useEffect, useRef } from 'react';

// Écrit dans --p l'avancée (0 à 1) du défilement à travers une section.
export function useScrollProgress() {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    let frame = 0;
    const update = () => {
      frame = 0;
      const { top, height } = el.getBoundingClientRect();
      const run = height - window.innerHeight;
      const p = run > 0 ? Math.min(1, Math.max(0, -top / run)) : 0;
      el.style.setProperty('--p', p.toFixed(4));
      el.dataset.step = String(Math.min(Number(el.dataset.steps || 1) - 1, Math.floor(p * Number(el.dataset.steps || 1))));
    };
    const ask = () => { frame ||= requestAnimationFrame(update); };
    update();
    addEventListener('scroll', ask, { passive: true });
    addEventListener('resize', ask);
    return () => {
      removeEventListener('scroll', ask);
      removeEventListener('resize', ask);
      cancelAnimationFrame(frame);
    };
  }, []);
  return ref;
}
