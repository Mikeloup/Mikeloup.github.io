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

// -----------------------------------------------------------------------------
// À QUI L'ON PARLE.  MESURÉ LE 10 DÉCEMBRE, APRÈS TROIS JOURS D'AVEUGLEMENT.
//
// CE QUI SE PASSAIT. Les notifications ne partaient à personne. Le 7 décembre,
// OneSignal refusait un envoi avec :
//
//     « All included players are not subscribed »
//
// et l'on en concluait qu'il n'y avait pas d'abonnés à qui parler. C'était
// faux. Le relevé du 9 décembre a fini par nommer le champ qu'il lisait :
// `messageable_players`, c'est-à-dire les ATTEIGNABLES — dix-sept, stables sur
// cinq relevés. Dix-sept personnes joignables et un envoi qui n'en trouve
// aucune : les deux mesures ne pouvaient pas être vraies ensemble.
//
// LA CAUSE, demandée à OneSignal le 10 décembre. Ses six segments sont :
//
//     Total Subscriptions        Active Subscriptions
//     Inactive Subscriptions     Engaged Subscriptions
//     All SMS Subscriptions      All Email Subscriptions
//
// AUCUN ne s'appelle « Subscribed Users ». Or c'est exactement ce que les deux
// chemins d'envoi réclamaient, mot pour mot, depuis le début. On désignait un
// destinataire qui n'existe pas, et OneSignal répondait très précisément cela —
// « les joueurs inclus ne sont pas abonnés », parce que l'ensemble inclus était
// vide. Le message disait vrai ; c'est nous qui le lisions comme un constat sur
// l'audience alors qu'il était un constat sur notre requête.
//
// POURQUOI « Total Subscriptions ». C'est le seul des six qui ne puisse exclure
// personne par un filtre : les trois suivants trient sur l'activité, les deux
// derniers visent d'autres canaux. Le canal est déjà restreint par
// `target_channel: 'push'`, qui part dans la même charge.
//
// ET POURQUOI ICI, dans src/push.mjs. Parce que ce nom était écrit DEUX FOIS —
// dans build.mjs et dans tools/notification-flash.mjs — et qu'une règle écrite
// deux fois finit toujours par exister en deux versions dont une est fausse.
// C'est le reproche que le commentaire de notification-flash.mjs adresse déjà
// à l'ancienne règle de jugement. Le même fichier portait la faute suivante
// trois lignes plus bas.
// -----------------------------------------------------------------------------

/** Le segment OneSignal auquel on parle. Un seul endroit, éprouvé. */
export const SEGMENT = 'Total Subscriptions';

/** Le segment qui n'existe pas, gardé pour que l'épreuve puisse l'interdire. */
export const SEGMENT_FANTOME = 'Subscribed Users';

/**
 * À qui envoyer, en un seul objet à étaler dans la charge.
 *
 * Le canal et le segment voyagent ensemble parce qu'ils se complètent : le
 * segment dit QUI, le canal dit PAR QUOI. Les séparer, c'est rouvrir la porte
 * à ce qu'un des deux chemins en oublie un.
 */
export function destinataires() {
  return { target_channel: 'push', included_segments: [SEGMENT] };
}

// -----------------------------------------------------------------------------
// LE PLAFOND DU JOUR.  POSÉ LE 10 DÉCEMBRE AU SOIR, AVANT D'EN AVOIR BESOIN.
//
// CE QU'ON PROTÈGE. Les notifications du Flash partent désormais seules, trois
// fois par jour, et `build.mjs` en envoie en plus pour chaque nouvelle vidéo —
// jusqu'à trois PAR CONSTRUCTION, et le site se construit toutes les quinze
// minutes. Rien, nulle part, ne limitait le total d'une journée. En régime
// normal cela ne se voit pas ; le jour d'un rattrapage de catalogue, si.
//
// ET CE SERAIT IRRATTRAPABLE. Un abonné agacé ne se désabonne pas : il BLOQUE
// les notifications dans son navigateur. Celui-ci ne redemandera plus jamais.
// On ne perd pas un abonné pour un jour, on le perd pour toujours.
//
// LE FLASH N'EST JAMAIS PLAFONNÉ, ET C'EST VOLONTAIRE.
// La page du Flash promet « une notification dès qu'une édition est en ligne »,
// et les messages publiés sur Facebook et WhatsApp promettent les trois
// éditions. Un plafond qui ferait taire la troisième ferait mentir la page
// (R-24). Ce sont donc les VIDÉOS qu'on limite, et elles seules — le Flash
// passe d'abord, le reste prend la place qui reste.
//
// ON COMPTE CHEZ ONESIGNAL, PAS CHEZ NOUS. Un compteur local demanderait un
// fichier, donc un commit, donc un état qui peut diverger de la réalité.
// OneSignal, lui, SAIT ce qu'il a envoyé. On le lui demande. C'est la même
// règle que partout ailleurs ici : on n'inscrit pas ce qu'on croit avoir fait,
// on lit ce que la machine dit.
// -----------------------------------------------------------------------------

/** Au-delà, on n'envoie plus de nouveauté dans la journée. Le Flash est hors compte. */
export const MAX_PAR_JOUR = 5;

/**
 * L'adresse qui rend l'historique des envois. Lecture seule.
 *
 * UNE LIMITE ABSURDE REDEVIENT LE MAXIMUM, JAMAIS LE MINIMUM.
 * Mon premier jet ramenait toute valeur invalide entre 1 et 50 : `-5` donnait
 * donc 1, et on n'aurait compté qu'un seul envoi de la journée. Sous-compter,
 * ici, fait ENVOYER TROP — exactement ce que ce plafond existe pour empêcher.
 * La direction sûre est donc de compter large.
 */
export const LIMITE_HISTORIQUE = 50;

export function adresseHistorique(appId, limite = LIMITE_HISTORIQUE) {
  const n = Number(limite);
  const sûre = Number.isFinite(n) && n >= 1 && n <= LIMITE_HISTORIQUE
    ? Math.floor(n) : LIMITE_HISTORIQUE;
  return `https://api.onesignal.com/notifications?app_id=${encodeURIComponent(appId)}`
    + `&limit=${sûre}&kind=0`;
}

/**
 * Le début de la journée en cours, en Israël, rendu en millisecondes.
 *
 * Pas « il y a 24 heures » : une journée. Sinon le plafond glisserait, et une
 * rafale d'hier soir mangerait le quota de ce matin.
 */
export function debutDuJour(maintenant = new Date()) {
  const jour = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(maintenant);
  // Israël est à UTC+2 l'hiver, UTC+3 l'été. On ne code aucun des deux : on
  // demande à Intl quel décalage s'applique à CETTE date-là.
  const midi = new Date(`${jour}T12:00:00Z`);
  const local = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jerusalem', hour: '2-digit', hour12: false,
  }).format(midi);
  const decalage = Number(local) - 12;
  return Date.parse(`${jour}T00:00:00Z`) - decalage * 3600 * 1000;
}

/**
 * Combien d'envois depuis le début de la journée, d'après OneSignal.
 *
 * Rend `{ connu: false }` si la réponse est illisible — et « je n'ai pas pu
 * compter » n'est pas « zéro envoi » (R-13). C'est jugerPlafond() qui décide
 * quoi faire de cette ignorance, pas cette fonction-ci.
 */
export function compterDuJour(corps, maintenant = new Date()) {
  let d;
  try { d = JSON.parse(String(corps || '')); } catch { return { connu: false }; }
  const liste = Array.isArray(d) ? d : (d && Array.isArray(d.notifications) ? d.notifications : null);
  if (!liste) return { connu: false };
  const depuis = debutDuJour(maintenant) / 1000;
  let n = 0;
  for (const x of liste) {
    if (!x || typeof x !== 'object') continue;
    const t = Number(x.queued_at ?? x.send_after ?? x.completed_at);
    if (!Number.isFinite(t)) continue;
    if (t >= depuis) n += 1;
  }
  return { connu: true, nombre: n };
}

/**
 * Combien de nouveautés on peut encore annoncer aujourd'hui.
 *
 * QUE FAIRE QUAND ON NE SAIT PAS ? On envoie quand même, mais UNE SEULE.
 * S'abstenir ferait taire une chaîne entière sur une panne de lecture ; tout
 * envoyer rouvrirait la porte qu'on vient de fermer. Une, c'est le compromis
 * qui ne peut ni faire disparaître l'information ni inonder personne.
 */
export function jugerPlafond({ compte, voulu = 1, max = MAX_PAR_JOUR } = {}) {
  const n = Math.max(0, Number(voulu) || 0);
  if (!compte || !compte.connu) {
    return {
      etat: 'inconnu',
      combien: Math.min(n, 1),
      phrase: "Le compte du jour n'a pas pu être lu chez OneSignal. On n'envoie "
        + "qu'une seule nouveauté : ne rien envoyer ferait disparaître l'information, "
        + 'tout envoyer rouvrirait la porte au trop-plein.',
    };
  }
  const reste = Math.max(0, max - compte.nombre);
  if (reste === 0) {
    return {
      etat: 'plafond',
      combien: 0,
      phrase: `Plafond du jour atteint : ${compte.nombre} notification(s) déjà `
        + `envoyée(s) aujourd'hui, maximum ${max}. Les nouveautés attendront demain. `
        + 'Le Flash, lui, part quoi qu\'il arrive — il est promis sur le site.',
    };
  }
  if (n > reste) {
    return {
      etat: 'reduit',
      combien: reste,
      phrase: `${compte.nombre} notification(s) déjà envoyée(s) aujourd'hui : il reste `
        + `${reste} place(s) sur ${max}. On annonce les ${reste} plus récente(s).`,
    };
  }
  return {
    etat: 'libre',
    combien: n,
    phrase: `${compte.nombre} notification(s) envoyée(s) aujourd'hui sur ${max}.`,
  };
}
