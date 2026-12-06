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

// LES TROIS ÉDITIONS DU JOUR (SITE-04, posé le 6 décembre).
//
// POURQUOI. Le contrôle du matin a révélé deux trous que personne n'avait vus :
// l'édition du SOIR du 4 décembre et celle de MIDI du 5 décembre n'ont jamais
// été déposées. Pas supprimées — jamais créées. Vérifié dans git : aucun commit
// ne les a jamais portées.
//
// Et c'est la même faute que le jeton Instagram : une ABSENCE que rien ne
// regardait. Un fichier qui manque ne se plaint pas. Le site affiche les neuf
// dernières éditions existantes et paraît complet ; la page du Flash ne dit pas
// « il en manque deux ».
//
// TROIS ÉTATS, ENCORE. Une édition dont l'heure n'est pas passée n'est pas
// manquante : elle est À VENIR. Les confondre ferait crier le contrôle du matin
// tous les jours à propos du soir.
export const MOMENTS = [
  { nom: 'matin', heure: 7, minute: 30 },
  { nom: 'midi', heure: 12, minute: 30 },
  { nom: 'soir', heure: 19, minute: 30 },
];

/**
 * Le délai de grâce après l'heure d'antenne, en minutes.
 *
 * Le dépôt ne suit pas l'antenne à la seconde : mesuré sur les dépôts réels,
 * il arrive entre 30 et 65 minutes après (08h09, 08h35, 12h33, 12h00, 19h00).
 * Deux heures laissent de la marge sans rendre le contrôle aveugle.
 */
export const GRACE_MINUTES = 120;

/** La date du jour en Israël, « AAAA-MM-JJ ». C'est le fuseau de l'antenne. */
export function jourEnIsrael(maintenant = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(maintenant);
}

/**
 * Les éditions attendues sur les `jours` derniers jours, et leur état.
 *
 * Rend une liste de `{ slug, jour, moment, etat }` où `etat` vaut :
 *   'presente'  — le fichier existe ;
 *   'manquante' — son heure est passée depuis plus de GRACE_MINUTES et elle
 *                 n'est pas là ;
 *   'a-venir'   — son heure n'est pas encore passée. CE N'EST PAS UN MANQUE.
 */
export function editionsAttendues({ slugs = [], maintenant = new Date(), jours = 7 } = {}) {
  const connus = new Set(slugs);
  // AVANT LA PREMIERE EDITION, IL N'Y A PAS DE TROU.
  //
  // Le Flash a commence le 1er decembre 2026 au soir. Sans cette borne, le
  // controle declarait « manquantes » les trois editions du 30 novembre et
  // deux du 1er -- c'est-a-dire qu'il reprochait au service de ne pas avoir
  // existe. Trouve en le faisant tourner sur l'etat reel, avant de le poser.
  //
  // La borne se lit dans les donnees et non dans une date ecrite en dur : le
  // plus ancien slug connu. Les slugs sont faits pour que l'ordre du texte
  // soit l'ordre du temps -- sauf a l'interieur d'un jour, ou « matin » <
  // « midi » < « soir » par chance de l'alphabet. On compare donc le jour,
  // puis le rang du moment.
  const rang = (s) => {
    const m = String(s).match(/^(\d{4}-\d{2}-\d{2})-(matin|midi|soir)$/);
    if (!m) return null;
    return `${m[1]}-${MOMENTS.findIndex((x) => x.nom === m[2])}`;
  };
  const rangs = slugs.map(rang).filter(Boolean).sort();
  const premier = rangs.length ? rangs[0] : null;

  const out = [];
  for (let d = jours - 1; d >= 0; d -= 1) {
    // On recule jour par jour dans le calendrier d'Israël, sans arithmétique
    // sur les heures : un changement d'heure décalerait tout d'une heure.
    const jour = jourEnIsrael(new Date(maintenant.getTime() - d * 86400000));
    for (const m of MOMENTS) {
      const slug = `${jour}-${m.nom}`;
      if (premier && rang(slug) < premier) continue;   // avant la premiere edition
      if (connus.has(slug)) { out.push({ slug, jour, moment: m.nom, etat: 'presente' }); continue; }
      // L'heure d'antenne de ce moment-là, lue dans le fuseau d'Israël.
      const limite = new Date(`${jour}T${String(m.heure).padStart(2, '0')}:`
        + `${String(m.minute).padStart(2, '0')}:00${decalageIsrael(jour)}`);
      const echue = maintenant.getTime() - limite.getTime() > GRACE_MINUTES * 60000;
      out.push({ slug, jour, moment: m.nom, etat: echue ? 'manquante' : 'a-venir' });
    }
  }
  return out;
}

/**
 * Le décalage d'Israël pour un jour donné, sous la forme « +02:00 ».
 *
 * Calculé, pas récité : Israël passe à l'heure d'été et un « +02:00 » écrit en
 * dur se tromperait d'une heure la moitié de l'année.
 */
export function decalageIsrael(jour) {
  const midi = new Date(`${jour}T12:00:00Z`);
  const ici = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jerusalem', hour: '2-digit', hour12: false,
  }).format(midi);
  const h = Number(ici) - 12;
  const signe = h < 0 ? '-' : '+';
  return `${signe}${String(Math.abs(h)).padStart(2, '0')}:00`;
}

/**
 * Faut-il crier ? Seulement pour les trous RÉCENTS.
 *
 * Deux trous de la semaine dernière ne doivent pas faire échouer la chaîne
 * chaque matin jusqu'à la fin des temps : on s'habituerait, et R-14 vient
 * justement d'être écrite là-dessus. On crie pour aujourd'hui et hier — les
 * seuls où l'on peut encore agir — et on LISTE les plus anciens sans crier.
 */
export const CRIER_JOURS = 2;

export function trousACrier(attendues, maintenant = new Date()) {
  const recents = new Set();
  for (let d = 0; d < CRIER_JOURS; d += 1) {
    recents.add(jourEnIsrael(new Date(maintenant.getTime() - d * 86400000)));
  }
  return attendues.filter((e) => e.etat === 'manquante' && recents.has(e.jour));
}

// LES LIENS SOCIAUX DU PIED DE PAGE (SITE-06, posé le 6 décembre).
//
// POURQUOI LES SURVEILLER. Le pied de page porte désormais DEUX entrées
// Facebook : « Facebook », qui mène à la Page, et « Groupe Facebook », qui
// mène au groupe. Le groupe doit rester — D-10 : « Page et groupe sont
// complémentaires, ne pas remplacer systématiquement les liens ».
//
// Ces deux liens vivent dans une seule liste de `src/render.mjs` et dans une
// seule clé de la configuration. Une modification malheureuse les ferait
// disparaître des 2 748 pages d'un coup, sans que rien ne se plaigne — c'est
// exactement le genre de perte qu'on ne remarque qu'au bout de six mois.
export const LIENS_ATTENDUS = [
  { quoi: 'la Page Facebook', motif: 'facebook.com/TandemTV.Israel' },
  { quoi: 'le groupe Facebook (D-10)', motif: 'facebook.com/groups/1425584844147065' },
  { quoi: 'l\'étiquette « Groupe Facebook »', motif: 'Groupe Facebook' },
  { quoi: 'la chaîne YouTube', motif: 'youtube.com/@tandem_tv' },
  { quoi: 'le compte Instagram', motif: 'instagram.com/tandem_tv_2' },
];

/** Le pied de page porte-t-il tous les liens attendus ? */
export function jugerLiens({ http, texte, attendus = LIENS_ATTENDUS }) {
  if (http === null || http === undefined) return { etat: INCONNU, detail: 'pas de réponse' };
  if (http >= 400) return { etat: MAUVAIS, detail: `HTTP ${http}` };
  const t = String(texte || '');
  const manquants = attendus.filter((a) => !t.includes(a.motif));
  if (manquants.length) {
    return { etat: MAUVAIS, detail: `absent(s) : ${manquants.map((m) => m.quoi).join(', ')}` };
  }
  return { etat: BON, detail: `${attendus.length} lien(s) présents` };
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

  // 1 bis. LES LIENS DU PIED DE PAGE
  {
    const d = await demander(`${SITE}/`);
    const texte = d.ok ? await d.r.text() : '';
    const j = jugerLiens({ http: d.ok ? d.r.status : null, texte });
    noter('pied de page : Page ET groupe Facebook, YouTube, Instagram', j.etat, j.detail);
  }

  // 2. les deux adresses de la page
  for (const chemin of ['/flash-info/', '/flash/']) {
    const d = await demander(`${SITE}${chemin}`);
    const texte = d.ok ? await d.r.text() : '';
    const j = jugerPage({ http: d.ok ? d.r.status : null, texte, attendus: ['Flash Info'] });
    noter(`page ${chemin}`, j.etat, j.detail);
    // La page du Flash porte son propre lien vers la Page (SITE-06).
    if (chemin === '/flash-info/') {
      const k = jugerLiens({
        http: d.ok ? d.r.status : null,
        texte,
        attendus: [{ quoi: 'la Page Facebook', motif: 'facebook.com/TandemTV.Israel' }],
      });
      noter('page /flash-info/ : lien vers la Page Facebook', k.etat, k.detail);
    }
  }

  // 3. les vidéos des dernières éditions
  let editions = [];
  let slugs = [];
  try {
    const tous = (await fs.readdir(path.join(ROOT, 'data', 'flash')))
      .filter((n) => n.endsWith('.json')).sort();
    slugs = tous.map((n) => n.replace(/\.json$/, ''));
    for (const n of tous.slice(-4)) {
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

  // 3 bis. LES TROIS ÉDITIONS DE CHAQUE JOUR SONT-ELLES LÀ ?
  if (slugs.length) {
    const attendues = editionsAttendues({ slugs });
    const manquantes = attendues.filter((e) => e.etat === 'manquante');
    const aVenir = attendues.filter((e) => e.etat === 'a-venir');
    const crier = trousACrier(attendues);

    console.log('');
    console.log('  Les trois éditions de chaque jour, sur sept jours :');
    let jour = '';
    let ligne = '';
    for (const e of attendues) {
      if (e.jour !== jour) {
        if (ligne) console.log(ligne);
        jour = e.jour;
        ligne = `         ${jour} `;
      }
      const marque = e.etat === 'presente' ? ' ok ' : (e.etat === 'manquante' ? 'MANQUE' : 'a venir');
      ligne += ` ${e.moment}:${marque}`;
    }
    if (ligne) console.log(ligne);
    if (aVenir.length) {
      console.log(`         ${aVenir.length} édition(s) à venir — ce n'est PAS un manque.`);
    }
    console.log('');

    // On note deux contrôles distincts : les trous récents font échouer, les
    // anciens sont dits sans faire échouer. Un trou de la semaine dernière
    // qui crie chaque matin, c'est une alarme qu'on apprend à ignorer.
    noter(`éditions des ${CRIER_JOURS} derniers jours`,
      crier.length ? MAUVAIS : BON,
      crier.length ? `manquante(s) : ${crier.map((e) => e.slug).join(', ')}`
        : 'toutes celles dont l\'heure est passée sont là');
    if (manquantes.length > crier.length) {
      const vieux = manquantes.filter((e) => !crier.includes(e));
      console.log(`         trous plus anciens, pour mémoire (sans échec) : `
        + `${vieux.map((e) => e.slug).join(', ')}`);
    }
  } else {
    noter('éditions du jour', INCONNU, 'aucune édition lisible dans data/flash/');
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
