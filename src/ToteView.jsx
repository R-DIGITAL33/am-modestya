import { useState } from 'react';
import { Gallery } from './Gallery.jsx';
import { TOTE_PHOTOS } from './data.js';

// Femme vue de dos, en voile et abaya. Le sac est découpé dans la vraie photo, à l'échelle (54 cm).
function Worn() {
  return (
    <svg className="worn" viewBox="0 0 420 600" role="img" aria-label="Illustration : le tote bag porté à l’épaule par une femme qui marche">
      <ellipse className="ground" cx="210" cy="578" rx="130" ry="12" />
      <g className="walker">
        <ellipse className="foot left" cx="168" cy="570" rx="20" ry="9" />
        <ellipse className="foot right" cx="228" cy="570" rx="20" ry="9" />
        <path className="abaya" d="M146 150C128 170 124 240 128 300C126 390 108 500 100 562Q200 584 298 562C288 500 272 390 270 300C274 240 270 170 252 150Z" />
        <path className="fold" d="M180 260C176 360 166 470 156 566M222 280C228 380 236 470 246 564" />
        <path className="arm" d="M146 158C124 190 116 270 112 338Q120 348 132 340C136 280 142 220 160 186Z" />
        <path className="veil-shape" d="M199 30C162 30 148 62 150 96C151 128 140 140 122 166C112 196 118 232 130 246Q200 282 270 244C284 226 288 192 276 164C258 140 247 128 248 96C250 62 236 30 199 30Z" />
        <path className="fold" d="M199 112C192 168 186 214 176 260M222 130C232 174 244 208 252 250" />
        <g className="bag">
          <image href="/img/tote-porte.webp" x="166" y="146" width="196" height="216" />
        </g>
      </g>
    </svg>
  );
}

export function ToteView({ zoomable }) {
  const [worn, setWorn] = useState(false);
  return (
    <div className="toteview">
      {worn ? <Worn /> : <Gallery photos={TOTE_PHOTOS} zoomable={zoomable} />}
      <button className="btn ghost" aria-pressed={worn} onClick={() => setWorn(!worn)}>{worn ? 'Revenir aux photos' : 'Le voir porté'}</button>
    </div>
  );
}
