// Épreuves de la veille du jeton. Dates et valeurs explicitement fabriquées.
import assert from 'node:assert/strict';
import * as v from './veille-jeton-instagram.mjs';

let n = 0, rates = 0;
function ep(nom, f) {
  n += 1;
  try { f(); console.log(`  ok   ${nom}`); }
  catch (e) { rates += 1; console.log(`  RATE ${nom}\n       ${e.message}`); process.exitCode = 1; }
}
const LE = (j) => new Date(Date.UTC(2026, 11, j, 12, 0, 0));

ep('un jeton de 60 jours : le compte est juste', () => {
  assert.equal(v.VIE_JOURS, 60);
  const r = v.joursRestants('2026-12-05T12:00:00Z', LE(5));
  assert.equal(Math.round(r), 60);
});
ep('a 58 jours de vie, il reste 2 jours', () => {
  const r = v.joursRestants('2026-10-08T12:00:00Z', LE(5));
  assert.ok(Math.abs(r - 2) < 0.1, `reste ${r}`);
});
ep('UNE DATE INCONNUE REND null, PAS ZERO', () => {
  assert.equal(v.joursRestants(null), null);
  assert.equal(v.joursRestants(''), null);
  assert.equal(v.joursRestants('pas une date'), null);
});
ep('une date dans le futur est refusee plutot qu\'inventee', () => {
  assert.equal(v.joursRestants('2027-01-01T00:00:00Z', LE(5)), null);
});

ep('les paliers se declenchent au bon moment', () => {
  assert.equal(v.palier(20), null);
  assert.equal(v.palier(15), 15);
  assert.equal(v.palier(8), 15);
  assert.equal(v.palier(7), 7);
  assert.equal(v.palier(3), 7);
  assert.equal(v.palier(2), 2);
  assert.equal(v.palier(0.5), 2);
  assert.equal(v.palier(null), null);
});

ep('UN REFUS CRIE', () => {
  const r = v.verdict({ etat: v.REFUSE, restants: 30 });
  assert.equal(r.crier, true);
  assert.match(r.phrase, /REFUSE/);
});
ep('MOINS DE DEUX JOURS CRIE', () => {
  assert.equal(v.verdict({ etat: v.BON, restants: 1.4 }).crier, true);
});
ep('J-15 previent SANS crier : on ne crie pas 15 jours de suite', () => {
  const r = v.verdict({ etat: v.BON, restants: 14 });
  assert.equal(r.crier, false);
  assert.match(r.phrase, /J-15/);
});
ep('J-7 previent sans crier', () => {
  const r = v.verdict({ etat: v.BON, restants: 6 });
  assert.equal(r.crier, false);
  assert.match(r.phrase, /J-7/);
});
ep('META INJOIGNABLE NE VAUT PAS « bon », et ne crie pas non plus', () => {
  const r = v.verdict({ etat: v.INJOIGNABLE, restants: 30 });
  assert.equal(r.crier, false);
  assert.match(r.phrase, /N'EST PAS UNE PREUVE/);
});
ep('jeton bon mais date inconnue : on le DIT, on ne suppose pas', () => {
  const r = v.verdict({ etat: v.BON, restants: null });
  assert.equal(r.crier, false);
  assert.match(r.phrase, /date de depot est inconnue/);
});
ep('jeton bon et large marge : rien ne sonne', () => {
  const r = v.verdict({ etat: v.BON, restants: 45 });
  assert.equal(r.crier, false);
  assert.match(r.phrase, /45\.0 jour/);
});
ep('un refus prime sur une marge confortable', () => {
  assert.equal(v.verdict({ etat: v.REFUSE, restants: 59 }).crier, true);
});

console.log(rates ? `\n  ECHEC : ${n} épreuve(s), ${rates} ratée(s).` : `\n  ${n} épreuve(s), 0 ratée(s).`);
