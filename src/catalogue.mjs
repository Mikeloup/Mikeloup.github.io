/**
 * LE CATALOGUE DES EMISSIONS, lu sans clef YouTube.
 *
 * Deux outils en ont besoin -- celui qui propose des correspondances et celui
 * qui les applique. Ils doivent lire la MEME source, sinon ils finiront par
 * ne pas parler des memes videos (R-25).
 *
 * D'abord data/cache.json, ecrit par une construction reelle du site. Sinon
 * le search.json publie. Jamais l'API de YouTube : cet outil n'a pas a
 * demander de clef.
 */
import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Sans accents, sans apostrophes typographiques, en minuscules.
 *
 * Sert a comparer un morceau de titre ecrit a la main avec le titre reel
 * d'une emission : « desobeir a l'air du temps » doit retrouver
 * « désobéir à l’air du temps ». Les apostrophes droites et courbes se
 * melangent dans les titres YouTube, et personne ne doit avoir a deviner
 * laquelle taper.
 */
export const aplati = (t = '') => String(t)
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[\u2019\u2018'`]/g, "'")
  .replace(/\s+/g, ' ')
  .toLowerCase().trim();

export async function lireCatalogue(RACINE, config) {
  try {
    const c = JSON.parse(await fs.readFile(path.join(RACINE, 'data', 'cache.json'), 'utf8'));
    if (Array.isArray(c.videos) && c.videos.length) {
      console.log(`Catalogue : data/cache.json, ${c.videos.length} vidéos.`);
      return c.videos.map((v) => ({
        id: v.id, titre: v.title, texte: v.description || '', quand: v.publishedAt,
      }));
    }
  } catch { /* pas de cache : on tente le site */ }
  const url = `${config.siteUrl.replace(/\/$/, '')}/search.json`;
  let r;
  try {
    r = await fetch(url, { signal: AbortSignal.timeout(30000) });
  } catch (e) {
    // Un message clair vaut mieux qu'une pile d'appels : cet outil doit
    // tourner sur la machine de Michael, et lui dire quoi faire.
    console.error(`ARRET : ni data/cache.json ni ${url} ne sont accessibles.`);
    console.error(`        (${e.cause?.code || e.name})`);
    console.error('        Lancez d\'abord une construction réelle du site');
    console.error('        (node build.mjs, avec la clé YouTube), ou lancez cet');
    console.error('        outil depuis une machine qui peut joindre le site.');
    process.exit(1);
  }
  if (!r.ok) {
    console.error(`ARRET : ${url} a répondu ${r.status}.`);
    process.exit(1);
  }
  const liste = await r.json();
  console.log(`Catalogue : ${url}, ${liste.length} vidéos.`);
  return liste.map((v) => ({ id: v.i, titre: v.t, texte: v.d || '', quand: v.p }));
}
