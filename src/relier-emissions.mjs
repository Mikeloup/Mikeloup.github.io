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

  // UN NOM SE CHERCHE EN MOT ENTIER, jamais en morceau de mot. Mesure du
  // 12 decembre 2026 : « Amar » se trouvait dans « Samarie », et deux
  // emissions de Judee-Samarie etaient proposees pour un article sur Paul
  // Amar. Un bout de nom n'est pas un nom.
  const motEntier = (foin, aiguille) => new RegExp(`(^|[^a-z0-9])${
    aiguille.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(foin);

  for (const p of ref.personnes || []) {
    const nom = nu(p).split(/\s+/).filter((m) => m.length > 3).pop();
    if (!nom) continue;
    if (motEntier(tv, nom)) { note += 5; raisons.push(`« ${p} » dans le titre`); }
    else if (motEntier(dv, nom)) { note += 2; raisons.push(`« ${p} » dans la description`); }
  }

  // LE TITRE PESE PLUS QUE LE NOM QUAND IL SE RECOUVRE VRAIMENT. Mesure du
  // meme jour : pour « Israël trahi par Trump ? », l'emission qui porte
  // exactement ce titre arrivait DEUXIEME, derriere une autre emission du
  // meme invite -- parce qu'un second nom trouve dans la description pesait
  // plus que quatre mots du titre. Ce qui departage deux emissions d'un meme
  // invite, c'est le sujet, donc le titre.
  const attendus = mots(ref.titre);
  const communs = attendus.filter((m) => tv.includes(m));
  if (communs.length) {
    const part = communs.length / Math.max(1, attendus.length);
    note += Math.min(4, communs.length);
    if (part >= 0.5 && communs.length >= 3) {
      note += 4;
      raisons.push('le titre de l’émission recouvre celui de l’article');
    }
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
