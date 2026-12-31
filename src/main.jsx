import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

const euros = (cents) => (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });

function App() {
  const [products, setProducts] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetch('/api/products')
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(setProducts)
      .catch(() => setError(true));
  }, []);

  return (
    <main>
      <h1>AM MODESTYA</h1>
      <p>Là où la mode rencontre la foi</p>
      {error && <p>Impossible de charger les produits.</p>}
      {!products && !error && <p>Chargement…</p>}
      <ul>
        {products?.map((p) => (
          <li key={p.id}>
            <strong>{p.product === 'tapis' ? `Tapis ${p.name.toLowerCase()}` : `Tote bag ${p.name}`}</strong>
            <span>{euros(p.price_cents)}</span>
            <span>{p.stock > 0 ? `${p.stock} en stock` : 'Épuisé'}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
