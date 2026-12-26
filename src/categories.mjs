// Catégories des vidéos pour l'app (retour d'un bêta-testeur, 26/12/2026 :
// « tri, filtre… je ne sais pas quel sujet il y a »). Les 10 noms ont été
// validés par Michael. Le classement relu vit dans data/categories-videos.json ;
// toute vidéo qui n'y est pas encore (une nouvelle) est classée ici, d'après les
// mots de son titre, de son résumé et le nom de son émission.

const plier = (s) => String(s || '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[’`]/g, "'");

// Mots qui désignent chaque catégorie (texte déjà plié : sans accents, minuscules).
const MOTS = {
  guerre: /guerre|gaza|hamas|hezbollah|tsahal|otage|terror|attentat|7 octobre|missile|soldat|armee|houthi|frappe|militaire|securite|shin bet|mossad|cessez/g,
  geopolitique: /iran|liban|syrie|geopoliti|proche.orient|trump|etats.unis|americ|arabie|saoudi|onu\b|diplomat|accords d'abraham|russie|chine|turquie|egypte|qatar|europe|palestin/g,
  politique: /knesset|netanyahou|netanyahu|bibi|election|gouvernement|coalition|ministre|politique israel|cour supreme|reforme judiciaire|eisenkot|bennett|lapid|gantz|politiquement/g,
  antisemitisme: /antisemit|antisionis|france|macron|\blfi\b|melenchon|diaspora|juifs de france|communaute|hasbara|propagande|boycott|universit|islamis/g,
  judaisme: /\brav\b|torah|paracha|hanouk|hannouk|chabbat|shabbat|kippour|pessah|souccot|pourim|rosh|roch|priere|talmud|kabbal|spiritu|emouna|breslev|halakh|mitsv|mitzv|rabbin/g,
  histoire: /histoir|proces|shoah|holocaust|1948|1967|ben gourion|herzl|sionis|epoque|antique|alya|aliyah/g,
  israel: /tour d'israel|guide en tandem|visite|jerusalem|tel.aviv|galilee|neguev|desert|eilat|haifa|cesaree|kibboutz|randonn|voyage|touris/g,
  culture: /livre|litterai|roman|auteur|art connexion|artiste|musique|musical|chanson|serie|film|cinema|people|theatre|archidesign|humour|coup de coeur/g,
  sante: /sante|medecin|medical|healthy|fitness|cuisine|food|recette|beaute|feel good|nutrition|cancer|psych|bien.etre|sport|enfant|ado\b/g,
  economie: /economi|start.up|entrepr|\btech|innovation|scale up|shekel|banque|immobili|emploi|crypto|financ|business|pouvoir d'achat/g,
};

// Émissions dont le thème est connu : un bonus pour leur catégorie.
const EMISSIONS = [
  [/tour d'israel|guide en tandem/, 'israel'],
  [/\brav\b|spiritualite juive|mais quel peuple/, 'judaisme'],
  [/antisemitisme|hasbara/, 'antisemitisme'],
  [/sante medecine|duo de doc|healthy|fitness|cuisine|bari food|beaute|feel good|petit deviendra|projet ado|atout coeur/, 'sante'],
  [/litteraire|art connexion|serie \/ movie|live musical|people|archidesign|instant musique|5 sur 5|journal de l'ado/, 'culture'],
  [/grands proces|histoire des juifs|histoires d'israel|histoires juives|histoire en perspective|jewish story|fabuleux destin/, 'histoire'],
  [/^gaza$/, 'guerre'],
  [/^iran$|geopolitique|haolam hamedoubar/, 'geopolitique'],
  [/politiquement votre|knesset et match|entre nous soit dit/, 'politique'],
  [/objectif entreprendre|scale up|tech @ break/, 'economie'],
];

/** Une ou deux catégories (slugs) pour une vidéo, d'après ses mots. */
export function classerVideo({ titre = '', resume = '', emission = '' } = {}) {
  const texte = plier(`${titre} ${resume} ${emission}`);
  const score = {};
  for (const [slug, re] of Object.entries(MOTS)) {
    const n = (texte.match(re) || []).length;
    if (n) score[slug] = n;
  }
  const e = plier(emission);
  for (const [re, slug] of EMISSIONS) {
    if (re.test(e)) { score[slug] = (score[slug] || 0) + 3; break; }
  }
  const tri = Object.entries(score).sort((a, b) => b[1] - a[1]);
  if (!tri.length) return [];
  const seuil = Math.max(2, tri[0][1] - 1);
  const retenues = tri.filter(([, n]) => n >= seuil).slice(0, 2).map(([s]) => s);
  return retenues.length ? retenues : [tri[0][0]];
}

/**
 * Le fichier /app/categories.json de l'app : la liste, et les catégories de
 * chaque vidéo (classement relu d'abord, sinon automatique).
 */
export function categoriesPourApp(videos, relu) {
  const liste = relu?.categories || [];
  const connues = new Set(liste.map((c) => c.slug));
  const parVideo = { ...(relu?.videos || {}) };
  for (const v of videos) {
    if (parVideo[v.id]) continue;
    const k = classerVideo({
      titre: v.title,
      resume: v.description,
      emission: v.playlists?.[0]?.title || '',
    }).filter((s) => connues.has(s));
    if (k.length) parVideo[v.id] = k;
  }
  const nombre = {};
  for (const v of videos) for (const s of parVideo[v.id] || []) nombre[s] = (nombre[s] || 0) + 1;
  return {
    categories: liste.map((c) => ({ ...c, nombre: nombre[c.slug] || 0 })),
    videos: parVideo,
  };
}
