// Épreuves du journal des publications.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import * as j from '../src/journal.mjs';

let total = 0; let rates = 0;
async function ep(nom, f) {
  total += 1;
  try { await f(); console.log(`  ok   ${nom}`); } catch (e) {
    rates += 1; console.log(`  RATE ${nom}\n       ${e.message}`); process.exitCode = 1;
  }
}

console.log('\nEPREUVES DU JOURNAL DES PUBLICATIONS\n');

await ep('une ligne porte tout ce qu\'il faut pour verifier plus tard', async () => {
  const l = JSON.parse(j.ligne({
    canal: 'facebook', type: 'flash', quoi: '2026-12-06-soir', etat: j.PUBLIE,
    id: 'EPREUVE0001', adresse: 'https://exemple.invalid/p/EPREUVE0001',
    quand: '2026-12-06T18:02:11Z',
  }));
  assert.equal(l.quand, '2026-12-06T18:02:11.000Z');
  assert.equal(l.quoi, '2026-12-06-soir');
  assert.equal(l.id, 'EPREUVE0001');
  assert.ok(l.adresse.startsWith('https://'));
});
await ep('L\'HORODATAGE EST TRIABLE : l\'ordre du texte est l\'ordre du temps', async () => {
  const a = JSON.parse(j.ligne({ canal: 'f', quand: '2026-12-06T18:00:00Z' })).quand;
  const b = JSON.parse(j.ligne({ canal: 'f', quand: '2026-12-07T06:00:00Z' })).quand;
  assert.ok(a < b, 'le tri alphabetique doit suivre le temps');
});
await ep('un detail trop long est borne, pas rejete', async () => {
  const l = JSON.parse(j.ligne({ canal: 'f', detail: 'E'.repeat(900) }));
  assert.equal(l.detail.length, 300);
});
await ep('une ligne est du JSON sur UNE seule ligne', async () => {
  const s = j.ligne({ canal: 'f', detail: 'texte\navec\nsauts' });
  assert.equal(s.split('\n').length, 1);
});

// --- ecriture et relecture ---------------------------------------------------
const racine = await fs.mkdtemp(path.join(os.tmpdir(), 'epreuve-journal-'));

await ep('inscrire cree le dossier et le fichier', async () => {
  const r = await j.inscrire(racine, {
    canal: 'facebook', type: 'flash', quoi: '2026-12-06-soir', etat: j.PUBLIE, id: 'EPREUVE1',
  });
  assert.equal(r.ok, true);
  const l = await j.lire(racine);
  assert.equal(l.length, 1);
  assert.equal(l[0].id, 'EPREUVE1');
});
await ep('les lignes s\'ajoutent, elles ne s\'ecrasent pas', async () => {
  await j.inscrire(racine, { canal: 'facebook', type: 'emission', quoi: 'EPREUVE0002', etat: j.PUBLIE });
  const l = await j.lire(racine);
  assert.equal(l.length, 2);
});
await ep('UN JOURNAL ABSENT N\'EST PAS UNE ERREUR : c\'est un journal vide', async () => {
  assert.deepEqual(await j.lire(path.join(racine, 'nulle-part')), []);
});
await ep('UN ECHEC D\'ECRITURE NE LEVE PAS : la publication, elle, a eu lieu', async () => {
  // On vise un chemin impossible. Inscrire doit le dire, pas tomber.
  const r = await j.inscrire('/dev/null/impossible', { canal: 'f', etat: j.PUBLIE });
  assert.equal(r.ok, false);
  assert.ok(r.erreur);
});
await ep('une ligne corrompue est signalee, jamais ignoree en silence', async () => {
  await fs.appendFile(path.join(racine, j.FICHIER), 'ceci n est pas du json\n', 'utf8');
  const l = await j.lire(racine);
  assert.equal(l[l.length - 1].etat, 'illisible');
});

// --- le resume ---------------------------------------------------------------
await ep('le resume compte par etat, et compte les illisibles', async () => {
  const r = j.resume(await j.lire(racine));
  assert.equal(r.publie, 2);
  assert.equal(r.illisible, 1);
  assert.equal(r.total, 3);
});
await ep('le resume sait se limiter a une journee', async () => {
  const lignes = [
    { quand: '2026-12-06T18:00:00.000Z', etat: j.PUBLIE },
    { quand: '2026-12-07T06:00:00.000Z', etat: j.PUBLIE },
    { quand: '2026-12-07T07:00:00.000Z', etat: j.ECHOUE },
  ];
  const r = j.resume(lignes, { jour: '2026-12-07' });
  assert.equal(r.total, 2);
  assert.equal(r.publie, 1);
  assert.equal(r.echoue, 1);
});

// --- A-T-ELLE DEJA ETE PUBLIEE ? (8 decembre) -------------------------------
//
// Cette question existe pour ne pas crier sur une edition deja sortie. Le
// workflow du Flash part sur TOUT depot dans data/flash/ avec MOMENT fige sur
// « soir » : chaque matin il reprend le soir de la VEILLE et le trouve vieux
// de douze heures. Sans cette question, le refus bruyant deviendrait deux
// fausses alarmes par jour.
const LIGNES = [
  { canal: 'facebook', quoi: '2026-12-08-soir', etat: j.PUBLIE, id: 'EPREUVE1' },
  { canal: 'facebook', quoi: '2026-12-07-soir', etat: j.ECHOUE, detail: 'perimee' },
  { canal: 'instagram', quoi: '2026-12-08-soir', etat: j.PUBLIE, id: 'EPREUVE2' },
];

await ep('LE CAS REEL : publiee hier soir, relue ce matin -> deja publiee', async () => {
  assert.equal(j.aEtePublie(LIGNES, { canal: 'facebook', quoi: '2026-12-08-soir' }), true);
});
await ep('UN ECHEC N\'EST PAS UNE PUBLICATION : la perimee du 7 ne compte pas', async () => {
  assert.equal(j.aEtePublie(LIGNES, { canal: 'facebook', quoi: '2026-12-07-soir' }), false);
});
await ep('LE CANAL COMPTE : publiee sur Instagram ne vaut pas publiee sur Facebook', async () => {
  assert.equal(j.aEtePublie(LIGNES, { canal: 'facebook', quoi: '2026-12-06-soir' }), false);
  assert.equal(j.aEtePublie(LIGNES, { canal: 'instagram', quoi: '2026-12-08-soir' }), true);
});
await ep('un journal vide rend false -- et alors on CRIE, ce qui est voulu', async () => {
  assert.equal(j.aEtePublie([], { canal: 'facebook', quoi: '2026-12-08-soir' }), false);
  assert.equal(j.aEtePublie(null, { canal: 'facebook', quoi: '2026-12-08-soir' }), false);
});
await ep('sans canal ou sans quoi, on ne pretend rien savoir', async () => {
  assert.equal(j.aEtePublie(LIGNES, { canal: 'facebook' }), false);
  assert.equal(j.aEtePublie(LIGNES, { quoi: '2026-12-08-soir' }), false);
  assert.equal(j.aEtePublie(LIGNES, {}), false);
  assert.equal(j.aEtePublie(LIGNES), false);
});
await ep('UNE LIGNE ILLISIBLE DANS LE LOT NE FAIT PAS TOMBER LA QUESTION', async () => {
  const sales = [null, undefined, { etat: 'illisible', brut: 'xxx' }, ...LIGNES];
  assert.equal(j.aEtePublie(sales, { canal: 'facebook', quoi: '2026-12-08-soir' }), true);
});
await ep('la question se pose aussi sur un journal relu depuis le disque', async () => {
  const lues = await j.lire(racine);
  // EPREUVE1 y a ete inscrit plus haut, canal « facebook », type « flash ».
  assert.equal(j.aEtePublie(lues, { canal: 'facebook', quoi: '2026-12-06-soir' }), true);
  assert.equal(j.aEtePublie(lues, { canal: 'facebook', quoi: 'JAMAIS-VU' }), false);
});

await fs.rm(racine, { recursive: true, force: true });

// -----------------------------------------------------------------------------
// LE SECOND JOURNAL : CELUI DU CONTROLE DU SITE (10 decembre 2026)
//
// Le controle du site rendait 0 ou 1, et personne ne pouvait lire CE QU'IL
// AVAIT VU : les journaux GitHub demandent une cle que ni le conteneur ni le
// Mac n'ont. Il ecrit donc son verdict dans le depot, comme le publieur
// Facebook ecrit le sien -- MEME format, MEME module, un fichier de plus.
// Deux modules de journal divergeraient.
// -----------------------------------------------------------------------------
console.log('\n--- LE JOURNAL DU CONTROLE DU SITE ---');

const bac = await fs.mkdtemp(path.join(os.tmpdir(), 'journal2-'));

await ep('LES DEUX JOURNAUX NE SE MELANGENT PAS', async () => {
  await j.inscrire(bac, { canal: 'facebook', type: 'flash', quoi: 'A', etat: j.PUBLIE });
  await j.inscrire(bac, { canal: 'site', type: 'controle', quoi: 'B', etat: 'bon' },
    { fichier: j.FICHIER_CONTROLE });
  const fb = await j.lire(bac);
  const site = await j.lire(bac, { fichier: j.FICHIER_CONTROLE });
  assert.deepEqual(fb.map((l) => l.quoi), ['A']);
  assert.deepEqual(site.map((l) => l.quoi), ['B']);
  assert.notEqual(j.FICHIER, j.FICHIER_CONTROLE);
});

await ep('sans option, on ecrit et on relit le journal Facebook — rien n\'a bouge', async () => {
  const r = await j.inscrire(bac, { canal: 'facebook', type: 'flash', quoi: 'C', etat: j.PUBLIE });
  assert.equal(r.ok, true);
  assert.equal(r.chemin, j.FICHIER);
  const fb = await j.lire(bac);
  assert.deepEqual(fb.map((l) => l.quoi), ['A', 'C']);
});

await ep('UN JOURNAL ELAGUE GARDE LES DERNIERES LIGNES, PAS LES PREMIERES', async () => {
  // Ce sont les lignes recentes qui servent a juger. Couper par la fin
  // reviendrait a conserver l'histoire et perdre l'actualite.
  const bac2 = await fs.mkdtemp(path.join(os.tmpdir(), 'journal3-'));
  for (let k = 1; k <= 12; k += 1) {
    await j.inscrire(bac2, { canal: 'site', type: 'controle', quoi: `n${k}`, etat: 'bon' },
      { fichier: j.FICHIER_CONTROLE, max: 5 });
  }
  const lu = await j.lire(bac2, { fichier: j.FICHIER_CONTROLE });
  assert.equal(lu.length, 5);
  assert.deepEqual(lu.map((l) => l.quoi), ['n8', 'n9', 'n10', 'n11', 'n12']);
  await fs.rm(bac2, { recursive: true, force: true });
});

await ep('l\'elagage laisse un fichier entier : aucune ligne coupee en deux', async () => {
  const bac3 = await fs.mkdtemp(path.join(os.tmpdir(), 'journal4-'));
  for (let k = 1; k <= 9; k += 1) {
    await j.inscrire(bac3, {
      canal: 'site', type: 'controle', quoi: `m${k}`, etat: 'bon',
      detail: 'un detail assez long pour que la coupure se voie si elle est mal placee',
    }, { fichier: j.FICHIER_CONTROLE, max: 4 });
  }
  const brut = await fs.readFile(path.join(bac3, j.FICHIER_CONTROLE), 'utf8');
  assert.ok(brut.endsWith('\n'), 'le fichier doit finir par une fin de ligne');
  for (const l of brut.split('\n').filter(Boolean)) JSON.parse(l);   // leve si tronque
  assert.ok(!(await fs.readdir(path.join(bac3, 'data'))).some((n) => n.endsWith('.en-cours')),
    'le fichier de travail ne doit pas rester');
  await fs.rm(bac3, { recursive: true, force: true });
});

await ep('sans max, rien n\'est elague : le journal Facebook garde tout', async () => {
  const bac4 = await fs.mkdtemp(path.join(os.tmpdir(), 'journal5-'));
  for (let k = 1; k <= 7; k += 1) {
    await j.inscrire(bac4, { canal: 'facebook', type: 'flash', quoi: `p${k}`, etat: j.PUBLIE });
  }
  assert.equal((await j.lire(bac4)).length, 7);
  await fs.rm(bac4, { recursive: true, force: true });
});

await ep('un max absurde n\'efface pas le journal', async () => {
  const bac5 = await fs.mkdtemp(path.join(os.tmpdir(), 'journal6-'));
  for (const max of [0, -3, Number.NaN, 'beaucoup']) {
    await j.inscrire(bac5, { canal: 'site', type: 'controle', quoi: 'q', etat: 'bon' },
      { fichier: j.FICHIER_CONTROLE, max });
  }
  assert.equal((await j.lire(bac5, { fichier: j.FICHIER_CONTROLE })).length, 4);
  await fs.rm(bac5, { recursive: true, force: true });
});

await ep('LA LECTURE D\'UN JOURNAL ABSENT REND UNE LISTE VIDE, ELLE NE LEVE PAS', async () => {
  assert.deepEqual(await j.lire(path.join(bac, 'nulle-part'), { fichier: j.FICHIER_CONTROLE }), []);
  const r = await j.inscrire('/dev/null/impossible', { canal: 'site', quoi: 'x', etat: 'bon' },
    { fichier: j.FICHIER_CONTROLE, max: 10 });
  assert.equal(r.ok, false);
  assert.ok(r.erreur, 'on doit pouvoir dire pourquoi');
});

await fs.rm(bac, { recursive: true, force: true });

console.log('');
console.log(rates ? `ECHEC : ${total} épreuve(s), ${rates} ratée(s).`
  : `  ${total} épreuve(s), ${rates} ratée(s).`);
