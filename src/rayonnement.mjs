/**
 * LE RAYONNEMENT MEDIATIQUE -- quatrieme pilier de Tandem 360.
 *
 * Ce module ne fait QUE du calcul. Il ne lit pas le reseau, il n'ecrit rien :
 * c'est ce qui permet de l'eprouver entierement hors ligne, et c'est la lecon
 * de R-21 (eprouver chez soi une chose destinee a une autre machine ne prouve
 * rien si le code touche au monde).
 *
 * LA REGLE QUI JUSTIFIE CE FICHIER. On peut faire dire a une liste de liens a
 * peu pres n'importe quoi. Un annuaire de podcast et une enquete de presse
 * sont deux lignes de la meme forme, et si on les additionne on obtient un
 * chiffre flatteur qui ne veut rien dire. Michael l'a demande explicitement :
 * les categories F (annuaire) et G (non verifiee) ne doivent pas gonfler les
 * indicateurs. Ici, elles ne PEUVENT pas : `indicateurs()` les retire avant de
 * compter, et `estPubliable()` les refuse. Ce n'est pas une consigne ecrite
 * dans un commentaire, c'est une fonction avec des epreuves.
 */

/** Les sept categories. L'ordre est celui de l'ordre de mission. */
export const CATEGORIES = {
  A: 'Citation journalistique indépendante',
  B: 'Reprise d’une émission par un autre média',
  C: 'Référence institutionnelle ou documentaire',
  D: 'Publication d’un partenaire',
  E: 'Mention professionnelle, culturelle ou associative',
  F: 'Référencement automatique ou annuaire',
  G: 'Mention non encore vérifiée',
};

/**
 * Les categories qui comptent comme du rayonnement.
 *
 * F est exclue parce qu'un annuaire ne parle pas de nous : il nous liste.
 * G est exclue parce qu'une mention non verifiee n'est pas une mention, c'est
 * une piste -- et une piste qui compte dans un indicateur est un mensonge en
 * attente.
 */
export const CATEGORIES_RAYONNEMENT = ['A', 'B', 'C', 'D', 'E'];

/** Seul ce statut autorise la publication. Les autres sont des brouillons. */
export const VERIFIE = 'verifie-source-primaire';

export const STATUTS = [
  VERIFIE, 'partiellement-verifie', 'non-verifie', 'infirme',
];

/** Les champs sans lesquels une entree n'est pas exploitable. */
const OBLIGATOIRES = ['id', 'media', 'titre', 'categorie', 'statut_verification'];

/**
 * Une entree est-elle publiable sur le site ?
 *
 * TROIS CONDITIONS, toutes necessaires. La troisieme est la plus importante :
 * une entree verifiee mais de categorie F reste non publiable, et une entree
 * de categorie A mais non verifiee reste non publiable. On ne publie que
 * l'intersection.
 */
export function estPubliable(ref) {
  if (!ref || typeof ref !== 'object') return false;
  if (!CATEGORIES_RAYONNEMENT.includes(ref.categorie)) return false;
  if (ref.statut_verification !== VERIFIE) return false;
  if (!ref.url) return false;
  return true;
}

/**
 * Ce qui manque ou cloche dans une entree. Tableau vide = rien a signaler.
 *
 * Volontairement severe sur un point : une entree qui se declare verifiee sans
 * date de verification n'est pas verifiee. Sinon « verifie » devient un mot
 * qu'on ecrit, et non un travail qu'on a fait (R-03).
 */
export function valider(ref) {
  const maux = [];
  if (!ref || typeof ref !== 'object') return ['l’entrée n’est pas un objet'];
  for (const c of OBLIGATOIRES) {
    if (!ref[c]) maux.push(`champ obligatoire manquant : ${c}`);
  }
  if (ref.categorie && !Object.keys(CATEGORIES).includes(ref.categorie)) {
    maux.push(`catégorie inconnue : ${ref.categorie}`);
  }
  if (ref.statut_verification && !STATUTS.includes(ref.statut_verification)) {
    maux.push(`statut inconnu : ${ref.statut_verification}`);
  }
  if (ref.statut_verification === VERIFIE && !ref.date_verification) {
    maux.push('se déclare vérifiée sans date de vérification');
  }
  if (ref.statut_verification === VERIFIE && !ref.url) {
    maux.push('se déclare vérifiée sans URL');
  }
  // `publier` est calcule. S'il est inscrit a la main et contredit le calcul,
  // c'est le genre de divergence qui ne se voit jamais a l'oeil nu (R-16).
  if (typeof ref.publier === 'boolean' && ref.publier !== estPubliable(ref)) {
    maux.push(`le champ publier (${ref.publier}) contredit le calcul `
      + `(${estPubliable(ref)})`);
  }
  if (ref.note_interne) {
    maux.push('note_interne non vide : ce dépôt est PUBLIC, cette note serait '
      + 'lisible par tout le monde');
  }
  return maux;
}

/**
 * Regroupe les doublons et n'en garde qu'un par groupe.
 *
 * POURQUOI CE N'EST PAS COSMETIQUE. L'Orient-Le Jour et L'Orient Today peuvent
 * publier la meme enquete en deux langues : ce sont deux publications et UNE
 * SEULE enquete. Les compter deux fois double un indicateur sans que personne
 * ne mente. Le groupe se declare a la main dans `groupe_doublon` ; a defaut,
 * l'identifiant fait office de groupe, donc une entree sans groupe est
 * unique -- jamais fusionnee par accident.
 *
 * Le representant retenu est la plus ancienne publication connue : l'original
 * plutot que sa reprise. Une entree sans date passe apres celles qui en ont.
 */
export function dedoublonner(references = []) {
  const groupes = new Map();
  for (const ref of references) {
    const cle = ref.groupe_doublon || ref.id;
    if (!groupes.has(cle)) groupes.set(cle, []);
    groupes.get(cle).push(ref);
  }
  const sorti = [];
  for (const membres of groupes.values()) {
    const tries = [...membres].sort((a, b) => {
      const da = a.date_publication || '9999-99-99';
      const db = b.date_publication || '9999-99-99';
      return da < db ? -1 : da > db ? 1 : 0;
    });
    sorti.push({ ...tries[0], doublons: membres.length - 1 });
  }
  return sorti;
}

/**
 * Les indicateurs du pilier, F et G retirees AVANT tout comptage.
 *
 * `inconnu` plutot que zero (R-11) : un champ qu'on n'a pas encore mesure --
 * un lien entrant, par exemple -- se compte dans `inconnus`, pas dans les
 * absences. Un tableau de bord qui affiche « 0 lien entrant » alors que
 * personne n'a regarde est un tableau de bord qui ment.
 */
export function indicateurs(references = []) {
  const uniques = dedoublonner(references);
  const compte = uniques.filter((r) => CATEGORIES_RAYONNEMENT.includes(r.categorie));
  const parCategorie = {};
  for (const c of Object.keys(CATEGORIES)) parCategorie[c] = 0;
  for (const r of uniques) {
    if (parCategorie[r.categorie] !== undefined) parCategorie[r.categorie] += 1;
  }
  const parAnnee = {};
  for (const r of compte) {
    const an = (r.date_publication || '').slice(0, 4) || 'date inconnue';
    parAnnee[an] = (parAnnee[an] || 0) + 1;
  }
  const parPays = {};
  const parLangue = {};
  for (const r of compte) {
    parPays[r.pays || 'inconnu'] = (parPays[r.pays || 'inconnu'] || 0) + 1;
    parLangue[r.langue || 'inconnu'] = (parLangue[r.langue || 'inconnu'] || 0) + 1;
  }
  const liens = { oui: 0, non: 0, inconnus: 0 };
  for (const r of compte) {
    if (r.lien_entrant_site === true || r.lien_entrant_site === 'oui') liens.oui += 1;
    else if (r.lien_entrant_site === false || r.lien_entrant_site === 'non') liens.non += 1;
    else liens.inconnus += 1;
  }
  return {
    // Le chiffre qu'on cite en premier, et le seul qui merite le mot
    // « citation » : categorie A, dedoublonnee.
    citations_independantes: compte.filter((r) => r.categorie === 'A').length,
    references_institutionnelles: compte.filter((r) => r.categorie === 'C').length,
    reprises: compte.filter((r) => r.categorie === 'B').length,
    rayonnement_total: compte.length,
    domaines_distincts: new Set(compte.map((r) => r.domaine).filter(Boolean)).size,
    publiables: references.filter(estPubliable).length,
    en_attente_validation: references.filter(
      (r) => r.statut_verification !== VERIFIE && r.statut_verification !== 'infirme',
    ).length,
    // Ce que l'on retire explicitement, pour que le retrait soit visible et
    // non silencieux.
    exclus_annuaires: uniques.filter((r) => r.categorie === 'F').length,
    exclus_non_verifiees: uniques.filter((r) => r.categorie === 'G').length,
    parCategorie,
    parAnnee,
    parPays,
    parLangue,
    liens_entrants: liens,
  };
}

/** Les entrees publiables, les plus recentes d'abord. */
export function pourLeSite(references = []) {
  return dedoublonner(references.filter(estPubliable))
    .sort((a, b) => (b.date_publication || '').localeCompare(a.date_publication || ''));
}

/** Les annees presentes, decroissantes -- pour les filtres de la page. */
export function annees(references = []) {
  return [...new Set(pourLeSite(references)
    .map((r) => (r.date_publication || '').slice(0, 4))
    .filter(Boolean))].sort().reverse();
}

/* ===========================================================================
   LA VEILLE. Tout ce qui suit transforme des resultats de flux en candidats,
   SANS toucher au reseau : la lecture des flux se fait ailleurs et passe ici
   son texte. C'est ce decoupage qui rend la veille eprouvable hors ligne.
   =========================================================================== */

/**
 * Les formes du nom a reconnaitre. Volontairement etroit : « tandem » seul
 * ramene des tandems de velo, des duos politiques et une serie televisee
 * francaise qui porte ce nom. Chaque faux positif coute une relecture humaine.
 */
export const MOTIFS = [
  /tandem\s*tv/i, /tandemtv/i, /tandem\s*t\.?v\.?\b/i,
  /tandemtv\.net/i, /טנדם/i, /تانديم/i,
];

/**
 * Les homonymes connus, a ecarter avant toute chose.
 *
 * « Tandem » est le titre d'une serie policiere de France 3 : elle remplit les
 * resultats et n'a aucun rapport. On l'ecarte sur le DOMAINE et sur des
 * formules, jamais sur le seul mot « serie » -- un article sur une serie
 * d'attentats cite peut-etre Tandem TV.
 */
export const HOMONYMES = [
  /imdb\.com/i, /thetvdb\.com/i, /allocine\./i, /amazon\./i, /wikipedia\.org\/wiki\/Tandem_\(/i,
  /t[ée]l[ée]\s*2\s*semaines/i, /s[ée]rie\s+polici[èe]re/i,
];

/** Le texte parle-t-il de nous, autant qu'on puisse le dire sans le lire ? */
export function semblePertinent({ titre = '', resume = '', url = '' } = {}) {
  const tout = `${titre} ${resume} ${url}`;
  if (HOMONYMES.some((h) => h.test(tout))) return false;
  return MOTIFS.some((m) => m.test(tout));
}

/** Le domaine d'une URL, en minuscules et sans « www. ». Vide si illisible. */
export function domaineDe(url = '') {
  try { return new URL(url).hostname.replace(/^www\./i, '').toLowerCase(); }
  catch { return ''; }
}

/**
 * Normalise une URL pour la comparaison : on retire les parametres de
 * campagne, qui font passer deux fois le meme article pour deux articles.
 */
export function urlNormalisee(url = '') {
  try {
    const u = new URL(url);
    for (const p of [...u.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|mc_|ref$|source$)/i.test(p)) u.searchParams.delete(p);
    }
    u.hash = '';
    return `${u.origin}${u.pathname.replace(/\/+$/, '')}${u.search}`.toLowerCase();
  } catch { return (url || '').trim().toLowerCase(); }
}

/**
 * Un candidat est-il DEJA au registre ?
 *
 * Sur l'URL normalisee, pas sur le titre : un media qui retouche son titre ne
 * doit pas creer un doublon, et deux articles differents peuvent partager un
 * titre. C'est ce qui rend la veille relancable sans rien dupliquer.
 */
export function dejaConnu(candidat, references = []) {
  const u = urlNormalisee(candidat.url);
  if (!u) return false;
  return references.some((r) => urlNormalisee(r.url) === u
    || urlNormalisee(r.url_canonique) === u);
}

/**
 * Transforme une entree de flux en entree de registre, TOUJOURS en categorie G
 * et TOUJOURS non verifiee.
 *
 * C'EST LE POINT LE PLUS IMPORTANT DE LA VEILLE. Une machine ne peut pas
 * savoir si un article cite Tandem TV comme source ou s'il la met en cause :
 * il faut avoir lu le texte. Classer automatiquement en A, c'est fabriquer un
 * indicateur faux avec l'air de l'objectivite. La veille apporte donc des
 * PISTES, qu'un humain promeut -- jamais des citations.
 */
export function candidatVersEntree(c, { aujourdhui = new Date() } = {}) {
  const jour = aujourdhui.toISOString().slice(0, 10);
  const dom = domaineDe(c.url);
  const base = (c.titre || dom || 'piste').toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
  return {
    id: `veille-${jour}-${base || 'piste'}`,
    date_publication: (c.date || '').slice(0, 10),
    date_decouverte: jour,
    media: c.media || dom,
    domaine: dom,
    pays: '',
    langue: c.langue || '',
    titre: c.titre || '',
    url: c.url || '',
    url_canonique: c.url || '',
    categorie: 'G',
    resume: c.resume || '',
    passage: '',
    emission: '',
    url_youtube: '',
    url_tandemtv: '',
    personnes: [],
    contexte: `Trouvée automatiquement le ${jour} par la veille (${c.source || 'flux'}). `
      + 'NON RELUE : la catégorie et le caractère éventuellement critique '
      + 'doivent être établis par un humain avant toute publication.',
    sensible: false,
    mise_en_cause: 'inconnu',
    statut_verification: 'non-verifie',
    date_verification: '',
    groupe_doublon: '',
    lien_entrant_site: 'inconnu',
    lien_youtube_present: 'inconnu',
    publier: false,
    archive: 'non',
    note_interne: '',
  };
}

/**
 * Lecteur de flux RSS/Atom, sans dependance.
 *
 * Volontairement tolerant : un flux casse ne doit pas arreter la veille, il
 * doit rendre ce qu'il peut et le dire. Un flux qui repond du vide et un flux
 * qui ne repond pas sont DEUX choses differentes (R-22) -- c'est l'appelant
 * qui les distingue, ce lecteur ne voit que du texte.
 */
export function lireFlux(xml = '', { source = '' } = {}) {
  const items = [];
  const blocs = xml.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) || [];
  const champ = (bloc, nom) => {
    const m = bloc.match(new RegExp(`<${nom}\\b[^>]*>([\\s\\S]*?)</${nom}>`, 'i'));
    if (!m) return '';
    // L'ORDRE COMPTE, et une epreuve l'a prouve. Retirer les balises AVANT de
    // desechapper laisse passer « &lt;p&gt; » : il redevient « <p> » une fois
    // le retrait fait, et s'affiche au lecteur. On desechappe d'abord, on
    // retire ensuite -- et « &amp; » en dernier, sinon « &amp;lt; » se
    // transforme en balise en deux temps.
    return m[1]
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ').trim();
  };
  for (const bloc of blocs) {
    let url = champ(bloc, 'link');
    if (!url) {
      const href = bloc.match(/<link\b[^>]*href=["']([^"']+)["']/i);
      url = href ? href[1] : '';
    }
    items.push({
      titre: champ(bloc, 'title'),
      url,
      date: champ(bloc, 'pubDate') || champ(bloc, 'updated') || champ(bloc, 'published'),
      resume: (champ(bloc, 'description') || champ(bloc, 'summary')).slice(0, 400),
      source,
    });
  }
  return items;
}

/**
 * La chaine complete d'un passage de veille, sans reseau : des entrees de flux
 * en entree, des entrees de registre nouvelles en sortie.
 *
 * Deduplique DEUX FOIS : contre le registre existant, et contre les autres
 * candidats du meme passage -- deux flux rapportent souvent le meme article.
 */
export function trier(entreesDeFlux = [], references = [], opts = {}) {
  const retenus = [];
  const vus = new Set(references.map((r) => urlNormalisee(r.url)).filter(Boolean));
  let ecartes = 0;
  let connus = 0;
  for (const e of entreesDeFlux) {
    if (!semblePertinent(e)) { ecartes += 1; continue; }
    const u = urlNormalisee(e.url);
    if (!u) { ecartes += 1; continue; }
    if (vus.has(u)) { connus += 1; continue; }
    vus.add(u);
    retenus.push(candidatVersEntree(e, opts));
  }
  return { nouveaux: retenus, ecartes, deja_connus: connus, lus: entreesDeFlux.length };
}

/**
 * LES FAITS DU DOSSIER PARTENAIRES, tires du registre et de lui seul.
 *
 * Pourquoi une fonction et pas un texte ecrit a la main : un dossier
 * commercial qui annonce « quatre citations » vieillit mal. Le jour ou une
 * cinquieme arrive, le dossier ment par defaut ; le jour ou une entree est
 * infirmee, il mente dans l'autre sens. Ici, les chiffres sortent du registre
 * a chaque construction du site.
 *
 * Elle part de pourLeSite(), donc les categories F et G ne peuvent pas y
 * entrer : un annuaire ne demarche pas un annonceur, et une piste non
 * verifiee n'est pas un argument de vente (ORDRE DE MISSION, section 6).
 *
 * Aucune valeur n'est inventee : une annee inconnue vaut null, jamais zero
 * (R-11), et aucun chiffre d'audience n'apparait ici -- le registre n'en
 * contient pas, et un dossier n'a pas a en deduire.
 */
export function dossier(references = []) {
  const refs = pourLeSite(references);
  const ind = indicateurs(references);

  // Un media, pas une publication : « Blast » compte une fois meme avec deux
  // articles, et porte en exemple le plus recent des deux.
  const RANG = { A: 0, B: 1, C: 2, D: 3, E: 4 };
  const parMedia = new Map();
  for (const r of refs) {
    const cle = r.media || r.domaine || 'média non nommé';
    const e = parMedia.get(cle) || {
      media: cle, domaine: r.domaine || '', pays: r.pays || '',
      nombre: 0, categories: new Set(), exemple: null,
    };
    e.nombre += 1;
    e.categories.add(r.categorie);
    if (!e.exemple || (r.date_publication || '') > (e.exemple.date_publication || '')) {
      e.exemple = r;
    }
    parMedia.set(cle, e);
  }
  const medias = [...parMedia.values()]
    .map((e) => {
      const categories = [...e.categories].sort();
      return { ...e, categories, rang: RANG[categories[0]] ?? 9 };
    })
    .sort((a, b) => a.rang - b.rang
      || b.nombre - a.nombre
      || a.media.localeCompare(b.media, 'fr'));

  const ans = refs.map((r) => (r.date_publication || '').slice(0, 4))
    .filter((a) => /^\d{4}$/.test(a)).sort();

  return {
    total: refs.length,
    citations: ind.citations_independantes,
    reprises: ind.reprises,
    institutionnelles: ind.references_institutionnelles,
    medias,
    nombre_medias: medias.length,
    pays: [...new Set(refs.map((r) => r.pays).filter(Boolean))].sort(),
    langues: [...new Set(refs.map((r) => r.langue).filter(Boolean))].sort(),
    premiere_annee: ans[0] || null,
    derniere_annee: ans[ans.length - 1] || null,
  };
}

/** Le mois qui vient de s'achever, au format AAAA-MM. */
export function moisPrecedent(aujourdhui = new Date()) {
  const d = new Date(Date.UTC(
    aujourdhui.getUTCFullYear(), aujourdhui.getUTCMonth(), 1,
  ));
  d.setUTCMonth(d.getUTCMonth() - 1);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const MOIS_EN_TOUTES_LETTRES = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];

/** « 2026-11 » devient « novembre 2026 ». Un mois invalide se dit tel quel. */
export function moisEnClair(mois = '') {
  const m = /^(\d{4})-(\d{2})$/.exec(mois);
  if (!m) return mois || 'mois inconnu';
  const n = Number(m[2]);
  if (n < 1 || n > 12) return mois;
  return `${MOIS_EN_TOUTES_LETTRES[n - 1]} ${m[1]}`;
}

/** Combien de jours compte ce mois. Sert a dire « 12 jours sur 30 ». */
function joursDuMois(mois = '') {
  const m = /^(\d{4})-(\d{2})$/.exec(mois);
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate();
}

/**
 * LE BILAN MENSUEL DU RAYONNEMENT (ordre de mission, section 13).
 *
 * Fonction PURE : elle ne lit rien, elle ne joint personne. On lui donne le
 * registre et, si on l'a, les lignes du journal de veille ; elle rend des
 * chiffres et un texte. C'est ce qui permet de l'eprouver sur des mois
 * fabriques, y compris des mois vides et des mois sans journal.
 *
 * TROIS DISTINCTIONS QU'ELLE TIENT, et dont chacune a deja coute quelque
 * chose ailleurs dans ce projet :
 *
 *  1. « Ajoutee au registre ce mois-ci » n'est pas « parue ce mois-ci ». Un
 *     article de 2024 decouvert en decembre 2026 est un ajout de decembre et
 *     une parution de 2024. Les deux chiffres sont donnes, jamais melanges.
 *
 *  2. UN MOIS SANS NOUVELLE REFERENCE N'EST PAS UNE PANNE, et une veille
 *     arretee n'est pas un mois calme. Le bilan lit donc la CADENCE du
 *     journal de veille : combien de jours elle a parle sur le nombre de
 *     jours du mois (R-28). Sans journal, il dit « inconnu » -- jamais zero
 *     (R-11).
 *
 *  3. Le bilan part MEME s'il n'y a rien a annoncer. C'est l'inverse de la
 *     veille quotidienne, et c'est voulu : un rendez-vous mensuel qui se tait
 *     les mois creux apprend au lecteur que le silence est une bonne
 *     nouvelle, et le jour ou la chaine casse, personne ne le remarque
 *     (R-33).
 */
export function rapportMensuel(references = [], { mois, journalVeille = null } = {}) {
  const dans = (d) => typeof d === 'string' && d.slice(0, 7) === mois;
  const publiees = references.filter(estPubliable);

  const ajoutees = dedoublonner(publiees.filter((r) => dans(r.date_decouverte)))
    .sort((a, b) => (b.date_publication || '').localeCompare(a.date_publication || ''));
  const parues = dedoublonner(publiees.filter((r) => dans(r.date_publication)))
    .sort((a, b) => (b.date_publication || '').localeCompare(a.date_publication || ''));

  const ind = indicateurs(references);
  const faits = dossier(references);

  // La cadence de la veille. Un journal absent n'est pas un journal vide :
  // le premier se dit « inconnu », le second se dit « 0 jour ».
  let cadence = { jours: null, jours_du_mois: joursDuMois(mois), echecs: null, connue: false };
  if (Array.isArray(journalVeille)) {
    const duMois = journalVeille.filter((l) => l && dans(l.quand));
    cadence = {
      jours: new Set(duMois.map((l) => String(l.quand).slice(0, 10))).size,
      jours_du_mois: joursDuMois(mois),
      echecs: duMois.filter((l) => l.etat === 'echec').length,
      connue: true,
    };
  }

  const n = (x, un, plusieurs) => `${x} ${x > 1 ? plusieurs : un}`;
  const lignes = [];

  lignes.push(`BILAN DU RAYONNEMENT — ${moisEnClair(mois).toUpperCase()}`, '');

  if (!ajoutees.length && !parues.length) {
    lignes.push('Aucune référence nouvelle ce mois-ci : rien n’a été ajouté au '
      + 'registre, et aucune publication recensée n’est parue pendant le mois.', '');
  } else {
    lignes.push(`${n(ajoutees.length, 'référence ajoutée', 'références ajoutées')} `
      + `au registre, ${n(parues.length, 'publication parue', 'publications parues')} `
      + 'pendant le mois.', '');
  }

  if (ajoutees.length) {
    lignes.push('CE QUI EST ENTRÉ AU REGISTRE');
    // Une issue ne se lit pas si elle fait trois ecrans. Au-dela de quinze,
    // on nomme le reste au lieu de le derouler -- et on le DIT, pour que
    // personne ne croie la liste complete.
    const MONTREES = 15;
    for (const r of ajoutees.slice(0, MONTREES)) {
      lignes.push(`  · ${r.media || '?'} — ${r.titre || '?'}`
        + `${r.date_publication ? ` (${r.date_publication})` : ' (date de parution inconnue)'}`
        + `\n    ${CATEGORIES[r.categorie] || r.categorie} · ${r.url || 'sans adresse'}`);
    }
    if (ajoutees.length > MONTREES) {
      lignes.push(`  … et ${ajoutees.length - MONTREES} autre(s), non détaillée(s) ici.`,
        '  La liste complète : https://www.tandemtv.net/dans-les-medias/');
    }
    lignes.push('');
  }

  lignes.push('ÉTAT DU REGISTRE',
    `  ${n(faits.total, 'référence publiée', 'références publiées')}`
    + ` · ${n(faits.nombre_medias, 'média', 'médias')}`
    + ` · ${n(faits.pays.length, 'pays', 'pays')}`
    + `${faits.premiere_annee ? ` · depuis ${faits.premiere_annee}` : ''}`,
    `  dont ${n(ind.citations_independantes, 'citation journalistique indépendante',
      'citations journalistiques indépendantes')}`,
    `  ${n(ind.en_attente_validation, 'piste en attente de vérification',
      'pistes en attente de vérification')}`,
    '');

  lignes.push('LA VEILLE QUOTIDIENNE');
  if (!cadence.connue) {
    lignes.push('  Cadence inconnue : le journal de veille n’a pas pu être lu. '
      + 'Ce n’est pas « elle n’a pas tourné ».');
  } else if (cadence.jours_du_mois) {
    lignes.push(`  Elle a parlé ${cadence.jours} jour(s) sur ${cadence.jours_du_mois}.`
      + (cadence.echecs ? ` ${n(cadence.echecs, 'passage en échec', 'passages en échec')}.` : ''));
    if (cadence.jours < cadence.jours_du_mois - 2) {
      lignes.push('  ⚠ Des jours manquent. Un mois calme et une veille arrêtée '
        + 'se ressemblent : vérifier avant de conclure.');
    }
  }
  lignes.push('');

  lignes.push('CE QUI N’EST PAS MESURÉ',
    `  · liens entrants vers tandemtv.net : inconnu sur `
    + `${ind.liens_entrants.inconnus} référence(s)`,
    '  · audience apportée par ces reprises : non mesurée',
    '');

  lignes.push('Les catégories « annuaire » et « non vérifiée » ne sont jamais '
    + 'comptées ici : elles ne sont pas du rayonnement.');

  return {
    mois,
    mois_en_clair: moisEnClair(mois),
    ajoutees,
    parues,
    cadence,
    total_publie: faits.total,
    citations: ind.citations_independantes,
    en_attente: ind.en_attente_validation,
    titre: `Rayonnement — bilan de ${moisEnClair(mois)}`,
    texte: lignes.join('\n'),
  };
}

/**
 * ARCHIVAGE DOCUMENTAIRE (ordre de mission, section 11).
 *
 * POURQUOI. Une revue de presse qui renvoie vers des pages mortes ne vaut
 * rien, et les pages meurent : un media refait son site, un article passe
 * derriere un abonnement, un domaine expire. Chaque reference publiee doit
 * donc porter sa propre copie, chez un tiers independant de nous comme du
 * media cite.
 *
 * CE QU'ON NE FAIT PAS. On ne telecharge pas l'article, on ne stocke pas son
 * texte, on ne contourne aucun abonnement : on demande a la Wayback Machine
 * si elle en a une copie, et sinon on lui demande d'en prendre une. Ce qui
 * est archive l'est par elle, selon ses propres regles.
 */

/** « 20260421021909 » devient « 2026-04-21 ». Autre chose devient null. */
export function dateArchive(horodatage = '') {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(String(horodatage));
  if (!m) return null;
  const [, a, mo, j] = m;
  if (Number(mo) < 1 || Number(mo) > 12 || Number(j) < 1 || Number(j) > 31) return null;
  return `${a}-${mo}-${j}`;
}

/**
 * Lit la reponse de l'API de disponibilite de la Wayback Machine.
 *
 * Forme reelle, relevee le 12 decembre 2026 sur l'article de Blast :
 *   {"url":"…","archived_snapshots":{"closest":{"status":"200",
 *    "available":true,"url":"http://web.archive.org/web/2026…/…",
 *    "timestamp":"20260421021909"}}}
 * Quand rien n'est archive, `archived_snapshots` est un objet VIDE.
 *
 * TROIS ISSUES, jamais deux (R-02) : une copie existe · aucune copie
 * n'existe · la reponse est inexploitable. La troisieme n'est pas la
 * deuxieme, et c'est tout l'interet : « pas de copie » declenche une demande
 * d'archivage, « je n'ai pas compris la reponse » n'en declenche aucune et se
 * signale.
 */
export function lireDisponibilite(reponse) {
  let data = reponse;
  if (typeof reponse === 'string') {
    try { data = JSON.parse(reponse); } catch { return { etat: 'illisible' }; }
  }
  if (!data || typeof data !== 'object') return { etat: 'illisible' };
  const instantanes = data.archived_snapshots;
  if (!instantanes || typeof instantanes !== 'object') return { etat: 'illisible' };
  const proche = instantanes.closest;
  if (!proche) return { etat: 'absente' };
  if (proche.available !== true) return { etat: 'absente' };
  if (proche.status && String(proche.status) !== '200') return { etat: 'absente' };
  if (!proche.url) return { etat: 'illisible' };
  return {
    etat: 'archivee',
    // La Wayback Machine repond en http ; on sert du https au lecteur.
    url: String(proche.url).replace(/^http:\/\//, 'https://'),
    quand: dateArchive(proche.timestamp),
  };
}

/** Une reference porte-t-elle une archive exploitable ? */
export function estArchivee(ref) {
  return Boolean(ref && typeof ref.archive === 'string'
    && /^https?:\/\//.test(ref.archive));
}

/**
 * Les references publiees qui n'ont pas encore de copie.
 *
 * On n'archive QUE le publiable : archiver une piste non verifiee reviendrait
 * a demander une copie perenne d'une page dont on ne sait pas encore si elle
 * nous concerne.
 *
 * ATTENTION, ET C'EST UN PIEGE QUI A DEJA MORDU : les entrees rendues ici
 * sont des COPIES, pas les objets du registre. dedoublonner() reconstruit
 * chaque entree (`{ ...tries[0], doublons }`) pour y poser le nombre de
 * doublons. Ecrire dans l'une d'elles ne change donc RIEN au registre, et le
 * fichier reecrit ensuite est identique a lui-meme -- pendant que le journal
 * annonce « 3 copies enregistrees ». Qui veut MODIFIER une entree doit la
 * reprendre par son identifiant avec parIdentifiant().
 */
export function aArchiver(references = []) {
  return pourLeSite(references).filter((r) => !estArchivee(r));
}

/**
 * L'entree du registre elle-meme, par son identifiant.
 *
 * Existe pour une seule raison : rendre l'objet VRAI, celui qu'on peut
 * modifier, la ou les fonctions de lecture rendent des copies. Voir
 * l'avertissement de aArchiver().
 */
export function parIdentifiant(references = [], id) {
  if (!id) return null;
  return references.find((r) => r && r.id === id) || null;
}
