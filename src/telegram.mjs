// -----------------------------------------------------------------------------
// LE FLASH SUR TELEGRAM.
//
// Michael, 11 décembre : « j'aimerais aussi qu'on avance sur les groupes
// whatsapp et telegram pour la diffusion automatique des flashs ».
//
// LA DESTINATION, MESURÉE LE 11 DÉCEMBRE À 19h10 DEPUIS LE MAC MINI :
// « Tandem TV », supergroupe public @tandem_tv, identifiant -1001348773737,
// 259 membres, permissions des membres à 2/15 — personne n'y écrit, ils ne
// peuvent que réagir. Le bot @TandemTVbot y est administrateur, ce qui le
// dispense de ces restrictions. Les quatre prérequis ont été vérifiés avant
// qu'une ligne de ce module soit écrite.
//
// POURQUOI ICI ET PAS SUR LE MAC MINI. Le jeton a d'abord été posé sur le
// mini, au nom de D-31. C'était la mauvaise maison : le dépôt d'une édition
// déclenche DÉJÀ Facebook, la notification et le contrôle du site, en 40 à 47
// secondes mesurées quatre jours de suite, depuis une machine qui n'est ni le
// MacBook ni le mini. Telegram appartient à cette famille-là. C'est le même
// événement, le même journal, et c'est plus indépendant des deux Macs que ce
// que D-31 demandait, pas moins.
//
// ON N'ENVOIE PAS LE FICHIER, ON ENVOIE SON ADRESSE. Telegram va chercher la
// vidéo sur R2 tout seul : « pass an HTTP URL as a String for Telegram to get
// a video from the Internet ». Rien ne transite par le runner. MAIS cette
// voie est plafonnée : « 5 MB max size for photos and 20 MB max for other
// types of content », contre 50 Mo en téléversement. Les éditions mesurées le
// 11 décembre pèsent de 8,2 à 11,6 Mo — on est dessous, et on le VÉRIFIE
// quand même avant chaque envoi, parce qu'un jour une édition sera plus
// longue et l'envoi échouerait sans qu'on sache pourquoi.
// -----------------------------------------------------------------------------

import { titreEdition } from './render.mjs';
import { ancreEdition } from './push.mjs';

/** Le canal, tel qu'il s'inscrit au journal. */
export const CANAL = 'telegram';

/**
 * Le format de vidéo qu'on publie, et son repli.
 *
 * LA VERTICALE DEPUIS LE 24 DÉCEMBRE 2026. Michael : « sur telegram je préfère
 * que tu envoies le flash vertical plutôt qu'horizontal ». C'est la version
 * allégée faite pour WhatsApp (720x1280, moins de 15 Mo) : celle d'origine
 * dépasse souvent 20 Mo, et Telegram la montre alors avec un aperçu gris.
 * Si elle manque, l'horizontale part : mieux vaut un Flash couché que rien.
 */
export const FORMAT = 'whatsapp';
export const FORMAT_DE_REPLI = '16x9';

/** « 0-1024 characters after entities parsing » (sendVideo). */
export const LEGENDE_MAX = 1024;

/** « 20 MB max for other types of content » quand on passe une adresse. */
export const PAR_ADRESSE_MAX = 20 * 1024 * 1024;

/** « 50 MB for other files » quand on téléverse. */
export const PAR_TELEVERSEMENT_MAX = 50 * 1024 * 1024;

/** Les trois voies possibles, plus l'aveu d'ignorance. */
export const PAR_ADRESSE = 'adresse';
export const PAR_TELEVERSEMENT = 'televersement';
export const TROP_LOURDE = 'trop-lourde';
export const POIDS_INCONNU = 'poids-inconnu';

/**
 * Échappe pour le mode HTML de Telegram.
 *
 * La documentation n'en demande que trois, et en demander plus casserait les
 * balises qu'on pose nous-mêmes. Les apostrophes et les guillemets passent
 * tels quels dans une légende.
 */
export function echapper(texte) {
  return String(texte ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** L'adresse de la vidéo, ou null. On ne devine aucun autre format. */
export function videoDe(fiche, formats = [FORMAT, FORMAT_DE_REPLI]) {
  const v = (fiche && fiche.videos) || {};
  return [].concat(formats).map((f) => v[f])
    .find((url) => typeof url === 'string' && /^https?:\/\//.test(url)) || null;
}

/** L'adresse de l'édition sur le site, ancre comprise. */
export function lienEdition(site, slug) {
  const base = String(site || '').replace(/\/+$/, '');
  const ancre = ancreEdition(slug).replace(/^id="/, '').replace(/"$/, '');
  return `${base}/flash-info/#${ancre}`;
}

/** « 2 min 31 s », ou rien si la durée est absente ou absurde. */
export function duree(secondes) {
  const n = Number(secondes);
  if (!Number.isFinite(n) || n <= 0) return '';
  const m = Math.floor(n / 60);
  const s = Math.round(n % 60);
  return m ? `${m} min ${String(s).padStart(2, '0')} s` : `${s} s`;
}

/**
 * La légende du message.
 *
 * ELLE DIT EXACTEMENT CE QUE DIT LA PAGE. Le titre vient de `titreEdition`,
 * la même fonction qui écrit l'en-tête sur le site : deux formulations qui
 * divergeraient finiraient par se contredire (R-25).
 *
 * SI ELLE DÉPASSE, ON RETIRE DES SUJETS, ON NE COUPE PAS AU MILIEU D'UN MOT.
 * Une légende tronquée à 1024 caractères par Telegram couperait n'importe où,
 * y compris au milieu d'une balise — et le message partirait en erreur.
 */
export function legende(fiche, { site = '', max = LEGENDE_MAX } = {}) {
  const titre = `<b>${echapper(titreEdition(fiche))}</b>`;
  const sujets = (Array.isArray(fiche && fiche.titres) ? fiche.titres : [])
    .map((t) => String(t || '').trim())
    .filter(Boolean);
  // Ni duree ni nombre de mots dans le message : Michael, 14/12/2026,
  // « inutile de noter la duree et le nombre de mots dans le message pour
  // le flash ».
  const pied = '';
  const lien = fiche && fiche.slug ? lienEdition(site, fiche.slug) : '';

  const assembler = (liste) => [
    titre,
    '',
    ...liste.map((t) => `• ${echapper(t)}`),
    ...(liste.length ? [''] : []),
    ...(pied ? [echapper(pied)] : []),
    ...(lien ? [lien] : []),
  ].join('\n');

  let retenus = sujets.slice();
  let texte = assembler(retenus);
  while (texte.length > max && retenus.length > 0) {
    retenus = retenus.slice(0, -1);
    texte = assembler(retenus);
  }
  // Même sans aucun sujet, le titre et le lien doivent tenir. S'ils ne
  // tiennent pas, c'est que quelque chose est anormal : on rend quand même,
  // et l'appelant refusera d'envoyer plutôt que d'envoyer un message coupé.
  return { texte, sujets_gardes: retenus.length, sujets_total: sujets.length };
}

/**
 * Par quelle voie envoyer, selon le poids annoncé par R2.
 *
 * `octets` vaut null quand R2 n'a pas répondu ou n'a pas dit le poids. NE PAS
 * SAVOIR N'EST PAS « C'EST PETIT » : on le dit, et l'appelant décide. C'est la
 * même règle que pour la liste R2 ce matin — un garde-fou qui prend
 * « inconnu » pour « bon » ne garde rien.
 */
export function voieDEnvoi(octets) {
  const n = Number(octets);
  if (!Number.isFinite(n) || n <= 0) return POIDS_INCONNU;
  if (n <= PAR_ADRESSE_MAX) return PAR_ADRESSE;
  if (n <= PAR_TELEVERSEMENT_MAX) return PAR_TELEVERSEMENT;
  return TROP_LOURDE;
}

/** Les raisons de ne pas envoyer, nommées une fois pour toutes. */
export const ENVOYER = 'envoyer';
export const DEJA_PUBLIEE = 'deja-publiee';
export const SANS_VIDEO = 'sans-video';
export const PERIMEE = 'perimee';
export const AGE_INCONNU = 'age-inconnu';
export const LEGENDE_TROP_LONGUE = 'legende-trop-longue';

/**
 * Faut-il envoyer cette édition ?
 *
 * Toutes les raisons de refus sont ici, dans une fonction pure qu'on peut
 * éprouver sans réseau. L'ordre compte : « déjà publiée » passe avant tout le
 * reste, parce que le pire défaut possible est le doublon — Michael, règle
 * permanente : « Ne jamais provoquer de double publication. »
 */
export function faut_il_envoyer({
  fiche, dejaPublie = false, fraicheur = null, legende_longueur = 0,
  max = LEGENDE_MAX,
} = {}) {
  if (!fiche || !fiche.slug) return { envoyer: false, pourquoi: SANS_VIDEO };
  if (dejaPublie) return { envoyer: false, pourquoi: DEJA_PUBLIEE };
  if (!videoDe(fiche)) return { envoyer: false, pourquoi: SANS_VIDEO };
  if (fraicheur === 'perimee') return { envoyer: false, pourquoi: PERIMEE };
  if (fraicheur === 'age-inconnu') return { envoyer: false, pourquoi: AGE_INCONNU };
  if (Number(legende_longueur) > Number(max)) {
    return { envoyer: false, pourquoi: LEGENDE_TROP_LONGUE };
  }
  return { envoyer: true, pourquoi: ENVOYER };
}

/** Ce qu'on dit d'un refus, en français, pour le journal et pour l'écran. */
export function quoiDire(pourquoi, quoi = '') {
  const ed = quoi ? ` (${quoi})` : '';
  switch (pourquoi) {
    case ENVOYER: return `prête à partir${ed}`;
    case DEJA_PUBLIEE: return `déjà publiée sur Telegram${ed} — on ne redouble pas`;
    case SANS_VIDEO: return `aucune vidéo dans la fiche${ed} — rien à envoyer`;
    case PERIMEE: return `édition périmée${ed} — on ne publie pas une actualité d'hier`;
    case AGE_INCONNU: return `âge indéterminable${ed} — on s'abstient plutôt que de deviner`;
    case LEGENDE_TROP_LONGUE: return `légende trop longue${ed} — Telegram la couperait`;
    default: return `refus non nommé (${pourquoi})${ed}`;
  }
}

/**
 * Le corps de la requête sendVideo, prêt à être posté en JSON.
 *
 * On ne met JAMAIS le jeton ici : il va dans l'adresse, et l'adresse ne doit
 * apparaître dans aucune trace. C'est la règle qu'on s'est donnée ce soir en
 * sondant le canal.
 */
export function corpsSendVideo({ destination, video, legende: texte }) {
  return {
    chat_id: String(destination),
    video: String(video),
    caption: String(texte || ''),
    parse_mode: 'HTML',
    supports_streaming: true,
    // Dites à Telegram pour la verticale, qui ne doit pas s'afficher déformée.
    ...(/whatsapp\.mp4/.test(String(video)) ? dimensions(video) : {}),
  };
}

/** Les dimensions, lues dans le nom du fichier. Sans elles, un envoi du fichier
 * lui-même peut s'afficher déformé. */
export function dimensions(url) {
  if (/whatsapp\.mp4(\?[^/]*)?$/.test(String(url))) return { width: 720, height: 1280 };
  if (/9x16[^/]*\.mp4$/.test(String(url))) return { width: 1080, height: 1920 };
  if (/16x9[^/]*\.mp4$/.test(String(url))) return { width: 1920, height: 1080 };
  return {};
}

/** Le même envoi que `corpsSendVideo`, avec le fichier à la place de l'adresse. */
export function formulaireSendVideo(corps, octets) {
  const f = new FormData();
  for (const [cle, valeur] of Object.entries({ ...corps, ...dimensions(corps.video) })) {
    if (cle !== 'video') f.set(cle, String(valeur));
  }
  f.set('video', new Blob([octets], { type: 'video/mp4' }), 'flash.mp4');
  return f;
}

/**
 * Que dit Telegram de sa réponse ?
 *
 * Rend `{ ok, id, detail }`. UNE RÉPONSE QUI N'EST PAS DU JSON N'EST PAS UN
 * SUCCÈS, même avec un code 200 : on a déjà vu une page d'erreur rendue en
 * HTTP 200 ailleurs dans cette chaîne.
 */
export function jugerReponse({ http, corps } = {}) {
  let o = corps;
  if (typeof corps === 'string') {
    try { o = JSON.parse(corps); } catch { o = null; }
  }
  if (!o || typeof o !== 'object') {
    return { ok: false, id: '', detail: `réponse illisible (HTTP ${http ?? '?'})` };
  }
  if (o.ok !== true) {
    const d = String(o.description || `HTTP ${http ?? '?'}`).slice(0, 200);
    return { ok: false, id: '', detail: d };
  }
  const r = o.result || {};
  const id = r.message_id != null ? String(r.message_id) : '';
  if (!id) return { ok: false, id: '', detail: 'accepté sans identifiant de message' };
  return { ok: true, id, detail: 'publié' };
}

/** L'adresse publique d'un message, quand le groupe a un nom public. */
export function adresseDuMessage(destination, messageId) {
  const d = String(destination || '');
  if (!d.startsWith('@') || !messageId) return '';
  return `https://t.me/${d.slice(1)}/${messageId}`;
}

/**
 * LES ATTENTES ENTRE DEUX ESSAIS, en millisecondes. Cinq essais en moins de
 * deux minutes. Avant le 22 décembre il n'y en avait qu'un : le Flash attendait
 * le dépôt suivant, soit une heure de retard le 16 au soir et le 21 à midi.
 */
export const REPRISES = [5000, 15000, 30000, 60000];

/** Les erreurs de `fetch`, à plat : la cause, ou chacune des causes groupées. */
function causesDe(erreur) {
  const c = erreur && erreur.cause;
  if (!c) return [];
  return Array.isArray(c.errors) && c.errors.length ? c.errors : [c];
}

/**
 * Est-on CERTAIN que la demande n'est jamais partie ?
 *
 * C'est la seule situation où l'on réessaie. Si la connexion n'a pas pu
 * s'ouvrir, Telegram n'a rien reçu et le doublon est impossible. Si elle s'est
 * coupée APRES, le message est peut-être déjà dans le groupe : on s'abstient.
 */
export function jamaisPartie(erreur) {
  const causes = causesDe(erreur);
  return causes.length > 0 && causes.every((c) => c
    && (c.syscall === 'connect' || c.syscall === 'getaddrinfo'
      || c.code === 'UND_ERR_CONNECT_TIMEOUT'));
}

/**
 * Pourquoi la connexion a échoué, en codes seulement. Jamais le message brut :
 * l'adresse de l'API contient le jeton.
 */
export function motifReseau(erreur) {
  const codes = [...new Set(causesDe(erreur).map((c) => c && c.code).filter(Boolean))];
  return codes.join(', ') || (erreur && erreur.name) || 'erreur inconnue';
}

/**
 * Poste, et recommence tant que la demande n'est jamais partie.
 *
 * `poster` rend `{ http, corps }` ou lève. Une réponse de Telegram, même un
 * refus, met fin aux essais.
 */
export async function envoyerAvecReprise({
  poster, reprises = REPRISES, dire = () => {},
  attendre = (ms) => new Promise((ok) => { setTimeout(ok, ms); }),
}) {
  for (let essai = 1; ; essai += 1) {
    try {
      const v = jugerReponse(await poster());
      return v.ok && essai > 1 ? { ...v, detail: `${v.detail} (essai ${essai})` } : v;
    } catch (e) {
      const detail = `api.telegram.org injoignable (${motifReseau(e)})`;
      if (!jamaisPartie(e)) return { ok: false, id: '', detail };
      if (essai > reprises.length) {
        return { ok: false, id: '', detail: `${detail}, ${essai} essais` };
      }
      const ms = reprises[essai - 1];
      dire(`essai ${essai}     : ${detail} — rien n'est parti, on reprend dans ${ms / 1000} s`);
      await attendre(ms);
    }
  }
}
