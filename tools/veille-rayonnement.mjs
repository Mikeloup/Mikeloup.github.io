#!/usr/bin/env node
/**
 * VEILLE QUOTIDIENNE DU RAYONNEMENT MEDIATIQUE.
 *
 *   node tools/veille-rayonnement.mjs            -- un passage reel
 *   node tools/veille-rayonnement.mjs --a-blanc  -- n'ecrit rien, dit ce qu'il ferait
 *
 * CE QU'ELLE FAIT, ET SURTOUT CE QU'ELLE NE FAIT PAS.
 *
 * Elle lit des flux RSS publics, ecarte les homonymes, retire ce qu'on connait
 * deja, et depose le reste dans une FILE DE VALIDATION. Elle ne publie rien,
 * elle ne classe rien en categorie A, elle ne decide jamais qu'un article cite
 * Tandem TV : une machine ne peut pas lire un article a la place d'un humain
 * (voir candidatVersEntree dans src/rayonnement.mjs).
 *
 * ELLE ECRIT UN JOURNAL A CHAQUE PASSAGE, meme quand elle ne trouve rien et
 * meme quand elle echoue. C'est R-27 : une chaine automatique sans journal est
 * une chaine dont on n'apprendra jamais l'arret. Le journal est la preuve que
 * la veille tourne ; son absence est le signal qu'elle ne tourne plus.
 *
 * UNE SOURCE QUI NE REPOND PAS ET UNE SOURCE QUI REPOND VIDE SONT DEUX CHOSES
 * DIFFERENTES (R-22). Le journal les distingue par `etat` : `lue`, `vide`,
 * `injoignable`, `illisible`. Un total n'est jamais un verdict.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ray from '../src/rayonnement.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOSSIER = path.join(ROOT, 'data', 'rayonnement');
const A_BLANC = process.argv.includes('--a-blanc');
const DELAI_MS = 20_000;

async function lireJson(p, defaut) {
  try { return JSON.parse(await fs.readFile(p, 'utf8')); } catch { return defaut; }
}

/** Un passage par source, avec son verdict en clair. */
async function interroger(source) {
  if (!source.actif || !source.url) {
    return { ...source, etat: 'ignoree', entrees: [], detail: 'source inactive ou sans adresse' };
  }
  const ctrl = new AbortController();
  const minuteur = setTimeout(() => ctrl.abort(), DELAI_MS);
  try {
    const r = await fetch(source.url, {
      signal: ctrl.signal,
      headers: { 'user-agent': 'TandemTV-veille-rayonnement/1.0 (+https://www.tandemtv.net/)' },
    });
    if (!r.ok) {
      return { ...source, etat: 'injoignable', entrees: [], detail: `HTTP ${r.status}` };
    }
    const xml = await r.text();
    const entrees = ray.lireFlux(xml, { source: source.nom });
    if (!entrees.length) {
      // REPONDU, ET VIDE. Ce n'est pas une panne : un flux sans nouveaute est
      // le cas normal la plupart des jours. On le dit, on ne l'alarme pas.
      return { ...source, etat: 'vide', entrees: [], detail: `${xml.length} octets, 0 entrée` };
    }
    return { ...source, etat: 'lue', entrees, detail: `${entrees.length} entrée(s)` };
  } catch (e) {
    const quoi = e.name === 'AbortError' ? `pas de réponse en ${DELAI_MS / 1000} s` : e.message;
    return { ...source, etat: 'injoignable', entrees: [], detail: quoi };
  } finally {
    clearTimeout(minuteur);
  }
}

const config = await lireJson(path.join(DOSSIER, 'sources.json'), { sources: [] });
const registre = await lireJson(path.join(DOSSIER, 'registre.json'), { references: [] });
const file = await lireJson(path.join(DOSSIER, 'file-validation.json'), { candidats: [] });

const resultats = [];
for (const s of config.sources || []) resultats.push(await interroger(s));

const toutesEntrees = resultats.flatMap((r) => r.entrees);
// On deduplique contre le registre ET contre la file : une piste deja en
// attente ne doit pas revenir chaque matin.
const connus = [...(registre.references || []), ...(file.candidats || [])];
const tri = ray.trier(toutesEntrees, connus);

const horodatage = new Date().toISOString();
const joignables = resultats.filter((r) => r.etat === 'lue' || r.etat === 'vide').length;
const muettes = resultats.filter((r) => r.etat === 'injoignable' || r.etat === 'illisible');

const ligne = {
  quand: horodatage,
  canal: 'rayonnement',
  type: 'veille',
  etat: muettes.length && !joignables ? 'echec' : (tri.nouveaux.length ? 'trouve' : 'rien'),
  sources_interrogees: resultats.filter((r) => r.etat !== 'ignoree').length,
  sources_joignables: joignables,
  sources_muettes: muettes.map((r) => `${r.nom} (${r.detail})`),
  entrees_lues: tri.lus,
  ecartees_homonymes: tri.ecartes,
  deja_connues: tri.deja_connus,
  nouvelles: tri.nouveaux.length,
  identifiants: tri.nouveaux.map((c) => c.id),
};

console.log(JSON.stringify(ligne, null, 1));
for (const r of resultats) console.log(`  ${r.etat.padEnd(12)} ${r.nom} — ${r.detail}`);

if (A_BLANC) {
  console.log('\nÀ BLANC : rien n’a été écrit.');
  process.exit(0);
}

if (tri.nouveaux.length) {
  file.candidats = [...(file.candidats || []), ...tri.nouveaux];
  file._lisez_moi = 'File de validation de la veille. Chaque entree est en categorie G '
    + 'et NON VERIFIEE. Pour en promouvoir une : la relire a la source, la classer, '
    + 'passer son statut a verifie-source-primaire, puis la deplacer dans registre.json. '
    + 'Ce depot est PUBLIC : aucune note interne ici.';
  await fs.writeFile(path.join(DOSSIER, 'file-validation.json'),
    `${JSON.stringify(file, null, 2)}\n`);
}
await fs.appendFile(path.join(DOSSIER, 'journal-veille.jsonl'),
  `${JSON.stringify(ligne)}\n`);

// Ce que le workflow lit pour decider s'il previent Michael.
const sortie = process.env.GITHUB_OUTPUT;
if (sortie) {
  const resume = tri.nouveaux.length
    ? `${tri.nouveaux.length} nouvelle(s) piste(s) : `
      + tri.nouveaux.map((c) => `${c.media} — ${c.titre}`).join(' | ')
    : '';
  await fs.appendFile(sortie, `nouvelles=${tri.nouveaux.length}\n`);
  await fs.appendFile(sortie, `muettes=${muettes.length}\n`);
  await fs.appendFile(sortie, `resume<<EOF\n${resume}\nEOF\n`);
}

// Une veille dont AUCUNE source n'a repondu est un echec, et doit sortir en
// rouge : sinon « 0 nouvelle mention » voudrait dire deux choses opposees.
if (resultats.some((r) => r.etat !== 'ignoree') && !joignables) {
  console.error('ÉCHEC : aucune source n’a répondu.');
  process.exit(1);
}
