import { Link } from './router.jsx';

const Icon = ({ children }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
// Les liens de la boutique, repris de linktr.ee/Ammodestya.
const SOCIAL = [
  ['Instagram', 'https://instagram.com/am.modestya', <><rect x="3.5" y="3.5" width="17" height="17" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17" cy="7" r=".6" /></>],
  ['TikTok', 'https://tiktok.com/@am.modestya', <path d="M14 4v11a4 4 0 1 1-4-4M14 4c.4 2.8 2.2 4.5 5 4.8" />],
  ['Snapchat', 'https://www.snapchat.com/add/am.modestya', <path d="M12 3.5c3 0 4.6 2.2 4.6 5v2l2.4-.6c-.2 1.3-1 1.7-2.1 2 .6 2 2 3.400 3.6 3.800-1 1-2.200.8-3 1.2-.4.5-.3 1.300-1 1.400-1 .1-1.800-.4-2.700.2-.6.4-1 1-1.800 1s-1.200-.6-1.800-1c-.9-.6-1.700-.1-2.700-.2-.7-.1-.6-.9-1-1.400-.8-.4-2-.2-3-1.2 1.600-.4 3-1.800 3.600-3.800-1.100-.3-1.900-.7-2.1-2l2.400.6v-2c0-2.800 1.600-5 4.6-5Z" />],
  ['Vinted', 'https://www.vinted.fr/member/39492638-assia332', <path d="M4 8h16l-1 12H5L4 8Zm4 0V7a4 4 0 0 1 8 0v1" />],
];

export function Footer() {
  return (
    <footer>
      <div className="columns">
        <div className="brand">
          <p className="name">AM Modestya</p>
          <p>Tapis de prière et tote bags, pensés par deux sœurs pour la femme musulmane.</p>
        </div>
        <nav aria-label="La boutique">
          <h2>La boutique</h2>
          <Link to="/catalogue">Catalogue</Link>
          <Link to="/qui-sommes-nous">Qui sommes-nous</Link>
          <Link to="/faq">Questions fréquentes</Link>
        </nav>
        <nav aria-label="Votre espace">
          <h2>Votre espace</h2>
          <Link to="/compte">Suivre mes commandes</Link>
          <Link to="/favoris">Mes favoris</Link>
          <Link to="/panier">Mon panier</Link>
        </nav>
        <nav aria-label="Nous suivre">
          <h2>Nous suivre</h2>
          {SOCIAL.map(([name, url, path]) => <a key={name} href={url} target="_blank" rel="noreferrer"><Icon>{path}</Icon>{name}</a>)}
        </nav>
      </div>
      <p className="bottom">© {new Date().getFullYear()} AM Modestya. Envoi avec Mondial Relay ou retrait à Bordeaux. Paiement par carte, Apple Pay, Google Pay ou PayPal.</p>
    </footer>
  );
}
