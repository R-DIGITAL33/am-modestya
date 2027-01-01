const FACTS = [
  ['Dimensions', '120 × 70 cm'],
  ['Finitions', 'Centre satiné, côtés brodés, franges'],
  ['Entretien', 'À la main ou en machine, à 30 °C maximum'],
  ['Provenance', 'Importé de Turquie'],
];

export function ProductSheet() {
  return (
    <div className="facts">
      <p>Un centre satiné, doux et lumineux, encadré de côtés brodés de fleurs. Son épaisseur moelleuse accompagne vos prières avec confort, et ses franges apportent la dernière touche.</p>
      <p>Importé de Turquie, il a été choisi pour la qualité de sa matière et la finesse de sa broderie : un tapis fait pour durer, à garder pour soi ou à offrir.</p>
      <dl>
        {FACTS.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
      </dl>
    </div>
  );
}
