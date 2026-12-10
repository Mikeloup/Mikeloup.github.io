// Épreuves du bloc « recevoir les alertes » (10 décembre).
//
// CE QUE CES ÉPREUVES PROTÈGENT, ET POURQUOI ELLES EXISTENT :
//
//   1. que le bloc puisse PARAÎTRE PLUSIEURS FOIS dans une page. Il était
//      marqué par identifiant, donc unique, et il vivait sur /suivre/ —
//      une page que presque personne n'ouvre ;
//   2. que RIEN NE SE DÉCLENCHE TOUT SEUL. Un refus de notification est
//      définitif côté navigateur : une invite qui surgit avant qu'on ait lu
//      une ligne se fait refuser, et brûle l'abonné pour de bon.
//
// Elles lisent le CODE ACTIF de assets/app.js, commentaires retirés : le 8 et
// le 9 décembre, deux de mes vérifications ont été satisfaites par mes propres
// commentaires (R-20).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as R from '../src/render.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let total = 0; let rates = 0;
function ep(nom, f) {
  total += 1;
  try { f(); console.log(`  ok   ${nom}`); } catch (e) {
    rates += 1; console.log(`  RATE ${nom}\n       ${e.message}`); process.exitCode = 1;
  }
}

/** Le code de app.js, commentaires retirés. On n'interroge jamais un commentaire. */
function appActif() {
  const brut = fs.readFileSync(path.join(ROOT, 'assets', 'app.js'), 'utf8');
  return brut.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
}

console.log('\nEPREUVES DU BLOC D ALERTES\n');

// --- LE BLOC PEUT PARAITRE PLUSIEURS FOIS -----------------------------------
ep('LE BLOC EST MARQUE PAR ATTRIBUT, PAS PAR IDENTIFIANT', () => {
  const h = R.zoneAlertes();
  assert.match(h, /data-push-zone/);
  assert.match(h, /data-push-optin/);
  assert.match(h, /data-push-status/);
  assert.match(h, /data-push-ios/);
  assert.ok(!/\sid="push-/.test(h), 'un identifiant « push- » subsiste : le bloc redeviendrait unique');
});
ep('DEUX BLOCS DANS UNE PAGE NE CREENT AUCUN IDENTIFIANT EN DOUBLE', () => {
  // C'etait tout le defaut : un id est unique dans un document.
  const page = R.zoneAlertes({ libelleOff: 'A' }) + R.zoneAlertes({ libelleOff: 'B' });
  const ids = [...page.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(ids.length, new Set(ids).size, `identifiants en double : ${ids.join(', ')}`);
});
ep('les deux blocs portent bien leurs libelles respectifs', () => {
  const page = R.zoneAlertes({ libelleOff: 'PREMIER' }) + R.zoneAlertes({ libelleOff: 'SECOND' });
  assert.match(page, /PREMIER/);
  assert.match(page, /SECOND/);
});

// --- LES LIBELLES VIENNENT DU HTML ------------------------------------------
ep('le libelle demande est celui du bouton, et il est aussi dans l attribut', () => {
  const h = R.zoneAlertes({ libelleOff: 'Recevoir le Flash Info', libelleOn: 'Ne plus le recevoir' });
  assert.match(h, /data-libelle-off="Recevoir le Flash Info"/);
  assert.match(h, /data-libelle-on="Ne plus le recevoir"/);
  assert.match(h, />Recevoir le Flash Info</);
});
ep('UN LIBELLE AVEC DES GUILLEMETS NE CASSE PAS L ATTRIBUT', () => {
  const h = R.zoneAlertes({ libelleOff: 'Dis « oui » & vas-y' });
  assert.ok(!/data-libelle-off="Dis « oui » & vas-y"/.test(h), 'le & brut casse le HTML');
  assert.match(h, /&amp;/);
});
ep('sans argument, des libelles par defaut sensés', () => {
  const h = R.zoneAlertes();
  assert.match(h, /Recevoir les alertes/);
  assert.match(h, /Ne plus recevoir les alertes/);
});

// --- ON NE MONTRE PAS UN BOUTON QUI NE MARCHERA PAS -------------------------
ep('LE BOUTON PART CACHE : le script le montre s il peut servir', () => {
  assert.match(R.zoneAlertes(), /<button[^>]*\shidden/);
});
ep('le mode d emploi iPhone est present, et cache lui aussi', () => {
  const h = R.zoneAlertes({ retour: 'la page du Flash Info' });
  assert.match(h, /<details[^>]*\shidden/);
  assert.match(h, /écran d'accueil/);
  assert.match(h, /la page du Flash Info/);
});

// --- LA PAGE DU FLASH, QUI EST LA RAISON DE TOUT CECI -----------------------
const faussePage = () => R.flashPage({
  config: {
    siteUrl: 'https://epreuve.invalid', siteName: 'EPREUVE', lang: 'fr', locale: 'fr_FR',
    description: 'EPREUVE', tagline: 'EPREUVE', social: {},
  },
  categories: [], nav: {}, editions: [], buildTime: '2026-12-10T00:00:00Z',
});
ep('LA PAGE DU FLASH PORTE LE BLOC, et le bon libelle', () => {
  const h = faussePage();
  assert.match(h, /data-push-zone/);
  assert.match(h, /Recevoir le Flash Info/);
});
ep('elle ne le porte QU UNE FOIS', () => {
  assert.equal((faussePage().match(/data-push-zone/g) || []).length, 1);
});
ep('LE LIEN QUI MENAIT A /installer/ A DISPARU DE LA PAGE DU FLASH', () => {
  // Il promettait « Recevoir les notifications » et menait au mode d'emploi
  // d'installation de l'icone. Trois pages pour un bouton.
  const h = faussePage();
  assert.ok(!/href="\/installer\/">Recevoir les notifications/.test(h));
});

// --- RIEN NE SE DECLENCHE TOUT SEUL -----------------------------------------
ep('AUCUNE INVITE AUTOMATIQUE : le code actif n appelle promptPush nulle part', () => {
  const a = appActif();
  assert.ok(!/promptPush/.test(a), 'promptPush() ouvrirait l invite sans qu on ait clique');
  assert.ok(!/Slidedown/.test(a), 'le Slidedown de OneSignal s ouvre tout seul');
});
ep('L ABONNEMENT NE PART QUE D UN CLIC', () => {
  const a = appActif();
  // optIn() doit vivre a l'interieur du gestionnaire de clic, et nulle part ailleurs.
  const i = a.indexOf('addEventListener(\'click\'');
  assert.ok(i > 0, 'aucun gestionnaire de clic trouve');
  const avant = a.slice(0, i);
  assert.ok(!/optIn\(\)/.test(avant), 'optIn() est appele AVANT tout clic');
  assert.ok(!/requestPermission\(\)/.test(avant), 'requestPermission() est appele AVANT tout clic');
});
ep('le script parcourt TOUTES les zones, et non un identifiant unique', () => {
  const a = appActif();
  assert.match(a, /querySelectorAll\('\[data-push-zone\]'\)/);
  assert.ok(!/getElementById\('push-optin'\)/.test(a), 'l ancien selecteur unique subsiste');
});
ep('LE REFUS DEFINITIF EST EXPLIQUE, pas masque', () => {
  // Un refus ne se redemande pas : si on n'explique pas le chemin du retour,
  // la personne est perdue pour toujours.
  const a = appActif();
  assert.match(a, /Notification\.permission === 'denied'/);
  assert.match(a, /à gauche de l'adresse/);
});
ep('l iPhone hors ecran d accueil est traite a part', () => {
  const a = appActif();
  assert.match(a, /standalone/);
  assert.match(a, /pas disponibles depuis un onglet Safari/);
});
ep('un navigateur sans push recoit une phrase, pas un bouton mort', () => {
  assert.match(appActif(), /ne gère pas les alertes/);
});

// --- LA FENETRE INTERNE DES APPLICATIONS (10 decembre, soir) ---------------
//
// On communique sur Facebook et WhatsApp : c'est donc par la fenetre integree
// de ces applications que les gens arriveront. Apple : « Web Push
// Notifications will not work in apps with a WKWebView. » Sans avertissement,
// ils toucheraient un bouton qui echoue sans rien dire.

ep('LA FENETRE D UNE APPLICATION EST RECONNUE', () => {
  const a = appActif();
  for (const marqueur of ['FBAN', 'FBAV', 'FB_IAB', 'Instagram']) {
    assert.ok(a.includes(marqueur), `le marqueur ${marqueur} n'est pas cherche`);
  }
  assert.match(a, /wv/, 'la fenetre integree d Android n est pas reconnue');
});
ep('ON PREVIENT, ON N EMPECHE PAS : le bouton n est pas cache pour autant', () => {
  // Une heuristique ne doit jamais fermer une porte. WhatsApp sur iPhone ne
  // laisse AUCUNE marque : si on cachait le bouton sur un indice, on le
  // cacherait aussi a des gens pour qui il marche.
  const a = appActif();
  const i = a.indexOf('dansUneApp && supported');
  assert.ok(i > 0, 'le cas « dans une application » n est pas traite a part');
  const bloc = a.slice(i, i + 300);
  assert.ok(!/hidden\s*=\s*true/.test(bloc), 'le bouton est cache sur un simple indice');
});
ep('LE CONSEIL DIT LE GESTE EXACT, pas « ouvrez ailleurs »', () => {
  const a = appActif();
  assert.match(a, /trois\s+points/);
  assert.match(a, /Ouvrir dans le navigateur/);
});
ep('« PAS DE CAPACITES » NE DIT PLUS LA MEME CHOSE DANS LES DEUX CAS (R-22)', () => {
  // Soit le navigateur ne sait pas faire, soit on n est pas DANS son
  // navigateur : confondre les deux envoie la personne au mauvais endroit.
  const a = appActif();
  const i = a.indexOf('} else if (!supported) {');
  assert.ok(i > 0);
  assert.match(a.slice(i, i + 400), /dansUneApp \?/);
});
ep('UN ECHEC MESURE REDIT LE CONSEIL : c est la qu il vaut le plus', () => {
  const a = appActif();
  // La PREMIERE occurrence est celle du cas « pas de capacites ». Celle qu'on
  // veut est la derniere : le catch du clic.
  const i = a.lastIndexOf("say(dansUneApp");
  assert.ok(i > 0, 'l echec au clic ne distingue pas la fenetre d application');
  assert.match(a.slice(i, i + 260), /n'a pas abouti/);
  assert.notEqual(i, a.indexOf("say(dansUneApp"), 'il n y a qu un seul endroit : le catch manque');
});

ep('LA PAGE DU FLASH PORTE L ANCRE #alertes', () => {
  // Le lien partage sur Facebook et WhatsApp doit mener AU BOUTON, pas en
  // haut d une page ou il faut chercher.
  assert.match(faussePage(), /id="alertes"/);
});

console.log('');
console.log(rates ? `ECHEC : ${total} épreuve(s), ${rates} ratée(s).`
  : `  ${total} épreuve(s), ${rates} ratée(s).`);
