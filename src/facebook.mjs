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

// Le modèle par défaut.
//
// « A VOIR », ET NON « A REVOIR ». La première version disait « à revoir ».
// Le 5 décembre, l'essai à blanc est tombé sur le sujet Arrow 4 : publié sur
// YouTube mais programmé à l'antenne à partir du 6. « À revoir » promettait
// un passé qui n'existait pas. Une formule qui n'est vraie que la plupart du
// temps est une formule fausse, et c'est toujours sur l'exception qu'elle se
// voit. « À voir » est juste avant comme après la diffusion.
const MODELE_DEFAUT = '{titre}\n\n{descriptif}\n\nÀ voir sur {site}, canal {canal} '
  + 'du bouquet Annatel TV — et sur {adresse}';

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

  const { texte: descriptif } = extraitDescriptif(video?.description, {
    max: Number(f.descriptifMax) > 0 ? Number(f.descriptifMax) : 600,
  });

  const texte = modele
    .replace(/\{descriptif\}/g, descriptif)
    .replace(/\{titre\}/g, video?.title || '')
    .replace(/\{emission\}/g, rubrique)
    .replace(/\{site\}/g, config.siteName || 'Tandem TV')
    .replace(/\{adresse\}/g, adresseLisible(config))
    .replace(/\{canal\}/g, tv.channelNumber || '14');

  // UN DESCRIPTIF ABSENT NE DOIT PAS LAISSER UN TROU. Le modele prevoit une
  // ligne pour lui ; si elle est vide, on recolle les deux paragraphes.
  const propre = texte.replace(/\n{3,}/g, '\n\n').trim();

  const id = String(video?.id || '').trim();
  return id ? `${propre}\n\nyoutu.be/${id}` : propre;
}

// CE QUI ARRETE LA REPRISE DU DESCRIPTIF.
//
// Un descriptif YouTube se termine presque toujours par un bloc de service :
// liens, appels a l'abonnement, mots-dieses. Utile sur YouTube, hors sujet
// sur Facebook, ou il repousse le lien vers le bas. On s'arrete donc a la
// PREMIERE ligne qui ressemble a ce bloc.
//
// Chaque regle est nommee, pour qu'on puisse en retirer une sans toucher aux
// autres le jour ou un descriptif sera mal coupe.
const ARRETS = [
  { nom: 'adresse seule', test: (l) => /^https?:\/\//i.test(l) },
  { nom: 'ligne de separation', test: (l) => /^[\s\-_=~·•*—–]{3,}$/.test(l) },
  { nom: 'mots-dieses', test: (l) => /^#\S/.test(l) },
  {
    nom: 'appel au public',
    test: (l) => /^(abonne|abonnez|retrouve|retrouvez|suive|suivez|rejoign|soutenez|partagez|like|contact|site\s*:|newsletter|telechargez|téléchargez)/i.test(l),
  },
  {
    nom: 'reseau en tete de ligne',
    test: (l) => /^(facebook|instagram|youtube|telegram|whatsapp|twitter|tiktok|linkedin|x)\s*[:：]/i.test(l),
  },
];

/**
 * Le descriptif, reduit a ce qui se lit.
 *
 * Rend TOUJOURS une chaine — vide si rien d'exploitable. Et dit, dans
 * `raison`, pourquoi il s'est arrete : un appelant qui veut expliquer sa
 * coupe le peut, au lieu de presenter un texte tronque sans justification.
 */
export function extraitDescriptif(description, { max = 600 } = {}) {
  const brut = String(description || '').replace(/\r\n?/g, '\n');
  if (!brut.trim()) return { texte: '', raison: 'descriptif vide' };

  const lignes = brut.split('\n');
  const gardees = [];
  let raison = 'descriptif repris en entier';
  for (const ligne of lignes) {
    const l = ligne.trim();
    const arret = ARRETS.find((a) => a.test(l));
    if (arret) { raison = `coupe a la premiere ligne « ${arret.nom} »`; break; }
    gardees.push(ligne);
  }

  let texte = gardees.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!texte) return { texte: '', raison: `${raison} — rien avant la coupe` };

  if (texte.length > max) {
    // ON NE COUPE PAS AU MILIEU D'UN MOT. On cherche d'abord une fin de
    // phrase, puis a defaut une espace.
    const tete = texte.slice(0, max);
    const phrase = Math.max(tete.lastIndexOf('. '), tete.lastIndexOf('! '),
      tete.lastIndexOf('? '), tete.lastIndexOf('…'));
    // LE SEUIL. On prefere finir sur une phrase -- mais pas au prix de jeter
    // l'essentiel : un descriptif dont la premiere phrase fait huit caracteres
    // ne doit pas etre reduit a huit caracteres. Regle au tiers du budget le
    // 5 decembre, apres qu'une epreuve a montre qu'un seuil de 40 % rejetait
    // une fin de phrase a 37 % -- parfaitement bonne.
    if (phrase > max * 0.3) {
      texte = tete.slice(0, phrase + 1).trim();
      raison = `${raison}, puis arrete a une fin de phrase (${max} caracteres max)`;
    } else {
      const espace = tete.lastIndexOf(' ');
      texte = `${tete.slice(0, espace > 0 ? espace : max).trim()}…`;
      raison = `${raison}, puis tronque a ${max} caracteres`;
    }
  }
  return { texte, raison };
}

/**
 * L'adresse du site telle qu'on l'ECRIT pour un lecteur : sans protocole,
 * sans « www. », sans barre finale. On la tire de la configuration plutôt que
 * de l'écrire en dur : le jour où le site déménage, le texte suit.
 */
export function adresseLisible(config = {}) {
  const brut = String(config.siteUrl || '').trim();
  if (!brut) return 'tandemtv.net';
  return brut.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/+$/, '');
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
