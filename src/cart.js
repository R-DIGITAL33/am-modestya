export const GIFT_CENTS = 400;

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
