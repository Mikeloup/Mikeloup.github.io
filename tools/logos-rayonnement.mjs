#!/usr/bin/env node
/**
 * LES LOGOS DES MEDIAS DE LA REVUE DE PRESSE.
 *
 *   node tools/logos-rayonnement.mjs            -- telecharge ce qui manque
 *   node tools/logos-rayonnement.mjs --a-blanc  -- dit ce qu'il ferait, n'ecrit rien
 *   node tools/logos-rayonnement.mjs --refaire  -- retelecharge meme l'existant
 *
 * POURQUOI TELECHARGER PLUTOT QUE POINTER. La page de confidentialite du site
 * promet qu'aucune image ne vient d'un serveur tiers -- elle signale meme les
 * vignettes YouTube comme une dependance a supprimer. Afficher le logo de
 * Blast depuis blast-info.fr ferait voir CHAQUE LECTEUR de la page a Blast.
 * On copie donc l'icone une fois, chez nous, et le site la sert lui-meme.
 *
 * CET OUTIL NE TOURNE PAS A LA CONSTRUCTION, et c'est volontaire. Un build qui
 * depend du reseau est un build qui echoue le jour ou un site est en panne.
 * On le lance a la main, on regarde ce qu'il a pris, on l'enregistre. Le site
 * se construit ensuite sans toucher a Internet.
 *
 * ET LA PAGE MARCHE SANS LUI. Quand un logo manque, le monogramme reprend sa
 * place -- c'est pour cela qu'il reste dans le code. Aucune carte ne peut se
 * retrouver vide.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOSSIER = path.join(ROOT, 'assets', 'medias', 'rayonnement');
const A_BLANC = process.argv.includes('--a-blanc');
const REFAIRE = process.argv.includes('--refaire');
const DELAI_MS = 15_000;
const TAILLE_MAX = 400_000;

const EXTENSIONS = {
  'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp',
  'image/svg+xml': '.svg', 'image/x-icon': '.ico', 'image/vnd.microsoft.icon': '.ico',
};

async function recuperer(url, { binaire = false } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), DELAI_MS);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal, redirect: 'follow',
      headers: { 'user-agent': 'TandemTV-logos/1.0 (+https://www.tandemtv.net/)' },
    });
    if (!r.ok) return { ok: false, detail: `HTTP ${r.status}` };
    if (binaire) {
      const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const buf = Buffer.from(await r.arrayBuffer());
      if (!buf.length) return { ok: false, detail: 'fichier vide' };
      if (buf.length > TAILLE_MAX) return { ok: false, detail: `trop gros (${buf.length} o)` };
      return { ok: true, buf, type };
    }
    return { ok: true, texte: await r.text() };
  } catch (e) {
    return { ok: false, detail: e.name === 'AbortError' ? 'pas de reponse' : e.message };
  } finally { clearTimeout(t); }
}

/**
 * Les icones declarees par la page, de la meilleure a la moins bonne.
 *
 * On prefere `apple-touch-icon` : elle fait 180 pixels de cote la plupart du
 * temps, la ou un favicon classique en fait 16 et devient une bouillie des
 * qu'on l'agrandit.
 */
function iconesDe(html, base) {
  const trouvees = [];
  const balises = html.match(/<link\b[^>]*rel=["'][^"']*icon[^"']*["'][^>]*>/gi) || [];
  for (const b of balises) {
    const href = (b.match(/href=["']([^"']+)["']/i) || [])[1];
    if (!href) continue;
    const rel = ((b.match(/rel=["']([^"']+)["']/i) || [])[1] || '').toLowerCase();
    const tailles = ((b.match(/sizes=["']([^"']+)["']/i) || [])[1] || '').toLowerCase();
    const cote = Number((tailles.match(/(\d+)x\d+/) || [])[1] || 0);
    let note = cote;
    if (rel.includes('apple-touch')) note += 200;
    if (/\.svg($|\?)/i.test(href)) note += 150;
    try { trouvees.push({ url: new URL(href, base).href, note }); } catch { /* href illisible */ }
  }
  trouvees.sort((a, b) => b.note - a.note);
  return trouvees;
}

const registre = JSON.parse(
  await fs.readFile(path.join(ROOT, 'data', 'rayonnement', 'registre.json'), 'utf8'),
);
// Seuls les medias REELLEMENT PUBLIES sur la page. Inutile de telecharger le
// logo d'un annuaire de podcast qui n'apparaitra jamais.
const domaines = [...new Map(
  registre.references.filter((r) => r.publier && r.domaine)
    .map((r) => [r.domaine, r.media || r.domaine]),
).entries()];

await fs.mkdir(DOSSIER, { recursive: true });
const deja = new Set((await fs.readdir(DOSSIER).catch(() => []))
  .map((n) => n.replace(/\.[a-z0-9]+$/i, '')));

console.log(`\nLOGOS DE LA REVUE DE PRESSE — ${domaines.length} média(s) publié(s)\n`);
let pris = 0; let garde = 0; let rates = 0;

for (const [domaine, nom] of domaines) {
  if (deja.has(domaine) && !REFAIRE) {
    console.log(`  deja la      ${domaine}`);
    garde += 1;
    continue;
  }
  const page = await recuperer(`https://${domaine}/`);
  const pistes = page.ok ? iconesDe(page.texte, `https://${domaine}/`) : [];
  pistes.push({ url: `https://${domaine}/favicon.ico`, note: -1 });

  let fait = false;
  for (const piste of pistes.slice(0, 4)) {
    const img = await recuperer(piste.url, { binaire: true });
    if (!img.ok) continue;
    const ext = EXTENSIONS[img.type]
      || (path.extname(new URL(piste.url).pathname).match(/^\.(png|jpe?g|svg|ico|webp)$/i)
        ? path.extname(new URL(piste.url).pathname).toLowerCase() : null);
    if (!ext) continue;
    if (!A_BLANC) await fs.writeFile(path.join(DOSSIER, `${domaine}${ext}`), img.buf);
    console.log(`  ${A_BLANC ? 'prendrait' : 'pris     '}    ${domaine}${ext}  (${nom}, ${img.buf.length} o)`);
    pris += 1; fait = true; break;
  }
  if (!fait) {
    console.log(`  SANS LOGO    ${domaine} — ${page.ok ? 'aucune icone exploitable' : page.detail}`);
    rates += 1;
  }
}

console.log(`\n  ${pris} pris · ${garde} déjà présents · ${rates} sans logo`);
if (rates) {
  console.log('  Les médias sans logo gardent leur monogramme : la page reste complète.');
}
if (A_BLANC) console.log('\n  À BLANC : rien n’a été écrit.\n');
else console.log(`\n  Déposés dans assets/medias/rayonnement/ — à relire, puis à enregistrer.\n`);
