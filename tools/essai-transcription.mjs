/**
 * EPREUVES DE LA TRANSCRIPTION SUR LA PAGE (ordre de mission, § 15).
 *
 * LE DEFAUT QU'ELLES EMPECHENT DE REVENIR. Le bouton « Afficher toute la
 * transcription » n'a jamais rien fait : la feuille de style replie le corps
 * a 352 pixels et attend la classe « ouvert », et aucun script ne la posait.
 * Mesure du 12 decembre 2026 sur une page reelle du site : 352 pixels
 * visibles sur 9 406, soit 96 % de la transcription hors de portee -- sur
 * plus de mille emissions. La page promettait, la machine ne faisait pas
 * (R-24).
 *
 * CE QUE CE FICHIER NE PEUT PAS FAIRE. Il lit le code, il n'ouvre pas de
 * navigateur : ce depot n'a aucune dependance, et en ajouter une pour une
 * epreuve serait payer cher. Le comportement reel a ete verifie dans un
 * navigateur, a la main, sur une page d'essai : bouton, repli, recherche,
 * surlignage, horodatages conserves.
 *
 *   node tools/essai-transcription.mjs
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

const js = await fs.readFile(path.join(ROOT, 'assets', 'app.js'), 'utf8');
const css = await fs.readFile(path.join(ROOT, 'assets', 'style.css'), 'utf8');
const rendu = await fs.readFile(path.join(ROOT, 'src', 'render.mjs'), 'utf8');

// LE BOUTON. Le style attend « ouvert » : quelqu'un doit la poser.
vrai('la feuille de style replie le corps', /\.transcription-corps\[data-repliable\]/.test(css));
vrai('et attend la classe « ouvert »', /\.transcription-corps\.ouvert/.test(css));
vrai('LE SCRIPT POSE BIEN CETTE CLASSE', /classList\.toggle\('ouvert'/.test(js));
vrai('il écoute le bouton', /\[data-deplier\]/.test(js) && /addEventListener\('click'/.test(js));
vrai('le libellé du bouton change', js.includes('Replier la transcription'));
vrai('et l’état est annoncé aux lecteurs d’écran', js.includes("'aria-expanded'"));

// LA RECHERCHE.
vrai('la page porte un champ de recherche', rendu.includes('data-chercher-transcription'));
vrai('et un compteur annoncé', rendu.includes('data-compte-transcription')
  && rendu.includes('aria-live="polite"'));
vrai('le script lit ce champ', js.includes('data-chercher-transcription'));
vrai('CHERCHER DEPLIE : sinon les résultats resteraient cachés',
  /ouvrir\(true\)/.test(js));
vrai('les accents et la casse ne comptent pas', /normalize\('NFD'\)/.test(js));
vrai('un mot absent le dit', js.includes('Aucun passage ne contient ce mot'));
vrai('une recherche trop courte est refusée poliment',
  js.includes('Au moins trois lettres'));

// L'HORODATAGE DOIT SURVIVRE AU SURLIGNAGE : c'est lui qui lance la vidéo.
vrai('LE TEXTE SURLIGNE VIT DANS SON PROPRE ELEMENT, pas dans le paragraphe',
  js.includes("className = 'tr-texte'"));
vrai('et le texte inséré est échappé', /createTextNode\(t\)/.test(js));
vrai('le surlignage a un style', /\.transcription-corps mark/.test(css));

// Le reste de la section, inchangé.
vrai('la mention « transcription automatique » est conservée',
  rendu.includes('Transcription automatique de la bande son'));
vrai('les horodatages restent cliquables', rendu.includes('data-seek="${Math.floor(b.debut)}"'));

console.log(`\n${faites} épreuve(s), ${ratees} ratée(s).`);
if (ratees) process.exit(1);
