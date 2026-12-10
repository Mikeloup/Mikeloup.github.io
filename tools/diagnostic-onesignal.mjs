// -----------------------------------------------------------------------------
// POURQUOI ONESIGNAL REFUSE — UN DIAGNOSTIC QUI NE PEUT RIEN ENVOYER.
//
// Le 6 décembre, l'envoi de la notification a été refusé :
//
//   HTTP 401 — « Access denied. Please include an 'Authorization: ...' header
//   with a valid API key »
//
// Or le format employé est celui que la documentation montre :
// « Authorization: Key YOUR_API_KEY » vers https://api.onesignal.com/notifications.
// Le soupçon porte donc sur la clé : OneSignal a connu plusieurs générations
// de clés, et l'ancienne s'envoyait avec « Basic » et non « Key ».
//
// CE QUE CET OUTIL FAIT, ET CE QU'IL NE PEUT PAS FAIRE.
//
// Il n'interroge QUE des adresses de LECTURE. Il n'y a pas une seule requête
// capable de créer une notification dans ce fichier — ni POST, ni corps de
// message. Lancé par erreur, il ne peut rien envoyer à personne.
//
// Il essaie les combinaisons documentées d'en-tête et d'hôte, et dit laquelle
// authentifie. C'est une mesure, pas une supposition.
//
// IL N'AFFICHE JAMAIS LA CLÉ. Il en décrit la FORME — longueur, et préfixe
// connu éventuel — parce que c'est ce qui distingue les générations, et que
// cela ne révèle rien d'exploitable.
//
// Variables : ONESIGNAL_API_KEY (obligatoire).
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Les générations de clés OneSignal reconnaissables à leur préfixe.
 *
 * Mesuré sur la clé elle-même, pas récité : on ne dit « ancienne génération »
 * que si aucun préfixe connu n'apparaît, et on le dit comme une hypothèse.
 */
export const PREFIXES = [
  { debut: 'os_v2_app_', quoi: 'clé d\'application (génération actuelle)' },
  { debut: 'os_v2_org_', quoi: 'clé d\'organisation (génération actuelle)' },
];

/**
 * La forme de la clé, sans sa valeur.
 *
 * Rend de quoi comprendre quelle génération on tient, et rien qui permette de
 * s'en servir. Une longueur et un préfixe public ne sont pas un secret.
 */
export function formeDeLaCle(cle) {
  const s = String(cle || '');
  if (!s) return { vide: true, resume: 'absente' };
  const connu = PREFIXES.find((p) => s.startsWith(p.debut));
  return {
    vide: false,
    longueur: s.length,
    prefixe: connu ? connu.debut : null,
    generation: connu ? connu.quoi : 'aucun préfixe connu — probablement une ancienne clé REST',
    resume: `${s.length} caractères, ${connu ? connu.debut : 'sans préfixe connu'}`,
  };
}

/** Les combinaisons à essayer, toutes en LECTURE SEULE. */
export function essais(appId) {
  const q = `app_id=${encodeURIComponent(appId)}&limit=1`;
  return [
    {
      nom: 'Key sur api.onesignal.com',
      url: `https://api.onesignal.com/notifications?${q}`,
      entete: (c) => `Key ${c}`,
      note: 'le format montré par la documentation actuelle',
    },
    {
      nom: 'Basic sur api.onesignal.com',
      url: `https://api.onesignal.com/notifications?${q}`,
      entete: (c) => `Basic ${c}`,
      note: 'le format des anciennes clés REST, sur le nouvel hôte',
    },
    {
      nom: 'Basic sur onesignal.com/api/v1',
      url: `https://onesignal.com/api/v1/notifications?${q}`,
      entete: (c) => `Basic ${c}`,
      note: 'l\'ancienne adresse, avec l\'ancien format',
    },
    {
      nom: 'Bearer sur api.onesignal.com',
      url: `https://api.onesignal.com/notifications?${q}`,
      entete: (c) => `Bearer ${c}`,
      note: 'essayé par acquit de conscience ; non documenté',
    },
  ];
}

/**
 * Le verdict d'un essai. Trois états, comme partout.
 *
 * On ne regarde PAS un mot dans le texte : on regarde le code HTTP, et on lit
 * le JSON quand il y en a.
 */
export function jugerEssai({ http, corps }) {
  if (http === null || http === undefined) {
    return { etat: 'injoignable', detail: 'aucune réponse' };
  }
  if (http === 401 || http === 403) {
    let message = '';
    try { message = JSON.parse(String(corps || '')).errors?.[0] || ''; } catch { /* rien */ }
    return { etat: 'refuse', detail: message || `HTTP ${http}` };
  }
  if (http >= 400) return { etat: 'refuse', detail: `HTTP ${http}` };
  return { etat: 'accepte', detail: `HTTP ${http}` };
}

// -----------------------------------------------------------------------------
// OÙ SONT LES DIX-SEPT ?  (10 décembre)
//
// CE QUI EST MESURÉ, ET QUI NE COLLE PAS :
//
//   relevé du 9 décembre, 07h53 UTC :
//     notifications.abonnes = 17
//     note : « champ messageable_players (atteignables) »
//
//   et le 7 décembre, un envoi refusé par OneSignal :
//     « All included players are not subscribed »
//
// « messageable_players » compte ceux qu'on peut RÉELLEMENT atteindre — par
// opposition à « players », qui compte aussi les désabonnés. Les deux mesures
// sont donc CONTRADICTOIRES : dix-sept personnes joignables, et un envoi qui
// dit n'en trouver aucune.
//
// Cela déplace entièrement la question :
//   « il faut recruter des abonnés »   -> NON
//   « il faut réparer l'envoi »        -> OUI
//
// LA PISTE. Les deux chemins d'envoi — build.mjs et tools/notification-flash.mjs
// — demandent le même destinataire, mot pour mot :
//
//   included_segments: ['Subscribed Users']
//
// Si ce segment a été renommé, supprimé, ou si son filtre exclut les dix-sept,
// OneSignal répond exactement la phrase du 7 décembre. On ne le saura qu'en
// DEMANDANT la liste des segments — ce que personne n'avait fait.
//
// TOUJOURS EN LECTURE SEULE. Ces portes ne créent rien et n'envoient rien ;
// l'épreuve qui interdit tout POST dans ce fichier reste la première de la
// suite, et elle couvre ce bloc comme le reste.
// -----------------------------------------------------------------------------

/** Le segment que les deux chemins d'envoi réclament, mot pour mot. */
export const SEGMENT_DEMANDE = 'Subscribed Users';

/** Les portes par lesquelles demander la liste des segments. Lecture seule. */
export function portesSegments(appId) {
  const a = encodeURIComponent(appId);
  return [
    {
      nom: 'Key sur api.onesignal.com',
      url: `https://api.onesignal.com/apps/${a}/segments`,
      entete: (cle) => `Key ${cle}`,
    },
    {
      nom: 'Basic sur onesignal.com (ancienne génération)',
      url: `https://onesignal.com/api/v1/apps/${a}/segments`,
      entete: (cle) => `Basic ${cle}`,
    },
  ];
}

/**
 * Les segments contenus dans une réponse, quelle que soit sa forme.
 *
 * OneSignal a rendu cette liste sous deux formes selon les versions : un
 * tableau nu, ou un objet portant « segments ». On accepte les deux plutôt
 * que de parier sur l'une — c'est exactement le pari perdu qui a rendu
 * reel_du_soir.sh muet pendant cinq soirs.
 *
 * Rend TOUJOURS un tableau. Un corps illisible rend un tableau vide, et c'est
 * jugerSegments() qui dit que la lecture a échoué — pas cette fonction-ci.
 */
export function lireSegments(corps) {
  let d;
  try { d = JSON.parse(String(corps || '')); } catch { return []; }
  const brut = Array.isArray(d) ? d
    : (d && Array.isArray(d.segments) ? d.segments : null);
  if (!brut) return [];
  return brut
    .filter((s) => s && typeof s === 'object')
    .map((s) => ({
      id: s.id ? String(s.id) : '',
      nom: typeof s.name === 'string' ? s.name : '',
    }))
    .filter((s) => s.nom);
}

/**
 * Le verdict sur une réponse : a-t-on la liste, oui ou non ?
 *
 * TROIS ÉTATS, et « zéro segment » n'est pas « je n'ai pas pu lire » (R-13).
 */
export function jugerSegments({ http, corps } = {}) {
  if (http === null || http === undefined) {
    return { etat: 'injoignable', segments: [], detail: 'aucune réponse' };
  }
  if (http >= 400) {
    let message = '';
    try { message = JSON.parse(String(corps || '')).errors?.[0] || ''; } catch { /* rien */ }
    return { etat: 'refuse', segments: [], detail: message || `HTTP ${http}` };
  }
  const segments = lireSegments(corps);
  if (!segments.length) {
    return {
      etat: 'illisible',
      segments: [],
      detail: 'réponse acceptée, mais aucun segment nommé n\'y est lisible',
    };
  }
  return { etat: 'lu', segments, detail: `${segments.length} segment(s)` };
}

/**
 * Ce que la liste dit du segment que l'envoi réclame.
 *
 * C'est ici que se joue la réponse du 10 décembre. On compare des NOMS, et
 * OneSignal les compare exactement : une majuscule de différence suffit à ce
 * que l'envoi ne trouve personne. On signale donc à part le cas « il existe,
 * mais pas avec cette casse » — autrement on chercherait pendant des jours
 * une suppression qui n'a jamais eu lieu.
 */
export function queDitLaListe(segments, demande = SEGMENT_DEMANDE) {
  // On ne fait confiance a rien de ce qui arrive ici : lireSegments() rend des
  // objets propres, mais cette fonction est aussi appelee par les epreuves et
  // pourra l'etre ailleurs. Un « null » dans la liste ne doit pas faire tomber
  // un diagnostic -- c'est precisement quand tout va mal qu'on le lance.
  const liste = Array.isArray(segments) ? segments : [];
  const noms = liste
    .filter((s) => s && typeof s === 'object' && typeof s.nom === 'string')
    .map((s) => s.nom)
    .filter(Boolean);
  if (noms.includes(demande)) {
    return {
      etat: 'present',
      phrase: `Le segment « ${demande} » existe. Ce n'est donc pas son absence `
        + 'qui vide les envois : il faut regarder son filtre dans OneSignal.',
    };
  }
  const bas = demande.toLowerCase();
  const voisin = noms.find((n) => n.toLowerCase() === bas);
  if (voisin) {
    return {
      etat: 'casse',
      voisin,
      phrase: `Le segment s'appelle « ${voisin} » et le code demande `
        + `« ${demande} ». OneSignal compare exactement : cette seule `
        + 'différence suffit à ce qu\'aucun destinataire ne soit trouvé.',
    };
  }
  return {
    etat: 'introuvable',
    phrase: `AUCUN segment ne s'appelle « ${demande} », alors que build.mjs et `
      + 'tools/notification-flash.mjs le réclament tous les deux. '
      + `C'est la cause du refus « All included players are not subscribed ». `
      + `Segments réellement disponibles : ${noms.length ? noms.join(', ') : 'aucun'}.`,
  };
}

// --- exécution ---------------------------------------------------------------
if (import.meta.url === `file://${process.argv[1]}`) {
  const cle = process.env.ONESIGNAL_API_KEY;
  if (!cle) { console.error('ECHEC : ONESIGNAL_API_KEY absent.'); process.exit(1); }

  const config = JSON.parse(await fs.readFile(path.join(ROOT, 'site.config.json'), 'utf8'));
  const appId = config.push?.oneSignalAppId;
  if (!appId) { console.error('ECHEC : aucun oneSignalAppId dans la configuration.'); process.exit(1); }

  const f = formeDeLaCle(cle);
  console.log('');
  console.log('DIAGNOSTIC ONESIGNAL — LECTURE SEULE, AUCUN ENVOI POSSIBLE');
  console.log('');
  console.log(`  application : ${appId}`);
  console.log(`  la clé      : ${f.resume}`);
  console.log(`                ${f.generation}`);
  console.log('');
  console.log('  Quatre essais, tous en lecture :');
  console.log('');

  let gagnant = null;
  for (const e of essais(appId)) {
    let http = null; let corps = '';
    try {
      const r = await fetch(e.url, { headers: { Authorization: e.entete(cle) } });
      http = r.status;
      corps = await r.text();
    } catch (err) {
      corps = err.message;
    }
    const v = jugerEssai({ http, corps });
    const marque = v.etat === 'accepte' ? 'ACCEPTE' : (v.etat === 'refuse' ? ' refuse' : '   ?   ');
    console.log(`  ${marque}  ${e.nom}`);
    console.log(`           ${e.note}`);
    console.log(`           ${v.detail}`);
    if (v.etat === 'accepte' && !gagnant) gagnant = e;
    console.log('');
  }

  console.log('-----------------------------------------------------------------');

  // --- OU SONT LES DIX-SEPT ? ------------------------------------------------
  // On ne demande la liste des segments que si une porte authentifie : sinon
  // on sait deja que le probleme est la cle, et interroger davantage ne
  // ferait qu'ajouter du bruit a un diagnostic deja tranche.
  if (gagnant) {
    console.log('');
    console.log('LES SEGMENTS — OU SONT LES DIX-SEPT ABONNES ?');
    console.log('');
    console.log(`  Les deux chemins d'envoi reclament « ${SEGMENT_DEMANDE} ».`);
    console.log('  On demande donc a OneSignal la liste de ses segments.');
    console.log('');

    let vu = null;
    for (const p of portesSegments(appId)) {
      let http = null; let corps = '';
      try {
        const r = await fetch(p.url, { headers: { Authorization: p.entete(cle) } });
        http = r.status;
        corps = await r.text();
      } catch (err) {
        corps = err.message;
      }
      const v = jugerSegments({ http, corps });
      console.log(`  ${v.etat === 'lu' ? '   LU  ' : '  ' + v.etat.padEnd(5)}  ${p.nom}`);
      console.log(`           ${v.detail}`);
      if (v.etat === 'lu' && !vu) vu = v;
    }
    console.log('');

    if (!vu) {
      console.log('  LA LISTE DES SEGMENTS N\'A PAS PU ETRE LUE.');
      console.log('  Ce n\'est pas « il n\'y a aucun segment » : c\'est « je n\'ai pas pu');
      console.log('  savoir ». La cle authentifie pour lire l\'application, mais pas');
      console.log('  pour lire les segments — c\'est le signe d\'une cle d\'application');
      console.log('  la ou il faudrait une cle d\'organisation.');
    } else {
      for (const s of vu.segments) {
        console.log(`    - ${s.nom}${s.id ? `   (${s.id})` : ''}`);
      }
      console.log('');
      const verdict = queDitLaListe(vu.segments);
      console.log(`  ${verdict.etat === 'present' ? 'RESULTAT' : 'CAUSE TROUVEE'} :`);
      console.log(`  ${verdict.phrase}`);
      if (verdict.etat !== 'present') {
        console.log('');
        console.log('  A CORRIGER AU MEME ENDROIT DANS LES DEUX FICHIERS :');
        console.log('    build.mjs                     included_segments: [...]');
        console.log('    tools/notification-flash.mjs  included_segments: [...]');
        console.log('  Ne rien changer sans me coller cette sortie : le nom exact');
        console.log('  compte, et c\'est justement ce qui a casse.');
      }
    }
    console.log('');
    console.log('-----------------------------------------------------------------');
  }

  if (gagnant) {
    console.log(`LA CLE EST BONNE, et le bon format est : ${gagnant.nom}`);
    console.log('');
    console.log('Il n\'y a donc rien a renouveler : c\'est le code qui doit changer');
    console.log('d\'en-tete. Cela concerne tools/notification-flash.mjs ET build.mjs,');
    console.log('qui envoie ses notifications de nouvelles videos avec le meme format');
    console.log('depuis le debut, sans jamais faire echouer une chaine.');
    process.exit(0);
  }
  console.log('AUCUN FORMAT N\'AUTHENTIFIE.');
  console.log('');
  console.log('La clé elle-même est donc en cause : revoquee, expiree, ou prise sur');
  console.log('une autre application. A renouveler dans le tableau de bord OneSignal,');
  console.log('puis a deposer DIRECTEMENT dans le secret GitHub ONESIGNAL_API_KEY --');
  console.log('jamais dans une conversation, jamais en capture d\'ecran.');
  console.log('');
  console.log('ET UNE CONSEQUENCE A MESURER : build.mjs envoie ses notifications avec');
  console.log('cette meme cle et ne fait qu\'avertir en cas de refus. Si elle ne vaut');
  console.log('plus rien, aucune notification de nouvelle video n\'est partie depuis');
  console.log('qu\'elle a cesse de valoir -- et rien ne l\'a jamais signale.');
  process.exit(1);
}
