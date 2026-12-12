/**
 * RELIER CHAQUE REFERENCE A L'EMISSION CONCERNEE (ordre de mission, § 5).
 *
 * La page « Tandem TV dans les médias » promet, pour chaque reprise, « un lien
 * vers l'émission Tandem TV concernée lorsque disponible ». Ce champ est vide
 * sur TOUTES les références : c'est pourtant lui qui ramènerait un lecteur de
 * Blast vers la vidéo.
 *
 * CE QUE CET OUTIL FAIT -- ET SURTOUT CE QU'IL NE FAIT PAS.
 *
 * Il PROPOSE. Il n'écrit jamais dans le registre. Une correspondance entre un
 * article de presse et une émission est un jugement : « Stéphane Goldin invité
 * de Tandem TV » peut désigner n'importe laquelle de ses vingt émissions, et
 * un lien faux est pire qu'un lien absent -- le lecteur clique, tombe sur une
 * autre vidéo, et c'est notre sérieux qui est en cause. Les propositions vont
 * dans un fichier à relire.
 *
 * D'OU VIENT LE CATALOGUE. De `data/cache.json` s'il existe (écrit par une
 * construction réelle), sinon du `search.json` publié sur le site. Aucune clé
 * YouTube n'est demandée ni utilisée.
 *
 *   node tools/relier-emissions.mjs
 *   node tools/relier-emissions.mjs --seuil 5
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ray from '../src/rayonnement.mjs';
import { noter } from '../src/relier-emissions.mjs';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const iS = args.indexOf('--seuil');
const SEUIL = iS >= 0 && Number(args[iS + 1]) > 0 ? Number(args[iS + 1]) : 4;

const config = JSON.parse(await fs.readFile(path.join(RACINE, 'site.config.json'), 'utf8'));

async function catalogue() {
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

const registre = JSON.parse(
  await fs.readFile(path.join(RACINE, 'data', 'rayonnement', 'registre.json'), 'utf8'));
const videos = await catalogue();
const aRelier = ray.pourLeSite(registre.references || [])
  .filter((r) => !r.url_tandemtv);

console.log(`${aRelier.length} référence(s) sans lien vers l’émission.\n`);

const propositions = [];
for (const ref of aRelier) {
  const notes = videos.map((v) => ({ v, ...noter(ref, v) }))
    .filter((x) => x.note >= SEUIL)
    .sort((a, b) => b.note - a.note)
    .slice(0, 3);
  propositions.push({
    id: ref.id,
    media: ref.media,
    titre: ref.titre,
    date_publication: ref.date_publication || null,
    personnes: ref.personnes || [],
    candidats: notes.map((x) => ({
      note: x.note,
      video: x.v.id,
      titre: x.v.titre,
      publiee: x.v.quand,
      url: `${config.siteUrl.replace(/\/$/, '')}/video/${x.v.id}/`,
      pourquoi: x.raisons,
    })),
  });
  const tete = notes[0];
  console.log(`${ref.id}`);
  console.log(`   ${ref.media} — ${(ref.titre || '').slice(0, 70)}`);
  if (!tete) console.log('   AUCUN CANDIDAT au-dessus du seuil.');
  else {
    for (const x of notes) {
      console.log(`   ${String(x.note).padStart(2)} · ${x.v.titre.slice(0, 66)}`);
      console.log(`        ${x.raisons.join(' · ')}`);
    }
  }
  console.log('');
}

const avec = propositions.filter((p) => p.candidats.length).length;
const sur = propositions.filter((p) => p.candidats.length
  && p.candidats[0].note >= p.candidats[1]?.note + 3).length;

await fs.writeFile(
  path.join(RACINE, 'data', 'rayonnement', 'propositions-emissions.json'),
  `${JSON.stringify({
    _lisez_moi: [
      'PROPOSITIONS, PAS DECISIONS. Rien ici n\'est publie ni ecrit dans le',
      'registre. Une correspondance entre un article et une emission est un',
      'jugement : un lien faux est pire qu\'un lien absent.',
      'Pour en retenir une : copier son `url` dans le champ `url_tandemtv` de',
      'la reference correspondante du registre.',
    ],
    calcule_le: new Date().toISOString(),
    seuil: SEUIL,
    propositions,
  }, null, 2)}\n`);

console.log(`${avec} référence(s) ont au moins un candidat, dont ${sur} sans hésitation `
  + '(le premier détache nettement le second).');
console.log(`${propositions.length - avec} sans aucun candidat.`);
console.log('\nÉcrit dans data/rayonnement/propositions-emissions.json — '
  + 'RIEN n’a été écrit dans le registre.');
