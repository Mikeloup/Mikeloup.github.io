// Épreuves du diagnostic OneSignal.
//
// La plus importante n'éprouve pas un calcul : elle éprouve que l'outil est
// INCAPABLE d'envoyer quoi que ce soit. Un diagnostic qui pourrait publier
// par accident serait pire que pas de diagnostic du tout.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as d from './diagnostic-onesignal.mjs';

let total = 0; let rates = 0;
function ep(nom, f) {
  total += 1;
  try { f(); console.log(`  ok   ${nom}`); } catch (e) {
    rates += 1; console.log(`  RATE ${nom}\n       ${e.message}`); process.exitCode = 1;
  }
}

console.log('\nEPREUVES DU DIAGNOSTIC ONESIGNAL\n');

// --- LE GARDE-FOU QUI COMPTE LE PLUS ----------------------------------------
ep('L\'OUTIL NE PEUT RIEN ENVOYER : aucun POST dans le fichier', () => {
  const src = fs.readFileSync(new URL('./diagnostic-onesignal.mjs', import.meta.url), 'utf8');
  // On regarde le CODE, pas une intention. Un « method: 'POST' » ou un corps
  // de requete suffirait a rendre l'outil capable de publier.
  assert.ok(!/method:\s*['"]POST['"]/i.test(src), 'un POST s\'est glisse dans le diagnostic');
  assert.ok(!/\bbody:/.test(src), 'un corps de requete s\'est glisse dans le diagnostic');
});
ep('toutes les adresses essayees sont des adresses de lecture', () => {
  for (const e of d.essais('EPREUVE-APP')) {
    assert.match(e.url, /^https:\/\//);
    assert.ok(e.url.includes('app_id=EPREUVE-APP'), e.nom);
  }
});

// --- la forme de la cle, sans sa valeur -------------------------------------
ep('LA FORME NE REVELE JAMAIS LA CLE', () => {
  const secret = 'os_v2_app_SECRETDEPREUVEQUINEDOITJAMAISPARAITRE';
  const f = d.formeDeLaCle(secret);
  const tout = JSON.stringify(f);
  assert.ok(!tout.includes('SECRETDEPREUVE'), 'la valeur apparait dans la forme');
  assert.equal(f.longueur, secret.length);
});
ep('un prefixe de la generation actuelle est reconnu', () => {
  assert.equal(d.formeDeLaCle('os_v2_app_EPREUVE').prefixe, 'os_v2_app_');
  assert.match(d.formeDeLaCle('os_v2_org_EPREUVE').generation, /organisation/);
});
ep('sans prefixe connu, on dit l\'hypothese et on la nomme comme telle', () => {
  const f = d.formeDeLaCle('EPREUVEEPREUVEEPREUVE');
  assert.equal(f.prefixe, null);
  assert.match(f.generation, /probablement/);
});
ep('une cle absente est dite absente, pas vide', () => {
  assert.equal(d.formeDeLaCle('').vide, true);
  assert.equal(d.formeDeLaCle(undefined).resume, 'absente');
});

// --- les quatre essais ------------------------------------------------------
ep('les quatre combinaisons documentees sont essayees', () => {
  const e = d.essais('EPREUVE-APP');
  assert.equal(e.length, 4);
  assert.ok(e.some((x) => x.entete('C') === 'Key C'));
  assert.ok(e.some((x) => x.entete('C') === 'Basic C'));
  assert.ok(e.some((x) => x.entete('C') === 'Bearer C'));
  assert.ok(e.some((x) => x.url.includes('onesignal.com/api/v1')));
});
ep('le format documente est essaye EN PREMIER', () => {
  assert.equal(d.essais('A')[0].entete('C'), 'Key C');
});
ep('chaque essai porte une note qui dit pourquoi on l\'essaie', () => {
  for (const e of d.essais('A')) assert.ok(e.note && e.note.length > 15, e.nom);
});

// --- le verdict, en trois etats ---------------------------------------------
ep('un 200 vaut ACCEPTE', () => {
  assert.equal(d.jugerEssai({ http: 200, corps: '{}' }).etat, 'accepte');
});
ep('un 401 vaut REFUSE, et reprend le message de OneSignal', () => {
  const v = d.jugerEssai({ http: 401, corps: '{"errors":["MESSAGE D\'EPREUVE"]}' });
  assert.equal(v.etat, 'refuse');
  assert.equal(v.detail, 'MESSAGE D\'EPREUVE');
});
ep('un 403 vaut REFUSE aussi', () => {
  assert.equal(d.jugerEssai({ http: 403, corps: '{}' }).etat, 'refuse');
});
ep('PAS DE REPONSE VAUT INJOIGNABLE, et non REFUSE', () => {
  assert.equal(d.jugerEssai({ http: null, corps: '' }).etat, 'injoignable');
});
ep('un refus sans message JSON reste lisible', () => {
  assert.equal(d.jugerEssai({ http: 401, corps: 'pas du json' }).detail, 'HTTP 401');
});

console.log('');
console.log(rates ? `ECHEC : ${total} épreuve(s), ${rates} ratée(s).`
  : `  ${total} épreuve(s), ${rates} ratée(s).`);
