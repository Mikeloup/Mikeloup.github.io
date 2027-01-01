// -----------------------------------------------------------------------------
// Gabarits HTML du site. Aucune dépendance réseau ici : on reçoit des données
// déjà normalisées et on renvoie des chaînes HTML.
// -----------------------------------------------------------------------------

import {
  escapeHtml, formatDate, formatDateTime, formatDuration, formatCount, formatNumber, truncate,
  ld,
  excerpt, descriptionToHtml, extractChapters, removeChapterLines, slugify as slugifyNom,
  extraitPresentation,
} from './util.mjs';
import { mmss } from './transcriptions.mjs';
import { estLeRendezVousQuotidien } from './rendez-vous-quotidien.mjs';
import { boutonWhatsApp } from './partage.mjs';
import { libelleMoment } from './editions.mjs';

// Les deux rubriques que tout le monde confond, y compris moi apres deux jours
// passes dans ce site : /autres-programmes/ presente les PRODUCTEURS dont la
// chaine diffuse les emissions sur le canal 14, /partenaires/ presente les
// MEDIAS amis (une radio, un magazine) avec lesquels aucun programme n'est
// echange.
//
// Le menu principal disait « Autres programmes » et « Partenaires » ; le pied
// de page, lui, disait deja « Autres programmes de l'antenne » et « Nos
// partenaires » -- exactement l'information qui les distingue. Trois copies du
// libelle dans le fichier (menu, pied de page, fil d'Ariane), c'etaient trois
// occasions de les laisser diverger a nouveau. Le libelle vit ici, une fois.
//
// Mesure du 29 aout 2026 : ces deux pages totalisent 9 impressions Google en
// six mois. Ce changement ne vise donc pas le referencement -- il ne change
// aucune adresse -- mais le visiteur deja sur le site qui cherche ou cliquer.
const LIBELLE_AUTRES_PROGRAMMES = "Autres programmes de l'antenne";
const LIBELLE_PARTENAIRES_MEDIAS = 'Nos partenaires';

const YT_THUMB = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

// Une vignette de carte fait 480 px de large au plus. YouTube en sert une de
// 1280 : maxresdefault, entre 200 et 260 Ko piece.
//
// Mesure du 29 aout 2026 sur le site en ligne : la page d'accueil chargeait
// 2,7 Mo d'images pour 19 vignettes, la page /invites/ pres de 29 Mo. Le
// navigateur telechargeait dix fois ce qu'il affichait, et 79 % des visiteurs
// sont sur un telephone.
//
// hqdefault fait 480x360 -- du 4/3 avec des bandes noires. Ce n'est pas un
// probleme, et c'est verifie avant d'ecrire cette ligne : .card-thumb img et
// .une2-thumb img sont en aspect-ratio 16/9 avec object-fit: cover. Les bandes
// sont donc rognees et il reste exactement 480x270 d'image utile, soit la
// taille d'affichage. Aucune deformation, aucune perte.
//
// Ce qui GARDE maxresdefault, et doit le garder : l'affiche du lecteur, la une
// de l'accueil, l'image de partage et la fiche video. Elles sont peu
// nombreuses, elles s'affichent en grand, et pour les deux dernieres c'est la
// grande taille qui permet a Google et aux reseaux d'afficher une image.
//
// Deux tailles, parce qu'il y a deux tailles d'affichage. Mesure du 29 aout,
// apres la premiere version de ce correctif : les petites cartes s'affichent en
// 284 px et les vignettes « a suivre » en 150 px -- 480 les couvre largement.
// Mais la GRANDE carte de « Dernieres videos » s'affiche en 589 px : recadree,
// hqdefault ne lui donne que 480 px utiles, soit un agrandissement de 23 % et
// une image molle sur un bon ecran. sddefault (640x480, ~45 Ko) la couvre, et
// il n'y en a qu'une par page.
//
// ATTENTION -- defaut trouve le 29 aout 2026, present depuis l'origine.
// Cette fonction reecrivait la taille SANS VERIFIER qu'elle existe. Or toutes
// les videos n'ont pas toutes les tailles : YouTube ne fabrique sddefault et
// maxresdefault que si la video a ete televersee en assez haute definition.
// Sur 120 videos du catalogue tirees au sort, 5 n'ont pas de sddefault et 8
// n'ont pas de maxresdefault -- soit environ 4 % et 7 %.
//
// Et YouTube ne repond pas 404 pour une taille absente : il renvoie une image
// grise de 120x90. Le navigateur la charge sans erreur, la CSS l'etire dans un
// cadre de 589 px, et le visiteur voit un rectangle gris a la place de la
// grande carte. Rien dans le code ne signalait quoi que ce soit. Exemples
// verifies : ZYPBMmd6wMY, OLR7g0ENAFQ, 7t9jaFLDt4Q -- pour ces trois videos
// l'API YouTube donne hqdefault comme meilleure vignette, et nous demandions
// quand meme sddefault.
//
// La regle, desormais : on ne demande jamais a YouTube une taille plus grande
// que celle qu'il nous a lui-meme annoncee. Reduire est toujours sur (les
// petites tailles existent toujours), agrandir ne l'est jamais.
const ECHELLE_VIGNETTES = ['default', 'mqdefault', 'hqdefault', 'sddefault', 'maxresdefault'];

function vignetteUrl(url, id, taille = 'hqdefault') {
  if (/^https:\/\/i\.ytimg\.com\//.test(url || '')) {
    const actuelle = (url.match(/\/([\w-]+)\.jpg/) || [])[1];
    const rang = (t) => ECHELLE_VIGNETTES.indexOf(t);
    // Taille inconnue des deux cotes : on ne touche a rien plutot que de
    // deviner. Ne pas savoir n'autorise pas a agrandir.
    if (rang(taille) < 0 || rang(actuelle) < 0) return url;
    const retenue = rang(taille) <= rang(actuelle) ? taille : actuelle;
    return url.replace(/\/[\w-]+\.jpg/, `/${retenue}.jpg`);
  }
  return url || (id ? YT_THUMB(id) : '');
}

const vignette = (video, taille) => vignetteUrl(video?.thumbnail, video?.id, taille);

// YouTube sert les memes vignettes en WebP a une autre adresse : /vi_webp/...
// au lieu de /vi/..., et .webp au lieu de .jpg. Mesure du 29 aout 2026, faite
// en telechargeant les deux versions de 19 videos du catalogue :
//
//   hqdefault      480x360   jpg  22 826 o  ->  webp  25 040 o   (+10 %)
//   sddefault      640x480   jpg  77 170 o  ->  webp  38 833 o   (-50 %)
//   maxresdefault 1280x720   jpg 216 439 o  ->  webp 102 671 o   (-53 %)
//
// Le WebP ne gagne donc PAS partout. Sur les petites vignettes -- les vingt
// cartes d'une page de liste, celles qui font le gros du nombre -- il est plus
// LOURD que le JPEG. « Passer toutes les vignettes en WebP » aurait alourdi le
// site. Le gain est entierement concentre sur la ou les deux grandes images de
// chaque page : la une, l'affiche du lecteur, la grande carte. D'ou la regle
// ci-dessous, qui ne convertit que sddefault et maxresdefault et laisse
// hqdefault en JPEG.
//
// Sur la page d'accueil du 29 aout : 258 832 -> 126 698 o pour la une et
// 76 030 -> 36 404 o pour la grande carte, soit 171 760 octets de moins sur
// une page qui en pesait 775 000.
const TAILLES_GAGNANTES_EN_WEBP = /\/(sddefault|maxresdefault)\.jpg$/;

function versionWebp(url) {
  if (!/^https:\/\/i\.ytimg\.com\/vi\//.test(url || '')) return null;
  if (!TAILLES_GAGNANTES_EN_WEBP.test(url)) return null;
  return url.replace('/vi/', '/vi_webp/').replace(/\.jpg$/, '.webp');
}

// Disponibilite mesuree le 29 aout 2026 sur 120 videos tirees au sort, en
// controlant la LARGEUR de l'image obtenue et non le simple fait qu'elle se
// charge -- une premiere mesure disait « 1 053 disponibles sur 1 053 » parce
// qu'elle comptait comme disponibles les images grises de 120x90 que YouTube
// renvoie pour une taille absente. Elle ne distinguait pas « presente » de
// « inconnue », et une mesure qui ne peut pas repondre « non » ne mesure rien.
//
// Resultat de la mesure correcte : la disponibilite du WebP est EXACTEMENT
// celle du JPEG, taille par taille -- sddefault 115 sur 120 des deux cotes,
// maxresdefault 112 sur 120 des deux cotes, hqdefault 120 sur 120. Passer au
// WebP n'ajoute donc aucun risque : partout ou le JPEG existe, le WebP existe.
//
// Le repli ci-dessous ne sert donc PAS a rattraper un WebP manquant -- ce cas
// n'existe pas, et de toute facon YouTube ne repond pas 404 mais renvoie une
// image grise, qui ne declenche aucune erreur. Il sert aux navigateurs trop
// anciens pour decoder le WebP : eux echouent vraiment, et recoivent le JPEG.
function attributsVignette(url) {
  const webp = versionWebp(url);
  if (!webp) return `src="${escapeHtml(url || '')}"`;
  return `src="${escapeHtml(webp)}" onerror="this.onerror=null;this.src='${escapeHtml(url)}'"`;
}

// --- Briques réutilisables ---------------------------------------------------

/** Une vidéo publiée depuis moins de `hours` heures mérite d'attirer l'œil. */
export function isFresh(video, hours = 48) {
  if (!video?.publishedAt) return false;
  return (Date.now() - new Date(video.publishedAt).getTime()) < hours * 3600 * 1000;
}

export function videoCard(video, { showCategory = true, eager = false, lead = false, accroche = false } = {}) {
  const cat = showCategory && video.playlists?.[0];
  // Accroche : la première phrase de la description. Sur les vignettes mises
  // en avant seulement — partout ailleurs, elle noierait la grille.
  const texte = accroche ? excerpt(video.description, 165) : '';
  return `
<article class="card${lead ? ' card--lead' : ''}" data-video-id="${escapeHtml(video.id)}">
  <a class="card-thumb" href="/video/${video.id}/" aria-label="${escapeHtml(video.title)}">
    <img ${attributsVignette(vignette(video, lead ? 'sddefault' : 'hqdefault'))} alt="" loading="${eager ? 'eager' : 'lazy'}" decoding="async" referrerpolicy="no-referrer" width="480" height="270">
    ${isFresh(video) ? '<span class="badge-new">Nouveau</span>' : ''}
    ${video.duration ? `<span class="badge-duration">${formatDuration(video.duration)}</span>` : ''}
    <span class="card-progress" hidden><span></span></span>
    <span class="card-play" aria-hidden="true"></span>
  </a>
  <div class="card-body">
    ${cat ? `<a class="card-cat" href="/emissions/${cat.slug}/">${escapeHtml(cat.title)}</a>` : ''}
    <h3 class="card-title"><a href="/video/${video.id}/">${escapeHtml(video.title)}</a></h3>
    ${texte ? `<p class="card-accroche">${escapeHtml(texte)}</p>` : ''}
    <p class="card-meta">
      <time datetime="${video.publishedAt || ''}">${formatDate(video.publishedAt)}</time>
      ${video.views ? `<span class="dot">·</span><span>${formatCount(video.views)} vues</span>` : ''}
    </p>
  </div>
</article>`;
}

/**
 * La grille de vignettes, rendue publique le 18/09 pour le maillage des pages
 * de sujet : build.mjs en a besoin, et dupliquer une grille de cartes serait
 * le meilleur moyen qu'elles divergent.
 */
export function gridPublique(videos, opts = {}) { return grid(videos, opts); }

function grid(videos, opts = {}) {
  if (!videos.length) return '<p class="empty">Aucune vidéo dans cette rubrique pour le moment.</p>';
  const { lead = false, ...cardOpts } = opts;
  const cls = lead && videos.length > 2 ? 'grid grid-lead' : 'grid';
  return `<div class="${cls}">${videos.map((v, i) => videoCard(v, {
    ...cardOpts, eager: i < 4,
    lead: lead && i === 0 && videos.length > 2,
    accroche: lead && i === 0 && videos.length > 2,
  })).join('')}</div>`;
}

function row(title, href, videos, opts = {}) {
  if (!videos.length) return '';
  const { dense = false, chapo = '', avant = '', desc = '' } = opts;
  return `
<section class="row${dense ? ' row--dense' : ''}">
  <div class="row-head">
    ${avant}
    <h2 class="row-title"><a href="${href}">${escapeHtml(title)}</a></h2>
    <a class="row-more" href="${href}">Tout voir <span aria-hidden="true">→</span></a>
  </div>
  ${chapo ? `<p class="row-chapo">${chapo}</p>` : ''}
  ${desc ? `<p class="row-desc">${escapeHtml(truncate(desc, 210))}</p>` : ''}
  ${grid(videos, { showCategory: false })}
</section>`;
}

/**
 * Rangée d'émission « incarnée » : le portrait et le nom du présentateur
 * en tête. Une émission n'est pas un thème — elle a un visage, et c'est ce
 * visage que le spectateur reconnaît.
 */
function rowEmission(cat, personne, videos) {
  if (!videos.length) return '';
  const href = `/emissions/${cat.slug}/`;
  const total = cat.videos?.length || videos.length;
  const avant = personne
    ? `<a class="row-avatar" href="/invites/${personne.slug}/" aria-label="${escapeHtml(personne.nom)}"><img src="${escapeHtml(vignetteUrl(photoDe(personne)))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" width="480" height="270"></a>`
    : '';
  const chapo = personne
    ? `Présenté par <a href="/invites/${personne.slug}/">${escapeHtml(personne.nom)}</a> · ${total} épisode${total > 1 ? 's' : ''}`
    : `${total} épisode${total > 1 ? 's' : ''}`;
  return row(cat.title, href, videos, { avant, chapo, desc: cat.description || '' });
}

/**
 * Le bandeau du JT quotidien.
 *
 * Michael, 8 septembre 2026 : « il y aura des JT tous les jours a peu pres ».
 * Un rendez-vous quotidien ne se range pas comme les autres, pour une raison
 * arithmetique : le tri de l'accueil se fait sur la fraicheur, et une emission
 * qui publie chaque jour est mecaniquement la plus fraiche de toutes. Laissee
 * dans le rang commun, elle prendrait la une tous les matins, remplirait les
 * huit dernieres videos en une semaine, et occuperait une des trois rangees
 * d'emission a demeure -- trois places prises a la production du reste de la
 * chaine.
 *
 * D'ou ce bandeau : le JT a sa place a lui, en haut, immediatement
 * reconnaissable, et il est retire partout ailleurs sur l'accueil. Le visiteur
 * qui vient pour le journal le trouve sans chercher ; celui qui vient pour les
 * entretiens ne voit pas sept editions avant eux.
 *
 * L'edition du jour est en grand, les precedentes en liste datee a cote : c'est
 * la forme qui dit « quotidien » sans avoir a l'ecrire.
 */
function bandeauJT(cat, editions) {
  if (!cat || !editions.length) return '';
  const href = `/emissions/${cat.slug}/`;
  const [derniere, ...avant] = editions;
  const accroche = excerpt(derniere.description, 180);
  const total = cat.videos?.length || editions.length;
  return `
<section class="jt" aria-labelledby="jt-titre">
  <div class="jt-head">
    <h2 class="jt-titre" id="jt-titre"><a href="${href}">${escapeHtml(cat.title)}</a></h2>
    <p class="jt-chapo">L'actualité d'Israël et du Proche-Orient, chaque jour<span class="dot">·</span>${total} édition${total > 1 ? 's' : ''}</p>
    <a class="row-more" href="${href}">Toutes les éditions <span aria-hidden="true">→</span></a>
  </div>
  <div class="jt-corps">
    <a class="jt-une" href="/video/${escapeHtml(derniere.id)}/">
      <span class="jt-une-thumb">
        <img ${attributsVignette(vignette(derniere, 'sddefault'))} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" width="640" height="360">
        <span class="card-play" aria-hidden="true"></span>
        ${derniere.duration ? `<span class="badge-duration">${formatDuration(derniere.duration)}</span>` : ''}
      </span>
      <span class="jt-une-corps">
        <time class="jt-date" datetime="${escapeHtml(derniere.publishedAt || '')}">${formatDate(derniere.publishedAt)}</time>
        <span class="jt-une-titre">${escapeHtml(derniere.title)}</span>
        ${accroche ? `<span class="jt-une-desc">${escapeHtml(accroche)}</span>` : ''}
      </span>
    </a>
    ${avant.length ? `<ol class="jt-avant">
      ${avant.map((v) => `<li><a href="/video/${escapeHtml(v.id)}/">
        <time class="jt-date" datetime="${escapeHtml(v.publishedAt || '')}">${formatDate(v.publishedAt)}</time>
        <span class="jt-avant-titre">${escapeHtml(v.title)}</span>
      </a></li>`).join('')}
    </ol>` : ''}
  </div>
</section>`;
}

/**
 * LE BANDEAU DU FLASH INFO, A LA PLACE DU JT.
 *
 * Michael, 3 decembre 2026 : « j'aimerais que le flash audio remplace dans la
 * page d'accueil le flash JT debout et pas dans une page separee ».
 *
 * Il occupe exactement la meme fente que bandeauJT() et reutilise les memes
 * classes .jt-* : meme encadre, meme filet rouge, meme rythme de lecture. Ce
 * qui change est la matiere -- une video qu'on lance sur place au lieu d'une
 * vignette cliquable, et les sujets de l'edition au lieu d'un chapo.
 *
 * Il rend '' quand aucune edition n'est connue, et l'appelant retombe alors
 * sur bandeauJT(). L'accueil ne peut donc pas se retrouver sans son bloc
 * quotidien, meme si la chaine Tandem 360 s'arrete : le JT reprend sa place.
 */
// L'ACCUEIL NE MONTRE QUE TROIS JOURS DE FLASH (14/12/2026). Michael :
// « inutile dans la page d accueil de laisser toutes les precedentes
// editions du flash, suffisent les 3 derniers jours sinon ca fait "liste de
// courses" ». Trois jours = aujourd'hui et les deux precedents, en heure de
// Jerusalem. La page /flash-info/ garde tout l'historique.
export const JOURS_FLASH_ACCUEIL = 3;

/** La date du jour a Jerusalem, « AAAA-MM-JJ ». */
function jourAJerusalem(maintenant) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(maintenant);
}

/** Les editions a lister sur l'accueil : celles des 3 derniers jours. */
export function editionsFlashAccueil(editions, maintenant = new Date(), jours = JOURS_FLASH_ACCUEIL) {
  const aujourdhui = jourAJerusalem(maintenant);
  const d = new Date(`${aujourdhui}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (jours - 1));
  const limite = d.toISOString().slice(0, 10);
  return (editions || []).filter((e) => e && String(e.date || e.slug || '').slice(0, 10) >= limite);
}

function bandeauFlash(editions, maintenant = new Date()) {
  if (!editions || !editions.length) return '';
  const triees = [...editions]
    .filter((e) => e && e.slug)
    .sort((a, b) => String(b.slug).localeCompare(String(a.slug)));
  if (!triees.length) return '';
  const [derniere, ...toutes] = triees;
  const avant = editionsFlashAccueil(toutes, maintenant);

  const src = derniere.videos && derniere.videos['16x9'];
  const sujets = (derniere.titres || []).filter(Boolean);
  // PAS D'HEURE DANS UN TITRE (13/12/2026) : voir LIBELLE_MOMENT dans
  // src/editions.mjs. Le dépôt n'arrive pas à l'heure d'antenne.
  const titreUne = `Flash ${libelleMoment(derniere.moment)}`.trim();

  // La liste de droite se choisit par le jour, comme celle du JT. Le premier
  // sujet suffit a dire de quoi parlait l'edition ; le reste est sur /flash/.
  const ligne = (e) => {
    const t = (e.titres || []).filter(Boolean)[0] || '';
    const m = `Flash ${libelleMoment(e.moment)}`.trim();
    return `<li><a href="/flash-info/#e-${escapeHtml(e.slug)}">
      <time class="jt-date" datetime="${escapeHtml(e.date || '')}">${escapeHtml(dateFlashEnFrancais(e.date))}</time>
      <span class="jt-avant-titre">${escapeHtml(t ? `${m} — ${t}` : m)}</span>
    </a></li>`;
  };

  return `
<section class="jt jt-flash" aria-labelledby="flash-accueil-titre">
  <div class="jt-head">
    <h2 class="jt-titre" id="flash-accueil-titre"><a href="/flash-info/">Le Flash Info</a></h2>
    <p class="jt-chapo">L’essentiel de l’actualité israélienne, trois fois par jour<span class="dot">·</span>7h30, 12h30, 19h30</p>
    <a class="row-more" href="/flash-info/">Toutes les éditions <span aria-hidden="true">→</span></a>
  </div>
  <div class="jt-corps">
    <div class="jt-une jt-une-flash">
      ${src ? `<video class="jt-flash-video" controls preload="metadata" playsinline
        src="${escapeHtml(src)}"></video>` : ''}
      <div class="jt-une-corps">
        <time class="jt-date" datetime="${escapeHtml(derniere.date || '')}">${escapeHtml(dateFlashEnFrancais(derniere.date))}</time>
        <span class="jt-une-titre">${escapeHtml(titreUne)}</span>
        ${sujets.length ? `<ol class="jt-flash-sujets">${sujets.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ol>` : ''}
      </div>
    </div>
    ${avant.length ? `<ol class="jt-avant">${avant.map(ligne).join('')}</ol>` : ''}
  </div>
</section>`;
}

/** Un des deux sujets secondaires de la une. */
function uneSecondaire(video) {
  const cat = video.playlists?.[0];
  return `
<a class="une2" href="/video/${video.id}/">
  <span class="une2-thumb"><img src="${escapeHtml(vignette(video))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" width="480" height="270"></span>
  <span class="une2-body">
    ${cat ? `<span class="une2-cat">${escapeHtml(cat.title)}</span>` : ''}
    <span class="une2-title">${escapeHtml(video.title)}</span>
    ${(() => { const t = excerpt(video.description, 110); return t ? `<span class="une2-desc">${escapeHtml(t)}</span>` : ''; })()}
  </span>
</a>`;
}

/**
 * Bande de portraits : les chroniqueurs réellement à l'antenne en ce moment.
 *
 * Une liste triée sur l'ensemble du catalogue remonte des visages qui ont
 * quitté la chaîne depuis longtemps. On ne retient donc que les personnes qui
 * ont publié dans la fenêtre récente, et au moins deux fois — sans quoi un
 * invité de passage figurerait parmi les chroniqueurs.
 */
function bandeVisages(personnes, { maintenant, mois = 3, max = 10, afficher = true } = {}) {
  // Michael, 27 aout 2026 : « cache-moi en page d'accueil la ligne des
  // chroniqueurs ». La page /invites/ et les fiches restent en place -- c'est
  // uniquement la bande de portraits de l'accueil qui disparait. L'interrupteur
  // vit dans site.config.json, home.chroniqueurs : le remettre a true rallume
  // la bande sans toucher au code.
  if (!afficher) return '';
  const choisir = (m) => {
    const limite = maintenant - m * 30.44 * 864e5;
    return personnes
      .map((p) => {
        const recents = p.videos.filter((v) => new Date(v.publishedAt).getTime() >= limite);
        return { p, n: recents.length, dernier: new Date(p.videos[0]?.publishedAt || 0).getTime() };
      })
      .filter((x) => x.n >= (x.p.presente?.length ? 1 : 2))
      .sort((a, b) => (b.p.presente?.length ? 1 : 0) - (a.p.presente?.length ? 1 : 0)
        || b.n - a.n || b.dernier - a.dernier)
      .slice(0, max);
  };

  // Une chaîne peut traverser une période creuse : on élargit la fenêtre
  // plutôt que d'afficher une bande à trois portraits.
  let fenetre = mois;
  let gens = choisir(fenetre);
  for (const m of [mois * 2, mois * 4]) {
    if (gens.length >= 5) break;
    fenetre = m;
    gens = choisir(fenetre);
  }
  if (gens.length < 4) return '';

  const periode = fenetre >= 12 ? "de l'année écoulée" : `des ${Math.round(fenetre)} derniers mois`;
  return `
<section class="visages">
  <div class="row-head">
    <h2 class="row-title"><a href="/invites/">Les chroniqueurs</a></h2>
    <a class="row-more" href="/invites/">Tous les intervenants <span aria-hidden="true">→</span></a>
  </div>
  <p class="row-chapo">À l'antenne ${periode}.</p>
  <ul class="visages-liste">
    ${gens.map(({ p }) => `<li><a href="/invites/${p.slug}/">
      <span class="visage-photo"><img src="${escapeHtml(vignetteUrl(photoDe(p)))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" width="480" height="270"></span>
      <span class="visage-nom">${escapeHtml(p.nom)}</span>
    </a></li>`).join('')}
  </ul>
</section>`;
}

/**
 * Bloc de présentation en fin de page. Le texte vient de content/accueil.md.
 * Placé là, il ne coupe pas le flux des vidéos tout en restant lu par Google.
 */
function blocQuiSommesNous(introHtml) {
  if (!introHtml) return '';
  return `
<section class="apropos-bas">
  <div class="wrap apropos-inner">
    <h2>Qui sommes-nous ?</h2>
    <div class="apropos-texte">${introHtml}</div>
    <a class="apropos-lien" href="/a-propos/">En savoir plus sur Tandem TV <span aria-hidden="true">→</span></a>
  </div>
</section>`;
}

function hero(video, category, { pinned = false } = {}) {
  if (!video) return '';
  return `
<section class="hero">
  <a class="hero-media" href="/video/${video.id}/">
    <img ${attributsVignette(video.thumbnail || YT_THUMB(video.id))} alt="" fetchpriority="high" decoding="async" referrerpolicy="no-referrer" width="1280" height="720">
    <span class="hero-play" aria-hidden="true"></span>
  </a>
  <div class="hero-body">
    <p class="kicker"><span class="live-dot" aria-hidden="true"></span>${pinned ? 'À la une' : 'Dernière publication'}${category ? ` <span class="kicker-cat">· <a href="/emissions/${category.slug}/">${escapeHtml(category.title)}</a></span>` : ''}</p>
    <h1 class="hero-title"><a href="/video/${video.id}/">${escapeHtml(video.title)}</a></h1>
    <p class="hero-desc">${escapeHtml(excerpt(video.description, 260))}</p>
    <p class="hero-meta">
      <time datetime="${video.publishedAt || ''}">${formatDate(video.publishedAt)}</time>
      ${video.duration ? `<span class="dot">·</span>${formatDuration(video.duration)}` : ''}
      ${video.views ? `<span class="dot">·</span>${formatCount(video.views)} vues` : ''}
    </p>
    <a class="btn btn-primary" href="/video/${video.id}/">Regarder</a>
  </div>
</section>`;
}

/**
 * La une : un sujet principal et deux sujets secondaires, sur fond sombre.
 * C'est le premier palier de hiérarchie de la page — sans lui, toutes les
 * rangées avaient le même poids et l'œil n'avait aucun parcours.
 */
function uneZone(video, category, secondaires, { pinned = false, chiffres = '' } = {}) {
  if (!video) return '';
  return `
<div class="une-zone">
  ${hero(video, category, { pinned })}
  ${secondaires.length ? `
  <div class="une-plus">
    <h2 class="une-plus-titre">À suivre également</h2>
    <div class="une-plus-liste">${secondaires.map(uneSecondaire).join('')}</div>
  </div>` : ''}
  ${chiffres ? `<p class="une-chiffres">${chiffres}</p>` : ''}
</div>`;
}

function pagination(baseHref, page, totalPages) {
  if (totalPages <= 1) return '';
  const href = (p) => (p === 1 ? baseHref : `${baseHref}page/${p}/`);
  const nums = [];
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - page) <= 1) {
      nums.push(p === page
        ? `<span class="page current" aria-current="page">${p}</span>`
        : `<a class="page" href="${href(p)}">${p}</a>`);
    } else if (nums[nums.length - 1] !== '<span class="page gap">…</span>') {
      nums.push('<span class="page gap">…</span>');
    }
  }
  return `
<nav class="pagination" aria-label="Pagination">
  ${page > 1 ? `<a class="page nav" href="${href(page - 1)}" rel="prev">← Précédent</a>` : ''}
  ${nums.join('')}
  ${page < totalPages ? `<a class="page nav" href="${href(page + 1)}" rel="next">Suivant →</a>` : ''}
</nav>`;
}

// --- Enveloppe ---------------------------------------------------------------

function menuPanel(id, label, items, allHref, allLabel) {
  if (!items.length) return `<a href="${allHref}">${escapeHtml(label)}</a>`;
  // Pas de sous-familles ici : classer une émission en « archives » serait un
  // jugement éditorial, et il appartient à Michael, pas au calcul. Le menu
  // raccourcit, il ne tranche pas — la liste exhaustive est à un clic.
  const corps = `<div class="menu-grid">${items
    .map((c) => `<a href="/emissions/${c.slug}/">${escapeHtml(c.title)} <span>${c.videos.length}</span></a>`)
    .join('')}</div>`;
  return `
      <div class="menu">
        <button class="menu-btn" type="button" aria-expanded="false" aria-controls="${id}">
          ${escapeHtml(label)} <span class="caret" aria-hidden="true"></span>
        </button>
        <div class="menu-panel" id="${id}" hidden>
          <div class="wrap menu-panel-inner">
            ${corps}
            <a class="menu-all" href="${allHref}">${escapeHtml(allLabel)} <span aria-hidden="true">→</span></a>
          </div>
        </div>
      </div>`;
}

// Marques des réseaux, dessinées en SVG monochrome : aucun fichier à charger,
// aucune requête vers un serveur tiers, et la couleur suit celle du texte.
const SOCIAL_ICONS = {
  youtube: '<path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2C0 8.1 0 12 0 12s0 3.9.5 5.8a3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1c.5-1.9.5-5.8.5-5.8s0-3.9-.5-5.8ZM9.6 15.6V8.4l6.3 3.6-6.3 3.6Z"/>',
  // La Page et le Groupe portent la meme marque : c'est le meme reseau.
  // Ce qui les distingue est l'etiquette, pas le dessin.
  facebookPage: '<path d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.96.93-1.96 1.89v2.25h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07Z"/>',
  facebook: '<path d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.96.93-1.96 1.89v2.25h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07Z"/>',
  x: '<path d="M18.9 1.9h3.3l-7.2 8.3L23.5 22h-6.6l-5.2-6.8L5.8 22H2.5l7.7-8.8L2 1.9h6.8l4.7 6.2 5.4-6.2Zm-1.2 18.1h1.8L7.4 3.8H5.5L17.7 20Z"/>',
  instagram: '<path d="M12 2.16c3.2 0 3.58.01 4.85.07 1.17.05 1.8.25 2.23.41.56.22.96.48 1.38.9.42.42.68.82.9 1.38.16.42.36 1.06.41 2.23.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.05 1.17-.25 1.8-.41 2.23-.22.56-.48.96-.9 1.38-.42.42-.82.68-1.38.9-.42.16-1.06.36-2.23.41-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-1.17-.05-1.8-.25-2.23-.41-.56-.22-.96-.48-1.38-.9-.42-.42-.68-.82-.9-1.38-.16-.42-.36-1.06-.41-2.23-.06-1.27-.07-1.65-.07-4.85s.01-3.58.07-4.85c.05-1.17.25-1.8.41-2.23.22-.56.48-.96.9-1.38.42-.42.82-.68 1.38-.9.42-.16 1.06-.36 2.23-.41 1.27-.06 1.65-.07 4.85-.07M12 0C8.74 0 8.33.01 7.05.07 5.78.13 4.9.33 4.14.63c-.79.3-1.46.72-2.13 1.38C1.35 2.68.93 3.35.63 4.14.33 4.9.13 5.78.07 7.05.01 8.33 0 8.74 0 12s.01 3.67.07 4.95c.06 1.27.26 2.15.56 2.91.3.79.72 1.46 1.38 2.13.67.66 1.34 1.08 2.13 1.38.76.3 1.64.5 2.91.56C8.33 23.99 8.74 24 12 24s3.67-.01 4.95-.07c1.27-.06 2.15-.26 2.91-.56.79-.3 1.46-.72 2.13-1.38.66-.67 1.08-1.34 1.38-2.13.3-.76.5-1.64.56-2.91.06-1.28.07-1.69.07-4.95s-.01-3.67-.07-4.95c-.06-1.27-.26-2.15-.56-2.91-.3-.79-.72-1.46-1.38-2.13C21.32 1.35 20.65.93 19.86.63 19.1.33 18.22.13 16.95.07 15.67.01 15.26 0 12 0Zm0 5.84a6.16 6.16 0 1 0 0 12.32 6.16 6.16 0 0 0 0-12.32Zm0 10.16a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm7.85-10.4a1.44 1.44 0 1 1-2.88 0 1.44 1.44 0 0 1 2.88 0Z"/>',
  telegram: '<path d="M23.9 3.5 20.3 20.4c-.27 1.2-.98 1.5-1.99.93l-5.5-4.05-2.65 2.55c-.29.29-.54.54-1.11.54l.4-5.6L19.6 5.57c.44-.4-.1-.61-.68-.22L6.32 13.16.9 11.47c-1.18-.37-1.2-1.18.25-1.75L22.37 1.5c.98-.36 1.84.22 1.53 2Z"/>',
  linkedin: '<path d="M20.45 20.45h-3.56v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05a3.74 3.74 0 0 1 3.37-1.85c3.6 0 4.27 2.37 4.27 5.46v6.28ZM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13Zm1.78 13.02H3.55V9h3.57v11.45ZM22.22 0H1.77C.79 0 0 .77 0 1.72v20.55C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.72C24 .77 23.2 0 22.22 0Z"/>',
  tiktok: '<path d="M16.6 5.82a4.82 4.82 0 0 1-1.05-.91 4.7 4.7 0 0 1-1.13-2.66V2h-3.4v13.5a2.84 2.84 0 0 1-5.1 1.7 2.84 2.84 0 0 1 3.72-4.2V9.4a6.24 6.24 0 1 0 5.31 6.16V8.9a8.1 8.1 0 0 0 4.72 1.51V7.03a4.77 4.77 0 0 1-3.07-1.21Z"/>',
};

function socialIcon(key) {
  const d = SOCIAL_ICONS[key];
  if (!d) return '';
  return `<svg class="social-icon" viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false">${d}</svg>`;
}

const SOCIAL_ORDER = [
  ['youtube', 'YouTube'],
  // LA PAGE D'ABORD, LE GROUPE ENSUITE.
  //
  // La Page est le compte officiel de la chaine ; le groupe est la
  // communaute, et il reste (D-10, 6 decembre : « Page et groupe sont
  // complementaires, ne pas remplacer systematiquement les liens »).
  // Deux entrees du meme reseau exigent deux etiquettes distinctes,
  // sinon le lecteur clique au hasard.
  ['facebookPage', 'Facebook'],
  ['facebook', 'Groupe Facebook'],
  ['x', 'X'],
  ['instagram', 'Instagram'],
  ['telegram', 'Telegram'],
  ['linkedin', 'LinkedIn'],
  ['tiktok', 'TikTok'],
];

/** Bandeau « Tandem TV, c'est aussi une chaîne de télévision ». */
/**
 * Bandeau « chaîne de télévision », en tête de la page d'accueil.
 *
 * Il annonçait un fait permanent : Tandem TV est sur le canal 14. Vrai, mais
 * immobile — un visiteur qui l'a lu une fois n'a aucune raison d'y revenir.
 * Le même bandeau porte désormais ce qui passe à l'antenne à la seconde où on
 * le regarde. C'est la seule information du site qui change toutes les heures,
 * et c'est elle qui transforme une plaque en rendez-vous.
 *
 * La ligne est masquée tant que le navigateur n'a pas calculé : mieux vaut un
 * bandeau qui ne dit rien qu'un bandeau qui annonce une émission terminée.
 */
function tvBanner(config, { grille = false, direct = false } = {}) {
  const tv = config.tv;
  if (!tv?.enabled || !tv.channelNumber) return '';
  // La grille, quand elle existe, est la suite naturelle de cette phrase.
  const lien = grille
    ? ' <a href="/grille/">Voir la grille des programmes <span aria-hidden="true">→</span></a>'
    : (tv.url ? ` <a href="${escapeHtml(tv.url)}" target="_blank" rel="noopener">En savoir plus</a>` : '');
  // Le logo de l'opérateur, s'il a été fourni, remplace la pastille « TV » :
  // une marque connue vaut mieux qu'un mot générique.
  const marque = tv.operatorLogo
    ? `<img class="tv-logo" src="${escapeHtml(tv.operatorLogo)}" alt="${escapeHtml(tv.operator || '')}" height="24">`
    : '<span class="tv-badge" aria-hidden="true">TV</span>';
  return `
<aside class="tv-banner${direct ? ' tv-banner--direct' : ''}">
  ${marque}
  <div class="tv-corps">
    <p>
      <strong>Tandem TV est une chaîne de télévision</strong> — <span class="tv-canal">canal ${escapeHtml(tv.channelNumber)}</span>${tv.operator ? ` du bouquet <strong>${escapeHtml(tv.operator)}</strong>` : ''}${tv.schedule ? `, ${escapeHtml(tv.schedule)}` : ''}.${lien}
    </p>
    ${direct ? `<p class="tv-direct" id="tv-direct" hidden>
      <span class="live-dot" aria-hidden="true"></span>
      <span class="tv-direct-label">En ce moment</span>
      <span class="tv-direct-corps" id="tv-direct-corps"></span>
      <span class="tv-direct-suite" id="tv-direct-suite"></span>
    </p>` : ''}
  </div>
</aside>`;
}

/**
 * Bandeau « aussi en podcast », sur la page d'accueil.
 *
 * Le 7 novembre 2026, la page des podcasts n'etait atteignable que par la
 * barre du haut -- la plus discrete du site. Un lien qu'on ne voit pas ne
 * vaut pas mieux qu'un lien absent.
 *
 * Meme forme et meme classe CSS que le bandeau television, pose juste en
 * dessous : on regarde, ou on ecoute. Il DISPARAIT si la page n'est pas
 * declaree -- mieux vaut pas de bandeau qu'un bandeau qui mene nulle part.
 */
function podcastBanner(config) {
  const page = (config.pages || []).find((pg) => pg.slug === 'tandem-radio');
  if (!page) return '';
  return `
<aside class="tv-banner">
  <span class="tv-badge" aria-hidden="true">RADIO</span>
  <div class="tv-corps">
    <p>
      <strong>Les émissions sont aussi en podcast</strong> — neuf émissions, plus de deux cents épisodes, à écouter gratuitement, sans inscription. <a href="/tandem-radio/">Écouter en podcast <span aria-hidden="true">→</span></a>
    </p>
  </div>
</aside>`;
}

/**
 * Formulaire d'inscription à la lettre d'information.
 * Simple HTML qui poste chez Kit : aucun script tiers, aucune clé exposée,
 * et cela fonctionne même si le visiteur a désactivé JavaScript.
 */
function newsletterForm(config, { compact = false } = {}) {
  const n = config.newsletter;
  if (!n?.formId) return '';
  return `
<form id="lettre" class="newsletter${compact ? ' newsletter--compact' : ''}"
      action="https://app.kit.com/forms/${escapeHtml(n.formId)}/subscriptions"
      method="post" target="_blank">
  <div class="newsletter-text">
    <h2 class="newsletter-title">La lettre de Tandem TV</h2>
    <p>Un courriel par semaine, le vendredi : les vidéos des sept derniers jours, et une plus ancienne à redécouvrir. Rien d'autre, et vous pouvez vous désinscrire en un clic.</p>
  </div>
  <div class="newsletter-fields">
    <label class="visually-hidden" for="nl-email">Votre adresse e-mail</label>
    <input id="nl-email" type="email" name="email_address" required
           autocomplete="email" placeholder="votre@adresse.fr">
    <button class="btn btn-primary" type="submit">Je m'inscris</button>
  </div>
  <p class="newsletter-note muted small">Inscription immédiate, sans courriel de confirmation à valider. Votre adresse ne sert qu'à cet envoi et n'est transmise à personne d'autre que notre prestataire d'expédition ; un lien de désinscription figure dans chaque message.</p>
</form>`;
}

/**
 * Encadré « lettre » qui glisse en bas de l'écran (levier 3 du plan de
 * communication, accepté par Michael le 28/12/2026). Caché au départ :
 * assets/app.js le montre une seule fois, après 30 secondes ou aux deux tiers
 * de la page, et ne le remontre pas pendant 30 jours après une fermeture
 * (ni jamais après une inscription). Absent des pages qui ont déjà le
 * formulaire en tête de page (/suivre/, /merci/) et de la page des dons.
 */
function encadreLettre(config, canonical) {
  const n = config.newsletter;
  if (!n?.formId) return '';
  if (/^\/(suivre|merci|dons)\//.test(canonical || '')) return '';
  return `
<aside class="encadre-lettre" id="encadre-lettre" hidden aria-labelledby="encadre-lettre-titre">
  <button class="encadre-lettre-fermer" type="button" aria-label="Fermer">×</button>
  <p class="encadre-lettre-titre" id="encadre-lettre-titre">Ne manquez plus une interview</p>
  <p class="encadre-lettre-texte">Chaque vendredi, les nouvelles émissions de Tandem TV dans votre boîte mail. Gratuit, désinscription en un clic.</p>
  <form class="encadre-lettre-form" action="https://app.kit.com/forms/${escapeHtml(n.formId)}/subscriptions" method="post" target="_blank">
    <label class="visually-hidden" for="encadre-lettre-email">Votre adresse e-mail</label>
    <input id="encadre-lettre-email" type="email" name="email_address" required autocomplete="email" placeholder="votre@adresse.fr">
    <button class="btn btn-primary" type="submit">Je m'inscris</button>
  </form>
</aside>`;
}

/**
 * Corps HTML d'un envoi de la lettre d'information. Volontairement rustique :
 * tableaux et styles en ligne, parce que les logiciels de messagerie ignorent
 * une bonne partie du CSS moderne. Pas d'image de fond, pas de police externe.
 */
export function newsletterEmail(config, video, { intro = '' } = {}) {
  const url = `${config.siteUrl.replace(/\/$/, '')}/video/${video.id}/`;
  const emission = video.playlists?.[0]?.title || config.siteName;
  const resume = excerpt(video.description || '', 320);
  const thumb = video.thumbnail || YT_THUMB(video.id);
  const P = 'margin:0 0 16px;font-size:16px;line-height:1.55;color:#1a1a1a;';

  return `<div style="max-width:600px;margin:0 auto;padding:8px 16px;font-family:Georgia,'Times New Roman',serif;">
  <p style="margin:0 0 20px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#180058;">${escapeHtml(config.siteName)} · ${escapeHtml(emission)}</p>
  <h1 style="margin:0 0 16px;font-size:26px;line-height:1.25;color:#180058;">
    <a href="${escapeHtml(url)}" style="color:#180058;text-decoration:none;">${escapeHtml(video.title)}</a>
  </h1>
  ${intro ? `<p style="${P}">${escapeHtml(intro)}</p>` : ''}
  <p style="margin:0 0 20px;">
    <a href="${escapeHtml(url)}"><img src="${escapeHtml(thumb)}" alt="" width="568" style="width:100%;max-width:568px;height:auto;display:block;border:0;border-radius:6px;"></a>
  </p>
  ${resume ? `<p style="${P}">${escapeHtml(resume)}</p>` : ''}
  <p style="margin:0 0 24px;">
    <a href="${escapeHtml(url)}" style="display:inline-block;padding:13px 26px;background:#180058;color:#ffffff;text-decoration:none;border-radius:6px;font-size:16px;font-family:Helvetica,Arial,sans-serif;">Regarder la vidéo</a>
  </p>
  <p style="margin:0 0 8px;font-size:14px;line-height:1.5;color:#555;">
    Vous recevez ce message parce que vous vous êtes inscrit à la lettre de ${escapeHtml(config.siteName)}.
    ${config.tv?.enabled && config.tv?.channelNumber ? `Retrouvez-nous aussi à la télévision, canal ${escapeHtml(config.tv.channelNumber)} d'${escapeHtml(config.tv.operator || '')}.` : ''}
  </p>
  <p style="margin:0;font-size:14px;color:#555;">
    <a href="${escapeHtml(config.siteUrl)}" style="color:#180058;">${escapeHtml(config.siteUrl.replace(/^https?:\/\//, ''))}</a>
  </p>
</div>`;
}


/**
 * Fil d'Ariane balisé pour Google. Il est déjà affiché sur les pages ; sans
 * cette fiche, le moteur ne le reconnaît pas comme tel et continue d'afficher
 * l'adresse brute sous le titre du résultat.
 */
function breadcrumbLd(config, items) {
  const base = config.siteUrl.replace(/\/$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.name,
      item: `${base}${it.path}`,
    })),
  };
}

/** Liste de vidéos balisée : Google comprend qu'une page de rubrique est une collection. */
function itemListLd(config, videos, path) {
  const base = config.siteUrl.replace(/\/$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    url: `${base}${path}`,
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: videos.length,
      itemListElement: videos.map((v, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: `${base}/video/${v.id}/`,
        name: v.title,
      })),
    },
  };
}

export function layout({
  config, categories, nav = {}, title, description, canonical, image, ogType = 'website', bodyClass = '',
  content, jsonLd = null, buildTime, feed = null, robots = null, sansManifeste = false,
  titreGoogle = null,
}) {
  // Le nom du site n'est ajoute au titre que s'il tient.
  //
  // Google n'affiche qu'une soixantaine de caracteres, et ce qu'il coupe c'est
  // la FIN du titre -- c'est-a-dire, sur une page video, le nom de l'invite.
  // Mesure du 29 aout 2026 sur les 1 052 pages video du site :
  //     avec « | Tandem TV »  : 59 % des titres depassent 60 caracteres
  //     sans                  : 38 %
  // Le suffixe coute douze caracteres sur chaque page, alors que Google ajoute
  // deja le nom du site de lui-meme sous le titre. On le garde donc la ou il
  // tient -- accueil, rubriques, pages courtes -- et on le retire la ou il ne
  // ferait que pousser l'information utile hors de l'ecran.
  const LONGUEUR_TITRE_UTILE = 60;
  const suffixe = ` | ${config.siteName}`;
  const fullTitle = title === config.siteName
    ? `${config.siteName} — ${config.tagline}`
    : (title.length + suffixe.length <= LONGUEUR_TITRE_UTILE ? title + suffixe : title);
  // Le titre des resultats Google et de l'onglet peut differer du titre partage :
  // data/titres-google.json (ecrit a la main) d'abord, sinon celui que la page
  // propose (« titreGoogle »), sinon le titre ordinaire. og:title ne bouge pas.
  const titreOnglet = config.titresGoogle?.[canonical] || titreGoogle || fullTitle;
  const racine = config.siteUrl.replace(/\/$/, '');
  const url = racine + canonical;
  // Facebook, WhatsApp et LinkedIn exigent une adresse complète : une image
  // désignée par un chemin relatif est purement et simplement ignorée, et
  // l'aperçu se retrouve sans visuel.
  const partage = image
    ? (/^https?:\/\//.test(image) ? image : racine + (image.startsWith('/') ? '' : '/') + image)
    : `${racine}/assets/partage.png`;
  // Les dimensions annoncees ne valent que pour l'image par defaut, qui fait
  // bien 1200 sur 630. Les declarer pour une vignette YouTube (1280 sur 720)
  // ou une photographie (1600 sur ce qu'elle veut) revient a mentir a Facebook,
  // qui recadre alors sur des mesures fausses. Quand on ne sait pas, on se tait :
  // les reseaux mesurent l'image eux-memes. Il en va de meme du texte de
  // remplacement, qui decrivait la chaine quelle que soit l'image affichee.
  const imageParDefaut = !image;
  const pages = config.pages || [];
  const navPages = pages.filter((pg) => !pg.footerOnly);
  // Le libelle d'un lien n'est pas le titre de la page. Un titre ecrit pour
  // Google -- « Le shekel israelien : les symboles des pieces et des billets »
  // -- est illisible dans un menu ou un pied de page. « menuTitle » donne le
  // libelle court ; sans lui le titre sert, comme avant. La regle vit ici et
  // nulle part ailleurs : les trois listes de liens passent par cette fonction.
  const libelle = (pg) => pg.menuTitle || pg.title;
  const socialLinks = SOCIAL_ORDER
    .map(([key, label]) => [config.social?.[key], label, key])
    .filter(([href]) => href);
  const menuShows = nav.menuShows || [];
  const menuThemes = nav.menuThemes || [];
  const footerCats = (nav.shows || categories).slice(0, 7);
  const analytics = [
    config.analytics?.cloudflareToken
      ? `<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${escapeHtml(config.analytics.cloudflareToken)}"}'></script>`
      : '',
    config.analytics?.plausibleDomain
      ? `<script defer data-domain="${escapeHtml(config.analytics.plausibleDomain)}" src="https://plausible.io/js/script.js"></script>`
      : '',
    config.analytics?.gaMeasurementId
      ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${escapeHtml(config.analytics.gaMeasurementId)}"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${escapeHtml(config.analytics.gaMeasurementId)}');</script>`
      : '',
  ].join('');

  const push = config.push?.oneSignalAppId
    ? `<script src="https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js" defer></script>
<script>
window.OneSignalDeferred = window.OneSignalDeferred || [];
OneSignalDeferred.push(async function (OneSignal) {
  await OneSignal.init({ appId: "${escapeHtml(config.push.oneSignalAppId)}" });
});
</script>`
    : '';

  const orgLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: config.siteName,
    url: config.siteUrl.replace(/\/$/, '') + '/',
    logo: config.siteUrl.replace(/\/$/, '') + '/assets/logo.png',
    description: config.description,
    email: config.contactEmail || undefined,
    sameAs: socialLinks.map(([href]) => href),
  };

  return `<!doctype html>
<html lang="${config.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(titreOnglet)}</title>
<meta name="description" content="${escapeHtml(truncate(description, 300))}">
<link rel="canonical" href="${escapeHtml(url)}">
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="${escapeHtml(config.siteName)}">
<meta property="og:locale" content="${config.locale}">
<meta property="og:title" content="${escapeHtml(fullTitle)}">
<meta property="og:description" content="${escapeHtml(truncate(description, 300))}">
<meta property="og:url" content="${escapeHtml(url)}">
<meta property="og:image" content="${escapeHtml(partage)}">
${imageParDefaut ? `<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${escapeHtml(config.siteName)} — ${escapeHtml(config.tagline)}">
` : ''}<meta name="twitter:card" content="summary_large_image">
${robots ? `<meta name="robots" content="${escapeHtml(robots)}">` : ''}
<link rel="preconnect" href="https://i.ytimg.com" crossorigin>
<link rel="alternate" type="application/rss+xml" title="${escapeHtml(config.siteName)}" href="/rss.xml">
${feed ? `<link rel="alternate" type="application/rss+xml" title="${escapeHtml(feed.title)}" href="${escapeHtml(feed.href)}">` : ''}
${sansManifeste ? '' : `<link rel="manifest" href="/manifest.webmanifest">`}
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="${escapeHtml(sansManifeste ? 'Stories' : config.siteName)}">
<link rel="icon" href="/favicon.png" type="image/png">
<link rel="apple-touch-icon" href="/favicon.png">
<link rel="stylesheet" href="/assets/style.css${config.empreintes?.css ? `?v=${config.empreintes.css}` : ''}">
${config.googleSiteVerification ? `<meta name="google-site-verification" content="${escapeHtml(config.googleSiteVerification)}">` : ''}
<script type="application/ld+json">${ld(orgLd)}</script>
${(Array.isArray(jsonLd) ? jsonLd : [jsonLd]).filter(Boolean)
  .map((o) => `<script type="application/ld+json">${ld(o)}</script>`).join('\n')}
${analytics}
${push}
</head>
<body class="${bodyClass}">
<a class="skip" href="#main">Aller au contenu</a>

<div class="install-bar" id="install-bar" hidden>
  <div class="wrap install-bar-inner">
    <p>Installez Tandem TV sur votre écran d'accueil — les vidéos en un geste, et les alertes des nouvelles publications.</p>
    <span class="install-bar-actions">
      <button class="btn btn-primary" type="button" id="install-go">Installer</button>
      <a class="btn" href="/installer/">Comment faire</a>
      <button class="install-bar-close" type="button" id="install-close" aria-label="Masquer">×</button>
    </span>
  </div>
</div>

<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="/" aria-label="${escapeHtml(config.siteName)} — accueil">
      <img src="/assets/logo.png" alt="${escapeHtml(config.siteName)}" width="1000" height="500">
    </a>

    <nav class="utility" aria-label="Pages du site">
      ${navPages.map((pg) => `<a href="/${pg.slug}/">${escapeHtml(libelle(pg))}</a>`).join('')}
      <!-- Sponsoring : seule page du site qui puisse rapporter de l'argent. Elle
           n'était atteignable qu'en déroulant toute la page jusqu'au pied. -->
      <a class="utility-fort" href="/sponsoring/">Sponsoring</a>
      <!-- 01/10/2026 : les dons. Places en dernier, la plus visible : c'est la
           seule page du site qui demande quelque chose au visiteur. -->
      <a class="utility-don" href="/dons/">Faire un don</a>
    </nav>

    <form class="search" id="site-search" action="/recherche/" method="get" role="search">
      <input type="search" name="q" placeholder="Rechercher une vidéo…" aria-label="Rechercher une vidéo">
      <button type="submit" aria-label="Lancer la recherche">⌕</button>
    </form>

    <!-- L'action principale du site, choisie par Michael le 29 aout 2026 :
         recevoir la lettre. Elle est posee ICI, dans .header-inner, et non
         dans .utility : a 900 px et en dessous, .utility, .btn-yt et .nav sont
         masques, et l'en-tete se retrouvait sans le moindre appel a l'action
         sur telephone -- soit 79 % des impressions du site. -->
    <a class="btn btn-primary btn-lettre" href="/suivre/#lettre">
      <svg width="17" height="13" viewBox="0 0 24 18" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M1 3h22v12H1zM1 3l11 8 11-8"/></svg>
      <span class="lettre-long">Recevoir notre newsletter</span><span class="lettre-court">Newsletter</span>
    </a>

    <a class="btn btn-yt-plain" href="${escapeHtml(config.channelUrl)}" target="_blank" rel="noopener">
      <svg width="17" height="12" viewBox="0 0 24 17" aria-hidden="true" focusable="false"><path fill="currentColor" d="M23.5 2.7A3 3 0 0 0 21.4.6C19.5 0 12 0 12 0S4.5 0 2.6.6A3 3 0 0 0 .5 2.7C0 4.6 0 8.5 0 8.5s0 3.9.5 5.8a3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1c.5-1.9.5-5.8.5-5.8s0-3.9-.5-5.8ZM9.6 12.1V4.9l6.3 3.6-6.3 3.6Z"/></svg>
      S'abonner sur YouTube
    </a>

    <button class="search-toggle" type="button" aria-label="Rechercher" aria-expanded="false" aria-controls="site-search">
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M10.5 3a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15Zm5.3 12.8L21 21"/></svg>
    </button>

    <button class="burger" aria-label="Ouvrir le menu" aria-expanded="false" aria-controls="nav"><span></span><span></span><span></span></button>
  </div>

  <nav class="nav" id="nav" aria-label="Rubriques">
    <div class="wrap nav-inner">
      <a href="/">Accueil</a>
      ${menuPanel('menu-emissions', config.groups?.shows?.label || 'Émissions', menuShows, '/emissions/', 'Toutes les émissions, passées et présentes')}
      ${menuPanel('menu-themes', config.groups?.themes?.label || 'Thèmes', menuThemes, '/themes/', 'Tous les thèmes, passés et présents')}
      <a href="/invites/">Invités</a>
      ${nav.sujets ? '<a href="/sujets/">Sujets</a>' : ''}
      ${nav.grille ? '<a href="/grille/">Grille TV</a>' : ''}
      ${nav.partenaires ? `<a href="/autres-programmes/">${LIBELLE_AUTRES_PROGRAMMES}</a>` : ''}
      ${nav.medias ? `<a href="/partenaires/">${LIBELLE_PARTENAIRES_MEDIAS}</a>` : ''}
      ${nav.partenaires ? '' : '<a href="/emissions/">Tout le catalogue</a>'}
      <!-- Plus de bouton « suivre » dans le menu : le bouton « Recevoir notre
           newsletter » de l'en-tete est visible en permanence, sur telephone
           comme sur ordinateur. Le 29 aout 2026, le garder ici affichait deux
           fois le meme appel a l'action sur la meme page. Une action
           principale, un seul bouton. -->
      <span class="nav-only-mobile-sep" aria-hidden="true"></span>
      ${navPages.map((pg) => `<a class="nav-alt" href="/${pg.slug}/">${escapeHtml(libelle(pg))}</a>`).join('')}
      <a class="nav-alt" href="/sponsoring/">Sponsoring</a>
      <a class="nav-alt nav-don" href="/dons/">Faire un don</a>
    </div>
  </nav>
</header>

<main id="main">
${content}
</main>

<footer class="site-footer">
  <div class="wrap footer-inner">
    <div class="footer-col">
      <a class="brand footer-logo" href="/" aria-label="${escapeHtml(config.siteName)} — accueil">
        <img src="/assets/logo.png" alt="${escapeHtml(config.siteName)}" width="1000" height="500">
      </a>
      <p class="muted">${escapeHtml(config.tagline)}</p>
      <p class="muted small">Toutes les vidéos sont publiées sur <a href="${escapeHtml(config.channelUrl)}" target="_blank" rel="noopener">la chaîne YouTube Tandem TV</a>.</p>
      ${config.tv?.enabled && config.tv.channelNumber ? `<p class="muted small tv-footer">${config.tv.operatorLogo
        ? `<img class="tv-logo" src="${escapeHtml(config.tv.operatorLogo)}" alt="${escapeHtml(config.tv.operator || '')}" height="18">`
        : '<span class="tv-badge" aria-hidden="true">TV</span>'} Chaîne de télévision — <span class="tv-canal">canal ${escapeHtml(config.tv.channelNumber)}</span>${config.tv.operator ? ` du bouquet ${escapeHtml(config.tv.operator)}` : ''}</p>` : ''}
      ${socialLinks.length ? `<ul class="social" aria-label="Tandem TV sur les réseaux sociaux">
        ${socialLinks.map(([href, label, key]) => `<li><a href="${escapeHtml(href)}" target="_blank" rel="noopener">${socialIcon(key)}<span>${escapeHtml(label)}</span></a></li>`).join('')}
      </ul>` : ''}
    </div>
    <div class="footer-col">
      <h4>Émissions</h4>
      <ul>${footerCats.map((c) => `<li><a href="/emissions/${c.slug}/">${escapeHtml(c.title)}</a></li>`).join('')}</ul>
    </div>
    <div class="footer-col">
      <h4>Découvrir</h4>
      <ul>
        <li><a href="/emissions/">Toutes les émissions</a></li>
        <li><a href="/themes/">${escapeHtml(config.groups?.themes?.label || 'Thèmes')}</a></li>
        <li><a href="/invites/">Invités et intervenants</a></li>
        ${nav.sujets ? '<li><a href="/sujets/">Sujets</a></li>' : ''}
        ${nav.grille ? '<li><a href="/grille/">Grille des programmes</a></li>' : ''}
        ${nav.partenaires ? `<li><a href="/autres-programmes/">${LIBELLE_AUTRES_PROGRAMMES}</a></li>` : ''}
        ${nav.medias ? `<li><a href="/partenaires/">${LIBELLE_PARTENAIRES_MEDIAS}</a></li>` : ''}
        <li><a href="/recherche/">Rechercher une vidéo</a></li>
      </ul>
      <h4>Rester au courant</h4>
      <ul>
        <li><a href="/suivre/">Suivre Tandem TV</a></li>
        <li><a href="/installer/">Installer l'application</a></li>
        <li><a href="/rss.xml">Flux RSS</a></li>
      </ul>
    </div>
    <div class="footer-col">
      <h4>Le site</h4>
      <ul>
        ${pages.filter((pg) => !pg.slug.startsWith('sujets/'))
          .map((pg) => `<li><a href="/${pg.slug}/">${escapeHtml(libelle(pg))}</a></li>`).join('')}
        <li><a href="/sponsoring/">Sponsoring</a></li>
        <li><a class="pied-don" href="/dons/">Faire un don</a></li>
      </ul>
    </div>
  </div>
  <div class="wrap footer-bottom">
    <p class="muted small">© ${new Date(buildTime).getUTCFullYear()} ${escapeHtml(config.siteName)} — Tous droits réservés.</p>
    <p class="muted small">${(() => {
      // Ce que cette ligne disait jusqu'au 11 septembre 2026 : « derniere
      // synchronisation le … », suivi de l'heure de CONSTRUCTION du site. Or
      // une construction peut tres bien avoir lieu sans que YouTube ait ete
      // lu -- c'est meme ce qui s'est passe pendant trois jours, en silence.
      // La ligne affirmait donc une synchronisation qui n'avait pas eu lieu.
      // Elle dit maintenant les deux dates, et ne les confond que lorsqu'elles
      // tombent le meme jour.
      const sync = config.synchroYouTube;
      if (!sync) return `Site mis à jour automatiquement · page construite le ${formatDateTime(buildTime)}`;
      const ecart = (new Date(buildTime).getTime() - Date.parse(sync)) / 3_600_000;
      if (!(ecart > 6)) return `Site mis à jour automatiquement · dernière synchronisation le ${formatDateTime(sync)}`;
      return `Catalogue synchronisé le ${formatDateTime(sync)} · page construite le ${formatDateTime(buildTime)}`;
    })()}</p>
  </div>
</footer>

${encadreLettre(config, canonical)}
<script src="/assets/app.js${config.empreintes?.js ? `?v=${config.empreintes.js}` : ''}" defer></script>
</body>
</html>`;
}

// --- Pages -------------------------------------------------------------------

function chips(items) {
  return `<div class="cat-chips">${items.map((c) => `<a class="chip" href="/emissions/${c.slug}/">${escapeHtml(c.title)} <span>${c.videos.length}</span></a>`).join('')}</div>`;
}

export function homePage({
  config, categories, nav, latest, buildTime, grille = null,
  personnes = [], personneParRubrique = new Map(), introHtml = '',
  jt = null, jtEditions = 5, reglesJT = null, editionsFlash = [],
}) {
  // Le JT quotidien vit dans son bandeau, et nulle part ailleurs sur l'accueil.
  // Voir bandeauJT() pour le raisonnement : sans ce retrait, sept editions par
  // semaine noieraient la une et les dernieres videos.
  //
  // 18/09/2026 -- ON NE RECONNAIT PLUS UNE EDITION A SA SEULE PLAYLIST.
  // Le 17 septembre, le Flash Info du jour s'affichait en une : il n'avait ete
  // ajoute a aucune playlist sur YouTube, donc il n'etait pas dans jt.videos,
  // et le retrait ci-dessous ne le voyait pas. La question « est-ce le
  // rendez-vous quotidien ? » vit desormais dans UNE fonction, partagee avec
  // la lettre hebdomadaire (src/rendez-vous-quotidien.mjs), qui accepte aussi
  // la signature du titre.
  //
  // Le retrait reste conditionne a l'existence de la rubrique : sans elle, pas
  // de bandeau, et une edition retiree du flux ne serait visible NULLE PART.
  // Mieux vaut un doublon qu'une disparition.
  const reconnu = (jt && reglesJT)
    ? (v) => estLeRendezVousQuotidien(v, reglesJT)
    : (v) => Boolean(jt) && (jt.videos || []).some((e) => e.id === v.id);
  const editionsJT = jt ? latest.filter(reconnu).slice(0, jtEditions || 5) : [];
  const flux = jt ? latest.filter((v) => !reconnu(v)) : latest;

  const pinnedId = String(config.home?.featured || '').trim();
  // Une video epinglee a la main l'emporte, JT compris : c'est une decision
  // editoriale, et elle passe avant la regle generale.
  const pinned = pinnedId ? latest.find((v) => v.id === pinnedId) : null;
  const featured = pinned || flux[0];
  const featuredCat = featured?.playlists?.[0];

  // Deux sujets secondaires en une, retirés ensuite du flux pour ne pas
  // apparaître deux fois à quelques centimètres d'intervalle.
  const suite = flux.filter((v) => v.id !== featured?.id);
  const secondaires = suite.slice(0, 2);
  const dejaVus = new Set([featured?.id, ...secondaires.map((v) => v.id)]);
  const rest = suite.slice(2, 2 + (config.home?.latestCount ?? 8));
  const rowSize = config.home?.rowSize ?? 8;

  // Les plus regardées : le fonds de catalogue, invisible autrement. On écarte
  // ce qui est déjà en haut de page et on exige un compteur réel.
  // Les rangées secondaires tiennent sur une seule ligne de cinq : c'est ce
  // qui les distingue au premier coup d'œil des rangées d'émission.
  const DENSE = 5;
  const plusVues = [...flux]
    .filter((v) => Number(v.views) > 0 && !dejaVus.has(v.id))
    .sort((a, b) => Number(b.views) - Number(a.views))
    .slice(0, DENSE);

  const themes = nav.themes || [];
  const shows = nav.shows || [];
  const themeRows = themes.slice(0, config.home?.themeRows ?? 3);
  // Une rangee de l'accueil se merite.
  //
  // Le 29 aout 2026 : « Cafe Daat », qui redemarrait avec UNE video, occupait
  // une rangee entiere entre « L'edito de Stephane Goldin » (44 episodes) et
  // « L'edito de Rony Hayot » (6). Le tri se fait sur l'activite recente, et
  // une rubrique qui vient de publier sa premiere video est, mecaniquement, la
  // plus recente de toutes. Une rangee de huit vignettes pour un seul episode
  // donne au visiteur une impression de vide, et prend la place d'un
  // rendez-vous nourri.
  const MINIMUM_POUR_UNE_RANGEE = 4;
  const showRows = shows
    .filter((c) => (c.videos?.length || 0) >= MINIMUM_POUR_UNE_RANGEE)
    // Le JT a deja son bandeau en haut de page : une rangee de plus serait un
    // doublon, et elle prendrait la place d'une autre emission.
    .filter((c) => !jt || c.slug !== jt.slug)
    .slice(0, config.home?.showRows ?? 3);

  // Chiffres de la chaîne : recalculés à chaque synchronisation, ils disent en
  // une ligne l'ampleur du fonds — ce qu'une grille de vignettes ne montre pas.
  const chiffres = [
    `${formatNumber(latest.length)} vidéos`,
    shows.length ? `${formatNumber(shows.length)} émissions` : '',
    personnes.length ? `${formatNumber(personnes.length)} intervenants` : '',
  ].filter(Boolean).join(' <span class="dot">·</span> ');

  const content = `
<div class="wrap">
  ${uneZone(featured, featuredCat, secondaires, { pinned: Boolean(pinned), chiffres })}

  ${bandeauFlash(editionsFlash) || bandeauJT(jt, editionsJT)}

  ${tvBanner(config, { grille: Boolean(nav.grille), direct: Boolean(grille?.pourNavigateurCourt?.length) })}

  ${podcastBanner(config)}

  <section class="row">
    <div class="row-head">
      <h2 class="row-title"><a href="/emissions/">Dernières vidéos</a></h2>
      <a class="row-more" href="/emissions/">Tout le catalogue <span aria-hidden="true">→</span></a>
    </div>
    ${grid(rest, { lead: true })}
  </section>

  <!-- « Les plus regardees » etait a environ 7 000 px du haut, sous les
       rubriques et les themes : le contenu le plus clique du site se trouvait
       la ou presque personne ne descend. Il remonte juste apres les dernieres
       videos, la ou un visiteur qui n'a pas trouve son bonheur dans le neuf
       cherche naturellement ce qui a marche. -->
  ${plusVues.length >= 4 ? row('Les plus regardées', '/emissions/', plusVues, { dense: true }) : ''}

  ${shows.length ? `
  <section class="cats">
    <div class="row-head">
      <h2 class="row-title"><a href="/emissions/">${escapeHtml(config.groups?.shows?.label || 'Émissions')}</a></h2>
      <a class="row-more" href="/emissions/">Toutes les émissions <span aria-hidden="true">→</span></a>
    </div>
    ${chips((nav.menuShows?.length ? nav.menuShows : shows).slice(0, 24))}
  </section>` : ''}

  ${showRows.map((c) => rowEmission(c, personneParRubrique.get(c.slug), c.videos.slice(0, rowSize))).join('')}

  ${bandeVisages(personnes, {
    maintenant: new Date(buildTime).getTime(),
    mois: config.home?.chroniqueursMois ?? 3,
    max: config.home?.chroniqueursMax ?? 10,
    afficher: config.home?.chroniqueurs !== false,
  })}

  ${newsletterForm(config)}

  ${themes.length ? `
  <section class="cats">
    <div class="row-head">
      <h2 class="row-title"><a href="/themes/">${escapeHtml(config.groups?.themes?.label || 'Thèmes')}</a></h2>
      <a class="row-more" href="/themes/">Tous les thèmes <span aria-hidden="true">→</span></a>
    </div>
    ${chips(nav.menuThemes?.length ? nav.menuThemes : themes)}
  </section>` : ''}

  ${themeRows.map((c) => row(c.title, `/emissions/${c.slug}/`, c.videos.slice(0, DENSE), {
    dense: true, desc: c.description || '',
  })).join('')}

</div>

${blocQuiSommesNous(introHtml)}
${grille?.pourNavigateurCourt?.length
    ? `<script id="g-donnees" type="application/json">${JSON.stringify(grille.pourNavigateurCourt)}</script>`
    : ''}`;

  return layout({
    config, categories, nav, buildTime,
    title: config.siteName,
    description: config.description,
    canonical: '/',
    // Partagée sur WhatsApp ou Facebook, la page d'accueil montrait la vignette
    // de la dernière vidéo : le lien changeait d'apparence chaque jour et ne
    // disait rien de la chaîne. Elle porte désormais une carte de marque fixe.
    image: `${config.siteUrl.replace(/\/$/, '')}/assets/partage.png`,
    bodyClass: 'page-home',
    content,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: config.siteName,
      url: config.siteUrl,
      inLanguage: config.lang,
      potentialAction: {
        '@type': 'SearchAction',
        target: `${config.siteUrl}/recherche/?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    },
  });
}

/** Grille des programmes du canal télévisé. */
export function grillePage({ config, categories, nav, grille, buildTime, externes = new Map() }) {
  const tv = config.tv || {};
  const jourFr = (d) => {
    const dt = new Date(`${d}T12:00:00Z`);
    const j = dt.toLocaleDateString('fr-FR', { weekday: 'long', timeZone: 'UTC' });
    const q = dt.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
    return `${j.charAt(0).toUpperCase()}${j.slice(1)} ${q}`;
  };
  // Sept onglets au lieu de trois : sur téléphone, « Lundi 10 août » sept fois
  // repousse la grille sous quatre rangées de boutons. On garde donc les deux
  // libellés dans le bouton et c'est la feuille de style qui choisit — pas de
  // JavaScript, pas de dépendance à la largeur mesurée.
  const jourCourtFr = (d) => {
    const dt = new Date(`${d}T12:00:00Z`);
    const j = dt.toLocaleDateString('fr-FR', { weekday: 'short', timeZone: 'UTC' }).replace(/\.$/, '');
    const q = dt.toLocaleDateString('fr-FR', { day: 'numeric', timeZone: 'UTC' });
    return `${j.charAt(0).toUpperCase()}${j.slice(1)}. ${q}`;
  };

  const ligne = (p) => {
    if (p.type === 'clips') {
      // Chaque source de clips renvoie vers sa fiche : c'est le seul endroit du
      // site où ces comptes, très présents à l'antenne, deviennent cliquables.
      const vus = new Set();
      const sources = (p.ids || []).map((id, i) => {
        if (vus.has(id)) return '';
        vus.add(id);
        const f = externes.get(id);
        const nom = escapeHtml(p.sources[i] ?? f?.nom ?? '');
        if (!f) return `<span class="g-src">${nom}</span>`;
        const logo = f.avatar
          ? `<img class="g-logo" src="${escapeHtml(f.avatar)}" alt="" width="20" height="20" loading="lazy" referrerpolicy="no-referrer">`
          : '';
        return `<a class="g-src" href="/autres-programmes/#${escapeHtml(f.cle)}">${logo}${escapeHtml(f.nom)}</a>`;
      }).filter(Boolean).join(' ');
      return `<li class="g-clips"${p.heure ? ` data-heure="${escapeHtml(p.heure)}"` : ''}>
        <span class="g-heure g-approx">${escapeHtml(p.heure || '')}</span>
        <span class="g-corps"><span class="g-clips-titre">Clips et bandes-annonces</span>
        <span class="g-clips-src">${sources}</span></span>
      </li>`;
    }
    const titre = p.videoId
      ? `<a href="/video/${p.videoId}/">${escapeHtml(p.titre)}</a>`
      : escapeHtml(p.titre);
    // Un titre vide n'est pas une anomalie : certaines émissions n'ont pas de
    // sujet du jour dans l'export. La ligne se réduit alors à son nom.
    const corpsTitre = p.titre ? `<span class="g-titre">${titre}</span>` : '';
    const ext = p.rubrique ? null : externes.get(p.id);
    const emission = p.rubrique
      ? `<a href="/emissions/${p.rubrique}/">${escapeHtml(p.emission)}</a>`
      : (ext
        ? `<a href="/autres-programmes/#${escapeHtml(ext.cle)}">${escapeHtml(p.emission)}</a>`
        : escapeHtml(p.emission));
    const logo = ext?.avatar
      ? `<img class="g-logo" src="${escapeHtml(ext.avatar)}" alt="" width="20" height="20" loading="lazy" referrerpolicy="no-referrer">`
      : '';
    return `<li class="g-prog" data-heure="${escapeHtml(p.heure)}">
      <span class="g-heure${p.fixe ? ' g-fixe' : ' g-approx'}">${escapeHtml(p.heure)}</span>
      <span class="g-corps">
        <span class="g-emission">${logo}${emission}</span>
        ${corpsTitre}
      </span>
      ${p.videoId ? `<a class="g-replay" href="/video/${p.videoId}/"><span class="g-replay-mot">Replay</span><span class="g-replay-ico" aria-hidden="true">▶</span></a>` : ''}
      <span class="g-badge" hidden>À l'antenne</span>
    </li>`;
  };

  const content = `
<div class="wrap">
  <nav class="breadcrumb"><a href="/">Accueil</a> <span>›</span> <span>Grille TV</span></nav>

  <header class="page-head">
    <p class="kicker"><span class="live-dot" aria-hidden="true"></span>Canal ${escapeHtml(tv.channelNumber || '14')}${tv.operator ? ` · ${escapeHtml(tv.operator)}` : ''}</p>
    <h1>Grille des programmes</h1>
    <p class="lede">Ce qui passe à l'antenne de ${escapeHtml(config.siteName)} sur le canal ${escapeHtml(tv.channelNumber || '14')}. Quand l'émission est disponible en ligne, un clic mène au replay.</p>
  </header>

  ${grille.perimee ? `<p class="g-avis">Cette grille date du ${escapeHtml(grille.exporteLe ? grille.exporteLe.slice(0, 10) : '')} et n'a pas été renouvelée depuis. Les horaires ci-dessous sont donc passés.</p>` : `
  <section class="g-direct" id="g-direct" hidden>
    <p class="g-direct-label"><span class="live-dot" aria-hidden="true"></span>En ce moment à l'antenne</p>
    <p class="g-direct-titre" id="g-direct-titre"></p>
    <p class="g-direct-sous" id="g-direct-sous"></p>
    <p class="g-direct-suite" id="g-direct-suite"></p>
  </section>`}

  <p class="g-legende muted small">
    Heures d'<strong>Israël</strong> — une heure de plus qu'en France métropolitaine.
    <span class="g-approx-ex">≈</span> horaire approximatif ; sans le signe, c'est un rendez-vous à heure fixe.
  </p>

  <div class="g-jours" role="tablist" aria-label="Journées">
    ${grille.jours.map((j, i) => `<button type="button" role="tab" class="g-jour${i === 0 ? ' actif' : ''}" aria-selected="${i === 0}" aria-controls="jour-${j.date}" data-jour="${j.date}"><span class="g-jour-long">${escapeHtml(jourFr(j.date))}</span><span class="g-jour-court">${escapeHtml(jourCourtFr(j.date))}</span></button>`).join('')}
  </div>

  ${grille.jours.map((j, i) => `
  <section class="g-panneau${i === 0 ? ' actif' : ''}" id="jour-${j.date}" role="tabpanel" aria-label="${escapeHtml(jourFr(j.date))}">
    <ul class="g-liste">${j.programmes.map(ligne).join('')}</ul>
    ${j.finEnClips && j.fin ? `<p class="g-fin muted small">
      Les rendez-vous de la journée s'achèvent à <strong>${escapeHtml(j.fin)}</strong>. L'antenne enchaîne ensuite
      clips et bandes-annonces${j.repriseLendemain ? `, jusqu'aux programmes du lendemain à partir de <strong>${escapeHtml(j.repriseLendemain)}</strong>` : ''}.
    </p>` : ''}
  </section>`).join('')}

  <p class="g-note muted small">
    Les horaires approximatifs sont arrondis aux 5 minutes et peuvent varier de quelques minutes
    selon la durée réelle des programmes. Le direct fait toujours foi.
    ${nav.partenaires ? 'Certains programmes ne sont pas produits par Tandem TV : <a href="/autres-programmes/">voir qui les réalise</a>.' : ''}
  </p>
</div>

<script id="g-donnees" type="application/json">${JSON.stringify(grille.pourNavigateur)}</script>`;

  return layout({
    config, categories, nav, buildTime,
    title: `Grille des programmes — canal ${tv.channelNumber || '14'}`,
    description: `Les programmes de ${config.siteName} sur le canal ${tv.channelNumber || '14'}${tv.operator ? ` du bouquet ${tv.operator}` : ''} : horaires des émissions, jour par jour, avec accès au replay.`,
    canonical: '/grille/',
    bodyClass: 'page-grille',
    content,
    jsonLd: breadcrumbLd(config, [
      { name: 'Accueil', path: '/' },
      { name: 'Grille des programmes', path: '/grille/' },
    ]),
  });
}

/** Page d'index d'une famille : /emissions/ (avec le catalogue) ou /themes/. */
export function groupIndexPage({
  config, categories, nav, group, items, videos, rows = [], page, totalPages, buildTime,
}) {
  const isShows = group === 'shows';
  const base = isShows ? '/emissions/' : '/themes/';
  const label = config.groups?.[group]?.label || (isShows ? 'Émissions' : 'Thèmes');
  const other = isShows
    ? { href: '/themes/', label: config.groups?.themes?.label || 'Thèmes' }
    : { href: '/emissions/', label: config.groups?.shows?.label || 'Émissions' };


  const content = `
<div class="wrap">
  <nav class="breadcrumb"><a href="/">Accueil</a> <span>›</span> <span>${escapeHtml(label)}</span></nav>
  <header class="page-head">
    <p class="kicker">${isShows ? 'Nos rendez-vous' : 'Par sujet'}</p>
    <h1>${escapeHtml(label)}</h1>
    <p class="lede">${isShows
      ? "Toutes les émissions de la chaîne, passées et présentes."
      : "Tous les thèmes suivis par Tandem TV, passés et présents, toutes émissions confondues."}</p>
    ${chips(items)}
    <p class="muted small" style="margin-top:1.25rem">${items.length} rubrique${items.length > 1 ? 's' : ''} · Voir aussi <a href="${other.href}">${escapeHtml(other.label)}</a>.</p>
  </header>

  ${rows.map((c) => row(c.title, `/emissions/${c.slug}/`, c.videos.slice(0, 4))).join('')}

  ${videos ? `
  <div class="row-head">
    <h2 class="row-title">Toutes les vidéos</h2>
  </div>
  ${grid(videos)}
  ${pagination(base, page, totalPages)}` : ''}
</div>`;

  return layout({
    config, categories, nav, buildTime,
    title: page > 1 ? `${label} — page ${page}` : label,
    description: (isShows
      ? `Toutes les émissions de ${config.siteName}, classées par rendez-vous.`
      : `Tous les thèmes suivis par ${config.siteName}.`)
      // Les pages de pagination portaient toutes LE MEME texte : cinquante-
      // cinq pages indiscernables l'une de l'autre pour un moteur. Le numero
      // suffit a les distinguer.
      + (page > 1 ? ` Page ${page} sur ${totalPages}.` : ''),
    canonical: page > 1 ? `${base}page/${page}/` : base,
    bodyClass: 'page-group',
    content,
  });
}

/**
 * Annonce du prochain passage à l'antenne.
 *
 * Le créneau exact est choisi par le navigateur, pas ici : une page statique
 * reconstruite douze fois par jour annoncerait sinon des horaires déjà passés.
 * On lui transmet seulement les créneaux à venir que la grille connaît, et il
 * retient le premier encore devant nous, à l'heure de Jérusalem.
 *
 * Le bouton d'agenda n'apparaît que sur les rendez-vous à heure fixe : poser un
 * rappel sur un horaire approximatif ferait manquer le début de l'émission.
 */
function blocDiffusion(config, creneaux, titre) {
  if (!creneaux?.length) return '';
  const tv = config.tv || {};
  return `<p class="tv-diff" hidden
    data-diff="${escapeHtml(JSON.stringify(creneaux.map((c) => c.slice(0, 3))))}"
    data-titre="${escapeHtml(titre || '')}"
    data-canal="${escapeHtml(tv.channelNumber || '14')}"
    data-operateur="${escapeHtml(tv.operator || '')}">
    <span class="tv-diff-label"><span class="live-dot" aria-hidden="true"></span>À l'antenne</span>
    <span class="tv-diff-texte"></span>
    <button type="button" class="tv-diff-agenda" hidden>Ajouter à mon agenda</button>
  </p>`;
}

/** Date courte pour l'historique : « 3 août », sans l'année si c'est l'année en cours. */
function jourCourt(iso, anneeCourante) {
  const d = new Date(`${iso}T12:00:00Z`);
  const j = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  return d.getUTCFullYear() === anneeCourante ? j : `${j} ${d.getUTCFullYear()}`;
}

/**
 * Ce qui est déjà passé à l'antenne.
 *
 * Une vidéo de catalogue ne peut rien dire d'elle-même au-delà de sa date de
 * publication ; une émission de télévision, si : elle a été diffusée, tel jour,
 * à telle heure. C'est une information qu'aucune chaîne YouTube ne possède, et
 * qui ne s'invente pas après coup — elle n'existe que parce que le site archive
 * sa grille chaque nuit.
 *
 * On n'affiche que le DERNIER passage, jamais leur nombre. Compter les
 * rediffusions se retourne contre la chaîne : là où un annonceur lirait de
 * l'exposition, un téléspectateur lit un catalogue trop court qui tourne en
 * boucle. Or c'est le téléspectateur qui est sur cette page. Le décompte reste
 * dans l'archive, disponible pour un usage interne.
 */
//
// « Maintenant » a l'heure de Jerusalem, au format des fichiers d'archive
// (« 2026-08-29 18:27 »), pour comparer des chaines et non des fuseaux.
function instantJerusalem(iso) {
  const d = new Date(iso || Date.now());
  const p = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(d);
  return p.replace(' ', ' ');
}

function blocHistorique(config, passages, buildTime) {
  if (!passages?.length) return '';
  const tv = config.tv || {};

  // Ne raconter au passe que ce qui est passe.
  //
  // Defaut trouve le 29 aout 2026, visible sur chaque page video. La page
  // affichait, a 18 h 06 heure d'Israel :
  //
  //   « A L'ANTENNE — Diffusion aujourd'hui vers 18:25 sur le canal 14 »
  //   « Diffuse sur le canal 14 le 29 aout a 18:27. »
  //
  // Un futur et un passe pour le meme jour, a deux minutes d'ecart. La cause
  // n'etait pas l'affichage mais la source : data/grille-archive/<jour>.json
  // n'est pas l'archive de ce qui A ETE diffuse, c'est la grille du jour,
  // ecrite d'avance. Tout ce qui reste a venir y figurait, et cette fonction
  // le racontait au passe.
  //
  // On ne garde donc que les creneaux anterieurs a l'instant de construction.
  // Entre deux constructions (une toutes les deux heures), une diffusion qui
  // vient d'avoir lieu peut n'etre pas encore annoncee : c'est le bon sens du
  // risque. Se taire un moment de trop ne trompe personne ; affirmer trop tot
  // est un mensonge.
  const maintenant = instantJerusalem(buildTime);
  const revolus = passages.filter(([date, heure]) => `${date} ${heure}` < maintenant);
  if (!revolus.length) return '';
  const [date, heure] = revolus[0];
  return `<p class="tv-hist muted small">
    Diffusé sur le canal ${escapeHtml(tv.channelNumber || '14')} le ${escapeHtml(jourCourt(date, new Date(buildTime).getUTCFullYear()))} à ${escapeHtml(heure)}.
  </p>`;
}

export function categoryPage({
  config, categories, nav, category, videos, page, totalPages, buildTime,
  diffusionsRubrique = new Map(), archive = null,
}) {
  const base = `/emissions/${category.slug}/`;
  const content = `
<div class="wrap">
  <nav class="breadcrumb"><a href="/">Accueil</a> <span>›</span> <a href="${category.group === 'themes' ? '/themes/' : '/emissions/'}">${category.group === 'themes' ? escapeHtml(config.groups?.themes?.label || 'Thèmes') : escapeHtml(config.groups?.shows?.label || 'Émissions')}</a> <span>›</span> <span>${escapeHtml(category.title)}</span></nav>
  <header class="page-head">
    <p class="kicker">${category.group === 'themes' ? 'Thème' : 'Émission'}</p>
    <h1>${escapeHtml(category.title)}</h1>
    ${category.description ? `<p class="lede">${escapeHtml(truncate(category.description, 400))}</p>` : ''}
    <p class="muted small">${category.videos.length} vidéo${category.videos.length > 1 ? 's' : ''}${page > 1 ? ` · page ${page} sur ${totalPages}` : ''}
      <span class="dot">·</span> <a class="feed-link" href="${base}rss.xml">S'abonner au flux de cette rubrique</a></p>
    ${blocDiffusion(config, diffusionsRubrique.get(category.slug), category.title)}
  </header>
  ${grid(videos, { showCategory: false })}
  ${pagination(base, page, totalPages)}
  ${page === 1 ? newsletterForm(config, { compact: true }) : ''}
</div>`;

  return layout({
    config, categories, nav, buildTime,
    feed: { title: `${config.siteName} — ${category.title}`, href: `${base}rss.xml` },
    jsonLd: [
      breadcrumbLd(config, [
        { name: 'Accueil', path: '/' },
        category.group === 'themes'
          ? { name: config.groups?.themes?.label || 'Thèmes', path: '/themes/' }
          : { name: config.groups?.shows?.label || 'Émissions', path: '/emissions/' },
        { name: category.title, path: base },
      ]),
      itemListLd(config, videos, page > 1 ? `${base}page/${page}/` : base),
    ],
    title: page > 1 ? `${category.title} — page ${page}` : category.title,
    // Meme raison qu'au-dessus : sans le numero, toutes les pages d'une
    // rubrique portent la meme description et deviennent indiscernables.
    description: (category.description
      || `Toutes les vidéos de l'émission ${category.title} sur ${config.siteName}.`)
      + (page > 1 ? ` Page ${page} sur ${totalPages}.` : ''),
    canonical: page > 1 ? `${base}page/${page}/` : base,
    image: category.thumbnail || videos[0]?.thumbnail,
    bodyClass: 'page-category',
    content,
  });
}

/**
 * LE NOM QUE PORTE LA FIN DU TITRE, s'il y en a un.
 *
 * 18/09/2026, troisieme version du bloc « Qui est … ? ». La deuxieme exigeait
 * que le titre nomme la personne presentee ; mesure sur vingt vraies pages du
 * site, la couverture est tombee de 45 % a 5 %, en ecartant trois cas justes :
 *
 *   « Le moment venu pour Israel d'attaquer l'Iran ? »  -> Alexandre Del Valle
 *   « Ne sois pas comme Noe : sauve les autres… »        -> Rav Mendel Mimoun
 *   « Israel, souvenir solennel : hommage aux soldats »  -> Rony Akrich
 *
 * Aucun de ces titres ne porte le nom : il est dans la rubrique, ou seulement
 * dans la description. La regle visait juste et mesurait la mauvaise chose.
 *
 * La bonne question n'est pas « le titre nomme-t-il cette personne ? » mais
 * « le titre nomme-t-il quelqu'un D'AUTRE ? ». La chaine signe ses entretiens
 * en fin de titre : « … – Lucas Moulard », « … | Polo Labraise ». Quand cette
 * signature existe, c'est l'invite -- et presenter quelqu'un d'autre, la
 * presentatrice de l'emission par exemple, repond a cote de la question qui
 * amene ces visiteurs. Quand elle n'existe pas, la personne que le site
 * connait est la bonne.
 *
 * Exportee pour etre essayee sur les VRAIS titres : tools/essai-qui-est.mjs.
 */
export function nomEnFinDeTitre(titre, { siteName = '', rubrique = '' } = {}) {
  const t = String(titre || '');
  // Separateurs ENTOURES D'ESPACES seulement : « Israel-Hamas » et
  // « Jean-Pierre » ne doivent jamais etre coupes.
  const COUPE = /\s[|–—-]\s/;
  if (!COUPE.test(t)) return null;
  const segment = t.split(new RegExp(COUPE.source, 'g')).pop().trim();
  if (!segment || segment.length > 42) return null;
  // Une date, un numero d'episode, un « J47 » : ce n'est pas un nom.
  if (/\d/.test(segment)) return null;
  const mots = segment.split(/\s+/).filter(Boolean);
  if (mots.length < 2 || mots.length > 4) return null;
  const PARTICULES = new Set(['de', 'du', 'des', 'la', 'le', 'van', 'von', 'ben', 'el', 'da', 'di']);
  const majuscule = (m) => {
    const nu = m.replace(/^[«"'(]+/, '').replace(/[»"'.,)!?]+$/, '');
    if (!nu) return false;
    if (PARTICULES.has(nu.toLowerCase())) return true;
    const c = nu[0];
    return c === c.toUpperCase() && c !== c.toLowerCase();
  };
  if (!mots.every(majuscule)) return null;
  // Ni le nom de la chaine, ni celui de la rubrique : ce sont des enseignes.
  const nu = (x) => (x || '').normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
  if (nu(segment) === nu(siteName)) return null;
  if (rubrique && nu(rubrique).includes(nu(segment))) return null;
  return segment;
}

/**
 * « QUI EST X ? » SUR LA PAGE VIDEO.
 *
 * Ecrit le 18 septembre 2026, apres le croisement requete x page de Search
 * Console (ticket #57). Le constat, sur les vingt requetes hors marque les
 * plus vues : Google montre dix-huit fois une page « /post/… », deux fois une
 * page de rubrique, et ZERO fois une fiche d'invite. Pas une seule.
 *
 * Les fiches /invites/ ne sont donc pas mauvaises -- elles ne sont jamais
 * montrees. Le bloc « Qui est X ? » construit en aout est au bon endroit pour
 * un visiteur et au mauvais endroit pour Google.
 *
 * Or les pages « /post/… » sont des pages d'anciennes adresses : elles
 * RECOPIENT le contenu de leur destination (voir pageMiroir dans build.mjs),
 * et cette destination est la page video. Ameliorer la page video ameliore
 * donc la page que Google montre.
 *
 * Ce que ces gens cherchent, mesure a l'appui : « samuel madar journaliste »
 * (62 affichages, position 9,3, zero clic), « lucas moulard wikipedia » (54),
 * « fadila tatah » (38), « sarah fainberg » (29), « stephan zeev goldin bio »
 * (20). Cinq cent quarante-quatre affichages en premiere page, aucune visite.
 * Ils demandent QUI EST cette personne ; la page ne portait que son nom, en
 * lien.
 *
 * RIEN N'EST INVENTE. Deux sources, toutes deux deja presentes :
 *   1. le texte ecrit a la main dans data/personnes.json ;
 *   2. sa fonction telle que la chaine la presente a l'antenne.
 * Si aucune des deux ne dit rien, le bloc ne s'affiche pas. Un intertitre
 * « Qui est X ? » suivi de rien vaut moins que pas d'intertitre du tout.
 *
 * UNE TROISIEME SOURCE A ETE RETIREE le 19 septembre 2026. Elle reprenait la
 * description d'une AUTRE video de la personne, a condition que cette
 * description la nomme. Releve sur le site en ligne le jour ou le bloc est
 * passe de 4 % a 50 % des pages, deux blocs sur quatre donnaient ceci :
 *
 *   « Qui est Rony Akrich ? -- Rony Akrich, historiosophe de la Bible.
 *     ELECTIONS 2026 : QUATRE VISIONS D'ISRAEL... Dans cette troisieme
 *     partie, Rony Akrich poursuit son analyse... »
 *
 * Ce n'est pas une presentation de quelqu'un, c'est le resume d'une emission,
 * en capitales, avec sa liste a puces qui deborde. Le controle verifiait que
 * le texte MENTIONNE la personne ; il ne pouvait pas verifier qu'il DIT qui
 * elle est. Aucune regle de forme ne rattrape cela : un resume d'emission ne
 * sera jamais une biographie. Les deux blocs corrects de ce releve, eux,
 * n'affichaient que la fonction (« president du MAK ») ou la fiche ecrite a
 * la main -- la fonction seule se lit tres bien.
 */
function quiEstBloc({ config, video, gens, presentateur }) {
  if (!gens.length) return '';

  // ON NE PARLE QUE DE QUELQU'UN QUE LE TITRE NOMME.
  //
  // Mesure du 18/09 sur le site en ligne, vingt pages tirees au hasard : le
  // bloc s'affichait sur neuf d'entre elles, et l'une disait « Qui est Sophie
  // Bria ? » sur l'entretien « Je prends la parole parce que trop peu osent le
  // faire » -- qui est l'interview de LUCAS MOULARD. Sophie Bria y presente ;
  // c'est Lucas Moulard qu'on cherche (54 affichages, zero clic).
  //
  // Pourquoi : Lucas Moulard n'a qu'une video, sous le seuil de deux de
  // data/personnes.json, et n'est ni dans « inclure » ni dans « fiches ». Le
  // site ne le connait pas. Il ne restait que la presentatrice, presente dans
  // des dizaines de videos.
  //
  // Le tri seul ne suffisait donc pas : quand personne de connu n'est nomme
  // dans le titre, il faut SE TAIRE. Un bloc « Qui est X ? » qui presente
  // l'intervieweur a la place de l'invite repond a cote de la question -- et
  // c'est precisement la question qui amene ces gens.
  // D'ABORD LE FAIT, ENSUITE SEULEMENT LA FORME.
  //
  // Mesure du 19 septembre 2026 sur les 1 048 titres reels du site : 138
  // portent le nom d'une personne dont data/personnes.json tient une fiche,
  // et le bloc ne s'affichait que sur 26. Les 112 manques venaient de deux
  // defauts de la meme famille -- on jugeait la POSITION du nom au lieu de se
  // demander si c'est une personne :
  //
  //   65 titres signaient pourtant proprement « … | Stephane Goldin ». Mais
  //   nomEnFinDeTitre refuse un nom que la rubrique contient, pour ne pas
  //   prendre « Cote Cuisine » pour quelqu'un. Consequence : les trois
  //   chroniqueurs qui ont une rubrique a leur nom -- Stephane Goldin (29
  //   pages), Rony Akrich (29), Rony Hayot (4) -- n'etaient jamais reconnus,
  //   alors que ce sont ceux qu'on cherche le plus (« stephan zeev goldin
  //   bio », « origine parents », « jeune »).
  //
  //   47 titres nomment la personne AU DEBUT : « Interview de Samuel Madar :
  //   Combattre l'antisemitisme chez les jeunes ». Cette page-la totalise
  //   3 621 affichages pour 1,1 % de clics, sur la requete « samuel madar
  //   wikipedia ». La page ne disait pas qui il est.
  //
  // La bonne question n'est pas « ou le nom se trouve-t-il ? » mais « ce nom
  // est-il quelqu'un que le site connait ? ». Si le titre nomme une personne
  // deja rattachee a cette video, c'est d'elle qu'on parle -- ou qu'elle se
  // trouve dans le titre. Le reste du tri ne bouge pas : quand le titre ne
  // nomme personne de connu, on retombe exactement sur le comportement
  // precedent, qui a ete mesure et qui evite de presenter l'intervieweur a la
  // place de l'invite.
  const nommesDansLeTitre = gens.filter((p) => extraitParleDe(p.nom, { title: video.title }, ''));
  const signature = nomEnFinDeTitre(video.title, {
    siteName: config.siteName, rubrique: video.playlists?.[0]?.title || '',
  });
  // Le titre signe un invite : on ne parle que de lui. S'il est inconnu du
  // site, on se tait.
  const candidats = nommesDansLeTitre.length
    ? nommesDansLeTitre
    : (signature
      ? gens.filter((p) => extraitParleDe(p.nom, { title: signature }, ''))
      : gens);
  if (!candidats.length) return '';
  // Pas de signature : l'invite nomme dans le titre passe avant le presentateur.
  const nomme = (p) => extraitParleDe(p.nom, { title: video.title }, '');
  const ordre = [...candidats].sort((a, b) => (nomme(b) - nomme(a))
    || ((a.nom === presentateur) - (b.nom === presentateur)));

  const fiches = ordre.slice(0, 2).map((p) => {
    const role = p.fiche?.role || p.identite || '';
    // Seul un texte ECRIT POUR PRESENTER QUELQU'UN a le droit d'apparaitre
    // ici. A defaut, la fonction seule -- et rien d'autre.
    const texte = p.fiche?.texte ? truncate(p.fiche.texte, 420) : '';
    if (!role && !texte) return null;
    const autres = (p.videos || []).length - 1;
    return { p, role, texte, autres };
  }).filter(Boolean);

  if (!fiches.length) return '';

  const noms = fiches.map((f) => f.p.nom);
  const titre = noms.length > 1
    ? `Qui sont ${escapeHtml(noms.slice(0, -1).join(', '))} et ${escapeHtml(noms[noms.length - 1])} ?`
    : `Qui est ${escapeHtml(noms[0])} ?`;

  return `
  <section class="qui-est">
    <h2 class="qui-est-titre">${titre}</h2>
    <div class="qui-est-grille">
      ${fiches.map(({ p, role, texte, autres }) => `
      <article class="qui-est-carte">
        <a class="qui-est-portrait" href="/invites/${p.slug}/" aria-hidden="true" tabindex="-1">
          <img src="${escapeHtml(photoDe(p))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" width="480" height="270">
        </a>
        <div class="qui-est-corps">
          <h3 class="qui-est-nom"><a href="/invites/${p.slug}/">${escapeHtml(p.nom)}</a></h3>
          ${role ? `<p class="qui-est-role">${escapeHtml(role)}</p>` : ''}
          ${texte ? `<p class="qui-est-texte">${escapeHtml(texte)}</p>` : ''}
          <p class="qui-est-plus">
            <a href="/invites/${p.slug}/">${autres > 0
              ? `${autres} autre${autres > 1 ? 's' : ''} passage${autres > 1 ? 's' : ''} sur ${escapeHtml(config.siteName)}`
              : `Sa fiche sur ${escapeHtml(config.siteName)}`} <span aria-hidden="true">&rarr;</span></a>
          </p>
        </div>
      </article>`).join('')}
    </div>
  </section>`;
}

export function videoPage({
  config, categories, nav, video, related, buildTime,
  personnesParVideo = new Map(), presentateurParRubrique = new Map(),
  transcription = null, diffusionsVideo = new Map(), archive = null,
  sujet = null, questions = null,
}) {
  const cat = video.playlists?.[0];
  // L'entrée rangée dans la vidéo ne porte que le titre et l'identifiant ; la
  // présentation de la rubrique vit dans l'objet complet, chargé au build.
  const rubrique = cat ? categories.find((c) => c.slug === cat.slug) : null;
  const gens = personnesParVideo.get(video.id) || [];
  const presentateur = cat ? presentateurParRubrique.get(cat.slug) : null;
  // Le présentateur figure déjà dans le nom de l'émission : sous la vidéo, on
  // met en avant les autres personnes citées, et le présentateur en dernier.
  const invites = gens.filter((p) => p.nom !== presentateur);
  const chapters = extractChapters(video.description);
  const desc = descriptionToHtml(removeChapterLines(video.description, chapters), video.id);
  const summary = chapters.length ? `
    <nav class="chapters" aria-label="Sommaire de la vidéo">
      <h2 class="chapters-title">Au sommaire</h2>
      <ol class="chapters-list">
        ${chapters.map((ch) => `<li><a href="https://www.youtube.com/watch?v=${video.id}&amp;t=${ch.seconds}s" data-seek="${ch.seconds}"><span class="chapters-time">${escapeHtml(ch.time)}</span><span class="chapters-label">${escapeHtml(ch.label)}</span></a></li>`).join('')}
      </ol>
    </nav>` : '';

  // SOMMAIRE DE REPLI.
  //
  // Le bloc « Au sommaire » se nourrit des chapitres ecrits a la main dans la
  // description YouTube. Mesure du 19 septembre 2026 : 8 pages video sur 40 en
  // portaient un, soit 20 % du catalogue -- et sur les videos de 2025-2026,
  // 8 sur 13. Les 80 % restants n'offraient a Google aucun point d'entree
  // interne, alors que la question posee par le presentateur est justement la
  // forme sous laquelle les gens cherchent.
  //
  // Les questions viennent de data/questions-transcriptions.json. Elles ont ete
  // extraites des transcriptions PUIS RELUES UNE PAR UNE : sur 300 candidates,
  // 102 ont ete ecartees. Rien n'est publie ici qui n'ait ete lu. « Mieux vaut
  // rien que faux » : le fichier ne contient que du valide, et le rendu ne fait
  // que l'afficher -- il ne filtre plus rien, il n'a rien a rattraper.
  //
  // On ne montre ce bloc QUE si la description n'a pas deja de chapitres : les
  // chapitres sont ecrits par la redaction, ils passent toujours devant.
  const questionsListe = !chapters.length && Array.isArray(questions) ? questions : [];
  const sommaireQuestions = questionsListe.length ? `
    <nav class="chapters chapters-questions" aria-label="Questions posees dans la video">
      <h2 class="chapters-title">Les questions posées</h2>
      <ol class="chapters-list">
        ${questionsListe.map((q) => `<li><a href="https://www.youtube.com/watch?v=${video.id}&amp;t=${q.t}s" data-seek="${q.t}"><span class="chapters-time">${escapeHtml(mmss(q.t))}</span><span class="chapters-label">${escapeHtml(q.q)}</span></a></li>`).join('')}
      </ol>
      <p class="muted small">Questions relevées dans la bande son, horodatées : cliquez pour lancer la vidéo à cet endroit.</p>
    </nav>` : '';

  const content = `
<div class="wrap">
  <!-- Le fil d'Ariane reprenait le titre de la video en entier, deux lignes
       au-dessus du titre H1 qui le repete mot pour mot. Compte du 29 aout 2026
       sur « Israel : l'effet domino | Stephane Goldin » : le nom du
       presentateur apparaissait CINQ fois dans les 420 premiers signes de la
       page -- fil d'Arianne (deux fois), etiquette de rubrique, titre, et
       « Presente par ». Un lecteur attentif le remarque, et cela sent la
       machine. On retire le maillon qui n'apprend rien : le titre est juste
       en dessous, en gros. Le fil d'Ariane des donnees structurees, lui, reste
       complet pour Google. -->
  <nav class="breadcrumb">
    <a href="/">Accueil</a>${cat ? ` <span>›</span>
    <a href="/emissions/${cat.slug}/">${escapeHtml(cat.title)}</a>` : ''}
  </nav>

  <article class="article">
    <header class="article-head">
      ${cat ? `<a class="kicker link" href="/emissions/${cat.slug}/">${escapeHtml(cat.title)}</a>` : ''}
      <h1>${escapeHtml(video.title)}</h1>
      <p class="article-meta">
        <time datetime="${video.publishedAt || ''}">${formatDate(video.publishedAt)}</time>
        ${video.duration ? `<span class="dot">·</span>${formatDuration(video.duration)}` : ''}
        ${video.views ? `<span class="dot">·</span>${formatCount(video.views)} vues` : ''}
      </p>
      ${gens.length ? `<p class="article-gens">${presentateur && gens.some((p) => p.nom === presentateur)
        ? `Présenté par <a href="/invites/${gens.find((p) => p.nom === presentateur).slug}/">${escapeHtml(presentateur)}</a>${invites.length ? ' · ' : ''}` : ''}${
        invites.length ? `Avec ${invites.map((p) => `<a href="/invites/${p.slug}/">${escapeHtml(p.nom)}</a>`).join(', ')}` : ''}</p>` : ''}
      ${blocDiffusion(config, diffusionsVideo.get(video.id), video.title)}
      ${blocHistorique(config, archive?.parVideo?.get(video.id), buildTime)}
    </header>

    <div class="resume-bar" id="resume-bar" hidden>
      <span class="resume-text">Vous aviez commencé cette vidéo.</span>
      <button class="btn btn-primary btn-sm" id="resume-btn" type="button">Reprendre à <span id="resume-time">0:00</span></button>
      <button class="btn btn-sm" id="resume-restart" type="button">Reprendre au début</button>
    </div>

    <div class="player" data-video="${video.id}" data-title="${escapeHtml(video.title)}"${related[0] ? ` data-next-id="${escapeHtml(related[0].id)}" data-next-title="${escapeHtml(related[0].title)}" data-next-thumb="${escapeHtml(related[0].thumbnail || YT_THUMB(related[0].id))}"` : ''}>
      <img class="player-poster" ${attributsVignette(video.thumbnail || YT_THUMB(video.id))} alt="${escapeHtml(video.title)}" fetchpriority="high" width="1280" height="720">
      <button class="player-btn" type="button" aria-label="Lire la vidéo"></button>
      <noscript>
        <iframe src="https://www.youtube-nocookie.com/embed/${video.id}?rel=0&amp;modestbranding=1&amp;hl=fr"
                title="${escapeHtml(video.title)}" width="1280" height="720" loading="lazy"
                allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowfullscreen></iframe>
      </noscript>
    </div>

    <div class="share">
      <button class="btn btn-primary share-native" id="share-native" type="button" hidden
              data-title="${escapeHtml(video.title)}"
              data-url="${escapeHtml(`${config.siteUrl}/video/${video.id}/`)}">Partager</button>
      <span class="muted small share-label">Partager :</span>
      <a class="share-net" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(`${config.siteUrl}/video/${video.id}/`)}" target="_blank" rel="noopener">Facebook</a>
      <a class="share-net" href="https://x.com/intent/tweet?url=${encodeURIComponent(`${config.siteUrl}/video/${video.id}/`)}&text=${encodeURIComponent(video.title)}" target="_blank" rel="noopener">X</a>
      <a class="share-net" href="https://wa.me/?text=${encodeURIComponent(`${video.title} ${config.siteUrl}/video/${video.id}/`)}" target="_blank" rel="noopener">WhatsApp</a>
      <a class="share-net" href="https://t.me/share/url?url=${encodeURIComponent(`${config.siteUrl}/video/${video.id}/`)}&text=${encodeURIComponent(video.title)}" target="_blank" rel="noopener">Telegram</a>
      <a class="share-net" href="mailto:?subject=${encodeURIComponent(video.title)}&body=${encodeURIComponent(`${config.siteUrl}/video/${video.id}/`)}">E-mail</a>
      <button class="share-time" id="share-at-time" type="button" hidden>Copier le lien à cet instant</button>
      <a class="right" href="https://www.youtube.com/watch?v=${video.id}" target="_blank" rel="noopener">Voir sur YouTube ↗</a>
    </div>

    <!-- BOUTON LETTRE SOUS LA VIDEO (25/12/2026, accord de Michael ; action de
         croissance prevue le 11/01, avancee). Le formulaire existe deja plus
         bas, mais apres le resume, la description et « Qui est » : beaucoup de
         visiteurs ne descendent pas jusque-la. Ce bouton, juste sous le lecteur,
         y mene directement (#lettre). La lettre avait 15 abonnes le 21/12 pour
         un objectif de 100 au 31/03. -->
    ${config.newsletter?.formId ? `<p class="suivre-lettre">
      <span>Recevez chaque vendredi les nouvelles émissions par courriel.</span>
      <a class="btn btn-primary btn-sm" href="#lettre">Recevoir la lettre</a>
    </p>` : ''}

    ${config.social?.facebookPage ? `<p class="suivre-facebook small">Retrouvez aussi nos extraits sur Facebook : <a href="${escapeHtml(config.social.facebookPage)}" target="_blank" rel="noopener">suivre la Page Tandem TV</a></p>` : ''}

    <!-- APPEL AUX DONS, SUR CHAQUE PAGE VIDEO (01/10/2026, demande de Michael).
         Place juste sous le lecteur et la barre de partage : c'est la zone que
         le visiteur regarde apres avoir lance la video, et la seule qu'il voie
         a coup sur. Plus bas, il serait deja parti. -->
    <aside class="appel-don">
      <p><b>Cette émission existe grâce aux dons.</b> Tandem TV est une chaîne
        indépendante, produite en Israël et en français.</p>
      <a class="btn btn-don" href="/dons/">Faire un don</a>
    </aside>

    ${summary}
    ${sommaireQuestions}

    ${desc ? `<div class="prose article-body">${desc}</div>` : ''}

    ${quiEstBloc({ config, video, gens, presentateur })}

    ${sujet ? `
    <p class="renvoi-sujet">
      <span class="renvoi-sujet-mot">Pour aller plus loin</span>
      <a href="/${escapeHtml(sujet.slug)}/">${escapeHtml(sujet.titre)}</a>
    </p>` : ''}

    ${video.playlists?.length > 1 ? `<p class="tags">Aussi dans : ${video.playlists.slice(1).map((p) => `<a class="chip small" href="/emissions/${p.slug}/">${escapeHtml(p.title)}</a>`).join(' ')}</p>` : ''}
  </article>

  <!-- L'ordre de cette page a ete revu le 29 aout 2026, mesures a l'appui.
       Avant : lecteur, « Reagir », « Au sommaire », description, transcription,
       la lettre a 2 785 px sur 4 676, soit 60 % de la page.
       On demandait donc au visiteur de commenter AVANT de lui avoir montre quoi
       que ce soit, et l'action principale du site arrivait apres tout le reste.
       Maintenant : le contenu d'abord, puis la lettre, puis la transcription,
       et « Reagir » a la fin -- on ne demande rien a quelqu'un a qui on n'a
       encore rien donne. -->
  ${newsletterForm(config, { compact: true })}

  ${transcription ? `
  <section class="transcription" id="transcription">
    <div class="transcription-tete">
      <h2>Transcription de l'émission</h2>
      <p class="muted small">Transcription automatique de la bande son, non relue mot à mot.
        ${transcription.mots.toLocaleString('fr-FR')} mots${transcription.blocs[0]?.debut !== null ? ' — cliquez sur un horodatage pour lancer la vidéo à cet endroit' : ''}.</p>
      <!-- Une transcription de plusieurs milliers de mots ne se lit pas, elle
           se fouille : on cherche un nom, un mot, et on clique sur l'heure. -->
      <label class="transcription-chercher">
        <span class="muted small">Chercher dans la transcription</span>
        <input type="search" data-chercher-transcription autocomplete="off"
          placeholder="un nom, un mot…" aria-describedby="tr-compte-${escapeHtml(video.id)}">
      </label>
      <p class="muted small" id="tr-compte-${escapeHtml(video.id)}"
        data-compte-transcription role="status" aria-live="polite"></p>
    </div>
    <div class="transcription-corps" data-repliable>
      ${transcription.blocs.map((b) => `<p>${b.debut !== null
        ? `<a class="transcription-t" href="https://www.youtube.com/watch?v=${video.id}&amp;t=${Math.floor(b.debut)}s" data-seek="${Math.floor(b.debut)}">${escapeHtml(mmss(b.debut))}</a> ` : ''}${escapeHtml(b.texte)}</p>`).join('\n      ')}
    </div>
    <button class="btn transcription-plus" type="button" data-deplier>Afficher toute la transcription</button>
  </section>` : ''}

  <aside class="react">
    <h2 class="react-title">Réagir</h2>
    <p class="muted small">Les échanges se passent sur la chaîne : c'est là que la rédaction lit et répond.</p>
    <div class="react-actions">
      <a class="btn btn-yt" href="https://www.youtube.com/watch?v=${video.id}" target="_blank" rel="noopener">Commenter sur YouTube</a>
      <a class="btn" href="/contact/">Proposer un sujet ou un invité</a>
    </div>
  </aside>

  ${rubrique?.description ? `
  <aside class="rubrique-note">
    <h2>À propos de « ${escapeHtml(cat.title)} »</h2>
    <p>${escapeHtml(truncate(rubrique.description, 320))}</p>
    <p><a href="/emissions/${cat.slug}/">Tous les épisodes de cette rubrique <span aria-hidden="true">→</span></a></p>
  </aside>` : ''}

  ${related.length ? `
  <section class="row">
    <div class="row-head">
      <h2 class="row-title">${cat ? `Autres vidéos — ${escapeHtml(cat.title)}` : 'À voir aussi'}</h2>
      ${cat ? `<a class="row-more" href="/emissions/${cat.slug}/">Tout voir <span aria-hidden="true">→</span></a>` : ''}
    </div>
    ${grid(related, { showCategory: false })}
  </section>` : ''}
</div>`;

  return layout({
    config, categories, nav, buildTime,
    title: video.title,
    description: excerpt(video.description, 300) || video.title,
    canonical: `/video/${video.id}/`,
    image: video.thumbnail || YT_THUMB(video.id),
    titreGoogle: titreVideo(video.title, invites.filter((p) => !p.presente?.length).map((p) => p.nom)),
    ogType: 'video.other',
    bodyClass: 'page-video',
    content,
    jsonLd: [breadcrumbLd(config, [
      { name: 'Accueil', path: '/' },
      ...(video.playlists?.[0]
        ? [{ name: video.playlists[0].title, path: `/emissions/${video.playlists[0].slug}/` }]
        : []),
      { name: video.title, path: `/video/${video.id}/` },
    ]), {
      '@context': 'https://schema.org',
      '@type': 'VideoObject',
      name: video.title,
      description: excerpt(video.description, 900) || video.title,
      thumbnailUrl: [video.thumbnail || YT_THUMB(video.id)],
      uploadDate: video.publishedAt,
      duration: video.duration ? `PT${Math.floor(video.duration / 60)}M${video.duration % 60}S` : undefined,
      embedUrl: `https://www.youtube.com/embed/${video.id}`,
      url: `${config.siteUrl}/video/${video.id}/`,
      publisher: { '@type': 'Organization', name: config.siteName, url: config.siteUrl },
      // Schema.org prévoit un champ pour le texte intégral d'une vidéo : c'est
      // ce qui permet à Google de savoir que la page contient la parole même.
      ...(transcription ? { transcript: transcription.blocs.map((b) => b.texte).join('\n\n') } : {}),
      ...(presentateur ? {
        author: {
          '@type': 'Person',
          name: presentateur,
          url: `${config.siteUrl.replace(/\/$/, '')}/invites/${slugifyNom(presentateur)}/`,
        },
      } : {}),
      inLanguage: config.lang,
      isFamilyFriendly: true,
      ...(video.views ? {
        interactionStatistic: {
          '@type': 'InteractionCounter',
          interactionType: { '@type': 'WatchAction' },
          userInteractionCount: video.views,
        },
      } : {}),
      // « Moments clés » : Google peut afficher les chapitres directement
      // sous le résultat de recherche, avec un lien vers chaque séquence.
      ...(chapters.length ? {
        hasPart: chapters.map((ch, i) => ({
          '@type': 'Clip',
          name: ch.label,
          startOffset: ch.seconds,
          ...(chapters[i + 1] ? { endOffset: chapters[i + 1].seconds }
            : (video.duration ? { endOffset: video.duration } : {})),
          url: `${config.siteUrl}/video/${video.id}/?t=${ch.seconds}`,
        })),
      } : {}),
      // Meme chose a partir des questions relues, quand la description n'a pas
      // de chapitres. Les « Clip » decrivent des sequences de la video : c'est
      // la forme que Google attend, et elle ne pretend rien d'autre que ce
      // qu'elle dit -- une question posee a telle seconde.
      ...(questionsListe.length ? {
        hasPart: questionsListe.map((q, i) => ({
          '@type': 'Clip',
          name: q.q,
          startOffset: q.t,
          ...(questionsListe[i + 1] ? { endOffset: questionsListe[i + 1].t }
            : (video.duration ? { endOffset: video.duration } : {})),
          url: `${config.siteUrl}/video/${video.id}/?t=${q.t}`,
        })),
      } : {}),
    }],
  });
}


/**
 * Le bloc « recevoir les alertes », partout où on en a besoin.
 *
 * 10 DÉCEMBRE : IL N'EXISTAIT QU'À UN SEUL ENDROIT, ET C'ÉTAIT LE MAUVAIS.
 *
 * Le bouton vivait sur /suivre/, que presque personne n'ouvre. La page du
 * Flash Info — la plus visitée, et celle où les notifications ramènent les
 * gens — n'avait qu'un lien de texte, et il menait vers /installer/, c'est-à-dire
 * vers une troisième page encore. Dix-sept abonnés en plusieurs semaines pour
 * environ sept cents visites hebdomadaires : le chemin était trop long.
 *
 * Le marquage se fait par attributs (`data-push-zone`, `data-push-optin`) et
 * non par identifiant, parce qu'un identifiant est unique dans une page et
 * que ce bloc doit pouvoir paraître plusieurs fois. assets/app.js les
 * parcourt tous.
 *
 * LES LIBELLÉS VIENNENT D'ICI, pas du script : « Recevoir le Flash Info » sur
 * la page du Flash, « Recevoir les alertes » ailleurs. Une seule mécanique,
 * deux voix.
 *
 * LE BOUTON PART CACHÉ, et le script le montre seulement s'il peut servir.
 * Montrer un bouton qui ne marchera pas — iPhone hors écran d'accueil,
 * navigateur sans push, autorisation déjà refusée — vaut moins que
 * d'expliquer pourquoi.
 */
export function zoneAlertes({
  libelleOff = 'Recevoir les alertes',
  libelleOn = 'Ne plus recevoir les alertes',
  retour = 'cette page',
} = {}) {
  return `<div class="push-zone" data-push-zone>
      <button class="btn btn-primary" type="button" hidden data-push-optin
        data-libelle-off="${escapeHtml(libelleOff)}"
        data-libelle-on="${escapeHtml(libelleOn)}">${escapeHtml(libelleOff)}</button>
      <p class="push-status muted small" role="status" data-push-status></p>

      <details class="push-ios" hidden data-push-ios>
        <summary>Sur iPhone et iPad, une manipulation est nécessaire</summary>
        <p>Apple n'autorise pas les notifications depuis un onglet de navigateur. Il faut d'abord installer le site sur votre écran d'accueil — ce qui vous donne au passage une icône Tandem TV et une ouverture en plein écran, sans barre d'adresse :</p>
        <ol>
          <li>Touchez le bouton <strong>Partager</strong> en bas de l'écran (le carré avec une flèche vers le haut).</li>
          <li>Faites défiler et choisissez <strong>« Sur l'écran d'accueil »</strong>.</li>
          <li>Ouvrez Tandem TV depuis cette nouvelle icône — pas depuis Safari.</li>
          <li>Revenez sur ${escapeHtml(retour)} et touchez « ${escapeHtml(libelleOff)} ».</li>
        </ol>
      </details>
    </div>`;
}
export function followPage({ config, categories, nav, buildTime }) {
  const socials = SOCIAL_ORDER
    .filter(([key]) => key !== 'youtube')
    .map(([key, label]) => [config.social?.[key], label, key])
    .filter(([href]) => href);

  const content = `
<div class="wrap narrow">
  <nav class="breadcrumb"><a href="/">Accueil</a> <span>›</span> <span>Suivre</span></nav>

  <header class="page-head">
    <p class="kicker">Ne rien manquer</p>
    <h1>Suivre Tandem TV</h1>
    <p class="lede">Plusieurs façons de rester au courant de nos publications. Choisissez celle qui vous convient — elles fonctionnent toutes ensemble.</p>
  </header>

  ${config.newsletter?.formId ? `
  <section class="follow-card follow-card--first">
    ${newsletterForm(config, { compact: true })}
    <p class="muted small">Fonctionne partout, y compris sur iPhone · un envoi par semaine, le vendredi</p>
  </section>` : ''}

  <section class="follow-card">
    <h2>La chaîne YouTube</h2>
    <p>C'est là que tout est publié en premier. S'abonner à la chaîne vous place dans le fil d'accueil de YouTube et vous donne accès aux commentaires et aux directs.</p>
    <p class="muted small">Fonctionne partout · nécessite un compte Google</p>
    <a class="btn btn-yt" href="${escapeHtml(config.channelUrl)}" target="_blank" rel="noopener">S'abonner sur YouTube</a>
  </section>

  ${config.social?.facebookPage ? `
  <section class="follow-card" id="facebook">
    <h2>La Page Facebook</h2>
    <p>Des extraits courts de nos interviews et le Flash Info du soir, dans votre fil Facebook. Vous pouvez les commenter et les partager à vos proches.</p>
    <p class="muted small">Nécessite un compte Facebook</p>
    <a class="btn" href="${escapeHtml(config.social.facebookPage)}" target="_blank" rel="noopener">Suivre la Page Facebook</a>
  </section>` : ''}

  <section class="follow-card" id="alertes">
    <h2>Les alertes du navigateur</h2>
    <p>Une notification sur votre appareil dès la mise en ligne d'une vidéo, même quand vous n'êtes pas sur le site. Aucun compte, aucune adresse e-mail à donner, et vous pouvez vous désabonner d'un clic.</p>
    <p class="muted small">Fonctionne sur Android, Windows et Mac · sur iPhone, voir ci-dessous</p>

    ${zoneAlertes()}
  </section>

  <section class="follow-card">
    <h2>L'application</h2>
    <p>Tandem TV s'installe sur votre écran d'accueil sans passer par aucun magasin : une icône, l'ouverture en plein écran, et — sur iPhone — la seule façon de recevoir les alertes.</p>
    <a class="btn" href="/installer/">Comment l'installer</a>
  </section>

  <section class="follow-card">
    <h2>Le flux RSS</h2>
    <p>Pour ceux qui utilisent un lecteur de flux — Feedly, NetNewsWire, Thunderbird et les autres. Toutes les publications y arrivent automatiquement, sans intermédiaire et sans que personne ne sache ce que vous lisez.</p>
    <p class="muted small">Fonctionne partout · nécessite une application de lecture</p>
    <a class="btn" href="/rss.xml">Ouvrir le flux</a>
    <p class="muted small">Il existe aussi <strong>un flux par rubrique</strong> : le lien se trouve en haut de chaque page d'émission ou de thème. Pratique pour ne suivre qu'un rendez-vous précis.</p>
  </section>

  ${socials.length ? `
  <section class="follow-card">
    <h2>Les réseaux sociaux</h2>
    <p>Nos comptes officiels, où l'on relaie les publications et où l'on échange avec vous.</p>
    <ul class="social social-inline">
      ${socials.map(([href, label, key]) => `<li><a href="${escapeHtml(href)}" target="_blank" rel="noopener">${socialIcon(key)}<span>${escapeHtml(label)}</span></a></li>`).join('')}
    </ul>
  </section>` : ''}
</div>`;

  return layout({
    config, categories, nav, buildTime,
    title: 'Suivre Tandem TV',
    description: "Toutes les façons de suivre Tandem TV : chaîne YouTube, alertes du navigateur, flux RSS et réseaux sociaux.",
    canonical: '/suivre/',
    bodyClass: 'page-follow',
    content,
  });
}

/**
 * Page d'arrivée après inscription à la lettre. Kit affiche sinon sa propre
 * page, en anglais : autant accueillir le nouvel abonné chez nous, en français,
 * et lui proposer immédiatement quelque chose à regarder.
 */
export function thanksPage({ config, categories, nav, latest = [], buildTime }) {
  const content = `
<div class="wrap narrow">
  <header class="page-head center">
    <p class="kicker">Inscription enregistrée</p>
    <h1>Merci, vous êtes des nôtres</h1>
    <p class="lede">Vous recevrez un message à chaque nouvelle vidéo — rien d'autre. Pour vous désinscrire, un lien est présent au bas de chaque envoi.</p>
    <p><a class="btn btn-primary" href="/">Voir les dernières vidéos</a> <a class="btn" href="${escapeHtml(config.channelUrl)}" target="_blank" rel="noopener">S'abonner sur YouTube</a>${config.social?.facebookPage ? ` <a class="btn" href="${escapeHtml(config.social.facebookPage)}" target="_blank" rel="noopener">Suivre la Page Facebook</a>` : ''}</p>
  </header>

  ${config.tv?.enabled && config.tv?.channelNumber ? `
  <p class="center muted">Retrouvez aussi Tandem TV à la télévision, sur le <strong>canal ${escapeHtml(config.tv.channelNumber)}${config.tv.operator ? ` du bouquet ${escapeHtml(config.tv.operator)}` : ''}</strong>.</p>` : ''}
</div>

${latest.length ? `<div class="wrap">
  <section class="row">
    <div class="row-head"><h2 class="row-title">En attendant, les dernières publications</h2></div>
    ${grid(latest)}
  </section>
</div>` : ''}`;

  return layout({
    config, categories, nav, buildTime,
    title: 'Merci',
    description: `Votre inscription à la lettre d'information de ${config.siteName} est enregistrée.`,
    canonical: '/merci/',
    robots: 'noindex, follow',
    bodyClass: 'page-merci',
    content,
  });
}

/**
 * Page « Installer l'application ». Le site est déjà une application installable
 * (manifeste + agent de service) ; il manquait seulement de le dire. Les trois
 * marches à suivre sont affichées côte à côte, et le script met en avant celle
 * qui correspond à l'appareil du visiteur.
 */
export function installPage({ config, categories, nav, buildTime }) {
  const content = `
<div class="wrap narrow">
  <nav class="breadcrumb"><a href="/">Accueil</a> <span>›</span> <span>Installer</span></nav>

  <header class="page-head">
    <p class="kicker">Sur votre écran d'accueil</p>
    <h1>Installer Tandem TV</h1>
    <p class="lede">Tandem TV s'installe comme une application, sans passer par aucun magasin : une icône sur votre écran d'accueil, l'ouverture en plein écran, et rien à mettre à jour — c'est toujours la dernière version.</p>
    <p id="install-cta" hidden><button class="btn btn-primary" type="button" id="install-now">Installer maintenant</button></p>
    <p class="install-done" id="install-done" hidden>✓ Vous utilisez déjà Tandem TV en application. Rien à faire.</p>
  </header>

  <section class="follow-card" id="how-android">
    <h2>Sur Android</h2>
    <ol>
      <li>Ouvrez <strong>tandemtv.net</strong> dans Chrome.</li>
      <li>Touchez le menu <strong>⋮</strong> en haut à droite.</li>
      <li>Choisissez <strong>Ajouter à l'écran d'accueil</strong> (ou <strong>Installer l'application</strong>).</li>
    </ol>
    <p class="muted small">Les notifications de nouvelles vidéos fonctionnent ensuite comme dans n'importe quelle application.</p>
  </section>

  <section class="follow-card" id="how-ios">
    <h2>Sur iPhone et iPad</h2>
    <ol>
      <li>Ouvrez <strong>tandemtv.net</strong> dans <strong>Safari</strong> — cette manipulation n'existe pas dans Chrome sur iPhone.</li>
      <li>Touchez le bouton <strong>Partager</strong> (le carré avec une flèche vers le haut, en bas de l'écran).</li>
      <li>Faites défiler et choisissez <strong>Sur l'écran d'accueil</strong>, puis <strong>Ajouter</strong>.</li>
    </ol>
    <p class="muted small">Sur iPhone, c'est aussi la <strong>seule façon</strong> de recevoir les alertes des nouvelles vidéos : Apple les interdit depuis un simple onglet. Une fois l'icône installée, ouvrez-la et rendez-vous sur <a href="/suivre/">Suivre Tandem TV</a> pour les activer.</p>
  </section>

  <section class="follow-card" id="how-desktop">
    <h2>Sur ordinateur</h2>
    <ol>
      <li>Ouvrez <strong>tandemtv.net</strong> dans Chrome ou Edge.</li>
      <li>Cliquez sur l'icône d'installation à droite de la barre d'adresse (un écran avec une flèche).</li>
      <li>Confirmez : Tandem TV s'ouvre alors dans sa propre fenêtre.</li>
    </ol>
    <p class="muted small">Sur Safari (Mac) : menu <strong>Fichier</strong> → <strong>Ajouter au Dock</strong>.</p>
  </section>

  <section class="follow-card">
    <h2>Faut-il installer quoi que ce soit ?</h2>
    <p>Non. Il n'y a rien à télécharger dans un magasin d'applications, aucun compte à créer, et l'espace occupé sur votre appareil est négligeable. Le site reste évidemment accessible normalement dans votre navigateur — l'installation ne fait qu'ajouter un raccourci et le plein écran.</p>
  </section>
</div>`;

  return layout({
    config, categories, nav, buildTime,
    title: "Installer l'application",
    description: `Installer ${config.siteName} sur l'écran d'accueil d'un iPhone, d'un téléphone Android ou d'un ordinateur, sans passer par un magasin d'applications.`,
    canonical: '/installer/',
    bodyClass: 'page-installer',
    content,
  });
}

/**
 * Illustration d'une personne.
 *
 * Trois sources, dans cet ordre :
 *
 *   1. `vignette` — l'identifiant d'une vidéo choisie à la main. C'est le
 *      dernier mot : Michael a parfois une préférence que rien ne peut deviner
 *      (« la photo avec Hersh Goldberg », « le Rosh Hashana »).
 *   2. `photo` — un portrait déposé dans assets/visages/.
 *   3. À défaut, la vidéo la plus récente — mais JAMAIS un format court.
 *
 * Ce dernier point est la correction du 9 août 2026. Un Short dure moins de
 * deux minutes, il est filmé à la verticale, et sa miniature recadrée en 16/9
 * donne un visage coupé. Or les Shorts sont les publications les plus
 * récentes : ils gagnaient systématiquement. Une dizaine de fiches d'invités
 * en étaient défigurées — Torreton, Enthoven, Sophia Aram, Nora Bussigny…
 */
const DUREE_MINIMALE_VIGNETTE = 120;

function photoDe(personne) {
  const impose = personne.fiche?.vignette;
  if (impose) return YT_THUMB(impose);
  if (personne.fiche?.photo) return personne.fiche.photo;
  const v = personne.videos.find((x) => !x.isShort && (x.duration || 0) >= DUREE_MINIMALE_VIGNETTE)
    || personne.videos[0];
  return v ? (v.thumbnail || YT_THUMB(v.id)) : '/assets/logo.png';
}

/**
 * Fiche d'une personne : ce qu'elle a dit sur Tandem TV, et quand.
 *
 * Principe de prudence : la page n'affirme rien sur la personne qui ne soit
 * déductible du catalogue. Une fonction ou un texte de présentation ne
 * s'affichent que s'ils ont été écrits à la main dans data/personnes.json.
 */
const sansAccent = (s) => (s || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/**
 * Les mots du nom sur lesquels on accepte de reconnaitre une personne.
 *
 * On ecarte les mots de moins de quatre lettres -- les particules, « ben »,
 * « de », « el » -- qui declencheraient des correspondances au hasard. Mais un
 * nom entierement compose de mots courts existe : « Lev Tov ». Le refuser
 * reviendrait a vider sa fiche parce que son nom est court. Dans ce cas on
 * redescend a trois lettres plutot que de ne rien reconnaitre.
 */
function motsDuNom(nom) {
  const tous = sansAccent(nom).split(/[^a-z0-9]+/).filter(Boolean);
  const longs = tous.filter((m) => m.length >= 4);
  return longs.length ? longs : tous.filter((m) => m.length >= 3);
}

/** Cet extrait parle-t-il de cette personne ? Le titre compte autant que le texte. */
function extraitParleDe(nom, video, texte) {
  const mots = motsDuNom(nom);
  // Nom dont on ne tire aucun mot exploitable : on garde l'extrait. Ne pas
  // savoir reconnaitre un nom n'est pas une raison de retirer du contenu.
  if (!mots.length) return true;
  const champ = sansAccent(`${video?.title || ''} ${texte}`);
  return mots.some((m) => champ.includes(m));
}

/**
 * Titre Google d'une vidéo : le nom de l'invité passe devant quand il serait coupé.
 *
 * Search Console, 90 jours au 27/12/2026 : hors du nom de la chaîne, on arrive
 * presque uniquement en cherchant une PERSONNE. Or les titres YouTube la citent
 * en dernier (« … | Chantal Viotte-Rabinovitch »), là où Google coupe, vers 60
 * caractères. On ne réécrit rien : mêmes mots, seul le nom change de place, et
 * seulement si le titre est trop long. Titre YouTube, H1 et partages intacts.
 * Les présentateurs et chroniqueurs sont laissés de côté : leur fiche répond
 * déjà à leur nom, et vingt vidéos ne doivent pas lui faire concurrence.
 */
export function titreVideo(titre, noms) {
  const MAX = 60;
  if (!titre || titre.length <= MAX) return null;
  // Découpage aux séparateurs, gardés pour rendre le sujet tel qu'il est écrit.
  const morceaux = titre.split(/(\s+[|/–—-]\s+)/);
  const simple = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/^dr /, '');
  // Le nom doit être un morceau à lui seul : « avec X et Y » ou « Les Experts
  // avec X » ne se déplacent pas sans abîmer la phrase.
  for (let k = 2; k < morceaux.length; k += 2) {
    const nom = noms.find((n) => simple(n) === simple(morceaux[k]));
    if (!nom) continue;
    const avant = morceaux.slice(0, k - 1).join('');
    // Déjà entièrement visible avant la coupure : rien à gagner.
    if ((avant + morceaux[k - 1] + morceaux[k]).trim().length <= MAX) return null;
    return `${nom} | ${avant.trim()}`;
  }
  return null;
}

/**
 * Titre Google d'une fiche : le nom, puis ce qu'est la personne.
 *
 * On cherche ces gens par leur nom, suivi de « wikipedia » ou « biographie » :
 * le nom seul ne disait pas que la page repond. La fonction est celle, relue, de
 * data/personnes.json. Trop longue, elle est coupee a une virgule ; si rien ne
 * tient en 60 caracteres, elle reste entiere et Google coupe la fin. Les mentions
 * qui ne sont pas des fonctions (« Installe a... », « Victime... ») sont ecartees.
 */
export function titreFiche(nom, role, site) {
  if (!role || /^(Installée? à|Victime)/.test(role)) return null;
  const MAX = 60;
  const morceaux = role.split(', ');
  let titre = `${nom} — ${role}`;
  for (let i = morceaux.length; i > 0 && titre.length > MAX; i -= 1) {
    const court = `${nom} — ${morceaux.slice(0, i).join(', ')}`;
    if (court.length <= MAX) titre = court;
  }
  const suffixe = ` | ${site}`;
  return titre.length + suffixe.length <= MAX ? titre + suffixe : titre;
}

export function personPage({ config, categories, nav, personne, buildTime }) {
  const n = personne.videos.length;
  const dates = personne.videos.map((v) => v.publishedAt).filter(Boolean).sort();
  const annee = (d) => (d ? new Date(d).getFullYear() : null);
  const de = annee(dates[0]);
  const a = annee(dates[dates.length - 1]);
  const periode = de && a ? (de === a ? `en ${de}` : `entre ${de} et ${a}`) : '';

  const resume = personne.presente.length
    ? `${escapeHtml(personne.nom)} présente ${personne.presente.length > 1 ? 'les émissions' : "l'émission"} ${personne.presente.map((t) => escapeHtml(t)).join(', ')} sur ${escapeHtml(config.siteName)}.`
    : `${escapeHtml(personne.nom)} a pris la parole${n > 1 ? ' à ' + n + ' reprises' : ''} sur ${escapeHtml(config.siteName)}${periode ? ` ${periode}` : ''}.`;

  // « Qui est … ? » — la question que les gens posent réellement.
  //
  // Search Console, 18 août 2026 : les requêtes les plus fortes du site sont
  // biographiques. « stephan zeev goldin origine parents » pèse à elle seule
  // 897 impressions, « samuel madar wikipédia » 603, « maxime loth » 700. Les
  // gens cherchent QUI sont ces personnes. La fiche leur répondait par une
  // grille de vignettes, sans une ligne de texte : d'où une visibilité réelle
  // et un taux de clic de 1,6 %.
  //
  // Michael ne peut pas écrire cinquante biographies, et les inventer serait
  // une faute — ce sont des personnes réelles. Mais la matière existe déjà :
  // les descriptions que la chaîne rédige pour YouTube présentent l'invité,
  // son parcours et son propos. On les remonte ici, débarrassées de leur
  // habillage promotionnel par excerpt(), et chacune reste rattachée à la
  // vidéo dont elle provient. Rien n'est inventé, rien n'est emprunté à un
  // tiers : chaque phrase vient d'un programme de la chaîne, et le lecteur
  // peut aller le vérifier d'un clic.
  //
  // Le seuil de 120 signes écarte les descriptions vides ou réduites à un
  // titre : mieux vaut trois extraits qui disent quelque chose que six dont la
  // moitié ne dit rien.
  //
  // Ajout du 29 aout 2026 : un extrait n'a le droit de figurer sous
  // « Qui est X ? » que s'il parle de X.
  //
  // Le defaut, signale par Michael sur la fiche de Rony Akrich : la premiere
  // chose qu'on lisait sous « Qui est Rony Akrich ? » etait le resume d'une
  // conference de Cafe Daat donnee par Yola Reitman, ancienne agente du
  // Mossad. Un texte juste, sur une video qui est bien de lui -- il produit et
  // organise ces conferences, meme s'il ne les presente pas --, mais qui ne
  // parle pas de lui. Le lecteur venu chercher qui est Rony Akrich apprenait
  // qui est Yola Reitman.
  //
  // Ce n'etait pas propre a cette fiche. Mesure du 29 aout sur les 167 fiches
  // en ligne : 329 extraits affiches sous « Qui est ... ? », dont 19 ne
  // nomment la personne ni dans le titre de la video ni dans le texte. Chaque
  // fois, le titre nomme quelqu'un d'AUTRE : « Nora Bussigny » sur la fiche
  // d'Emmanuel Razavi, « Philippe Val » sur celle de Celine Pina, « Sarah
  // Fainberg » sur celle du Rav Saadia Morali, « Andre Darmon » sur celle de
  // William Zerbib.
  //
  // La regle retient le titre AUTANT que le texte : « Bat Ye'or : La
  // dhimmitude dans le monde arabe » ne repete pas son nom dans la
  // description, mais le titre le porte -- la video parle bien d'elle. Ne
  // regarder que le texte aurait retire 44 extraits au lieu de 19, dont des
  // bons.
  //
  // Aucune video ne disparait : celles dont l'extrait est ecarte restent
  // affichees dans la grille « Ses autres passages » juste en dessous. On
  // change l'endroit ou le texte apparait, pas le catalogue.
  //
  // Effet mesure : 310 extraits sur 329 conserves (94 %), 15 fiches touchees,
  // aucune fiche ne perd la totalite de son bloc.
  const propos = personne.videos
    .map((v) => ({ v, texte: extraitPresentation(v) }))
    .filter((x) => x.texte && extraitParleDe(personne.nom, x.v, x.texte))
    .slice(0, 5);

  // Une seule fois chaque vidéo, et toujours cliquable.
  //
  // Michael, 19 août 2026 : « il y a de la redondance dans ces nouvelles
  // fiches, et il faut aérer avec les vignettes cliquables ». C'était exact :
  // les mêmes vidéos étaient racontées en texte dans « Qui est… », puis
  // reprises en vignettes dans « Ses passages » — deux fois la même chose, et
  // le texte n'était pas cliquable. Sur une fiche à deux vidéos, la page se
  // répétait entièrement.
  //
  // Les extraits portent donc leur vignette, le bloc entier est un lien, et la
  // grille du bas ne montre plus que ce qui n'a pas déjà été détaillé.
  const detaillees = new Set(propos.map(({ v }) => v.id));
  const reste = personne.videos.filter((v) => !detaillees.has(v.id));

  const blocPropos = propos.length ? `
  <section class="personne-propos">
    <h2>Qui est ${escapeHtml(personne.nom)} ?</h2>
    ${propos.map(({ v, texte }) => `
    <a class="propos" href="/video/${escapeHtml(v.id)}/">
      <span class="propos-vignette"><img src="${escapeHtml(vignette(v))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" width="480" height="270">${v.duration ? `<span class="propos-duree">${formatDuration(v.duration)}</span>` : ''}</span>
      <span class="propos-corps">
        <span class="propos-titre">${escapeHtml(v.title)}</span>
        ${v.publishedAt ? `<span class="propos-date">${escapeHtml(formatDate(v.publishedAt))}</span>` : ''}
        <span class="propos-texte">${escapeHtml(texte)}</span>
      </span>
    </a>`).join('')}
  </section>` : '';

  const content = `
<div class="wrap">
  <nav class="breadcrumb"><a href="/">Accueil</a> <span>›</span> <a href="/invites/">Invités et intervenants</a> <span>›</span> <span>${escapeHtml(personne.nom)}</span></nav>

  <header class="page-head personne-tete">
    <div class="personne-portrait">
      <img src="${escapeHtml(photoDe(personne))}" alt="" loading="eager" decoding="async" referrerpolicy="no-referrer" width="480" height="270">
    </div>
    <div class="personne-intro">
    <p class="kicker">${personne.presente.length ? 'Présentateur' : 'Invité'}</p>
    <h1>${escapeHtml(personne.nom)}</h1>
    ${(personne.fiche?.role || personne.identite) ? `<p class="lede">${escapeHtml(personne.fiche?.role || personne.identite)}</p>` : ''}
    <p class="muted">${resume}</p>
    ${personne.fiche?.texte ? `<div class="personne-texte">${descriptionToHtml(personne.fiche.texte)}</div>` : ''}
    ${personne.rubriques.length ? `<p class="muted small">Rubriques : ${personne.rubriques.map((t) => escapeHtml(t)).join(' · ')}</p>` : ''}
    </div>
  </header>

  ${blocPropos}

  ${reste.length ? `<section class="row">
    <div class="row-head"><h2 class="row-title">${propos.length
      ? `Ses ${reste.length} autre${reste.length > 1 ? 's' : ''} passage${reste.length > 1 ? 's' : ''}`
      : (n > 1 ? `Ses ${n} passages` : 'Son passage')} sur ${escapeHtml(config.siteName)}</h2></div>
    ${grid(reste)}
  </section>` : ''}
</div>`;

  return layout({
    config, categories, nav, buildTime,
    title: personne.nom,
    titreGoogle: titreFiche(personne.nom, personne.fiche?.role || personne.identite, config.siteName),
    description: `${personne.nom}${personne.fiche?.role || personne.identite ? ` — ${personne.fiche?.role || personne.identite}` : ''}. ${n} vidéo${n > 1 ? 's' : ''} sur ${config.siteName}${periode ? `, ${periode}` : ''}.`.trim(),
    canonical: `/invites/${personne.slug}/`,
    image: personne.videos[0]?.thumbnail,
    bodyClass: 'page-personne',
    content,
    jsonLd: [
      breadcrumbLd(config, [
        { name: 'Accueil', path: '/' },
        { name: 'Invités et intervenants', path: '/invites/' },
        { name: personne.nom, path: `/invites/${personne.slug}/` },
      ]),
      {
        '@context': 'https://schema.org',
        '@type': 'ProfilePage',
        mainEntity: {
          '@type': 'Person',
          name: personne.nom,
          url: `${config.siteUrl.replace(/\/$/, '')}/invites/${personne.slug}/`,
          ...((personne.fiche?.role || personne.identite) ? { jobTitle: personne.fiche?.role || personne.identite } : {}),
          ...(personne.presente.length
            ? { worksFor: { '@type': 'Organization', name: config.siteName, url: config.siteUrl } }
            : {}),
        },
      },
      // Liste des passages, en simples entrées de liste et non en « VideoObject ».
      // Une vidéo n'a qu'une fiche technique légitime : celle de sa propre page,
      // complète (vignette, lecteur, durée). En répéter une version tronquée ici
      // faisait remonter deux avertissements de Google — vignette manquante,
      // adresse de lecture manquante — sans rien lui apprendre de plus.
      {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: `Passages de ${personne.nom} sur ${config.siteName}`,
        numberOfItems: personne.videos.length,
        itemListElement: personne.videos.slice(0, 50).map((v, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          url: `${config.siteUrl.replace(/\/$/, '')}/video/${v.id}/`,
          name: v.title,
        })),
      },
    ],
  });
}

/** Index alphabétique des personnes reçues ou présentes à l'antenne. */
export function personIndexPage({ config, categories, nav, personnes, buildTime }) {
  const tries = [...personnes].sort((x, y) => x.nom.localeCompare(y.nom, 'fr'));

  const content = `
<div class="wrap">
  <nav class="breadcrumb"><a href="/">Accueil</a> <span>›</span> <span>Invités et intervenants</span></nav>

  <header class="page-head">
    <p class="kicker">Les visages de la chaîne</p>
    <h1>Invités et intervenants</h1>
    <!-- La phrase disait « les personnes que l'on retrouve LE PLUS SOUVENT a
         l'antenne ». Compte le 29 aout 2026 : sur les 165 fiches, 93 ne
         contiennent qu'une seule video -- 56 %. La page promettait des
         habitues et livrait, une fois sur deux, un passage unique. Elle dit
         maintenant ce qu'elle contient reellement : tous ceux qui sont passes,
         de l'invite d'un soir au chroniqueur hebdomadaire. -->
    <p class="lede">Toutes les personnes passées à l'antenne de ${escapeHtml(config.siteName)} : présentateurs, chroniqueurs et invités d'un soir. Chaque fiche rassemble leurs passages.</p>
  </header>

  <ul class="personnes-liste">
    ${tries.map((p) => `<li><a class="personne-carte" href="/invites/${p.slug}/">
      <span class="personne-photo"><img src="${escapeHtml(photoDe(p))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" width="480" height="270"></span>
      <span class="personne-nom">${escapeHtml(p.nom)}</span>
      ${(p.fiche?.role || p.identite) ? `<span class="personne-role">${escapeHtml(p.fiche?.role || p.identite)}</span>` : ''}
      <span class="muted small">${p.videos.length} vidéo${p.videos.length > 1 ? 's' : ''}</span>
    </a></li>`).join('')}
  </ul>
</div>`;

  return layout({
    config, categories, nav, buildTime,
    title: 'Invités et intervenants',
    description: `Toutes les personnes reçues ou présentes à l'antenne de ${config.siteName} : présentateurs, invités, spécialistes. Une fiche par personne, avec l'ensemble de ses passages.`,
    canonical: '/invites/',
    bodyClass: 'page-invites',
    content,
    jsonLd: [
      breadcrumbLd(config, [
        { name: 'Accueil', path: '/' },
        { name: 'Invités et intervenants', path: '/invites/' },
      ]),
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        url: `${config.siteUrl.replace(/\/$/, '')}/invites/`,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: tries.length,
          itemListElement: tries.map((p, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            url: `${config.siteUrl.replace(/\/$/, '')}/invites/${p.slug}/`,
            name: p.nom,
          })),
        },
      },
    ],
  });
}

/**
 * Page « Communiquer sur Tandem TV » — la rubrique Sponsoring.
 *
 * 23/09/2026. Validee par Michael, elle prend la place de l'ancienne page
 * /sponsoring/. Elle dit d'abord POURQUOI communiquer ici — la television, le
 * public franco-israelien, une cible qu'on n'atteint pas par hasard — et ne
 * propose les formules qu'ensuite. Elle ne parle jamais de telespectateurs :
 * l'audience du bouquet n'est mesuree par personne, et un chiffre
 * invérifiable ne vaut rien. Elle parle de diffusions, et celles-la se
 * comptent.
 *
 * Le formulaire est natif : rien n'est charge depuis un tiers, le visiteur ne
 * quitte jamais la page. Il recapitule chaque ligne AVEC SON PRIX et affiche
 * les totaux ; il n'existe pas de « a partir de » ni de remise a discuter,
 * parce qu'un tarif qu'on laisse deviner est un tarif qu'on va marchander.
 * Le meme detail part en texte dans le courriel, champ « _resume ».
 *
 * PAGE AUTONOME : elle n'emprunte pas layout(). Sa mise en page lui est propre
 * — heros, barre de sommaire collante, cartes a cocher — et son style vit dans
 * assets/annonceurs.css, hors de la feuille du site. Aucune de ses regles ne
 * peut donc deborder sur les 1 100 autres pages, ni l'inverse. Le prix de ce
 * choix : l'en-tete et le pied du site ne s'y trouvent pas, remplaces par un
 * retour « Tandem TV » dans la barre de sommaire et un pied court.
 */
/**
 * LE QUATRIEME PILIER DE LA PAGE ANNONCEURS : « d'autres medias nous citent ».
 *
 * Tous les chiffres viennent du registre du rayonnement (ray.dossier), jamais
 * d'un texte ecrit a la main. La raison est la meme que pour la revue de
 * presse : le jour ou une cinquieme citation arrive, un chiffre ecrit en dur
 * ment par defaut ; le jour ou une entree est infirmee, il ment dans l'autre
 * sens. Ici, la page se recalcule a chaque construction du site.
 *
 * Registre absent ou vide : la fonction rend une chaine VIDE, et la page perd
 * simplement son quatrieme pilier. Elle n'affiche jamais « 0 media nous
 * cite » -- une mesure indisponible n'est pas un zero (R-11), et sur une page
 * commerciale un zero serait en plus un contresens.
 *
 * Aucun chiffre d'audience ici : le registre n'en porte pas, et cette page
 * s'interdit deja par principe de parler de telespectateurs.
 */
function pilierRayonnement(d = null) {
  if (!d || !d.total || !d.nombre_medias) return '';

  const s = (n) => (n > 1 ? 's' : '');
  // Les quatre premiers medias, dans l'ordre que ray.dossier a deja etabli :
  // les citations journalistiques d'abord. Un nom connu vaut mieux qu'une
  // liste exhaustive sur une page de vente, et la liste complete est a un
  // clic.
  const vitrine = d.medias.slice(0, 4);

  const depuis = d.premiere_annee
    ? ` depuis ${escapeHtml(String(d.premiere_annee))}`
    : '';
  const citations = d.citations
    ? `, dont <strong>${d.citations} citation${s(d.citations)} par des journalistes</strong> `
      + 'qui ont utilisé nos entretiens dans leurs propres enquêtes'
    : '';

  return `
    <div class="pilier">
      <div class="n">4</div>
      <div>
        <h3>Un média que d'autres médias citent</h3>
        <p>Nos entretiens ne restent pas sur notre antenne&nbsp;: <strong>${d.total} publication${s(d.total)}</strong>
          de <strong>${d.nombre_medias} média${s(d.nombre_medias)} différent${s(d.nombre_medias)}</strong>
          dans <strong>${d.pays.length} pays</strong> ont repris ou cité Tandem TV${depuis}${citations}.</p>
        <p>Chaque référence est vérifiée à sa source, datée et reliée à la publication d'origine&nbsp;:
          <a href="/dans-les-medias/">voir la liste complète</a>. Une reprise atteste que nos émissions
          circulent&nbsp;; elle ne vaut pas approbation de notre ligne éditoriale par le média cité.</p>
      </div>
      <ul class="points">
${vitrine.map((m) => `        <li><b>${escapeHtml(m.media)}</b><span>${
  escapeHtml(m.exemple && m.exemple.titre ? m.exemple.titre : '')}</span></li>`).join('\n')}
      </ul>
    </div>`;
}

export function annonceursPage({ config, rayonnement = null }) {
  const racine = config.siteUrl.replace(/\/$/, '');
  const url = `${racine}/sponsoring/`;
  const image = `${racine}/assets/salon-tandem-tv.jpg`;
  const titre = 'Communiquer sur Tandem TV';
  const description = 'Parrainage d’émission, spot publicitaire ou reportage sur Tandem TV, '
    + 'la chaîne francophone d’Israël — canal 14 du bouquet Annatel. Les formules et les prix.';
  const vCss = config.empreintes?.annonceursCss ? `?v=${config.empreintes.annonceursCss}` : '';
  const vJs = config.empreintes?.annonceursJs ? `?v=${config.empreintes.annonceursJs}` : '';
  // Les memes mesures d'audience que le reste du site : sans elles, cette page
  // serait la seule a ne rien remonter, et c'est justement celle qu'on veut
  // savoir lue.
  const analytics = [
    config.analytics?.cloudflareToken
      ? `<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${escapeHtml(config.analytics.cloudflareToken)}"}'></script>`
      : '',
    config.analytics?.plausibleDomain
      ? `<script defer data-domain="${escapeHtml(config.analytics.plausibleDomain)}" src="https://plausible.io/js/script.js"></script>`
      : '',
    config.analytics?.gaMeasurementId
      ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${escapeHtml(config.analytics.gaMeasurementId)}"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${escapeHtml(config.analytics.gaMeasurementId)}');</script>`
      : '',
  ].join('');

  const donnees = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: titre,
    description,
    url,
    inLanguage: 'fr',
    isPartOf: { '@type': 'WebSite', name: config.siteName, url: racine },
    publisher: { '@type': 'Organization', name: config.siteName, url: racine },
  };

  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(titre)} | ${escapeHtml(config.siteName)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${escapeHtml(url)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${escapeHtml(config.siteName)}">
<meta property="og:title" content="${escapeHtml(titre)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(url)}">
<meta property="og:image" content="${escapeHtml(image)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.png" type="image/png">
<link rel="apple-touch-icon" href="/favicon.png">
<link rel="stylesheet" href="/assets/annonceurs.css${vCss}">
${config.googleSiteVerification ? `<meta name="google-site-verification" content="${escapeHtml(config.googleSiteVerification)}">` : ''}
<script type="application/ld+json">${ld(donnees)}</script>
${analytics}
</head>
<body class="page-annonceurs">
<header class="hero">
  <div class="wrap">
    <div class="grille">
      <div>
        <p class="kicker">Communiquer sur Tandem TV</p>
        <h1>Faites connaître votre activité à la télévision, en français, en Israël</h1>
        <p class="lede">Entreprise, commerce ou profession libérale&nbsp;: Tandem TV, canal&nbsp;14 du bouquet Annatel,
          vous fait connaître largement auprès des francophones d'Israël.</p>
        <div class="boutons">
          <a class="cta" href="#demande">Je suis intéressé</a>
          <a class="cta ghost" href="#offres">Voir les offres</a>
        </div>
      </div>
      <div class="illu photo"><img src="/assets/salon-tandem-tv.jpg" alt="Un salon ; sur l'écran mural : « Faites votre publicité sur Tandem TV »" width="1600" height="1000"></div>
    </div>
  </div>
</header>

<nav class="sommaire" aria-label="Sommaire">
  <div class="wrap">
    <a class="retour" href="/" aria-label="Retour à l'accueil de Tandem TV">Tandem&nbsp;TV</a>
    <a href="#pour-qui">Pour qui</a>
    <a href="#pourquoi">Pourquoi Tandem TV</a>
    <a href="#offres">Nos offres</a>
    <a href="#comment">Comment ça se passe</a>
    <a class="ecrire" href="#demande">Je suis intéressé</a>
  </div>
</nav>

<section id="pour-qui">
  <div class="wrap">
    <p class="num"><b>1</b> Pour qui</p>
    <h2>Toute activité qui s'adresse aux francophones d'Israël</h2>
    <p class="intro">Il n'est pas nécessaire d'être une grande marque pour passer à la télévision.
      Ce qui compte, c'est d'avoir quelque chose à proposer à ce public-là.</p>

    <div class="pourqui">
      <div class="profil">
        <div class="ic" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/></svg></div>
        <h3>Entreprises et marques</h3>
        <p>Lancer un produit, installer un nom, accompagner une implantation en Israël.</p>
        <div class="ex"><span>Immobilier</span><span>Banque, assurance</span><span>Automobile</span><span>Équipement</span></div>
      </div>
      <div class="profil">
        <div class="ic" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v11h16V9"/><path d="M3 9h18"/><path d="M10 20v-6h4v6"/></svg></div>
        <h3>Commerces et services</h3>
        <p>Devenir l'adresse que l'on recommande dans sa ville, et au-delà.</p>
        <div class="ex"><span>Agences</span><span>Boutiques</span><span>Restaurants</span><span>Écoles, formation</span></div>
      </div>
      <div class="profil">
        <div class="ic" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/><path d="M3 13h18"/></svg></div>
        <h3>Professions libérales</h3>
        <p>Être le professionnel francophone que l'on appelle, plutôt qu'un nom parmi d'autres.</p>
        <div class="ex"><span>Avocats</span><span>Médecins</span><span>Experts-comptables</span><span>Agents immobiliers</span><span>Courtiers</span></div>
      </div>
    </div>
    <p class="autres">Institution, association, événement&nbsp;? <a href="#contact">Parlons-en</a> — la formule s'adapte.</p>
  </div>
</section>

<section id="pourquoi" class="alt">
  <div class="wrap">
    <p class="num"><b>2</b> Pourquoi communiquer sur Tandem TV</p>
    <h2>Un média, un public, une cible que vous ne toucherez nulle part ailleurs</h2>
    <p class="intro">Avant de choisir une formule, voici ce que Tandem TV apporte — et ce qu'aucun autre support ne réunit.</p>

    <div class="pilier">
      <div class="n">1</div>
      <div>
        <h3>La télévision</h3>
        <p>Votre vraie alternative, ce n'est pas une autre chaîne&nbsp;: c'est une campagne sur les réseaux sociaux.
          La télévision fonctionne autrement, et c'est précisément son intérêt.</p>
      </div>
      <ul class="points">
        <li><b>Vous êtes seul</b><span>Dans un fil d'actualité, vous êtes le quarantième annonceur de la journée. Ici, vous êtes le seul annonceur de l'émission que vous avez choisie.</span></li>
        <li><b>Vous êtes vu</b><span>La télévision se regarde dans un salon, souvent à plusieurs, sans pouce pour faire défiler.</span></li>
        <li><b>Vous durez</b><span>Une publicité en ligne s'arrête le jour où vous cessez de payer. Une émission que vous accompagnez, elle, installe votre nom, diffusion après diffusion.</span></li>
      </ul>
    </div>

    <div class="pilier">
      <div class="n">2</div>
      <div>
        <h3>Le public franco-israélien</h3>
        <p>Les francophones installés en Israël&nbsp;: les nouveaux arrivants qui doivent tout reconstruire,
          et les familles installées depuis des années.</p>
        <p>Tandem TV est <strong>la chaîne qui leur parle dans leur langue, depuis leur pays</strong>,
          sur le bouquet Annatel.</p>
      </div>
      <ul class="points">
        <li><b>À la télévision</b><span>Sur le canal 14 du bouquet Annatel, dans tout le pays.</span></li>
        <li><b>Et sur YouTube, avec le parrainage</b><span>Chaque émission est republiée sur notre chaîne YouTube&nbsp;: plus de 1&nbsp;000 émissions en ligne, 1,9 million de vues. Si vous parrainez une émission, votre nom l'y accompagne.</span></li>
      </ul>
    </div>

    <div class="pilier">
      <div class="n">3</div>
      <div>
        <h3>Une cible précise</h3>
        <p>Ce public ne lit pas la presse israélienne, ne regarde pas les chaînes en hébreu, et il est
          trop dispersé pour l'affichage. <strong>On ne l'atteint pas par hasard.</strong></p>
        <p>Et il a des besoins concrets&nbsp;: pour chaque grande décision de sa vie en Israël, il cherche
          un interlocuteur qui parle sa langue. C'est là que votre nom doit se trouver.</p>
      </div>
      <div class="besoins" aria-label="Ses grandes décisions">
        <span>Acheter un logement</span><span>S'assurer</span><span>Se soigner</span><span>Ouvrir une entreprise</span>
        <span>Faire valoir ses droits</span><span>Déclarer ses impôts</span><span>Changer de voiture</span>
        <span>Scolariser ses enfants</span><span>Équiper sa maison</span>
      </div>
    </div>
${pilierRayonnement(rayonnement)}
  </div>
</section>

<section id="offres">
  <div class="wrap">
    <p class="num"><b>3</b> Nos offres</p>
    <h2>Trois façons d'être présent</h2>
    <p class="intro">Trois formules, à combiner si vous le souhaitez. Engagement de trois mois minimum pour les formules mensuelles.</p>
    <div class="lancement">Tarif de lancement — 20&nbsp;% pour les six premiers annonceurs</div>

    <div class="offres">
      <div class="offre">
        <p class="type">Parrainage</p>
        <h3>Parrainer une émission</h3>
        <p class="quoi">Votre nom ouvre et referme l'émission, à chaque diffusion, et l'accompagne sur YouTube.</p>
        <ul>
          <li>« Avec le soutien de » votre nom, avant et après l'émission</li>
          <li><strong>Au moins 25 diffusions de l'émission par mois</strong></li>
          <li>À chaque diffusion — première diffusion et rediffusions</li>
          <li>Aussi sur la version YouTube de l'émission</li>
          <li>Seul annonceur de l'émission choisie</li>
          <li>Billboard réalisé par nos soins</li>
          <li>Relevé de diffusion chaque mois</li>
        </ul>
        <div class="prix">
          <div class="m">2&nbsp;400 <small>NIS / mois</small></div>
          <div class="s"><span class="barre">3&nbsp;000 NIS</span> · tarif de lancement</div>
        </div>
      </div>

      <div class="offre">
        <p class="type">Espace publicitaire</p>
        <h3>Votre spot publicitaire à l'antenne</h3>
        <p class="quoi">Une publicité de 15 à 30 secondes, diffusée entre nos émissions — comme un spot à la télévision.
          Vous choisissez le nombre de diffusions par mois. Diffusion à l'antenne uniquement.</p>
        <div class="paliers">
          <div class="palier"><div><b>Découverte</b><br><span>100 diffusions / mois</span></div><strong>1&nbsp;440 NIS</strong></div>
          <div class="palier"><div><b>Régulier</b><br><span>200 diffusions / mois</span></div><strong>2&nbsp;800 NIS</strong></div>
          <div class="palier"><div><b>Intensif</b><br><span>300 diffusions / mois</span></div><strong>4&nbsp;000 NIS</strong></div>
        </div>
        <div class="realisation">
          <p class="rt">Vous avez déjà votre vidéo&nbsp;? Nous la diffusons telle quelle.<br>Sinon, nous la réalisons pour vous&nbsp;:</p>
          <div class="rl"><span>Montage à partir de vos éléments</span><strong>+ 900 NIS</strong></div>
          <div class="rl"><span>Tournée chez vous</span><strong>+ 2&nbsp;500 NIS</strong></div>
          <p class="rn">Frais de réalisation, payés une seule fois.</p>
        </div>
      </div>

      <div class="offre">
        <p class="type">Reportage</p>
        <h3>Un reportage sur votre activité</h3>
        <p class="quoi">Deux à trois minutes tournées chez vous&nbsp;: votre équipe, votre savoir-faire, vos clients.</p>
        <ul>
          <li>Tournage et montage par notre équipe</li>
          <li>Diffusé à l'antenne</li>
          <li>Publié sur notre chaîne YouTube</li>
        </ul>
        <div class="prix">
          <div class="m">4&nbsp;500 <small>NIS</small></div>
          <div class="s">une seule fois</div>
        </div>
      </div>
    </div>

    <div class="releve"><span class="ic" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span>
      Chaque diffusion est horodatée et vérifiable.</div>

    <div class="demo">
      <h3>Le parrainage, à l'écran</h3>
      <p class="d">Votre nom ouvre et referme l'émission. C'est une séquence à part entière&nbsp;: elle ne recouvre jamais le programme.</p>
      <div class="illu plat"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 330" role="img" aria-label="Votre nom à la télévision et dans la version YouTube de l'émission">
  <defs>
    <linearGradient id="p_ecran" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#3a2bb0"/><stop offset=".6" stop-color="#1f1370"/><stop offset="1" stop-color="#120a4a"/>
    </linearGradient>
    <radialGradient id="p_halo" cx=".5" cy=".45" r=".6">
      <stop offset="0" stop-color="#8fa6ff" stop-opacity=".35"/><stop offset="1" stop-color="#8fa6ff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <!-- téléviseur -->
  <rect x="40" y="36" width="470" height="272" rx="14" fill="#050310"/>
  <rect x="54" y="50" width="442" height="244" rx="5" fill="url(#p_ecran)"/>
  <path d="M54 50 h442 v54 q-230 -24 -442 36 z" fill="#fff" opacity=".05"/>
  <text x="275" y="148" text-anchor="middle" font-family="-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif" font-size="14" letter-spacing="4" fill="#c3cffa" font-weight="700">AVEC LE SOUTIEN DE</text>
  <rect x="170" y="164" width="210" height="58" rx="9" fill="#fff"/>
  <text x="275" y="202" text-anchor="middle" font-family="-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif" font-size="22" fill="#180058" font-weight="800">VOTRE NOM</text>
  <text x="478" y="282" text-anchor="end" font-family="-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif" font-size="10" letter-spacing="2" fill="#fff" fill-opacity=".55" font-weight="700">TANDEM TV</text>
  <!-- téléphone -->
  <g transform="translate(560 16) rotate(4 90 150)">
    <rect x="0" y="0" width="180" height="310" rx="26" fill="#050310"/>
    <rect x="9" y="12" width="162" height="286" rx="18" fill="#f4f1ea"/>
    <rect x="62" y="18" width="56" height="7" rx="3.5" fill="#050310"/>
    <rect x="9" y="42" width="162" height="92" fill="url(#p_ecran)"/>
    <text x="90" y="80" text-anchor="middle" font-family="-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif" font-size="6.5" letter-spacing="1.6" fill="#c3cffa" font-weight="700">AVEC LE SOUTIEN DE</text>
    <rect x="48" y="87" width="84" height="23" rx="4" fill="#fff"/>
    <text x="90" y="103" text-anchor="middle" font-family="-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif" font-size="9" fill="#180058" font-weight="800">VOTRE NOM</text>
    <rect x="9" y="131" width="162" height="3" fill="#d9d4ca"/><rect x="9" y="131" width="30" height="3" fill="#c8102e"/>
    <rect x="20" y="148" width="130" height="8" rx="4" fill="#15123a"/>
    <rect x="20" y="162" width="92" height="8" rx="4" fill="#15123a"/>
    <rect x="20" y="180" width="70" height="6" rx="3" fill="#b9b3a6"/>
    <circle cx="28" cy="210" r="9" fill="#2c1a7a"/><rect x="44" y="204" width="80" height="6" rx="3" fill="#6a6455"/><rect x="44" y="214" width="50" height="5" rx="2.5" fill="#b9b3a6"/>
    <rect x="20" y="236" width="140" height="6" rx="3" fill="#d9d4ca"/><rect x="20" y="248" width="120" height="6" rx="3" fill="#d9d4ca"/><rect x="20" y="260" width="132" height="6" rx="3" fill="#d9d4ca"/>
  </g>
</svg>
</div>
      <div class="deux-lieux">
        <div><b>À l'antenne</b><span>Au début et à la fin de chaque diffusion de l'émission.</span></div>
        <div><b>Sur YouTube</b><span>Dans la version en ligne de l'émission, qui reste disponible.</span></div>
      </div>
    </div>

    <h3 class="sous-titre">Les émissions à parrainer</h3>
    <p class="sous-intro">Un seul annonceur par émission, pour toute la durée du contrat.</p>
    <div class="emissions">
      <div class="em"><span class="genre">Entretien · 20 à 40 min</span><h4>L'interview de William Zerbib</h4>
        <p>Un invité, une conversation menée jusqu'au bout.</p></div>
      <div class="em"><span class="genre">Entretien de fond</span><h4>L'interview de Jérôme Haas</h4>
        <p>Chercheurs, écrivains, responsables communautaires.</p></div>
      <div class="em"><span class="genre">Édito</span><h4>L'édito de Stéphane Goldin</h4>
        <p>Un regard tranché sur l'actualité israélienne, en quelques minutes.</p></div>
      <div class="em"><span class="genre">Édito</span><h4>L'édito de Rony Hayot</h4>
        <p>Israël vu de l'intérieur, sans filtre.</p></div>
      <div class="em"><span class="genre">Conférences</span><h4>Café Daat</h4>
        <p>Les grandes rencontres de la vie intellectuelle francophone en Israël, filmées et diffusées.</p></div>
    </div>
  </div>
</section>

<section class="alt">
  <div class="wrap">
    <h2>Ils sont passés sur nos plateaux</h2>
    <p class="intro">Plus de 150 invités depuis la création de la chaîne. Parmi eux&nbsp;:</p>
    <!-- Liste arretee par Michael le 24 septembre 2026. Chaque nom a ete
         verifie dans l'annuaire des invites du site (invites.json, releve du
         jour) : les quinze ont bien des passages a l'antenne. Deux
         orthographes corrigees au passage -- Rachel KHAN (trois videos, dont
         « Un Kaddish pour le droit international ») et Fadila MAAROUFI
         (quatre videos). « + 146 autres » : l'annuaire compte 170 personnes,
         dont 9 presentateurs, soit 161 invites ; 161 - 15 = 146. -->
    <div class="noms">
      <span>Michel Fayad</span><span>Rachel Khan</span><span>Sabrina Medjebeur</span><span>Pierre Martinet</span>
      <span>Fadila Maaroufi</span><span>Philippe Val</span><span>Paul Amar</span><span>Raphaël Enthoven</span>
      <span>Georges Bensoussan</span><span>Gilles-William Goldnadel</span><span>Céline Pina</span>
      <span>Alexandre Del Valle</span><span>Florence Bergeaud-Blackler</span><span>Nora Bussigny</span>
      <span>Amine El Khatmi</span>
      <span class="plus">+ 146 autres</span>
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <h2>Ce que vous avez à fournir</h2>
    <p class="intro">Rien, ou presque&nbsp;: le montage, la voix, l'habillage et la diffusion sont de notre côté.</p>
    <div class="rien">
      <div><b>Votre logo</b><span>Un fichier, dans n'importe quel format. Pas de logo&nbsp;? Nous composons votre nom dans notre habillage.</span></div>
      <div><b>Votre vidéo, si vous en avez une</b><span>Pour l'espace publicitaire&nbsp;: votre spot de 15 à 30 secondes. Pas encore de vidéo&nbsp;? Nous la réalisons pour vous, avec des frais de réalisation (voir l'offre).</span></div>
      <div><b>Une phrase</b><span>Ce que vous voulez qu'on retienne de vous. Nous vous aidons à la choisir.</span></div>
      <div><b>Quelques images, si vous en avez</b><span>Vos produits, votre équipe, vos locaux, votre cabinet. Sinon, nous faisons sans.</span></div>
    </div>
  </div>
</section>

<section id="comment" class="alt">
  <div class="wrap">
    <h2>Comment ça se passe</h2>
    <p class="intro">Vous validez votre message avant qu'il passe. Toujours.</p>
    <div class="etapes">
      <div class="etape"><b>Vous nous écrivez</b><span>Deux lignes&nbsp;: ce que vous faites, et pour qui.</span></div>
      <div class="etape"><b>On se parle</b><span>Quinze minutes pour choisir la formule qui vous convient.</span></div>
      <div class="etape"><b>On produit</b><span>Vous validez avant toute diffusion.</span></div>
      <div class="etape"><b>C'est à l'antenne</b><span>Et vous recevez le relevé chaque mois.</span></div>
    </div>
    <p class="delai">Comptez <strong>environ deux semaines</strong> entre notre premier échange et votre premier
      passage à l'antenne — un peu moins pour un message simple, un peu plus s'il faut tourner chez vous.</p>
  </div>
</section>

<section id="demande" class="demande">
  <div class="wrap">
    <p class="num"><b>4</b> Votre demande</p>
    <h2>Je suis intéressé</h2>
    <p class="sous">Cliquez ce qui vous intéresse. Il n'y a que quatre lignes à écrire — et nous vous
      rappelons sous 24&nbsp;heures, au moment qui vous arrange.</p>

    <form id="demande-form" novalidate method="POST"
          action="https://formsubmit.co/contact@tandemtv.org">
        <!-- Champs de service. « _honey » est un piège à robots : invisible pour
             un humain, rempli par les automates, et la demande est alors ignorée. -->
        <input type="hidden" name="_subject" value="Demande annonceur — Tandem TV">
        <input type="hidden" name="_template" value="table">
        <input type="hidden" name="_captcha" value="false">
        <input type="hidden" name="_next" value="https://www.tandemtv.net/sponsoring/?envoye=1">
        <input type="hidden" name="_resume" id="champ-resume">
        <input type="text" name="_honey" tabindex="-1" autocomplete="off" aria-hidden="true"
               style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0">
      <!-- 1 -->
      <fieldset class="bloc">
        <legend><span class="pas">1</span> Ce qui vous intéresse <em>plusieurs choix possibles</em></legend>
        <div class="cartes">
          <label class="carte"><input type="checkbox" name="offre[]" value="Parrainer une émission">
            <span class="coche" aria-hidden="true"></span>
            <b>Parrainer une émission</b>
            <span class="d">Votre nom ouvre et referme l'émission, à chaque diffusion.</span>
            <span class="p">2&nbsp;400 NIS / mois</span></label>
          <label class="carte"><input type="checkbox" name="offre[]" value="Un spot publicitaire">
            <span class="coche" aria-hidden="true"></span>
            <b>Un spot publicitaire</b>
            <span class="d">15 à 30 secondes, diffusées entre nos émissions.</span>
            <span class="p">1&nbsp;440, 2&nbsp;800 ou 4&nbsp;000 NIS / mois</span></label>
          <label class="carte"><input type="checkbox" name="offre[]" value="Un reportage">
            <span class="coche" aria-hidden="true"></span>
            <b>Un reportage</b>
            <span class="d">Deux à trois minutes tournées chez vous.</span>
            <span class="p">4&nbsp;500 NIS, une seule fois</span></label>
          <label class="carte"><input type="checkbox" name="offre[]" value="Je ne sais pas encore">
            <span class="coche" aria-hidden="true"></span>
            <b>Je ne sais pas encore</b>
            <span class="d">Dites-nous ce qui conviendrait à mon activité.</span>
            <span class="p">nous vous conseillons</span></label>
        </div>
      </fieldset>

      <!-- 2 : parrainage -->
      <fieldset class="bloc" data-si="Parrainer une émission" hidden>
        <legend><span class="pas">2</span> Quelle émission&nbsp;?</legend>
        <div class="pastilles">
          <label class="pastille"><input type="radio" name="emission" value="L'interview de William Zerbib"><span>L'interview de William Zerbib</span></label>
          <label class="pastille"><input type="radio" name="emission" value="L'interview de Jérôme Haas"><span>L'interview de Jérôme Haas</span></label>
          <label class="pastille"><input type="radio" name="emission" value="L'édito de Stéphane Goldin"><span>L'édito de Stéphane Goldin</span></label>
          <label class="pastille"><input type="radio" name="emission" value="L'édito de Rony Hayot"><span>L'édito de Rony Hayot</span></label>
          <label class="pastille"><input type="radio" name="emission" value="Café Daat"><span>Café Daat</span></label>
          <label class="pastille"><input type="radio" name="emission" value="Je ne sais pas encore"><span>Je ne sais pas encore</span></label>
        </div>
      </fieldset>

      <!-- 3 : spot -->
      <fieldset class="bloc" data-si="Un spot publicitaire" hidden>
        <legend><span class="pas">2</span> Votre spot&nbsp;: quelle formule&nbsp;?</legend>
        <div class="pastilles">
          <label class="pastille"><input type="radio" name="formule" value="Découverte — 100 diffusions/mois"><span>Découverte · 100 diffusions <b class="tarif">1&nbsp;440 NIS/mois</b></span></label>
          <label class="pastille"><input type="radio" name="formule" value="Régulier — 200 diffusions/mois"><span>Régulier · 200 diffusions <b class="tarif">2&nbsp;800 NIS/mois</b></span></label>
          <label class="pastille"><input type="radio" name="formule" value="Intensif — 300 diffusions/mois"><span>Intensif · 300 diffusions <b class="tarif">4&nbsp;000 NIS/mois</b></span></label>
          <label class="pastille"><input type="radio" name="formule" value="Je ne sais pas encore"><span>Je ne sais pas encore</span></label>
        </div>
        <div class="pastilles" style="margin-top:12px">
          <label class="pastille"><input type="radio" name="video" value="J'ai déjà ma vidéo"><span>J'ai déjà ma vidéo <b class="tarif">aucun frais</b></span></label>
          <label class="pastille"><input type="radio" name="video" value="Réalisation à partir de mes éléments"><span>Réalisez-la à partir de mes éléments <b class="tarif">900 NIS une fois</b></span></label>
          <label class="pastille"><input type="radio" name="video" value="Tournage chez moi"><span>Venez tourner chez moi <b class="tarif">2&nbsp;500 NIS une fois</b></span></label>
          <label class="pastille"><input type="radio" name="video" value="Je ne sais pas encore"><span>Je ne sais pas encore</span></label>
        </div>
      </fieldset>

      <!-- 4 : activité -->
      <fieldset class="bloc">
        <legend><span class="pas">3</span> Votre activité</legend>
        <p class="sous-legende" style="margin-top:0">Votre secteur</p>
        <div class="pastilles" role="group" aria-label="Votre secteur">
          <label class="pastille"><input type="radio" name="secteur" value="Immobilier"><span>Immobilier</span></label>
          <label class="pastille"><input type="radio" name="secteur" value="Banque, assurance, courtage"><span>Banque, assurance</span></label>
          <label class="pastille"><input type="radio" name="secteur" value="Droit"><span>Droit</span></label>
          <label class="pastille"><input type="radio" name="secteur" value="Santé"><span>Santé</span></label>
          <label class="pastille"><input type="radio" name="secteur" value="Comptabilité, fiscalité"><span>Comptabilité, fiscalité</span></label>
          <label class="pastille"><input type="radio" name="secteur" value="Commerce, boutique"><span>Commerce, boutique</span></label>
          <label class="pastille"><input type="radio" name="secteur" value="Restauration"><span>Restauration</span></label>
          <label class="pastille"><input type="radio" name="secteur" value="Automobile"><span>Automobile</span></label>
          <label class="pastille"><input type="radio" name="secteur" value="Éducation, formation"><span>Éducation, formation</span></label>
          <label class="pastille"><input type="radio" name="secteur" value="Tourisme, voyage"><span>Tourisme, voyage</span></label>
          <label class="pastille"><input type="radio" name="secteur" value="Institution, association"><span>Institution, association</span></label>
          <label class="pastille"><input type="radio" name="secteur" value="Autre"><span>Autre</span></label>
        </div>
        <p class="sous-legende">Où êtes-vous&nbsp;?</p>
        <div class="pastilles" role="group" aria-label="Votre ville">
          <label class="pastille"><input type="radio" name="ville" value="Jérusalem"><span>Jérusalem</span></label>
          <label class="pastille"><input type="radio" name="ville" value="Tel Aviv"><span>Tel Aviv</span></label>
          <label class="pastille"><input type="radio" name="ville" value="Netanya"><span>Netanya</span></label>
          <label class="pastille"><input type="radio" name="ville" value="Ashdod"><span>Ashdod</span></label>
          <label class="pastille"><input type="radio" name="ville" value="Raanana"><span>Raanana</span></label>
          <label class="pastille"><input type="radio" name="ville" value="Herzliya"><span>Herzliya</span></label>
          <label class="pastille"><input type="radio" name="ville" value="Haïfa"><span>Haïfa</span></label>
          <label class="pastille"><input type="radio" name="ville" value="Beer Sheva"><span>Beer Sheva</span></label>
          <label class="pastille"><input type="radio" name="ville" value="Ailleurs en Israël"><span>Ailleurs en Israël</span></label>
          <label class="pastille"><input type="radio" name="ville" value="Hors d'Israël"><span>Hors d'Israël</span></label>
        </div>
      </fieldset>

      <!-- 5 : coordonnées -->
      <fieldset class="bloc">
        <legend><span class="pas">4</span> Pour vous rappeler</legend>
        <div class="champs">
          <label class="champ"><span>Votre entreprise, commerce ou cabinet</span>
            <input type="text" name="entreprise" autocomplete="organization" required></label>
          <label class="champ"><span>Votre nom</span>
            <input type="text" name="nom" autocomplete="name" required></label>
          <label class="champ"><span>Votre téléphone</span>
            <input type="tel" name="telephone" autocomplete="tel" placeholder="+972…" required></label>
          <label class="champ"><span>Votre e-mail</span>
            <input type="email" name="email" autocomplete="email" required></label>
        </div>
        <p class="sous-legende">Quand vous rappeler&nbsp;? <em>heure d'Israël</em></p>
        <div class="pastilles">
          <label class="pastille"><input type="radio" name="rappel" value="Matin 8 h – 12 h"><span>Matin · 8 h – 12 h</span></label>
          <label class="pastille"><input type="radio" name="rappel" value="Après-midi 12 h – 17 h"><span>Après-midi · 12 h – 17 h</span></label>
          <label class="pastille"><input type="radio" name="rappel" value="Soirée 17 h – 20 h"><span>Soirée · 17 h – 20 h</span></label>
          <label class="pastille"><input type="radio" name="rappel" value="Peu importe"><span>Peu importe</span></label>
        </div>
        <p class="sous-legende">Quand souhaitez-vous commencer&nbsp;?</p>
        <div class="pastilles">
          <label class="pastille"><input type="radio" name="debut" value="Dès que possible"><span>Dès que possible</span></label>
          <label class="pastille"><input type="radio" name="debut" value="Dans le mois"><span>Dans le mois</span></label>
          <label class="pastille"><input type="radio" name="debut" value="Dans les trois mois"><span>Dans les trois mois</span></label>
          <label class="pastille"><input type="radio" name="debut" value="Je me renseigne"><span>Je me renseigne</span></label>
        </div>
        <div class="champs" style="margin-top:16px">
          <label class="champ"><span>Votre site internet <em>facultatif</em></span>
            <input type="text" name="site" autocomplete="url" placeholder="www…"></label>
          <label class="champ"><span>Autre chose à nous dire&nbsp;? <em>facultatif</em></span>
            <textarea name="message" rows="2"></textarea></label>
        </div>
      </fieldset>

      <!-- récapitulatif -->
      <div class="recap" id="recap" aria-live="polite">
        <p class="recap-t">Le détail de votre demande</p>
        <p class="recap-vide" id="recap-vide">Commencez par choisir ce qui vous intéresse.</p>
        <ul class="recap-lignes" id="recap-lignes"></ul>
        <div class="recap-totaux" id="recap-totaux"></div>
        <p class="recap-note" id="recap-note"></p>
      </div>

      <div class="envoi">
        <button class="cta" type="submit">Envoyer ma demande</button>
        <p class="secours">Vous préférez écrire&nbsp;?
          <a href="mailto:contact@tandemtv.org?subject=Communiquer%20sur%20Tandem%20TV">contact@tandemtv.org</a></p>
      </div>
      <p class="erreur" id="erreur" hidden></p>
    </form>
  </div>
</section>

<section id="contact" class="final">
  <h2>Une question avant de vous décider&nbsp;?</h2>
  <p>Écrivez-nous en deux lignes&nbsp;: ce que vous faites, et à qui vous vous adressez.</p>
  <a class="cta" href="mailto:contact@tandemtv.org?subject=Communiquer%20sur%20Tandem%20TV">Écrire à contact@tandemtv.org</a>
</section>

<footer class="pied">
  <div class="wrap">
    <p class="pied-n">Tandem TV</p>
    <p class="pied-d">La chaîne francophone d'Israël — canal&nbsp;14 du bouquet Annatel.</p>
    <nav class="pied-l" aria-label="Pied de page">
      <a href="/">Accueil</a>
      <a href="/emissions/">Les émissions</a>
      <a href="/grille/">La grille</a>
      <a href="/a-propos/">À propos</a>
      <a href="/contact/">Contact</a>
    </nav>
  </div>
</footer>
<script src="/assets/annonceurs.js${vJs}" defer></script>
</body></html>`;
}

export function sponsoringPage({ config, categories, nav, channel, buildTime, videoCount, showCount }) {
  // Les gros volumes s'abrègent (18 k abonnés), les inventaires se comptent
  // en toutes lettres : « 1 100 vidéos » inspire plus confiance que « 1,1 k ».
  const chiffre = (n, mot, abrege = false) => (n
    ? `<div class="figure"><strong>${abrege ? formatCount(n) : formatNumber(n)}</strong><span>${mot}</span></div>`
    : '');
  const mail = config.contactEmail;
  const objet = encodeURIComponent('Sponsoring — Tandem TV');
  const tv = config.tv;

  const content = `
<div class="wrap narrow">
  <nav class="breadcrumb"><a href="/">Accueil</a> <span>›</span> <span>Sponsoring</span></nav>

  <header class="page-head">
    <p class="kicker">Annonceurs et partenaires</p>
    <h1>Associer votre marque à Tandem TV</h1>
    <p class="lede">Une chaîne de télévision francophone en Israël, une audience engagée, et des formats qui laissent le temps au message.</p>
  </header>

  <section class="figures">
    ${chiffre(channel?.subscribers, 'abonnés sur YouTube', true)}
    ${chiffre(channel?.totalViews, 'vues cumulées', true)}
    ${chiffre(videoCount, 'vidéos en ligne')}
    ${chiffre(showCount, 'émissions régulières')}
  </section>
  <p class="muted small center">Chiffres relevés automatiquement le ${formatDate(new Date(buildTime).toISOString())}.</p>

  <section class="follow-card">
    <h2>Qui nous regarde</h2>
    <p>Un public francophone d'Israël, de France et de la diaspora, qui vient chercher chez nous ce qu'il ne trouve pas ailleurs : des entretiens longs, menés jusqu'au bout, et des analyses qui acceptent la complexité.</p>
    <p>Ce n'est pas une audience de passage. Nos formats durent souvent plus d'une heure, et sont regardés jusqu'au bout.</p>
  </section>

  ${tv?.enabled && tv.channelNumber ? `
  <section class="follow-card">
    <h2>Deux écrans, une seule audience</h2>
    <p>Tandem TV n'est pas qu'une chaîne en ligne : nous sommes diffusés sur le <strong>canal ${escapeHtml(tv.channelNumber)}</strong>${tv.operator ? ` du bouquet <strong>${escapeHtml(tv.operator)}</strong>` : ''}${tv.schedule ? `, ${escapeHtml(tv.schedule)}` : ''}. Un partenariat touche donc à la fois le téléspectateur et l'internaute.</p>
  </section>` : ''}

  <section class="follow-card">
    <h2>Les formes de partenariat</h2>
    <p>Nous étudions chaque proposition au cas par cas, avec une règle constante : <strong>rien qui compromette l'indépendance éditoriale</strong>. Un annonceur n'a jamais son mot à dire sur le contenu d'une émission.</p>
    <ul>
      <li><strong>Parrainage d'émission</strong> — votre marque associée à un rendez-vous régulier.</li>
      <li><strong>Mention en ouverture ou en clôture</strong>, lue par le présentateur.</li>
      <li><strong>Habillage</strong> — présence dans le générique et les éléments graphiques.</li>
      <li><strong>Partenariat de rubrique</strong> sur le site, avec visibilité sur les pages concernées.</li>
      <li><strong>Opérations spéciales</strong> — événement, table ronde, série d'entretiens.</li>
    </ul>
  </section>

  <section class="follow-card">
    <h2>Nous écrire</h2>
    <p>Présentez-nous votre marque et ce que vous cherchez à obtenir. Nous répondons à toutes les demandes sérieuses, y compris pour dire non.</p>
    <a class="btn btn-primary" href="mailto:${escapeHtml(mail)}?subject=${objet}">Écrire à ${escapeHtml(mail)}</a>
  </section>
</div>`;

  return layout({
    config, categories, nav, buildTime,
    title: 'Sponsoring et partenariats',
    description: `Associer votre marque à Tandem TV : audience, formats de partenariat et contact. Chaîne francophone d'Israël${config.tv?.channelNumber ? `, canal ${config.tv.channelNumber}` : ''}.`,
    canonical: '/sponsoring/',
    bodyClass: 'page-sponsoring',
    content,
  });
}

/**
 * Photographie d'ouverture, quand la page en a une.
 *
 * Une vignette YouTube montre un presentateur en studio. Une photographie
 * montre le lieu dont la page parle : c'est ce que le visiteur cherche, et
 * c'est ce que Google Images sait indexer.
 *
 * La photo vient de Wikimedia Commons, sous une licence qui autorise la
 * reutilisation. Ces licences ne sont pas gratuites au sens ou l'on n'aurait
 * rien a faire : elles exigent le nom de l'auteur, le nom de la licence et un
 * lien vers la source. La legende ci-dessous n'est donc pas un ornement, c'est
 * la condition du droit d'usage -- et elle est ecrite par le script qui
 * telecharge l'image, a partir des donnees de Commons, jamais a la main.
 *
 * Elle remplace l'ouverture video plutot que de s'y ajouter : deux grandes
 * images l'une sous l'autre repoussent le texte sous la ligne de flottaison.
 */
export function ouverturePhoto(photo) {
  if (!photo?.fichier) return '';
  const credits = [];
  if (photo.auteur) {
    credits.push(photo.auteurUrl
      ? `<a href="${escapeHtml(photo.auteurUrl)}" rel="nofollow noopener">${escapeHtml(photo.auteur)}</a>`
      : escapeHtml(photo.auteur));
  }
  if (photo.licence) {
    credits.push(photo.licenceUrl
      ? `<a href="${escapeHtml(photo.licenceUrl)}" rel="license nofollow noopener">${escapeHtml(photo.licence)}</a>`
      : escapeHtml(photo.licence));
  }
  const source = photo.source
    ? `<a href="${escapeHtml(photo.source)}" rel="nofollow noopener">Wikimedia Commons</a>`
    : '';
  const ligne = [credits.join(', '), source].filter(Boolean).join(' — via ');
  const dims = photo.largeur && photo.hauteur
    ? ` width="${photo.largeur}" height="${photo.hauteur}"` : '';
  // Le bandeau ne peut pas etre plus haut qu'un 16/9 -- une photo 4/3 affichee
  // en pleine largeur pousserait tout l'article sous la ligne de flottaison, et
  // on la recadre donc. Mais il ne doit pas non plus etre plus etroit que la
  // photo : une vue panoramique en 3,2 pour 1, forcee dans un cadre 16/9,
  // perdrait la moitie de sa largeur -- c'est-a-dire l'essentiel du sujet. La
  // regle tient en une ligne : on garde la plus large des deux proportions.
  const proportion = photo.largeur && photo.hauteur
    ? Math.max(16 / 9, photo.largeur / photo.hauteur).toFixed(3)
    : '';
  // Deux tailles, et le navigateur choisit. La colonne d'article fait 780 px,
  // l'ouverture deborde a 836 px sur grand ecran : au-dela de 1600 px de
  // fichier, on n'envoie que du poids. Sur un telephone, c'est la version
  // 800 px qui part -- trois a quatre fois plus legere, pour exactement le
  // meme rendu.
  const jeu = photo.fichierPetit && photo.largeur
    ? ` srcset="/assets/${escapeHtml(photo.fichierPetit)} ${photo.largeurPetite || 800}w, /assets/${escapeHtml(photo.fichier)} ${photo.largeur}w"`
      + ' sizes="(min-width: 1100px) 836px, 100vw"'
    : '';
  return `
<figure class="ouverture ouverture-photo"${proportion ? ` style="--proportion: ${proportion}"` : ''}>
  <img src="/assets/${escapeHtml(photo.fichier)}"${jeu} alt="${escapeHtml(photo.alt || '')}"${dims}
       loading="eager" fetchpriority="high" decoding="async">
  <figcaption>
    ${photo.legende ? `<span class="photo-legende">${escapeHtml(photo.legende)}</span> ` : ''}
    ${ligne ? `<span class="photo-credit">Photo : ${ligne}</span>` : ''}
  </figcaption>
</figure>`;
}

/**
 * Image d'ouverture d'une page de sujet.
 *
 * Une page de 1 000 a 3 000 mots qui commence par un bloc de texte n'a aucune
 * accroche visuelle. Faute de photographies libres de droits -- la chaine n'en
 * possede pas, et les fonds d'emission appartiennent a des tiers --, on emploie
 * la vignette YouTube de l'emission : elle appartient a la chaine, existe en
 * 1280x720, et a ete composee pour arreter l'oeil.
 *
 * Elle remplace la premiere vignette de la page plutot que de s'y ajouter :
 * afficher deux fois la meme image a deux ecrans d'intervalle donnerait
 * l'impression d'un bug.
 */
export function ouvertureSujet(video) {
  const legende = video.playlists?.[0]?.title;
  return `
<figure class="ouverture">
  <a href="/video/${escapeHtml(video.id)}/" aria-label="${escapeHtml(video.title)}">
    <img ${attributsVignette(vignette(video, 'maxresdefault'))} alt=""
         loading="eager" fetchpriority="high" decoding="async" referrerpolicy="no-referrer">
  </a>
  <figcaption>
    <a href="/video/${escapeHtml(video.id)}/">${escapeHtml(video.title)}</a>${legende ? ` <span class="ouverture-rubrique">${escapeHtml(legende)}</span>` : ''}
  </figcaption>
</figure>`;
}

/**
 * Fiche « Article » d'une page de sujet.
 *
 * Ce qu'on declare ici doit decrire ce que le visiteur voit reellement sur la
 * page -- c'est la regle de Google, et c'est aussi la seule honnete. D'ou deux
 * abstentions deliberees :
 *
 *  - pas de VideoObject. Les videos d'une page de sujet sont des LIENS vers
 *    leur page dediee, pas des lecteurs integres. Declarer une video jouable
 *    ici serait faux, et c'est le genre de faux que Google sanctionne.
 *  - pas de date inventee. Si la date de publication n'est pas connue, le champ
 *    est absent. Mettre la date de construction ferait croire que la page est
 *    reecrite chaque quart d'heure, ce qui est exactement le signal inverse de
 *    celui qu'on cherche.
 */
function articleLd(config, { title, description, canonical, image, datePublished, dateModified, section }) {
  const base = config.siteUrl.replace(/\/$/, '');
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: title,
    description,
    inLanguage: config.lang || 'fr',
    mainEntityOfPage: { '@type': 'WebPage', '@id': `${base}${canonical}` },
    author: { '@type': 'Organization', name: config.siteName, url: base },
    publisher: {
      '@type': 'Organization',
      name: config.siteName,
      url: base,
      logo: { '@type': 'ImageObject', url: `${base}/assets/logo.png` },
    },
  };
  if (image) ld.image = image;
  if (section) ld.articleSection = section;
  if (datePublished) ld.datePublished = datePublished;
  if (dateModified) ld.dateModified = dateModified;
  return ld;
}

export function contentPage({
  config, categories, nav, title, description, canonical, html, buildTime, libelle, image,
  datePublished, dateModified, section, estSujet = false,
}) {
  // Le fil d'Ariane porte le libelle court, pas le titre ecrit pour Google.
  const fil = libelle || title;
  // Une page de sujet est a deux niveaux de l'accueil : elle passe par /sujets/.
  // Le fil affiche doit dire la meme chose que le fil balise, sans quoi on
  // declare a Google une arborescence que le visiteur ne voit pas.
  const filHtml = estSujet
    ? `<a href="/">Accueil</a> <span>›</span> <a href="/sujets/">Sujets</a> <span>›</span> <span>${escapeHtml(fil)}</span>`
    : `<a href="/">Accueil</a> <span>›</span> <span>${escapeHtml(fil)}</span>`;
  const content = `
<div class="wrap narrow">
  <nav class="breadcrumb">${filHtml}</nav>
  <article class="prose page-prose">
    ${html}
  </article>
</div>`;
  const fiches = [];
  if (estSujet) {
    fiches.push(breadcrumbLd(config, [
      { name: 'Accueil', path: '/' },
      { name: 'Sujets', path: '/sujets/' },
      { name: fil, path: canonical },
    ]));
    fiches.push(articleLd(config, {
      title, description, canonical, image, datePublished, dateModified, section,
    }));
  }
  return layout({
    config, categories, nav, buildTime, title, description, canonical, image,
    bodyClass: 'page-content', content,
    jsonLd: fiches.length ? fiches : null,
  });
}

export function searchPage({ config, categories, nav, buildTime }) {
  const content = `
<div class="wrap">
  <header class="page-head">
    <p class="kicker">Recherche</p>
    <h1>Rechercher une vidéo</h1>
    <form class="search-big" action="/recherche/" method="get" role="search">
      <input type="search" id="q" name="q" placeholder="Un invité, un sujet, un mot-clé…" aria-label="Rechercher" autofocus>
      <button type="submit">Rechercher</button>
    </form>
    <p class="muted small" id="search-count"></p>
  </header>
  <div id="search-results" class="grid"></div>
  <p class="empty" id="search-empty" hidden>Aucun résultat. Essayez un autre mot-clé.</p>
</div>`;
  return layout({
    config, categories, nav, buildTime,
    title: 'Recherche',
    description: `Rechercher parmi toutes les vidéos de ${config.siteName}.`,
    canonical: '/recherche/',
    bodyClass: 'page-search',
    content,
  });
}

export function notFoundPage({ config, categories, nav, buildTime }) {
  const content = `
<div class="wrap narrow">
  <header class="page-head center">
    <p class="kicker">Erreur 404</p>
    <h1>Cette page n'existe pas (ou plus)</h1>
    <p class="lede" id="e404-lede">La vidéo a peut-être été retirée, ou le lien est incorrect.</p>
    <p id="e404-actions"><a class="btn btn-primary" href="/">Retour à l'accueil</a> <a class="btn" href="/emissions/">Voir toutes les émissions</a></p>
  </header>

  <section id="e404-rescue" hidden>
    <h2 class="row-title" id="e404-rescue-title">Vous cherchiez peut-être</h2>
    <div class="grid" id="e404-results"></div>
  </section>
</div>`;
  return layout({
    config, categories, nav, buildTime,
    title: 'Page introuvable',
    description: 'Page introuvable.',
    canonical: '/404.html',
    bodyClass: 'page-404',
    content,
  });
}

/**
 * Les programmes que Tandem TV diffuse sans les produire.
 *
 * Une chaîne de télévision n'est pas seulement un catalogue de productions
 * maison : c'est aussi une grille où d'autres voix trouvent une antenne. Ces
 * programmes-là étaient jusqu'ici invisibles sur le site — présents plusieurs
 * fois par jour au canal 14, absents de toutes les pages, faute d'une vidéo
 * Tandem TV à laquelle les rattacher.
 *
 * La page les regroupe par SOURCE et non par programme : l'ECUJE fournit deux
 * émissions, Radio Shalom aussi. Un visiteur qui découvre « Du côté de chez
 * Szwarc » a intérêt à savoir que « Mémoire et vigilance » vient de la même
 * maison, et surtout où retrouver le reste de leur travail.
 */
export function partenairesPage({ config, categories, nav, partenaires = [], grille, buildTime }) {
  const tv = config.tv || {};
  const canal = escapeHtml(tv.channelNumber || '14');

  const reseauNom = { youtube: 'YouTube', instagram: 'Instagram', web: 'Site' };

  const carte = (p) => {
    // Le monogramme évite l'image cassée quand aucune vignette n'est fournie —
    // le cas de tous les comptes Instagram, qui n'ont aucun accès automatique.
    const vignette = p.avatar
      ? `<img class="pa-vignette" src="${escapeHtml(p.avatar)}" alt="" width="72" height="72" loading="lazy" referrerpolicy="no-referrer">`
      : `<span class="pa-vignette pa-mono" aria-hidden="true">${escapeHtml((p.nom || '?').trim().charAt(0).toUpperCase())}</span>`;

    const emissions = p.programmes.map((e) => escapeHtml(e.nom)).join(' <span class="dot">·</span> ');

    // Rythme : la grille sait combien de fois par jour le programme passe.
    // Pour les formats courts, c'est plus parlant qu'une heure précise.

    const prochains = p.prochains?.length
      ? ` data-prochains="${escapeHtml(JSON.stringify(p.prochains))}"`
      : '';

    return `
<article class="pa-carte" id="${escapeHtml(p.cle)}"${prochains}>
  ${vignette}
  <div class="pa-corps">
    <h2 class="pa-nom">${p.url ? `<a href="${escapeHtml(p.url)}" target="_blank" rel="noopener">${escapeHtml(p.nom)}</a>` : escapeHtml(p.nom)}</h2>
    <p class="pa-meta">
      ${p.url ? `<span class="pa-reseau pa-reseau--${escapeHtml(p.reseau)}">${escapeHtml(reseauNom[p.reseau] || 'Lien')}</span>` : ''}
    </p>
    ${p.description ? `<p class="pa-desc">${escapeHtml(p.description).replace(/\n+/g, '<br>')}</p>` : ''}
    <p class="pa-emissions"><span class="pa-etiquette">Sur Tandem TV</span> ${emissions}</p>
    ${p.source ? `<p class="pa-source muted small">Une production ${escapeHtml(p.source)}</p>` : ''}
    <p class="pa-prochain" hidden></p>
  </div>
</article>`;
  };

  const content = `
<div class="wrap">
  <nav class="breadcrumb"><a href="/">Accueil</a> <span>›</span> <span>${LIBELLE_AUTRES_PROGRAMMES}</span></nav>

  <header class="page-head">
    <p class="kicker">Canal ${canal}${tv.operator ? ` · ${escapeHtml(tv.operator)}` : ''}</p>
    <h1>Les autres programmes de l'antenne</h1>
    <p class="lede">Tandem TV ne diffuse pas que ses propres productions. Chaînes, radios, magazines et
    créateurs trouvent aussi une place sur le canal ${canal}. Voici où les retrouver, et quand ils passent.</p>
  </header>

  ${partenaires.length ? `<div class="pa-liste">${partenaires.map(carte).join('')}</div>` : `
  <p class="g-avis">Aucun programme extérieur n'est encore renseigné.</p>`}

  <p class="g-note muted small">
    Les horaires annoncés sont ceux de la grille du canal ${canal}, en <strong>heures d'Israël</strong>.
    ${nav.grille ? '<a href="/grille/">Voir la grille complète</a>.' : ''}
  </p>
</div>
${grille?.pourNavigateur?.length
    ? `<script id="g-donnees" type="application/json">${JSON.stringify(grille.pourNavigateur)}</script>`
    : ''}`;

  return layout({
    config,
    categories,
    nav,
    buildTime,
    title: 'Les autres programmes de l\'antenne',
    description: `Les chaînes, radios et créateurs dont ${config.siteName} diffuse les programmes sur le canal ${tv.channelNumber || '14'}${tv.operator ? ` du bouquet ${tv.operator}` : ''} : où les retrouver et quand ils passent à l'antenne.`,
    canonical: '/autres-programmes/',
    bodyClass: 'page-partenaires',
    content,
    jsonLd: breadcrumbLd(config, [
      { name: 'Accueil', path: '/' },
      { name: 'Les autres programmes de l\'antenne', path: '/autres-programmes/' },
    ]),
  });
}


/**
 * Lettre hebdomadaire.
 *
 * Un e-mail par vidéo était le réglage initial. Michael a objecté, à juste
 * titre, le 7 août 2026 : sur une liste qui n'a jamais rien reçu, quatre
 * messages par semaine récoltent des désabonnements et des signalements avant
 * de récolter des lecteurs. Le risque d'indésirable ne tient pas au nombre
 * d'envois mais à l'engagement : moins d'envois, mieux ouverts, valent mieux
 * qu'un flux régulier qu'on n'ouvre plus.
 *
 * D'où trois blocs, et le troisième est celui qui justifie l'abonnement :
 *   - la vidéo de tête, en grand ;
 *   - les autres de la semaine, en lignes compactes ;
 *   - « À revoir », des vidéos plus anciennes parmi les plus vues, qu'un
 *     abonné récent n'a jamais croisées. Sans ce bloc, la lettre n'est qu'une
 *     liste de nouveautés — quelque chose qu'un flux RSS fait mieux.
 */
export function lettreHebdo(config, {
  une, autres = [], aRevoir = [], flash = null, intro = '', date = '',
} = {}) {
  const base = String(config.siteUrl || '').replace(/\/$/, '');
  const lien = (v) => `${base}/video/${v.i}/`;
  const P = 'margin:0 0 16px;font-size:16px;line-height:1.55;color:#1a1a1a;';
  const MARINE = '#180058';

  const ligne = (v) => `
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 14px;">
    <tr>
      <td width="180" valign="top" style="padding-right:14px;">
        <a href="${escapeHtml(lien(v))}"><img src="${escapeHtml(v.n || '')}" alt="" width="180"
           style="width:180px;height:auto;display:block;border:0;border-radius:4px;"></a>
      </td>
      <td valign="top">
        ${v.c ? `<p style="margin:0 0 4px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#6a6455;">${escapeHtml(v.c)}</p>` : ''}
        <p style="margin:0;font-size:16px;line-height:1.35;">
          <a href="${escapeHtml(lien(v))}" style="color:${MARINE};text-decoration:none;font-weight:bold;">${escapeHtml(v.t || '')}</a>
        </p>
      </td>
    </tr>
  </table>`;

  const bloc = (titre, liste) => (liste.length ? `
  <p style="margin:32px 0 14px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:${MARINE};border-top:1px solid #e4dfd3;padding-top:18px;">${escapeHtml(titre)}</p>
  ${liste.map(ligne).join('')}` : '');

  // LA RUBRIQUE DU FLASH INFO (NL-01, 8 décembre).
  //
  // UNE SEULE ÉDITION EST NOMMÉE, et c'est voulu. Michael, 11 septembre 2026 :
  // « dans la newsletter ne mets qu'une seule vidéo du flash info (la
  // dernière) même s'il y en a plusieurs ». La règle est tenue au pied de la
  // lettre : on cite la plus récente, on compte les autres, on ne les liste
  // pas.
  //
  // CE QUI CHANGE, C'EST SA PLACE. Le Flash paraît trois fois par jour. En
  // prenant simplement la vidéo la plus récente, la lettre lui donnait presque
  // toujours la une — et le sujet de l'e-mail portait son titre. Les émissions
  // de la semaine, celles qu'un abonné n'a pas vues passer, arrivaient
  // derrière. Le Flash a maintenant son bloc, comme il a sa rubrique et son
  // bandeau sur le site, et la une revient aux émissions.
  //
  // Le bloc disparaît tout seul s'il n'y a rien à montrer : une rubrique vide
  // qui annonce « 0 édition » serait pire que pas de rubrique.
  const blocFlash = (f) => {
    if (!f || !f.lien || !f.combien) return '';
    const combien = Number(f.combien) || 0;
    const phrase = combien === 1
      ? 'Une édition cette semaine.'
      : `${combien} éditions cette semaine, trois fois par jour — matin, midi et soir.`;
    // DEUX FORMES D'ÉDITION, ET C'EST MESURÉ (10 décembre 2026).
    //
    // La rubrique a d'abord cherché ses éditions dans search.json — le
    // catalogue YouTube du site. L'aperçu du 10 décembre a répondu « aucune
    // édition cette semaine » avec vingt éditions sur le disque : le Flash
    // n'est pas sur YouTube, et src/editions.mjs porte le détail.
    //
    // La forme qui sert aujourd'hui est donc l'ÉDITION DÉPOSÉE (un slug, et
    // un lien vers sa carte sur /flash-info/). L'autre — une fiche YouTube
    // (un identifiant `i`, et un lien vers /video/) — est gardée pour le jour
    // où les éditions y seront, et ses épreuves avec elle.
    const ed = f.derniere;
    const slug = ed && ed.slug ? String(ed.slug) : '';
    const sujets = slug ? (Array.isArray(ed.titres) ? ed.titres : [])
      .filter((t) => typeof t === 'string' && t.trim()).slice(0, 4) : [];
    const ligne = (href, texte) => `
  <p style="margin:0 0 12px;font-size:16px;line-height:1.35;">
    La dernière :
    <a href="${escapeHtml(href)}" style="color:${MARINE};text-decoration:none;font-weight:bold;">${escapeHtml(texte)}</a>
  </p>`;
    let derniere = '';
    if (slug) {
      derniere = ligne(`${f.lien}#e-${slug}`, titreEdition(ed));
      if (sujets.length) {
        derniere += `
  <ul style="margin:0 0 12px;padding:0 0 0 22px;font-size:16px;line-height:1.5;color:#1a1a1a;">
    ${sujets.map((t) => `<li style="margin:0 0 4px;">${escapeHtml(t)}</li>`).join('')}
  </ul>`;
      }
    } else if (ed && ed.i) {
      derniere = ligne(lien(ed), ed.t || '');
    }
    return `
  <p style="margin:32px 0 14px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:${MARINE};border-top:1px solid #e4dfd3;padding-top:18px;">Le Flash Info</p>
  <p style="${P}">${escapeHtml(phrase)}</p>
  ${derniere}
  <p style="margin:0 0 8px;">
    <a href="${escapeHtml(f.lien)}" style="color:${MARINE};text-decoration:underline;">Voir toutes les éditions</a>
  </p>`;
  };

  const tete = une ? `
  ${une.c ? `<p style="margin:0 0 10px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:${MARINE};">${escapeHtml(une.c)}</p>` : ''}
  <h1 style="margin:0 0 16px;font-size:26px;line-height:1.25;color:${MARINE};">
    <a href="${escapeHtml(lien(une))}" style="color:${MARINE};text-decoration:none;">${escapeHtml(une.t || '')}</a>
  </h1>
  <p style="margin:0 0 20px;">
    <a href="${escapeHtml(lien(une))}"><img src="${escapeHtml(une.n || '')}" alt="" width="568"
       style="width:100%;max-width:568px;height:auto;display:block;border:0;border-radius:6px;"></a>
  </p>
  ${une.d ? `<p style="${P}">${escapeHtml(phrasesEntieres(une.d))}</p>` : ''}
  <p style="margin:0 0 8px;">
    <a href="${escapeHtml(lien(une))}" style="display:inline-block;padding:13px 26px;background:${MARINE};color:#ffffff;text-decoration:none;border-radius:6px;font-size:16px;font-family:Helvetica,Arial,sans-serif;">Regarder la vidéo</a>
  </p>` : '';

  return `<div style="max-width:600px;margin:0 auto;padding:8px 16px;font-family:Georgia,'Times New Roman',serif;">
  ${date ? `<p style="margin:0 0 6px;font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:#6a6455;">${escapeHtml(date)}</p>` : ''}
  ${intro ? `<p style="${P}">${escapeHtml(intro)}</p>` : ''}
  ${tete}
  ${bloc('Aussi cette semaine', autres)}
  ${blocFlash(flash)}
  ${bloc('À revoir', aRevoir)}
  ${config.social?.facebookPage ? `<p style="margin:32px 0 0;font-size:16px;line-height:1.55;color:#1a1a1a;">
    Des extraits de nos interviews sont aussi sur Facebook :
    <a href="${escapeHtml(config.social.facebookPage)}" style="color:${MARINE};font-weight:bold;">suivez la Page Tandem TV</a>.
  </p>` : ''}
  <p style="margin:32px 0 8px;font-size:14px;line-height:1.5;color:#555;border-top:1px solid #e4dfd3;padding-top:18px;">
    Vous recevez cette lettre parce que vous vous êtes inscrit sur ${escapeHtml(config.siteName)}.
    ${config.tv?.channelNumber ? `Retrouvez-nous aussi à la télévision, canal ${escapeHtml(config.tv.channelNumber)} du bouquet ${escapeHtml(config.tv.operator || 'Annatel TV')}.` : ''}
  </p>
  <p style="margin:0;font-size:14px;color:#555;">
    <a href="${escapeHtml(base)}" style="color:${MARINE};">${escapeHtml(base.replace(/^https?:\/\//, ''))}</a>
  </p>
</div>`;
}


/**
 * Coupe un resume a la fin de sa derniere phrase complete.
 *
 * « … Rony Hayot deconstruit les… » : une phrase tranchee au milieu d'un mot
 * signale une machine. Si aucune ponctuation forte n'apparait dans les deux
 * premiers tiers, on garde le texte tel quel — mieux vaut un extrait long
 * qu'un extrait vide.
 */
function phrasesEntieres(texte) {
  const t = String(texte || '').trim();
  const fin = Math.max(t.lastIndexOf('. '), t.lastIndexOf('? '), t.lastIndexOf('! '),
    t.endsWith('.') || t.endsWith('?') || t.endsWith('!') ? t.length - 1 : -1);
  return fin > t.length * 0.35 ? t.slice(0, fin + 1).trim() : t;
}


/**
 * Page « Nos partenaires » : les MÉDIAS amis.
 *
 * A ne pas confondre avec /autres-programmes/, qui presente les producteurs
 * dont la chaine diffuse les emissions. Ici, aucun echange de programmes :
 * une radio, un groupe Telegram, des medias avec lesquels Tandem TV avance.
 * La distinction n'est pas administrative — un visiteur qui cherche « qui
 * produit cette emission ? » et un visiteur qui cherche « qui sont vos amis ? »
 * ne cherchent pas la meme chose, et melanger les deux les egare tous les deux.
 */
export function partenairesMediasPage({ config, categories, nav, medias = {}, buildTime }) {
  const liste = medias.partenaires || [];
  const titre = medias.titre || LIBELLE_PARTENAIRES_MEDIAS;

  const carte = (p) => `
<article class="pm-carte" id="${escapeHtml(p.cle || '')}">
  <div class="pm-tete">
    ${p.logo ? `<img class="pm-logo" src="${escapeHtml(p.logo)}" alt="${escapeHtml(p.nom || '')}" width="120" height="120" loading="lazy">` : ''}
    <div>
      <h2 class="pm-nom">${escapeHtml(p.nom || '')}</h2>
      ${p.baseline ? `<p class="pm-baseline muted small">${escapeHtml(p.baseline)}</p>` : ''}
    </div>
  </div>
  ${p.description ? `<p class="pm-desc">${escapeHtml(p.description)}</p>` : ''}
  ${(p.liens || []).length ? `<ul class="pm-liens">${(p.liens || []).map((l) => `
    <li><a href="${escapeHtml(l.url)}" target="_blank" rel="noopener">${escapeHtml(l.libelle)}</a></li>`).join('')}</ul>` : ''}
  ${p.visuel ? `<figure class="pm-visuel"><img src="${escapeHtml(p.visuel)}" alt="${escapeHtml(p.visuelAlt || p.nom || '')}" loading="lazy"></figure>` : ''}
</article>`;

  const content = `
<div class="wrap">
  <nav class="breadcrumb"><a href="/">Accueil</a> <span>›</span> <span>${escapeHtml(titre)}</span></nav>

  <header class="page-head">
    <p class="kicker">Médias amis</p>
    <h1>${escapeHtml(titre)}</h1>
    ${medias.chapeau ? `<p class="lede">${escapeHtml(medias.chapeau)}</p>` : ''}
  </header>

  ${liste.length
    ? `<div class="pm-liste">${liste.map(carte).join('')}</div>`
    : '<p class="g-avis">Aucun partenaire n\'est encore renseigné.</p>'}

  ${nav.partenaires ? `<p class="g-note muted small">
    Vous cherchez plutôt les producteurs dont Tandem TV diffuse les émissions ?
    <a href="/autres-programmes/">Voir les autres programmes de l'antenne</a>.
  </p>` : ''}

  <p class="g-note muted small">
    Les médias extérieurs qui citent ou reprennent nos émissions sont recensés
    à part&nbsp;: <a href="/dans-les-medias/">Tandem TV dans les médias</a>.
  </p>
</div>`;

  return layout({
    config,
    categories,
    nav,
    buildTime,
    title: titre,
    description: `Les médias avec lesquels ${config.siteName} collabore : ${liste.map((p) => p.nom).join(', ')}.`,
    canonical: '/partenaires/',
    bodyClass: 'page-medias',
    content,
    jsonLd: breadcrumbLd(config, [
      { name: 'Accueil', path: '/' },
      { name: titre, path: '/partenaires/' },
    ]),
  });
}


/**
 * Page « Stories du jour » : les images 9:16 prêtes à publier.
 *
 * Pourquoi cette page existe : Meta n'autorise AUCUN sticker sur une story
 * déposée par l'API — ni lien, ni sondage, ni mention. Une story publiée
 * automatiquement serait donc muette, sans rien à toucher. Michael a tranché le
 * 9 août 2026 : le site fabrique l'image, lui la publie depuis l'application et
 * y pose le lien vers YouTube.
 *
 * Cette page est donc un outil, pas une page de site : elle s'ouvre sur un
 * téléphone, on y enregistre l'image d'un appui long, on copie l'adresse, et
 * l'on passe dans Instagram. Elle n'est ni dans les menus, ni dans le plan du
 * site, ni indexable — c'est une page de coulisses.
 */
export function storiesPage({ config, categories, nav, stories = [], buildTime }) {
  const carte = (e) => `
<article class="st-carte" data-id="${escapeHtml(e.id)}">
  <img class="st-image" src="/insta/story-${escapeHtml(e.id)}.jpg" alt="" loading="lazy" width="1080" height="1920">
  <div class="st-corps">
    <p class="st-rubrique">${escapeHtml(e.rubrique || '')}</p>
    <h2 class="st-titre">${escapeHtml(e.titre || '')}</h2>
    <p class="st-actions">
      <button class="st-partager" type="button" hidden
        data-image="/insta/story-${escapeHtml(e.id)}.jpg"
        data-titre="${escapeHtml(e.titre || '')}">Partager vers Instagram</button>
      <a class="st-telecharger" href="/insta/story-${escapeHtml(e.id)}.jpg" download="story-${escapeHtml(e.id)}.jpg">Enregistrer l'image</a>
      <button class="st-masquer" type="button">Masquer</button>
    </p>
    <p class="st-lien">
      <input class="st-champ" type="text" readonly value="${escapeHtml(e.youtube || '')}" aria-label="Adresse YouTube">
      <button class="st-copier" type="button" data-lien="${escapeHtml(e.youtube || '')}">Copier</button>
    </p>
  </div>
</article>`;

  const content = `
<div class="wrap">
  <header class="page-head">
    <p class="kicker">Coulisses</p>
    <h1>Stories prêtes à publier</h1>
    <p class="lede">Sur téléphone, <strong>Partager vers Instagram</strong> envoie l'image
    directement dans l'application. Copiez l'adresse YouTube avant, puis posez le sticker
    <strong>Lien</strong> sur la story et collez-la. Meta interdit aux outils extérieurs de
    poser ce sticker : c'est le seul geste qui ne peut pas être automatisé.</p>
    <p class="lede small muted">Le bouton de partage n'apparaît que sur les appareils qui le
    permettent ; ailleurs, « Enregistrer l'image » fait le même travail en deux temps.
    <strong>Masquer</strong> écarte une proposition que vous ne publierez pas — sur cet
    appareil seulement, et sans rien envoyer nulle part.</p>
  </header>

  <p id="st-retablir" class="st-retablir muted small" hidden>
    Des propositions sont masquées. <button id="st-tout-remontrer" type="button" class="st-lien-bouton">Tout réafficher</button>
  </p>

  ${stories.length
    ? `<div class="st-liste">${stories.map(carte).join('')}</div>`
    : '<p class="g-avis">Aucune story disponible pour le moment.</p>'}

  <p id="st-vide" class="g-avis" hidden>Toutes les propositions sont masquées.</p>
</div>
<script>
(function () {
  var CLE = 'tandem-stories-masquees';

  function masquees() {
    try { return JSON.parse(localStorage.getItem(CLE) || '[]'); } catch (e) { return []; }
  }
  function enregistrer(liste) {
    try { localStorage.setItem(CLE, JSON.stringify(liste.slice(-60))); } catch (e) { /* mode privé */ }
  }

  // Les propositions ecartees restent ecartees, sur CET appareil seulement.
  // Rien n'est envoye nulle part : le site est fabrique d'avance et ne sait
  // pas ce que Michael a choisi de publier.
  function appliquer() {
    var cachees = masquees(), reste = 0;
    document.querySelectorAll('.st-carte').forEach(function (c) {
      var off = cachees.indexOf(c.dataset.id) !== -1;
      c.hidden = off;
      if (!off) reste++;
    });
    var barre = document.getElementById('st-retablir');
    if (barre) barre.hidden = cachees.length === 0;
    var vide = document.getElementById('st-vide');
    if (vide) vide.hidden = reste !== 0;
  }

  // Le partage natif accepte-t-il un fichier ? Sur iPhone oui, et la feuille de
  // partage propose Instagram directement — c'est le chemin le plus court :
  // un appui, et l'image arrive dans les stories sans passer par les Photos.
  var partageFichiers = !!(navigator.canShare && navigator.share);
  if (partageFichiers) {
    document.querySelectorAll('.st-partager').forEach(function (b) { b.hidden = false; });
  }

  document.addEventListener('click', function (ev) {
    var copier = ev.target.closest('.st-copier');
    if (copier) {
      navigator.clipboard.writeText(copier.dataset.lien).then(function () {
        var avant = copier.textContent;
        copier.textContent = 'Copié'; copier.classList.add('ok');
        setTimeout(function () { copier.textContent = avant; copier.classList.remove('ok'); }, 1600);
      });
      return;
    }

    var cacher = ev.target.closest('.st-masquer');
    if (cacher) {
      var carte = cacher.closest('.st-carte');
      var liste = masquees();
      if (liste.indexOf(carte.dataset.id) === -1) liste.push(carte.dataset.id);
      enregistrer(liste); appliquer();
      return;
    }

    if (ev.target.id === 'st-tout-remontrer') {
      enregistrer([]); appliquer();
      return;
    }

    var part = ev.target.closest('.st-partager');
    if (part) {
      var avant = part.textContent;
      part.textContent = 'Préparation…'; part.disabled = true;
      fetch(part.dataset.image).then(function (r) { return r.blob(); }).then(function (blob) {
        var f = new File([blob], 'story.jpg', { type: 'image/jpeg' });
        if (navigator.canShare && !navigator.canShare({ files: [f] })) throw new Error('fichier refusé');
        return navigator.share({ files: [f], title: part.dataset.titre });
      }).catch(function () {
        // Partage refuse ou annule : on ne dit rien, l'utilisateur a toujours
        // le bouton « Enregistrer l'image » juste a cote.
      }).then(function () {
        part.textContent = avant; part.disabled = false;
      });
    }
  });

  appliquer();
})();
</script>`;

  return layout({
    config,
    categories,
    nav,
    buildTime,
    title: 'Stories prêtes à publier',
    description: 'Page de coulisses.',
    canonical: '/story/',
    bodyClass: 'page-stories',
    robots: 'noindex, nofollow',
    // Sans le manifeste de l'application. Sinon « Ajouter a l'ecran d'accueil »
    // sur iPhone suit le `start_url` du manifeste — la racine du site — et le
    // raccourci retombe sur l'accueil au lieu de cette page. Constate par
    // Michael le 9 aout 2026.
    sansManifeste: true,
    content,
  });
}

// =====================================================================
// PAGE DE DONS — /dons/   (1er octobre 2026)
//
// Document AUTONOME, comme annonceursPage() : il ne passe pas par layout().
// Raison identique (sa feuille de style redefinit :root, body, h2, section),
// et une seconde qui lui est propre : l'annexe A du dossier de campagne
// impose « aucun menu, aucun lien vers le site, aucune sortie possible ».
// Une page de collecte qui offre une porte de sortie la voit empruntee.
// Elle n'a donc ni en-tete ni pied de site, volontairement.
//
// LE TEXTE S'INSPIRE DE LA VIDEO, IL NE LA RECOPIE PAS (Michael, 01/10/2026 :
// « je t'ai dit de t'inspirer, pas de remplir la page avec ce texte... il faut
// donner envie aux gens de faire un don »). Premiere version essayee : le
// script colle tel quel, trois paragraphes de recit sombre avant la moindre
// raison de donner. Une page de collecte n'est pas un sous-titrage : celui qui
// arrive ici a deja vu la video, ou la verra plus bas. Il lui faut, en vingt
// secondes, de quoi avoir ENVIE. D'ou : une promesse en tete, trois lignes sur
// l'urgence, la video, ce que l'argent finance, les montants. La seule phrase
// reprise mot pour mot est la derniere, en pied de page, parce qu'elle conclut
// mieux que tout ce qu'on pourrait ecrire a la place.
//
// SANS SOMME NI ECHEANCE (Michael, 28/12/2026) : « 200 000 NIS d'ici le
// 4 novembre » etait depasse. L'appel aux dons est desormais permanent.
//
// CE QUI N'Y FIGURE PAS, ET POURQUOI : aucun compteur (rien ne le met a jour
// automatiquement, et l'annexe dit « le compteur ne ment jamais »), aucun
// chiffre d'audience (ceux du dossier datent du 29 aout et doivent etre
// remesures), aucun taux de reduction d'impot (a faire relire par NETSAH),
// aucune contrepartie promise aux donateurs (non arretees). Chacun de ces
// blocs a sa place prete dans la page.
// =====================================================================
export function donsPage({ config }) {
  const racine = config.siteUrl.replace(/\/$/, '');
  const url = `${racine}/dons/`;
  const titre = 'Soutenir Tandem TV';
  const description = 'Donnez-nous les moyens de nous battre pour Israël et le monde juif. Tandem TV, la chaîne francophone d’Israël, '
    + 'a besoin de votre soutien : faites un don, ponctuel ou mensuel.';
  const LIEN = 'https://www.helloasso.com/associations/netsah/formulaires/13';
  const VIDEO = 'ES0iGnJ27ho';

  const analytics = [
    config.analytics?.cloudflareToken
      ? `<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${escapeHtml(config.analytics.cloudflareToken)}"}'></script>`
      : '',
    config.analytics?.plausibleDomain
      ? `<script defer data-domain="${escapeHtml(config.analytics.plausibleDomain)}" src="https://plausible.io/js/script.js"></script>`
      : '',
    config.analytics?.gaMeasurementId
      ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${escapeHtml(config.analytics.gaMeasurementId)}"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${escapeHtml(config.analytics.gaMeasurementId)}');</script>`
      : '',
  ].join('');

  // CHIFFRES DU BLOC « LA CHAINE EN CHIFFRES » — releves le 01/10/2026 dans
  // YouTube Studio, onglet Donnees analytiques, periode « Depuis toujours »
  // (4 juillet 2016 au 30 septembre 2026), capture transmise par Michael :
  //   vues          2 091 695  -> « 2,1 millions »
  //   abonnes          13 958  -> « pres de 14 000 » (compteur temps reel)
  //   visionnage      200,8 k heures -> « 200 000 heures »
  // Le nombre d'emissions en ligne (« + de 1 000 ») vient du catalogue
  // publie, deja affiche sur /sponsoring/. A remesurer avant la campagne
  // publique : ces chiffres ne peuvent que monter, ils restent donc justes,
  // mais ils vieillissent.
  //
  // Sans montants (Michael, 01/10/2026) : la page dit a quoi sert l'argent,
  // pas combien va ou. Le chiffrage reste dans le dossier de campagne.
  const postes = [
    ['Montage et post-production', 'Montage, habillage, sous-titrage'],
    ['Technique', 'Caméras, son, lumière, régie, entretien'],
    ['Diffusion et hébergement', 'Serveurs, stockage, sauvegardes'],
    ['Communication', 'Campagne, réseaux sociaux, visuels'],
  ];

  // L'AVANTAGE FISCAL, CHIFFRE (01/10/2026). NETSAH est une association
  // FRANCAISE et delivre un recu fiscal au titre de l'article 200 du CGI --
  // confirme par Bruno Lellouche, rapporte par Michael. Taux general de
  // reduction d'impot sur le revenu : 66 % du don, dans la limite de 20 % du
  // revenu imposable (impots.gouv.fr, verifie le 01/10/2026). Un don de
  // 100 euros coute donc reellement 34 euros.
  //
  // C'est l'argument le plus fort de la page et il y manquait. Les montants
  // (100 / 200 / 500 / 1 000) sont des exemples, pas des paliers imposes : le
  // formulaire laisse le montant libre, et chaque ligne mene au meme endroit.
  const TAUX_REDUCTION = 0.66;
  const EXEMPLES_DON = [100, 200, 500, 1000];
  const euros = (n) => n.toLocaleString('fr-FR').replace(/\u00a0|,/g, '\u202f');

  const questions = [
    ['Qui encaisse mon don ?',
      'Votre don va à <b>Tandem TV</b>, via l’association <b>NETSAH</b>. Le paiement passe par HelloAsso, '
      + 'plateforme française de paiement pour les associations.'],
    ['Et pour un reçu ?',
      'C’est NETSAH qui vous adresse les documents correspondants. '
      + 'Pour toute question sur votre reçu, écrivez-nous à <b>contact@tandemtv.org</b>.'],
    ['Puis-je donner autrement que par carte ?',
      'Oui. Écrivez-nous à <b>contact@tandemtv.org</b> et nous vous indiquons la marche à suivre.'],
    ['Puis-je donner tous les mois ?',
      'Oui. Le formulaire propose <b>« Don mensuel »</b> à côté de « Don ponctuel ». Un don régulier, '
      + 'même modeste, est ce qui nous aide le plus : il nous permet de programmer la production sur '
      + 'plusieurs mois au lieu de la décider semaine par semaine.'],
    ['HelloAsso prend-elle une commission ?',
      'Non, aucune. Au moment du paiement, HelloAsso vous proposera une contribution volontaire à son '
      + 'propre fonctionnement : elle est modifiable, et peut être ramenée à zéro sans que cela change '
      + 'quoi que ce soit à votre don.'],
  ];

  const partageTexte = encodeURIComponent('Une guerre de l’information fait rage. Tandem TV y répond, depuis Israël, en français. Répondez avec nous :');
  const partageUrl = encodeURIComponent(url);

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(titre)} — Tandem TV</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Tandem TV">
<meta property="og:url" content="${url}">
<meta property="og:title" content="Donnez-nous les moyens de nous battre pour Israël et le monde juif">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:image" content="${racine}/assets/partage.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/assets/favicon.png" sizes="any">
<style>
:root{--brand:#180058;--brand-soft:#2c1a7a;--accent:#2b5fd9;--accent-dk:#1d47ab;--rouge:#c8102e;
      --bg:#fbfaf7;--bg-soft:#f4f1ea;--surface:#fff;--line:#e4dfd3;--text:#15123a;--muted:#6a6455}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--text);
     font:17px/1.62 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;
     -webkit-text-size-adjust:100%}
.wrap{max-width:720px;margin:0 auto;padding:0 20px}
/* Menu de la page (01/10/2026). L'annexe A du dossier de campagne demandait
   « aucune sortie possible » ; Michael a tranche l'inverse : la page doit etre
   reliee au site comme les autres. La barre reste donc volontairement sobre et
   discrete -- elle existe, elle n'attire pas l'oeil. */
.barre{background:var(--brand);border-bottom:1px solid rgba(255,255,255,.14)}
.barre .wrap{display:flex;align-items:center;gap:16px;overflow-x:auto;
             padding-top:9px;padding-bottom:9px}
.barre a{color:#fff;text-decoration:none;font-size:14px;font-weight:600;
         white-space:nowrap;opacity:.82}
.barre a:hover{opacity:1}
.barre-marque{display:flex;align-items:center;opacity:1}
.barre-marque img{height:22px;width:auto;display:block}
h1,h2{letter-spacing:-.5px;font-weight:800}
section{padding:40px 0}
section.alt{background:var(--bg-soft)}

h2{font-size:25px;margin:0 0 14px}
.chapo{color:var(--muted);font-size:16px;margin:0 0 20px}
.hero{background:linear-gradient(160deg,var(--brand),var(--brand-soft) 60%,#3a2599);color:#fff;padding:30px 0 34px}
.hero .marque{display:flex;align-items:center;gap:10px;margin:0 0 22px}
.hero .marque img{height:34px;width:auto;display:block}
.hero .marque span{text-transform:uppercase;letter-spacing:2.4px;font-size:11.5px;font-weight:700;opacity:.75}
.hero h1{font-size:31px;line-height:1.14;margin:0 0 16px;max-width:19ch}
.hero p.lede{font-size:18px;line-height:1.5;opacity:.94;margin:0 0 22px}
.cta{display:block;width:100%;text-align:center;background:#fff;color:var(--brand);font-weight:800;
     font-size:19px;padding:17px 24px;border-radius:10px;text-decoration:none;box-shadow:0 8px 24px rgba(0,0,0,.26)}
.cta.sombre{background:var(--rouge);color:#fff}
.sousbouton{margin:10px 0 0;font-size:13.5px;opacity:.78;text-align:center}
.chiffres{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.chiffres div{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:16px 12px;text-align:center}
.chiffres b{display:block;font-size:22px;font-weight:800;color:var(--brand);line-height:1.15}
.chiffres span{display:block;font-size:13px;color:var(--muted);margin-top:5px;line-height:1.35}
.video{position:relative;padding-top:56.25%;border-radius:14px;overflow:hidden;background:#000;
       box-shadow:0 14px 36px rgba(0,0,0,.22)}
.video-tete{margin:0 0 10px;box-shadow:0 18px 44px rgba(0,0,0,.45);
            outline:1px solid rgba(255,255,255,.18);outline-offset:-1px}
.sondemande{margin:0 0 24px;font-size:13.5px;opacity:.72;text-align:center}
.video iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
.fiscal{margin:26px 0 0;background:var(--surface);border:1px solid var(--line);
        border-radius:12px;padding:20px 20px 16px}
.fiscal-tete{margin:0 0 14px;font-size:15.5px;line-height:1.55}
.fiscal-liste{list-style:none;margin:0 0 12px;padding:0}
.fiscal-liste li{border-top:1px solid var(--line)}
.fiscal-liste a{display:flex;justify-content:space-between;gap:12px;align-items:baseline;
                padding:11px 2px;text-decoration:none;color:var(--text);font-size:16px}
.fiscal-liste a:hover{color:var(--accent-dk)}
.fiscal-liste b{color:var(--brand)}
.fiscal-reste b{color:var(--rouge)}
.fiscal-note{margin:0;font-size:13px;line-height:1.55;color:var(--muted)}
.postes{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:0}
.postes div{background:var(--surface);border:1px solid var(--line);border-radius:12px;
            padding:18px 16px}
.postes b{display:block;font-size:16px;font-weight:800;line-height:1.25;margin:0 0 5px}
.postes span{display:block;color:var(--muted);font-size:14px;line-height:1.45}
details{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:14px 16px;margin:0 0 9px}
details[open]{border-color:var(--accent)}
summary{cursor:pointer;font-weight:700;font-size:16px;list-style:none}
summary::-webkit-details-marker{display:none}
summary::after{content:"+";float:right;color:var(--accent);font-weight:800;font-size:20px;line-height:1}
details[open] summary::after{content:"–"}
details p{margin:11px 0 0;font-size:15.5px;color:#39365c}
.pied{background:var(--brand);color:#fff;padding:34px 0 38px;font-size:14.5px;line-height:1.6}
.pied .derniere{font-size:27px;font-weight:800;letter-spacing:-.5px;margin:0 0 22px;line-height:1.15}
.pied p{margin:0 0 9px;opacity:.86}
.pied b{opacity:1}
.partage{margin:26px 0 20px;padding:18px 0 0;border-top:1px solid rgba(255,255,255,.22)}
.partage p{margin:0 0 11px;font-weight:700;opacity:1}
.partage a{display:inline-block;margin:0 8px 8px 0;padding:9px 15px;border-radius:8px;
           border:1px solid rgba(255,255,255,.4);color:#fff;text-decoration:none;font-size:14.5px;font-weight:600}
@media (min-width:700px){
  .hero{padding:52px 0 56px}
  .hero h1{font-size:42px;max-width:21ch}
  .hero p.lede{font-size:20px}
  .cta{display:block;width:-moz-fit-content;width:fit-content;min-width:320px;
       margin-left:auto;margin-right:auto}
  section{padding:56px 0}
  h2{font-size:30px}
  .chiffres{grid-template-columns:repeat(3,1fr)}
  .postes{grid-template-columns:repeat(4,1fr)}
  .pied .derniere{font-size:34px}
}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
</style>
${analytics}
</head>
<body>

<nav class="barre" aria-label="Menu">
  <div class="wrap">
    <a class="barre-marque" href="/"><img src="/assets/logo.png" alt="Tandem TV" width="96" height="27"></a>
    <a href="/">Accueil</a>
    <a href="/emissions/">Les émissions</a>
    <a href="/grille/">La grille</a>
    <a href="/sponsoring/">Sponsoring</a>
  </div>
</nav>

<header class="hero">
  <div class="wrap">
    <p class="marque"><img src="/assets/logo.png" alt="Tandem TV" width="120" height="34"><span>Canal 14 &middot; Annatel</span></p>
    <h1>Donnez-nous les moyens de nous battre pour Israël et le monde juif</h1>
    <p class="lede">Quand Israël est attaqué en dehors du champ de bataille, il faut répondre. Avec des faits, des arguments, des analyses justes et précises. C’est ce que fait Tandem TV, en français, depuis Israël — et c’est vous qui le rendez possible.</p>

    <div class="video video-tete">
      <iframe src="https://www.youtube-nocookie.com/embed/${VIDEO}?autoplay=1&amp;mute=1&amp;playsinline=1&amp;rel=0&amp;cc_load_policy=0&amp;modestbranding=1"
              title="Tandem TV — appel aux dons"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerpolicy="strict-origin-when-cross-origin"
              allowfullscreen></iframe>
    </div>
    <p class="sondemande">Cliquez sur la vidéo pour activer le son.</p>

    <a class="cta" href="${LIEN}" rel="noopener">Faire un don</a>
    <p class="sousbouton">Paiement sécurisé par HelloAsso &middot; au profit de Tandem TV, via l’association NETSAH</p>
  </div>
</header>


<section>
  <div class="wrap">
    <h2>La chaîne en chiffres</h2>
    <div class="chiffres">
      <div><b>24 h/24</b><span>une grille continue, tous les jours</span></div>
      <div><b>Canal 14</b><span>du bouquet Annatel</span></div>
      <div><b>+ de 1 000</b><span>émissions en ligne</span></div>
      <div><b>2,1 millions</b><span>de vues sur YouTube</span></div>
      <div><b>près de 14 000</b><span>abonnés YouTube</span></div>
      <div><b>200 000 heures</b><span>de programmes regardées</span></div>
    </div>
  </div>
</section>


<section>
  <div class="wrap">
    <h2>Ce que votre don finance</h2>
    <div class="postes">
${postes.map(([nom, detail]) => `      <div><b>${nom}</b><span>${detail}</span></div>`).join('\n')}
    </div>
  </div>
</section>

<section class="alt">
  <div class="wrap">
    <h2>Faire un don</h2>
    <p class="chapo">Le montant est libre, ponctuel ou chaque mois. Un don mensuel, même
      modeste, vaut mieux qu’un grand geste unique : il nous permet de produire au lieu
      d’improviser.</p>
    <a class="cta sombre" href="${LIEN}" rel="noopener">Faire un don</a>

    <div class="fiscal">
      <p class="fiscal-tete">Votre don ouvre droit à un reçu fiscal et à une réduction
        d’impôt de 66 %. Autrement dit :</p>
      <ul class="fiscal-liste">
${EXEMPLES_DON.map((m) => `        <li><a href="${LIEN}" rel="noopener"><span>Je donne <b>${euros(m)} €</b></span><span class="fiscal-reste">me coûte <b>${euros(Math.round(m * (1 - TAUX_REDUCTION)))} €</b></span></a></li>`).join('\n')}
      </ul>
      <p class="fiscal-note">Réduction d’impôt sur le revenu en France, dans la limite de
        20 % du revenu imposable. Le reçu vous est adressé par NETSAH. Si vous êtes
        imposable en Israël, l’avantage existe aussi, sous un autre régime :
        écrivez-nous à <b>contact@tandemtv.org</b>.</p>
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <h2>Écouter plutôt que regarder</h2>
    <p class="chapo">Les émissions sont aussi en podcast, gratuitement.</p>
    <p>Neuf émissions, plus de deux cent vingt épisodes — entretiens, éditos, histoire et
      patrimoine — sur Apple Podcasts, bientôt sur Spotify et Deezer. En voiture, en marchant,
      sans l’image : <a href="https://www.tandemtv.net/tandem-radio/" rel="noopener">tandemtv.net/tandem-radio</a></p>
  </div>
</section>

<section>
  <div class="wrap">
    <h2>Vos questions</h2>
    <p class="chapo">Et le reste par courriel : <b>contact@tandemtv.org</b></p>
${questions.map(([q, r]) => `    <details><summary>${q}</summary><p>${r}</p></details>`).join('\n')}
  </div>
</section>

<footer class="pied">
  <div class="wrap">
    <p class="derniere">Ne restez pas spectateur.</p>
    <a class="cta" href="${LIEN}" rel="noopener">Faire un don</a>
    <div class="partage">
      <p>Partagez cette vidéo. C’est gratuit, et c’est utile.</p>
      <a href="https://wa.me/?text=${partageTexte}%20${partageUrl}" rel="noopener nofollow" target="_blank">WhatsApp</a>
      <a href="https://www.facebook.com/sharer/sharer.php?u=${partageUrl}" rel="noopener nofollow" target="_blank">Facebook</a>
      <a href="https://x.com/intent/tweet?text=${partageTexte}&url=${partageUrl}" rel="noopener nofollow" target="_blank">X</a>
      <a href="mailto:?subject=Tandem%20TV&body=${partageTexte}%20${partageUrl}" rel="noopener nofollow">Courriel</a>
    </div>
    <p>Collecte organisée au profit de <b>Tandem TV</b>, via l’association <b>NETSAH</b>.</p>
    <p>Une question ? <b>contact@tandemtv.org</b></p>
  </div>
</footer>

</body>
</html>`;
}

// -----------------------------------------------------------------------------
// LA PAGE DU FLASH INFO (3 decembre 2026)
//
// POURQUOI ELLE NE PASSE PAS PAR LA SECTION « jt ».
// data/accueil.json porte une section « jt » qui filtre les videos YouTube
// dont le titre correspond a « Flash Info Tandem TV ». Elle ne peut rien
// afficher tant que les flashs ne sont pas sur YouTube -- et quand ils y
// seront, deux editions sur trois partiront en NON REPERTORIE, invisibles
// de l'API publique que le site interroge. En passant par « jt », la page
// n'afficherait qu'une edition sur trois.
//
// D'ou cette page alimentee directement par data/flash/*.json, ecrits par
// scripts/tandem360/flash_vers_le_site.py, avec les videos servies depuis
// une « release » du depot. Aucune dependance a YouTube.
//
// TROIS ETATS DE RELECTURE, PAS DEUX. « relu » vaut true, false ou null :
// valide par un humain, parti par la regle du filet, ou pas encore passe a
// l'antenne. On ne dit pas d'une edition a venir qu'elle n'a pas ete relue.
// -----------------------------------------------------------------------------

// Les libellés de moment vivent dans src/editions.mjs (LIBELLE_MOMENT), avec
// la raison pour laquelle ils ne portent plus d'heure depuis le 13/12/2026.
const JOURS_FLASH = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS_FLASH = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet',
  'août', 'septembre', 'octobre', 'novembre', 'décembre'];

export function dateFlashEnFrancais(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return `${JOURS_FLASH[d.getUTCDay()]} ${d.getUTCDate()} ${MOIS_FLASH[d.getUTCMonth()]}`;
}

export function dureeFlash(s) {
  if (!s && s !== 0) return '';
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return m ? `${m} min ${String(r).padStart(2, '0')} s` : `${r} s`;
}

/** Le bandeau de relecture. Null n'affiche RIEN : une edition a venir n'a
 *  pas « manque » sa relecture, elle n'y est pas encore arrivee. */
// GARDEE, MAIS PLUS AFFICHEE (04/12/2026).
// « relu avant diffusion » ne figure plus sur la page publique : la mention
// n'est pas credible sur son propre site, et son autre valeur -- « diffuse
// sans relecture » -- est une information d'atelier qu'aucun media n'affiche
// a ses lecteurs. Le champ « relu » reste dans les donnees et dans le
// rapport interne, ou il sert vraiment.
// Cette fonction n'est plus appelee. Elle est conservee telle quelle : la
// regle des trois etats qu'elle porte a ete payee cher, et on la retrouvera
// ici le jour ou on en aura de nouveau besoin.
function mentionRelecture(relu) {
  if (relu === true) return '<span class="flash-relu" title="Texte validé par un humain avant diffusion">relu avant diffusion</span>';
  if (relu === false) return '<span class="flash-nonrelu" title="Parti à l’heure dite sans validation humaine : les contrôles automatiques n’avaient rien à redire">diffusé sans relecture</span>';
  return '';
}

function lecteurFlash(ed, { principal = false } = {}) {
  const src = ed.videos && ed.videos['16x9'];
  if (!src) return '';
  return `<video class="flash-video" controls preload="${principal ? 'metadata' : 'none'}" playsinline
    src="${escapeHtml(src)}"${principal ? '' : ' loading="lazy"'}></video>`;
}

function sujetsFlash(ed) {
  const t = (ed.titres || []).filter(Boolean);
  if (!t.length) return '';
  return `<ol class="flash-sujets">${t.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ol>`;
}

function texteFlash(ed) {
  if (!ed.texte) return '';
  const paras = String(ed.texte).split(/\r?\n+/).map((x) => x.trim()).filter(Boolean);
  if (!paras.length) return '';
  return `<details class="flash-texte"><summary>Lire le texte intégral</summary>
    ${paras.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}</details>`;
}

/**
 * Le nom d'une édition, en texte brut : « jeudi 10 décembre · Flash de la
 * soirée ».
 *
 * PLUS D'HEURE DEPUIS LE 13 DÉCEMBRE 2026. Elle disait « édition du soir
 * (19h30) » ; le dépôt n'arrive pas à l'heure d'antenne, et un titre qui
 * annonce 12h30 à 10h53 se contredit tout seul sous les yeux du lecteur. Le
 * détail et la décision sont dans LIBELLE_MOMENT (src/editions.mjs).
 *
 * EXPORTÉE DEPUIS LE 10 DÉCEMBRE, pour que la lettre hebdomadaire nomme une
 * édition comme la page du site la nomme. Deux formulations divergeraient le
 * jour où l'une des deux serait corrigée.
 *
 * Elle rend du TEXTE, pas du HTML : l'appelant échappe. La version précédente
 * échappait le moment à l'intérieur alors que son unique appelant échappait
 * déjà le tout — un double échappement sans conséquence sur « matin / midi /
 * soir », mais qui aurait mordu le jour où le libellé change.
 *
 * Le jour et le moment sont lus dans les champs s'ils y sont, et dans le slug
 * sinon : une édition relue sur le disque les porte tous les deux, une fiche
 * reconstruite peut n'avoir que son nom.
 */
export function titreEdition(ed) {
  const slug = String((ed && ed.slug) || '');
  const moment = String((ed && ed.moment) || slug.slice(11) || '');
  const jour = String((ed && ed.date) || slug.slice(0, 10) || '');
  const quand = jour ? dateFlashEnFrancais(jour) : '';
  const libelle = libelleMoment(moment);
  const quoi = libelle ? `Flash ${libelle}` : '';
  return [quand, quoi].filter(Boolean).join(' · ');
}

function enteteEdition(ed) {
  return titreEdition(ed);
}

function carteFlash(ed, { principal = false, site = '', partage = {} } = {}) {
  // Ni duree ni nombre de mots sur la carte : Michael, 14/12/2026.
  // LE BOUTON EST DANS LA CARTE, PAS EN BAS DE PAGE (11 décembre 2026).
  // La notification mène sur l'ancre d'UNE édition précise. Un bouton posé
  // en pied de page porterait toujours le texte de la DERNIÈRE édition :
  // ouvrir la notification de midi après le dépôt du soir aurait partagé le
  // soir. Ici, chaque carte porte son propre message, et ils ne peuvent pas
  // se mélanger.
  return `
<article class="flash-carte${principal ? ' flash-principal' : ''}" id="e-${escapeHtml(ed.slug || '')}">
  <h${principal ? '2' : '3'} class="flash-titre">${escapeHtml(enteteEdition(ed))}</h${principal ? '2' : '3'}>
  ${lecteurFlash(ed, { principal })}
  ${sujetsFlash(ed)}
  ${principal ? texteFlash(ed) : ''}
  <p class="flash-envoyer">${boutonWhatsApp(ed, { site, echapper: escapeHtml, video: partage[ed.slug] || '' })}</p>
</article>`;
}

export function flashPage({ config, categories, nav, editions = [], videosPartage = {}, buildTime }) {
  const triees = [...editions].sort((a, b) => String(b.slug).localeCompare(String(a.slug)));
  const derniere = triees[0] || null;
  const memeJour = derniere
    ? triees.filter((e) => e.date === derniere.date && e.slug !== derniere.slug)
    : [];
  const avant = derniere
    ? triees.filter((e) => e.date !== derniere.date)
    : [];

  const racine = config.siteUrl.replace(/\/$/, '');
  const partage = `${racine}/flash/`;
  const social = config.social || {};
  const liens = [
    social.youtube ? `<a href="${escapeHtml(social.youtube)}">YouTube</a>` : '',
    social.instagram ? `<a href="${escapeHtml(social.instagram)}">Instagram</a>` : '',
    social.whatsapp ? `<a href="${escapeHtml(social.whatsapp)}">WhatsApp</a>` : '',
    // La page du Flash n'avait AUCUN lien Facebook, alors que c'est la
    // page la plus visitee et que la Page publie le Flash tous les soirs.
    social.facebookPage ? `<a href="${escapeHtml(social.facebookPage)}">Facebook</a>` : '',
    '<a href="/grille/">La grille de Tandem TV</a>',
    // Ce lien menait a /installer/, qui explique comment poser l'icone sur
    // l'ecran d'accueil -- pas comment recevoir les alertes. Le bouton est
    // maintenant sur cette page meme ; on renvoie vers la page qui reunit
    // TOUTES les facons de suivre, et plus vers un mode d'emploi d'installation.
    '<a href="/suivre/#alertes">Toutes les façons de suivre</a>',
  ].filter(Boolean).join(' · ');

  const content = `
<div class="wrap">
  <nav class="breadcrumb"><a href="/">Accueil</a> <span>›</span> <span>Flash Info</span></nav>
  <header class="page-head">
    <h1>Le Flash Info</h1>
    <p class="lede">Trois éditions par jour sur Tandem Radio et le canal 14 :
      <strong>7h30</strong>, <strong>12h30</strong> et <strong>19h30</strong>.
      L’essentiel de l’actualité israélienne en deux minutes et demie.</p>
  </header>

  ${derniere ? carteFlash(derniere, { principal: true, site: config.siteUrl, partage: videosPartage }) : `
  <p class="flash-vide">Aucune édition disponible pour le moment.</p>`}

  <section class="flash-section flash-alertes" id="alertes">
    <h2>Être prévenu à chaque édition</h2>
    <p>Une notification sur votre appareil dès qu'une édition est en ligne, et un
      clic vous ramène ici. Aucun compte, aucune adresse e-mail&nbsp;; vous pouvez
      arrêter quand vous voulez, d'un clic au même endroit.</p>
    ${zoneAlertes({
    libelleOff: 'Recevoir le Flash Info',
    libelleOn: 'Ne plus recevoir le Flash Info',
    retour: 'la page du Flash Info',
  })}
  </section>

  <div class="flash-partage">
    <a class="btn" href="${escapeHtml(`https://wa.me/?text=${encodeURIComponent(`Le Flash Info de Tandem TV : ${partage}`)}`)}">Partager la page</a>
    <a class="btn" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(partage)}">Partager sur Facebook</a>
    <button class="btn" type="button" data-copier="${escapeHtml(partage)}">Copier le lien</button>
  </div>

  ${memeJour.length ? `
  <section class="flash-section">
    <h2>Les autres éditions du jour</h2>
    <div class="flash-grille">${memeJour.map((e) => carteFlash(e, { site: config.siteUrl, partage: videosPartage })).join('')}</div>
  </section>` : ''}

  ${avant.length ? `
  <section class="flash-section">
    <h2>Les éditions précédentes</h2>
    <div class="flash-grille">${avant.map((e) => carteFlash(e, { site: config.siteUrl, partage: videosPartage })).join('')}</div>
  </section>` : ''}

  <section class="flash-section flash-suivre">
    <h2>Suivre le Flash Info</h2>
    <p>${liens}</p>
  </section>
</div>
<script>
document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-copier]');
  if (!b) return;
  var t = b.getAttribute('data-copier');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(t).then(function () {
      var a = b.textContent; b.textContent = 'Lien copié';
      setTimeout(function () { b.textContent = a; }, 2000);
    }, function () {});
  }
});
</script>`;

  return layout({
    config, categories, nav, buildTime,
    title: 'Le Flash Info',
    description: 'Trois éditions par jour de l’actualité israélienne, en français : '
      + '7h30, 12h30 et 19h30 sur Tandem Radio et le canal 14.',
    canonical: '/flash-info/',
    bodyClass: 'page-flash',
    content,
  });
}

/**
 * LE BLOC « TANDEM TV DANS LES MEDIAS », pose par {{rayonnement}} dans
 * content/dans-les-medias.md.
 *
 * POURQUOI DES CARTES ET NON UNE LISTE. La premiere version alignait des
 * lignes de texte : juste, mesurable, et parfaitement austere. Michael :
 * « je trouve cette page austere ». Une page qui doit montrer que la chaine
 * compte ne peut pas ressembler a un releve comptable.
 *
 * LA CHARTE EST SUIVIE A LA LETTRE, et elle dit « tenue de journal » : angles
 * presque droits (--radius vaut 3px), creme plutot que blanc, et LE ROUGE
 * RESERVE AU FILET EDITORIAL -- « rubriques, a la une ». Une citation
 * journalistique independante EST la une de cette page : c'est la seule chose
 * qui y porte du rouge. Les reprises, elles, restent sobres.
 *
 * AUCUNE IMAGE EXTERIEURE. Un logo de media se chargerait depuis un serveur
 * tiers, qui verrait passer chacun de vos lecteurs -- la page de
 * confidentialite promet le contraire. Le monogramme est donc dessine ici,
 * en CSS, a partir du nom : rien ne sort du site.
 */
export function blocRayonnement(references = [],
  { categories: libelles = {}, logos = new Map() } = {}) {
  if (!references.length) {
    return '<p class="muted">Cette rubrique se remplit à mesure que des médias '
      + 'extérieurs citent ou reprennent nos émissions. Rien n’y est publié '
      + 'avant d’avoir été vérifié à la source.</p>';
  }

  // LE MONOGRAMME. Deux lettres au plus, tirees du nom du media. Les articles
  // et les extensions de domaine sont ecartes : « L'Orient Today » donne OT et
  // non LO, « Kabyle.com » donne K.
  const monogramme = (nom = '') => {
    const mots = nom
      .replace(/\.(com|fr|info|net|org|co\.il)\b/gi, '')
      .split(/[\s—–-]+/)
      .map((m) => m.replace(/^[L’'D’'](?=[A-ZÀ-Ý])/i, ''))
      .filter((m) => m && !/^(le|la|les|de|du|des|et|the|sur)$/i.test(m));
    if (!mots.length) return '?';
    if (mots.length === 1) return mots[0].slice(0, 2).toUpperCase();
    return (mots[0][0] + mots[1][0]).toUpperCase();
  };

  // La couleur se deduit du nom, donc elle ne bouge jamais pour un meme media.
  // Les cinq teintes sortent toutes de la charte : aucune n'est inventee.
  const TEINTES = ['var(--brand)', 'var(--accent-dk)', 'var(--brand-soft)',
    'var(--accent)', 'var(--muted)'];
  const teinteDe = (nom = '') => {
    let n = 0;
    for (let k = 0; k < nom.length; k += 1) n = (n * 31 + nom.charCodeAt(k)) % 9973;
    return TEINTES[n % TEINTES.length];
  };

  const annees = [...new Set(references
    .map((r) => (r.date_publication || '').slice(0, 4)).filter(Boolean))]
    .sort().reverse();
  const cats = [...new Set(references.map((r) => r.categorie).filter(Boolean))].sort();
  const medias = new Set(references.map((r) => r.media).filter(Boolean));
  const pays = new Set(references.map((r) => r.pays).filter(Boolean));
  const unes = references.filter((r) => r.categorie === 'A').length;

  const carte = (r) => {
    const une = r.categorie === 'A';
    const date = r.date_publication
      ? `<time datetime="${escapeHtml(r.date_publication)}">${escapeHtml(
        new Date(`${r.date_publication}T12:00:00Z`).toLocaleDateString('fr-FR',
          { day: 'numeric', month: 'long', year: 'numeric' }),
      )}</time>`
      : '<span class="muted">date non précisée</span>';
    const lien = r.url
      ? `<a href="${escapeHtml(r.url)}" rel="noopener nofollow" target="_blank">${
        escapeHtml(r.titre || 'Voir la publication')}</a>`
      : escapeHtml(r.titre || '');
    // La recherche se fait sur ce texte, en minuscules et sans accents : qui
    // tape « goldin » doit trouver « Stéphane Goldin ».
    const cherchable = [r.media, r.titre, r.resume, ...(r.personnes || [])]
      .filter(Boolean).join(' ')
      .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    return `    <li class="rp-item${une ? ' rp-item--une' : ''}"
        data-annee="${escapeHtml((r.date_publication || '').slice(0, 4))}"
        data-categorie="${escapeHtml(r.categorie || '')}"
        data-cherche="${escapeHtml(cherchable)}">
      ${une ? '<p class="rp-une">À la une</p>' : ''}
      <div class="rp-tete">
        ${logos.get(r.domaine)
    ? `<span class="rp-logo rp-logo--image"><img src="/assets/medias/rayonnement/${
      escapeHtml(logos.get(r.domaine))}" alt="" loading="lazy" decoding="async"></span>`
    : `<span class="rp-logo" aria-hidden="true" style="background:${teinteDe(r.media || '')}">${
      escapeHtml(monogramme(r.media || ''))}</span>`}
        <span class="rp-media">${escapeHtml(r.media || '')}<br>
          <span class="rp-date">${date}</span></span>
      </div>
      <p class="rp-titre">${lien}</p>
      ${r.resume ? `<p class="rp-resume">${escapeHtml(r.resume)}</p>` : ''}
      <p class="rp-pied"><span class="rp-cat">${escapeHtml(libelles[r.categorie] || '')}</span>${
  r.url_tandemtv ? ` <a class="rp-emission" href="${escapeHtml(r.url_tandemtv)}">voir l’émission</a>` : ''}${
  // La copie d'archive, quand elle existe. Elle ne remplace pas le lien
  // d'origine -- on envoie toujours le lecteur chez le media d'abord -- mais
  // elle reste la le jour ou la page meurt (section 11).
  /^https?:\/\//.test(r.archive || '') ? ` <a class="rp-archive" href="${
    escapeHtml(r.archive)}" rel="noopener nofollow" target="_blank">copie d’archive${
    r.date_archive ? ` du ${escapeHtml(r.date_archive)}` : ''}</a>` : ''}</p>
    </li>`;
  };

  const chiffre = (n, mot) =>
    `<div class="rp-chiffre"><strong>${n}</strong><span>${mot}</span></div>`;

  return `<section class="revue-presse" id="revue-presse">
  <div class="rp-chiffres">
    ${chiffre(references.length, references.length > 1 ? 'publications' : 'publication')}
    ${chiffre(medias.size, medias.size > 1 ? 'médias' : 'média')}
    ${chiffre(pays.size, pays.size > 1 ? 'pays' : 'pays')}
    ${chiffre(annees.length ? annees[annees.length - 1] : '—', 'depuis')}
    ${unes ? chiffre(unes, unes > 1 ? 'citations en une' : 'citation en une') : ''}
  </div>

  <div class="rp-filtres">
    <label class="rp-champ">
      <span class="muted small">Rechercher un média ou une personnalité</span>
      <input type="search" id="rp-q" autocomplete="off" placeholder="Goldin, Blast, Mehenni…">
    </label>
    <label class="rp-champ">
      <span class="muted small">Année</span>
      <select id="rp-annee">
        <option value="">Toutes les années</option>
        ${annees.map((a) => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join('\n        ')}
      </select>
    </label>
    <label class="rp-champ">
      <span class="muted small">Nature de la mention</span>
      <select id="rp-cat">
        <option value="">Toutes</option>
        ${cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(libelles[c] || c)}</option>`).join('\n        ')}
      </select>
    </label>
  </div>
  <p class="rp-compte muted small" id="rp-compte" role="status">${references.length} mention${
  references.length > 1 ? 's' : ''} affichée${references.length > 1 ? 's' : ''}.</p>
  <ul class="rp-liste">
${references.map(carte).join('\n')}
  </ul>
  <script>
  /* Les filtres fonctionnent sans serveur : tout est deja dans la page. Si le
     script ne part pas, la liste reste entiere et lisible -- un filtre casse
     ne doit jamais cacher le contenu. */
  (function () {
    var q = document.getElementById('rp-q');
    var an = document.getElementById('rp-annee');
    var ca = document.getElementById('rp-cat');
    var compte = document.getElementById('rp-compte');
    var items = [].slice.call(document.querySelectorAll('.rp-item'));
    if (!q || !items.length) return;
    function sansAccent(s) {
      return s.normalize ? s.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '') : s;
    }
    function filtrer() {
      var texte = sansAccent(q.value || '').toLowerCase().trim();
      var annee = an ? an.value : '';
      var cat = ca ? ca.value : '';
      var vus = 0;
      items.forEach(function (li) {
        var ok = (!texte || li.dataset.cherche.indexOf(texte) !== -1)
          && (!annee || li.dataset.annee === annee)
          && (!cat || li.dataset.categorie === cat);
        li.hidden = !ok;
        if (ok) vus++;
      });
      if (compte) {
        compte.textContent = vus === 0
          ? 'Aucune mention ne correspond à cette recherche.'
          : vus + ' mention' + (vus > 1 ? 's' : '') + ' affichée' + (vus > 1 ? 's' : '') + '.';
      }
    }
    [q, an, ca].forEach(function (el) {
      if (el) { el.addEventListener('input', filtrer); el.addEventListener('change', filtrer); }
    });
  })();
  </script>
</section>`;
}

/**
 * {{radio-direct}} -- le lecteur de Tandem Radio en continu, sur la page
 * /tandem-radio/.
 *
 * 24 decembre 2026 : Michael vise 25 auditeurs en moyenne au 31 mars, et la
 * campagne de lancement a besoin d'UN lien a donner partout. Premiere version
 * le meme jour (une simple barre audio) ; Michael : « il y a juste une barre
 * de son, c'est un peu light, il faut illustrer ». D'ou ce lecteur dans le
 * style de l'app : image de l'emission en cours, titre, avancement, et la
 * suite du programme.
 *
 * Sources, toutes deja publiques et deja lues par l'app iPhone :
 *  - config.app.radioASuivre : le JSON publie par le programmateur du Mac mini
 *    (en_cours avec debut/fin, prochains) ;
 *  - config.app.radioEnDirect : le titre en cours chez Radiolize, en secours ;
 *  - l'image : la meme logique que l'app (voir visuel() plus bas), avec
 *    /app/emissions.json, /search.json, config.app.radioPochettes et
 *    config.app.radioPortraits.
 * preload="none" : rien ne se telecharge avant l'appui sur lecture. Si une
 * source ne repond pas, le lecteur garde ce qu'il a et le son marche quand meme.
 */
export function lecteurRadio(app = {}) {
  if (!app.radioFlux) return '';
  const nom = escapeHtml(app.radioNom || 'Tandem Radio');
  const conf = JSON.stringify({
    flux: app.radioFlux,
    enDirect: app.radioEnDirect || '',
    aSuivre: app.radioASuivre || '',
    pochettes: app.radioPochettes || {},
    portraits: app.radioPortraits || {},
  }).replace(/</g, '\\u003c');
  return `<section class="rl" aria-label="${nom} en direct">
<style>
.rl{--rl-bg1:#180058;--rl-bg2:#2c1a7a;margin:1.5rem 0 2rem;border-radius:20px;overflow:hidden;color:#fff;background:linear-gradient(160deg,var(--rl-bg1),var(--rl-bg2));box-shadow:0 18px 40px rgba(24,0,88,.25);font-family:var(--font,system-ui)}
.rl *{box-sizing:border-box}
.rl .rl__haut{display:grid;grid-template-columns:minmax(0,380px) 1fr;gap:1.6rem;padding:1.6rem;align-items:center}
.rl .rl__img{position:relative;aspect-ratio:16/9;border-radius:14px;overflow:hidden;background:#0f0040 url(/assets/logo.png) center/70% no-repeat;box-shadow:0 10px 30px rgba(0,0,0,.35)}
.rl .rl__img img{width:100%;height:100%;object-fit:cover;display:block;transition:opacity .4s}
.rl .rl__img img.carre,.rl .rl__suite .rl__mini.carre{object-fit:contain;background:#0f0040}
.rl .rl__pastille{display:inline-flex;align-items:center;gap:.45rem;background:#c8102e;color:#fff;font-weight:700;font-size:.78rem;letter-spacing:.06em;padding:.32rem .8rem;border-radius:99px}
.rl .rl__pastille i{width:.55rem;height:.55rem;border-radius:50%;background:#fff;animation:rl-pouls 1.6s infinite}
@keyframes rl-pouls{0%,100%{opacity:1}50%{opacity:.25}}
.rl .rl__marque{margin:.9rem 0 .2rem;font-size:.8rem;letter-spacing:.14em;text-transform:uppercase;color:#68a0f8;font-weight:700}
.rl .rl__emission{font-family:inherit;margin:0;font-size:1.55rem;line-height:1.2;font-weight:800;color:#fff;border:0;padding:0}
.rl .rl__titre{margin:.35rem 0 0;font-size:1.02rem;line-height:1.45;color:rgba(255,255,255,.85);min-height:1.45em}
.rl .rl__barre{margin-top:1rem;height:5px;border-radius:9px;background:rgba(255,255,255,.18);overflow:hidden}
.rl .rl__barre span{display:block;height:100%;width:0;background:#68a0f8;transition:width 1s linear}
.rl .rl__heures{display:flex;justify-content:space-between;font-size:.78rem;color:rgba(255,255,255,.6);margin-top:.3rem;min-height:1em}
.rl .rl__cmd{display:flex;align-items:center;gap:1.1rem;margin-top:1.1rem}
.rl .rl__play{flex:none;width:68px;height:68px;border-radius:50%;border:0;background:#fff;color:#180058;cursor:pointer;display:grid;place-items:center;box-shadow:0 8px 22px rgba(0,0,0,.3);transition:transform .15s}
.rl .rl__play:hover{transform:scale(1.06)}
.rl .rl__play svg{width:28px;height:28px}
.rl .rl__play .rl-pause{display:none}
.rl.joue .rl__play .rl-lire{display:none}
.rl.joue .rl__play .rl-pause{display:block}
.rl .rl__ondes{flex:none;display:flex;align-items:center;gap:4px;height:38px}
.rl .rl__ondes b{width:5px;height:30%;border-radius:4px;background:#68a0f8;opacity:.55}
.rl .rl__ondes b:nth-child(even){background:#fff}
.rl.joue .rl__ondes b{opacity:1;animation:rl-onde 1s ease-in-out infinite}
.rl.charge .rl__ondes b{animation-duration:2.4s}
.rl .rl__ondes b:nth-child(2n){animation-delay:-.3s}.rl .rl__ondes b:nth-child(3n){animation-delay:-.6s}.rl .rl__ondes b:nth-child(5n){animation-delay:-.15s}
@keyframes rl-onde{0%,100%{height:20%}50%{height:100%}}
.rl .rl__etat{white-space:nowrap;font-size:.85rem;color:rgba(255,255,255,.7)}
.rl .rl__suite{background:rgba(0,0,0,.18);padding:1.1rem 1.6rem 1.3rem}
.rl .rl__suite h3{font-family:inherit;margin:0 0 .7rem;font-size:.8rem;letter-spacing:.14em;text-transform:uppercase;color:#68a0f8;border:0;padding:0}
.rl .rl__suite ol{list-style:none;margin:0;padding:0;display:grid;gap:.55rem}
.rl .rl__suite li{display:grid;grid-template-columns:3.2rem 96px 1fr;gap:.8rem;align-items:center;margin:0}
.rl .rl__suite time{font-weight:700;font-variant-numeric:tabular-nums;color:#fff}
.rl .rl__suite .rl__mini{width:96px;height:54px;border-radius:9px;object-fit:cover;background:#0f0040 url(/assets/logo.png) center/80% no-repeat}
.rl .rl__suite li>div{min-width:0}
.rl .rl__suite strong{display:block;color:#fff;font-size:.95rem;line-height:1.3}
.rl .rl__suite span{display:block;color:rgba(255,255,255,.7);font-size:.85rem;line-height:1.35;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media (max-width:640px){.rl .rl__haut{grid-template-columns:1fr;gap:1.1rem;padding:1.2rem}.rl .rl__emission{font-size:1.3rem}.rl .rl__suite{padding:1rem 1.2rem}.rl .rl__ondes b:nth-child(n+11){display:none}.rl .rl__suite li{grid-template-columns:2.9rem 72px 1fr;gap:.65rem}.rl .rl__suite .rl__mini{width:72px;height:40px}}
</style>
<div class="rl__haut">
  <div class="rl__img"><img id="rl-img" alt="" hidden></div>
  <div>
    <span class="rl__pastille"><i></i>EN DIRECT</span>
    <p class="rl__marque">${nom} · 24 h sur 24</p>
    <h3 class="rl__emission" id="rl-emission">${nom}</h3>
    <p class="rl__titre" id="rl-titre" aria-live="polite">Interviews et Flash Info à chaque heure</p>
    <div class="rl__barre"><span id="rl-avance"></span></div>
    <div class="rl__heures"><span id="rl-debut"></span><span id="rl-fin"></span></div>
    <div class="rl__cmd">
      <button class="rl__play" id="rl-play" type="button" aria-label="Écouter ${nom}">
        <svg class="rl-lire" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
        <svg class="rl-pause" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>
      </button>
      <div class="rl__ondes" aria-hidden="true">${'<b></b>'.repeat(16)}</div>
      <span class="rl__etat" id="rl-etat">Appuyez pour écouter</span>
    </div>
  </div>
</div>
<div class="rl__suite" id="rl-suite" hidden>
  <h3>À suivre</h3>
  <ol id="rl-liste"></ol>
</div>
<audio id="rl-audio" preload="none"></audio>
<noscript><p style="padding:0 1.6rem 1.4rem"><a style="color:#fff" href="${escapeHtml(app.radioFlux)}">Écouter ${nom}</a></p></noscript>
<script>
(function () {
  var C = ${conf};
  var $ = function (id) { return document.getElementById(id); };
  var bloc = document.querySelector('.rl'), audio = $('rl-audio');
  var enCours = null, prochainsVus = [];
  // Meme logique que l'app iPhone (Contenu.visuelRadio) : 1) la pochette
  // choisie a la main (Solal Fakiel, Flash Info, Breslev...) ; 2) la vignette
  // de l'EPISODE diffuse, retrouve par les mots de son titre ; 3) a defaut,
  // le portrait de l'animateur ; sinon le logo. Jamais la vignette d'un autre
  // episode (Michael, 18/12 et 24/12).
  function simpl(t) { return (t || '').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/\\u2019/g, "'").replace(/\\u2014/g, '-').replace(/\\u2026/g, '...').trim(); }
  function mots(t) { return t.split(/[^a-z0-9]+/).filter(function (m) { return m.length >= 4; }); }
  var emissions = [], videos = [];
  var pochettes = Object.keys(C.pochettes).map(function (k) { return [simpl(k), C.pochettes[k]]; });
  var portraits = Object.keys(C.portraits).map(function (k) { return [simpl(k), C.portraits[k]]; });
  function episode(t, em) {
    var sujet = t, n = simpl(em.titre);
    [n].concat(n.split(' - ')).forEach(function (m) { sujet = sujet.split(m).join(' '); });
    var ms = {}; mots(sujet).forEach(function (m) { ms[m] = 1; });
    var nb = Object.keys(ms).length; if (!nb) return null;
    var seul = nb === 1, best = null, bs = 0;
    videos.forEach(function (v) {
      if (seul && v.s !== em.slug) return;
      var tv = {}; mots(simpl(v.t)).forEach(function (m) { tv[m] = 1; });
      var k = Object.keys(tv), c = 0; Object.keys(ms).forEach(function (m) { if (tv[m]) c++; });
      var sc = c / nb + (v.s === em.slug ? 0.1 : 0) - Math.max(0, k.length - nb) * 0.001;
      if (sc > bs) { bs = sc; best = v; }
    });
    return bs >= 0.6 ? best : null;
  }
  function visuel(emission, titre) {
    var t = simpl([emission, titre].filter(Boolean).join(' - '));
    if (!t) return null;
    for (var i = 0; i < pochettes.length; i++) if (t.indexOf(pochettes[i][0]) >= 0) return { src: pochettes[i][1], carre: true };
    var cands = emissions.filter(function (e) {
      var n = simpl(e.titre); if (n.length < 4) return false;
      if (t.indexOf(n) >= 0) return true;
      return n.split(' - ').some(function (m) { return m.length >= 6 && t.indexOf(m) >= 0; });
    }).sort(function (x, y) { return y.titre.length - x.titre.length; });
    var e = cands[0];
    if (e) {
      var v = episode(t, e);
      // Titre change sur YouTube depuis la diffusion : l'invite (apres le
      // dernier « | ») suffit, dans la meme emission.
      var inv = titre && titre.indexOf('|') >= 0 ? simpl(titre.split('|').pop()) : '';
      if (!v && inv.length >= 6) v = videos.filter(function (x) { return x.s === e.slug && simpl(x.t).indexOf(inv) >= 0; })[0];
      if (v && v.n) return { src: v.n };
    }
    for (var j = 0; j < portraits.length; j++) if (t.indexOf(portraits[j][0]) >= 0) return { src: portraits[j][1] };
    return null;
  }
  Promise.all([
    fetch('/app/emissions.json').then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }),
    fetch('/search.json').then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }),
  ]).then(function (l) { emissions = l[0] || []; videos = l[1] || []; if (enCours) afficher(enCours); suite(prochainsVus); });
  function hm(d) { var x = new Date(d); return isNaN(x) ? '' : x.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' }); }
  function poserImage(el, vis, petite) {
    if (!vis) { el.hidden = true; el.removeAttribute('src'); return; }
    var src = petite ? vis.src.replace('maxresdefault', 'mqdefault') : vis.src;
    el.classList.toggle('carre', !!vis.carre);
    el.onload = function () { if (el.naturalWidth <= 120 && /maxresdefault/.test(el.src)) el.src = el.src.replace('maxresdefault', 'hqdefault'); };
    if (el.getAttribute('src') !== src) el.src = src;
    el.hidden = false;
  }
  function afficher(e) {
    enCours = e;
    $('rl-emission').textContent = e.emission || ${JSON.stringify(app.radioNom || 'Tandem Radio')};
    $('rl-titre').textContent = e.titre || (e.genre === 'flash' ? 'Le point sur l’actualité' : '');
    poserImage($('rl-img'), visuel(e.emission, e.titre));
    avancer();
  }
  function avancer() {
    var e = enCours; if (!e || !e.debut || !e.fin) { $('rl-avance').style.width = '0'; $('rl-debut').textContent = ''; $('rl-fin').textContent = ''; return; }
    var a = Date.parse(e.debut), b = Date.parse(e.fin), p = Math.max(0, Math.min(1, (Date.now() - a) / (b - a)));
    $('rl-avance').style.width = (p * 100).toFixed(1) + '%';
    $('rl-debut').textContent = hm(e.debut); $('rl-fin').textContent = hm(e.fin);
  }
  function suite(l) {
    prochainsVus = l || [];
    var ol = $('rl-liste'); ol.textContent = '';
    (l || []).slice(0, 4).forEach(function (x) {
      var li = document.createElement('li'), t = document.createElement('time'), im = document.createElement('img'), d = document.createElement('div'), s = document.createElement('strong'), sp = document.createElement('span');
      t.textContent = hm(x.debut); im.className = 'rl__mini'; im.alt = ''; im.loading = 'lazy';
      poserImage(im, visuel(x.emission, x.titre), true);
      s.textContent = x.emission || ''; sp.textContent = x.titre || (x.genre === 'flash' ? 'Le point sur l’actualité' : '');
      d.appendChild(s); d.appendChild(sp); li.appendChild(t); li.appendChild(im); li.appendChild(d); ol.appendChild(li);
    });
    $('rl-suite').hidden = !ol.children.length;
  }
  function secours() {
    if (!C.enDirect) return;
    fetch(C.enDirect, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      var s = d && d.now_playing && d.now_playing.song; if (s) afficher({ emission: s.artist, titre: s.title });
    }).catch(function () {});
  }
  function maj() {
    if (!C.aSuivre) return secours();
    fetch(C.aSuivre, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (!d || !d.en_cours) return secours();
      afficher(d.en_cours); suite(d.prochains || (d.a_suivre ? [d.a_suivre] : []));
    }).catch(secours);
  }
  maj(); setInterval(maj, 30000); setInterval(avancer, 5000);
  function etat(t) { $('rl-etat').textContent = t; }
  $('rl-play').addEventListener('click', function () {
    if (!audio.paused) { audio.pause(); audio.removeAttribute('src'); audio.load(); bloc.classList.remove('joue', 'charge'); etat('Appuyez pour écouter'); $('rl-play').setAttribute('aria-label', 'Écouter'); return; }
    audio.src = C.flux; bloc.classList.add('joue', 'charge'); etat('Connexion…');
    audio.play().catch(function () { bloc.classList.remove('joue', 'charge'); etat('Lecture impossible, réessayez'); });
  });
  audio.addEventListener('playing', function () { bloc.classList.remove('charge'); etat('En écoute'); $('rl-play').setAttribute('aria-label', 'Pause'); });
  audio.addEventListener('waiting', function () { bloc.classList.add('charge'); etat('Connexion…'); });
  audio.addEventListener('error', function () { if (audio.getAttribute('src')) { bloc.classList.remove('joue', 'charge'); etat('Flux indisponible, réessayez'); } });
})();
</script>
</section>`;
}
