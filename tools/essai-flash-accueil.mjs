// Epreuves : l'accueil ne liste que les flashs des 3 derniers jours (14/12/2026).
import assert from 'node:assert/strict';
import { editionsFlashAccueil } from '../src/render.mjs';

let n = 0, rates = 0;
const ep = (nom, f) => { n++; try { f(); console.log(`  ok   ${nom}`); } catch (e) { rates++; console.log(`  RATE ${nom}\n       ${e.message}`); } };
const ed = (date, moment) => ({ slug: `${date}-${moment}`, date, moment });
const liste = ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14']
  .flatMap((d) => ['matin', 'midi', 'soir'].map((m) => ed(d, m)));

ep('aujourd\'hui et les deux jours precedents, pas plus', () => {
  const r = editionsFlashAccueil(liste, new Date('2026-12-14T10:00:00Z'));
  assert.deepEqual([...new Set(r.map((e) => e.date))], ['2026-12-12', '2026-12-13', '2026-12-14']);
  assert.equal(r.length, 9);
});
ep('le jour se compte a Jerusalem : 23h30 UTC le 13 est deja le 14', () => {
  const r = editionsFlashAccueil(liste, new Date('2026-12-13T23:30:00Z'));
  assert.ok(!r.some((e) => e.date === '2026-12-11'));
  assert.ok(r.some((e) => e.date === '2026-12-12'));
});
ep('une liste vide reste vide', () => {
  assert.deepEqual(editionsFlashAccueil([], new Date()), []);
});

if (rates) { console.log(`ECHEC : ${n} épreuve(s), ${rates} ratée(s).`); process.exitCode = 1; }
else console.log(`  ${n} épreuve(s), ${rates} ratée(s).`);
