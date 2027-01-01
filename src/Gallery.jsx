import { useState } from 'react';
import { Zoom, ZoomButton } from './Zoom.jsx';

// Une grande photo et ses vignettes. Remonter le composant (prop key) revient à la première vue.
export function Gallery({ photos, zoomable = true }) {
  const [i, setI] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [src, alt] = photos[i] ?? photos[0];
  return (
    <div className="gallery">
      <div className="frame"><img key={src} src={src} alt={alt} />{zoomable && <ZoomButton onClick={() => setZoom(true)} />}</div>
      {photos.length > 1 && (
        <div className="thumbs">
          {photos.map(([s, a], n) => (
            <button key={s} aria-pressed={s === src} aria-label={a} onClick={() => setI(n)}>
              <img src={s} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
      {zoom && <Zoom photos={photos} start={i} onClose={() => setZoom(false)} />}
    </div>
  );
}
