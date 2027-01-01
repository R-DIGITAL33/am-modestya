import { productName } from './cart.js';

const shots = (slug, name) => [1, 2, 3].map((n) => [`/img/${slug}-${n}.webp`, `Tapis de prière ${name}, photo ${n}`]);

const giftShot = (slug, what) => [`/img/cadeau-${slug}.webp`, `La boîte cadeau du tapis : ${what}`];

// size : dimensions de l'image à plat, pour garder les proportions du tapis en 3D.
export const RUGS = [
  { id: 'tapis-rose', name: 'Rose', dot: '#d9b4b4', stage: '#f7e0e1', ribbon: '#eda9c1', box: ['/img/cadeau.webp', 'La boîte cadeau et son ruban rose, présentée avec un tapis rose'], flat: '/img/plat-rose.webp', size: [507, 929], photos: shots('rose', 'rose') },
  { id: 'tapis-vert', name: 'Vert', dot: '#a9b39a', stage: '#e3eadc', ribbon: '#a5cf96', box: giftShot('vert', 'verte au ruban vert'), flat: '/img/plat-vert.webp', size: [729, 1403], photos: shots('vert', 'vert') },
  { id: 'tapis-creme', name: 'Crème', dot: '#e6dabb', stage: '#f6efd8', ribbon: '#e2bb55', box: giftShot('creme', 'crème au ruban jaune'), flat: '/img/plat-creme.webp', size: [780, 1305], photos: shots('creme', 'crème') },
  { id: 'tapis-bleu', name: 'Bleu', dot: '#b5d3e0', stage: '#dcebf1', ribbon: '#92bed6', flat: '/img/plat-bleu.webp', size: [700, 1364], photos: shots('bleu', 'bleu') },
  { id: 'tapis-violet', name: 'Violet', dot: '#a89595', stage: '#ebe2e6', ribbon: '#e4b6cc', box: giftShot('violet', 'violette au ruban rose'), flat: '/img/plat-violet.webp', size: [507, 929], photos: shots('violet', 'violet') },
];

export const TOTE_PHOTOS = [1, 2, 3].map((n) => [`/img/tote-${n}.webp`, `Tote bag rose Pray about it, photo ${n}`]);

// Photos d'un produit ajouté depuis l'admin.
export const addedPhotos = (p) => p.images.map((id, n) => [`/api/image/${id}`, `${p.name}, photo ${n + 1}`]);

export const euros = (cents) => (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: cents % 100 ? 2 : 0 });

export const label = productName;

export const stockText = (p) => {
  if (!p) return 'Disponibilité momentanément indisponible';
  if (p.stock === 0) return 'Épuisé';
  return p.stock <= 10 ? `Plus que ${p.stock} pièces` : 'En stock';
};

// « samedi 9 janvier de 14:00 à 18:00 » (les heures saisies sont déjà celles de Paris).
export const slotText = (starts, ends) =>
  `${new Date(`${starts}Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })} ${ends ? `de ${starts.slice(11)} à ${ends}` : `à ${starts.slice(11)}`}`;
