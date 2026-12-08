// -----------------------------------------------------------------------------
// LE VERDICT SUR UNE RÉPONSE DE ONESIGNAL — UN SEUL ENDROIT.
//
// POURQUOI CE MODULE EXISTE (ANO-10, 8 décembre).
//
// La règle était écrite DEUX FOIS, et les deux versions n'étaient pas
// d'accord. Celle de tools/notification-flash.mjs lit le JSON. Celle de
// build.mjs, elle, faisait ceci :
//
//     if (res.ok && !/"errors"/.test(body)) { ... } else { warn(...) }
//
// Deux fautes dans une ligne.
//
// LA PREMIÈRE : elle cherche un MOT dans le texte brut. C'est R-14, la faute
// qui a déjà coûté trois fois dans ce chantier : un garde-fou se règle sur une
// valeur qu'on peut lire, pas sur la présence d'une chaîne de caractères. Une
// réponse qui contiendrait « errors » pour une autre raison — un libellé, une
// adresse — serait prise pour un échec.
//
// LA SECONDE : un refus n'était qu'un « warn ». La construction continuait et
// se terminait en vert. C'est l'échec muet, et build.mjs porte déjà deux
// commentaires qui disent avoir appris la leçon ailleurs : « un avertissement
// dans un journal que personne n'ouvre ». Le bon patron est dans ce même
// fichier, ligne 445, pour le catalogue YouTube périmé : on publie quand même,
// MAIS ON CRIE, avec « ::error title=… » que GitHub affiche en annotation.
//
// ET LA TROISIÈME FAUTE, celle qui donne son nom à ANO-10 : « All included
// players are not subscribed » n'est PAS un refus. C'est OneSignal qui dit
// « il n'y a personne à prévenir ». Aujourd'hui le compte a zéro abonné, donc
// cette réponse arrive à CHAQUE vidéo. La compter comme un échec, c'est se
// fabriquer une alarme permanente qu'on apprendra à ignorer — et le jour où un
// vrai refus arrivera, il se noiera dedans.
//
// QUATRE ÉTATS DONC, ET PAS TROIS :
//
//   envoyee      OneSignal a accepté, et il y avait au moins un destinataire ;
//   personne     il n'y a personne d'abonné. Rien à faire, rien à réparer.
//                Ce n'est pas une panne : c'est un problème d'audience ;
//   refusee      un vrai refus, qui doit crier ;
//   indetermine  on n'a pas pu lire la réponse. Jamais un succès.
//
// LA DIRECTION SÛRE. Ce qu'on ne reconnaît pas reste « refusee ». Classer par
// erreur un vrai refus en « personne » le rendrait silencieux ; l'inverse ne
// coûte qu'une fausse alarme, bruyante et réparable. On se trompe donc du côté
// du bruit.
// -----------------------------------------------------------------------------

/** OneSignal a accepté l'envoi, et quelqu'un devait le recevoir. */
export const ENVOYEE = 'envoyee';
/** Personne n'est abonné. Ce n'est pas un échec. */
export const PERSONNE = 'personne';
/** Un vrai refus. */
export const REFUSEE = 'refusee';
/** On n'a pas pu lire la réponse. */
export const INDETERMINE = 'indetermine';

/**
 * Les formulations par lesquelles OneSignal dit « il n'y a personne ».
 *
 * LISTE EXPLICITE, VOLONTAIREMENT COURTE. On n'essaie pas de deviner par des
 * mots-clés vagues comme « subscribed » : une phrase inconnue doit rester un
 * refus, pas devenir un silence. Si OneSignal change son libellé, on verra une
 * fausse alarme — et on l'ajoutera ici, délibérément.
 */
export const SANS_ABONNE = [
  'all included players are not subscribed',
];

/** Cette phrase dit-elle « personne n'est abonné » ? */
export function estSansAbonne(texte) {
  const t = String(texte || '').toLowerCase();
  if (!t) return false;
  return SANS_ABONNE.some((p) => t.includes(p));
}

/** Les erreurs d'une réponse, mises à plat en une phrase lisible. */
export function erreursEnPhrase(errors) {
  if (!errors) return '';
  if (Array.isArray(errors)) return errors.map((e) => String(e)).join(' ; ');
  if (typeof errors === 'object') {
    if (errors.invalid_player_ids) return 'identifiants invalides';
    try { return JSON.stringify(errors); } catch { return String(errors); }
  }
  return String(errors);
}

/**
 * Le verdict sur une réponse d'OneSignal.
 *
 * `http` est le code, `corps` le texte brut. On LIT LE JSON — jamais un mot
 * dans le texte.
 *
 * Rend `{ etat, detail, destinataires }`. `destinataires` n'est rempli que
 * quand OneSignal l'a dit : on ne l'invente pas, et `undefined` n'est pas zéro.
 */
export function juger({ http, corps } = {}) {
  if (http === null || http === undefined) {
    return { etat: INDETERMINE, detail: 'aucune réponse' };
  }
  let d = null;
  try { d = JSON.parse(String(corps || '')); } catch { /* laissé à null */ }
  if (!d || typeof d !== 'object') {
    return { etat: INDETERMINE, detail: `réponse illisible (HTTP ${http})` };
  }

  if (d.errors) {
    const phrase = erreursEnPhrase(d.errors);
    if (estSansAbonne(phrase)) {
      return {
        etat: PERSONNE,
        detail: 'aucun abonné aux notifications — rien n\'a été envoyé, et il n\'y a rien à réparer',
      };
    }
    return { etat: REFUSEE, detail: phrase };
  }

  if (http >= 400) return { etat: REFUSEE, detail: `HTTP ${http}` };
  if (!d.id) return { etat: INDETERMINE, detail: 'réponse sans identifiant' };

  // ACCEPTÉE MAIS POUR PERSONNE. Une réponse 200 avec zéro destinataire n'est
  // pas un envoi : annoncer « envoyée » serait un mensonge poli.
  if (d.recipients === 0) {
    return {
      etat: PERSONNE,
      detail: `acceptée (${d.id}) mais zéro destinataire`,
      destinataires: 0,
    };
  }

  return { etat: ENVOYEE, detail: d.id, destinataires: d.recipients };
}

/**
 * Ce que la construction doit faire de ce verdict.
 *
 * Rend `{ crier, phrase }`. `crier` vaut vrai quand il faut une annotation
 * GitHub (« ::error »), c'est-à-dire pour un refus et pour un indéterminé —
 * jamais pour « personne », qui n'est pas une panne.
 */
export function quoiDire(verdict, quoi = '') {
  const v = verdict || {};
  const sujet = quoi ? ` « ${quoi} »` : '';
  if (v.etat === ENVOYEE) {
    const n = v.destinataires === undefined ? '?' : v.destinataires;
    return { crier: false, phrase: `Notification envoyée${sujet} — ${n} destinataire(s), ${v.detail}` };
  }
  if (v.etat === PERSONNE) {
    return { crier: false, phrase: `Notification non envoyée${sujet} : ${v.detail}` };
  }
  if (v.etat === INDETERMINE) {
    return { crier: true, phrase: `Notification INDETERMINEE${sujet} — ${v.detail}. On ne sait pas si elle est partie.` };
  }
  return { crier: true, phrase: `Notification REFUSEE${sujet} — ${v.detail}` };
}
