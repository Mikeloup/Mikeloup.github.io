// -----------------------------------------------------------------------------
// LA NOTIFICATION DU FLASH DU MATIN (OS-01).
//
// Une notification de navigateur par jour, pour l'édition du matin. C'est le
// seul canal où Tandem TV arrive chez quelqu'un qui n'a rien ouvert — d'où la
// retenue : UNE par jour, jamais deux, et jamais rétroactive.
//
// CE QUI EMPÊCHE LE DOUBLON, ET POURQUOI IL N'Y A PAS DE FICHIER D'ÉTAT.
//
// OneSignal accepte une clé d'idempotence sur la création d'une notification.
// Vérifié dans sa documentation le 6 décembre 2026 :
//
//   « OneSignal detects the duplicate and returns the result of the original
//     request. » — et « Valid for 30 days. »
//   (documentation.onesignal.com/reference/idempotent-notification-requests)
//
// Le champ s'appelle `idempotency_key` ; `external_id` reste accepté, c'est
// son ancien nom. La valeur doit être un UUID au format RFC 9562.
//
// Nous la CALCULONS à partir du slug de l'édition : la même édition donne
// toujours la même clé, donc deux passages pour le même matin ne peuvent pas
// donner deux notifications. La garantie vient du prestataire, pas d'un
// fichier que nous tiendrions — même raisonnement que pour la correspondance
// YouTube/Facebook, qui n'est pas stockée non plus.
//
// CE QUE LA DOCUMENTATION NE DIT PAS, et que je ne suppose donc pas : la forme
// exacte de la réponse quand la clé est rejouée. On ne lit donc pas la réponse
// pour décider « déjà envoyée » — on s'appuie sur la garantie annoncée, et on
// rapporte ce qu'OneSignal a répondu, tel quel.
//
// DEUX MODES, ET LE PRUDENT EST CELUI PAR DÉFAUT :
//   PUBLIER absent ou ≠ « oui » : montre tout, n'envoie rien.
//   PUBLIER=oui : envoie réellement, et c'est sur l'écran des gens.
//
// Variables : ONESIGNAL_API_KEY (obligatoire), MOMENT (défaut « matin »),
// JOUR, PUBLIER.
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as push from '../src/push.mjs';
import * as edi from '../src/editions.mjs';
import * as jrn from '../src/journal.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOSSIER = path.join(ROOT, 'data', 'flash');

export const API = 'https://api.onesignal.com/notifications';

/**
 * Les états d'un envoi. QUATRE depuis le 8 décembre, et ils vivent dans
 * src/push.mjs — parce que build.mjs en avait sa propre version, plus
 * ancienne et fausse, et que deux copies d'une règle finissent toujours par
 * ne plus être d'accord.
 */
export const ENVOYEE = push.ENVOYEE;
export const PERSONNE = push.PERSONNE;
export const REFUSEE = push.REFUSEE;
export const INDETERMINE = push.INDETERMINE;

/**
 * L'espace de noms des UUID — celui de l'URL, défini par la RFC.
 * On ne l'invente pas : c'est une constante publique.
 */
export const ESPACE_URL = '6ba7b811-9dad-11d1-80b4-00c04fd430c8';

/** Un UUID version 5, déterministe : même nom, même UUID, toujours. */
export function uuid5(nom, espace = ESPACE_URL) {
  const h = crypto.createHash('sha1');
  h.update(Buffer.from(espace.replace(/-/g, ''), 'hex'));
  h.update(Buffer.from(String(nom), 'utf8'));
  const b = h.digest();
  b[6] = (b[6] & 0x0f) | 0x50;   // version 5
  b[8] = (b[8] & 0x3f) | 0x80;   // variante RFC
  const s = b.subarray(0, 16).toString('hex');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-`
    + `${s.slice(16, 20)}-${s.slice(20, 32)}`;
}

/**
 * La clé d'idempotence d'une édition.
 *
 * Le préfixe évite qu'un autre usage du même slug, un jour, produise la même
 * clé et fasse taire une notification sans qu'on comprenne pourquoi.
 */
export function cleIdempotence(slug) {
  const s = String(slug || '').trim();
  if (!s) return null;
  return uuid5(`tandem-360:notification-flash:${s}`);
}

// Le libellé vient de src/editions.mjs depuis le 13 décembre 2026 : plus
// d'heure dans un titre, et « de midi » devient « de la mi-journée ».
// La notification est l'endroit où une heure fausse se voit le plus : elle
// arrive sur un téléphone, et le lecteur la lit la montre à la main.

/**
 * Le texte de la notification.
 *
 * Court par nature : un titre qui dit ce que c'est, et un corps qui donne une
 * raison de cliquer — les premiers sujets de l'édition, pas une formule.
 */
export function texteNotification(edition, { config = {}, maxCorps = 120 } = {}) {
  const titre = `Flash Info ${edi.libelleMoment(edition?.moment)}`.trim();

  const sujets = (edition?.titres || []).filter(Boolean);
  let corps = sujets.join(' · ');
  if (!corps) {
    // PAS DE PHRASE INVENTÉE quand l'édition n'a pas de sujets : on dit ce
    // qu'on sait, et rien de plus.
    corps = 'L\'essentiel de l\'actualité israélienne en deux minutes et demie.';
  } else if (corps.length > maxCorps) {
    // On coupe sur un séparateur de sujets, jamais au milieu d'un titre.
    const gardes = [];
    for (const s of sujets) {
      const essai = [...gardes, s].join(' · ');
      if (essai.length > maxCorps) break;
      gardes.push(s);
    }
    corps = gardes.length ? `${gardes.join(' · ')}…` : `${sujets[0].slice(0, maxCorps)}…`;
  }

  const racine = String(config.siteUrl || 'https://www.tandemtv.net').replace(/\/+$/, '');
  const url = edition?.slug ? `${racine}/flash-info/#e-${edition.slug}` : `${racine}/flash-info/`;
  return { titre, corps, url };
}

/** Ce qu'on envoie à OneSignal, en entier. */
export function charge(edition, { config = {}, appId }) {
  const { titre, corps, url } = texteNotification(edition, { config });
  return {
    app_id: appId,
    // LE DESTINATAIRE VIT DANS src/push.mjs, ET IL Y EST EPROUVE.
    // Il etait ecrit ici en dur, et dans build.mjs en dur, et il nommait un
    // segment qui n'existe pas chez OneSignal (« Subscribed Users »). Aucune
    // notification n'est jamais partie. Voir le commentaire de push.SEGMENT.
    ...push.destinataires('flash', { config }),
    headings: { en: titre },
    contents: { en: corps },
    // Navigateur : la page du Flash. App iPhone : l'edition dans l'app
    // (« url » seul ouvrirait Safari depuis l'app ; 18/12).
    web_url: url,
    app_url: edition?.slug ? `tandemtv://flash/${edition.slug}` : 'tandemtv://flash',
    idempotency_key: cleIdempotence(edition?.slug),
  };
}

/**
 * Le verdict sur la réponse d'OneSignal.
 *
 * LE CORPS DE CETTE RÈGLE A DÉMÉNAGÉ dans src/push.mjs le 8 décembre. Il était
 * écrit ici ET dans build.mjs, et les deux versions divergeaient : celle-ci
 * lisait le JSON, celle de build.mjs cherchait le mot « errors » dans le texte
 * brut. Ce commentaire-là le disait déjà — et la correction n'avait jamais été
 * reportée. Une règle à deux endroits finit toujours par exister en deux
 * versions dont une est fausse.
 *
 * Ce qui reste ici n'est qu'un relais, gardé pour les appelants et les
 * épreuves écrits avant le déménagement.
 */
export function jugerReponse({ http, corps }) {
  return push.juger({ http, corps });
}

// --- exécution ---------------------------------------------------------------
/**
 * Inscrit une ligne au journal des notifications.
 *
 * NE LÈVE JAMAIS ET NE CHANGE JAMAIS LE CODE DE SORTIE. Une notification
 * partie reste partie même si le journal n'a pas pu s'écrire : échouer ici
 * ferait sortir en rouge une chaîne qui a réussi, et c'est R-01 à l'envers.
 */
async function noter(champs) {
  const r = await jrn.inscrire(ROOT, { canal: 'onesignal', ...champs },
    { fichier: jrn.FICHIER_NOTIFICATIONS, max: 2000 });
  if (!r.ok) console.error(`(journal non ecrit : ${r.erreur})`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const apiKey = process.env.ONESIGNAL_API_KEY;
  const publier = String(process.env.PUBLIER || '').trim().toLowerCase() === 'oui';
  const moment = String(process.env.MOMENT || 'matin').trim().toLowerCase();
  const jour = String(process.env.JOUR || '').trim();

  if (!apiKey) { console.error('ECHEC : ONESIGNAL_API_KEY absent.'); process.exit(1); }
  if (!['matin', 'midi', 'soir'].includes(moment)) {
    console.error(`ECHEC : MOMENT « ${moment} » inconnu.`);
    process.exit(1);
  }

  const config = JSON.parse(await fs.readFile(path.join(ROOT, 'site.config.json'), 'utf8'));
  const appId = config.push?.oneSignalAppId;
  if (!appId) { console.error('ECHEC : aucun oneSignalAppId dans la configuration.'); process.exit(1); }

  // L'ÉDITION ATTENDUE, ET RIEN D'AUTRE. Même raison que pour le Flash sur
  // Facebook : en automatique, « la plus récente » enverrait l'édition d'hier
  // soir en guise de flash du matin.
  const d = jour || new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const exige = `${d}-${moment}`;

  let fichiers = [];
  try {
    fichiers = (await fs.readdir(DOSSIER)).filter((n) => n.endsWith('.json')).sort();
  } catch (e) {
    console.error(`ECHEC : le dossier des éditions est illisible (${e.message}).`);
    process.exit(1);
  }
  if (!fichiers.includes(`${exige}.json`)) {
    console.log('');
    console.log(`Edition attendue « ${exige} » : pas encore deposee.`);
    console.log('RIEN N\'A ETE ENVOYE, et c\'est voulu. Le passage suivant reessaiera.');
    process.exit(0);
  }
  const edition = JSON.parse(await fs.readFile(path.join(DOSSIER, `${exige}.json`), 'utf8'));

  const p = charge(edition, { config, appId });
  console.log('');
  console.log(`Édition : ${edition.slug}   (${(edition.titres || []).length} sujet(s))`);
  console.log(`Clé      : ${p.idempotency_key}`);
  console.log('           la même édition donnera toujours la même clé :');
  console.log('           OneSignal ne traitera la demande qu\'une fois, 30 jours durant.');
  console.log('');
  console.log('--- Notification envisagée --------------------------------------');
  console.log(`Titre   : ${p.headings.en}`);
  console.log(`Texte   : ${p.contents.en}`);
  console.log(`Adresse : ${p.web_url} (app : ${p.app_url})`);
  console.log('-----------------------------------------------------------------');
  console.log('');

  // --- GARDE-FOU 1 : L'ÉDITION EST-ELLE ENCORE FRAÎCHE ? ---------------------
  //
  // TROIS NOTIFICATIONS PAR JOUR SONT LA PROMESSE DE LA PAGE, et elles le
  // restent. Ce que ce garde-fou refuse, c'est une édition notifiée des HEURES
  // après son antenne : le 10 décembre, le dépôt de 16h52 a envoyé celle du
  // matin (11 h 22 de retard) et celle de midi (6 h 22). D-22 le dit déjà pour
  // Facebook — « jamais rétroactivement une actualité périmée » — et la règle
  // manquait simplement ici.
  //
  // L'heure d'antenne est CALCULÉE par le détecteur d'éditions, qui connaît
  // l'heure d'été d'Israël. Un « +02:00 » écrit en dur se tromperait d'une
  // heure la moitié de l'année.
  const antenne = edi.heureDAntenne(d, moment);
  const frais = push.jugerFraicheur({ heureAntenne: antenne, maintenant: new Date() });
  console.log(`Âge     : ${frais.detail}`);
  if (frais.etat === push.PERIMEE) {
    console.log('');
    console.log('RIEN N\'A ETE ENVOYE, ET C\'EST VOULU.');
    console.log('Cette edition est passee a l\'antenne il y a trop longtemps pour qu\'une');
    console.log('notification ait encore un sens. Les autres editions du jour ne sont pas');
    console.log('touchees : la chaine en envoie bien trois par jour, chacune a son heure.');
    process.exit(0);
  }
  if (frais.etat === push.AGE_INCONNU) {
    console.error('ECHEC : l\'heure d\'antenne de cette edition est illisible.');
    console.error('        On n\'envoie pas en aveugle, et on ne se tait pas non plus.');
    process.exit(1);
  }

  // --- GARDE-FOU 2 : LA PAGE PORTE-T-ELLE DÉJÀ CETTE ÉDITION ? ---------------
  //
  // LE 11 DÉCEMBRE AU MATIN, LA NOTIFICATION A MONTRÉ L'ÉDITION DE LA VEILLE.
  // Le dépôt de 06h15:52 UTC a fait partir la notification de l'édition de
  // 7h30 ; la page, relue à 06h18, portait encore « jeudi 10 décembre · soir »
  // en tête et aucune mention du 11. L'ancre n'existait pas, le navigateur est
  // resté en haut de la page, et c'est l'édition d'hier soir qui s'est
  // affichée. La notification disait vrai ; la page n'était pas prête.
  //
  // ON NE PRÉVIENT DONC PERSONNE AVANT QUE LA PAGE NE PORTE L'ÉDITION, et on
  // ne patiente pas indéfiniment : si elle n'arrive pas, on n'envoie RIEN et on
  // sort en 1 — un silence qui se voit vaut mieux qu'un lien qui déçoit.
  //
  // LE DÉPÔT EN DOUBLE DEVIENT UTILE. Le Mac réécrit chaque fiche vingt à
  // quarante minutes plus tard (FB-18) : ce qu'on comptait comme du bruit est
  // exactement le réessai dont ce cas a besoin, et la clé d'idempotence
  // empêche le double envoi.
  const adressePage = `${String(config.siteUrl || 'https://www.tandemtv.net').replace(/\/+$/, '')}/flash-info/`;
  const debutAttente = Date.now();
  let verdictPage = { etat: push.PAGE_ILLISIBLE, detail: 'pas encore regardee' };
  for (let essai = 1; ; essai += 1) {
    let http = null; let texte = '';
    try {
      const r = await fetch(`${adressePage}?v=${Date.now()}`, { cache: 'no-store' });
      http = r.status;
      texte = await r.text();
    } catch (e) {
      http = null;
      verdictPage = { etat: push.PAGE_ILLISIBLE, detail: `reseau injoignable — ${e.message}` };
    }
    if (http !== null) verdictPage = push.jugerPagePorteuse({ http, texte, slug: edition.slug });
    console.log(`Page    : essai ${essai} — ${verdictPage.detail}`);
    if (!publier) break;            // en apercu on regarde une fois, on n'attend pas
    const suite = push.faut_il_reessayer({ etat: verdictPage.etat, ecoule: Date.now() - debutAttente });
    console.log(`          ${suite.raison}`);
    if (!suite.reessayer) break;
    await new Promise((r) => setTimeout(r, push.ATTENTE_PAS_MS));
  }
  console.log('');

  if (!publier) {
    console.log('Essai à blanc : RIEN n\'a été envoyé.');
    console.log('Pour envoyer réellement, relancer avec PUBLIER=oui.');
    process.exit(0);
  }

  if (verdictPage.etat !== push.PORTE) {
    // UN REFUS DELIBERE EST UN EVENEMENT, et il s'inscrit. C'est la seule
    // facon de distinguer plus tard « la chaine n'a pas tourne » de « la
    // chaine a tourne et a refuse d'envoyer, pour une bonne raison ».
    await noter({
      type: 'refus-page', quoi: edition.slug, etat: jrn.ECHOUE,
      adresse: adressePage, detail: `page non porteuse — ${verdictPage.detail}`,
    });
    console.error('RIEN N\'A ETE ENVOYE, ET C\'EST VOULU.');
    console.error(`La page ${adressePage} ne porte pas l'edition ${edition.slug} :`);
    console.error(`  ${verdictPage.detail}`);
    console.error('');
    console.error('Prevenir des abonnes pour les envoyer sur une page qui montre l\'edition');
    console.error('precedente est pire que ne rien envoyer. Le prochain depot de la fiche');
    console.error('reessaiera, et la cle d\'idempotence empechera le doublon.');
    process.exit(1);
  }

  let http = null; let corps = '';
  try {
    const r = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Key ${apiKey}` },
      body: JSON.stringify(p),
    });
    http = r.status;
    corps = await r.text();
  } catch (e) {
    console.error(`ECHEC : réseau injoignable — ${e.message}`);
    process.exit(1);
  }

  const v = jugerReponse({ http, corps });
  if (v.etat === ENVOYEE) {
    // LE NOMBRE DE DESTINATAIRES EST INSCRIT A CHAQUE LIGNE. C'est ce chiffre,
    // relu dans le temps, qui aurait montre la chute de 17 a 11 du 10 decembre
    // et l'aurait rattachee a un envoi precis.
    await noter({
      type: 'notification', quoi: edition.slug, etat: jrn.PUBLIE,
      id: String(v.id || v.detail || ''), adresse: p.url,
      detail: `${v.destinataires ?? 'inconnu'} destinataire(s) declares par OneSignal`,
    });
    console.log(`SUCCES : notification ${v.detail}`);
    console.log(`         ${v.destinataires ?? '?'} destinataire(s) déclarés par OneSignal`);
    console.log('');
    console.log('ATTENTION : « destinataires » est ce qu\'OneSignal a accepté d\'envoyer,');
    console.log('pas ce que les gens ont vu. Un navigateur fermé la recevra plus tard,');
    console.log('ou jamais. On ne confond pas un envoi avec une lecture.');
    process.exit(0);
  }
  // PERSONNE N'EST ABONNE N'EST PAS UN ECHEC (ANO-10).
  //
  // OneSignal répond « All included players are not subscribed » quand il n'y
  // a personne à prévenir. Le compte en est là : zéro abonné. Cet outil
  // sortait en 1, donc chaque passage se terminait en rouge — et une alarme
  // qui sonne tous les jours sans raison est une alarme qu'on débranche.
  //
  // Ce n'est pas une panne à réparer, c'est une audience à construire : rien
  // dans le code ne fera apparaître des abonnés. On sort donc en 0, en le
  // disant clairement.
  if (v.etat === PERSONNE) {
    await noter({
      type: 'notification', quoi: edition.slug, etat: jrn.SANS_DESTINATAIRE,
      adresse: p.url, detail: 'aucun abonne atteignable — ce n\'est pas une panne',
    });
    console.log(`RIEN A FAIRE : ${v.detail}`);
    console.log('');
    console.log('Ce n\'est pas une panne. La chaîne fonctionne ; il n\'y a simplement');
    console.log('personne d\'abonné aux notifications du navigateur. Tant que ce');
    console.log('chiffre est zéro, aucune notification ne servira à rien.');
    process.exit(0);
  }
  if (v.etat === REFUSEE) {
    await noter({
      type: 'notification', quoi: edition.slug, etat: jrn.ECHOUE,
      detail: `OneSignal a refuse (HTTP ${http}) — ${v.detail}`,
    });
    console.error(`ECHEC : OneSignal a refusé — ${v.detail}`);
    console.error(`        HTTP ${http}`);
    process.exit(1);
  }
  await noter({
    type: 'notification', quoi: edition.slug, etat: jrn.INDETERMINE,
    detail: `reponse illisible (HTTP ${http}) — ${v.detail}`,
  });
  console.error(`INDETERMINE : ${v.detail}`);
  console.error('Je ne sais pas si la notification est partie. Ce n\'est pas un succès.');
  process.exit(1);
}
