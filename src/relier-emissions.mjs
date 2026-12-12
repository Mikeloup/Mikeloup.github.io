/**
 * RAPPROCHER UN ARTICLE DE PRESSE ET UNE EMISSION (ordre de mission, § 5).
 *
 * Fonction PURE, sans reseau et sans fichier : on lui donne une reference et
 * une video, elle rend une note et ses raisons. C'est ce qui permet de
 * l'eprouver sur des cas fabriques -- et notamment sur le cas interdit : une
 * video publiee APRES l'article qu'elle est censee avoir inspire.
 *
 * Elle ne decide RIEN. L'outil qui s'en sert ecrit des propositions a relire,
 * jamais dans le registre : un lien faux est pire qu'un lien absent.
 */

/** Sans accents, en minuscules, pour comparer « Goldin » et « goldin ». */
const nu = (s = '') => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase();

// Les mots qui n'aident a rien : ils sont dans tous les titres.
const VIDES = new Set(('le la les un une des de du d au aux et ou a en sur '
  + 'pour par avec sans dans que qui quoi est sont ce cette ses son sa leur '
  + 'tandem tv israel interview entretien emission video chaine').split(' '));

const mots = (s = '') => nu(s).split(/[^a-z0-9]+/)
  .filter((m) => m.length > 3 && !VIDES.has(m));

/**
 * Note une correspondance possible. Plus c'est haut, plus c'est probable.
 *
 * LE NOM D'UNE PERSONNE PESE LE PLUS, parce que c'est le seul element qui
 * identifie vraiment une emission : un titre d'article partage souvent des
 * mots avec cinquante videos, mais « Mehenni » n'apparait que dans les
 * siennes.
 *
 * LA DATE NE PEUT QUE CONFIRMER, jamais decider seule : un article parle d'une
 * emission ANTERIEURE, parfois de plusieurs mois. Une video publiee APRES
 * l'article est en revanche disqualifiante.
 */
export function noter(ref, video) {
  const tv = nu(video.titre);
  const dv = nu(video.texte);
  let note = 0;
  const raisons = [];

  for (const p of ref.personnes || []) {
    const nom = nu(p).split(/\s+/).filter((m) => m.length > 3).pop();
    if (!nom) continue;
    if (tv.includes(nom)) { note += 5; raisons.push(`« ${p} » dans le titre`); }
    else if (dv.includes(nom)) { note += 2; raisons.push(`« ${p} » dans la description`); }
  }

  const communs = mots(ref.titre).filter((m) => tv.includes(m));
  if (communs.length) {
    note += Math.min(3, communs.length);
    raisons.push(`mots communs : ${communs.slice(0, 4).join(', ')}`);
  }

  if (ref.date_publication && video.quand) {
    const ecart = (new Date(ref.date_publication) - new Date(video.quand)) / 86400000;
    if (Number.isFinite(ecart)) {
      if (ecart < -2) return { note: 0, raisons: ['vidéo postérieure à l’article'] };
      if (ecart <= 30) { note += 2; raisons.push(`${Math.round(ecart)} jour(s) avant l’article`); }
      else if (ecart <= 120) { note += 1; raisons.push(`${Math.round(ecart)} jours avant l’article`); }
    }
  }
  return { note, raisons };
}
