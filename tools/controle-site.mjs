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
// Importé sous « edi » et non « ed » : la boucle des vidéos, plus bas, nomme
// déjà sa variable de boucle « ed ». Un import « ed » l'aurait ombrée.
import * as edi from '../src/editions.mjs';
import * as jrn from '../src/journal.mjs';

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
// CINQ ÉTATS DEPUIS LE 8 DÉCEMBRE, ET NON PLUS TROIS.
//
// Trois ne suffisaient pas. « Manquante » mettait dans le même sac une panne
// et une relâche voulue, et D-24 demande qu'on les sépare. La logique vit
// maintenant dans src/editions.mjs, qui sait dire : publiée, volontairement
// non produite, annulée après incident, manquante sans justification, ou
// inconnue — plus « à venir », qui n'est pas un verdict mais une heure pas
// encore passée. Les confondre faisait crier le contrôle du matin à propos du
// soir, tous les jours.
//
// Ce qui suit n'est plus qu'un relais vers ce module : UNE SEULE
// IMPLÉMENTATION, pour que les deux ne puissent jamais se contredire.
export const MOMENTS = edi.MOMENTS;
export const GRACE_MINUTES = edi.GRACE_MINUTES;

/** La date du jour en Israël, « AAAA-MM-JJ ». C'est le fuseau de l'antenne. */
export const jourEnIsrael = edi.jourEnIsrael;

/**
 * LE RELAIS DE COMPATIBILITÉ, en trois états.
 *
 * Rend `{ slug, jour, moment, etat }` avec l'ancien vocabulaire : 'presente',
 * 'manquante', 'a-venir'. IL N'Y A PLUS DE LOGIQUE ICI — tout vient de
 * src/editions.mjs, appelé SANS déclaration.
 *
 * Conséquence à connaître : à travers ce relais, une édition déclarée « pas
 * de Flash ce soir-là » ressortirait quand même « manquante ». C'est pourquoi
 * le contrôle, plus bas, n'y passe plus : il appelle edi.juger() avec les
 * déclarations. Ce relais ne sert qu'aux épreuves écrites avant le 8 décembre.
 */
export function editionsAttendues({ slugs = [], maintenant = new Date(), jours = 7 } = {}) {
  return edi.juger({ slugs, maintenant, jours }).map((j) => ({
    slug: j.slug,
    jour: j.jour,
    moment: j.moment,
    etat: j.etat === edi.PUBLIEE ? 'presente' : j.etat,
  }));
}

/**
 * Le décalage d'Israël pour un jour donné, sous la forme « +02:00 ».
 *
 * Calculé, pas récité : Israël passe à l'heure d'été et un « +02:00 » écrit en
 * dur se tromperait d'une heure la moitié de l'année.
 */
export const decalageIsrael = edi.decalageIsrael;

/**
 * Faut-il crier ? Seulement pour les trous RÉCENTS.
 *
 * Deux trous de la semaine dernière ne doivent pas faire échouer la chaîne
 * chaque matin jusqu'à la fin des temps : on s'habituerait, et R-14 vient
 * justement d'être écrite là-dessus. On crie pour aujourd'hui et hier — les
 * seuls où l'on peut encore agir — et on LISTE les plus anciens sans crier.
 */
export const CRIER_JOURS = edi.CRIER_JOURS;

export function trousACrier(attendues, maintenant = new Date()) {
  return edi.aCrier(attendues, maintenant);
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

// -----------------------------------------------------------------------------
// LE VERDICT, ÉCRIT DANS LE DÉPÔT (10 décembre 2026)
//
// POURQUOI. Le registre porte depuis le 8 décembre une ligne qui dit tout :
// « le nombre de contrôles réussis n'est pas lisible : les journaux demandent
// une clé ». Ce contrôle tournait, rendait 0 ou 1, et personne ne pouvait dire
// CE QU'IL AVAIT VU — ni moi depuis le conteneur, ni depuis le Mac. Un verdict
// illisible ne vaut pas mieux qu'un verdict absent.
//
// Le publieur Facebook, lui, est démontrable : il écrit chaque publication
// dans `data/journal-facebook.jsonl`, avec son identifiant et son adresse.
// C'est la seule raison pour laquelle FB-07 est prouvé et SITE-02 non. Le
// contrôle écrit donc le sien, dans le MÊME format et par le MÊME module.
//
// DEUX NIVEAUX DE LIGNE, et c'est voulu : une ligne de RÉSUMÉ par exécution,
// qu'on peut compter et dater, puis une ligne par contrôle qui cloche ou qui
// n'a pas répondu — nommée en entier, parce qu'un résumé tronqué à 300
// caractères perdrait justement ce qu'on cherche.
// -----------------------------------------------------------------------------

/** Le canal, au sens du journal : ce n'est pas une publication, c'est le site. */
export const CANAL = 'site';

/** Combien de lignes le journal du contrôle garde. Au-delà, les plus vieilles partent. */
export const LIGNES_GARDEES = 2000;

/**
 * Ce que l'ensemble des contrôles vaut, pris comme un tout.
 *
 * ZÉRO CONTRÔLE N'EST PAS UN CONTRÔLE RÉUSSI. Si la liste est vide, l'état est
 * `inconnu` : cela veut dire que l'exécution s'est arrêtée avant d'avoir
 * regardé quoi que ce soit, et un vert à cet endroit serait exactement le
 * « message rassurant sorti d'un échec » de R-01.
 *
 * UN ÉTAT INATTENDU NE COMPTE PAS COMME UN SUCCÈS non plus : il rejoint les
 * « sans réponse ». Trois états, jamais deux (R-02).
 */
export function resumeDuControle(resultats) {
  const liste = (Array.isArray(resultats) ? resultats : [])
    .filter((r) => r && typeof r === 'object');
  const bons = liste.filter((r) => r.etat === BON);
  const mauvais = liste.filter((r) => r.etat === MAUVAIS);
  const sansReponse = liste.filter((r) => r.etat !== BON && r.etat !== MAUVAIS);
  let etat = BON;
  if (!liste.length) etat = INCONNU;
  else if (mauvais.length) etat = MAUVAIS;
  else if (sansReponse.length) etat = INCONNU;
  return {
    total: liste.length, bons: bons.length, mauvais, sansReponse, etat,
  };
}

/** Un contrôle, décrit en une ligne lisible par un humain. */
function dire(r) {
  const quoi = String((r && r.quoi) || 'contrôle sans nom');
  const detail = String((r && r.detail) || '').trim();
  return detail ? `${quoi} — ${detail}` : quoi;
}

/**
 * Les lignes à inscrire au journal. Fonction pure : elle n'écrit rien.
 *
 * `id` et `adresse` viennent de GitHub quand il y en a (numéro et adresse de
 * l'exécution). Ils peuvent être vides — un contrôle lancé à la main sur un
 * Mac n'a pas de numéro d'exécution, et ce n'est pas une anomalie.
 */
export function lignesDuControle({
  resultats = [], id = '', adresse = '', declencheur = '', quand = new Date(),
} = {}) {
  const r = resumeDuControle(resultats);
  const comment = declencheur ? ` [${declencheur}]` : '';
  const resume = r.total
    ? `${r.total} controle(s) : ${r.bons} bon(s), ${r.mauvais.length} mauvais, `
      + `${r.sansReponse.length} sans reponse${comment}`
      + (r.mauvais.length ? ` · mauvais : ${r.mauvais.map(dire).join(' · ')}` : '')
    : `AUCUN controle execute${comment} — ce n'est pas un succes`;

  const lignes = [{
    canal: CANAL, type: 'controle', quoi: 'controle-site', etat: r.etat,
    id, adresse, detail: resume, quand,
  }];
  for (const m of r.mauvais) {
    lignes.push({
      canal: CANAL, type: 'defaut', quoi: String(m.quoi || ''), etat: MAUVAIS,
      id, adresse, detail: String(m.detail || ''), quand,
    });
  }
  for (const i of r.sansReponse) {
    lignes.push({
      canal: CANAL, type: 'sans-reponse', quoi: String(i.quoi || ''), etat: INCONNU,
      id, adresse, detail: String(i.detail || ''), quand,
    });
  }
  return lignes;
}

/** Au-delà, un défaut toujours présent est redit une fois. */
export const REDIRE_HEURES = 24;

/**
 * Parmi les défauts du jour, ceux qui n'ont PAS encore été criés.
 *
 * Un échec GitHub envoie une alerte sur le téléphone de Michael. Le contrôle
 * repart à chaque dépôt : l'édition manquante du 23 décembre au matin l'a fait
 * sonner quinze fois en deux jours. Une alarme répétée est une alarme qu'on
 * apprend à ignorer.
 *   - une édition absente crie UNE fois : elle ne reviendra pas ;
 *   - tout autre défaut (page, vidéo, fil) crie, puis est redit toutes les
 *     vingt-quatre heures tant qu'il dure.
 * Le verdict écrit au journal, lui, reste « mauvais » dans tous les cas.
 *
 * `journal` est le journal AVANT d'y inscrire ce passage. Vide ou illisible,
 * tout est nouveau : dans le doute, on crie.
 */
export function defautsACrier({ mauvais = [], journal = [], maintenant = new Date() } = {}) {
  const absences = (d) => String(d || '')
    .match(/\d{4}-\d{2}-\d{2}-(?:matin|midi|soir) \([^)]*\)/g) || [];
  const estEditions = (quoi) => /^éditions des /.test(String(quoi || ''));
  const passes = journal.filter((l) => l && l.canal === CANAL && l.type === 'defaut');
  const editionsDites = new Set(passes.filter((l) => estEditions(l.quoi))
    .flatMap((l) => absences(l.detail)));

  return mauvais.filter((m) => {
    if (estEditions(m.quoi)) {
      const ici = absences(m.detail);
      return !ici.length || ici.some((a) => !editionsDites.has(a));
    }
    // On remonte au dernier passage où ce défaut a fait échouer le contrôle :
    // compter depuis la dernière simple mention le tairait pour toujours.
    let dernierCri = null;
    for (const l of passes) {
      if (l.quoi !== m.quoi || l.detail !== String(m.detail || '')) continue;
      const t = Date.parse(l.quand);
      if (Number.isNaN(t)) continue;
      if (dernierCri === null || t - dernierCri >= REDIRE_HEURES * 3600000) dernierCri = t;
    }
    return dernierCri === null || maintenant - dernierCri >= REDIRE_HEURES * 3600000;
  });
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

  // 3 bis. LES TROIS ÉDITIONS DE CHAQUE JOUR SONT-ELLES LÀ — ET SINON, POURQUOI ?
  //
  // Cinq états depuis le 8 décembre (D-24). Une absence n'est « manquante »
  // que si RIEN ne l'explique ; une relâche voulue se déclare dans
  // data/editions-declarees.json et ne crie pas.
  if (slugs.length) {
    const dec = await edi.lireDeclarations(ROOT);

    // UN FICHIER DE DÉCLARATIONS ILLISIBLE EST UNE PANNE EN SOI, et elle se
    // dit à part : sans lui on ne sait plus distinguer un trou d'une relâche.
    if (!dec.lisible) {
      noter('déclarations d\'éditions', MAUVAIS, `${edi.FICHIER} — ${dec.erreur}`);
    }

    const jugements = edi.juger({
      slugs,
      declarations: dec.declarations,
      declarationsLisibles: dec.lisible,
    });
    const compte = edi.resume(jugements);
    const crier = edi.aCrier(jugements);

    const MARQUE = {
      [edi.PUBLIEE]: '  ok   ',
      [edi.SANS_FLASH]: 'relâche',
      [edi.ANNULEE]: 'annulée',
      [edi.MANQUANTE]: 'MANQUE ',
      [edi.INCONNU]: '   ?   ',
      [edi.A_VENIR]: 'a venir',
    };

    console.log('');
    console.log('  Les trois éditions de chaque jour, sur sept jours :');
    let jour = '';
    let ligne = '';
    for (const e of jugements) {
      if (e.jour !== jour) {
        if (ligne) console.log(ligne);
        jour = e.jour;
        ligne = `         ${jour} `;
      }
      ligne += ` ${e.moment}:${MARQUE[e.etat] || '   ?   '}`;
    }
    if (ligne) console.log(ligne);
    console.log(`         ${compte.publiee} publiée(s) · ${compte.manquante} manquante(s)`
      + ` · ${compte['sans-flash']} relâche(s) · ${compte.annulee} annulée(s)`
      + ` · ${compte.inconnu} inconnue(s) · ${compte['a-venir']} à venir`);
    if (compte['a-venir']) {
      console.log('         Une édition à venir n\'est PAS un manque.');
    }

    // CE QUI A ÉTÉ DÉCLARÉ EST DIT AVEC SON MOTIF. Une absence excusée en
    // silence redeviendrait une absence que personne ne regarde.
    const expliquees = jugements.filter(
      (e) => e.etat === edi.SANS_FLASH || e.etat === edi.ANNULEE,
    );
    for (const e of expliquees) console.log(`         ${edi.phrase(e)}`);

    // Les doutes se disent aussi, et ils comptent comme des alarmes.
    const douteuses = jugements.filter((e) => e.etat === edi.INCONNU);
    for (const e of douteuses) console.log(`         ${edi.phrase(e)}`);
    console.log('');

    // On note deux contrôles distincts : les trous récents font échouer, les
    // anciens sont dits sans faire échouer. Un trou de la semaine dernière
    // qui crie chaque matin, c'est une alarme qu'on apprend à ignorer.
    noter(`éditions des ${edi.CRIER_JOURS} derniers jours`,
      crier.length ? MAUVAIS : BON,
      crier.length ? crier.map((e) => `${e.slug} (${e.etat})`).join(', ')
        : 'toutes celles dont l\'heure est passée sont là ou expliquées');

    const vieux = jugements.filter(
      (e) => e.etat === edi.MANQUANTE && !crier.includes(e),
    );
    if (vieux.length) {
      console.log('         trous plus anciens, pour mémoire (sans échec) : '
        + `${vieux.map((e) => e.slug).join(', ')}`);
      console.log(`         Pour en expliquer un, l'inscrire dans ${edi.FICHIER}.`);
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
  // --- la preuve, dans le dépôt ----------------------------------------------
  //
  // ELLE S'ÉCRIT AVANT LA SORTIE, ET SURTOUT QUAND ÇA VA MAL : c'est le cas où
  // elle sert. Un échec d'écriture ne change pas le verdict du contrôle — le
  // site est dans l'état où il est, que j'arrive à le noter ou non.
  const lignes = lignesDuControle({
    resultats,
    id: process.env.GITHUB_RUN_ID || '',
    adresse: process.env.GITHUB_RUN_ID && process.env.GITHUB_REPOSITORY
      ? `https://github.com/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
      : '',
    declencheur: process.env.GITHUB_EVENT_NAME || 'a la main',
  });
  const aCrier = defautsACrier({
    mauvais, journal: await jrn.lire(ROOT, { fichier: jrn.FICHIER_CONTROLE }),
  });
  let inscrites = 0;
  for (const l of lignes) {
    const e = await jrn.inscrire(ROOT, l, {
      fichier: jrn.FICHIER_CONTROLE, max: LIGNES_GARDEES,
    });
    if (e.ok) inscrites += 1;
    else console.log(`  ATTENTION : le journal n'a pas pu etre ecrit — ${e.erreur}`);
  }
  console.log(`  journal : ${inscrites}/${lignes.length} ligne(s) inscrite(s) dans ${jrn.FICHIER_CONTROLE}`);

  if (mauvais.length && !aCrier.length) {
    console.log('  déjà signalé : rien de nouveau, donc pas d\'échec cette fois.');
    console.log(`::warning::defaut deja signale — ${mauvais.map(dire).join(' · ')}`);
  }
  process.exit(aCrier.length ? 1 : 0);
}
