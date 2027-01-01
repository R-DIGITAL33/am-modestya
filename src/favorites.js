import { useCallback, useEffect, useState } from 'react';

// Favoris gardés sur l'appareil ; avec un compte, ils sont aussi enregistrés et retrouvés ailleurs.
const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (key, value) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // stockage indisponible : les favoris restent le temps de la page
  }
};
const push = (ids) => fetch('/api/account/favorites', { method: 'POST', body: JSON.stringify({ ids }) }).catch(() => {});

export function useFavorites() {
  const [ids, setIds] = useState(() => {
    const saved = read('am-favs', []);
    return Array.isArray(saved) ? saved : [];
  });
  useEffect(() => write('am-favs', ids), [ids]);

  const toggle = (id) => {
    const next = ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id];
    setIds(next);
    if (read('am-favs-owner', null)) push(next);
  };
  // À la connexion : les favoris déjà choisis sur l'appareil rejoignent ceux du compte, une seule fois.
  const sync = useCallback((customer) => {
    if (!customer) return;
    if (read('am-favs-owner', null)) {
      setIds(customer.favorites);
    } else {
      const all = [...new Set([...customer.favorites, ...read('am-favs', [])])];
      setIds(all);
      push(all);
    }
    write('am-favs-owner', customer.email);
  }, []);
  const clear = useCallback(() => {
    write('am-favs-owner', null);
    setIds([]);
  }, []);
  const linked = () => !!read('am-favs-owner', null);

  return { ids, has: (id) => ids.includes(id), toggle, sync, clear, linked };
}
