// Alertes « Me prévenir » de l'app iPhone (Michael, 26/12/2026 : « faisons ça
// dès maintenant car après on oubliera »). Un bêta-testeur voulait n'être
// prévenu que des vidéos de Jérôme, ou seulement si ça parle de l'Iran.
//
// POURQUOI PAS DES ÉTIQUETTES ONESIGNAL. L'offre gratuite n'en garde que six
// par abonné, et l'app en pose déjà quatre (sans_flash, sans_videos,
// silence_debut, silence_fin). Les choix vivent donc dans le Worker
// « tandem-sondage » (KV), et l'envoi vise les abonnés par leur identifiant.
//
// UN SUIVI = une chaîne « type:slug » :
//   e:<émission>   p:<invité>   c:<catégorie de l'app>   s:<sujet ci-dessous>
//
// LE MODE ESSAI. Tant que site.config.json push.alertes vaut "essai" (défaut),
// rien ne part chez les abonnés : seuls les identifiants listés dans
// push.alertesTesteurs reçoivent, et le journal dit qui aurait reçu.

const plier = (s) => String(s || '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[’`]/g, "'");

/** Sujets précis, reconnus dans le titre et le résumé (texte plié). */
export const SUJETS = [
  { slug: 'iran', titre: 'Iran', mots: /\biran|mollah|teheran|khamenei|pasdaran|gardiens de la revolution/ },
  { slug: 'hezbollah', titre: 'Hezbollah', mots: /hezbollah|nasrallah/ },
  { slug: 'gaza', titre: 'Hamas et Gaza', mots: /\bgaza|hamas|sinouar|sinwar/ },
  { slug: 'otages', titre: 'Otages', mots: /otage/ },
  { slug: 'liban', titre: 'Liban', mots: /\bliban/ },
  { slug: 'syrie', titre: 'Syrie', mots: /syrie|syrien|damas\b|assad/ },
  { slug: 'judee-samarie', titre: 'Judée-Samarie', mots: /judee|samarie|cisjordanie/ },
  { slug: 'antisemitisme', titre: 'Antisémitisme', mots: /antisemit|antisionis/ },
  { slug: 'alya', titre: 'Alya', mots: /\balya|aliyah|olim\b/ },
  { slug: 'tsahal', titre: 'Tsahal', mots: /tsahal|\bidf\b|reserviste|soldat/ },
];

const SUIVI = /^[ecps]:[a-z0-9-]{1,60}$/;
export const estSuivi = (s) => SUIVI.test(String(s || ''));

/** Les sujets précis d'un texte. */
export function sujetsDuTexte(...textes) {
  const t = plier(textes.join(' '));
  return SUJETS.filter((s) => s.mots.test(t)).map((s) => s.slug);
}

/**
 * Tout ce par quoi une vidéo peut être suivie.
 * `invites` : les fiches de personnes de la vidéo ({ slug }).
 * `categories` : ses catégories de l'app (slugs), si connues.
 */
export function suivisDeVideo(video, { invites = [], categories = [] } = {}) {
  const v = video || {};
  const out = new Set();
  const em = v.playlists?.[0]?.slug;
  if (em) out.add(`e:${em}`);
  for (const p of invites) if (p?.slug) out.add(`p:${p.slug}`);
  for (const c of categories) if (c) out.add(`c:${c}`);
  for (const s of sujetsDuTexte(v.title, v.description || v.resume || '')) out.add(`s:${s}`);
  return [...out].filter(estSuivi);
}

/**
 * Les abonnés à prévenir pour cette vidéo, d'après la carte du Worker
 * ({ abonné: [suivis] }). Chacun une seule fois, quel que soit le nombre de
 * suivis qui correspondent. Rend [{ abonne, raison }], raison = le 1er suivi
 * trouvé (pour le titre de l'alerte et le journal).
 */
export function aPrevenir(suivis, carte = {}) {
  const voulus = new Set(suivis);
  const out = [];
  for (const [abonne, liste] of Object.entries(carte || {})) {
    if (!Array.isArray(liste)) continue;
    const raison = liste.find((s) => voulus.has(s));
    if (raison) out.push({ abonne, raison });
  }
  return out;
}

/** Mode d'envoi : "non", "essai" (défaut) ou "oui". */
export function mode(config = {}) {
  const m = config.push?.alertes;
  return m === 'oui' || m === 'non' ? m : 'essai';
}

/**
 * Qui reçoit vraiment. En essai : seulement les testeurs (et seulement s'ils
 * suivent quelque chose qui correspond). Rend { envoyer, retenus }.
 */
export function filtrer(liste, config = {}) {
  const m = mode(config);
  if (m === 'non') return { envoyer: [], retenus: liste };
  if (m === 'oui') return { envoyer: liste, retenus: [] };
  const testeurs = new Set(config.push?.alertesTesteurs || []);
  return {
    envoyer: liste.filter((x) => testeurs.has(x.abonne)),
    retenus: liste.filter((x) => !testeurs.has(x.abonne)),
  };
}

/** Ce qu'on dit dans le titre : « Alerte · Iran », « Alerte · Jérôme Haas »… */
export function libelle(raison, { invites = [], video = {}, categories = {} } = {}) {
  const [type, slug] = String(raison).split(':');
  if (type === 's') return SUJETS.find((s) => s.slug === slug)?.titre || slug;
  if (type === 'p') return invites.find((p) => p.slug === slug)?.nom || slug;
  if (type === 'e') return video.playlists?.[0]?.title || slug;
  if (type === 'c') return categories[slug] || slug;
  return slug;
}

/** Marque des alertes chez OneSignal : hors du plafond du jour des nouveautés. */
export const NOM_ALERTE = 'alerte';

/**
 * Chabbat et fêtes (28/12). `silences` = { abonne: [début, fin] } en secondes
 * Unix, posé par l'app quand l'option est allumée. Rend des groupes à envoyer :
 * { apres: null } tout de suite, { apres: "<date ISO>" } à la fin de la fenêtre
 * (plus 5 minutes). Une fenêtre passée ou à venir ne retient rien.
 */
export function repartirSilence(ids, silences = {}, maintenant = Date.now()) {
  const t = Math.floor(maintenant / 1000);
  const tout = [];
  const parFin = new Map();
  for (const id of ids) {
    const w = silences[id];
    if (Array.isArray(w) && w.length === 2 && t >= w[0] && t < w[1]) {
      const apres = new Date((w[1] + 300) * 1000).toISOString();
      if (!parFin.has(apres)) parFin.set(apres, []);
      parFin.get(apres).push(id);
    } else tout.push(id);
  }
  const groupes = [];
  if (tout.length) groupes.push({ apres: null, ids: tout });
  for (const [apres, l] of parFin) groupes.push({ apres, ids: l });
  return groupes;
}
