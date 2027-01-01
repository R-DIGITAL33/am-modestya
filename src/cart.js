export const GIFT_CENTS = 400;
export const GIFT_GRAMS = 180; // un tapis pèse 780 g, 960 g avec sa boîte
export const FREE_TOTE_FROM = 8500; // un tote bag offert dès ce montant d'articles
// Nom affiché partout : un produit ajouté depuis l'admin garde le nom saisi.
export const productName = (p) => (p.product === 'tapis' ? `Tapis ${p.name.toLowerCase()}` : p.product === 'tote' ? `Tote bag ${p.name}` : p.name);

// Les dates « AAAA-MM-JJ » de « from » à « until » qui tombent un des jours choisis (0 = dimanche), 93 au plus.
export function slotDays(from, until, days) {
  const out = [];
  const end = Date.parse(`${until}T00:00Z`);
  for (let t = Date.parse(`${from}T00:00Z`), n = 0; t <= end && n < 93; t += 86400_000, n += 1) {
    if (days.includes(new Date(t).getUTCDay())) out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

// Prix d'un article après un code promo, en pourcentage.
export const promoPrice = (unit, percent) => Math.round((unit * (100 - (percent ?? 0))) / 100);

// Grille Mondial Relay : "1000:599,2000:799" = jusqu'à 1 kg 5,99 €, jusqu'à 2 kg 7,99 €.
export function parseGrid(text) {
  const grid = String(text ?? '')
    .split(',')
    .filter(Boolean)
    .map((part) => part.split(':').map(Number));
  const valid = grid.length > 0 && grid.every(([g, c]) => Number.isInteger(g) && g > 0 && Number.isInteger(c) && c >= 0);
  return valid ? grid.sort((a, b) => a[0] - b[0]) : null;
}

export const cartGrams = (cart, products) =>
  cart.reduce((sum, l) => {
    const p = products.find((x) => x.id === l.id);
    return p ? sum + l.qty * ((p.weight_grams ?? 0) + (l.gift ? GIFT_GRAMS : 0)) : sum;
  }, 0);

// Prix du palier qui couvre ce poids. null si trop lourd ou sans grille.
export const shippingFor = (grams, grid) => grid?.find(([max]) => grams <= max)?.[1] ?? null;


// Une ligne = { id, gift, qty }. Le stock est partagé entre les lignes avec et sans boîte.
const inCart = (cart, id) => cart.filter((l) => l.id === id).reduce((n, l) => n + l.qty, 0);

export const canAdd = (cart, product) => inCart(cart, product.id) < product.stock;

export function add(cart, product, gift = false) {
  if (!canAdd(cart, product)) return cart;
  const g = gift && product.product === 'tapis';
  const found = cart.some((l) => l.id === product.id && l.gift === g);
  return found
    ? cart.map((l) => (l.id === product.id && l.gift === g ? { ...l, qty: l.qty + 1 } : l))
    : [...cart, { id: product.id, gift: g, qty: 1 }];
}

export const removeOne = (cart, id, gift) =>
  cart
    .map((l) => (l.id === id && l.gift === gift ? { ...l, qty: l.qty - 1 } : l))
    .filter((l) => l.qty > 0);

// Retire les articles disparus et ramène les quantités au stock disponible.
export function fitToStock(cart, products) {
  const left = Object.fromEntries(products.map((p) => [p.id, p.stock]));
  return cart
    .map((l) => {
      const qty = Math.min(l.qty, left[l.id] ?? 0);
      if (qty > 0) left[l.id] -= qty;
      return { ...l, qty };
    })
    .filter((l) => l.qty > 0);
}

export const totalCents = (cart, products) =>
  cart.reduce((sum, l) => {
    const p = products.find((x) => x.id === l.id);
    return p ? sum + l.qty * (p.price_cents + (l.gift ? GIFT_CENTS : 0)) : sum;
  }, 0);

// Le tote bag offert, s'il y a droit et s'il en reste un en plus de ceux du panier.
export function freeTote(cart, products) {
  if (totalCents(cart, products) < FREE_TOTE_FROM) return null;
  return products.find((p) => p.product === 'tote' && inCart(cart, p.id) < p.stock) ?? null;
}
