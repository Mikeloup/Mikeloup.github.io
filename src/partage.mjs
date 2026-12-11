// -----------------------------------------------------------------------------
// PARTAGER UNE ÉDITION DU FLASH DEPUIS SON TÉLÉPHONE.
//
// Michael, 11 décembre au soir : « j'aime l'idée que quand j'ai un push
// Tandem TV sur mon téléphone je partage sur le groupe whatsapp ».
//
// POURQUOI CE N'EST PAS UN RELAIS DE PLUS. L'API des groupes WhatsApp
// plafonne à HUIT participants — chiffre relevé le 11 décembre sur la page
// officielle de Meta, « Max group participants: 8 », sans aucun qualificatif.
// La diffusion automatique vers un groupe de plusieurs centaines de personnes
// n'est donc pas chère : elle est impossible. Il reste le geste humain, et
// tout ce qu'on peut faire est de le réduire au minimum.
//
// LE PARCOURS, EN TROIS GESTES. La notification OneSignal mène déjà
// exactement sur la carte de l'édition : `/flash-info/#e-<slug>`. Il suffit
// d'y poser un bouton qui ouvre WhatsApp avec le message DÉJÀ ÉCRIT. Rien à
// sélectionner, rien à copier, rien à taper.
//
// LE MÉCANISME EXISTE DÉJÀ DANS CE DÉPÔT. Les pages vidéo portent un lien
// `https://wa.me/?text=…` depuis des semaines. On ne l'invente pas, on
// l'amène là où il sert trois fois par jour.
//
// CE CANAL RESTERA AVEUGLE, ET C'EST ASSUMÉ. Telegram, Facebook, OneSignal
// et le site écrivent tous une ligne de preuve dans le dépôt, avec
// l'identifiant rendu par la plateforme. Celui-ci n'écrira rien : aucune
// machine ne sait si Michael a appuyé. C'est le prix du manuel, et il vaut
// mieux le nommer que le découvrir.
//
// POURQUOI LE LIEN POINTE VERS LA PAGE ET NON VERS LA VIDÉO. Collée dans
// WhatsApp, l'adresse R2 d'un .mp4 s'affiche en lien nu : personne ne clique.
// L'adresse de la page, elle, rend une vignette avec le titre — et ramène sur
// le site, dont les visites sont en recul de 24 % depuis le 2 décembre.
// -----------------------------------------------------------------------------

import { titreEdition } from './render.mjs';

/** Au-delà, certains navigateurs tronquent une adresse. On reste loin dessous. */
export const TEXTE_MAX = 1600;

/**
 * Les morceaux d'une édition, tels qu'on les montre partout.
 *
 * LE TITRE VIENT DE `titreEdition`, la même fonction qui écrit l'en-tête sur
 * le site et la légende sur Telegram. Trois formulations qui divergeraient
 * finiraient par se contredire (R-25) ; une épreuve vérifie d'ailleurs que
 * WhatsApp et Telegram disent les mêmes mots.
 */
export function piecesDuFlash(fiche, { site = '' } = {}) {
  const base = String(site || '').replace(/\/+$/, '');
  const slug = String((fiche && fiche.slug) || '');
  const sujets = (Array.isArray(fiche && fiche.titres) ? fiche.titres : [])
    .map((t) => String(t || '').trim())
    .filter(Boolean);
  const n = Number(fiche && fiche.duree_s);
  let duree = '';
  if (Number.isFinite(n) && n > 0) {
    const m = Math.floor(n / 60);
    const s = Math.round(n % 60);
    duree = m ? `${m} min ${String(s).padStart(2, '0')} s` : `${s} s`;
  }
  const meta = [duree, (fiche && fiche.mots) ? `${fiche.mots} mots` : '']
    .filter(Boolean).join(' · ');
  return {
    titre: titreEdition(fiche),
    sujets,
    meta,
    lien: slug ? `${base}/flash-info/#e-${slug}` : `${base}/flash-info/`,
  };
}

/**
 * Le message tel qu'il arrivera dans WhatsApp.
 *
 * WhatsApp MET EN GRAS AVEC DES ASTÉRISQUES, pas avec du HTML. Et un
 * astérisque égaré dans un titre casserait la mise en forme de tout le
 * message : on les retire du texte, c'est le seul caractère à surveiller.
 */
export function legendeWhatsApp(fiche, { site = '', max = TEXTE_MAX } = {}) {
  const p = piecesDuFlash(fiche, { site });
  const propre = (t) => String(t || '').replace(/[*_~`]/g, '');
  const assembler = (liste) => [
    `*${propre(p.titre)}*`,
    '',
    ...liste.map((t) => `• ${propre(t)}`),
    ...(liste.length ? [''] : []),
    ...(p.meta ? [propre(p.meta)] : []),
    p.lien,
  ].join('\n');

  let retenus = p.sujets.slice();
  let texte = assembler(retenus);
  while (texte.length > max && retenus.length > 0) {
    retenus = retenus.slice(0, -1);
    texte = assembler(retenus);
  }
  return { texte, sujets_gardes: retenus.length, sujets_total: p.sujets.length };
}

/**
 * L'adresse qui ouvre WhatsApp avec le message déjà écrit.
 *
 * `wa.me` NE PEUT PAS CHOISIR LE GROUPE : WhatsApp fera choisir le
 * destinataire. C'est leur règle, et on ne la contourne pas — on le dit sur
 * le bouton plutôt que de laisser croire autre chose.
 */
export function lienWhatsApp(texte) {
  return `https://wa.me/?text=${encodeURIComponent(String(texte || ''))}`;
}

/** Le bouton, pour la carte d'une édition. `echapper` vient de l'appelant. */
export function boutonWhatsApp(fiche, { site = '', echapper = (x) => x } = {}) {
  const { texte } = legendeWhatsApp(fiche, { site });
  if (!texte.trim()) return '';
  return `<a class="flash-wa" href="${echapper(lienWhatsApp(texte))}"`
    + ' target="_blank" rel="noopener"'
    + ' title="Ouvre WhatsApp avec le message déjà écrit ; vous choisissez le groupe">'
    + 'Envoyer sur WhatsApp</a>';
}
