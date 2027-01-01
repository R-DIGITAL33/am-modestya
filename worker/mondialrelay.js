// Mondial Relay : recherche des points relais (API 1) et création des bordereaux (API 2).
import { createHash } from 'node:crypto';

const SEARCH_URL = 'https://api.mondialrelay.com/Web_Services.asmx';
const LABEL_URL = 'https://connect-api.mondialrelay.com/api/shipment';

// Identifiants de test publiés par Mondial Relay : ils servent à chercher des points relais
// si ceux de la boutique manquent ou sont refusés, et jamais avec une clé Stripe réelle.
const TESTS = [['BDTEST13', 'TestAPI1key'], ['BDTEST13', 'PrivateK']];
function searchKeys(env) {
  const own = env.MR_ENSEIGNE && env.MR_PRIVATE_KEY ? [[env.MR_ENSEIGNE.trim().padEnd(8), env.MR_PRIVATE_KEY.trim()]] : [];
  return env.STRIPE_SECRET_KEY?.includes('_live_') ? own : [...own, ...TESTS];
}
export const relaySearchOn = (env) => searchKeys(env).length > 0;
const SENDER = ['SENDER_NAME', 'SENDER_STREET', 'SENDER_POSTCODE', 'SENDER_CITY', 'SENDER_PHONE', 'SENDER_EMAIL'];
export const LABEL_SECRETS = ['MR_API_LOGIN', 'MR_API_PASSWORD', 'MR_CUSTOMER_ID', ...SENDER];
export const labelsOn = (env) => LABEL_SECRETS.every((k) => env[k]);

const CODES = { 1: 'code enseigne refusé', 8: 'clé privée refusée', 95: 'compte non activé par Mondial Relay', 97: 'clé privée refusée' };

// Essaie chaque jeu d'identifiants et dit ce que Mondial Relay répond.
export async function checkSearch(env) {
  const own = Boolean(env.MR_ENSEIGNE && env.MR_PRIVATE_KEY);
  const results = [];
  for (const [index, [enseigne, key]] of searchKeys(env).entries()) {
    const name = own && index === 0 ? 'Points relais, vos codes' : 'Points relais, codes de test';
    try {
      await search(enseigne, key, '33000', 1000);
      results.push({ name, ok: true, detail: 'La recherche fonctionne.' });
      if (own && index === 0) break;
    } catch (e) {
      const code = /^Mondial Relay (\d+)$/.exec(e.message)?.[1];
      results.push({ name, ok: false, detail: code ? `Code ${code} : ${CODES[code] ?? 'erreur Mondial Relay'}.` : 'Mondial Relay ne répond pas.' });
    }
  }
  if (!own) results.unshift({ name: 'Points relais, vos codes', ok: false, detail: 'MR_ENSEIGNE et MR_PRIVATE_KEY ne sont pas renseignés.' });
  return results;
}

const escape = (v) => String(v ?? '').replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
const decode = (v) =>
  v.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const tag = (xml, name) => decode(xml.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1] ?? '').trim();
// Les champs d'adresse Mondial Relay n'acceptent ni accents ni caractères spéciaux.
export const clean = (v, max) =>
  String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’]/g, "'").replace(/[^0-9A-Za-z _\-'.,/]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function phone(raw) {
  const p = String(raw ?? '').replace(/[\s.\-()]/g, '').replace(/^00/, '+').replace(/^0/, '+33');
  return /^\+\d{3,20}$/.test(p) ? p : '';
}

export async function searchRelays(env, postcode, grams) {
  let refused;
  for (const [enseigne, key] of searchKeys(env)) {
    try {
      return await search(enseigne, key, postcode, grams);
    } catch (e) {
      console.error(e);
      refused = e;
    }
  }
  throw refused;
}

async function search(enseigne, key, postcode, grams) {
  // L'ordre des champs est celui du calcul de la clé de sécurité.
  const fields = {
    Enseigne: enseigne, Pays: 'FR', NumPointRelais: '', Ville: '', CP: postcode, Latitude: '', Longitude: '',
    Taille: '', Poids: String(Math.max(15, grams || 1000)), Action: '24R', DelaiEnvoi: '0', RayonRecherche: '20',
    TypeActivite: '', NombreResultats: '10',
  };
  const security = createHash('md5').update(Object.values(fields).join('') + key).digest('hex').toUpperCase();
  const body = Object.entries({ ...fields, Security: security }).map(([k, v]) => `<${k}>${escape(v)}</${k}>`).join('');
  const r = await fetch(SEARCH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: 'http://www.mondialrelay.fr/webservice/WSI4_PointRelais_Recherche' },
    body: `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><WSI4_PointRelais_Recherche xmlns="http://www.mondialrelay.fr/webservice/">${body}</WSI4_PointRelais_Recherche></soap:Body></soap:Envelope>`,
  });
  const xml = await r.text();
  const stat = tag(xml, 'STAT');
  if (!r.ok || stat !== '0') throw new Error(`Mondial Relay ${stat || r.status}`);
  return [...xml.matchAll(/<PointRelais_Details>([\s\S]*?)<\/PointRelais_Details>/g)].map(([, p]) => ({
    id: tag(p, 'Num'),
    name: tag(p, 'LgAdr1'),
    address: [tag(p, 'LgAdr3'), `${tag(p, 'CP')} ${tag(p, 'Ville')}`].filter(Boolean).join(', '),
    meters: Number(tag(p, 'Distance')) || null,
  }));
}

function address({ first, last, street, postcode, city, tel, email }) {
  const number = phone(tel);
  return `<Address><Title/><Firstname>${escape(clean(first, 30))}</Firstname><Lastname>${escape(clean(last, 30))}</Lastname><Streetname>${escape(clean(street, 40))}</Streetname><HouseNo/><CountryCode>FR</CountryCode><PostCode>${escape(postcode)}</PostCode><City>${escape(clean(city, 30))}</City><AddressAdd1/><AddressAdd2/><AddressAdd3/><PhoneNo/>${number ? `<MobileNo>${number}</MobileNo>` : '<MobileNo/>'}<Email>${escape(email)}</Email></Address>`;
}

// Crée l'expédition, facturée sur le compte pro, et renvoie le numéro de suivi et le bordereau PDF.
export async function createShipment(env, order) {
  const words = clean(order.customer_name, 60).split(' ');
  const recipient = {
    first: words.length > 1 ? words[0] : '',
    last: words.length > 1 ? words.slice(1).join(' ') : words[0],
    street: order.street, postcode: order.postcode, city: order.city, tel: order.phone, email: order.email,
  };
  const sender = {
    first: '', last: env.SENDER_NAME, street: env.SENDER_STREET, postcode: env.SENDER_POSTCODE, city: env.SENDER_CITY,
    tel: env.SENDER_PHONE, email: env.SENDER_EMAIL,
  };
  const delivery = order.delivery === 'relay' ? `Mode="24R" Location="FR-${escape(order.relay_id)}"` : 'Mode="HOM" Location=""';
  const xml = `<?xml version="1.0" encoding="utf-8"?>
<ShipmentCreationRequest xmlns="http://www.example.org/Request">
<Context><Login>${escape(env.MR_API_LOGIN)}</Login><Password>${escape(env.MR_API_PASSWORD)}</Password><CustomerId>${escape(env.MR_CUSTOMER_ID)}</CustomerId><Culture>fr-FR</Culture><VersionAPI>1.0</VersionAPI></Context>
<OutputOptions><OutputFormat>${escape(env.MR_LABEL_FORMAT || 'A4')}</OutputFormat><OutputType>PdfUrl</OutputType></OutputOptions>
<ShipmentsList><Shipment>
<OrderNo>${escape(order.number.slice(0, 15))}</OrderNo><CustomerNo>${order.id}</CustomerNo><ParcelCount>1</ParcelCount>
<DeliveryMode ${delivery}/><CollectionMode Mode="CCC" Location=""/>
<Parcels><Parcel><Content>Textile</Content><Length Value="40" Unit="cm"/><Width Value="30" Unit="cm"/><Depth Value="12" Unit="cm"/><Weight Value="${Math.max(15, order.weight_grams)}" Unit="gr"/></Parcel></Parcels>
<Sender>${address(sender)}</Sender>
<Recipient>${address(recipient)}</Recipient>
</Shipment></ShipmentsList>
</ShipmentCreationRequest>`;

  const r = await fetch(env.MR_API_URL || LABEL_URL, { method: 'POST', headers: { Accept: 'application/xml', 'Content-Type': 'text/xml' }, body: xml });
  const answer = await r.text();
  const errors = [...answer.matchAll(/<Status\b[^>]*>/g)].map(([s]) => s).filter((s) => /Level="[^"]*error/i.test(s));
  const tracking = answer.match(/<Shipment\b[^>]*ShipmentNumber="(\d+)"/)?.[1];
  const url = tag(answer, 'Output');
  if (!r.ok || errors.length || !tracking || !url.startsWith('https://')) {
    const message = errors.map((s) => decode(s.match(/Message="([^"]*)"/)?.[1] ?? '')).join(' ');
    throw new Error(message || `Réponse Mondial Relay inattendue (${r.status})`);
  }
  return { tracking, url };
}

// Un seul bordereau par commande : la commande est marquée « en cours » avant l'appel.
export async function makeLabel(env, number) {
  if (!labelsOn(env)) return;
  const stale = new Date(Date.now() - 5 * 60_000).toISOString();
  const order = await env.DB.prepare(
    `UPDATE orders SET label_state = 'pending', label_at = ?2, label_error = NULL
     WHERE number = ?1 AND status = 'paid' AND delivery != 'pickup' AND tracking_number IS NULL
       AND (label_state IS NULL OR label_state = 'error' OR label_at < ?3)
     RETURNING *`
  ).bind(number, new Date().toISOString(), stale).first();
  if (!order) return;
  try {
    if (order.delivery === 'relay' && !order.relay_id) throw new Error('Aucun point relais choisi sur cette commande.');
    const { tracking, url } = await createShipment(env, order);
    await env.DB.prepare("UPDATE orders SET label_state = 'done', tracking_number = ?2, label_url = ?3 WHERE number = ?1").bind(number, tracking, url).run();
  } catch (e) {
    console.error(e);
    await env.DB.prepare("UPDATE orders SET label_state = 'error', label_error = ?2 WHERE number = ?1").bind(number, String(e.message).slice(0, 300)).run();
  }
}
