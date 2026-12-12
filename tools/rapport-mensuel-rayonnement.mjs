/**
 * LE BILAN MENSUEL DU RAYONNEMENT (ordre de mission, section 13).
 *
 * Lit le registre et le journal de veille, construit le bilan du mois ecoule,
 * l'affiche et le pose dans GITHUB_OUTPUT pour que la chaine en fasse une
 * issue du depot. Il ne publie rien sur le site et n'utilise PAS OneSignal :
 * ce canal appartient aux telespectateurs.
 *
 * Toute la logique vit dans src/rayonnement.mjs, en fonction pure, pour
 * qu'elle soit eprouvable sur des mois fabriques. Ce fichier ne fait que
 * lire des fichiers et ecrire des lignes.
 *
 *   node tools/rapport-mensuel-rayonnement.mjs            # le mois ecoule
 *   node tools/rapport-mensuel-rayonnement.mjs --mois 2026-12
 *
 * CODE DE SORTIE. 0 quand le bilan a pu etre fait, meme s'il est vide -- un
 * mois sans nouvelle reference est un resultat, pas une panne. 1 quand le
 * REGISTRE n'a pas pu etre lu : la, le bilan serait un mensonge poli, et il
 * vaut mieux que la chaine sorte en rouge. Un journal de veille absent ne
 * fait pas echouer : le bilan dit « cadence inconnue ».
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ray from '../src/rayonnement.mjs';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOSSIER = path.join(RACINE, 'data', 'rayonnement');

const args = process.argv.slice(2);
const i = args.indexOf('--mois');
const mois = i >= 0 && args[i + 1] ? args[i + 1] : ray.moisPrecedent();

if (!/^\d{4}-\d{2}$/.test(mois)) {
  console.error(`Mois illisible : « ${mois} ». Attendu : AAAA-MM.`);
  process.exit(1);
}

// LE REGISTRE. Son absence est une panne, pas un mois vide.
let registre;
try {
  registre = JSON.parse(await fs.readFile(path.join(DOSSIER, 'registre.json'), 'utf8'));
} catch (e) {
  console.error(`ARRET : le registre n'a pas pu être lu (${e.message}). `
    + 'Aucun bilan ne sera publié : un bilan vide ferait croire à un mois calme.');
  process.exit(1);
}

// LE JOURNAL DE VEILLE. Son absence n'est pas une panne, mais elle se dit.
let journal = null;
try {
  const brut = await fs.readFile(path.join(DOSSIER, 'journal-veille.jsonl'), 'utf8');
  journal = brut.split('\n').filter(Boolean).map((l) => {
    try { return JSON.parse(l); } catch { return null; }
  }).filter(Boolean);
} catch {
  journal = null;
}

const bilan = ray.rapportMensuel(registre.references || [], { mois, journalVeille: journal });

console.log(bilan.texte);

if (process.env.GITHUB_OUTPUT) {
  const sortie = process.env.GITHUB_OUTPUT;
  const bloc = `titre=${bilan.titre}\n`
    + `mois=${bilan.mois}\n`
    + `ajoutees=${bilan.ajoutees.length}\n`
    + `corps<<FIN_DU_CORPS\n${bilan.texte}\nFIN_DU_CORPS\n`;
  await fs.appendFile(sortie, bloc);
}

// Le bilan laisse sa propre trace : sans elle, un mois sans issue serait
// indiscernable d'un mois sans chaine (R-27).
await fs.appendFile(path.join(DOSSIER, 'journal-bilans.jsonl'),
  `${JSON.stringify({
    quand: new Date().toISOString(),
    canal: 'rayonnement',
    type: 'bilan-mensuel',
    etat: 'publie',
    mois: bilan.mois,
    ajoutees: bilan.ajoutees.length,
    parues: bilan.parues.length,
    total_publie: bilan.total_publie,
    cadence_veille: bilan.cadence.connue ? bilan.cadence.jours : 'inconnue',
  })}\n`).catch(() => { /* un journal qui echoue ne doit pas tuer le bilan */ });
