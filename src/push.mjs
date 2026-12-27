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
export function destinataires(sujet, { config = {}, maintenant = Date.now() } = {}) {
  const etiquette = ETIQUETTES[sujet];
  if (etiquette && config.push?.respecterChoixApp === true) {
    // Option « Chabbat et fêtes » de l'app (25/12) : l'iPhone pose
    // silence_debut / silence_fin (secondes Unix) pour le prochain Chabbat ou
    // la prochaine fête de sa ville. On ne vise que ceux qui ne sont PAS dans
    // leur fenêtre. OneSignal lit les filtres comme des ET, coupés par des OU :
    // on répète donc l'étiquette du sujet dans chaque groupe.
    const t = String(Math.floor(maintenant / 1000));
    const sujetOk = { field: 'tag', key: etiquette, relation: 'not_exists' };
    return {
      target_channel: 'push',
      filters: [
        sujetOk, { field: 'tag', key: SILENCE.fin, relation: 'not_exists' },
        { operator: 'OR' },
        sujetOk, { field: 'tag', key: SILENCE.fin, relation: '<', value: t },
        { operator: 'OR' },
        sujetOk, { field: 'tag', key: SILENCE.debut, relation: '>', value: t },
      ],
    };
  }
  return { target_channel: 'push', included_segments: [SEGMENT] };
}

// -----------------------------------------------------------------------------
// LE CHOIX DES NOTIFICATIONS DANS L'APP IPHONE (24/12, valide par Michael le 19/12).
//
// Par defaut, on recoit tout. Dans l'app, couper « Flash Info » ou « Nouvelles
// videos » pose chez OneSignal l'etiquette « sans_flash » ou « sans_videos ».
// On vise alors ceux qui n'ont PAS l'etiquette : les abonnes du site n'en ont
// jamais, ils continuent de tout recevoir.
//
// INTERRUPTEUR ETEINT TANT QU'UN ESSAI N'A PAS ETE FAIT. Un filtre remplace
// le segment « Total Subscriptions », celui qui a ete eprouve. Tant que
// push.respecterChoixApp n'est pas a true dans site.config.json, rien ne
// change : meme segment, memes destinataires. On l'allume apres un envoi
// d'essai reussi depuis le tableau de bord OneSignal (« Test & preview »,
// jamais sur tout le monde).
// -----------------------------------------------------------------------------

/** Etiquette OneSignal posee par l'app quand on coupe un sujet. */
export const ETIQUETTES = { flash: 'sans_flash', videos: 'sans_videos' };

/** Fenêtre de silence posée par l'option « Chabbat et fêtes » de l'app (25/12). */
export const SILENCE = { debut: 'silence_debut', fin: 'silence_fin' };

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
    // Les alertes « Me prévenir » visent quelques abonnés : hors plafond (26/12).
    if (x.name === 'alerte') continue;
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

// -----------------------------------------------------------------------------
// LA PAGE PORTE-T-ELLE L'ÉDITION ? (10 décembre 2026, au soir)
//
// CE QUI S'EST PASSÉ, CE SOIR, ET MICHAEL L'A VU AVANT MOI. La chaîne est
// devenue automatique à 16h00 UTC ; à 16h52:06 le Mac a déposé l'édition du
// soir ; quarante-sept secondes plus tard Facebook publiait et la notification
// partait. Michael l'a reçue — et elle lui a montré LE FLASH DE MIDI.
//
// Deux causes, et toutes les deux sont de moi.
//
// 1. L'adresse de la notification est « /flash-info/#e-<slug> ». Mais le site
//    se reconstruit en plusieurs minutes : à quarante-sept secondes, l'ancre
//    de l'édition du soir N'EXISTE PAS ENCORE. Le navigateur reste donc en
//    haut de la page, où trône l'édition précédente — celle de midi. La
//    notification disait vrai, la page n'était pas prête.
//
// 2. Sur un événement, la chaîne parcourait « matin, midi, soir » et envoyait
//    une notification par édition déposée du jour. Corrigé dans le workflow :
//    une seule édition par jour, celle du soir (D-29).
//
// D'OÙ CETTE FONCTION. On ne prévient personne avant que la page ne porte
// vraiment l'édition. R-24 dit « ce que la page promet, la machine doit le
// faire » ; la réciproque est tout aussi vraie : ce que la machine annonce,
// la page doit déjà le montrer.
//
// TROIS ÉTATS, JAMAIS DEUX. « La page ne la porte pas encore » et « je n'ai
// pas pu lire la page » ne se confondent pas : le premier s'attend, le second
// se signale. Confondre les deux, c'est soit attendre une page cassée pour
// toujours, soit envoyer sur une page qu'on n'a pas vue.
// -----------------------------------------------------------------------------

export const PORTE = 'porte';
export const PAS_ENCORE = 'pas-encore';
export const PAGE_ILLISIBLE = 'illisible';

/** La marque qui prouve qu'on a bien lu la page du Flash et pas autre chose. */
export const MARQUE_PAGE = 'flash-carte';

/**
 * L'ancre d'une édition sur /flash-info/, telle que `carteFlash()` l'écrit.
 * Une seule définition : si l'une des deux changeait seule, la notification
 * attendrait une ancre qui n'arrive jamais.
 */
export function ancreEdition(slug) {
  return `id="e-${String(slug || '')}"`;
}

/**
 * La page publique porte-t-elle cette édition ?
 *
 * ON VÉRIFIE D'ABORD QU'ON LIT LA BONNE PAGE. Sans la marque, une page
 * d'erreur de l'hébergeur — qui répond parfois 200 — passerait pour « pas
 * encore », et on attendrait six minutes avant de ne rien dire d'utile.
 */
export function jugerPagePorteuse({ http, texte, slug }) {
  if (http === null || http === undefined) {
    return { etat: PAGE_ILLISIBLE, detail: 'pas de reponse de la page' };
  }
  if (Number(http) !== 200) {
    return { etat: PAGE_ILLISIBLE, detail: `HTTP ${http}` };
  }
  const t = String(texte || '');
  if (!t.includes(MARQUE_PAGE)) {
    return { etat: PAGE_ILLISIBLE, detail: 'la reponse ne ressemble pas a /flash-info/' };
  }
  const s = String(slug || '');
  if (!s) return { etat: PAGE_ILLISIBLE, detail: 'aucune edition a chercher' };
  if (t.includes(ancreEdition(s))) {
    return { etat: PORTE, detail: `la page porte deja ${s}` };
  }
  return { etat: PAS_ENCORE, detail: `la page ne porte pas encore ${s}` };
}

/** Combien de temps on attend que le site se reconstruise, et à quel rythme. */
export const ATTENTE_MAX_MS = 6 * 60 * 1000;
export const ATTENTE_PAS_MS = 20 * 1000;

/**
 * Faut-il réessayer, et combien de fois reste-t-il ?
 *
 * Fonction pure, pour que l'attente soit éprouvable sans attendre.
 * `illisible` ne se réessaie PAS : une page qui répond 500 ou qui n'est pas la
 * bonne ne deviendra pas la bonne en vingt secondes, et six minutes d'attente
 * ne feraient que retarder le signalement.
 */
export function faut_il_reessayer({ etat, ecoule, max = ATTENTE_MAX_MS, pas = ATTENTE_PAS_MS }) {
  if (etat === PORTE) return { reessayer: false, raison: 'la page la porte' };
  if (etat === PAGE_ILLISIBLE) return { reessayer: false, raison: 'la page est illisible : on ne patiente pas' };
  const reste = Number(max) - Number(ecoule);
  if (!Number.isFinite(reste) || reste < Number(pas)) {
    return { reessayer: false, raison: 'le temps d\'attente est ecoule' };
  }
  return { reessayer: true, raison: `encore ${Math.round(reste / 1000)} s de patience` };
}

// -----------------------------------------------------------------------------
// LA FRAICHEUR D'UNE ÉDITION (11 décembre 2026)
//
// TROIS PAR JOUR EST LA PROMESSE, ET ELLE N'EST PAS EN CAUSE. La page dit, mot
// pour mot : « Être prévenu à chaque édition », « une notification dès qu'une
// édition est en ligne », « Trois éditions par jour : 7h30, 12h30 et 19h30 ».
// Michael m'a corrigé le 11 décembre — « non, on a écrit : recevez 3× par
// jour » — alors que j'allais ramener la chaîne à une seule notification. La
// réduire aurait fait mentir la seule chose que les abonnés ont lue avant
// d'accepter.
//
// CE QUI MANQUAIT N'EST PAS UNE LIMITE DE NOMBRE, C'EST UNE LIMITE D'ÂGE.
// Le 10 décembre, le dépôt de 16h52:06 UTC a envoyé les trois notifications
// d'un coup : celle du matin, dont l'antenne était passée depuis 11 h 22, et
// celle de midi, depuis 6 h 22. Trois par jour, oui ; une journée entière en
// une minute, non. D-22 le dit déjà pour Facebook : « jamais rétroactivement
// une actualité périmée ». La règle manquait simplement ici.
// -----------------------------------------------------------------------------

/** Au-delà de ce délai après l'heure d'antenne, une édition ne se notifie plus. */
export const FRAICHEUR_HEURES = 3;

export const FRAICHE = 'fraiche';
export const PERIMEE = 'perimee';
export const AGE_INCONNU = 'age-inconnu';

/**
 * Cette édition est-elle encore assez fraîche pour qu'on prévienne quelqu'un ?
 *
 * TROIS ÉTATS, JAMAIS DEUX. Si l'heure d'antenne est illisible, on ne sait pas
 * — et on ne doit ni envoyer en aveugle, ni se taire en prétendant que
 * l'édition est périmée. L'appelant décide, et il le dit.
 *
 * UN ÂGE NÉGATIF EST NORMAL : les éditions sont déposées en avance sur leur
 * heure d'antenne — mesuré trois soirs de suite, 49, 13 et 38 minutes d'avance.
 * Une édition à venir est donc fraîche, évidemment.
 */
export function jugerFraicheur({ heureAntenne, maintenant = new Date(), max = FRAICHEUR_HEURES }) {
  // `Number(null)` VAUT ZÉRO, ET ZÉRO EST UN NOMBRE FINI. Le bac à sable l'a
  // attrapé : une heure d'antenne absente devenait le 1er janvier 1970, l'âge
  // calculé dépassait cinquante ans, et l'édition était déclarée PÉRIMÉE au
  // lieu d'INCONNUE — la notification aurait été supprimée en silence, alors
  // qu'un âge illisible doit crier (R-02 : trois états, jamais deux).
  const instant = (v) => {
    if (v instanceof Date) return v.getTime();
    if (v === null || v === undefined || v === '') return Number.NaN;
    const n = Number(v);
    // Une heure d'antenne en 1970 n'existe pas : zéro est une absence, pas une date.
    return Number.isFinite(n) && n > 0 ? n : Number.NaN;
  };
  const t = instant(maintenant);
  const a = instant(heureAntenne);
  if (!Number.isFinite(t) || !Number.isFinite(a)) {
    return { etat: AGE_INCONNU, heures: null, detail: 'heure d\'antenne illisible' };
  }
  const heures = (t - a) / 3600000;
  const arrondi = Math.round(heures * 10) / 10;
  const borne = Number(max) > 0 ? Number(max) : FRAICHEUR_HEURES;
  if (heures > borne) {
    return {
      etat: PERIMEE,
      heures: arrondi,
      detail: `l'antenne est passée il y a ${arrondi} h, la limite est de ${borne} h`,
    };
  }
  return {
    etat: FRAICHE,
    heures: arrondi,
    detail: heures < 0
      ? `l'antenne est dans ${Math.abs(arrondi)} h — l'édition est en avance, c'est normal`
      : `l'antenne est passée il y a ${arrondi} h`,
  };
}
