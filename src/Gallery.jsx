import { useState } from 'react';

// Une grande photo et ses vignettes. Remonter le composant (prop key) revient à la première vue.
export function Gallery({ photos }) {
  const [i, setI] = useState(0);
  const [src, alt] = photos[i] ?? photos[0];
  return (
    <div className="gallery">
      <div className="frame"><img key={src} src={src} alt={alt} /></div>
      {photos.length > 1 && (
        <div className="thumbs">
          {photos.map(([s, a], n) => (
            <button key={s} aria-pressed={s === src} aria-label={a} onClick={() => setI(n)}>
              <img src={s} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
