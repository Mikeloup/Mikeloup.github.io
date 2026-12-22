// -----------------------------------------------------------------------------
// Le Flash Info sur la Page Facebook, déclenché à la main.
//
// C'EST POUR LUI QUE LA PAGE EXISTE. Michael, le 5 décembre : « cette page a
// ete creee pour les flashs infos sur facebook faut pas oublier ». Les vidéos
// YouTube viennent en plus.
//
// VIDEO NATIVE, PAS UN LIEN. Meta va chercher le fichier lui-même sur R2 :
// rien ne transite par la machine qui lance ceci. Une vidéo native se lit dans
// le fil, un lien demande un clic.
//
// DEUX MODES, ET LE PRUDENT EST CELUI PAR DEFAUT :
//   PUBLIER absent ou différent de « oui » : montre tout, n'envoie rien.
//   PUBLIER=oui : publie réellement, et c'est public à la seconde.
//
// Variables : FACEBOOK_PAGE_TOKEN, FACEBOOK_PAGE_ID (obligatoires),
// EDITION (slug, ex. 2026-12-05-soir ; à défaut la plus récente),
// PUBLIER, FORCER=oui pour passer outre le garde-fou du doublon.
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as fb from '../src/facebook.mjs';
import * as jrn from '../src/journal.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOSSIER = path.join(ROOT, 'data', 'flash');

const token = process.env.FACEBOOK_PAGE_TOKEN;
const pageId = process.env.FACEBOOK_PAGE_ID;
const publier = String(process.env.PUBLIER || '').trim().toLowerCase() === 'oui';
const forcer = String(process.env.FORCER || '').trim().toLowerCase() === 'oui';
const voulue = String(process.env.EDITION || '').trim();

if (!token) { console.error('ECHEC : FACEBOOK_PAGE_TOKEN absent.'); process.exit(1); }
if (!pageId) { console.error('ECHEC : FACEBOOK_PAGE_ID absent.'); process.exit(1); }

const config = JSON.parse(await fs.readFile(path.join(ROOT, 'site.config.json'), 'utf8'));

// --- 1. QUELLE EDITION ? ------------------------------------------------------
let fichiers;
try {
  fichiers = (await fs.readdir(DOSSIER)).filter((n) => n.endsWith('.json')).sort();
} catch (e) {
  console.error(`ECHEC : le dossier des éditions est illisible (${e.message}).`);
  process.exit(1);
}
if (!fichiers.length) { console.error('ECHEC : aucune édition dans data/flash/.'); process.exit(1); }

// CE QUE L'AUTOMATIQUE EXIGE, ET QUE LA MAIN N'EXIGEAIT PAS.
//
// A la main, prendre « la plus recente » est commode. En automatique c'est
// dangereux : si l'edition du soir manque, « la plus recente » serait celle
// de midi, et la chaine publierait le mauvais flash en croyant bien faire.
// Un repli silencieux est un piege.
//
// MOMENT et JOUR fabriquent donc le slug ATTENDU, et rien d'autre ne passe.
const moment = String(process.env.MOMENT || '').trim().toLowerCase();
const jour = String(process.env.JOUR || '').trim();

// CE QUI A RATE LE 6 DECEMBRE AU SOIR, ET POURQUOI LA REGLE CHANGE.
//
// La version precedente exigeait « l'edition du soir DU JOUR », le jour etant
// celui d'Israel au moment de l'execution. C'etait juste tant que l'horloge
// partait a l'heure. Or GitHub a lance les deux passages avec 4 h 54 et 5 h 59
// de retard : ils ont tourne a 2h09 et 3h14 du matin, le 7. Le « jour » etait
// donc devenu le 7, l'outil a cherche l'edition du soir du 7, ne l'a pas
// trouvee, et s'est arrete proprement. GitHub a ecrit « success ».
//
// Le garde-fou ecrit pour empecher de publier le mauvais flash a transforme un
// retard en silence. C'est une faute de conception, pas une panne de Meta.
//
// LA REGLE EST DESORMAIS LA FRAICHEUR, PAS LA DATE DU CALENDRIER.
// On prend la plus recente edition du moment demande, et on regarde son AGE
// par rapport a son heure d'antenne. Fraiche, elle part ; perimee, on le DIT
// et on ne publie rien -- « ne jamais publier retroactivement une actualite
// perimee simplement pour completer une grille » (consigne du 7 decembre).
// Les trois fonctions vivent dans src/facebook.mjs, avec leurs epreuves.

const fraicheurMax = Number(process.env.FRAICHEUR_HEURES) > 0
  ? Number(process.env.FRAICHEUR_HEURES) : 6;

let nom;
if (jour && moment) {
  nom = `${jour}-${moment}.json`;
} else if (voulue) {
  nom = `${voulue}.json`;
} else if (moment) {
  if (!['matin', 'midi', 'soir'].includes(moment)) {
    console.error(`ECHEC : MOMENT « ${moment} » inconnu.`);
    process.exit(1);
  }
  // La plus recente edition de ce moment -- les slugs se trient dans l'ordre
  // du temps pour un meme moment.
  const duMoment = fichiers.filter((f) => f.endsWith(`-${moment}.json`));
  if (!duMoment.length) {
    console.log('');
    console.log(`Aucune edition « ${moment} » dans data/flash/.`);
    console.log('RIEN N\'A ETE PUBLIE, et c\'est voulu.');
    process.exit(0);
  }
  nom = duMoment[duMoment.length - 1];
} else {
  nom = fichiers[fichiers.length - 1];
}

if (!fichiers.includes(nom)) {
  console.log('');
  console.log(`Edition « ${nom.replace(/\.json$/, '')} » : pas encore deposee.`);
  console.log('RIEN N\'A ETE PUBLIE, et c\'est voulu. Le passage suivant reessaiera.');
  console.log(`   Les cinq dernières : ${fichiers.slice(-5).map((f) => f.replace(/\.json$/, '')).join(', ')}`);
  process.exit(0);
}
if (!fichiers.includes(nom)) {
  console.error(`ECHEC : édition « ${voulue} » introuvable.`);
  console.error(`   Les cinq dernières : ${fichiers.slice(-5).map((f) => f.replace(/\.json$/, '')).join(', ')}`);
  process.exit(1);
}
const edition = JSON.parse(await fs.readFile(path.join(DOSSIER, nom), 'utf8'));

// LE SLUG DOIT ETRE LISIBLE. Sans lui, pas de titre, donc pas d'empreinte,
// donc pas de garde-fou contre le doublon : on s'arrête plutôt que publier
// quelque chose qu'on ne saura pas reconnaître demain.
if (!fb.lireSlug(edition.slug)) {
  console.error(`ECHEC : slug illisible « ${edition.slug} ». On n'invente pas de date.`);
  process.exit(1);
}

console.log('');
const pourquoi = (jour && moment) ? 'désignée par JOUR et MOMENT'
  : (voulue ? 'choisie à la main' : (moment ? `la plus récente « ${moment} »` : 'la plus récente'));
console.log(`Édition : ${edition.slug}   (${fichiers.length} connues, ${pourquoi})`);

// LA FRAICHEUR, AVANT TOUT LE RESTE.
const f = fb.jugerFraicheur(edition, { max: fraicheurMax });
const age = f.age;
if (age === null) {
  console.log('          age INCONNU — date ou moment illisibles.');
} else {
  console.log(`          ${age.toFixed(1)} h depuis son heure d'antenne `
    + `(limite : ${fraicheurMax} h)`);
}
// On ne juge la fraicheur que lorsque l'edition n'a PAS ete designee a la
// main : un rattrapage explicite reste possible, mais jamais par accident.
const choisieALaMain = Boolean(voulue || (jour && moment));
if (!choisieALaMain) {
  if (age === null) {
    console.log('');
    console.log('ARRET : je ne sais pas quel age a cette edition, donc je ne publie pas.');
    console.log('Ne pas savoir n\'est pas une raison d\'envoyer.');
    // Ne pas savoir n'est pas une raison de se taire non plus. Une édition
    // dont la date est illisible est un défaut de données — plus grave qu'une
    // édition simplement en retard. Même garde-fou qu'en dessous : on demande
    // d'abord au journal, pour ne pas crier sur une édition déjà sortie.
    const vues = await jrn.lire(ROOT);
    if (!jrn.aEtePublie(vues, { canal: 'facebook', quoi: edition.slug })) {
      const p = `${edition.slug} : âge illisible — n'a PAS atteint Facebook`;
      const r = await jrn.inscrire(ROOT, {
        canal: 'facebook', type: 'flash-video-native', quoi: edition.slug,
        etat: jrn.INDETERMINE, detail: p,
      });
      if (!r.ok) console.log(`(journal non ecrit : ${r.erreur})`);
      console.log(`::error title=Flash d'âge illisible::${p}`);
    }
    process.exit(0);
  }
  if (age > fraicheurMax) {
    console.log('');
    console.log(`PERIMEE : ${age.toFixed(1)} h, au-dela des ${fraicheurMax} h admises.`);
    console.log('RIEN N\'A ETE PUBLIE, et c\'est voulu : une actualite publiee avec');
    console.log('des heures de retard perd l\'essentiel de son interet, et personne');
    console.log('ne complete une grille en publiant du vieux.');

    // MAIS ON NE SE TAIT PLUS (8 décembre).
    //
    // Ce refus était juste, et muet : exit 0, GitHub en vert, et personne ne
    // savait que le Flash du soir n'avait pas atteint Facebook. C'est arrivé
    // les 3, 5, 6 et 7 décembre, quatre soirs de suite, et Michael l'a appris
    // de moi plusieurs jours plus tard.
    //
    // D'ABORD DEMANDER AU JOURNAL. Ce workflow part sur TOUT dépôt dans
    // data/flash/ avec MOMENT figé sur « soir » : chaque matin, le dépôt de
    // l'édition du matin le fait sélectionner le soir de la VEILLE, vieux de
    // douze heures. Crier là serait une fausse alarme quotidienne — et une
    // alarme quotidienne sans objet est une alarme qu'on débranche.
    const lignes = await jrn.lire(ROOT);
    if (jrn.aEtePublie(lignes, { canal: 'facebook', quoi: edition.slug })) {
      console.log('');
      console.log('Et le journal la porte DEJA comme publiée : rien à signaler.');
      console.log('(ce passage est simplement arrivé après coup — c\'est normal :');
      console.log(' le dépôt d\'une autre édition déclenche aussi cette chaîne.)');
      process.exit(0);
    }

    const phrase = `${edition.slug} : périmée de ${age.toFixed(1)} h `
      + `(limite ${fraicheurMax} h) — n'a PAS atteint Facebook`;
    const n = await jrn.inscrire(ROOT, {
      canal: 'facebook', type: 'flash-video-native', quoi: edition.slug,
      etat: jrn.ECHOUE, detail: phrase,
    });
    if (!n.ok) console.log(`(journal non ecrit : ${n.erreur})`);
    // « ::error » devient une annotation rouge sur l'exécution. Même patron que
    // le catalogue YouTube périmé et le refus OneSignal : on ne fait pas
    // échouer la chaîne, mais on laisse une trace qu'on ne peut pas ne pas voir.
    console.log(`::error title=Flash du soir non publié::${phrase}`);
    process.exit(0);
  }
}
const releve = edition.relu === true ? 'relu avant diffusion'
  : (edition.relu === false ? 'diffusé sans relecture' : 'pas encore passé à l\'antenne');
console.log(`          ${releve} · ${edition.mots ?? '?'} mots · ${edition.duree_s ?? '?'} s`);
// ON NE FILTRE PAS SUR « relu ». Décision de Michael, 3 décembre : les
// éditions non relues sont passées à l'antenne, elles ont droit de cité.

// --- 2. LA PAGE REPOND-ELLE ? -------------------------------------------------
const qui = await fb.identite({ token, pageId });
if (!qui.ok) { console.error(`ECHEC : la Page ne répond pas. ${qui.erreur}`); process.exit(1); }
console.log(`Page    : ${qui.page.name} [${qui.page.id}] — `
  + `${qui.page.is_published ? 'publiée' : 'NON publiée'}, ${qui.page.fan_count ?? '?'} abonné(s)`);

// --- 3. LE FICHIER EST-IL VRAIMENT SERVI ? ------------------------------------
// VIDEO remplace celle de la fiche, à la main et pour une édition nommée.
const autreVideo = String(process.env.VIDEO || '').trim();
if (autreVideo && !(voulue && /^https:\/\//.test(autreVideo))) {
  console.error('ECHEC : VIDEO demande une adresse https et une EDITION nommée.');
  process.exit(1);
}
const adresse = autreVideo || fb.videoDe(edition);
if (!adresse) {
  console.error('ECHEC : cette édition n\'a pas de vidéo 16/9.');
  process.exit(1);
}
const fichier = await fb.verifierAdresse(adresse);
console.log('');
console.log(`Vidéo   : ${adresse}`);
if (fichier.ok) {
  const mo = fichier.taille ? `${(fichier.taille / 1048576).toFixed(1)} Mo` : 'taille inconnue';
  console.log(`          servie — HTTP ${fichier.http}, ${fichier.type}, ${mo}`);
} else {
  console.error(`          NON SERVIE : ${fichier.erreur}`);
  console.error('ECHEC : on ne demande pas à Meta d\'aller chercher un fichier absent.');
  process.exit(1);
}

// --- 4. DEJA PUBLIEE ? TROIS ETATS ------------------------------------------
const lues = await fb.videosRecentes({ token, pageId, limite: 25 });
const deja = lues.ok ? fb.flashDejaPublie(lues.publications, edition) : null;
if (deja === true) {
  console.log('Doublon : cette édition est DEJA sur la Page.');
} else if (deja === false) {
  console.log(`Doublon : non — rien d'elle dans les ${lues.publications.length} dernières vidéos.`);
} else {
  console.log(`Doublon : INDETERMINE — je n'ai pas pu relire la Page${lues.ok ? '' : ` (${lues.erreur})`}.`);
}

// --- 5. CE QUI SERAIT PUBLIE --------------------------------------------------
const titre = fb.titreFlash(edition);
const texte = fb.legendeFlash(edition, { config });
console.log('');
console.log('--- Publication envisagée ---------------------------------------');
console.log(`Titre   : ${titre}`);
console.log('Texte   :');
console.log(texte);
console.log('-----------------------------------------------------------------');
console.log('');

if (!publier) {
  console.log('Essai à blanc : RIEN n\'a été envoyé à Facebook.');
  console.log('Pour publier réellement, relancer avec PUBLIER=oui.');
  process.exit(0);
}

// --- 6. PUBLICATION REELLE ----------------------------------------------------
//
// LA DÉCISION VIT DANS src/facebook.mjs, ET ELLE EST ÉPROUVÉE. Ce qui suit ne
// fait que l'appliquer. Voir le long commentaire de decisionDoublon() pour les
// deux défauts du 8 décembre qui l'ont rendue nécessaire.
//
// « À la main » se lit dans GITHUB_EVENT_NAME, que GitHub pose lui-même. En
// son absence — exécution locale — on considère que ce N'EST PAS à la main :
// c'est la direction sûre, et FORCER=oui reste là pour passer outre.
const aLaMain = process.env.GITHUB_EVENT_NAME === 'workflow_dispatch';

// Le journal, seconde source quand la Page n'a pas répondu, et seule trace
// d'une édition publiée puis supprimée à la main.
let auJournal = false;
if (deja !== true) {
  auJournal = jrn.aEtePublie(await jrn.lire(ROOT), { canal: 'facebook', quoi: edition.slug });
}

const choix = fb.decisionDoublon({ deja, forcer, aLaMain, auJournal });
console.log(choix.phrase);

if (choix.action === fb.RIEN_A_FAIRE) {
  // CE N'EST PAS UNE PANNE. Sortir en 1 ici donnait une croix rouge par soir,
  // puisque le Mac redépose chaque édition vingt à quarante minutes plus tard.
  process.exit(0);
}
if (choix.action === fb.S_ABSTENIR) {
  const p = `${edition.slug} : doublon indécidable (la Page n'a pas répondu) — rien n'a été publié`;
  const r = await jrn.inscrire(ROOT, {
    canal: 'facebook', type: 'flash-video-native', quoi: edition.slug,
    etat: jrn.INDETERMINE, detail: p,
  });
  if (!r.ok) console.log(`(journal non ecrit : ${r.erreur})`);
  console.log(`::error title=Flash non publié, doublon indécidable::${p}`);
  console.log('Pour publier quand même : relancer à la main, ou FORCER=oui.');
  process.exit(0);
}

const resultat = await fb.publierVideo({
  token, pageId, fileUrl: adresse, title: titre, description: texte,
});
if (!resultat.ok) {
  await jrn.inscrire(ROOT, {
    canal: 'facebook', type: 'flash-video-native', quoi: edition.slug,
    etat: jrn.ECHOUE, detail: resultat.erreur,
  });
  console.error(`ECHEC : ${resultat.erreur}`);
  if (resultat.code) console.error(`        code Meta ${resultat.code}`);
  console.error('');
  console.error('Si Meta parle d\'autorisation, c\'est probablement « publish_video »,');
  console.error('qui n\'est PAS proposée par le cas d\'utilisation « Tout gérer sur');
  console.error('votre Page ». Recopiez la phrase exacte ci-dessus : c\'est elle qui');
  console.error('dira quoi faire, et non une supposition.');
  process.exit(1);
}

// UN IDENTIFIANT RENDU N'EST PAS UNE VIDEO EN LIGNE. On relit, et on exige
// que la relecture porte LE MEME identifiant.
const relu = await fb.relireVideo({ token, videoId: resultat.id });
if (!relu.ok) {
  console.error(`PUBLIEE (${resultat.id}) mais IMPOSSIBLE A RELIRE : ${relu.erreur}`);
  console.error('Allez voir la Page : c\'est le seul juge.');
  process.exit(1);
}
if (String(relu.video?.id) !== String(resultat.id)) {
  console.error(`PUBLIEE (${resultat.id}) mais la relecture a rendu un AUTRE objet `
    + `(${relu.video?.id}). Je ne confirme rien.`);
  process.exit(1);
}
// LA PREUVE, ECRITE DANS LE DEPOT.
// Un « success » de GitHub ne distingue pas une chaine qui a publie d'une
// chaine qui n'avait rien a publier. Cette ligne-ci, si.
// L'ADRESSE EST COMPLETEE AVANT D'ETRE INSCRITE (8 décembre).
// La première vidéo native, le 8 décembre à 17h38, a reçu de Meta un chemin
// RELATIF : « /reel/1158849966528304/ ». Le journal l'a inscrit tel quel, et un
// chemin relatif n'ouvre rien — alors que ce fichier n'existe que pour pouvoir
// être ouvert des mois plus tard.
const lien = fb.adresseComplete(relu.video.permalink_url);
const note = await jrn.inscrire(ROOT, {
  canal: 'facebook', type: 'flash-video-native', quoi: edition.slug,
  etat: jrn.PUBLIE, id: relu.video.id,
  adresse: lien,
  detail: `age ${age === null ? '?' : age.toFixed(1)} h a la publication`,
});
if (!note.ok) console.log(`(journal non ecrit : ${note.erreur})`);

console.log(`SUCCES : vidéo ${relu.video.id}`);
console.log(`         ${lien || '(sans adresse rendue)'}`);
console.log(`         créée le ${relu.video.created_time || '?'}`);
if (relu.video.status) {
  console.log(`         état de l'encodage : ${JSON.stringify(relu.video.status)}`);
  console.log('         Meta encode la vidéo après coup : elle peut mettre');
  console.log('         une minute ou deux à devenir lisible dans le fil.');
}
