/**
 * AUDIT DE REFERENCEMENT DU SITE (ordre de mission, section 16).
 *
 * Lit les pages CONSTRUITES -- pas le code -- et compte ce qui compte pour un
 * moteur de recherche : titre, description, adresse canonique, balise de
 * langue, h1, partage social, doublons de titres et de descriptions.
 *
 *   node build.mjs && node tools/audit-seo.mjs
 *   node tools/audit-seo.mjs dist        # un autre dossier
 *
 * CE QU'IL NE FAIT PAS. Il ne juge pas la qualite d'un texte, il ne va pas
 * voir Google, il ne mesure aucune position. Il mesure ce qui est verifiable
 * sans rien demander a personne -- et c'est deja la moitie des defauts de
 * referencement d'un site.
 *
 * ATTENTION A LA CONSTRUCTION DE DEMONSTRATION. `--demo` remplit le
 * catalogue de textes fictifs : toutes les pages video y partagent la meme
 * description. Sur une construction de demonstration, les chiffres des pages
 * /video/ ne veulent RIEN dire. L'audit le signale au lieu de les presenter
 * comme une mesure.
 *
 * IL NE FAIT PAS ECHOUER. C'est un rapport, pas un garde-fou : il sort
 * toujours en 0, sauf si le dossier est introuvable. Un seuil arbitraire qui
 * ferait rougir la construction du site serait vite contourne.
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const DIST = process.argv[2] || 'dist';
async function* pages(d) {
  for (const e of await fs.readdir(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) yield* pages(p);
    else if (e.name === 'index.html') yield p;
  }
}
const un = (h, re) => { const m = re.exec(h); return m ? m[1].trim() : null; };
const compte = {
  total: 0, sansTitre: 0, titreLong: 0, titreCourt: 0,
  sansDescription: 0, descLongue: 0, descCourte: 0,
  sansCanonique: 0, sansH1: 0, plusieursH1: 0, sansOg: 0, sansLang: 0,
  noindex: 0,
};
const titres = new Map();
const descs = new Map();
// Pour chaque titre, les adresses canoniques des pages qui le portent. Dix
// pages au meme titre mais toutes canoniques vers la meme adresse ne sont PAS
// un doublon : ce sont des alias correctement declares. Les confondre ferait
// crier l'audit sur ce qui marche.
const canonParTitre = new Map();
const canonParDesc = new Map();
let demo = false;
for await (const f of pages(DIST)) {
  const h = await fs.readFile(f, 'utf8');
  compte.total += 1;
  const route = `/${path.relative(DIST, path.dirname(f))}/`.replace('/./', '/');
  const t = un(h, /<title>([^<]*)<\/title>/i);
  const d = un(h, /<meta[^>]+name="description"[^>]+content="([^"]*)"/i)
    || un(h, /<meta[^>]+content="([^"]*)"[^>]+name="description"/i);
  const c = un(h, /<link[^>]+rel="canonical"[^>]+href="([^"]*)"/i);
  const h1 = (h.match(/<h1[\s>]/gi) || []).length;
  if (!t) compte.sansTitre += 1;
  else {
    if (t.length > 65) compte.titreLong += 1;
    if (t.length < 15) compte.titreCourt += 1;
    titres.set(t, (titres.get(t) || 0) + 1);
    if (!canonParTitre.has(t)) canonParTitre.set(t, new Set());
    canonParTitre.get(t).add(c || route);
  }
  if (!d) compte.sansDescription += 1;
  else {
    if (d.length > 165) compte.descLongue += 1;
    if (d.length < 70) compte.descCourte += 1;
    descs.set(d, (descs.get(d) || 0) + 1);
    if (!canonParDesc.has(d)) canonParDesc.set(d, new Set());
    canonParDesc.get(d).add(c || route);
  }
  if (!c) compte.sansCanonique += 1;
  if (!h1) compte.sansH1 += 1;
  if (h1 > 1) compte.plusieursH1 += 1;
  if (!/property="og:title"/.test(h)) compte.sansOg += 1;
  if (!/<html[^>]+lang="/.test(h)) compte.sansLang += 1;
  if (/texte de présentation fictif/.test(h)) demo = true;
  if (/name="robots"[^>]*noindex|noindex[^>]*name="robots"/i.test(h)) compte.noindex += 1;
}
if (demo) {
  console.log('⚠ CONSTRUCTION DE DÉMONSTRATION : les pages /video/ portent des');
  console.log('  textes fictifs. Leurs titres et descriptions ne sont PAS une mesure.');
  console.log('  Pour un audit réel : node build.mjs (avec la clé YouTube), puis cet outil.\n');
}
console.log(JSON.stringify(compte, null, 1));
const dblT = [...titres].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]);
const alias = dblT.filter(([t]) => (canonParTitre.get(t) || new Set()).size === 1);
const vraisDbl = dblT.filter(([t]) => (canonParTitre.get(t) || new Set()).size > 1);
const dblD = [...descs].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]);
const aliasD = dblD.filter(([d]) => (canonParDesc.get(d) || new Set()).size === 1);
const vraisDblD = dblD.filter(([d]) => (canonParDesc.get(d) || new Set()).size > 1);
console.log(`\nTitres en double : ${dblT.length}`);
console.log(`  dont ${alias.length} sans conséquence (alias à canonique commune)`);
console.log(`  et ${vraisDbl.length} à regarder :`);
for (const [t, n] of vraisDbl.slice(0, 8)) console.log(`  ${String(n).padStart(4)} × ${t.slice(0, 80)}`);
if (!vraisDbl.length) console.log('  (aucun)');
console.log(`\nDescriptions en double : ${dblD.length}`);
console.log(`  dont ${aliasD.length} sans conséquence (alias à canonique commune)`);
console.log(`  et ${vraisDblD.length} à regarder :`);
for (const [t, n] of vraisDblD.slice(0, 8)) console.log(`  ${String(n).padStart(4)} × ${t.slice(0, 80)}`);
if (!vraisDblD.length) console.log('  (aucune)');
