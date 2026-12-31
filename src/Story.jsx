import { useScrollProgress } from './scroll.js';

const ARCH = 'M2 298V128C2 96 20 92 24 74C30 52 62 50 74 34C84 22 96 16 100 2C104 16 116 22 126 34C138 50 170 52 176 74C180 92 198 96 198 128V298';

export function Hero() {
  const ref = useScrollProgress();
  return (
    <section className="hero" id="top" ref={ref}>
      <div className="stick">
        <h1>Là où la mode<br />rencontre la foi</h1>
        <div className="niche">
          <div className="window"><img src="/img/rose.webp" alt="Broderie florale d'un tapis AM Modestya" /></div>
          <svg viewBox="0 0 200 300" preserveAspectRatio="none" aria-hidden="true"><path d={ARCH} pathLength="1" /></svg>
        </div>
        <p className="hint">Faites défiler pour découvrir notre histoire</p>
      </div>
    </section>
  );
}

const CHAPTERS = [
  ['Nous sommes deux sœurs jumelles.', 'Même si vous pourriez croire qu’il n’y a qu’une seule personne derrière le compte.'],
  ['Au commencement, il y avait le vêtement.', 'À l’origine, AMMODESTYA lui était entièrement dédiée.'],
  ['Puis nous avons changé de direction.', 'Pour nous consacrer à la création de tote bags et à de magnifiques tapis de prière.'],
  ['Un espace pour la femme musulmane.', 'Des pièces qui l’accompagnent au quotidien, et des rappels autour de notre belle religion.'],
];

export function Story() {
  const ref = useScrollProgress();
  return (
    <section className="story" id="histoire" ref={ref} data-steps={CHAPTERS.length} aria-label="Notre histoire">
      <div className="stick">
        {CHAPTERS.map(([title, text]) => (
          <article key={title}>
            <h2>{title}</h2>
            <p>{text}</p>
          </article>
        ))}
        <div className="thread" aria-hidden="true" />
      </div>
    </section>
  );
}

const DETAILS = [
  ['Des fleurs brodées', 'Alliant finesse, douceur et raffinement.'],
  ['Une couche épaisse et douce', 'Pour un confort optimal pendant la prière.'],
  ['Des finitions raffinées', 'Des détails soignés jusqu’à la dernière frange.'],
];

export function Details() {
  const ref = useScrollProgress();
  return (
    <section className="details" ref={ref} data-steps={DETAILS.length} aria-label="Les détails du tapis">
      <div className="stick">
        <div className="lens"><img src="/img/vert.webp" alt="Détail d'un tapis de prière vert brodé" /></div>
        <div className="captions">
          {DETAILS.map(([title, text]) => (
            <article key={title}>
              <h2>{title}</h2>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
