// -----------------------------------------------------------------------------
// Publication sur la Page Facebook de Tandem TV.
//
// POURQUOI UN MODULE SEPARE D'INSTAGRAM. Ce sont deux API différentes, qui ne
// se ressemblent qu'en surface : Instagram passe par graph.instagram.com avec
// un jeton de compte, Facebook par graph.facebook.com avec un jeton de Page.
// Les mélanger, c'est se préparer une panne où l'un tombe et où l'on cherche
// la cause chez l'autre.
//
// CE QUE CE MODULE NE FAIT PAS : il ne décide jamais de publier. Il expose de
// quoi fabriquer un message, de quoi relire ce qui est déjà en ligne, et de
// quoi envoyer — mais l'ordre vient toujours de l'appelant.
//
// LE JETON. Un jeton de Page issu d'un jeton utilisateur de longue durée
// n'expire pas (vérifié le 5 décembre 2026 : expires_at = 0). Ce n'est pas une
// raison de ne pas vérifier : un jeton peut être révoqué, et la seule preuve
// qu'il marche encore est une réponse de Meta.
// -----------------------------------------------------------------------------

const API = 'https://graph.facebook.com/v21.0';

// Le modèle par défaut. Il reste sobre : sur Facebook, le lien fabrique déjà
// une vignette et un titre. Répéter le titre dans le texte ferait doublon.
const MODELE_DEFAUT = '{titre}\n\nÀ revoir sur {site} — canal {canal} du bouquet Annatel TV.';

/**
 * Le texte de la publication.
 *
 * L'IDENTIFIANT YOUTUBE EN DERNIERE LIGNE, comme sur Instagram, et pour la
 * même raison : c'est l'empreinte que dejaPublie() relira. Un titre se
 * retouche — celui de Paul Amar l'a été le 17 novembre 2026, et la même vidéo
 * est repartie une quatrième fois parce que le garde-fou comparait des titres.
 * Un identifiant YouTube, lui, ne change jamais.
 */
export function legende(video, { config = {}, emission = '' } = {}) {
  const f = config.facebook || {};
  const tv = config.tv || {};
  let modele = f.captionTemplate || MODELE_DEFAUT;

  const rubrique = emission && emission !== config.siteName ? emission : '';
  if (!rubrique) modele = modele.replace(/\{emission\}\s*[—–-]\s*/g, '');

  const texte = modele
    .replace(/\{titre\}/g, video?.title || '')
    .replace(/\{emission\}/g, rubrique)
    .replace(/\{site\}/g, config.siteName || 'Tandem TV')
    .replace(/\{canal\}/g, tv.channelNumber || '14');

  const id = String(video?.id || '').trim();
  return id ? `${texte}\n\nyoutu.be/${id}` : texte;
}

/** L'adresse YouTube complète, celle qu'on donne à Facebook comme lien. */
export function lienDe(video) {
  const id = String(video?.id || '').trim();
  return id ? `https://www.youtube.com/watch?v=${id}` : '';
}

async function appel(url, options) {
  let reponse;
  try {
    reponse = await fetch(url, options);
  } catch (e) {
    // UNE PANNE DE RESEAU N'EST PAS UN REFUS DE META. Les confondre, c'est
    // chercher la cause au mauvais endroit.
    return { ok: false, erreur: `réseau injoignable : ${e.message}` };
  }
  let data = null;
  const brut = await reponse.text();
  try { data = JSON.parse(brut); } catch { /* laissé à null */ }
  if (!data) return { ok: false, erreur: `réponse illisible (HTTP ${reponse.status})` };
  if (data.error) {
    const e = data.error;
    return {
      ok: false,
      erreur: e.message || `erreur Meta (HTTP ${reponse.status})`,
      code: e.code,
      sousCode: e.error_subcode,
    };
  }
  if (!reponse.ok) return { ok: false, erreur: `HTTP ${reponse.status}` };
  return { ok: true, data };
}

/**
 * Qui est la Page, vue par le jeton. Sert à prouver que le jeton vit encore
 * AVANT de tenter quoi que ce soit.
 */
export async function identite({ token, pageId }) {
  if (!token) return { ok: false, erreur: 'jeton absent' };
  if (!pageId) return { ok: false, erreur: 'identifiant de Page absent' };
  const url = `${API}/${encodeURIComponent(pageId)}`
    + `?fields=id,name,category,is_published,fan_count,link`
    + `&access_token=${encodeURIComponent(token)}`;
  const r = await appel(url);
  return r.ok ? { ok: true, page: r.data } : r;
}

/** Les dernières publications de la Page, pour savoir ce qui est déjà sorti. */
export async function recentes({ token, pageId, limite = 25 } = {}) {
  const url = `${API}/${encodeURIComponent(pageId)}/posts`
    + `?fields=id,message,created_time,permalink_url&limit=${Number(limite) || 25}`
    + `&access_token=${encodeURIComponent(token)}`;
  const r = await appel(url);
  if (!r.ok) return r;
  return { ok: true, publications: Array.isArray(r.data.data) ? r.data.data : [] };
}

/**
 * Cette vidéo est-elle déjà sur la Page ?
 *
 * On cherche « youtu.be/<id> » dans le texte des publications relues. Rend
 * null — et non false — si l'on n'a PAS PU regarder : une liste qu'on n'a pas
 * pu lire ne prouve aucune absence. L'appelant doit traiter les trois états.
 */
export function dejaPublie(publications, video) {
  if (!Array.isArray(publications)) return null;
  const id = String(video?.id || '').trim();
  if (!id) return null;
  const marque = `youtu.be/${id}`;
  return publications.some((p) => String(p?.message || '').includes(marque));
}

/** Publie un message accompagné d'un lien. Irréversible. */
export async function publierLien({ token, pageId, message, link }) {
  if (!token) return { ok: false, erreur: 'jeton absent' };
  if (!pageId) return { ok: false, erreur: 'identifiant de Page absent' };
  if (!message || !String(message).trim()) return { ok: false, erreur: 'message vide' };

  const corps = new URLSearchParams({ message: String(message) });
  if (link) corps.set('link', String(link));
  corps.set('access_token', String(token));

  const r = await appel(`${API}/${encodeURIComponent(pageId)}/feed`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: corps.toString(),
  });
  if (!r.ok) return r;

  // UN IDENTIFIANT RENDU N'EST PAS UNE PUBLICATION VISIBLE. On ne le
  // prétendra pas : on rend ce que Meta a dit, et l'appelant relira la Page.
  const id = r.data?.id;
  return id ? { ok: true, id } : { ok: false, erreur: 'Meta n\'a rendu aucun identifiant' };
}

/** Relit une publication par son identifiant : la seule preuve qu'elle existe. */
export async function relire({ token, postId }) {
  const url = `${API}/${encodeURIComponent(postId)}`
    + `?fields=id,message,created_time,permalink_url`
    + `&access_token=${encodeURIComponent(token)}`;
  const r = await appel(url);
  return r.ok ? { ok: true, publication: r.data } : r;
}
