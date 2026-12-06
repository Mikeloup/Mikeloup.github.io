// Épreuves du contrôle du site. Tous les jeux sont marqués comme fabriqués.
import assert from 'node:assert/strict';
import * as c from './controle-site.mjs';

let n = 0, rates = 0;
function ep(nom, f) {
  n += 1;
  try { f(); console.log(`  ok   ${nom}`); }
  catch (e) { rates += 1; console.log(`  RATE ${nom}\n       ${e.message}`); process.exitCode = 1; }
}

ep('la racine du site perd sa barre finale', () => {
  assert.equal(c.racine({ siteUrl: 'https://www.tandemtv.net/' }), 'https://www.tandemtv.net');
  assert.equal(c.racine({}), 'https://www.tandemtv.net');
});
ep('onze fils podcast attendus', () => {
  assert.equal(c.FILS.length, 11);
  assert.ok(c.FILS.includes('flash-info'));
});

// --- pages ---
ep('une page qui repond et contient le marqueur est bonne', () => {
  assert.equal(c.jugerPage({ http: 200, texte: 'xx MARQUEUR yy', attendus: ['MARQUEUR'] }).etat, c.BON);
});
ep('UN 404 EST MAUVAIS', () => {
  assert.equal(c.jugerPage({ http: 404, texte: '' }).etat, c.MAUVAIS);
});
ep('PAS DE REPONSE N\'EST PAS UN ECHEC : c\'est INCONNU', () => {
  assert.equal(c.jugerPage({ http: null }).etat, c.INCONNU);
});
ep('un 200 sans le marqueur attendu est mauvais', () => {
  const j = c.jugerPage({ http: 200, texte: 'rien', attendus: ['MARQUEUR'] });
  assert.equal(j.etat, c.MAUVAIS);
  assert.match(j.detail, /absent/);
});

// --- videos ---
const bonne = { http: 200, type: 'video/mp4', ranges: 'bytes', httpRange: 206, debut: 'xxxxftypisom' };
ep('une video servie, typee et partielle est bonne', () => {
  assert.equal(c.jugerVideo(bonne).etat, c.BON);
});
ep('UNE PIECE JOINTE N\'EST PAS UNE VIDEO LISIBLE', () => {
  const j = c.jugerVideo({ ...bonne, type: 'application/octet-stream' });
  assert.equal(j.etat, c.MAUVAIS);
  assert.match(j.detail, /pas en vidéo/);
});
ep('sans lecture partielle, aucun lecteur ne demarre', () => {
  const j = c.jugerVideo({ ...bonne, httpRange: 200 });
  assert.equal(j.etat, c.MAUVAIS);
  assert.match(j.detail, /partielle refusée/);
});
ep('des premiers octets sans marque MP4 sont refuses', () => {
  const j = c.jugerVideo({ ...bonne, debut: '<!doctype html>' });
  assert.equal(j.etat, c.MAUVAIS);
  assert.match(j.detail, /marque MP4/);
});
ep('une video injoignable est INCONNUE, pas mauvaise', () => {
  assert.equal(c.jugerVideo({ http: null }).etat, c.INCONNU);
});
ep('un type absent est traite comme non-video', () => {
  assert.equal(c.jugerVideo({ ...bonne, type: null }).etat, c.MAUVAIS);
});

// --- fils ---
ep('un fil avec des episodes est bon', () => {
  const j = c.jugerFil({ http: 200, texte: '<rss ><item >a</item><item >b</item></rss>' });
  assert.equal(j.etat, c.BON);
  assert.match(j.detail, /2 épisode/);
});
ep('UN FIL VIDE EST MAUVAIS, meme en HTTP 200', () => {
  assert.equal(c.jugerFil({ http: 200, texte: '<rss ></rss>' }).etat, c.MAUVAIS);
});
ep('une page HTML servie a la place d\'un fil est refusee', () => {
  const j = c.jugerFil({ http: 200, texte: '<!doctype html><html></html>' });
  assert.equal(j.etat, c.MAUVAIS);
  assert.match(j.detail, /pas un flux/);
});
ep('un fil injoignable est INCONNU', () => {
  assert.equal(c.jugerFil({ http: null }).etat, c.INCONNU);
});

console.log(rates ? `\n  ECHEC : ${n} épreuve(s), ${rates} ratée(s).` : `\n  ${n} épreuve(s), 0 ratée(s).`);
