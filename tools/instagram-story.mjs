// -----------------------------------------------------------------------------
// Publication d'une SERIE DE STORIES, declenchee depuis le Mac de Michael.
//
// Meme detour que pour les Reels, et pour la meme raison : le jeton Instagram
// vit dans les secrets GitHub et doit y rester. Le Mac televerse les segments
// dans une « release » du depot, puis declenche ce workflow avec les adresses
// publiques. Le jeton ne bouge pas.
//
// Variables : INSTAGRAM_TOKEN (secret), VIDEO_URLS (adresses separees par des
// virgules, dans l'ordre de publication), PUBLIER=oui pour publier reellement.
//
// PUBLIER=non n'envoie RIEN a Meta : il verifie seulement que chaque adresse
// repond et que chaque segment tient dans les contraintes d'une Story. C'est
// le mode par defaut, et c'est lui qu'on utilise tant que Michael n'a pas
// donne son feu vert.
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as insta from '../src/instagram.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await fs.readFile(path.join(ROOT, 'site.config.json'), 'utf8'));

const token = process.env.INSTAGRAM_TOKEN;
const userId = config.instagram?.userId;
const publier = String(process.env.PUBLIER || 'non').toLowerCase() === 'oui';
const urls = (process.env.VIDEO_URLS || '')
  .split(',').map((u) => u.trim()).filter(Boolean);

const MAX_SEGMENTS = 10;

if (!urls.length) { console.error('ECHEC : VIDEO_URLS absente.'); process.exit(1); }
if (urls.length > MAX_SEGMENTS) {
  console.error(`ECHEC : ${urls.length} segments, maximum ${MAX_SEGMENTS}.`);
  process.exit(1);
}
if (!userId) { console.error('ECHEC : instagram.userId absent de site.config.json.'); process.exit(1); }

console.log('--- Série de Stories envisagée -----------------------------------');
console.log(`Compte   : ${userId}`);
console.log(`Segments : ${urls.length}`);
urls.forEach((u, i) => console.log(`  ${i + 1}. ${u}`));
console.log('------------------------------------------------------------------');

// Chaque segment doit etre lisible par Meta. S'il ne peut pas le telecharger,
// l'echec arrive plusieurs minutes plus tard avec un message obscur -- et,
// pour une serie, APRES que les premieres Stories sont deja en ligne.
//
// On demande les deux premiers octets plutot qu'un HEAD : les adresses des
// « releases » GitHub repondent 404 a un HEAD alors que le fichier se
// telecharge parfaitement (constate le 7 aout 2026).
let total = 0;
for (const [i, u] of urls.entries()) {
  const rang = i + 1;
  try {
    // eslint-disable-next-line no-await-in-loop
    const essai = await fetch(u, { headers: { range: 'bytes=0-1' } });
    if (!essai.ok && essai.status !== 206) {
      console.error(`ECHEC : segment ${rang} inaccessible (HTTP ${essai.status}).`);
      process.exit(1);
    }
    const type = essai.headers.get('content-type') || '';
    if (type && !/video|octet-stream/i.test(type)) {
      console.error(`ECHEC : segment ${rang} n'est pas une vidéo mais « ${type} ».`);
      process.exit(1);
    }
    const intervalle = essai.headers.get('content-range') || '';
    const poids = Number(intervalle.split('/')[1] || essai.headers.get('content-length') || 0);
    if (poids > 2) {
      total += poids;
      console.log(`Segment ${rang} : ${(poids / 1048576).toFixed(1)} Mo — joignable.`);
    } else {
      console.log(`Segment ${rang} : joignable (poids non annoncé).`);
    }
    try { await essai.body?.cancel(); } catch { /* rien a fermer */ }
  } catch (err) {
    console.error(`ECHEC : segment ${rang} injoignable (${err.message}).`);
    process.exit(1);
  }
}
if (total) console.log(`Poids total : ${(total / 1048576).toFixed(1)} Mo`);

if (!publier) {
  console.log('');
  console.log("Aperçu seulement : RIEN n'a été envoyé à Instagram.");
  console.log('Les adresses répondent toutes. Relancer avec PUBLIER=oui pour publier.');
  process.exit(0);
}
if (!token) { console.error('ECHEC : INSTAGRAM_TOKEN absent.'); process.exit(1); }

const resultat = await insta.publierLesStories({
  token, userId, videoUrls: urls, dire: (m) => console.log(m),
});

if (resultat.ok) {
  console.log(`SUCCES : ${resultat.faits.length} Stories publiées.`);
  console.log("À vérifier sur le compte Instagram — c'est le seul juge.");
} else {
  console.error(`ECHEC : ${resultat.erreur}`);
  if (resultat.faits?.length) {
    console.error(`ATTENTION : ${resultat.faits.length} Stories SONT déjà en ligne `
      + `(segments 1 à ${resultat.faits.length}). La série est incomplète.`);
    console.error('Ne pas relancer la série entière : les premières seraient doublées.');
  }
  process.exit(1);
}
