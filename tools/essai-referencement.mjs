/**
 * EPREUVES DE REFERENCEMENT (ordre de mission, section 16).
 *
 * Ce que l'audit du 12 decembre 2026 a trouve, et que ces epreuves empechent
 * de revenir : CINQUANTE-CINQ pages de pagination portaient exactement la
 * meme description, et neuf pages d'une meme rubrique aussi. Pour un moteur,
 * des pages indiscernables se font concurrence entre elles.
 *
 * CE FICHIER LIT LE CODE, pas les pages construites. C'est un garde-fou, pas
 * l'audit : l'audit, c'est `node build.mjs && node tools/audit-seo.mjs`, et
 * lui regarde les 1 300 pages reellement produites. Les deux sont utiles et
 * ne disent pas la meme chose.
 *
 *   node tools/essai-referencement.mjs
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let faites = 0;
let ratees = 0;
function vrai(nom, condition) {
  faites += 1;
  if (condition) return;
  ratees += 1;
  console.log(`  RATEE  ${nom}`);
}

const rendu = await fs.readFile(path.join(ROOT, 'src', 'render.mjs'), 'utf8');
const config = JSON.parse(await fs.readFile(path.join(ROOT, 'site.config.json'), 'utf8'));

// LE DEFAUT DU 12 DECEMBRE. Deux endroits produisent des pages paginees ; les
// deux doivent distinguer leurs descriptions.
const numerotees = rendu.match(/\+ \(page > 1 \? ` Page \$\{page\} sur \$\{totalPages\}\.` : ''\)/g) || [];
vrai('LES DEUX FABRIQUES DE PAGES NUMEROTEES distinguent leur description',
  numerotees.length >= 2);
vrai('les pages numerotees portent leur numero dans le titre',
  /title: page > 1 \? `\$\{label\} — page \$\{page\}`/.test(rendu)
  && /title: page > 1 \? `\$\{category\.title\} — page \$\{page\}`/.test(rendu));
vrai('une page numerotee est canonique vers ELLE-MEME, pas vers la premiere',
  (rendu.match(/canonical: page > 1 \? `\$\{base\}page\/\$\{page\}\/` : base/g) || []).length >= 2);

// LA LONGUEUR N'EST PAS UNE EPREUVE, et c'est delibere. Un moteur coupe
// l'AFFICHAGE d'une description vers 155 caracteres, mais il lit la suite, et
// il reecrit souvent le texte lui-meme. Vingt et une pages de ce site
// depassent 165 caracteres : ce n'est pas un defaut, c'est une observation,
// et elle appartient au rapport d'audit, pas a un garde-fou qui ferait
// rougir la construction pour une question de gout. Ce qui est verifie ici,
// c'est l'ABSENCE de description -- celle-la, un moteur ne peut pas
// l'inventer.
const sansD = (config.pages || []).filter((p) => !p.description).map((p) => p.slug);
vrai(`chaque page declaree a une description${sansD.length ? ` — manque : ${sansD.join(', ')}` : ''}`,
  sansD.length === 0);

// L'outil d'audit lui-meme.
const audit = await fs.readFile(path.join(ROOT, 'tools', 'audit-seo.mjs'), 'utf8');
vrai('l’audit distingue un alias canonique d’un vrai doublon',
  audit.includes('canonParTitre') && audit.includes('canonParDesc'));
vrai('l’audit previent quand il lit une construction de demonstration',
  audit.includes('CONSTRUCTION DE DÉMONSTRATION'));
vrai('l’audit ne fait pas echouer la construction',
  !/process\.exit\(1\)/.test(audit));

console.log(`\n${faites} épreuve(s), ${ratees} ratée(s).`);
if (ratees) process.exit(1);
