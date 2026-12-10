// -----------------------------------------------------------------------------
// LIRE LES RELEVÉS, ET DIRE CE QUI A BOUGÉ.
//
// POURQUOI CE MODULE EXISTE (10 décembre).
//
// Le relevé de référence mesure chaque jour, à 05h17 UTC, les abonnés de tous
// les canaux — YouTube, Instagram, Facebook, la lettre, et les inscrits aux
// notifications. Il les enregistre dans `data/statistiques/`.
//
// Et PERSONNE NE LES REGARDAIT. Le rapport d'audience, qui part une heure plus
// tard et arrive dans la boîte de Michael, ne parlait que de Cloudflare, de
// Search Console et de Kit. Les notifications n'y figuraient pas, Facebook non
// plus. La mesure existait depuis le 2 décembre ; il a fallu chercher à la
// main dans les fichiers pour s'apercevoir, le 9, que les dix-sept inscrits
// étaient des ATTEIGNABLES — et donc que l'envoi était cassé, pas l'audience.
//
// Mesurer sans montrer ne sert à rien. C'est le même défaut que les quatre
// autres de la semaine, sous une forme de plus : une information juste, que
// rien ne porte devant les yeux de quelqu'un.
//
// TROIS ÉTATS, JAMAIS DEUX (R-13). Un canal « indisponible » n'est pas un
// canal à zéro, et une variation calculée depuis un « indisponible » n'est pas
// une variation : c'est une inconnue. Les confondre ferait annoncer « +17 »
// le jour où une lecture se répare, et « −17 » le jour où elle casse.
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
import path from 'node:path';

export const DOSSIER = 'data/statistiques';

/**
 * Les canaux suivis, dans l'ordre où on veut les lire.
 *
 * L'ordre n'est pas décoratif : il va du plus grand public au plus petit, et
 * les notifications sont en tête parce que c'est le chantier du moment.
 */
export const CANAUX = [
  { cle: 'notifications.abonnes', nom: 'Notifications', unite: 'inscrits' },
  { cle: 'facebook.audience', nom: 'Page Facebook', unite: 'abonnés' },
  { cle: 'instagram.abonnes', nom: 'Instagram', unite: 'abonnés' },
  { cle: 'youtube.abonnes', nom: 'YouTube', unite: 'abonnés' },
  { cle: 'newsletter.abonnes', nom: 'Lettre', unite: 'abonnés' },
];

/**
 * L'instant d'un relevé, lu dans son nom de fichier.
 *
 * `etat-20261210075339.json` → 2026-12-10T07:53:39Z. On ne lit pas `_quand`
 * à l'intérieur : il faut alors ouvrir tous les fichiers pour les trier, et
 * un fichier illisible ferait disparaître un relevé du classement.
 * Rend null si le nom ne porte pas d'horodatage — `etat-initial.json`, par
 * exemple, qui est un repère et non une mesure datée.
 */
export function instantDuNom(nom) {
  const m = /^etat-(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\.json$/.exec(String(nom || ''));
  if (!m) return null;
  const [, a, mo, j, h, mi, s] = m.map(Number);
  // Date.UTC NE REFUSE RIEN : le 45 du mois 13 a 99 heures lui donne une date
  // parfaitement valide, en fevrier de l'annee suivante. Un nom de fichier
  // abime deviendrait alors un releve du futur, place en tete du classement,
  // et c'est LUI qu'on comparerait. On verifie donc les composantes.
  if (mo < 1 || mo > 12 || j < 1 || j > 31 || h > 23 || mi > 59 || s > 59) return null;
  const d = new Date(Date.UTC(a, mo - 1, j, h, mi, s));
  if (Number.isNaN(d.getTime())) return null;
  // Et le 31 d'un mois de trente jours glisserait au 1er du suivant.
  if (d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== j) return null;
  return d;
}

/** Les relevés datés, du plus ancien au plus récent. Un fichier illisible est écarté, pas fatal. */
export async function lireTous(racine) {
  let noms = [];
  try { noms = await fs.readdir(path.join(racine, DOSSIER)); } catch { return []; }
  const sortis = [];
  for (const nom of noms) {
    const quand = instantDuNom(nom);
    if (!quand) continue;
    try {
      const brut = await fs.readFile(path.join(racine, DOSSIER, nom), 'utf8');
      sortis.push({ nom, quand, donnees: JSON.parse(brut) });
    } catch { /* un relevé illisible ne doit pas faire tomber le rapport */ }
  }
  return sortis.sort((a, b) => a.quand - b.quand);
}

/**
 * La valeur d'un canal dans un relevé, avec son état.
 *
 * Rend TOUJOURS un objet. `{ connu: false }` quand la mesure n'a pas eu lieu —
 * et c'est différent de `{ connu: true, valeur: 0 }`.
 */
export function valeur(releve, cle) {
  const [bloc, champ] = String(cle || '').split('.');
  const c = releve?.donnees?.[bloc]?.[champ];
  if (!c || c.etat !== 'mesure') return { connu: false };
  const n = Number(c.valeur);
  if (!Number.isFinite(n)) return { connu: false };
  return { connu: true, valeur: n, unite: c.unite || '', note: c.note || '' };
}

/**
 * Le relevé le plus récent qui précède `quand` d'au moins `heures`.
 *
 * Deux relevés peuvent tomber le même jour (c'est arrivé le 9 décembre, à
 * 07h53 et 18h55). Comparer au précédent tout court donnerait alors « depuis
 * ce matin » là où on croit lire « depuis hier ».
 */
export function avant(releves, quand, heures) {
  const limite = quand.getTime() - heures * 3600 * 1000;
  let trouve = null;
  for (const r of releves) {
    if (r.quand.getTime() <= limite) trouve = r;
  }
  return trouve;
}

/**
 * L'écart entre deux mesures, en trois états.
 *
 *   { etat: 'inconnu' }                  l'une des deux n'a pas été mesurée
 *   { etat: 'stable' }                   même valeur
 *   { etat: 'variation', ecart: +33 }    et le signe compte
 */
export function ecart(courant, precedent) {
  if (!courant?.connu || !precedent?.connu) return { etat: 'inconnu' };
  const d = courant.valeur - precedent.valeur;
  if (d === 0) return { etat: 'stable', ecart: 0 };
  return { etat: 'variation', ecart: d };
}

/** « +33 », « −2 », « = », ou « ? » — jamais « +0 » ni un vide ambigu. */
export function phraseEcart(e) {
  if (!e || e.etat === 'inconnu') return '?';
  if (e.etat === 'stable') return '=';
  return e.ecart > 0 ? `+${e.ecart}` : `−${Math.abs(e.ecart)}`;
}

/**
 * La section du rapport quotidien.
 *
 * Rend du Markdown, toujours — même sans aucun relevé, parce qu'un rapport
 * amputé en silence vaut moins qu'un rapport qui dit ce qui lui manque.
 */
export function section(releves) {
  // On ne fait confiance a rien de ce qui arrive ici. lireTous() rend des
  // objets propres, mais cette fonction est appelee par le rapport quotidien :
  // elle ne doit tomber sous aucun pretexte, surtout pas un trou dans la liste.
  const liste = (Array.isArray(releves) ? releves : [])
    .filter((r) => r && typeof r === 'object' && r.quand instanceof Date);
  if (!liste.length) {
    return '\n### Les audiences\n\n'
      + "*Aucun relevé lisible dans `data/statistiques`. Ce n'est pas « zéro abonné » : "
      + "c'est « je n'ai pas pu lire ».*\n";
  }
  const dernier = liste[liste.length - 1];
  const hier = avant(liste, dernier.quand, 20);
  const semaine = avant(liste, dernier.quand, 6 * 24);

  const lignes = CANAUX.map((c) => {
    const v = valeur(dernier, c.cle);
    const chiffre = v.connu ? String(v.valeur) : '*non mesuré*';
    return `| ${c.nom} | ${chiffre} | ${phraseEcart(ecart(v, valeur(hier, c.cle)))} `
      + `| ${phraseEcart(ecart(v, valeur(semaine, c.cle)))} |`;
  });

  const quand = dernier.quand.toISOString().replace('T', ' ').slice(0, 16);
  const manquants = CANAUX.filter((c) => !valeur(dernier, c.cle).connu);

  return `\n### Les audiences\n\n`
    + `| Canal | Aujourd'hui | depuis la veille | depuis 7 jours |\n`
    + `|---|---:|---:|---:|\n${lignes.join('\n')}\n\n`
    + `*Relevé du ${quand} UTC`
    + `${hier ? '' : ' — aucun relevé de la veille, la colonne reste vide'}`
    + `${manquants.length ? ` — non mesuré ce jour : ${manquants.map((c) => c.nom).join(', ')}` : ''}.*\n`
    + `*« ? » signifie « je n'ai pas pu comparer », jamais « zéro ».*\n`;
}
