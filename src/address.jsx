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
  const pick = (p) => {
    onPick({ street: p.name, postcode: p.postcode, city: p.city });
    setOpen(false);
  };
  // Saisie automatique du téléphone : elle ne met parfois que la rue. Si elle correspond exactement
  // à une seule adresse proposée, le code postal et la ville suivent.
  const leave = (e) => {
    if (e.currentTarget.contains(e.relatedTarget)) return;
    const same = found.filter((p) => p.name.toLowerCase() === q.toLowerCase());
    if (same.length === 1) pick(same[0]);
    else setOpen(false);
  };

  return (
    <div className="street suggest" onBlur={leave}>
      <label>
        Numéro et rue
        <input required name="address-line1" autoComplete="address-line1" value={value} onChange={(e) => { onType(e.target.value); setOpen(true); }} />
      </label>
      {open && found.length > 0 && (
        <ul aria-label="Adresses proposées">
          {found.map((p) => (
            <li key={p.id}>
              {/* sur iPhone, sans cela la liste se ferme avant que l'appui soit pris en compte */}
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)}>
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
