const Icon = ({ children }) => (
  <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const FACTS = [
  ['120 × 70 cm', <path d="M3 8h18v8H3zM7 8v3M11 8v4M15 8v3M19 8v4" />],
  ['Lavage 30 °C', <><path d="m3 7 2 12h14l2-12" /><path d="M4 10c2.700-2 5.300 2 8 0s5.300 2 8 0" /></>],
  ['Centre satiné', <path d="M12 3c.8 5.500 3.500 8.200 9 9-5.500.8-8.200 3.500-9 9-.8-5.500-3.500-8.200-9-9 5.500-.8 8.200-3.500 9-9Z" />],
  ['De Turquie', <><path d="M12 21s-7-6-7-11.500a7 7 0 0 1 14 0C19 15 12 21 12 21Z" /><circle cx="12" cy="9.500" r="2.500" /></>],
];

export function Facts() {
  return (
    <ul className="pictos">
      {FACTS.map(([name, path]) => <li key={name}><Icon>{path}</Icon>{name}</li>)}
    </ul>
  );
}
