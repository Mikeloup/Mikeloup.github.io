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
 * COMMENT ON NOMME UNE ÉDITION DEVANT LE PUBLIC — 13 décembre 2026.
 *
 * LES HEURES CI-DESSUS NE SONT PAS DES TITRES. Elles servent à juger si une
 * édition est en retard, à venir ou manquante, et à rien d'autre.
 *
 * POURQUOI. Le 13 décembre, l'édition de midi a été déposée à 10h52 et elle
 * est partie sur Telegram à 10h53 — sous le titre « édition du midi (12h30) ».
 * Michael l'a vue à 10h55 : « si tu notes flash de 12h30 et que tu l'envoies
 * comme maintenant à 10h55 ça le fait pas ». Il a raison, et ce n'est pas un
 * détail : une heure écrite dans un titre est une promesse, et le lecteur la
 * confronte à sa montre. Le dépôt arrive entre 30 et 65 minutes après
 * l'antenne — parfois avant, quand la revue de presse paraît tôt — donc
 * l'heure affichée sera fausse plus souvent qu'elle ne sera juste.
 *
 * LA RÈGLE : un titre dit le MOMENT DE LA JOURNÉE, jamais une heure.
 * C'est aussi ce que la voix dit déjà à l'antenne : « voici le flash de la
 * mi-journée ». Le site, Telegram, Facebook, la notification et la lettre
 * disent désormais la même chose que la voix.
 *
 * SOURCE UNIQUE. Ces libellés sont ici, et nulle part ailleurs. Avant, trois
 * tables les répétaient — render.mjs, facebook.mjs, notification-flash.mjs —
 * et elles divergeaient déjà : « de midi » chez les deux dernières,
 * « du midi (12h30) » chez la première. Une épreuve verrouille l'unicité.
 */
export const LIBELLE_MOMENT = {
  matin: 'du matin',
  midi: 'de la mi-journée',
  soir: 'de la soirée',
};

/**
 * Le moment d'une édition, en toutes lettres : « de la mi-journée ».
 *
 * Rend une chaîne VIDE pour un moment inconnu, jamais le code brut : mieux
 * vaut « Flash Info » tout court qu'un « Flash Info xyz » qui trahit la
 * mécanique. L'appelant compose, et échappe s'il écrit du HTML.
 */
export function libelleMoment(moment) {
  return LIBELLE_MOMENT[String(moment || '').trim().toLowerCase()] || '';
}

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
 * Vrai si « AAAA-MM-JJ » désigne un jour qui existe.
 *
 * LE MÊME DÉFAUT POUR LA DEUXIÈME FOIS EN DEUX JOURS. Le 9 décembre, dans
 * src/releves.mjs, `Date.UTC` acceptait le 45e jour du mois 13 et rendait
 * février 2027. Ici, le format seul était vérifié : « 2026-13-45-soir » passait
 * l'expression régulière de `rang()`, puis `Intl` recevait une date invalide et
 * LEVAIT — un seul fichier mal nommé dans data/flash/ faisait tomber la lettre
 * hebdomadaire entière.
 *
 * Un format n'est pas un calendrier. On reconstruit la date et on vérifie
 * qu'elle rend bien les trois nombres qu'on lui a donnés.
 */
export function jourValide(jour) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(jour || ''));
  if (!m) return false;
  const [an, mois, j] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(an, mois - 1, j));
  return d.getUTCFullYear() === an && d.getUTCMonth() === mois - 1 && d.getUTCDate() === j;
}

/**
 * Le décalage d'Israël pour un jour donné, sous la forme « +02:00 ».
 *
 * Calculé, pas récité : Israël passe à l'heure d'été et un « +02:00 » écrit en
 * dur se tromperait d'une heure la moitié de l'année.
 *
 * Rend `null` sur un jour qui n'existe pas, au lieu de lever.
 */
export function decalageIsrael(jour) {
  if (!jourValide(jour)) return null;
  const midi = new Date(`${jour}T12:00:00Z`);
  const ici = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jerusalem', hour: '2-digit', hour12: false,
  }).format(midi);
  const h = Number(ici) - 12;
  const signe = h < 0 ? '-' : '+';
  return `${signe}${String(Math.abs(h)).padStart(2, '0')}:00`;
}

/**
 * LE SAMEDI, MATIN ET MIDI NE PASSENT QU'À LA RADIO — 26 décembre 2026.
 *
 * Michael, à 10h58 : « on va garder le flash info matin et midi pour la radio
 * uniquement ». Ces deux éditions existent à l'antenne et n'arrivent jamais
 * ici : leur absence est attendue chaque semaine, elle ne se déclare pas une
 * par une. Le soir du samedi, lui, reste attendu.
 *
 * Comme une déclaration, la règle excuse une absence, elle n'efface pas une
 * présence : l'édition du matin du 26 décembre, déjà publiée, reste publiée.
 */
export const RADIO_SEULEMENT_DEPUIS = '2026-12-26';

/** Vrai pour une édition que le site n'attend pas, parce qu'elle ne passe qu'à la radio. */
export function radioSeulement(jour, moment) {
  return jourValide(jour) && jour >= RADIO_SEULEMENT_DEPUIS
    && (moment === 'matin' || moment === 'midi')
    && new Date(`${jour}T12:00:00Z`).getUTCDay() === 6;
}

/** Le rang d'un slug, pour que l'ordre du texte soit l'ordre du temps. */
export function rang(slug) {
  const m = String(slug).match(/^(\d{4}-\d{2}-\d{2})-(matin|midi|soir)$/);
  if (!m) return null;
  return `${m[1]}-${MOMENTS.findIndex((x) => x.nom === m[2])}`;
}

/** L'heure d'antenne d'une édition, en vrai temps. `null` si on ne sait pas. */
export function heureDAntenne(jour, moment) {
  const m = MOMENTS.find((x) => x.nom === moment);
  if (!m) return null;
  if (!jourValide(jour)) return null;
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

  // Absente, non déclarée, mais réservée à la radio : rien ne manque au site.
  if (radioSeulement(jour, moment)) {
    return {
      slug, jour, moment, etat: SANS_FLASH, motif: 'samedi matin et midi : radio seulement', raison: '',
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

// -----------------------------------------------------------------------------
// LA RUBRIQUE DU FLASH DANS LA LETTRE HEBDOMADAIRE (10 decembre 2026)
//
// POURQUOI CE CODE EXISTE. La rubrique a ete allumee le 10 decembre au soir, et
// l'apercu de la meme execution a repondu :
//
//     « Flash : aucune edition cette semaine — pas de rubrique dans la lettre. »
//
// alors que data/flash/ portait vingt editions, dont trois du jour meme. La
// rubrique ne lisait pas les editions : elle lisait search.json — le catalogue
// YOUTUBE du site — et y cherchait les videos dont le titre porte la signature
// du Flash. Or src/render.mjs l'ecrit depuis le 3 decembre, a propos de la
// section « jt » : « elle ne peut rien afficher tant que les flashs ne sont pas
// sur YouTube — et quand ils y seront, deux editions sur trois partiront en NON
// REPERTORIE, invisibles de l'API publique que le site interroge ».
//
// La page /flash-info/ du site est alimentee par data/flash/*.json. La lettre
// lit maintenant la MEME source, et cesse d'annoncer une rubrique qu'elle ne
// pouvait pas remplir (R-24 : ce que la page promet, la machine doit le faire).
//
// CE QUE LA LETTRE NE NOMME PAS, ELLE NE LE COMPTE PAS. Trois filtres, et
// chacun a sa raison :
//   - l'heure d'antenne doit etre PASSEE — on n'annonce pas une edition a
//     venir, et heureDAntenne() connait l'heure d'ete d'Israel ;
//   - l'edition doit porter une VIDEO — la lettre renvoie vers une carte de
//     /flash-info/, et une carte sans lecteur n'est pas « a regarder » ;
//   - le nom du fichier doit etre un slug d'edition — un fichier egare dans
//     data/flash/ ne devient pas une edition parce qu'il s'y trouve.
// -----------------------------------------------------------------------------

/** Le dossier des editions deposees, relativement a la racine du depot. */
export const DOSSIER_FLASH = 'data/flash';

/** Combien de jours la lettre regarde en arriere, par defaut. */
export const JOURS_LETTRE = 8;

/**
 * Vrai si l'edition porte une video qu'on peut vraiment regarder.
 *
 * Pas « le champ existe » : une adresse vide ou un objet a la place d'une
 * chaine passerait, et la lettre enverrait treize personnes vers une carte
 * muette.
 */
export function estRegardable(ed) {
  const src = ed && ed.videos && ed.videos['16x9'];
  return typeof src === 'string' && /^https?:\/\/\S+$/.test(src.trim());
}

/**
 * Relit les editions deposees dans data/flash/.
 *
 * Rend `{ lisible, editions, ignorees }`. UN DOSSIER ABSENT N'EST PAS UNE
 * SEMAINE VIDE : il rend `lisible: false`, et l'appelant doit le dire autrement
 * que « aucune edition ». Un fichier casse est ignore et NOMME, jamais compte.
 *
 * LE NOM DU FICHIER FAIT FOI pour le slug. C'est sur lui que s'accordent le
 * site, les notifications, Facebook et le controle des cinq etats ; un champ
 * « slug » interne qui le contredirait ferait pointer la lettre vers une carte
 * qui n'existe pas.
 */
export async function lireEditions(racine) {
  const dossier = path.join(racine, 'data', 'flash');
  let noms = [];
  try {
    noms = (await fs.readdir(dossier)).filter((n) => n.endsWith('.json')).sort();
  } catch (e) {
    return { lisible: false, editions: [], ignorees: [], erreur: e.message };
  }
  const editions = [];
  const ignorees = [];
  for (const nom of noms) {
    const slug = nom.replace(/\.json$/, '');
    if (!rang(slug)) { ignorees.push({ nom, raison: 'nom hors format d\'edition' }); continue; }
    let brut = null;
    try {
      brut = JSON.parse(await fs.readFile(path.join(dossier, nom), 'utf8'));
    } catch (e) {
      ignorees.push({ nom, raison: `illisible (${e.message})` });
      continue;
    }
    if (!brut || typeof brut !== 'object' || Array.isArray(brut)) {
      ignorees.push({ nom, raison: 'contenu inattendu' });
      continue;
    }
    editions.push({ ...brut, slug });
  }
  return { lisible: true, editions, ignorees };
}

/**
 * Les editions de la semaine, de la plus recente a la plus ancienne.
 *
 * L'ordre vient de `rang()` — le meme que celui du controle des cinq etats —
 * pour que « la derniere » soit la derniere passee a l'antenne et non la
 * derniere ecrite sur le disque.
 */
export function deLaSemaine(editions, { maintenant = new Date(), jours = JOURS_LETTRE } = {}) {
  const t = maintenant instanceof Date ? maintenant.getTime() : Number(maintenant);
  if (!Number.isFinite(t)) return [];
  const fenetre = Number(jours) > 0 ? Number(jours) : JOURS_LETTRE;
  const retenues = [];
  for (const ed of Array.isArray(editions) ? editions : []) {
    if (!ed || typeof ed !== 'object') continue;
    const slug = String(ed.slug || '');
    if (!rang(slug)) continue;
    const heure = heureDAntenne(slug.slice(0, 10), slug.slice(11));
    if (!heure) continue;
    const age = t - heure.getTime();
    if (age < 0) continue;                        // son heure n'est pas passee
    if (age >= fenetre * 86400000) continue;      // hors de la semaine
    if (!estRegardable(ed)) continue;
    retenues.push(ed);
  }
  return retenues.sort((a, b) => String(rang(b.slug)).localeCompare(String(rang(a.slug))));
}

/**
 * Ce que la lettre met dans sa rubrique, ou `null` s'il n'y a rien a mettre.
 *
 * `{ combien, derniere, lien }` — UNE seule edition nommee, les autres
 * comptees. C'est la consigne du 11 septembre 2026 : « dans la newsletter ne
 * mets qu'une seule video du flash info (la derniere) meme s'il y en a
 * plusieurs ».
 *
 * Sans lien, pas de rubrique : on n'invente pas une adresse.
 */
export function rubriqueDeLaLettre({
  editions = [], maintenant = new Date(), jours = JOURS_LETTRE, lien = '',
} = {}) {
  const semaine = deLaSemaine(editions, { maintenant, jours });
  if (!semaine.length) return null;
  if (!lien || typeof lien !== 'string') return null;
  return { combien: semaine.length, derniere: semaine[0], lien };
}
