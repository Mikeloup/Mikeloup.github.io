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
// LA VIDÉO ELLE-MÊME PART, DEPUIS LE 24 DÉCEMBRE 2026. Michael : « dans
// whatsapp je préfère qu'il y ait la vidéo verticale du flash info plutôt
// qu'un lien vers le site avec toujours la même vignette ». Sur téléphone, le
// bouton ouvre le menu de partage avec le FICHIER (assets/app.js). Le lien
// ci-dessous ne sert plus que de repli : ordinateur, ou vidéo pas encore là.
//
// POURQUOI LE LIEN DE REPLI POINTE VERS LA PAGE ET NON VERS LA VIDÉO. Collée dans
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
  // Ni duree ni nombre de mots : Michael, 14/12/2026, pour Telegram « et
  // idem sur le site ». Le message WhatsApp part du bouton du site.
  const meta = '';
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

/** Combien d'éditions gardent leur vidéo à partager sur le site. */
export const VIDEOS_PARTAGEES = 3;

/**
 * Les vidéos verticales à recopier sur le site : [{ slug, source, chemin }].
 *
 * SUR LE SITE, ET NON SUR R2, parce que le navigateur refuse de lire un
 * fichier pris sur une autre adresse sans autorisation de celle-ci, et que
 * partager un fichier oblige à le lire. La vidéo est allégée par la chaîne du
 * Flash (champ `videos.whatsapp`) ; les plus anciennes gardent le lien.
 */
export function videosAPartager(editions, { max = VIDEOS_PARTAGEES } = {}) {
  return [...(Array.isArray(editions) ? editions : [])]
    .sort((a, b) => String(b.slug).localeCompare(String(a.slug)))
    .slice(0, max)
    .filter((e) => /^\d{4}-\d{2}-\d{2}-[a-z]+$/.test(String(e.slug))
      && /^https:\/\//.test(String((e.videos && e.videos.whatsapp) || '')))
    .map((e) => ({
      slug: e.slug,
      source: e.videos.whatsapp,
      chemin: `/flash-video/flash-${e.slug}.mp4`,
      // Une vidéo refaite garde son nom : « ?v= » change, le cache est évité.
      version: new URL(e.videos.whatsapp).search,
    }));
}

/**
 * Le bouton, pour la carte d'une édition. `echapper` vient de l'appelant.
 * `video` est l'adresse de la vidéo verticale SUR LE SITE, si elle y est.
 */
export function boutonWhatsApp(fiche, { site = '', echapper = (x) => x, video = '' } = {}) {
  const { texte } = legendeWhatsApp(fiche, { site });
  if (!texte.trim()) return '';
  return `<a class="flash-wa" href="${echapper(lienWhatsApp(texte))}"`
    + ' target="_blank" rel="noopener"'
    + (video ? ` data-video="${echapper(video)}" data-texte="${echapper(texte)}"` : '')
    + ' title="Ouvre WhatsApp avec le message déjà écrit ; vous choisissez le groupe">'
    + 'Envoyer sur WhatsApp</a>';
}
