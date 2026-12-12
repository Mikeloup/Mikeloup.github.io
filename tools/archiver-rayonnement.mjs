/**
 * ARCHIVAGE DES REFERENCES (ordre de mission, section 11).
 *
 * Pour chaque reference PUBLIEE qui n'a pas encore de copie, demande a la
 * Wayback Machine si elle en a une ; sinon, lui demande d'en prendre une.
 * Ecrit l'adresse de la copie dans le registre, et une ligne de journal a
 * chaque passage.
 *
 *   node tools/archiver-rayonnement.mjs --a-blanc   # ne modifie rien
 *   node tools/archiver-rayonnement.mjs             # pour de vrai
 *   node tools/archiver-rayonnement.mjs --combien 5
 *
 * CE QU'IL NE FAIT PAS, et c'est deliberé :
 *   -- il ne telecharge jamais l'article lui-meme. Il ne parle qu'a
 *      archive.org. Aucun abonnement n'est contourne, aucun texte de presse
 *      n'est copie dans ce depot ;
 *   -- il ne touche a aucune reference non publiee : archiver une piste non
 *      verifiee serait demander une copie perenne d'une page dont on ne sait
 *      pas encore si elle nous concerne ;
 *   -- il ne supprime ni ne remplace une archive deja enregistree.
 *
 * LA LENTEUR EST VOULUE. archive.org est un service gratuit et partage :
 * une pause separe chaque demande, et un passage s'arrete au bout d'un
 * nombre fixe de references. Mieux vaut dix passages tranquilles qu'un
 * passage qui se fait fermer la porte.
 *
 * CODE DE SORTIE. 0 si au moins une reponse est arrivee, meme si rien n'a pu
 * etre archive. 1 si AUCUNE n'est arrivee : « zero archive » et « archive.org
 * est injoignable » ne doivent pas se ressembler (R-11, R-22).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ray from '../src/rayonnement.mjs';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOSSIER = path.join(RACINE, 'data', 'rayonnement');

const args = process.argv.slice(2);
const A_BLANC = args.includes('--a-blanc');
const iC = args.indexOf('--combien');
const COMBIEN = iC >= 0 && Number(args[iC + 1]) > 0 ? Number(args[iC + 1]) : 10;

const PAUSE = 6000;      // entre deux demandes
const DELAI = 30000;     // avant d'abandonner une demande
const DELAI_COPIE = 90000; // prendre une copie est bien plus long que la lire
// Attentes successives avant de reverifier qu'une copie demandee est visible.
const ATTENTES_COPIE = [10000, 30000, 60000];

const dormir = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function demander(url, delai) {
  const stop = AbortSignal.timeout(delai);
  const r = await fetch(url, {
    signal: stop,
    headers: { 'user-agent': 'Tandem360/1.0 (+https://www.tandemtv.net)' },
  });
  return { statut: r.status, texte: await r.text() };
}

const registre = JSON.parse(
  await fs.readFile(path.join(DOSSIER, 'registre.json'), 'utf8'),
);
// LES OBJETS DU REGISTRE, pas les copies que rend aArchiver(). Sans cette
// reprise par identifiant, on ecrirait dans des copies : le fichier serait
// reecrit identique a lui-meme et le journal annoncerait des copies
// enregistrees qui ne le sont pas. C'est R-01 -- un message rassurant sorti
// d'un travail qui n'a rien fait -- et le defaut a bien ete commis ici le
// 12 decembre 2026, avant d'etre vu dans la sortie d'un essai a blanc.
const candidats = ray.aArchiver(registre.references || [])
  .slice(0, COMBIEN)
  .map((c) => ray.parIdentifiant(registre.references || [], c.id))
  .filter(Boolean);

console.log(`${ray.aArchiver(registre.references || []).length} référence(s) sans copie ; `
  + `ce passage en traite ${candidats.length}${A_BLANC ? ' (à blanc)' : ''}.`);

const resultats = [];
let reponses = 0;

for (const ref of candidats) {
  const cible = ref.url_canonique || ref.url;
  const dire = (etat, detail) => {
    resultats.push({ id: ref.id, etat, detail });
    console.log(`  ${etat.padEnd(12)} ${ref.media} — ${detail}`);
  };

  if (!cible) { dire('sans-adresse', 'aucune URL à archiver'); continue; }

  let dispo;
  try {
    const r = await demander(
      `https://archive.org/wayback/available?url=${encodeURIComponent(cible)}`, DELAI);
    reponses += 1;
    dispo = r.statut === 200 ? ray.lireDisponibilite(r.texte) : { etat: 'illisible' };
  } catch (e) {
    dire('injoignable', `archive.org n'a pas répondu (${e.name})`);
    await dormir(PAUSE);
    continue;
  }

  if (dispo.etat === 'illisible') {
    dire('illisible', 'réponse d’archive.org inexploitable');
    await dormir(PAUSE);
    continue;
  }

  if (dispo.etat === 'archivee') {
    if (!A_BLANC) {
      ref.archive = dispo.url;
      ref.date_archive = dispo.quand;
    }
    dire('déjà-copiée', `copie du ${dispo.quand || 'date inconnue'}`);
    await dormir(PAUSE);
    continue;
  }

  // Aucune copie : on en demande une. Un echec ici n'est pas grave -- la
  // reference restera dans la liste du prochain passage.
  if (A_BLANC) { dire('à-copier', 'aucune copie ; serait demandée'); continue; }
  try {
    await demander(`https://web.archive.org/save/${cible}`, DELAI_COPIE);
    reponses += 1;
  } catch (e) {
    dire('copie-refusée', `la demande de copie a échoué (${e.name})`);
    await dormir(PAUSE);
    continue;
  }
  // On ne CROIT pas la demande sur parole : on redemande si la copie existe.
  //
  // TROIS TENTATIVES, DE PLUS EN PLUS ESPACEES. Mesuré le 12 décembre 2026 :
  // une copie demandée n'est PAS visible six secondes plus tard, mais elle
  // l'était quelques minutes après -- l'article de Blast, demandé à 12h21, a
  // bien été pris à 12h21:28, et l'outil ne l'avait pas vu. Sans cette
  // attente, chaque référence demandait une copie une semaine, et ne
  // l'enregistrait que la semaine suivante : la file se vidait deux fois
  // moins vite pour rien.
  let confirmee = false;
  for (const attente of ATTENTES_COPIE) {
    await dormir(attente);
    try {
      const r = await demander(
        `https://archive.org/wayback/available?url=${encodeURIComponent(cible)}`, DELAI);
      reponses += 1;
      const apres = r.statut === 200 ? ray.lireDisponibilite(r.texte) : { etat: 'illisible' };
      if (apres.etat === 'archivee') {
        ref.archive = apres.url;
        ref.date_archive = apres.quand;
        dire('copiée', `copie du ${apres.quand || 'date inconnue'}`);
        confirmee = true;
        break;
      }
    } catch { /* on retente, c'est le but de la boucle */ }
  }
  if (!confirmee) {
    // Pas un échec : la demande est partie, la copie se fera. Elle sera
    // ramassée au prochain passage, en « déjà-copiée ».
    dire('copie-non-confirmée', 'demandée ; pas encore visible, sera reprise');
  }
  await dormir(PAUSE);
}

const prises = resultats.filter((r) => r.etat === 'copiée' || r.etat === 'déjà-copiée').length;

const ligne = {
  quand: new Date().toISOString(),
  canal: 'rayonnement',
  type: 'archivage',
  etat: !candidats.length ? 'rien-a-faire' : (reponses ? 'passe' : 'echec'),
  a_blanc: A_BLANC,
  examinees: candidats.length,
  archivees: prises,
  restantes: ray.aArchiver(registre.references || []).length,
  detail: resultats,
};

if (!A_BLANC) {
  if (prises) {
    await fs.writeFile(path.join(DOSSIER, 'registre.json'),
      `${JSON.stringify(registre, null, 2)}\n`);
  }
  await fs.appendFile(path.join(DOSSIER, 'journal-archivage.jsonl'),
    `${JSON.stringify(ligne)}\n`).catch(() => {});
}

console.log(A_BLANC
  ? `\n${prises} copie(s) trouvée(s) — RIEN n'a été écrit (essai à blanc).`
  : `\n${prises} copie(s) enregistrée(s), `
    + `${ligne.restantes} référence(s) encore sans copie.`);

if (process.env.GITHUB_OUTPUT) {
  await fs.appendFile(process.env.GITHUB_OUTPUT,
    `archivees=${prises}\nrestantes=${ligne.restantes}\n`);
}

// AUCUNE reponse alors qu'il y avait du travail : la chaine doit crier.
if (candidats.length && !reponses) {
  console.error('ARRET : archive.org n’a répondu à aucune demande. '
    + '« Rien archivé » ne doit pas pouvoir vouloir dire deux choses opposées.');
  process.exit(1);
}
