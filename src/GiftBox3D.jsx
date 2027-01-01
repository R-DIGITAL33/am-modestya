// Le tapis se replie en deux, descend dans sa boîte, puis le ruban, de la couleur du tapis, se noue.
export function GiftBox3D({ rug }) {
  return (
    <div className="gift3d" role="img" aria-label={`Le tapis ${rug.name.toLowerCase()} se plie dans sa boîte cadeau, fermée d’un ruban assorti`}>
      <div className="giftscene" style={{ '--img': `url(${rug.flat})`, '--r': rug.size[1] / rug.size[0], '--ribbon': rug.ribbon }}>
        <div className="box">
          <i className="base" /><i className="wall n" /><i className="wall s" /><i className="wall w" /><i className="wall e" />
        </div>
        <div className="folded">
          <div className="half top" />
          <div className="half bottom" />
        </div>
        <svg className="ribbon" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path pathLength="1" d="M55 0L51 53L45 100" />
          <path pathLength="1" d="M0 43L51 53L100 62" />
          <path className="bow" pathLength="1" d="M51 53C42 38 28 34 30 42C32 49 44 50 51 53C66 52 78 60 74 66C68 71 58 60 51 53" />
          <path className="bow" pathLength="1" d="M51 53C44 60 40 68 33 72M51 53C50 64 55 72 54 80" />
        </svg>
      </div>
    </div>
  );
}
