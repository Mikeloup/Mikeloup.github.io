// -----------------------------------------------------------------------------
// VEILLE SUR LE JETON INSTAGRAM.
//
// POURQUOI. Le 5 décembre à 04h59 UTC, le jeton a expiré après
// 59 j 23 h 58 min 41 s. Un jeton Meta de longue durée vit 60 jours : ce
// n'était pas une panne, c'était une échéance — et rien ne la surveillait.
// L'édition du matin n'est pas partie, et la chaîne a écrit « fini ».
//
// CE QUE CETTE VEILLE FAIT, chaque jour :
//   1. elle SE SERT du jeton. Un jeton qu'on n'essaie pas est un jeton dont
//      on ne sait rien ;
//   2. elle calcule l'âge depuis le dernier renouvellement déclaré, et
//      prévient à J−15, J−7 et J−2 ;
//   3. elle échoue bruyamment quand le jeton est refusé ou qu'il reste moins
//      de deux jours — un échec de chaîne GitHub envoie un courriel, là où un
//      avertissement imprimé ne réveille personne.
//
// TROIS ÉTATS, JAMAIS DEUX. « Je n'ai pas pu joindre Meta » n'est pas
// « le jeton est bon » et n'est pas non plus « le jeton est mort ».
//
// ELLE N'ÉCRIT NI NE PUBLIE RIEN, et n'imprime jamais la valeur du jeton.
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FICHE = 'data/jetons.json';

/** Un jeton Meta de longue durée vit 60 jours. Mesuré, pas récité. */
export const VIE_JOURS = 60;
export const PALIERS = [15, 7, 2];

export const BON = 'bon';
export const REFUSE = 'refuse';
export const INJOIGNABLE = 'injoignable';

/**
 * Combien de jours reste-t-il ?
 *
 * Rend `null` quand la date de dépôt est inconnue — et `null` n'est pas zéro.
 * Sans date, on ne prétend pas savoir : on le dit, et la veille se contente
 * de l'essai réel.
 */
export function joursRestants(deposeLe, maintenant = new Date()) {
  if (!deposeLe) return null;
  const d = new Date(deposeLe);
  if (Number.isNaN(d.getTime())) return null;
  const ecoule = (maintenant.getTime() - d.getTime()) / 86400000;
  if (ecoule < 0) return null;
  return VIE_JOURS - ecoule;
}

/** Quel palier d'alerte ce reste déclenche-t-il ? Rend null si aucun. */
export function palier(restants) {
  if (restants === null || restants === undefined) return null;
  for (const p of [...PALIERS].sort((a, b) => a - b)) {
    if (restants <= p) return p;
  }
  return null;
}

/**
 * Le verdict d'ensemble, et s'il faut échouer bruyamment.
 *
 * On échoue — donc on envoie un courriel — dans deux cas seulement :
 * le jeton est refusé, ou il reste moins de deux jours. Un avertissement à
 * J−15 ne doit pas faire sonner l'alarme tous les jours pendant deux
 * semaines : on perdrait l'habitude de la regarder.
 */
export function verdict({ etat, restants }) {
  if (etat === REFUSE) {
    return { crier: true, phrase: 'LE JETON EST REFUSE PAR META. Instagram ne publie plus.' };
  }
  if (etat === INJOIGNABLE) {
    return {
      crier: false,
      phrase: 'Meta n\'a pas repondu. CE N\'EST PAS UNE PREUVE QUE LE JETON EST BON.',
    };
  }
  const p = palier(restants);
  if (p === 2) {
    return { crier: true, phrase: `Le jeton expire dans moins de 2 jours (${restants.toFixed(1)} j).` };
  }
  if (p !== null) {
    return { crier: false, phrase: `Le jeton expire dans ${restants.toFixed(1)} jour(s) — palier J-${p}.` };
  }
  if (restants === null) {
    return {
      crier: false,
      phrase: 'Jeton accepte, mais sa date de depot est inconnue : je ne sais pas quand il expire.',
    };
  }
  return { crier: false, phrase: `Jeton accepte. Il reste ${restants.toFixed(1)} jour(s).` };
}

/** Lit la fiche des jetons. Rend un objet vide si elle n'existe pas. */
export async function lireFiche(racine = ROOT) {
  try {
    return JSON.parse(await fs.readFile(path.join(racine, FICHE), 'utf8'));
  } catch {
    return {};
  }
}

// --- exécution ---------------------------------------------------------------
if (import.meta.url === `file://${process.argv[1]}`) {
  const token = process.env.INSTAGRAM_TOKEN;
  if (!token) { console.error('ECHEC : INSTAGRAM_TOKEN absent.'); process.exit(1); }

  // 1. ON SE SERT DU JETON. L'hote est graph.INSTAGRAM.com : se tromper
  // d'hote donne une erreur d'authentification incomprehensible.
  let etat = INJOIGNABLE; let qui = ''; let message = '';
  try {
    const r = await fetch('https://graph.instagram.com/v21.0/me?fields=id,username'
      + `&access_token=${encodeURIComponent(token)}`);
    const brut = await r.text();
    let d = null;
    try { d = JSON.parse(brut); } catch { /* laisse null */ }
    if (d && d.error) {
      etat = REFUSE;
      message = d.error.message || 'refus sans message';
    } else if (d && d.id) {
      etat = BON;
      qui = `${d.username || '?'} [${d.id}]`;
    } else {
      message = `reponse illisible (HTTP ${r.status})`;
    }
  } catch (e) {
    message = `reseau injoignable : ${e.message}`;
  }

  // 2. l'age
  const fiche = await lireFiche();
  const depose = fiche?.instagram?.depose_le || null;
  const restants = joursRestants(depose);

  // 3. le verdict
  const v = verdict({ etat, restants });

  console.log('');
  console.log('VEILLE DU JETON INSTAGRAM');
  console.log(`  compte        : ${qui || '(non obtenu)'}`);
  console.log(`  etat          : ${etat}${message ? ` — ${message}` : ''}`);
  console.log(`  depose le     : ${depose || '(inconnu)'}`);
  console.log(`  jours restants: ${restants === null ? '(inconnu)' : restants.toFixed(1)}`);
  console.log('');
  console.log(`  ${v.phrase}`);
  if (v.crier) {
    console.log('');
    console.log('  QUE FAIRE : renouveler le jeton. La marche a suivre est dans');
    console.log('  le dossier du projet, « renouveler-le-jeton-instagram-le-chemin-exact ».');
    console.log('  Ne transmettez jamais sa valeur dans une conversation.');
    process.exit(1);
  }
  process.exit(0);
}
