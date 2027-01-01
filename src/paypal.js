// Lien PayPal.Me avec le montant déjà rempli.
export const paypalLink = (name, cents) => `https://paypal.me/${encodeURIComponent(name)}/${(cents / 100).toFixed(2)}EUR`;
