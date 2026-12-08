// Épreuves de la lettre hebdomadaire, et de sa rubrique Flash Info (NL-01).
//
// N'envoie rien, n'interroge rien : `R.lettreHebdo()` est une fonction pure,
// on lui donne des données connues et on lit le HTML qu'elle rend.
//
// LA RÈGLE QUI DOMINE TOUT ICI, et qui vient de Michael le 11 septembre 2026 :
//
//   « dans la newsletter ne mets qu'une seule vidéo du flash info
//     (la dernière) même s'il y en a plusieurs »
//
// La rubrique posée le 8 décembre ne l'assouplit pas : elle COMPTE les
// éditions de la semaine et n'en NOMME qu'une. L'épreuve qui le vérifie porte
// son nom en majuscules, pour qu'on ne la retire pas par distraction.
import assert from 'node:assert/strict';
import * as R from '../src/render.mjs';

let n = 0; let rates = 0;
function ep(nom, f) {
  n += 1;
  try { f(); console.log(`  ok   ${nom}`); } catch (e) {
    rates += 1; console.log(`  RATE ${nom}\n       ${e.message}`); process.exitCode = 1;
  }
}

console.log('\nEPREUVES DE LA LETTRE HEBDOMADAIRE\n');

const config = {
  siteUrl: 'https://exemple.invalid',
  siteName: 'SITE D EPREUVE',
  tv: { channelNumber: '14', operator: 'OPERATEUR D EPREUVE' },
};
const v = (i, t, c = 'RUBRIQUE D EPREUVE') => ({
  i, t, c, n: 'https://exemple.invalid/vignette.jpg', d: 'Resume d epreuve.', v: 10,
});
const UNE = v('EPREUVE0001', 'TITRE D EPREUVE — une emission');
const lettre = (flash, reste = {}) => R.lettreHebdo(config, {
  une: UNE, autres: [], aRevoir: [], flash, intro: 'INTRO D EPREUVE', date: 'date d epreuve', ...reste,
});

// --- LA REGLE DU 11 SEPTEMBRE -----------------------------------------------
ep('UNE SEULE EDITION EST NOMMEE, MEME S IL Y EN A DIX-NEUF (consigne du 11/09)', () => {
  const h = lettre({
    combien: 19,
    derniere: v('EPREUVE0009', 'EDITION D EPREUVE DU SOIR'),
    lien: 'https://exemple.invalid/flash-info/',
  });
  assert.equal((h.match(/EDITION D EPREUVE DU SOIR/g) || []).length, 1,
    'le titre d\'une edition doit apparaitre une seule fois');
  // Et le compte est dit, lui : on n'efface pas l'information, on ne la liste pas.
  assert.match(h, /19 éditions cette semaine/);
});
ep('le compte au singulier ne dit pas « 1 éditions »', () => {
  const h = lettre({ combien: 1, derniere: v('E9', 'T9'), lien: 'https://exemple.invalid/flash-info/' });
  assert.match(h, /Une édition cette semaine\./);
  assert.ok(!h.includes('1 éditions'));
});

// --- L ADRESSE ---------------------------------------------------------------
ep('LE LIEN EST /flash-info/ ET NON /flash/ (mesure du 4 decembre)', () => {
  // build.mjs porte la mesure : « /flash/index.html rendait 200 avec le bon
  // contenu, tandis que /flash/ et /flash echouaient ». Mettre /flash/ dans
  // une lettre enverrait les abonnes sur une page qui peut ne pas repondre.
  const h = lettre({ combien: 3, derniere: v('E9', 'T9'), lien: 'https://exemple.invalid/flash-info/' });
  assert.match(h, /https:\/\/exemple\.invalid\/flash-info\//);
  assert.ok(!/href="https:\/\/exemple\.invalid\/flash\/"/.test(h),
    'la lettre ne doit pas pointer vers /flash/');
});
ep('sans lien, pas de rubrique : on n\'invente pas une adresse', () => {
  const h = lettre({ combien: 5, derniere: v('E9', 'T9') });
  assert.ok(!h.includes('Le Flash Info'));
});

// --- LA RUBRIQUE DISPARAIT QUAND IL N Y A RIEN ------------------------------
ep('aucune edition cette semaine : AUCUNE rubrique vide', () => {
  assert.ok(!lettre(null).includes('Le Flash Info'));
  assert.ok(!lettre({ combien: 0, derniere: null, lien: 'https://exemple.invalid/flash-info/' })
    .includes('Le Flash Info'));
});
ep('un compte sans titre reste honnete : le compte, et pas de titre invente', () => {
  const h = lettre({ combien: 4, derniere: null, lien: 'https://exemple.invalid/flash-info/' });
  assert.match(h, /Le Flash Info/);
  assert.match(h, /4 éditions cette semaine/);
  assert.ok(!h.includes('La dernière :'), 'sans edition connue, on ne promet pas de titre');
});

// --- LA PLACE ---------------------------------------------------------------
ep('LA RUBRIQUE EST APRES LES EMISSIONS ET AVANT « A revoir »', () => {
  // C'est tout l'objet du changement : la une revient aux emissions.
  const h = R.lettreHebdo(config, {
    une: UNE,
    autres: [v('EPREUVE0002', 'DEUXIEME TITRE D EPREUVE')],
    aRevoir: [v('EPREUVE0003', 'TROISIEME TITRE D EPREUVE')],
    flash: { combien: 7, derniere: v('E9', 'T9'), lien: 'https://exemple.invalid/flash-info/' },
    intro: 'x', date: 'y',
  });
  const aussi = h.indexOf('Aussi cette semaine');
  const rub = h.indexOf('Le Flash Info');
  const revoir = h.indexOf('À revoir');
  assert.ok(aussi > 0 && rub > 0 && revoir > 0, 'les trois blocs doivent exister');
  assert.ok(aussi < rub, 'la rubrique vient apres les emissions');
  assert.ok(rub < revoir, 'la rubrique vient avant « A revoir »');
});
ep('LA UNE N EST PAS TOUCHEE PAR LA RUBRIQUE', () => {
  const h = lettre({ combien: 9, derniere: v('E9', 'TITRE DU FLASH D EPREUVE'), lien: 'https://exemple.invalid/flash-info/' });
  // Le titre de la une doit rester en <h1>, et pas celui du Flash.
  const h1 = h.slice(h.indexOf('<h1'), h.indexOf('</h1>'));
  assert.match(h1, /TITRE D EPREUVE — une emission/);
  assert.ok(!h1.includes('TITRE DU FLASH D EPREUVE'));
});

// --- L ECHAPPEMENT ----------------------------------------------------------
ep('UN TITRE AVEC DES CHEVRONS NE CASSE PAS LA LETTRE', () => {
  const h = lettre({
    combien: 2,
    derniere: v('E9', 'TITRE <script>alert(1)</script> & COMPAGNIE'),
    lien: 'https://exemple.invalid/flash-info/',
  });
  assert.ok(!h.includes('<script>'), 'le HTML du titre doit etre echappe');
  assert.match(h, /&lt;script&gt;/);
  assert.match(h, /&amp; COMPAGNIE/);
});
ep('une adresse de rubrique est echappee elle aussi', () => {
  const h = lettre({ combien: 2, derniere: v('E9', 'T9'), lien: 'https://exemple.invalid/flash-info/?a=1&b=2' });
  assert.ok(!h.includes('?a=1&b=2"'), 'le & de l\'adresse doit etre echappe');
  assert.match(h, /a=1&amp;b=2/);
});

// --- LE RESTE DE LA LETTRE N A PAS BOUGE ------------------------------------
ep('la lettre garde son pied de page et son canal', () => {
  const h = lettre(null);
  assert.match(h, /SITE D EPREUVE/);
  assert.match(h, /canal 14/);
  assert.match(h, /OPERATEUR D EPREUVE/);
});
ep('la lettre se rend sans aucun argument, sans tomber', () => {
  const h = R.lettreHebdo(config, {});
  assert.ok(typeof h === 'string' && h.length > 0);
  assert.ok(!h.includes('Le Flash Info'));
});
ep('la lettre se rend meme sans objet de configuration complet', () => {
  const h = R.lettreHebdo({ siteUrl: 'https://x.invalid', siteName: 'X' }, {
    une: UNE, flash: { combien: 2, derniere: v('E9', 'T9'), lien: 'https://x.invalid/flash-info/' },
  });
  assert.match(h, /Le Flash Info/);
});

console.log('');
if (rates) console.log(`ECHEC : ${n} épreuve(s), ${rates} ratée(s).`);
else console.log(`  ${n} épreuve(s), ${rates} ratée(s).`);
