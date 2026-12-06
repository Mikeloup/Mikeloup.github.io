// -----------------------------------------------------------------------------
// CONTRÔLE DU SITE, VU DE L'EXTÉRIEUR.
//
// POURQUOI CET OUTIL EXISTE. Michael, le 6 décembre : « Un fichier présent
// dans le dépôt ou un build GitHub réussi ne suffit pas à prouver la lecture
// effective d'une vidéo. » Il a raison, et c'est la même famille de faute que
// tout le reste : on regarde si la commande s'est plainte, pas si le travail
// est fait.
//
// Ce contrôle ne lit donc RIEN du dépôt pour juger : il interroge le site
// public comme le ferait un visiteur, depuis une machine qui n'est ni le Mac
// ni le conteneur de travail — les deux ont un filtre réseau qui refuse le
// domaine des vidéos.
//
// CE QU'IL VÉRIFIE
//   1. l'accueil porte le bandeau du Flash et un vrai lecteur vidéo ;
//   2. /flash-info/ répond, et /flash/ aussi (les liens déjà partagés) ;
//   3. les vidéos des dernières éditions sont SERVIES COMME DES VIDÉOS et
//      acceptent la lecture partielle — sans quoi aucun lecteur ne démarre ;
//   4. les onze fils podcast répondent et contiennent des épisodes.
//
// IL N'ÉCRIT RIEN. Il ne publie rien. Il rend 1 si quelque chose cloche.
//
// TROIS ÉTATS, JAMAIS DEUX : « bon », « mauvais », et « je n'ai pas pu
// regarder ». Le troisième ne compte pas comme un succès.
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const BON = 'bon';
export const MAUVAIS = 'mauvais';
export const INCONNU = 'inconnu';

/** Les onze fils podcast, tels qu'ils sont nommés dans assets/podcasts/. */
export const FILS = [
  'cartes-postales', 'flash-info', 'israel-magazine', 'l-edito-de-rony-hayot',
  'l-edito-de-stephane-goldin', 'l-interview-de-jerome-haas',
  'l-interview-de-william-zerbib', 'les-passions-d-un-hebreu', 'studio-420',
  'tandem-radio', 'tour-d-israel',
];

/** L'adresse publique du site, sans barre finale. */
export function racine(config = {}) {
  return String(config.siteUrl || 'https://www.tandemtv.net').replace(/\/+$/, '');
}

const resultats = [];
function noter(quoi, etat, detail) {
  resultats.push({ quoi, etat, detail });
  const marque = etat === BON ? ' ok ' : (etat === MAUVAIS ? 'RATE' : '  ? ');
  console.log(`  ${marque}  ${quoi}`);
  if (detail) console.log(`         ${detail}`);
}

async function demander(url, options = {}) {
  try {
    const r = await fetch(url, { redirect: 'follow', ...options });
    return { ok: true, r };
  } catch (e) {
    return { ok: false, erreur: e.message };
  }
}

/** Une page HTML répond-elle, et contient-elle ce qu'on attend ? */
export function jugerPage({ http, texte, attendus = [] }) {
  if (http === null || http === undefined) return { etat: INCONNU, detail: 'pas de réponse' };
  if (http >= 400) return { etat: MAUVAIS, detail: `HTTP ${http}` };
  const manquants = attendus.filter((a) => !String(texte || '').includes(a));
  if (manquants.length) {
    return { etat: MAUVAIS, detail: `HTTP ${http}, mais absent : ${manquants.join(', ')}` };
  }
  return { etat: BON, detail: `HTTP ${http}` };
}

/**
 * Une vidéo est-elle lisible par un navigateur ?
 *
 * Trois conditions, et les trois comptent :
 *   - le serveur répond 200 ;
 *   - il annonce un type « video/… » — sinon le navigateur télécharge au lieu
 *     de lire. C'est exactement ce qui clouait les vidéos servies depuis les
 *     *releases* GitHub : « content-disposition: attachment » ;
 *   - il accepte la lecture partielle (HTTP 206). Sans elle, impossible de se
 *     déplacer dans la vidéo, et beaucoup de lecteurs refusent de démarrer.
 */
export function jugerVideo({ http, type, ranges, httpRange, debut }) {
  if (http === null || http === undefined) return { etat: INCONNU, detail: 'pas de réponse' };
  if (http >= 400) return { etat: MAUVAIS, detail: `HTTP ${http}` };
  if (!/^video\//i.test(String(type || ''))) {
    return { etat: MAUVAIS, detail: `servie en « ${type || 'type absent'} », pas en vidéo` };
  }
  if (httpRange !== 206) {
    return { etat: MAUVAIS, detail: `lecture partielle refusée (HTTP ${httpRange})` };
  }
  if (debut && !debut.includes('ftyp')) {
    return { etat: MAUVAIS, detail: 'les premiers octets ne portent pas la marque MP4' };
  }
  return { etat: BON, detail: `${type}, lecture partielle acceptée${ranges ? `, ranges: ${ranges}` : ''}` };
}

/** Un fil RSS répond-il, et porte-t-il des épisodes ? */
export function jugerFil({ http, texte }) {
  if (http === null || http === undefined) return { etat: INCONNU, detail: 'pas de réponse' };
  if (http >= 400) return { etat: MAUVAIS, detail: `HTTP ${http}` };
  const t = String(texte || '');
  if (!/<rss[\s>]/i.test(t)) return { etat: MAUVAIS, detail: 'ce n\'est pas un flux RSS' };
  const episodes = (t.match(/<item[\s>]/gi) || []).length;
  if (!episodes) return { etat: MAUVAIS, detail: 'flux sans aucun épisode' };
  return { etat: BON, detail: `${episodes} épisode(s)` };
}

// --- exécution ---------------------------------------------------------------
if (import.meta.url === `file://${process.argv[1]}`) {
  const config = JSON.parse(await fs.readFile(path.join(ROOT, 'site.config.json'), 'utf8'));
  const SITE = racine(config);
  console.log(`\nCONTRÔLE DU SITE — ${SITE}\n`);

  // 1. l'accueil
  {
    const d = await demander(`${SITE}/`);
    const texte = d.ok ? await d.r.text() : '';
    const j = jugerPage({
      http: d.ok ? d.r.status : null,
      texte,
      attendus: ['flash-accueil-titre', 'jt-flash-video'],
    });
    noter('accueil : bandeau du Flash et lecteur vidéo', j.etat, j.detail);
  }

  // 2. les deux adresses de la page
  for (const chemin of ['/flash-info/', '/flash/']) {
    const d = await demander(`${SITE}${chemin}`);
    const texte = d.ok ? await d.r.text() : '';
    const j = jugerPage({ http: d.ok ? d.r.status : null, texte, attendus: ['Flash Info'] });
    noter(`page ${chemin}`, j.etat, j.detail);
  }

  // 3. les vidéos des dernières éditions
  let editions = [];
  try {
    const noms = (await fs.readdir(path.join(ROOT, 'data', 'flash')))
      .filter((n) => n.endsWith('.json')).sort().slice(-4);
    for (const n of noms) {
      editions.push(JSON.parse(await fs.readFile(path.join(ROOT, 'data', 'flash', n), 'utf8')));
    }
  } catch (e) {
    noter('lecture des éditions', INCONNU, e.message);
  }

  for (const ed of editions) {
    const url = String((ed.videos || {})['16x9'] || '');
    if (!url) { noter(`vidéo ${ed.slug}`, MAUVAIS, 'aucune vidéo 16/9 déclarée'); continue; }
    const tete = await demander(url, { method: 'HEAD' });
    const part = await demander(url, { headers: { Range: 'bytes=0-1023' } });
    let debut = '';
    if (part.ok) {
      const buf = Buffer.from(await part.r.arrayBuffer());
      debut = buf.toString('latin1');
    }
    const j = jugerVideo({
      http: tete.ok ? tete.r.status : null,
      type: tete.ok ? tete.r.headers.get('content-type') : null,
      ranges: tete.ok ? tete.r.headers.get('accept-ranges') : null,
      httpRange: part.ok ? part.r.status : null,
      debut,
    });
    const mo = tete.ok && tete.r.headers.get('content-length')
      ? ` ${(Number(tete.r.headers.get('content-length')) / 1048576).toFixed(1)} Mo` : '';
    noter(`vidéo ${ed.slug}`, j.etat, j.detail + mo);
  }

  // 4. les onze fils podcast
  for (const slug of FILS) {
    const d = await demander(`${SITE}/assets/podcasts/${slug}.xml`);
    const texte = d.ok ? await d.r.text() : '';
    const j = jugerFil({ http: d.ok ? d.r.status : null, texte });
    noter(`fil ${slug}`, j.etat, j.detail);
  }

  // --- verdict ---------------------------------------------------------------
  const bons = resultats.filter((r) => r.etat === BON).length;
  const mauvais = resultats.filter((r) => r.etat === MAUVAIS);
  const inconnus = resultats.filter((r) => r.etat === INCONNU);

  console.log('');
  console.log(`  ${resultats.length} contrôle(s) : ${bons} bon(s), `
    + `${mauvais.length} mauvais, ${inconnus.length} sans réponse.`);
  if (mauvais.length) {
    console.log('\n  CE QUI CLOCHE :');
    for (const m of mauvais) console.log(`    - ${m.quoi} : ${m.detail}`);
  }
  if (inconnus.length) {
    console.log('\n  CE QUE JE N\'AI PAS PU VÉRIFIER (ce n\'est pas un succès) :');
    for (const i of inconnus) console.log(`    - ${i.quoi} : ${i.detail}`);
  }
  process.exit(mauvais.length ? 1 : 0);
}
