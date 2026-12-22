// -----------------------------------------------------------------------------
// LES ÉMISSIONS LONGUES DE YOUTUBE, RELAYÉES SUR LA PAGE FACEBOOK.
//
// Décision du 6 décembre (D-09) : « Chaque nouvelle émission longue rendue
// publique sur YouTube doit être automatiquement relayée sur la nouvelle Page
// Facebook Tandem TV. » En lien, pas réhébergée : la vue compte pour YouTube,
// et Facebook sert de porte d'entrée.
//
// CE QUI DÉCIDE QU'UNE VIDÉO EST UNE ÉMISSION : `entreDansLeSite()`, dans
// src/youtube.mjs. Pas un seuil de durée réinventé ici.
//
// C'est important. Cette règle vit à un seul endroit et porte déjà tout ce
// qu'on a appris : le Flash écarté (D-03), les Shorts, les reprises courtes du
// rendez-vous quotidien, les 90 secondes, et la liste manuelle de
// data/videos-exclues.json — « le dernier mot, écrit à la main, qui n'attend
// aucune heuristique ». Si Facebook se mettait à juger autrement, la Page et le
// site finiraient par se contredire, et c'est le genre d'écart qu'on ne
// découvre que six mois plus tard.
//
// DEUX GARDE-FOUS INDÉPENDANTS CONTRE LE DOUBLON, et aucun fichier à tenir :
//
//   1. LA FENÊTRE DE FRAÎCHEUR. Seules les vidéos publiées depuis moins de
//      FENETRE_JOURS jours sont candidates. Une émission d'octobre ne peut donc
//      pas partir, même si le second garde-fou se trompait. C'est aussi ce qui
//      empêche le premier passage automatique de déverser quinze émissions
//      d'un coup — le rattrapage est une décision séparée (FB-10, D-17).
//
//   2. L'EMPREINTE SUR LA PAGE. On relit les publications récentes et on y
//      cherche `youtu.be/<id>`, que `legende()` écrit en dernière ligne.
//      Trois états : déjà publiée / absente / je n'ai pas pu regarder.
//
// POURQUOI PAS DE FICHIER DE CORRESPONDANCE. Le cadrage en demandait un
// (FB-09). Son office est d'empêcher les doublons : or la Page elle-même le
// dit, et elle le dit juste. Un fichier, lui, dérive — il faudrait l'écrire
// depuis une chaîne GitHub, donc un commit de plus chaque jour, et il mentirait
// le jour où une publication serait supprimée à la main sur Facebook. La
// correspondance est donc CALCULÉE et affichée (voir `correspondance()`), pas
// stockée. Si un jour le volume dépasse ce qu'une lecture de Page couvre, il
// sera temps d'en écrire un ; à une émission par jour, 100 publications
// relues couvrent des mois.
//
// UNE SEULE PUBLICATION PAR PASSAGE, la plus ancienne des candidates d'abord :
// l'ordre reste chronologique et la Page ne reçoit jamais une rafale.
//
// DEUX MODES, ET LE PRUDENT EST CELUI PAR DÉFAUT :
//   PUBLIER absent ou ≠ « oui » : montre tout, n'envoie rien.
//   PUBLIER=oui : publie réellement, et c'est public à la seconde.
//
// Variables : FACEBOOK_PAGE_TOKEN, FACEBOOK_PAGE_ID, YOUTUBE_API_KEY
// (obligatoires), FENETRE_JOURS, COMBIEN (défaut 1), PUBLIER, et
// FORCER=oui pour passer outre le garde-fou du doublon.
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as yt from '../src/youtube.mjs';
import * as fb from '../src/facebook.mjs';
import * as jrn from '../src/journal.mjs';
import { testEnCours } from '../src/facebook-reels.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Combien de jours en arrière on accepte de relayer. */
export const FENETRE_JOURS = 3;

/** Combien de publications au maximum par passage. */
export const COMBIEN_DEFAUT = 1;

/** Combien de publications de la Page on relit pour chercher les empreintes. */
export const RELUES = 100;

/** La fiche du rattrapage temporaire. */
export const FICHE_RATTRAPAGE = 'data/facebook-rattrapage.json';

/**
 * LA FENETRE DU JOUR, ET POURQUOI ELLE S'ANNULE TOUTE SEULE.
 *
 * Un rattrapage est par nature temporaire. Elargir la fenetre a la main
 * demanderait de penser a la refermer — et une fenetre de trente jours oubliee
 * ouverte, c'est le rattrapage massif que D-17 interdit, qui revient par la
 * porte de derriere six mois plus tard.
 *
 * La fiche porte donc une DATE DE FIN. Passe cette date, la fenetre revient
 * d'elle-meme a trois jours : il n'y a rien a defaire, et rien a oublier de
 * defaire.
 *
 * Une fiche illisible ou une date illisible ne font pas tomber le relais et
 * n'elargissent rien : on retombe sur les trois jours, qui sont le defaut
 * prudent.
 */
export function fenetreDuJour({
  rattrapage = null, maintenant = new Date(), defaut = FENETRE_JOURS, demandee = 0,
} = {}) {
  if (Number(demandee) > 0) {
    return { jours: Number(demandee), pourquoi: 'fenetre demandee a la main' };
  }
  const jours = Number(rattrapage?.fenetre_jours);
  const limite = rattrapage?.jusqu_au ? new Date(`${rattrapage.jusqu_au}T23:59:59Z`) : null;
  if (!(jours > 0) || !limite || Number.isNaN(limite.getTime())) {
    return { jours: defaut, pourquoi: 'fenetre ordinaire' };
  }
  if (maintenant.getTime() > limite.getTime()) {
    return {
      jours: defaut,
      pourquoi: `rattrapage termine le ${rattrapage.jusqu_au} — fenetre revenue d'elle-meme`,
    };
  }
  return {
    jours,
    pourquoi: `RATTRAPAGE en cours jusqu'au ${rattrapage.jusqu_au} inclus`,
  };
}

/**
 * Âge d'une vidéo, en jours.
 *
 * Rend `null` quand la date est illisible ou dans l'avenir — et `null` n'est
 * pas zéro. Une date qu'on ne sait pas lire ne doit pas se traduire par
 * « publiée à l'instant », ce qui ferait partir n'importe quoi.
 */
export function ageEnJours(publishedAt, maintenant = new Date()) {
  if (!publishedAt) return null;
  const d = new Date(publishedAt);
  if (Number.isNaN(d.getTime())) return null;
  const jours = (maintenant.getTime() - d.getTime()) / 86400000;
  // Une marge d'une minute : l'horloge de YouTube et la nôtre ne sont pas la
  // même, et une vidéo mise en ligne à la seconde peut sembler venir du futur.
  if (jours < -1 / 1440) return null;
  return Math.max(0, jours);
}

/**
 * Pourquoi cette vidéo n'est pas relayée — en clair, et une raison à la fois.
 *
 * Rend `null` quand la vidéo EST candidate. Chaque refus porte un nom : un
 * « non » sans motif se transforme en « le script ne marche pas ».
 */
export function pourquoiPas(v, { maintenant = new Date(), fenetre = FENETRE_JOURS } = {}) {
  if (!v || !v.id) return 'fiche vide';
  if (String(v.privacy || '') !== 'public') {
    return `non publique sur YouTube (${v.privacy || 'état inconnu'})`;
  }
  if (yt.estFlashInfo(v)) {
    return 'c\'est le Flash Info : il part en vidéo native, pas en lien (D-08)';
  }
  const exclue = yt.raisonExclusion(v.id);
  if (exclue) return `écartée à la main du site : ${exclue}`;
  if (!yt.entreDansLeSite(v)) {
    const d = v.duration || 0;
    if (d > 0 && d <= yt.DUREE_MINIMALE_SITE) return `trop courte (${d} s)`;
    if (v.isShort) return 'c\'est un Short';
    if (yt.estRepriseDuQuotidien(v.id)) return 'reprise du rendez-vous quotidien';
    return 'n\'entre pas sur le site';
  }
  const age = ageEnJours(v.publishedAt, maintenant);
  if (age === null) {
    return 'date de publication illisible — je ne relaie pas une vidéo dont je ne sais pas l\'âge';
  }
  if (age > fenetre) {
    return `publiée il y a ${age.toFixed(1)} jour(s), au-delà de la fenêtre de ${fenetre}`;
  }
  return null;
}

/**
 * Cette vidéo est-elle une NOUVEAUTÉ, ou du rattrapage ?
 *
 * La frontière est la fenêtre ORDINAIRE (trois jours), jamais la fenêtre
 * élargie du moment : une vidéo de vingt jours reste du rattrapage même
 * pendant un rattrapage de trente jours. C'est tout l'objet de la distinction.
 *
 * Un âge illisible ne fait pas une nouveauté. En pratique le cas ne se
 * présente pas — pourquoiPas() écarte déjà ces vidéos — mais la fonction est
 * exportée et peut être appelée ailleurs : elle répond « non » plutôt que de
 * laisser passer ce qu'elle ne sait pas dater.
 */
export function estNouvelle(v, { maintenant = new Date(), ordinaire = FENETRE_JOURS } = {}) {
  const age = ageEnJours(v?.publishedAt, maintenant);
  return age !== null && age <= ordinaire;
}

/**
 * Le tri complet : qui part, qui ne part pas, et pourquoi.
 *
 * LES NOUVEAUTÉS D'ABORD (D-23, 8 décembre).
 *
 * Le relais ne publie qu'UNE vidéo par passage (COMBIEN_DEFAUT). Tant que la
 * fenêtre vaut trois jours, l'ordre « de la plus ancienne à la plus récente »
 * suffit : toutes les candidates sont récentes, et publier dans l'ordre de
 * diffusion est le bon comportement.
 *
 * Mais pendant un RATTRAPAGE la fenêtre s'élargit — trente jours, par exemple.
 * Avec le tri par âge seul, une émission diffusée ce matin passait DERRIÈRE
 * tout l'arriéré : à une publication par passage, elle attendait que les
 * vingt-neuf autres soient sorties. L'actualité sortait en dernier, ce qui est
 * exactement l'inverse de ce qu'on veut.
 *
 * On trie donc en deux temps : les nouveautés avant le rattrapage, puis, DANS
 * CHAQUE GROUPE, de la plus ancienne à la plus récente. L'ordre de diffusion
 * est préservé là où il a un sens, et une nouveauté ne fait plus la queue.
 *
 * HORS RATTRAPAGE, RIEN NE CHANGE : si la fenêtre effective vaut la fenêtre
 * ordinaire, toutes les retenues sont des nouveautés, le premier critère est
 * toujours nul, et le tri retombe exactement sur l'ancien. C'est éprouvé.
 */
export function trier(videos, {
  maintenant = new Date(), fenetre = FENETRE_JOURS, ordinaire = FENETRE_JOURS,
} = {}) {
  const retenues = []; const ecartees = [];
  for (const v of videos || []) {
    const raison = pourquoiPas(v, { maintenant, fenetre });
    if (raison) ecartees.push({ video: v, raison });
    else retenues.push(v);
  }
  const neuve = (v) => (estNouvelle(v, { maintenant, ordinaire }) ? 0 : 1);
  retenues.sort((a, b) => {
    const d = neuve(a) - neuve(b);
    if (d !== 0) return d;
    return new Date(a.publishedAt) - new Date(b.publishedAt);
  });
  const nouvelles = retenues.filter((v) => neuve(v) === 0).length;
  return { retenues, ecartees, nouvelles, rattrapage: retenues.length - nouvelles };
}

/**
 * La correspondance YouTube ↔ Facebook, CALCULÉE et non stockée (FB-09).
 *
 * Pour chaque vidéo, l'empreinte `youtu.be/<id>` est-elle dans les
 * publications relues ? Trois états, comme toujours : `true`, `false`, et
 * `null` quand on n'a pas pu lire la Page.
 */
export function correspondance(publications, videos) {
  const lisible = Array.isArray(publications);
  return (videos || []).map((v) => ({
    id: v.id,
    titre: v.title,
    publieLe: v.publishedAt,
    surFacebook: lisible ? fb.dejaPublie(publications, v) : null,
  }));
}

// --- exécution ---------------------------------------------------------------
if (import.meta.url === `file://${process.argv[1]}`) {
  const token = process.env.FACEBOOK_PAGE_TOKEN;
  const pageId = process.env.FACEBOOK_PAGE_ID;
  const cle = process.env.YOUTUBE_API_KEY;
  let publier = String(process.env.PUBLIER || '').trim().toLowerCase() === 'oui';
  // PENDANT LE TEST DES EXTRAITS (Michael, 22/12/2026), pas de publication avec
  // lien en automatique : l'extrait vertical la remplace, l'adresse de
  // l'émission en premier commentaire. À la main, rien ne change. On ne sort
  // pas d'ici pour autant : le relevé des abonnés de la Page s'écrit plus bas.
  if (publier && process.env.GITHUB_EVENT_NAME !== 'workflow_dispatch') {
    try {
      const reglages = JSON.parse(await fs.readFile(path.join(ROOT, 'data/facebook-reels.json'), 'utf8'));
      if (testEnCours(reglages)) {
        publier = false;
        console.log(`Test des extraits en cours jusqu'au ${reglages.fin} : aucun lien publié en automatique.`);
      }
    } catch (e) { console.log(`(réglage des extraits illisible : ${e.message}) — le relais continue.`); }
  }
  const forcer = String(process.env.FORCER || '').trim().toLowerCase() === 'oui';
  let rattrapage = null;
  try {
    rattrapage = JSON.parse(await fs.readFile(path.join(ROOT, FICHE_RATTRAPAGE), 'utf8'));
  } catch { /* pas de rattrapage en cours : la fenetre ordinaire s'applique */ }
  const f = fenetreDuJour({
    rattrapage, demandee: Number(process.env.FENETRE_JOURS) || 0,
  });
  const fenetre = f.jours;
  const combien = Number(process.env.COMBIEN) > 0
    ? Number(process.env.COMBIEN) : COMBIEN_DEFAUT;

  if (!token) { console.error('ECHEC : FACEBOOK_PAGE_TOKEN absent.'); process.exit(1); }
  if (!pageId) { console.error('ECHEC : FACEBOOK_PAGE_ID absent.'); process.exit(1); }
  if (!cle) { console.error('ECHEC : YOUTUBE_API_KEY absent.'); process.exit(1); }

  const config = JSON.parse(await fs.readFile(path.join(ROOT, 'site.config.json'), 'utf8'));
  yt.setApiKey(cle);

  // LA LISTE MANUELLE D'ABORD. Sans elle, `entreDansLeSite` ignore les vidéos
  // que Michael a écartées à la main, et Facebook relaierait ce que le site
  // refuse.
  try {
    const fiches = JSON.parse(await fs.readFile(path.join(ROOT, 'data', 'videos-exclues.json'), 'utf8'));
    const sansCommentaires = Object.fromEntries(
      Object.entries(fiches).filter(([k]) => !k.startsWith('_')),
    );
    yt.declarerVideosExclues(sansCommentaires);
    console.log(`\nListe manuelle : ${Object.keys(sansCommentaires).length} vidéo(s) écartée(s) du site.`);
  } catch (e) {
    // ON S'ARRÊTE. Continuer sans la liste, c'est risquer de publier
    // exactement ce qu'elle interdit — et le faire en silence.
    console.error(`ECHEC : data/videos-exclues.json illisible (${e.message}).`);
    console.error('Je ne relaie rien sans la liste des vidéos écartées à la main.');
    process.exit(1);
  }

  // --- 1. LA PAGE REPOND-ELLE ? ----------------------------------------------
  const qui = await fb.identite({ token, pageId });
  if (!qui.ok) { console.error(`ECHEC : la Page ne répond pas. ${qui.erreur}`); process.exit(1); }
  console.log(`Page           : ${qui.page.name} [${qui.page.id}] — `
    + `${qui.page.is_published ? 'publiée' : 'NON publiée'}, ${qui.page.fan_count ?? '?'} abonné(s)`);

  // --- 2. LES VIDEOS RECENTES DE LA CHAINE -----------------------------------
  const chaine = await yt.fetchChannel(config.channelId, config.channelHandle);
  const ids = (await yt.fetchPlaylistVideoIds(chaine.uploadsPlaylistId)).slice(0, 25);
  const videos = await yt.fetchVideos(ids);
  console.log(`YouTube        : ${videos.length} fiche(s) lues sur les ${ids.length} dernières mises en ligne.`);

  // --- 3. QUI PART, QUI NE PART PAS, ET POURQUOI -----------------------------
  // UN SEUL INSTANT POUR TOUT LE PASSAGE. Sans lui, le tri et l'affichage
  // appellent chacun new Date() : une vidéo pile sur la frontière des trois
  // jours pouvait être triée comme nouveauté et affichée comme rattrapage.
  const maintenant = new Date();
  const { retenues, ecartees, nouvelles, rattrapage: enRetard } = trier(videos, { fenetre, maintenant });
  console.log('');
  console.log(`Fenêtre        : ${fenetre} jour(s) — ${f.pourquoi}.`);
  console.log(`                 Au plus ${combien} publication(s) ce passage.`);
  console.log('');
  console.log(`Écartées (${ecartees.length}) :`);
  for (const e of ecartees.slice(0, 25)) {
    console.log(`   - ${e.video.id}  ${String(e.video.title || '').slice(0, 52).padEnd(52)} ${e.raison}`);
  }
  console.log('');
  // LES NOUVEAUTES D'ABORD (D-23). On l'affiche par groupe, sans quoi la
  // priorite serait invisible : une liste triee ressemble a n'importe quelle
  // autre liste triee.
  console.log(`Candidates (${retenues.length}) : ${nouvelles} nouveauté(s)`
    + `${enRetard ? `, puis ${enRetard} de rattrapage` : ''} —`
    + ' dans chaque groupe, de la plus ancienne à la plus récente :');
  for (const v of retenues) {
    const age = ageEnJours(v.publishedAt, maintenant);
    const groupe = estNouvelle(v, { maintenant }) ? 'nouveauté ' : 'rattrapage';
    console.log(`   + ${groupe} ${v.id}  ${String(v.title || '').slice(0, 42).padEnd(42)} `
      + `${age === null ? 'âge inconnu' : `${age.toFixed(1)} j`}`);
  }
  if (enRetard && nouvelles) {
    console.log(`                 Les ${nouvelles} nouveauté(s) passent AVANT les `
      + `${enRetard} de rattrapage.`);
  }

  // --- 4. LE SECOND GARDE-FOU : L'EMPREINTE SUR LA PAGE ----------------------
  const lues = await fb.recentes({ token, pageId, limite: RELUES });
  if (!lues.ok) {
    console.log('');
    console.log(`Doublon        : INDETERMINE — je n'ai pas pu relire la Page (${lues.erreur}).`);
  } else {
    console.log('');
    console.log(`Doublon        : ${lues.publications.length} publication(s) relues.`);
  }
  const table = correspondance(lues.ok ? lues.publications : null, retenues);
  for (const t of table) {
    const etat = t.surFacebook === true ? 'DEJA sur la Page'
      : (t.surFacebook === false ? 'absente de la Page' : 'INDETERMINE');
    console.log(`   ${t.id}  ${etat}`);
  }

  // L'ETAT COMPLET, ECRIT DANS LE DEPOT A CHAQUE PASSAGE.
  //
  // Michael, 7 decembre : « Je veux la preuve que les publications sont
  // reellement visibles. » Le journal inscrit ce qui PART ; ce fichier-ci dit
  // ce que le relais A VU, y compris quand il ne publie rien -- et « il n'a
  // rien publie » a trois causes tres differentes qu'on ne distingue pas
  // depuis l'exterieur : rien de candidat, tout deja sur la Page, ou une
  // lecture impossible.
  //
  // Les champs sont volontairement STABLES : l'age est arrondi au jour, sans
  // quoi le fichier changerait a chaque passage et le depot recevrait
  // quatre-vingt-seize commits par jour pour rien.
  const etat = {
    _comment: 'Ce que le relais a vu au dernier passage. Ecrit par tools/facebook-emissions.mjs.',
    jour: new Date().toISOString().slice(0, 10),
    page: { nom: qui.page.name, abonnes: qui.page.fan_count ?? null },
    fenetre_jours: fenetre,
    publications_relues: lues.ok ? lues.publications.length : null,
    candidates: table.map((t) => ({
      id: t.id,
      titre: String(t.titre || '').slice(0, 90),
      jours: Math.round(ageEnJours(t.publieLe) ?? -1),
      surFacebook: t.surFacebook,
    })),
    ecartees: ecartees.map((e) => ({
      id: e.video.id,
      titre: String(e.video.title || '').slice(0, 70),
      raison: e.raison.replace(/[\d.]+ jour\(s\)/, 'N jour(s)'),
    })),
  };
  try {
    await fs.writeFile(path.join(ROOT, 'data', 'etat-facebook.json'),
      `${JSON.stringify(etat, null, 1)}\n`, 'utf8');
  } catch (e) {
    console.log(`(etat non ecrit : ${e.message})`);
  }

  const aPublier = table.filter((t) => t.surFacebook !== true).slice(0, combien);
  const indetermine = aPublier.some((t) => t.surFacebook === null);

  console.log('');
  if (!aPublier.length) {
    console.log('RIEN À PUBLIER, et c\'est un résultat, pas une panne :');
    if (!retenues.length) console.log('   aucune émission longue publique dans la fenêtre.');
    else console.log('   tout ce qui était candidat est déjà sur la Page.');
    process.exit(0);
  }

  // --- 5. CE QUI SERAIT PUBLIE ----------------------------------------------
  for (const t of aPublier) {
    const video = retenues.find((v) => v.id === t.id);
    const message = fb.legende(video, { config });
    const lien = fb.lienDe(video);
    console.log('--- Publication envisagée ---------------------------------------');
    console.log(`Titre   : ${video.title}`);
    console.log(`Lien    : ${lien}`);
    console.log('Texte   :');
    console.log(message);
    console.log('-----------------------------------------------------------------');
    console.log('');
  }

  if (!publier) {
    console.log('Essai à blanc : RIEN n\'a été envoyé à Facebook.');
    console.log('Pour publier réellement, relancer avec PUBLIER=oui.');
    process.exit(0);
  }

  if (indetermine && !forcer) {
    console.error('ARRET : le garde-fou du doublon n\'a pas pu se prononcer, et');
    console.error('        publier à l\'aveugle sur une Page publique se paie en doublons.');
    console.error('        FORCER=oui pour passer outre, en connaissance de cause.');
    process.exit(1);
  }

  // --- 6. PUBLICATION REELLE -------------------------------------------------
  let faites = 0; let ratees = 0;
  for (const t of aPublier) {
    const video = retenues.find((v) => v.id === t.id);
    const message = fb.legende(video, { config });
    const lien = fb.lienDe(video);
    const resultat = await fb.publierLien({ token, pageId, message, link: lien });
    if (!resultat.ok) {
      await jrn.inscrire(ROOT, {
        canal: 'facebook', type: 'emission-lien', quoi: video.id,
        etat: jrn.ECHOUE, detail: resultat.erreur,
      });
      console.error(`ECHEC sur ${video.id} : ${resultat.erreur}`);
      ratees += 1;
      continue;
    }
    // UN IDENTIFIANT RENDU N'EST PAS UNE PUBLICATION VISIBLE, et relire n'est
    // pas reconnaître : on exige que la relecture porte LE MÊME identifiant.
    const relu = await fb.relire({ token, postId: resultat.id });
    if (!relu.ok) {
      console.error(`PUBLIE (${resultat.id}) mais IMPOSSIBLE A RELIRE : ${relu.erreur}`);
      ratees += 1;
      continue;
    }
    if (String(relu.publication?.id) !== String(resultat.id)) {
      console.error(`PUBLIE (${resultat.id}) mais la relecture a rendu un AUTRE objet `
        + `(${relu.publication?.id}). Je ne confirme rien.`);
      ratees += 1;
      continue;
    }
    // LA PREUVE, ECRITE DANS LE DEPOT (voir src/journal.mjs).
    const note = await jrn.inscrire(ROOT, {
      canal: 'facebook', type: 'emission-lien', quoi: video.id,
      etat: jrn.PUBLIE, id: relu.publication.id,
      // Complétée, comme pour le Flash : Meta rend parfois un chemin relatif.
      adresse: fb.adresseComplete(relu.publication.permalink_url),
      detail: String(video.title || '').slice(0, 120),
    });
    if (!note.ok) console.log(`(journal non ecrit : ${note.erreur})`);
    console.log(`SUCCES : ${video.id} → publication ${relu.publication.id}`);
    console.log(`         ${fb.adresseComplete(relu.publication.permalink_url) || '(sans adresse rendue)'}`);
    faites += 1;
  }

  // ON COMPTE CE QU'ON A FAIT, et on distingue réussites et échecs (R-09).
  console.log('');
  console.log(`${faites} publication(s) confirmée(s), ${ratees} ratée(s).`);
  process.exit(ratees ? 1 : 0);
}
