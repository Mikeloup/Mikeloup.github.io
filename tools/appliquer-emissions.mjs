/**
 * APPLIQUER LES CORRESPONDANCES RELUES (ordre de mission, § 5).
 *
 * Lit data/rayonnement/choix-emissions.json -- une decision par reference,
 * ecrite A LA MAIN apres relecture des propositions -- et inscrit l'adresse
 * de l'emission dans le registre.
 *
 * POURQUOI UNE DECISION SE DESIGNE PAR UN MORCEAU DE TITRE, et non par un
 * rang ni par un identifiant de video :
 *   -- un RANG dependrait de la note, donc du code qui la calcule : ameliorer
 *      le classement invaliderait toutes les decisions deja prises ;
 *   -- un IDENTIFIANT de video serait juste, mais illisible : personne ne
 *      peut relire « dQw4w9WgXcQ » et dire si c'est la bonne emission.
 * Un morceau de titre se relit, se discute, et se verifie d'un coup d'oeil.
 *
 * SI UN MORCEAU DE TITRE DESIGNE ZERO OU PLUSIEURS EMISSIONS, la decision est
 * REFUSEE et nommee. Jamais « au hasard parmi les deux » : un lien faux est
 * pire qu'un lien absent.
 *
 *   node tools/appliquer-emissions.mjs --a-blanc
 *   node tools/appliquer-emissions.mjs
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ray from '../src/rayonnement.mjs';
import { lireCatalogue, aplati } from '../src/catalogue.mjs';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOSSIER = path.join(RACINE, 'data', 'rayonnement');
const A_BLANC = process.argv.includes('--a-blanc');


const config = JSON.parse(await fs.readFile(path.join(RACINE, 'site.config.json'), 'utf8'));
const registre = JSON.parse(await fs.readFile(path.join(DOSSIER, 'registre.json'), 'utf8'));

let choix;
try {
  choix = JSON.parse(await fs.readFile(path.join(DOSSIER, 'choix-emissions.json'), 'utf8'));
} catch (e) {
  console.error(`ARRET : data/rayonnement/choix-emissions.json illisible (${e.message}).`);
  process.exit(1);
}

const videos = await lireCatalogue(RACINE, config);
const base = config.siteUrl.replace(/\/$/, '');

let posees = 0;
let refusees = 0;
for (const [id, morceau] of Object.entries(choix.correspondances || {})) {
  // L'entree VRAIE du registre, pas une copie (R-37).
  const ref = ray.parIdentifiant(registre.references || [], id);
  if (!ref) { console.log(`  REFUSEE  ${id} — aucune référence de cet identifiant`); refusees += 1; continue; }

  const cible = aplati(morceau);
  const trouvees = videos.filter((v) => aplati(v.titre).includes(cible));
  if (trouvees.length !== 1) {
    console.log(`  REFUSEE  ${id} — « ${morceau} » désigne ${trouvees.length} émission(s)`);
    for (const t of trouvees.slice(0, 4)) console.log(`             ${t.titre}`);
    refusees += 1;
    continue;
  }

  const url = `${base}/video/${trouvees[0].id}/`;
  if (ref.url_tandemtv && ref.url_tandemtv !== url) {
    console.log(`  REFUSEE  ${id} — porte déjà une autre adresse ; rien n'est écrasé`);
    refusees += 1;
    continue;
  }
  if (!A_BLANC) ref.url_tandemtv = url;
  console.log(`  POSEE    ${id}\n             ${trouvees[0].titre}`);
  posees += 1;
}

if (!A_BLANC && posees) {
  await fs.writeFile(path.join(DOSSIER, 'registre.json'),
    `${JSON.stringify(registre, null, 2)}\n`);
}

const restants = ray.pourLeSite(registre.references || []).filter((r) => !r.url_tandemtv).length;
console.log(`\n${posees} adresse(s) ${A_BLANC ? 'seraient posées' : 'posées'}, `
  + `${refusees} refusée(s). ${restants} référence(s) publiée(s) encore sans lien.`);
if (A_BLANC) console.log('Essai à blanc : RIEN n’a été écrit.');

// Une décision refusée doit se voir : la chaîne ne doit pas faire la moitié
// du travail en annonçant une réussite (R-01).
if (refusees) process.exit(1);
