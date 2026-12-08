// -----------------------------------------------------------------------------
// L'ÉTAT D'UNE ÉDITION DU FLASH — CINQ ÉTATS, PAS DEUX.
//
// POURQUOI CE MODULE EXISTE.
//
// Le 4 décembre au soir et le 5 décembre à midi, deux éditions n'ont jamais
// existé. Établi le 8 décembre dans les journaux du Mac : « 2026-12-04-soir »
// et « 2026-12-05-midi » n'apparaissent AUCUNE FOIS dans les vingt fichiers de
// ~/mnt/tandem-360/logs, là où une édition normale comme « 2026-12-08-matin »
// y laisse trente-six traces. Et flash_vers_le_site.out, qui voit passer tout
// ce qui est fabriqué, connaît les soirs du 1, 2, 3, 5, 6 et 7 décembre : le 4
// est le seul trou. Elles n'ont pas été perdues en route. Elles n'ont pas été
// produites.
//
// Personne ne l'a su. Le filet des horloges tourne toutes les heures, mais il
// surveille la FRAÎCHEUR DES RELEVÉS de Stories et le relevé du compte — il ne
// demande jamais si une édition attendue existe. Les mots « manquant »,
// « introuvable » et « absent » n'apparaissent pas une seule fois dans ses
// 38 Ko. Michael l'a appris de moi, quatre jours plus tard.
//
// CE QUE DEMANDE D-24 (ChatGPT, 7 décembre). Le système doit distinguer :
//   une édition attendue et effectivement publiée ;
//   une édition volontairement non produite ;
//   une édition annulée après incident ;
//   une édition attendue mais manquante sans justification ;
//   une édition dont le statut reste inconnu.
//
// LE POINT DUR : UNE MACHINE NE PEUT PAS DEVINER UNE INTENTION.
//
// Rien, dans un disque, ne distingue « il n'y a pas eu de Flash ce soir-là
// parce qu'il n'y en avait pas » de « il n'y a pas eu de Flash ce soir-là
// parce que la chaîne est tombée ». L'absence est identique. Croire qu'un
// programme peut trancher serait reconduire la faute de R-14 : un garde-fou
// qui devine est un garde-fou qui se tait au mauvais moment.
//
// Les deux états « volontaires » se DÉCLARENT donc, dans un fichier du dépôt.
// Sans déclaration, une absence échue est MANQUANTE — et elle crie. C'est le
// bon défaut : il coûte une déclaration quand on saute une édition exprès, et
// il ne laisse jamais une panne passer pour un choix.
//
// TROIS RÈGLES QUI ONT COÛTÉ CHER AILLEURS, APPLIQUÉES ICI
//
//   1. UNE DÉCLARATION EXCUSE UNE ABSENCE, ELLE NE FABRIQUE PAS UNE PRÉSENCE.
//      Si une édition est déclarée non produite mais que le fichier existe, on
//      ne dit pas « non produite » : on dit INCONNU, en nommant la
//      contradiction. La déclaration est périmée ou fausse, et il faut le voir.
//
//   2. UN FICHIER DE DÉCLARATIONS ILLISIBLE N'EST PAS UN FICHIER VIDE.
//      S'il existe et qu'on ne peut pas le lire, on ne sait PAS ce qui a été
//      déclaré : toute absence devient INCONNU, et la panne de lecture est
//      signalée pour elle-même. Un compteur doit pouvoir dire « je n'ai pas pu
//      compter » (R-13).
//
//   3. UNE DÉCLARATION SANS MOTIF N'EST PAS UNE DÉCLARATION.
//      Elle sera relue dans six mois par quelqu'un qui ne se souvient de rien.
//      Sans motif, l'édition est INCONNUE, pas excusée.
//
// ET UN SIXIÈME ÉTAT, QUI N'EST PAS UN VERDICT : À VENIR. Une édition dont
// l'heure n'est pas passée n'est pas manquante. Les confondre faisait crier le
// contrôle du matin à propos du soir, tous les jours — déjà corrigé une fois.
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
import path from 'node:path';

/** Où se déclarent les absences voulues, relativement à la racine du dépôt. */
export const FICHIER = 'data/editions-declarees.json';

/** Les heures d'antenne, en Israël. C'est le fuseau de la chaîne. */
export const MOMENTS = [
  { nom: 'matin', heure: 7, minute: 30 },
  { nom: 'midi', heure: 12, minute: 30 },
  { nom: 'soir', heure: 19, minute: 30 },
];

/**
 * Le délai de grâce après l'heure d'antenne, en minutes.
 *
 * Le dépôt ne suit pas l'antenne à la seconde : mesuré sur les dépôts réels,
 * il arrive entre 30 et 65 minutes après. Deux heures laissent de la marge
 * sans rendre le contrôle aveugle.
 */
export const GRACE_MINUTES = 120;

// --- les cinq états, plus celui qui n'en est pas un -------------------------
export const PUBLIEE = 'publiee';         // attendue, et elle est là
export const SANS_FLASH = 'sans-flash';   // volontairement non produite (déclarée)
export const ANNULEE = 'annulee';         // annulée après incident (déclarée)
export const MANQUANTE = 'manquante';     // absente, et rien ne l'explique
export const INCONNU = 'inconnu';         // on ne sait pas, et on le dit
export const A_VENIR = 'a-venir';         // son heure n'est pas passée

/** Les deux états qu'une déclaration peut porter. Pas d'autre. */
export const DECLARABLES = [SANS_FLASH, ANNULEE];

/** Ce qui doit réveiller quelqu'un. Une absence inexpliquée, ou un doute. */
export const ALARMANTS = [MANQUANTE, INCONNU];

/** La date du jour en Israël, « AAAA-MM-JJ ». */
export function jourEnIsrael(maintenant = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(maintenant);
}

/**
 * Le décalage d'Israël pour un jour donné, sous la forme « +02:00 ».
 *
 * Calculé, pas récité : Israël passe à l'heure d'été et un « +02:00 » écrit en
 * dur se tromperait d'une heure la moitié de l'année.
 */
export function decalageIsrael(jour) {
  const midi = new Date(`${jour}T12:00:00Z`);
  const ici = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jerusalem', hour: '2-digit', hour12: false,
  }).format(midi);
  const h = Number(ici) - 12;
  const signe = h < 0 ? '-' : '+';
  return `${signe}${String(Math.abs(h)).padStart(2, '0')}:00`;
}

/** Le rang d'un slug, pour que l'ordre du texte soit l'ordre du temps. */
export function rang(slug) {
  const m = String(slug).match(/^(\d{4}-\d{2}-\d{2})-(matin|midi|soir)$/);
  if (!m) return null;
  return `${m[1]}-${MOMENTS.findIndex((x) => x.nom === m[2])}`;
}

/** L'heure d'antenne d'une édition, en vrai temps. */
export function heureDAntenne(jour, moment) {
  const m = MOMENTS.find((x) => x.nom === moment);
  if (!m) return null;
  const d = new Date(`${jour}T${String(m.heure).padStart(2, '0')}:`
    + `${String(m.minute).padStart(2, '0')}:00${decalageIsrael(jour)}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Relit le fichier des déclarations.
 *
 * Rend `{ lisible, declarations, erreur }`. ABSENT N'EST PAS ILLISIBLE :
 * un fichier qui n'existe pas est un fichier sans déclaration, et c'est
 * lisible. Un fichier présent mais cassé rend `lisible: false` — et alors le
 * jugement ne fera plus la différence entre déclaré et manquant.
 */
export async function lireDeclarations(racine) {
  const chemin = path.join(racine, FICHIER);
  let brut;
  try {
    brut = await fs.readFile(chemin, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return { lisible: true, declarations: {}, erreur: '' };
    return { lisible: false, declarations: {}, erreur: `lecture impossible : ${e.message}` };
  }
  let objet;
  try {
    objet = JSON.parse(brut);
  } catch (e) {
    return { lisible: false, declarations: {}, erreur: `JSON illisible : ${e.message}` };
  }
  if (!objet || typeof objet !== 'object' || Array.isArray(objet)) {
    return { lisible: false, declarations: {}, erreur: 'le fichier ne porte pas un objet' };
  }
  return { lisible: true, declarations: objet, erreur: '' };
}

/**
 * Ce qu'une déclaration vaut, prise seule.
 *
 * Rend `{ etat, motif, raison }`. `raison` n'est rempli que quand la
 * déclaration est refusée — et une déclaration refusée vaut INCONNU, jamais
 * MANQUANTE : on a bien vu que quelqu'un avait voulu dire quelque chose.
 */
export function jugerDeclaration(d) {
  if (d === null || d === undefined) return null;
  if (typeof d !== 'object' || Array.isArray(d)) {
    return { etat: INCONNU, motif: '', raison: 'la déclaration n\'est pas un objet' };
  }
  const etat = String(d.etat || '').trim();
  const motif = String(d.motif || '').trim();
  if (!etat) return { etat: INCONNU, motif, raison: 'déclaration sans état' };
  if (!DECLARABLES.includes(etat)) {
    return {
      etat: INCONNU,
      motif,
      raison: `état déclaré inconnu : « ${etat} » (attendu : ${DECLARABLES.join(' ou ')})`,
    };
  }
  if (!motif) return { etat: INCONNU, motif, raison: `déclaration « ${etat} » sans motif` };
  return { etat, motif, raison: '' };
}

/**
 * L'état de chaque édition attendue sur les `jours` derniers jours.
 *
 * Rend une liste de `{ slug, jour, moment, etat, motif, raison }`.
 *
 * AVANT LA PREMIÈRE ÉDITION, IL N'Y A PAS DE TROU : la borne se lit dans les
 * données (le plus ancien slug connu) et non dans une date écrite en dur.
 * Sans elle, le contrôle reprochait au service de ne pas avoir existé.
 */
export function juger({
  slugs = [],
  declarations = {},
  declarationsLisibles = true,
  maintenant = new Date(),
  jours = 7,
} = {}) {
  const connus = new Set(slugs);
  const rangs = slugs.map(rang).filter(Boolean).sort();
  const premier = rangs.length ? rangs[0] : null;

  const out = [];
  for (let d = jours - 1; d >= 0; d -= 1) {
    // On recule jour par jour dans le calendrier d'Israël, sans arithmétique
    // sur les heures : un changement d'heure décalerait tout d'une heure.
    const jour = jourEnIsrael(new Date(maintenant.getTime() - d * 86400000));
    for (const m of MOMENTS) {
      const slug = `${jour}-${m.nom}`;
      if (premier && rang(slug) < premier) continue;
      out.push(jugerUne({
        slug, jour, moment: m.nom, connus, declarations, declarationsLisibles, maintenant,
      }));
    }
  }
  return out;
}

function jugerUne({ slug, jour, moment, connus, declarations, declarationsLisibles, maintenant }) {
  const presente = connus.has(slug);
  const brute = Object.prototype.hasOwnProperty.call(declarations, slug)
    ? declarations[slug] : null;
  const declaree = jugerDeclaration(brute);

  // RÈGLE 1 — une déclaration n'efface pas un fichier qui existe.
  if (presente) {
    if (declaree && declaree.etat !== INCONNU) {
      return {
        slug, jour, moment, etat: INCONNU, motif: declaree.motif,
        raison: `déclarée « ${declaree.etat} » mais l'édition est bien là`,
      };
    }
    return { slug, jour, moment, etat: PUBLIEE, motif: '', raison: '' };
  }

  // Absente. Une déclaration valable l'explique — même avant l'heure : on
  // peut annoncer la veille qu'il n'y aura pas de Flash demain soir.
  if (declaree) {
    return {
      slug, jour, moment, etat: declaree.etat, motif: declaree.motif, raison: declaree.raison,
    };
  }

  // Absente et non déclarée. Son heure est-elle passée ?
  const limite = heureDAntenne(jour, moment);
  if (!limite) {
    return { slug, jour, moment, etat: INCONNU, motif: '', raison: 'heure d\'antenne illisible' };
  }
  const echue = maintenant.getTime() - limite.getTime() > GRACE_MINUTES * 60000;
  if (!echue) return { slug, jour, moment, etat: A_VENIR, motif: '', raison: '' };

  // RÈGLE 2 — si l'on n'a pas pu lire les déclarations, on ne sait pas si
  // cette absence était voulue. On ne l'accuse pas, et on ne l'absout pas.
  if (!declarationsLisibles) {
    return {
      slug, jour, moment, etat: INCONNU, motif: '',
      raison: 'absente, et les déclarations sont illisibles',
    };
  }
  return { slug, jour, moment, etat: MANQUANTE, motif: '', raison: 'absente, rien ne l\'explique' };
}

/** Le compte par état, pour un rapport. Tous les états, même à zéro. */
export function resume(jugements) {
  const compte = {
    [PUBLIEE]: 0, [SANS_FLASH]: 0, [ANNULEE]: 0, [MANQUANTE]: 0, [INCONNU]: 0, [A_VENIR]: 0,
  };
  for (const j of jugements) {
    if (Object.prototype.hasOwnProperty.call(compte, j.etat)) compte[j.etat] += 1;
    else compte[INCONNU] += 1;
  }
  return { total: jugements.length, ...compte };
}

/**
 * Pendant combien de jours un trou doit-il crier ?
 *
 * Deux trous de la semaine dernière ne doivent pas faire échouer la chaîne
 * chaque matin jusqu'à la fin des temps : on s'habituerait, et R-14 vient
 * justement d'être écrite là-dessus. On crie pour aujourd'hui et hier — les
 * seuls où l'on peut encore agir — et on LISTE les plus anciens sans crier.
 */
export const CRIER_JOURS = 2;

/**
 * Ce qui doit réveiller quelqu'un maintenant.
 *
 * Les absences inexpliquées ET les doutes, sur les jours récents. Un INCONNU
 * n'est pas un succès : il compte comme une alarme, parce qu'il veut dire que
 * le contrôle lui-même est en panne.
 */
export function aCrier(jugements, maintenant = new Date()) {
  const recents = new Set();
  for (let d = 0; d < CRIER_JOURS; d += 1) {
    recents.add(jourEnIsrael(new Date(maintenant.getTime() - d * 86400000)));
  }
  return jugements.filter((j) => ALARMANTS.includes(j.etat) && recents.has(j.jour));
}

/** Une ligne lisible par un humain, pour un rapport ou un journal. */
export function phrase(j) {
  const quoi = `${j.jour} ${j.moment}`;
  if (j.etat === PUBLIEE) return `${quoi} : publiée`;
  if (j.etat === SANS_FLASH) return `${quoi} : pas de Flash ce jour-là — ${j.motif}`;
  if (j.etat === ANNULEE) return `${quoi} : annulée après incident — ${j.motif}`;
  if (j.etat === A_VENIR) return `${quoi} : à venir`;
  if (j.etat === MANQUANTE) return `${quoi} : MANQUANTE, rien ne l'explique`;
  return `${quoi} : INCONNU — ${j.raison || 'sans raison donnée'}`;
}
