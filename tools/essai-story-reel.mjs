// Essais sans reseau : le tri du journal et le choix de la coupe.
import assert from 'node:assert';
import { reelPublie, emissionDe, choisirLaFin, telecharger } from './story-reel.mjs';
const base = 'https://github.com/Mikeloup/Mikeloup.github.io/releases/download';
const journal = (url, fin) => `2026-12-29T09:16:42.69Z   VIDEO_URL: ${url}\n2026-12-29T09:16:42.69Z   PUBLIER: oui\n2026-12-29T09:17:39.26Z ${fin}\n`;
const ok = 'SUCCES : Reel publié (identifiant 1).';
assert.equal(reelPublie(journal(`${base}/reels/TTV00001398.mp4`, ok)), `${base}/reels/TTV00001398.mp4`);
assert.equal(reelPublie(journal(`${base}/flash/flash-2026-12-31-soir-9x16.mp4`, ok)), null);
assert.equal(reelPublie(journal(`${base}/reels/TTV00001398.mp4`, 'DEJA EN LIGNE : un Reel')), null);
assert.equal(reelPublie(journal(`${base}/reels/TTV00001398.mp4`, 'Aperçu seulement')), null);
assert.equal(reelPublie(''), null);
assert.equal(emissionDe('https://exemple.test/reels/TTV00001398.mp4'), null);
// 66 s de voix a -20 dB ; les pauses a -60.
const son = (...pauses) => Array.from({ length: 1320 }, (_, i) => (
  pauses.some(([a, b]) => i * 0.05 >= a - 1e-6 && i * 0.05 < b - 1e-6) ? -60 : -20));
const fin = (...p) => choisirLaFin(son(...p), 66).fin;
assert.equal(choisirLaFin(son(), 58).fin, 58);                       // assez court : entier
assert(Math.abs(fin([50, 50.2], [56, 56.8]) - 56.4) < 0.01);         // la pause longue et tardive
assert(Math.abs(fin([52, 52.9], [58, 58.15]) - 52.4) < 0.01);        // la phrase, pas la respiration
assert(Math.abs(fin([30, 32]) - 59.5) < 0.01);                       // trop tot : limite
assert(fin([59.3, 61]) <= 59.5);
// Le fichier manque deux fois, puis revient ; ou ne revient jamais.
let appels = 0;
globalThis.fetch = async () => { appels += 1; if (appels === 1) return { ok: false, status: 404 };
  if (appels === 2) throw new Error('coupure'); return { ok: true, arrayBuffer: async () => new ArrayBuffer(7) }; };
assert.equal((await telecharger('x', 5, 0)).length, 7); assert.equal(appels, 3);
globalThis.fetch = async () => ({ ok: false, status: 404 });
await assert.rejects(telecharger('x', 2, 0), /2 essais/);
console.log('essais story-reel : tous bons');
