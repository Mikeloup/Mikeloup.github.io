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
