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

/**
 * Le journal du contrôle du site (10 décembre 2026).
 *
 * POURQUOI UN SECOND FICHIER, ET PAS UN SECOND MODULE. Le registre dit depuis
 * le 8 décembre que « le nombre de contrôles réussis n'est pas lisible : les
 * journaux demandent une clé ». Un verdict qui ne vit que dans les journaux
 * GitHub n'est lisible par personne ici : ni le conteneur ni le Mac n'ont la
 * clé. C'est ce qui a rendu FB-07 démontrable et SITE-02 indémontrable — le
 * publieur Facebook écrit sa preuve DANS LE DÉPÔT, le contrôle du site ne
 * l'écrivait nulle part.
 *
 * Le format de ligne, l'écriture et la relecture restent CEUX-CI, partagés.
 * Deux modules de journal divergeraient (R-25).
 */
export const FICHIER_CONTROLE = 'data/journal-controle-site.jsonl';

/**
 * Le journal du relais Telegram (11 décembre 2026).
 *
 * UN TROISIEME FICHIER, TOUJOURS PAS UN TROISIEME MODULE. Même raison qu'au
 * dessus : le format de ligne, l'écriture et la relecture restent ceux-ci.
 *
 * ET IL A UN SECOND ROLE, QUE LES DEUX AUTRES N'ONT PAS. C'est lui qui
 * empêche le doublon : `aEtePublie` le relit avant chaque envoi. Le relais
 * part sur le dépôt d'une édition, et un dépôt peut se répéter — une fiche
 * remise à jour, une horloge de rattrapage, un `workflow_dispatch` lancé deux
 * fois. Sans ce journal, les 259 membres du groupe recevraient deux fois le
 * même flash. Michael, règle permanente : « Ne jamais provoquer de double
 * publication. »
 */
export const FICHIER_TELEGRAM = 'data/journal-telegram.jsonl';

/**
 * LE JOURNAL DES NOTIFICATIONS (OS-07, ouvert le 10 décembre, fermé ici).
 *
 * POURQUOI IL MANQUAIT, ET CE QUE ÇA A COÛTÉ. Les notifications sont devenues
 * automatiques le 10 décembre et n'écrivaient rien : ni identifiant d'envoi,
 * ni nombre de destinataires, ni verdict. Le soir même, impossible de dire si
 * l'envoi du Flash du soir avait eu lieu. Et le lendemain, quand les
 * destinataires atteignables sont passés de 17 à 11, la perte n'était
 * rattachable à AUCUN envoi : on avait le symptôme sans le journal qui
 * l'expliquerait.
 *
 * C'est exactement R-27 : une chaîne automatique sans journal est une chaîne
 * dont on n'apprendra jamais l'arrêt. Le nombre de destinataires est inscrit à
 * chaque ligne, précisément pour qu'une chute comme celle-là se voie.
 */
export const FICHIER_NOTIFICATIONS = 'data/journal-notifications.jsonl';

/** Les états qu'une ligne peut porter. */
export const PUBLIE = 'publie';
export const ECHOUE = 'echoue';
export const INDETERMINE = 'indetermine';
/**
 * UN QUATRIÈME ÉTAT, et il a fallu une raison sérieuse pour l'ajouter.
 *
 * « Personne n'est abonné » n'est ni un succès ni une panne. L'inscrire en
 * `echoue` ferait sonner une alarme tous les jours sans raison — et une alarme
 * qui sonne pour rien est une alarme qu'on débranche (ANO-10). L'inscrire en
 * `publie` serait un mensonge : rien n'a atteint personne.
 *
 * On le nomme donc, au lieu de le tordre dans un état voisin. C'est la même
 * discipline que le détecteur d'éditions, qui distingue « absence voulue » de
 * « manque inexpliqué » : un état fourre-tout finit toujours par mentir.
 */
export const SANS_DESTINATAIRE = 'sans-destinataire';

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
export async function inscrire(racine, champs, { fichier = FICHIER, max = 0 } = {}) {
  const chemin = path.join(racine, fichier);
  try {
    await fs.mkdir(path.dirname(chemin), { recursive: true });
    await fs.appendFile(chemin, `${ligne(champs)}\n`, 'utf8');
    if (Number(max) > 0) await elaguer(chemin, Number(max));
    return { ok: true, chemin: fichier };
  } catch (e) {
    return { ok: false, erreur: e.message };
  }
}

/**
 * Ne garde que les `max` dernières lignes d'un journal.
 *
 * POURQUOI. Le contrôle du site s'exécutera plusieurs fois par jour, pour
 * toujours. Un fichier qu'on n'élague jamais est un fichier que personne ne
 * nettoiera, et il finira par peser plus que le site. On coupe par le DÉBUT :
 * les lignes récentes sont les seules qui servent à juger.
 *
 * ÉCRITURE EN DEUX TEMPS, parce qu'une coupure au mauvais moment laisserait un
 * journal tronqué : on écrit à côté, puis on renomme — un renommage est
 * atomique sur le même système de fichiers.
 */
async function elaguer(chemin, max) {
  const brut = await fs.readFile(chemin, 'utf8');
  const lignes = brut.split('\n').filter(Boolean);
  if (lignes.length <= max) return;
  const tmp = `${chemin}.en-cours`;
  await fs.writeFile(tmp, `${lignes.slice(-max).join('\n')}\n`, 'utf8');
  await fs.rename(tmp, chemin);
}

/** Relit le journal. Rend un tableau, vide si le fichier n'existe pas. */
export async function lire(racine, { fichier = FICHIER } = {}) {
  try {
    const brut = await fs.readFile(path.join(racine, fichier), 'utf8');
    return brut.split('\n').filter(Boolean).map((l) => {
      try { return JSON.parse(l); } catch { return { etat: 'illisible', brut: l }; }
    });
  } catch {
    return [];
  }
}

/**
 * Cette chose a-t-elle DÉJÀ été publiée, d'après le journal ?
 *
 * POURQUOI CETTE QUESTION EXISTE (8 décembre).
 *
 * Le workflow du Flash se déclenche sur TOUT dépôt dans data/flash/, et son
 * MOMENT est figé sur « soir ». Donc chaque matin, le dépôt de l'édition du
 * matin fait partir une exécution qui sélectionne l'édition du SOIR DE LA
 * VEILLE, la trouve vieille de douze heures, et la déclare périmée.
 *
 * C'est sans conséquence tant que ce refus est muet. Mais dès qu'on le rend
 * bruyant — et il doit l'être, c'est tout l'objet du changement — il faut
 * savoir distinguer « cette édition n'a jamais atteint Facebook » de « cette
 * édition est sortie hier soir, et c'est juste le mauvais moment pour la
 * regarder ». Sans cette distinction, on fabrique deux fausses alarmes par
 * jour, tous les jours : exactement l'alarme qu'on apprend à ignorer.
 *
 * UN JOURNAL VIDE REND « false ». Ne pas trouver n'est pas une preuve
 * d'absence — mais ici l'erreur sûre est de crier : une fausse alarme est
 * bruyante et réparable, un silence ne se remarque pas. C'est le même choix
 * que partout ailleurs cette semaine.
 */
export function aEtePublie(lignes, { canal, quoi } = {}) {
  if (!canal || !quoi) return false;
  return (lignes || []).some((l) => l
    && l.canal === canal
    && l.quoi === quoi
    && l.etat === PUBLIE);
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
