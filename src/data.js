const shots = (slug, name) => [1, 2, 3].map((n) => [`/img/${slug}-${n}.webp`, `Tapis de prière ${name}, photo ${n}`]);

// size : dimensions de l'image à plat, pour garder les proportions du tapis en 3D.
export const RUGS = [
  { id: 'tapis-rose', name: 'Rose', dot: '#d9b4b4', stage: '#f7e0e1', ribbon: '#eda9c1', back: '#e9c3cb', flat: '/img/plat-rose.webp', size: [507, 929], photos: shots('rose', 'rose') },
  { id: 'tapis-vert', name: 'Vert', dot: '#a9b39a', stage: '#e3eadc', ribbon: '#9fb58d', back: '#bdcab0', flat: '/img/plat-vert.webp', size: [729, 1403], photos: shots('vert', 'vert') },
  { id: 'tapis-creme', name: 'Crème', dot: '#e6dabb', stage: '#f6efd8', ribbon: '#dcc488', back: '#e9ddbb', flat: '/img/plat-creme.webp', size: [780, 1305], photos: [['/img/creme-4.webp', 'Tapis de prière crème à plat'], ...shots('creme', 'crème')] },
  { id: 'tapis-bleu', name: 'Bleu', dot: '#b5d3e0', stage: '#dcebf1', ribbon: '#92bed6', back: '#c2dbe6', flat: '/img/plat-bleu.webp', size: [700, 1364], photos: shots('bleu', 'bleu') },
  { id: 'tapis-violet', name: 'Violet', dot: '#a89595', stage: '#ebe2e6', ribbon: '#a98598', back: '#bda5b0', flat: '/img/plat-violet.webp', size: [507, 929], photos: shots('violet', 'violet') },
];

export const GIFT_PHOTO = ['/img/cadeau.webp', 'La boîte cadeau et son ruban rose, présentée avec un tapis rose'];
export const TOTE_PHOTOS = [1, 2, 3].map((n) => [`/img/tote-${n}.webp`, `Tote bag rose Pray about it, photo ${n}`]);

export const euros = (cents) => (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: cents % 100 ? 2 : 0 });

export const label = (p) => (p.product === 'tapis' ? `Tapis ${p.name.toLowerCase()}` : `Tote bag ${p.name}`);

export const stockText = (p) => {
  if (!p) return 'Disponibilité momentanément indisponible';
  if (p.stock === 0) return 'Épuisé';
  return p.stock <= 10 ? `Plus que ${p.stock} pièces` : 'En stock';
};

// « samedi 9 janvier à 14:00 » (l'heure saisie est déjà celle de Paris).
export const slotText = (starts) =>
  `${new Date(`${starts}Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })} à ${starts.slice(11)}`;
