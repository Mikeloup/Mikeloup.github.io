// -----------------------------------------------------------------------------
// LE JOURNAL DES PUBLICATIONS.
//
// Michael, 7 décembre : « Je ne veux pas uniquement savoir que les workflows
// ont été installés ou que GitHub indique success. Je veux la preuve que les
// publications sont réellement visibles. »
//
// Un « success » de GitHub ne dit rien : une chaîne qui n'a rien publié sort
// avec le même code qu'une chaîne qui a publié. Et le journal d'une exécution
// s'efface, demande une clé pour être relu, et n'existe plus au bout de
// quelques semaines.
//
// Ce journal-ci vit DANS LE DEPOT. Chaque publication confirmée y inscrit une
// ligne, avec l'identifiant rendu par la plateforme et l'adresse publique.
// N'importe qui peut ensuite ouvrir le fichier et vérifier — sans jeton, sans
// tableau de bord, et des mois plus tard.
//
// ON N'INSCRIT QUE CE QUI A ETE CONFIRME PAR UNE RELECTURE. Un identifiant
// rendu par une API n'est pas une publication visible : la ligne n'est écrite
// qu'après que la plateforme a confirmé le même objet. Un journal qui
// contiendrait des publications imaginaires serait pire qu'aucun journal.
//
// ON N'INSCRIT PAS LES NON-EVENEMENTS. « Rien à publier » arrive quatre-vingt
// -seize fois par jour : l'inscrire noierait les vraies lignes. Les échecs,
// eux, sont inscrits : ce sont des événements.
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
import path from 'node:path';

/** Le chemin du journal, relatif à la racine du dépôt. */
export const FICHIER = 'data/journal-facebook.jsonl';

/** Les états qu'une ligne peut porter. Trois, jamais deux. */
export const PUBLIE = 'publie';
export const ECHOUE = 'echoue';
export const INDETERMINE = 'indetermine';

/**
 * Une ligne de journal, mise en forme.
 *
 * Les clés sont courtes et stables : ce fichier sera relu par des outils qui
 * n'existent pas encore. L'horodatage est en UTC et au format ISO, pour qu'un
 * tri alphabétique soit un tri chronologique.
 */
export function ligne({
  canal, type, quoi, etat, id = '', adresse = '', detail = '', quand = new Date(),
}) {
  return JSON.stringify({
    quand: new Date(quand).toISOString(),
    canal: String(canal || ''),
    type: String(type || ''),
    quoi: String(quoi || ''),
    etat: String(etat || ''),
    id: String(id || ''),
    adresse: String(adresse || ''),
    detail: String(detail || '').slice(0, 300),
  });
}

/**
 * Ajoute une ligne au journal. Ne lève jamais.
 *
 * UN ECHEC D'ECRITURE NE DOIT PAS FAIRE ECHOUER UNE PUBLICATION REUSSIE :
 * la publication, elle, a bien eu lieu. On le signale et on continue.
 */
export async function inscrire(racine, champs) {
  const chemin = path.join(racine, FICHIER);
  try {
    await fs.mkdir(path.dirname(chemin), { recursive: true });
    await fs.appendFile(chemin, `${ligne(champs)}\n`, 'utf8');
    return { ok: true, chemin: FICHIER };
  } catch (e) {
    return { ok: false, erreur: e.message };
  }
}

/** Relit le journal. Rend un tableau, vide si le fichier n'existe pas. */
export async function lire(racine) {
  try {
    const brut = await fs.readFile(path.join(racine, FICHIER), 'utf8');
    return brut.split('\n').filter(Boolean).map((l) => {
      try { return JSON.parse(l); } catch { return { etat: 'illisible', brut: l }; }
    });
  } catch {
    return [];
  }
}

/**
 * Ce que le journal dit d'une journée, pour un rapport.
 *
 * Rend des comptes par état — et une ligne illisible est comptée comme telle,
 * jamais ignorée en silence.
 */
export function resume(lignes, { jour = null } = {}) {
  const retenues = jour
    ? lignes.filter((l) => String(l.quand || '').startsWith(jour))
    : lignes;
  const compte = { publie: 0, echoue: 0, indetermine: 0, illisible: 0 };
  for (const l of retenues) {
    const e = l.etat === PUBLIE ? 'publie'
      : (l.etat === ECHOUE ? 'echoue'
        : (l.etat === INDETERMINE ? 'indetermine' : 'illisible'));
    compte[e] += 1;
  }
  return { total: retenues.length, ...compte, lignes: retenues };
}
