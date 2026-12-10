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

// --- LES SEGMENTS (10 décembre) ---------------------------------------------
//
// Dix-sept abonnés « atteignables » au relevé, et un envoi qui n'en trouve
// aucun. La liste des segments est la seule mesure qui puisse départager.

ep('LES PORTES DES SEGMENTS SONT DES ADRESSES DE LECTURE, et portent l\'application', () => {
  const portes = d.portesSegments('EPREUVE-APP');
  assert.ok(portes.length >= 2, 'une seule porte ne prouve rien');
  for (const p of portes) {
    assert.match(p.url, /^https:\/\//, p.nom);
    assert.ok(p.url.includes('EPREUVE-APP'), `${p.nom} ne porte pas l'application`);
    assert.match(p.url, /\/segments$/, `${p.nom} ne demande pas les segments`);
    assert.equal(typeof p.entete('CLE'), 'string');
  }
});
ep('l\'identifiant d\'application est ECHAPPE dans l\'adresse', () => {
  const [p] = d.portesSegments('a b/c?d');
  assert.ok(!p.url.includes(' '), 'un espace brut est parti dans l\'adresse');
  assert.ok(!p.url.includes('?d'), 'un « ? » brut couperait l\'adresse');
});

ep('LES DEUX FORMES DE REPONSE SONT LUES : tableau nu, et objet « segments »', () => {
  const nu = '[{"id":"1","name":"Subscribed Users"},{"id":"2","name":"Actifs"}]';
  const enveloppe = '{"segments":[{"id":"1","name":"Subscribed Users"}]}';
  assert.equal(d.lireSegments(nu).length, 2);
  assert.equal(d.lireSegments(enveloppe).length, 1);
  assert.equal(d.lireSegments(nu)[0].nom, 'Subscribed Users');
  assert.equal(d.lireSegments(nu)[1].id, '2');
});
ep('un corps illisible rend une liste vide, sans jeter', () => {
  for (const c of ['', 'pas du json', 'null', '{}', '{"segments":null}', '[1,2,3]', '[{}]']) {
    assert.ok(Array.isArray(d.lireSegments(c)), `jete sur ${c}`);
  }
  assert.equal(d.lireSegments('[{}]').length, 0, 'un segment sans nom ne compte pas');
});

ep('ZERO SEGMENT N\'EST PAS « JE N\'AI PAS PU LIRE » (R-13)', () => {
  assert.equal(d.jugerSegments({ http: null, corps: '' }).etat, 'injoignable');
  assert.equal(d.jugerSegments({ http: 401, corps: '{}' }).etat, 'refuse');
  assert.equal(d.jugerSegments({ http: 200, corps: '[]' }).etat, 'illisible');
  assert.equal(d.jugerSegments({ http: 200, corps: '[{"id":"1","name":"X"}]' }).etat, 'lu');
});
ep('un refus reprend le message de OneSignal quand il y en a un', () => {
  const v = d.jugerSegments({ http: 403, corps: '{"errors":["MESSAGE D\'EPREUVE"]}' });
  assert.equal(v.detail, 'MESSAGE D\'EPREUVE');
});
ep('jugerSegments sans argument ne jette pas', () => {
  assert.equal(d.jugerSegments().etat, 'injoignable');
});

ep('LE SEGMENT DEMANDE EST CELUI QUE LE CODE D\'ENVOI RECLAME', () => {
  // Si cette constante et les deux fichiers d'envoi divergeaient, le
  // diagnostic chercherait un segment que personne ne demande.
  assert.equal(d.SEGMENT_DEMANDE, 'Subscribed Users');
});
ep('SEGMENT PRESENT : on ne crie pas « cause trouvee », on renvoie au filtre', () => {
  const v = d.queDitLaListe([{ id: '1', nom: 'Subscribed Users' }, { id: '2', nom: 'Autre' }]);
  assert.equal(v.etat, 'present');
  assert.match(v.phrase, /filtre/);
});
ep('SEGMENT ABSENT : c\'est la cause, et les noms reellement presents sont dits', () => {
  const v = d.queDitLaListe([{ id: '1', nom: 'Total Subscriptions' }, { id: '2', nom: 'Actifs' }]);
  assert.equal(v.etat, 'introuvable');
  assert.match(v.phrase, /Total Subscriptions/);
  assert.match(v.phrase, /Actifs/);
});
ep('UNE SEULE MAJUSCULE DE DIFFERENCE EST DITE A PART', () => {
  // Sans ce cas, on chercherait une suppression qui n'a jamais eu lieu.
  const v = d.queDitLaListe([{ id: '1', nom: 'subscribed users' }]);
  assert.equal(v.etat, 'casse');
  assert.equal(v.voisin, 'subscribed users');
  assert.match(v.phrase, /exactement/);
});
ep('une liste vide dit « introuvable », et le dit sans mentir sur le reste', () => {
  const v = d.queDitLaListe([]);
  assert.equal(v.etat, 'introuvable');
  assert.match(v.phrase, /aucun/);
});
ep('queDitLaListe ne jette sur aucune forme', () => {
  for (const x of [undefined, null, 'texte', 42, [null], [{}], [{ nom: '' }]]) {
    assert.equal(typeof d.queDitLaListe(x).etat, 'string', `jete sur ${JSON.stringify(x)}`);
  }
});
ep('chaque verdict porte une phrase qu\'un humain peut lire', () => {
  const cas = [
    [{ id: '1', nom: 'Subscribed Users' }],
    [{ id: '1', nom: 'Autre chose' }],
    [{ id: '1', nom: 'SUBSCRIBED USERS' }],
  ];
  const vus = new Set();
  for (const c of cas) {
    const v = d.queDitLaListe(c);
    vus.add(v.etat);
    assert.ok(v.phrase.length > 40, `phrase trop courte pour ${v.etat}`);
  }
  assert.equal(vus.size, 3, 'les trois verdicts doivent etre distincts');
});

console.log('');
console.log(rates ? `ECHEC : ${total} épreuve(s), ${rates} ratée(s).`
  : `  ${total} épreuve(s), ${rates} ratée(s).`);
