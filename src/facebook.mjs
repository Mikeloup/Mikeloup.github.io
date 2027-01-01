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

// Le libellé d'un moment d'édition a UNE seule source : src/editions.mjs.
import { libelleMoment } from './editions.mjs';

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

  const { texte: repris } = extraitDescriptif(video?.description, {
    max: Number(f.descriptifMax) > 0 ? Number(f.descriptifMax) : 600,
  });
  // L'ECHO DU TITRE EN TETE DU DESCRIPTIF.
  //
  // Michael, 6 decembre : sur Facebook le titre s'affiche deja dans l'encart
  // du lien, et le modele le repete en premiere ligne. Quand le descriptif
  // YouTube commence lui aussi par le titre, le lecteur le lit trois fois.
  const { texte: descriptif } = sansEchoDuTitre(video?.title, repris);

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

// L'ECHO DU TITRE, ET POURQUOI ON LE COUPE SI PEU.
//
// Sur onze emissions relevees le 6 decembre, huit descriptifs commencaient par
// une reprise du titre. Mais RÉPÉTER N'EST PAS REDIRE : « Le genocide des
// Tsiganes reste une page meconnue… » reprend quatre mots du titre et apporte
// ensuite une information nouvelle. Couper cette phrase-la, c'est perdre du
// texte pour gagner une elegance.
//
// La regle ne coupe donc QUE la premiere phrase qui n'ajoute rien : celle qui
// est le titre, ou qui le contient, ou qui en est l'essentiel. Dans les autres
// cas elle ne touche a rien. Mieux vaut laisser une repetition que jeter une
// phrase utile -- l'erreur couteuse est dans ce sens-la.

/** Le titre sans son « | Nom de l'invite » : c'est le sujet qui compte. */
export function coeurDuTitre(titre) {
  return String(titre || '').split('|')[0].trim();
}

/** Sans accents, sans ponctuation, en minuscules : pour comparer du sens. */
function aplatir(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** La part du titre qu'une phrase doit couvrir pour valoir le titre. */
export const PART_ECHO = 0.6;

/** La phrase minimale qu'on accepte de couper : plus court, on ne juge pas. */
export const ECHO_MINIMUM = 12;

/**
 * La premiere phrase, avec sa ponctuation fermante.
 *
 * Les points de suspension NE terminent PAS une phrase : en francais ils
 * suspendent et la phrase continue — « Foie hache, gefilte fish… A table avec
 * Karine Lindenbaum ». S'arreter la couperait la moitie d'un echo et en
 * laisserait l'autre moitie.
 */
export function premierePhrase(texte) {
  const t = String(texte || '');
  const m = t.match(/^[\s\S]*?[.!?](?:\s*[»"'”’])?/);
  const jusqu = m ? m[0] : (t.split('\n')[0] || '');
  return jusqu;
}

/**
 * Le descriptif debarrasse de l'echo du titre, s'il y en a un.
 *
 * Rend `{ texte, coupe, phrase }` : `coupe` dit si quelque chose a ete retire
 * et `phrase` ce qui l'a ete, pour qu'un appelant puisse montrer l'avant et
 * l'apres au lieu d'annoncer un resultat.
 */
export function sansEchoDuTitre(titre, descriptif) {
  const texte = String(descriptif || '');
  const T = aplatir(coeurDuTitre(titre));
  if (!T || !texte.trim()) return { texte, coupe: false, phrase: '' };

  const phrase = premierePhrase(texte);
  const P = aplatir(phrase);
  if (P.length < ECHO_MINIMUM) return { texte, coupe: false, phrase: '' };

  const assezLongue = (a, b) => a.length >= b.length * PART_ECHO;
  const echo = P === T
    || P.startsWith(`${T} `) || P.startsWith(T)
    || (T.startsWith(P) && assezLongue(P, T))
    || (T.endsWith(P) && assezLongue(P, T));
  if (!echo) return { texte, coupe: false, phrase: '' };

  // ON NE REND JAMAIS UN DESCRIPTIF VIDE. Si l'echo etait tout le texte, on
  // garde le texte : une publication sans descriptif est pire qu'une redite.
  const reste = texte.slice(phrase.length).replace(/^[\s»"'”’]+/, '').trim();
  if (!reste) return { texte, coupe: false, phrase: '' };

  return { texte: reste, coupe: true, phrase: phrase.trim() };
}

// LA FRAICHEUR D'UNE EDITION — écrit le 7 décembre, après une panne.
//
// Le 6 au soir, le Flash n'est pas parti sur Facebook. GitHub a lancé les deux
// passages avec 4 h 54 et 5 h 59 de retard : ils ont tourné à 2h09 et 3h14 du
// matin, le 7. L'outil exigeait « l'édition du soir DU JOUR » ; le jour était
// devenu le 7 ; il a cherché une édition qui n'existait pas et s'est arrêté
// proprement. GitHub a écrit « success ».
//
// La bonne question n'est pas « quel jour sommes-nous » mais **quel âge a
// cette actualité**. Une édition du soir publiée à 2 h du matin n'a plus
// d'intérêt, quel que soit le jour que porte le calendrier.

/** Les heures d'antenne, en Israël. */
export const HEURES_ANTENNE = { matin: [7, 30], midi: [12, 30], soir: [19, 30] };

/**
 * Le décalage d'Israël pour un jour donné, sous la forme « +02:00 ».
 *
 * Calculé et non récité : Israël passe à l'heure d'été, et un « +02:00 » écrit
 * en dur se tromperait d'une heure la moitié de l'année.
 */
export function decalageIsrael(jour) {
  const midi = new Date(`${jour}T12:00:00Z`);
  const h = Number(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jerusalem', hour: '2-digit', hour12: false,
  }).format(midi)) - 12;
  return `${h < 0 ? '-' : '+'}${String(Math.abs(h)).padStart(2, '0')}:00`;
}

/**
 * L'âge d'une édition, en heures, compté depuis son heure d'antenne.
 *
 * Rend `null` quand la date ou le moment sont illisibles — et `null` n'est pas
 * zéro. Ne pas savoir quel âge a une actualité est une raison de ne pas la
 * publier, pas de la publier.
 */
export function ageEnHeures(edition, maintenant = new Date()) {
  const j = String(edition?.date || '');
  const m = HEURES_ANTENNE[edition?.moment];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(j) || !m) return null;
  const t = new Date(`${j}T${String(m[0]).padStart(2, '0')}:`
    + `${String(m[1]).padStart(2, '0')}:00${decalageIsrael(j)}`);
  if (Number.isNaN(t.getTime())) return null;
  return (maintenant.getTime() - t.getTime()) / 3600000;
}

/**
 * Faut-il publier cette édition ? Trois états, et chacun porte sa raison.
 *
 * `fraiche` — elle part. `perimee` — on le dit et on ne publie pas.
 * `inconnu` — on ne sait pas quel âge elle a, donc on ne publie pas non plus.
 */
export function jugerFraicheur(edition, { maintenant = new Date(), max = 6 } = {}) {
  const age = ageEnHeures(edition, maintenant);
  if (age === null) {
    return { etat: 'inconnu', age: null, phrase: 'âge inconnu — date ou moment illisibles' };
  }
  if (age > max) {
    return {
      etat: 'perimee',
      age,
      phrase: `${age.toFixed(1)} h depuis l'antenne, au-delà des ${max} h admises`,
    };
  }
  return { etat: 'fraiche', age, phrase: `${age.toFixed(1)} h depuis l'antenne` };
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

// =============================================================================
// LE FLASH INFO
//
// C'est pour lui que la Page existe — Michael, le 5 décembre : « cette page a
// ete creee pour les flashs infos sur facebook faut pas oublier ».
//
// Une édition est décrite par `data/flash/<slug>.json`, écrit par
// flash_vers_le_site.py : slug, titres, videos{16x9}, relu, duree_s.
//
// ON NE FILTRE PAS SUR `relu`. Ce champ a TROIS états — true, false, null —
// et Michael a tranché le 3 décembre : on publie même les éditions non
// relues, puisqu'elles sont passées à l'antenne. Le site reflète la réalité,
// la Page aussi.
// =============================================================================

// LES LIBELLÉS VIENNENT DE src/editions.mjs DEPUIS LE 13 DÉCEMBRE 2026.
// Ils ne portent plus d'heure, et « de midi » est devenu « de la mi-journée ».
//
// L'ANCIENNE TABLE RESTE, ET ELLE EST INDISPENSABLE. Le titre d'une
// publication est l'EMPREINTE qui répond à « est-ce déjà sur la Page ? ».
// Les éditions publiées avant ce jour portent l'ancien libellé : si on ne le
// reconnaissait plus, un second dépôt les ferait repartir en DOUBLON. On
// produit le nouveau, on reconnaît les deux.
const MOMENTS_ANCIENS = { matin: 'du matin', midi: 'de midi', soir: 'du soir' };

/** « 2026-12-05-soir » -> { date: Date, moment: 'soir' }. Rend null si illisible. */
export function lireSlug(slug) {
  const m = String(slug || '').match(/^(\d{4})-(\d{2})-(\d{2})-(matin|midi|soir)$/);
  if (!m) return null;
  const [, a, mo, j, moment] = m;
  const annee = Number(a); const mois = Number(mo); const jour = Number(j);
  const date = new Date(Date.UTC(annee, mois - 1, jour));
  if (Number.isNaN(date.getTime())) return null;

  // UNE DATE QUI DEBORDE N'EST PAS UNE ERREUR POUR JAVASCRIPT : « 2026-13-45 »
  // devient tranquillement le 14 février 2027. L'épreuve l'a montré. On exige
  // donc que la date RELUE soit celle qu'on a écrite — sinon on a inventé.
  if (date.getUTCFullYear() !== annee || date.getUTCMonth() + 1 !== mois
      || date.getUTCDate() !== jour) {
    return null;
  }
  return { date, moment, jour };
}

/**
 * « samedi 5 décembre 2026 ». Avec « 1er » quand c'est le premier du mois :
 * le français ne dit pas « 1 décembre », et une date mal écrite se remarque
 * plus qu'une date bien écrite.
 */
export function dateEnFrancais(date, jour) {
  const f = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
  const texte = f.format(date);
  return jour === 1 ? texte.replace(/\b1\b/, '1er') : texte;
}

/** Le titre d'une édition, celui de la vidéo comme de la première ligne. */
export function titreFlash(edition) {
  const lu = lireSlug(edition?.slug);
  if (!lu) return 'Flash Info — Tandem TV';
  return `Flash Info ${libelleMoment(lu.moment)} — ${dateEnFrancais(lu.date, lu.jour)}`;
}

/**
 * Tous les titres sous lesquels cette édition a pu être publiée.
 *
 * Le premier est celui qu'on écrit aujourd'hui ; les suivants sont d'anciens
 * libellés, gardés POUR LA RECONNAISSANCE SEULEMENT. Sans eux, le jour où le
 * libellé change, toutes les éditions déjà en ligne redeviennent « jamais
 * publiées » et le second dépôt du Mac en fait des doublons.
 */
export function titresPossiblesFlash(edition) {
  const lu = lireSlug(edition?.slug);
  if (!lu) return [];
  const jour = dateEnFrancais(lu.date, lu.jour);
  const vus = [];
  for (const libelle of [libelleMoment(lu.moment), MOMENTS_ANCIENS[lu.moment]]) {
    if (!libelle) continue;
    const t = `Flash Info ${libelle} — ${jour}`;
    if (!vus.includes(t)) vus.push(t);
  }
  return vus;
}

/**
 * Le texte d'une publication du Flash.
 *
 * LA PREMIERE LIGNE EST L'EMPREINTE. Elle porte le jour ET l'année, donc elle
 * est unique ; et elle est FABRIQUEE, jamais saisie à la main — ce qui lui
 * évite le sort du titre de Paul Amar, retouché le 17 novembre et qui avait
 * fait repartir la même vidéo une quatrième fois.
 */
export function legendeFlash(edition, { config = {} } = {}) {
  const titre = titreFlash(edition);
  const titres = Array.isArray(edition?.titres) ? edition.titres.filter(Boolean) : [];
  const morceaux = [titre];
  if (titres.length) {
    morceaux.push(`Au sommaire :\n${titres.map((s) => `• ${s}`).join('\n')}`);
  }
  const tv = config.tv || {};
  morceaux.push(`${config.siteName || 'Tandem TV'} — canal ${tv.channelNumber || '14'} `
    + 'du bouquet Annatel TV');
  morceaux.push(`Toutes les éditions : ${adresseLisible(config)}/flash-info/`);
  return morceaux.join('\n\n');
}

// -----------------------------------------------------------------------------
// QUE FAIRE QUAND ON NE SAIT PAS SI C'EST DÉJÀ PUBLIÉ (9 décembre)
//
// Deux défauts trouvés en auditant les 6, 7 et 8 décembre.
//
// LE PREMIER. Le Mac dépose chaque édition DEUX FOIS, à vingt ou quarante
// minutes d'intervalle — vérifié sur quatre éditions : 06-soir 18h01 puis
// 18h21, 08-matin 05h49 puis 06h10, 08-soir 17h37 puis 18h18. Le second dépôt
// relance la chaîne sur une édition déjà publiée. Le garde-fou refusait
// correctement — et sortait en 1, donc une CROIX ROUGE par soir qui signifie
// que tout s'est bien passé. Le danger n'est pas la croix, c'est qu'elle
// apprend à ne plus regarder les croix.
//
// LE SECOND, plus grave. « Cette vidéo est-elle déjà sur la Page ? » a TROIS
// réponses : oui, non, et « je n'ai pas pu demander ». Sur la troisième, le
// code publiait quand même, en écrivant « on publie parce que vous l'avez
// demandé explicitement ». C'était vrai au déclenchement manuel. Le
// déclenchement automatique, lui, met PUBLIER=oui tout seul : personne n'a
// rien demandé. La phrase était devenue fausse sans que personne la relise, et
// le garde-fou s'ouvrait exactement quand il devait se fermer.
//
// LE JOURNAL EST UNE SECONDE SOURCE. Quand la Page ne répond pas, le journal
// du dépôt, lui, est lisible — et il ne porte que des publications relues et
// confirmées. S'il dit que l'édition est sortie, on le croit.
//
// ET LE CHOIX, ASSUMÉ : en automatique, on préfère RATER UNE PUBLICATION
// plutôt qu'en faire DEUX. Une publication manquée se relance à la main en
// trente secondes ; un doublon sur la Page se supprime à la main aussi, mais
// après que tout le monde l'a vu.
// -----------------------------------------------------------------------------

/** On publie. */
export const PUBLIER = 'publier';
/** C'est déjà fait : on s'arrête, et ce n'est pas une panne. */
export const RIEN_A_FAIRE = 'rien-a-faire';
/** On ne sait pas, et on ne publie pas à l'aveugle. */
export const S_ABSTENIR = 's-abstenir';

/**
 * Que faire, sachant ce qu'on sait du doublon.
 *
 * `deja` vaut true, false, ou **null quand la Page n'a pas répondu** — et
 * c'est tout l'objet de cette fonction : null n'est pas false.
 *
 * Rend `{ action, crier, phrase }`. `crier` ne vaut vrai que pour
 * l'abstention : ne pas savoir est un vrai événement, à voir.
 */
export function decisionDoublon({
  deja = null, forcer = false, aLaMain = false, auJournal = false,
} = {}) {
  // FORCER passe avant tout : c'est l'échappatoire explicite, et elle doit
  // rester prévisible. Qui l'écrit sait ce qu'il fait.
  if (forcer) {
    return { action: PUBLIER, crier: false, phrase: 'FORCER=oui : on publie, quel que soit le verdict du doublon.' };
  }
  if (deja === true) {
    return { action: RIEN_A_FAIRE, crier: false, phrase: 'Déjà sur la Page : rien à faire.' };
  }
  // ABSENTE DE LA PAGE MAIS PUBLIÉE AU JOURNAL : quelqu'un l'a supprimée. Le
  // 22 décembre au soir, Michael a fait retirer un Flash au titre coupé, et le
  // dépôt suivant l'aurait remis en ligne. Seule une demande à la main le peut.
  if (deja === false && auJournal && !aLaMain) {
    return {
      action: RIEN_A_FAIRE, crier: false,
      phrase: 'Absente de la Page, mais le journal la porte comme publiée : elle a été '
        + 'supprimée. En automatique, on ne la remet pas.',
    };
  }
  if (deja === false) {
    return { action: PUBLIER, crier: false, phrase: 'Absente de la Page : on publie.' };
  }
  // À partir d'ici, la Page n'a pas répondu.
  if (auJournal) {
    return {
      action: RIEN_A_FAIRE, crier: false,
      phrase: 'La Page n\'a pas répondu, mais le journal du dépôt porte déjà cette édition '
        + 'comme publiée. Deux sources valent mieux qu\'une : on ne republie pas.',
    };
  }
  if (aLaMain) {
    return {
      action: PUBLIER, crier: false,
      phrase: 'La Page n\'a pas répondu et le journal ne dit rien. Vous avez demandé cette '
        + 'publication à la main : on publie, et vous le saurez.',
    };
  }
  return {
    action: S_ABSTENIR, crier: true,
    phrase: 'La Page n\'a pas répondu et le journal ne dit rien : je ne sais pas si l\'édition '
      + 'y est déjà. En automatique, on ne publie pas à l\'aveugle — mieux vaut une '
      + 'publication manquée qu\'un doublon.',
  };
}

/** L'hôte public de Facebook, pour compléter une adresse relative. */
export const HOTE = 'https://www.facebook.com';

/**
 * Une adresse de publication COMPLÈTE, utilisable telle quelle.
 *
 * POURQUOI (8 décembre). Le journal des publications n'existe que pour qu'on
 * puisse vérifier, des mois plus tard, sans jeton et sans tableau de bord.
 * Or Meta ne rend pas toujours une adresse absolue : pour la première vidéo
 * native du Flash, le 8 décembre à 17h38, `permalink_url` valait
 * « /reel/1158849966528304/ ». Le journal a donc inscrit un chemin relatif,
 * qui n'ouvre rien. Pour les publications de Page, Meta rend bien une URL
 * entière — d'où l'incohérence entre deux lignes du même fichier.
 *
 * UNE ADRESSE QU'ON NE SAIT PAS COMPLÉTER NE VAUT PAS MIEUX QU'UN VIDE. Un
 * autre schéma que http(s) n'est pas une adresse de publication : on préfère
 * ne rien inscrire plutôt qu'un lien faux, qui ferait croire à une preuve.
 */
export function adresseComplete(permalink) {
  const s = String(permalink || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith('//')) return `https:${s}`;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return '';   // mailto:, javascript:, …
  return `${HOTE}${s.startsWith('/') ? '' : '/'}${s}`;
}

/**
 * L'adresse de la vidéo d'une édition pour la Page, ou '' s'il n'y en a pas.
 *
 * VERTICALE D'ABORD (24/12/2026). Facebook fait de chaque vidéo un Reel : la
 * version 16/9 y était coupée à gauche et à droite, titres compris. La 16/9
 * ne sert plus que si la verticale manque.
 */
export function videoDe(edition) {
  const v = edition?.videos || {};
  return String(v.whatsapp || v['16x9'] || '').trim();
}

/**
 * Cette édition est-elle déjà sur la Page ?
 *
 * Même doctrine que pour les vidéos : TROIS états. `null` quand on n'a pas pu
 * regarder — une liste illisible ne prouve aucune absence.
 */
export function flashDejaPublie(publications, edition) {
  if (!Array.isArray(publications)) return null;
  // UN SLUG ILLISIBLE DONNE UN TITRE GENERIQUE, et chercher un titre
  // generique dans les publications repondrait n'importe quoi. On ne tranche
  // pas : on rend null.
  if (!lireSlug(edition?.slug)) return null;
  // ON CHERCHE LE TITRE D'AUJOURD'HUI **ET** LES ANCIENS (13/12/2026) : une
  // édition publiée hier sous « Flash Info de midi » ne doit pas repasser
  // pour jamais publiée parce qu'on dit « de la mi-journée » depuis ce matin.
  const titres = titresPossiblesFlash(edition);
  if (!titres.length) return null;
  return publications.some((p) => {
    const texte = String(p?.message || p?.description || '');
    return titres.some((t) => texte.includes(t));
  });
}

/** Les dernières vidéos de la Page — l'équivalent de `recentes` pour /videos. */
export async function videosRecentes({ token, pageId, limite = 25 } = {}) {
  const url = `${API}/${encodeURIComponent(pageId)}/videos`
    + `?fields=id,title,description,created_time,permalink_url&limit=${Number(limite) || 25}`
    + `&access_token=${encodeURIComponent(token)}`;
  const r = await appel(url);
  if (!r.ok) return r;
  return { ok: true, publications: Array.isArray(r.data.data) ? r.data.data : [] };
}

/**
 * Le fichier est-il vraiment servi, et est-ce bien une video ?
 *
 * ON NE DEMANDE PAS A META D'ALLER CHERCHER UN FICHIER QU'ON N'A PAS
 * VERIFIE. Sans ce controle, un depot rate se presenterait comme un refus de
 * Meta, et on chercherait la cause du mauvais cote -- la faute exacte du
 * 403 de Cloudflare, ce matin, sur les audios du podcast.
 */
export async function verifierAdresse(url) {
  if (!url || !/^https?:\/\//i.test(String(url))) {
    return { ok: false, erreur: 'adresse absente ou non publique' };
  }
  let r;
  try {
    r = await fetch(String(url), { method: 'HEAD', redirect: 'follow' });
  } catch (e) {
    return { ok: false, erreur: `fichier injoignable : ${e.message}` };
  }
  const type = r.headers.get('content-type') || '';
  const taille = Number(r.headers.get('content-length') || 0);
  if (!r.ok) return { ok: false, erreur: `le serveur rend HTTP ${r.status}`, http: r.status };
  if (!/^video\//i.test(type)) {
    return { ok: false, erreur: `ce n'est pas une video : content-type « ${type || 'absent'} »`, type, taille };
  }
  return { ok: true, http: r.status, type, taille };
}

/**
 * Publie une VIDEO NATIVE a partir d'une adresse publique.
 *
 * Meta va chercher le fichier lui-meme : rien ne transite par la machine qui
 * lance cette commande. L'autorisation `publish_video` n'etait PAS proposee
 * par le cas d'utilisation « Tout gerer sur votre Page » — on saura par la
 * reponse de Meta, et on la rapportera telle quelle, si `pages_manage_posts`
 * suffit.
 */
export async function publierVideo({ token, pageId, fileUrl, title, description }) {
  if (!token) return { ok: false, erreur: 'jeton absent' };
  if (!pageId) return { ok: false, erreur: 'identifiant de Page absent' };
  if (!fileUrl || !/^https?:\/\//i.test(String(fileUrl))) {
    return { ok: false, erreur: 'adresse de video absente ou non publique' };
  }
  const corps = new URLSearchParams({ file_url: String(fileUrl) });
  if (title) corps.set('title', String(title));
  if (description) corps.set('description', String(description));
  corps.set('access_token', String(token));

  const r = await appel(`${API}/${encodeURIComponent(pageId)}/videos`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: corps.toString(),
  });
  if (!r.ok) return r;
  const id = r.data?.id;
  return id ? { ok: true, id } : { ok: false, erreur: 'Meta n\'a rendu aucun identifiant' };
}

/**
 * Publie un VRAI REEL Facebook (API Reels de Meta), et non une video ordinaire.
 *
 * Pourquoi (1/01/2027) : sur la Page, nos extraits envoyes par /videos font
 * 3 a 5 vues, quand deux videos publiees a la main le 31/12 en font 208 et 81.
 * Facebook montre surtout les Reels aux gens qui ne suivent pas encore la Page.
 * Doc : https://developers.facebook.com/docs/video-api/guides/reels-publishing
 * Trois temps : start (reserve un identifiant), envoi par file_url sur
 * rupload.facebook.com, finish avec video_state=PUBLISHED.
 * Limites Meta : 9:16, 3 a 90 secondes. Memes droits que publierVideo.
 */
export async function publierReelFacebook({ token, pageId, fileUrl, description }) {
  if (!token) return { ok: false, erreur: 'jeton absent' };
  if (!pageId) return { ok: false, erreur: 'identifiant de Page absent' };
  if (!fileUrl || !/^https?:\/\//i.test(String(fileUrl))) {
    return { ok: false, erreur: 'adresse de video absente ou non publique' };
  }
  const page = `${API}/${encodeURIComponent(pageId)}/video_reels`;
  const form = (o) => ({
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...o, access_token: String(token) }).toString(),
  });

  const debut = await appel(page, form({ upload_phase: 'start' }));
  if (!debut.ok) return { ...debut, etape: 'start' };
  const videoId = debut.data?.video_id;
  if (!videoId) return { ok: false, erreur: 'Meta n\'a rendu aucun video_id', etape: 'start' };

  const version = API.split('/').pop();
  const envoi = await appel(`https://rupload.facebook.com/video-upload/${version}/${videoId}`, {
    method: 'POST',
    headers: { authorization: `OAuth ${token}`, file_url: String(fileUrl) },
  });
  // Rien n'est encore public a ce stade : un echec ici ne laisse aucune trace.
  if (!envoi.ok) return { ...envoi, etape: 'envoi', videoId };

  const champs = { upload_phase: 'finish', video_id: videoId, video_state: 'PUBLISHED' };
  if (description) champs.description = String(description);
  const fin = await appel(page, form(champs));
  if (!fin.ok) return { ...fin, etape: 'finish', videoId };
  return { ok: true, id: videoId };
}

/** Relit une video par son identifiant. */
export async function relireVideo({ token, videoId }) {
  const url = `${API}/${encodeURIComponent(videoId)}`
    + `?fields=id,title,description,created_time,permalink_url,status`
    + `&access_token=${encodeURIComponent(token)}`;
  const r = await appel(url);
  return r.ok ? { ok: true, video: r.data } : r;
}
