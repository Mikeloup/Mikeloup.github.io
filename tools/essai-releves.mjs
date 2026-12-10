// Épreuves de la lecture des relevés (10 décembre).
//
// CE QU'ELLES PROTÈGENT : qu'un canal « non mesuré » ne devienne jamais un
// canal à zéro, et qu'une variation calculée depuis une mesure manquante ne
// soit jamais annoncée comme une variation réelle. Annoncer « +17 » le jour
// où une lecture se répare, ou « −17 » le jour où elle casse, serait pire
// que de ne rien dire — on agirait sur un chiffre inventé.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as R from '../src/releves.mjs';

let total = 0; let rates = 0;
function ep(nom, f) {
  total += 1;
  try {
    const r = f();
    if (r && typeof r.then === 'function') throw new Error('épreuve asynchrone : utiliser epa');
    console.log(`  ok   ${nom}`);
  } catch (e) {
    rates += 1; console.log(`  RATE ${nom}\n       ${e.message}`); process.exitCode = 1;
  }
}
async function epa(nom, f) {
  total += 1;
  try { await f(); console.log(`  ok   ${nom}`); } catch (e) {
    rates += 1; console.log(`  RATE ${nom}\n       ${e.message}`); process.exitCode = 1;
  }
}

const mesure = (v, unite = 'abonnés') => ({ etat: 'mesure', valeur: v, unite });
const indispo = () => ({ etat: 'indisponible', valeur: null, unite: null });
const releve = (nom, blocs) => ({ nom, quand: R.instantDuNom(nom), donnees: blocs });

console.log('\nEPREUVES DE LA LECTURE DES RELEVES\n');

// --- l'instant, lu dans le nom ----------------------------------------------
ep('L INSTANT SE LIT DANS LE NOM, pas dans le contenu', () => {
  const d = R.instantDuNom('etat-20261210075339.json');
  assert.equal(d.toISOString(), '2026-12-10T07:53:39.000Z');
});
ep('un nom sans horodatage n est pas une mesure datee', () => {
  // etat-initial.json est un repere, pas un releve du jour.
  for (const n of ['etat-initial.json', 'autre.json', '', null, 'etat-2026.json']) {
    assert.equal(R.instantDuNom(n), null, String(n));
  }
});
ep('une date impossible est refusee, pas rafistolee', () => {
  assert.equal(R.instantDuNom('etat-20261345995999.json'), null);
});

// --- la valeur, et son etat --------------------------------------------------
ep('UNE MESURE ABSENTE N EST PAS UN ZERO (R-13)', () => {
  const r = releve('etat-20261210075339.json', { notifications: { abonnes: indispo() } });
  const v = R.valeur(r, 'notifications.abonnes');
  assert.equal(v.connu, false);
  assert.notEqual(v.valeur, 0);
});
ep('un vrai zero est connu, et vaut zero', () => {
  const r = releve('etat-20261210075339.json', { notifications: { abonnes: mesure(0, 'inscrits') } });
  assert.deepEqual(
    { connu: R.valeur(r, 'notifications.abonnes').connu, v: R.valeur(r, 'notifications.abonnes').valeur },
    { connu: true, v: 0 },
  );
});
ep('une valeur qui n est pas un nombre n est pas connue', () => {
  const r = releve('etat-20261210075339.json', { youtube: { chaine: mesure('TANDEM TV') } });
  assert.equal(R.valeur(r, 'youtube.chaine').connu, false);
});
ep('un canal absent ne fait pas tomber la lecture', () => {
  const r = releve('etat-20261210075339.json', {});
  for (const c of ['notifications.abonnes', 'rien', '', 'a.b.c']) {
    assert.equal(R.valeur(r, c).connu, false, c);
  }
  assert.equal(R.valeur(null, 'notifications.abonnes').connu, false);
});

// --- l'ecart, en trois etats -------------------------------------------------
ep('L ECART DEPUIS UNE MESURE MANQUANTE EST INCONNU, pas une variation', () => {
  assert.equal(R.ecart({ connu: true, valeur: 17 }, { connu: false }).etat, 'inconnu');
  assert.equal(R.ecart({ connu: false }, { connu: true, valeur: 17 }).etat, 'inconnu');
  assert.equal(R.ecart(null, null).etat, 'inconnu');
});
ep('une valeur identique est STABLE, et se dit « = »', () => {
  const e = R.ecart({ connu: true, valeur: 17 }, { connu: true, valeur: 17 });
  assert.equal(e.etat, 'stable');
  assert.equal(R.phraseEcart(e), '=');
});
ep('LE SIGNE COMPTE, dans les deux sens', () => {
  assert.equal(R.phraseEcart(R.ecart({ connu: true, valeur: 97 }, { connu: true, valeur: 64 })), '+33');
  assert.equal(R.phraseEcart(R.ecart({ connu: true, valeur: 15 }, { connu: true, valeur: 17 })), '−2');
});
ep('un ecart inconnu se dit « ? », jamais « 0 » ni rien', () => {
  assert.equal(R.phraseEcart({ etat: 'inconnu' }), '?');
  assert.equal(R.phraseEcart(null), '?');
  assert.equal(R.phraseEcart(undefined), '?');
});

// --- le releve de comparaison ------------------------------------------------
const serie = [
  releve('etat-20261203075300.json', { notifications: { abonnes: indispo() } }),
  releve('etat-20261209075343.json', { notifications: { abonnes: mesure(17, 'inscrits') } }),
  releve('etat-20261209185508.json', { notifications: { abonnes: mesure(17, 'inscrits') } }),
  releve('etat-20261210075339.json', { notifications: { abonnes: mesure(24, 'inscrits') } }),
];
ep('DEUX RELEVES LE MEME JOUR NE FONT PAS PASSER LE MATIN POUR LA VEILLE', () => {
  // Le 9 decembre a eu deux releves, a 07h53 et 18h55. Comparer au precedent
  // tout court dirait « depuis ce matin » la ou on lit « depuis hier ».
  const dernier = serie[serie.length - 1];
  const hier = R.avant(serie, dernier.quand, 20);
  assert.equal(hier.nom, 'etat-20261209075343.json');
});
ep('sans releve assez ancien, on rend null et non le plus proche', () => {
  assert.equal(R.avant(serie, serie[0].quand, 20), null);
});

// --- la section du rapport ---------------------------------------------------
ep('LA SECTION MONTRE LE CHIFFRE ET SES DEUX ECARTS', () => {
  const s = R.section(serie);
  assert.match(s, /Notifications/);
  assert.match(s, /\| 24 \|/);
  assert.match(s, /\+7/);          // 24 moins 17, depuis la veille
});
ep('un canal non mesure est dit NON MESURE, pas zero', () => {
  const s = R.section([releve('etat-20261210075339.json', { notifications: { abonnes: indispo() } })]);
  assert.match(s, /non mesuré/);
  assert.ok(!/\| 0 \|/.test(s), 'un zero est apparu la ou rien n a ete mesure');
});
ep('SANS AUCUN RELEVE, la section le DIT au lieu de disparaitre', () => {
  const s = R.section([]);
  assert.match(s, /n'ai pas pu lire/);
  assert.match(s, /### Les audiences/);
});
ep('la section ne jette sur aucune forme', () => {
  for (const x of [null, undefined, 'texte', 42, [null], [{}]]) {
    assert.equal(typeof R.section(x), 'string', JSON.stringify(x));
  }
});
ep('elle explique ce que « ? » veut dire', () => {
  assert.match(R.section(serie), /jamais « zéro »/);
});
ep('LES CINQ CANAUX SUIVIS SONT LA, notifications en tete', () => {
  assert.equal(R.CANAUX[0].cle, 'notifications.abonnes');
  const cles = R.CANAUX.map((c) => c.cle);
  for (const c of ['facebook.audience', 'instagram.abonnes', 'youtube.abonnes', 'newsletter.abonnes']) {
    assert.ok(cles.includes(c), c);
  }
});

// --- la lecture du disque ----------------------------------------------------
await epa('UN RELEVE ILLISIBLE EST ECARTE, il ne fait pas tomber le rapport', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'releves-'));
  fs.mkdirSync(path.join(d, R.DOSSIER), { recursive: true });
  fs.writeFileSync(path.join(d, R.DOSSIER, 'etat-20261210075339.json'),
    JSON.stringify({ notifications: { abonnes: mesure(24, 'inscrits') } }));
  fs.writeFileSync(path.join(d, R.DOSSIER, 'etat-20261209075343.json'), 'pas du json {{{');
  fs.writeFileSync(path.join(d, R.DOSSIER, 'etat-initial.json'), '{}');
  const tous = await R.lireTous(d);
  assert.equal(tous.length, 1, 'le relevé illisible ou non daté aurait dû être écarté');
  assert.equal(tous[0].nom, 'etat-20261210075339.json');
  fs.rmSync(d, { recursive: true, force: true });
});
await epa('un dossier absent rend une liste vide, sans jeter', async () => {
  assert.deepEqual(await R.lireTous('/dossier/qui/n/existe/pas'), []);
});
await epa('LES RELEVES SONT RENDUS DU PLUS ANCIEN AU PLUS RECENT', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'releves-'));
  fs.mkdirSync(path.join(d, R.DOSSIER), { recursive: true });
  for (const n of ['etat-20261210075339.json', 'etat-20261203075300.json', 'etat-20261209185508.json']) {
    fs.writeFileSync(path.join(d, R.DOSSIER, n), '{}');
  }
  const tous = await R.lireTous(d);
  assert.deepEqual(tous.map((r) => r.nom), [
    'etat-20261203075300.json', 'etat-20261209185508.json', 'etat-20261210075339.json',
  ]);
  fs.rmSync(d, { recursive: true, force: true });
});

console.log('');
console.log(rates ? `ECHEC : ${total} épreuve(s), ${rates} ratée(s).`
  : `  ${total} épreuve(s), ${rates} ratée(s).`);
