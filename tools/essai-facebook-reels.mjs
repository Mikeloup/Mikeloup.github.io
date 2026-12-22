// Épreuves des extraits d'interviews sur Facebook. Aucune ne touche au réseau.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import * as r from '../src/facebook-reels.mjs';

let n = 0;
let rates = 0;
async function epreuve(nom, f) {
  n += 1;
  try { await f(); console.log(`  ok   ${nom}`); } catch (e) { rates += 1; process.exitCode = 1; console.log(`  RATE ${nom}\n       ${e.message}`); }
}

const A = { id: 'TTV99999991', youtube: 'EPREUVE0001', titre: 'TITRE D\'EPREUVE UN', emission: 'EMISSION D\'EPREUVE' };
const B = { id: 'TTV99999992', youtube: 'EPREUVE0002', titre: 'TITRE D\'EPREUVE DEUX', emission: 'EMISSION D\'EPREUVE' };
const regl = { actif: true, debut: '2026-12-27', fin: '2027-01-23', fenetre: { semaine: [12, 18], vendredi: [11, 14] } };
const ligne = (quoi, etat, quand) => ({ canal: 'facebook', type: 'reel-interview', quoi, etat, quand });
const DIM = '2026-12-27T10:30:00Z';   // dimanche, 12 h 30 en Israël

await epreuve('dimanche 12 h 30 en Israël : on publie', () => assert.equal(r.moment(regl, DIM).oui, true));
await epreuve('l\'interrupteur éteint bloque tout', () => assert.equal(r.moment({ ...regl, actif: false }, DIM).oui, false));
await epreuve('avant le début, après la fin : non', () => {
  assert.equal(r.moment(regl, '2026-12-24T10:30:00Z').oui, false);
  assert.equal(r.moment(regl, '2027-01-24T10:30:00Z').oui, false);
});
await epreuve('jamais le samedi, et le vendredi avant 14 h', () => {
  assert.equal(r.moment(regl, '2027-01-02T10:30:00Z').oui, false);
  assert.equal(r.moment(regl, '2027-01-01T10:30:00Z').oui, true);
  assert.equal(r.moment(regl, '2027-01-01T12:30:00Z').oui, false);
});
await epreuve('hors de la fenêtre : non', () => {
  assert.equal(r.moment(regl, '2026-12-27T09:59:00Z').oui, false);
  assert.equal(r.moment(regl, '2026-12-27T16:00:00Z').oui, false);
});
await epreuve('les liens ne s\'arrêtent que pendant le test, et s\'il est allumé', () => {
  assert.equal(r.testEnCours(regl, '2026-12-26T10:00:00Z'), false);
  assert.equal(r.testEnCours(regl, DIM), true);
  assert.equal(r.testEnCours(regl, '2027-01-24T10:00:00Z'), false);
  assert.equal(r.testEnCours({ ...regl, actif: false }, DIM), false);
});
await epreuve('un seul extrait par jour d\'Israël', () => {
  assert.ok(r.freinDuJour([ligne(A.id, 'publie', '2026-12-27T10:15:00Z')], DIM));
  assert.equal(r.freinDuJour([ligne(A.id, 'publie', '2026-12-26T10:15:00Z')], DIM), '');
});
await epreuve('un envoi incertain bloque la journée', () => assert.ok(r.freinDuJour([ligne(A.id, 'indetermine', DIM)], DIM)));
await epreuve('un échec laisse réessayer, deux non', () => {
  assert.equal(r.freinDuJour([ligne(A.id, 'echoue', DIM)], DIM), '');
  assert.ok(r.freinDuJour([ligne(A.id, 'echoue', DIM), ligne(A.id, 'echoue', DIM)], DIM));
});
await epreuve('le Flash du jour ne bloque pas les extraits', () => {
  assert.equal(r.freinDuJour([{ ...ligne('x', 'publie', DIM), type: 'flash-video-native' }], DIM), '');
});
await epreuve('publié ou incertain : on passe au suivant ; échoué : on le reprend', () => {
  assert.equal(r.prochain([A, B], []).id, A.id);
  assert.equal(r.prochain([A, B], [ligne(A.id, 'publie', DIM)]).id, B.id);
  assert.equal(r.prochain([A, B], [ligne(A.id, 'indetermine', DIM)]).id, B.id);
  assert.equal(r.prochain([A, B], [ligne(A.id, 'echoue', DIM)]).id, A.id);
  assert.equal(r.prochain([A], [ligne(A.id, 'publie', DIM)]), null);
});
await epreuve('l\'empreinte est la première ligne, et on la reconnaît sur la Page', () => {
  assert.equal(r.legende(A).split('\n')[0], A.titre);
  assert.equal(r.dejaSurLaPage([{ description: r.legende(A) }], A), true);
  assert.equal(r.dejaSurLaPage([{ title: A.titre }], A), true);
  assert.equal(r.dejaSurLaPage([{ description: r.legende(B) }], A), false);
  assert.equal(r.dejaSurLaPage(undefined, A), null);
});
await epreuve('aucun lien dans le texte, le lien dans le commentaire', () => {
  assert.doesNotMatch(r.legende(A), /https?:|youtu/);
  assert.ok(r.commentaire(A).endsWith(`https://youtu.be/${A.youtube}`));
});
await epreuve('une liste abîmée est refusée', () => {
  assert.equal(r.defauts([A, B]).length, 0);
  assert.ok(r.defauts([A, A]).length);
  assert.ok(r.defauts([{ ...A, youtube: '' }]).length);
});
await epreuve('la vraie liste est saine et couvre les 24 jours du test', async () => {
  const vraie = JSON.parse(await fs.readFile(new URL('../data/facebook-reels.json', import.meta.url), 'utf8'));
  assert.deepEqual(r.defauts(vraie.extraits), []);
  assert.ok(vraie.extraits.length >= 24);
});
await epreuve('un commentaire refusé par Meta rend sa phrase, sans lever', async () => {
  const vrai = global.fetch;
  global.fetch = async () => ({ status: 400, json: async () => ({ error: { message: 'REFUS D\'EPREUVE' } }) });
  try {
    assert.deepEqual(await r.commenter({ token: 't', objetId: '1', message: 'm' }), { ok: false, erreur: 'REFUS D\'EPREUVE' });
  } finally { global.fetch = vrai; }
});

const CAT = [
  { i: 'NOUVEAU0001', t: 'Un titre neuf | Quelqu\'un', p: '2026-12-26T10:00:00Z', c: 'L’interview de William Zerbib' },
  { i: 'NOUVEAU0002', t: 'Un édito | Rony Akrich', p: '2026-12-27T08:00:00Z', c: "Les Passions d'un Hébreu - Rony Akrich" },
  { i: 'VIEUX000001', t: 'Un vieux titre', p: '2026-10-01T10:00:00Z', c: 'Studio 420' },
];
const neuves = (fichiers, plus = {}) => r.nouveautes({
  fichiers, catalogue: CAT, reglages: { extraits: [A, B], ...plus }, quand: DIM,
});
await epreuve('l\'étiquette se lit, avec ou sans identifiant', () => {
  assert.deepEqual(r.lireEtiquette('yt=abc,d-_ | Un | titre'), { ids: ['abc', 'd-_'], titre: 'Un | titre' });
  assert.deepEqual(r.lireEtiquette('yt= | Titre'), { ids: [], titre: 'Titre' });
  assert.equal(r.lireEtiquette(''), null);
  assert.equal(r.lireEtiquette(null), null);
});
await epreuve('les nouveautés passent avant le stock, la plus récente d\'abord', () => {
  const n = neuves([
    { name: 'TTV00009001.mp4', label: 'yt=NOUVEAU0001 | autre titre' },
    { name: 'TTV00009002.mp4', label: 'yt= | un ÉDITO |  Rony Akrich' },
  ]);
  assert.deepEqual(n.map((e) => e.id), ['TTV00009002', 'TTV00009001']);
  assert.equal(n[0].emission, "Les passions d'un Hébreu");
  assert.equal(n[1].emission, "L'interview de William Zerbib");
  assert.deepEqual(r.defauts(n), []);
  assert.equal(r.prochain([...n, A], [ligne('TTV00009002', 'publie', DIM)]).id, 'TTV00009001');
});
await epreuve('ni partenaire, ni ancienne, ni sans étiquette, ni écartée, ni déjà en liste', () => {
  assert.deepEqual(neuves([
    { name: 'TTV00009003.mp4', label: 'yt=PARTENAIRE1 | Une émission de partenaire' },
    { name: 'TTV00009004.mp4', label: 'yt=VIEUX000001 | Un vieux titre' },
    { name: 'TTV00009005.mp4', label: '' },
    { name: `${A.id}.mp4`, label: 'yt=NOUVEAU0001 | x' },
    { name: 'TTV00009001.txt', label: 'yt=NOUVEAU0001 | x' },
  ]), []);
  assert.deepEqual(neuves([{ name: 'TTV00009001.mp4', label: 'yt=NOUVEAU0001 | x' }], { ecartes: [{ id: 'TTV00009001' }] }), []);
});
await epreuve('deux émissions du même titre : on ne devine pas', () => {
  const n = r.nouveautes({
    fichiers: [{ name: 'TTV00009001.mp4', label: 'yt= | Double' }], reglages: { extraits: [] }, quand: DIM,
    catalogue: [{ i: 'DOUBLE00001', t: 'Double', p: DIM, c: 'X' }, { i: 'DOUBLE00002', t: 'Double', p: DIM, c: 'X' }],
  });
  assert.deepEqual(n, []);
});

console.log(rates ? `\n  ECHEC : ${n} épreuve(s), ${rates} ratée(s).` : `\n  ${n} épreuve(s), 0 ratée(s).`);
