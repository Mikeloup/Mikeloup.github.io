// Épreuves du détecteur d'éditions à cinq états (D-24).
//
// LES HEURES SONT ÉCRITES EN UTC ET VÉRIFIÉES À LA MAIN. Deux fois dans ce
// chantier une épreuve fausse a accusé du bon code : « matin, midi manquantes
// à 12h20 » alors que midi passe à 12h30, et « 4h39 d'âge » pour une édition
// qui en avait 6h39. En décembre, Israël est à UTC+2 :
//     matin 07h30 -> 05h30 UTC, échue après 07h30 UTC
//     midi  12h30 -> 10h30 UTC, échue après 12h30 UTC
//     soir  19h30 -> 17h30 UTC, échue après 19h30 UTC   (grâce de 120 min)
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import * as e from '../src/editions.mjs';

let total = 0; let rates = 0;
async function ep(nom, f) {
  total += 1;
  try { await f(); console.log(`  ok   ${nom}`); } catch (err) {
    rates += 1; console.log(`  RATE ${nom}\n       ${err.message}`); process.exitCode = 1;
  }
}

console.log('\nEPREUVES DU DETECTEUR D\'EDITIONS\n');

// Un instant de référence : 8 décembre, 08h00 UTC = 10h00 en Israël.
// À cet instant : matin du 8 est échu, midi et soir du 8 ne le sont pas.
const T = new Date('2026-12-08T08:00:00Z');

// --- le temps ---------------------------------------------------------------
await ep('le decalage d\'Israel est CALCULE : +02:00 en decembre, +03:00 en juillet', () => {
  assert.equal(e.decalageIsrael('2026-12-08'), '+02:00');
  assert.equal(e.decalageIsrael('2026-07-15'), '+03:00');
});
await ep('l\'heure d\'antenne du soir tombe bien a 17h30 UTC en decembre', () => {
  assert.equal(e.heureDAntenne('2026-12-07', 'soir').toISOString(), '2026-12-07T17:30:00.000Z');
  assert.equal(e.heureDAntenne('2026-12-07', 'matin').toISOString(), '2026-12-07T05:30:00.000Z');
  assert.equal(e.heureDAntenne('2026-12-07', 'midi').toISOString(), '2026-12-07T10:30:00.000Z');
});
await ep('un moment inconnu ne rend pas une date folle, il rend null', () => {
  assert.equal(e.heureDAntenne('2026-12-07', 'nuit'), null);
});
await ep('L\'ORDRE DU RANG EST L\'ORDRE DU TEMPS, matin < midi < soir', () => {
  assert.ok(e.rang('2026-12-07-matin') < e.rang('2026-12-07-midi'));
  assert.ok(e.rang('2026-12-07-midi') < e.rang('2026-12-07-soir'));
  assert.ok(e.rang('2026-12-07-soir') < e.rang('2026-12-08-matin'));
  assert.equal(e.rang('n-importe-quoi'), null);
});

// --- les cinq etats ---------------------------------------------------------
const base = { slugs: ['2026-12-07-matin'], maintenant: T, jours: 1 };
const un = (slug, j) => j.find((x) => x.slug === slug);

await ep('une edition presente est PUBLIEE', () => {
  const j = e.juger({ slugs: ['2026-12-08-matin'], maintenant: T, jours: 1 });
  assert.equal(un('2026-12-08-matin', j).etat, e.PUBLIEE);
});
await ep('une edition absente dont l\'heure est passee est MANQUANTE', () => {
  const j = e.juger({ slugs: ['2026-12-07-soir'], maintenant: T, jours: 1 });
  assert.equal(un('2026-12-08-matin', j).etat, e.MANQUANTE);
});
await ep('UNE EDITION DONT L\'HEURE N\'EST PAS PASSEE N\'EST PAS MANQUANTE : elle est A VENIR', () => {
  const j = e.juger({ slugs: ['2026-12-07-soir'], maintenant: T, jours: 1 });
  assert.equal(un('2026-12-08-midi', j).etat, e.A_VENIR);
  assert.equal(un('2026-12-08-soir', j).etat, e.A_VENIR);
});
await ep('une absence declaree sans-flash avec motif est SANS-FLASH', () => {
  const j = e.juger({
    slugs: ['2026-12-07-soir'], maintenant: T, jours: 1,
    declarations: { '2026-12-08-matin': { etat: 'sans-flash', motif: 'jour de fete, pas d\'antenne' } },
  });
  const x = un('2026-12-08-matin', j);
  assert.equal(x.etat, e.SANS_FLASH);
  assert.match(x.motif, /jour de fete/);
});
await ep('une absence declaree annulee avec motif est ANNULEE', () => {
  const j = e.juger({
    slugs: ['2026-12-07-soir'], maintenant: T, jours: 1,
    declarations: { '2026-12-08-matin': { etat: 'annulee', motif: 'coupure de courant au studio' } },
  });
  assert.equal(un('2026-12-08-matin', j).etat, e.ANNULEE);
});
await ep('ON PEUT DECLARER A L\'AVANCE : une edition future declaree ne reste pas « a venir »', () => {
  const j = e.juger({
    slugs: ['2026-12-07-soir'], maintenant: T, jours: 1,
    declarations: { '2026-12-08-soir': { etat: 'sans-flash', motif: 'relache annoncee la veille' } },
  });
  assert.equal(un('2026-12-08-soir', j).etat, e.SANS_FLASH);
});

// --- regle 1 : une declaration n'efface pas un fichier qui existe ----------
await ep('REGLE 1 : declaree absente mais PRESENTE -> INCONNU, la contradiction est nommee', () => {
  const j = e.juger({
    slugs: ['2026-12-08-matin'], maintenant: T, jours: 1,
    declarations: { '2026-12-08-matin': { etat: 'sans-flash', motif: 'relache' } },
  });
  const x = un('2026-12-08-matin', j);
  assert.equal(x.etat, e.INCONNU);
  assert.match(x.raison, /est bien l/);
});

// --- regle 3 : une declaration sans motif n'est pas une declaration --------
await ep('REGLE 3 : une declaration sans motif vaut INCONNU, pas une excuse', () => {
  const j = e.juger({
    slugs: ['2026-12-07-soir'], maintenant: T, jours: 1,
    declarations: { '2026-12-08-matin': { etat: 'sans-flash' } },
  });
  const x = un('2026-12-08-matin', j);
  assert.equal(x.etat, e.INCONNU);
  assert.match(x.raison, /sans motif/);
});
await ep('un etat declare hors des deux admis vaut INCONNU, et la valeur fautive est citee', () => {
  const d = e.jugerDeclaration({ etat: 'peut-etre', motif: 'bof' });
  assert.equal(d.etat, e.INCONNU);
  assert.match(d.raison, /peut-etre/);
});
await ep('une declaration qui n\'est pas un objet vaut INCONNU', () => {
  assert.equal(e.jugerDeclaration('sans-flash').etat, e.INCONNU);
  assert.equal(e.jugerDeclaration(['sans-flash']).etat, e.INCONNU);
});
await ep('pas de declaration du tout rend null, et non un etat', () => {
  assert.equal(e.jugerDeclaration(null), null);
  assert.equal(e.jugerDeclaration(undefined), null);
});

// --- regle 2 : illisible n'est pas vide ------------------------------------
await ep('REGLE 2 : declarations ILLISIBLES -> une absence echue vaut INCONNU, pas MANQUANTE', () => {
  const j = e.juger({
    slugs: ['2026-12-07-soir'], maintenant: T, jours: 1, declarationsLisibles: false,
  });
  const x = un('2026-12-08-matin', j);
  assert.equal(x.etat, e.INCONNU);
  assert.match(x.raison, /illisibles/);
});
await ep('declarations illisibles : une edition PRESENTE reste publiee, on n\'a pas de doute sur elle', () => {
  const j = e.juger({
    slugs: ['2026-12-08-matin'], maintenant: T, jours: 1, declarationsLisibles: false,
  });
  assert.equal(un('2026-12-08-matin', j).etat, e.PUBLIEE);
});

// --- la borne : avant la premiere edition, pas de trou ---------------------
await ep('AVANT LA PREMIERE EDITION CONNUE, AUCUN TROU N\'EST REPROCHE', () => {
  const j = e.juger({ slugs: ['2026-12-07-soir'], maintenant: T, jours: 7 });
  assert.equal(j.some((x) => x.jour < '2026-12-07'), false);
  assert.equal(j.length, 4);   // 07-soir, puis les trois du 08
});
await ep('sans aucun slug connu, tout est juge -- mais le midi et le soir du jour restent A VENIR', () => {
  // ÉPREUVE CORRIGÉE. J'avais écrit 21 manquantes sur 21 éditions. Le code a
  // rendu 19, et il avait raison : à 08h00 UTC le midi et le soir du 8
  // décembre ne sont pas encore échus. TROISIÈME FOIS dans ce chantier qu'une
  // de mes épreuves accuse du code correct, et les trois fois sur la même
  // faute -- avoir compté des heures de tête au lieu de les écrire.
  const j = e.juger({ slugs: [], maintenant: T, jours: 7 });
  const r = e.resume(j);
  assert.equal(r.total, 21);
  assert.equal(r.manquante, 19);
  assert.equal(r['a-venir'], 2);
  // Pas de borne : tout le reste est jugé. C'est voulu -- l'appelant qui n'a
  // pas pu lire la liste des éditions ne doit pas obtenir un silence
  // rassurant.
});

// --- LE CAS REEL : le 4 au soir et le 5 a midi ----------------------------
const REELS = [
  '2026-12-02-matin', '2026-12-02-midi', '2026-12-02-soir',
  '2026-12-03-matin', '2026-12-03-midi', '2026-12-03-soir',
  '2026-12-04-matin', '2026-12-04-midi', /* pas de soir */
  '2026-12-05-matin', /* pas de midi */ '2026-12-05-soir',
  '2026-12-06-matin', '2026-12-06-midi', '2026-12-06-soir',
  '2026-12-07-matin', '2026-12-07-midi', '2026-12-07-soir',
  '2026-12-08-matin',
];

await ep('LE CAS REEL : les deux trous du 4 et du 5 sont nommes, et eux seuls', () => {
  const j = e.juger({ slugs: REELS, maintenant: T, jours: 7 });
  const manquantes = j.filter((x) => x.etat === e.MANQUANTE).map((x) => x.slug);
  assert.deepEqual(manquantes, ['2026-12-04-soir', '2026-12-05-midi']);
  const r = e.resume(j);
  assert.equal(r.total, 21);
  assert.equal(r.publiee, 17);
  assert.equal(r.manquante, 2);
  assert.equal(r['a-venir'], 2);
  assert.equal(r.inconnu, 0);
});
await ep('LE CAS REEL, DECLARE : les memes trous deviennent explicables, et plus rien ne manque', () => {
  const j = e.juger({
    slugs: REELS, maintenant: T, jours: 7,
    declarations: {
      '2026-12-04-soir': { etat: 'annulee', motif: 'jamais fabriquee ; cause non etablie' },
      '2026-12-05-midi': { etat: 'annulee', motif: 'jamais fabriquee ; cause non etablie' },
    },
  });
  const r = e.resume(j);
  assert.equal(r.manquante, 0);
  assert.equal(r.annulee, 2);
  assert.equal(r.publiee, 17);
});

// --- crier, mais pas pour toujours ----------------------------------------
await ep('ON NE CRIE PAS ETERNELLEMENT : deux trous vieux de trois jours ne crient plus', () => {
  const j = e.juger({ slugs: REELS, maintenant: T, jours: 7 });
  assert.deepEqual(e.aCrier(j, T), []);
});
await ep('un trou d\'HIER crie', () => {
  const sans = REELS.filter((s) => s !== '2026-12-07-soir');
  const j = e.juger({ slugs: sans, maintenant: T, jours: 7 });
  assert.deepEqual(e.aCrier(j, T).map((x) => x.slug), ['2026-12-07-soir']);
});
await ep('UN INCONNU CRIE AUSSI : un controle en panne n\'est pas un succes', () => {
  const sans = REELS.filter((s) => s !== '2026-12-07-soir');
  const j = e.juger({ slugs: sans, maintenant: T, jours: 7, declarationsLisibles: false });
  const cris = e.aCrier(j, T);
  assert.equal(cris.length, 1);
  assert.equal(cris[0].etat, e.INCONNU);
});
await ep('une edition DECLAREE ne crie pas', () => {
  const sans = REELS.filter((s) => s !== '2026-12-07-soir');
  const j = e.juger({
    slugs: sans, maintenant: T, jours: 7,
    declarations: { '2026-12-07-soir': { etat: 'sans-flash', motif: 'pas d\'antenne ce soir' } },
  });
  assert.deepEqual(e.aCrier(j, T), []);
});

// --- le resume compte TOUS les etats, meme a zero -------------------------
await ep('le resume porte les six etats, meme ceux a zero', () => {
  const r = e.resume([]);
  for (const k of ['publiee', 'sans-flash', 'annulee', 'manquante', 'inconnu', 'a-venir']) {
    assert.equal(r[k], 0, `${k} doit etre present`);
  }
  assert.equal(r.total, 0);
});
await ep('un etat qu\'on ne connait pas est compte comme INCONNU, jamais perdu', () => {
  const r = e.resume([{ etat: 'bizarre' }]);
  assert.equal(r.inconnu, 1);
  assert.equal(r.total, 1);
});

// --- les phrases ----------------------------------------------------------
await ep('chaque etat se dit en francais, et le motif apparait', () => {
  assert.match(e.phrase({ jour: '2026-12-08', moment: 'matin', etat: e.PUBLIEE }), /publiée/);
  assert.match(e.phrase({
    jour: '2026-12-08', moment: 'soir', etat: e.SANS_FLASH, motif: 'relache',
  }), /relache/);
  assert.match(e.phrase({ jour: '2026-12-04', moment: 'soir', etat: e.MANQUANTE }), /MANQUANTE/);
  assert.match(e.phrase({
    jour: '2026-12-04', moment: 'soir', etat: e.INCONNU, raison: 'pourquoi pas',
  }), /pourquoi pas/);
});

// --- la lecture du fichier -------------------------------------------------
const racine = await fs.mkdtemp(path.join(os.tmpdir(), 'epreuve-editions-'));
await fs.mkdir(path.join(racine, 'data'), { recursive: true });
const chemin = path.join(racine, e.FICHIER);

await ep('UN FICHIER ABSENT N\'EST PAS ILLISIBLE : c\'est un fichier sans declaration', async () => {
  const r = await e.lireDeclarations(path.join(racine, 'nulle-part'));
  assert.equal(r.lisible, true);
  assert.deepEqual(r.declarations, {});
});
await ep('un fichier correct se lit', async () => {
  await fs.writeFile(chemin, JSON.stringify({
    '2026-12-04-soir': { etat: 'annulee', motif: 'jamais fabriquee' },
  }, null, 2), 'utf8');
  const r = await e.lireDeclarations(racine);
  assert.equal(r.lisible, true);
  assert.equal(r.declarations['2026-12-04-soir'].etat, 'annulee');
});
await ep('UN FICHIER CASSE DIT QU\'IL EST CASSE : lisible = false, et l\'erreur est rendue', async () => {
  await fs.writeFile(chemin, '{ ceci n est pas du json', 'utf8');
  const r = await e.lireDeclarations(racine);
  assert.equal(r.lisible, false);
  assert.ok(r.erreur);
  assert.deepEqual(r.declarations, {});
});
await ep('un fichier qui porte une liste au lieu d\'un objet est refuse', async () => {
  await fs.writeFile(chemin, '["2026-12-04-soir"]', 'utf8');
  const r = await e.lireDeclarations(racine);
  assert.equal(r.lisible, false);
  assert.match(r.erreur, /objet/);
});
await ep('LA LECTURE NE LEVE JAMAIS, meme sur un chemin impossible', async () => {
  const r = await e.lireDeclarations('/dev/null/impossible');
  assert.equal(typeof r.lisible, 'boolean');
  assert.deepEqual(r.declarations, {});
});

await fs.rm(racine, { recursive: true, force: true });

console.log('');
console.log(rates ? `ECHEC : ${total} épreuve(s), ${rates} ratée(s).`
  : `  ${total} épreuve(s), ${rates} ratée(s).`);
