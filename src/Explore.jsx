import { useState } from 'react';

// Le tapis à plat, avec trois points à toucher qui montrent un détail de près.
const POINTS = [
  { id: 'satin', x: 50, y: 53, title: 'Le centre satiné', text: 'Doux et lumineux, au milieu du tapis.', alt: 'Gros plan sur le satin du centre' },
  { id: 'broderie', x: 19, y: 30, title: 'Les côtés brodés', text: 'Des fleurs brodées et des arabesques en relief encadrent le satin.', alt: 'Gros plan sur les fleurs brodées et les arabesques' },
  { id: 'franges', x: 50, y: 96, title: 'Les franges', text: 'Elles soulignent les deux extrémités.', alt: 'Gros plan sur les franges' },
];

export function Explore() {
  const [open, setOpen] = useState('broderie');
  const point = POINTS.find((p) => p.id === open);
  return (
    <section className="explore">
      <h2>Le tapis à explorer</h2>
      <p>Touchez un point pour le voir de près.</p>
      <div className="inside">
        <div className="map">
          <img src="/img/plat-rose.webp" alt="Le tapis de prière rose, vu à plat" loading="lazy" />
          {POINTS.map((p) => (
            <button key={p.id} type="button" className="dot" style={{ left: `${p.x}%`, top: `${p.y}%` }} aria-pressed={p.id === open} aria-label={p.title} onClick={() => setOpen(p.id)} />
          ))}
        </div>
        <figure key={point.id} aria-live="polite">
          <img src={`/img/detail-${point.id}.webp`} alt={point.alt} />
          <figcaption><b>{point.title}</b>{point.text}</figcaption>
        </figure>
      </div>
      <p className="summing">120 × 70 cm, lavable à 30 °C, importé de Turquie.</p>
    </section>
  );
}
