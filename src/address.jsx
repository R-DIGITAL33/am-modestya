// Aides à la saisie : services publics et gratuits (IGN et geo.api.gouv.fr), sans clé.
import { useEffect, useRef, useState } from 'react';

const SEARCH = 'https://data.geopf.fr/geocodage/search';
const TOWNS = 'https://geo.api.gouv.fr/communes';

function useFetched(url, read) {
  const [list, setList] = useState([]);
  useEffect(() => {
    if (!url) return setList([]);
    const stop = new AbortController();
    const timer = setTimeout(() => {
      fetch(url, { signal: stop.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((data) => setList(read(data)))
        .catch(() => {}); // sans suggestion, la saisie à la main reste possible
    }, 250);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [url]);
  return list;
}

// Rue avec suggestions : un appui remplit la rue, le code postal et la ville.
export function StreetField({ value, onType, onPick }) {
  const [open, setOpen] = useState(false);
  const q = value.trim();
  const found = useFetched(
    open && q.length >= 5 ? `${SEARCH}?q=${encodeURIComponent(q)}&autocomplete=1&limit=5` : null,
    (data) => (data.features ?? []).map((f) => f.properties).filter((p) => p.postcode && p.city)
  );
  return (
    <div className="street suggest" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <label>
        Numéro et rue
        <input required name="address-line1" autoComplete="address-line1" value={value} onChange={(e) => { onType(e.target.value); setOpen(true); }} />
      </label>
      {open && found.length > 0 && (
        <ul aria-label="Adresses proposées">
          {found.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => { onPick({ street: p.name, postcode: p.postcode, city: p.city }); setOpen(false); }}>
                <b>{p.name}</b> {p.postcode} {p.city}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// La ville se remplit toute seule à partir du code postal.
export function useTowns(postcode, city, setCity) {
  const towns = useFetched(/^\d{5}$/.test(postcode) ? `${TOWNS}?codePostal=${postcode}&fields=nom` : null, (data) => data.map((t) => t.nom).sort());
  // On ne remplace que ce que le code postal avait rempli : jamais une ville saisie ou choisie.
  const filled = useRef('');
  useEffect(() => {
    if (!towns.length || (city && city !== filled.current)) return;
    filled.current = towns.length === 1 ? towns[0] : '';
    setCity(filled.current);
  }, [towns]);
  return towns;
}
