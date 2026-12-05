// Épreuves du module Facebook. On remplace fetch par un faux qui répond ce
// qu'on veut : on éprouve donc le CHEMIN D'ERREUR autant que le chemin heureux,
// ce qui est le seul endroit où les pannes se cachent.
import assert from 'node:assert/strict';
import * as fb from '../src/facebook.mjs';

let n = 0;
let rates = 0;
const vrai = global.fetch;
function epreuve(nom, f) {
  n += 1;
  return f().then(
    () => console.log(`  ok   ${nom}`),
    (e) => { rates += 1; console.log(`  RATE ${nom}\n       ${e.message}`); process.exitCode = 1; },
  );
}
function faussefetch(reponse) {
  global.fetch = async (url, options) => {
    faussefetch.dernier = { url: String(url), options };
    if (reponse instanceof Error) throw reponse;
    return {
      ok: reponse.http === undefined ? true : reponse.http < 400,
      status: reponse.http ?? 200,
      text: async () => reponse.corps,
    };
  };
}

const config = { siteName: 'Tandem TV', siteUrl: 'https://www.tandemtv.net', tv: { channelNumber: '14' } };
// AUCUN FAUX VRAISEMBLABLE. Le 5 décembre, j'ai fabriqué un descriptif
// plausible — « Un entretien mené par Michael Wolf » — et je l'ai montré dans
// une sortie qui ressemblait à un vrai aperçu de la chaîne. Michael l'a lu
// comme du vrai. Il n'existait pas.
//
// REGLE : un jeu d'épreuve doit être IMPOSSIBLE A CONFONDRE avec du réel.
// Pas de nom de personne, pas de sujet d'actualité, pas de phrase qui
// pourrait sortir d'une vraie vidéo. Si quelqu'un voit ces chaînes dans une
// sortie, il doit comprendre en une seconde qu'elles sont fabriquées.
const video = { id: 'EPREUVE0001', title: 'TITRE D\'EPREUVE — NE PAS PUBLIER' };

await epreuve('la légende porte le titre', async () => {
  assert.ok(fb.legende(video, { config }).includes(video.title));
});
await epreuve('la légende porte le nom du site et le canal', async () => {
  const t = fb.legende(video, { config });
  assert.ok(t.includes('Tandem TV'));
  assert.ok(t.includes('canal 14'));
});
await epreuve('L\'EMPREINTE EST LA DERNIERE LIGNE', async () => {
  const lignes = fb.legende(video, { config }).trim().split('\n');
  assert.equal(lignes[lignes.length - 1], 'youtu.be/EPREUVE0001');
});
await epreuve('sans identifiant, pas d\'empreinte inventée', async () => {
  const t = fb.legende({ title: 'SANS NUMERO D\'EPREUVE' }, { config });
  assert.ok(!t.includes('youtu.be'));
});
await epreuve('un modèle maison est respecté', async () => {
  const c = { ...config, facebook: { captionTemplate: 'DIRECT : {titre}' } };
  assert.ok(fb.legende(video, { config: c }).startsWith('DIRECT : TITRE D\'EPREUVE'));
});
await epreuve('la rubrique absente ne laisse pas de tiret orphelin', async () => {
  const c = { ...config, facebook: { captionTemplate: '{emission} — {titre}' } };
  assert.equal(fb.legende(video, { config: c }).split('\n')[0], video.title);
});
await epreuve('ON NE DIT PAS « A REVOIR » : la video peut n\'avoir jamais passe', async () => {
  const t = fb.legende(video, { config });
  assert.ok(t.includes('À voir'), 'la formule doit etre « A voir »');
  assert.ok(!t.includes('À revoir'), '« A revoir » promet un passe qui peut ne pas exister');
});
await epreuve('l\'adresse du site est ecrite, et lisible', async () => {
  assert.ok(fb.legende(video, { config }).includes('tandemtv.net'));
  assert.ok(!fb.legende(video, { config }).includes('https://'));
  assert.ok(!fb.legende(video, { config }).includes('www.'));
});
await epreuve('l\'adresse vient de la configuration, pas du code', async () => {
  const c = { ...config, siteUrl: 'https://exemple.org/' };
  assert.ok(fb.legende(video, { config: c }).includes('exemple.org'));
  assert.ok(!fb.legende(video, { config: c }).includes('tandemtv'));
});
await epreuve('sans siteUrl, on retombe sur une adresse plausible', async () => {
  assert.equal(fb.adresseLisible({}), 'tandemtv.net');
  assert.equal(fb.adresseLisible({ siteUrl: 'http://www.x.fr/' }), 'x.fr');
});
// --- le descriptif YouTube ---------------------------------------------------
await epreuve('le descriptif est repris quand il est propre', async () => {
  const r = fb.extraitDescriptif('LIGNE D\'EPREUVE UNE.\n\nLIGNE D\'EPREUVE DEUX.');
  assert.equal(r.texte, 'LIGNE D\'EPREUVE UNE.\n\nLIGNE D\'EPREUVE DEUX.');
});
await epreuve('ON S\'ARRETE AU BLOC DE SERVICE', async () => {
  const r = fb.extraitDescriptif('LIGNE D\'EPREUVE.\nAbonnez-vous !\nhttps://exemple.invalid');
  assert.equal(r.texte, 'LIGNE D\'EPREUVE.');
  assert.match(r.raison, /appel au public/);
});
await epreuve('une adresse seule arrete la reprise', async () => {
  assert.equal(fb.extraitDescriptif('LIGNE D\'EPREUVE.\nhttps://exemple.invalid').texte, 'LIGNE D\'EPREUVE.');
});
await epreuve('les mots-dieses arretent la reprise', async () => {
  assert.equal(fb.extraitDescriptif('LIGNE D\'EPREUVE.\n#mot1 #mot2').texte, 'LIGNE D\'EPREUVE.');
});
await epreuve('une ligne de separation arrete la reprise', async () => {
  assert.equal(fb.extraitDescriptif('LIGNE D\'EPREUVE.\n------\nSUITE D\'EPREUVE').texte, 'LIGNE D\'EPREUVE.');
});
await epreuve('UN DESCRIPTIF VIDE REND UNE CHAINE VIDE, jamais null', async () => {
  assert.equal(fb.extraitDescriptif('').texte, '');
  assert.equal(fb.extraitDescriptif(null).texte, '');
  assert.equal(fb.extraitDescriptif(undefined).texte, '');
});
await epreuve('un descriptif qui n\'est QUE du service rend vide', async () => {
  assert.equal(fb.extraitDescriptif('https://exemple.invalid\n#mot').texte, '');
});
await epreuve('on ne coupe jamais au milieu d\'un mot', async () => {
  const r = fb.extraitDescriptif('mot '.repeat(400), { max: 100 });
  assert.ok(r.texte.length <= 101, 'longueur tenue');
  assert.ok(!/mo…$/.test(r.texte), 'pas de coupe en plein mot');
});
await epreuve('une fin de phrase est preferee a une coupe seche', async () => {
  const r = fb.extraitDescriptif('EPREUVE UNE. EPREUVE DEUX. ' + 'x'.repeat(300), { max: 60 });
  assert.ok(r.texte.endsWith('.'), `fini par un point : ${JSON.stringify(r.texte)}`);
});
await epreuve('une premiere phrase minuscule NE MANGE PAS tout le budget', async () => {
  const r = fb.extraitDescriptif('BREF. ' + 'mot '.repeat(200), { max: 200 });
  assert.ok(r.texte.length > 100, `on garde de la matiere : ${r.texte.length} caracteres`);
});
await epreuve('la raison de la coupe est toujours dite', async () => {
  for (const d of ['', 'a', 'a\n#b', 'a '.repeat(500)]) {
    assert.ok(fb.extraitDescriptif(d).raison.length > 0);
  }
});
await epreuve('LE DESCRIPTIF ENTRE DANS LA LEGENDE', async () => {
  const t = fb.legende({ ...video, description: 'DESCRIPTIF D\'EPREUVE.' }, { config });
  assert.ok(t.includes('DESCRIPTIF D\'EPREUVE.'));
});
await epreuve('SANS DESCRIPTIF, PAS DE TROU dans la legende', async () => {
  const t = fb.legende({ ...video, description: '' }, { config });
  assert.ok(!/\n\n\n/.test(t), 'pas de ligne vide en trop');
  const lignes = t.split('\n');
  assert.equal(lignes[0], video.title);
  assert.ok(lignes[2].startsWith('À voir'));
});
await epreuve('le plafond du descriptif est reglable par la configuration', async () => {
  const c = { ...config, facebook: { descriptifMax: 20 } };
  const t = fb.legende({ ...video, description: 'mot '.repeat(50) }, { config: c });
  assert.ok(t.length < 400, 'le plafond est respecte');
});

await epreuve('le lien est l\'adresse YouTube complète', async () => {
  assert.equal(fb.lienDe(video), 'https://www.youtube.com/watch?v=EPREUVE0001');
  assert.equal(fb.lienDe({}), '');
});

// --- dejaPublie : TROIS ETATS, pas deux -------------------------------------
await epreuve('déjà publié : reconnu par l\'empreinte', async () => {
  assert.equal(fb.dejaPublie([{ message: 'MESSAGE D\'EPREUVE\n\nyoutu.be/EPREUVE0001' }], video), true);
});
await epreuve('pas publié : rendu false', async () => {
  assert.equal(fb.dejaPublie([{ message: 'AUTRE MESSAGE D\'EPREUVE' }], video), false);
});
await epreuve('LISTE ILLISIBLE : rendu null, PAS false', async () => {
  assert.equal(fb.dejaPublie(null, video), null);
  assert.equal(fb.dejaPublie(undefined, video), null);
});
await epreuve('vidéo sans identifiant : null, on ne tranche pas', async () => {
  assert.equal(fb.dejaPublie([], {}), null);
});
await epreuve('un titre identique ne suffit PAS à conclure', async () => {
  assert.equal(fb.dejaPublie([{ message: video.title }], video), false);
});

// --- les appels réseau ------------------------------------------------------
await epreuve('identite : la Page est rendue', async () => {
  faussefetch({ corps: JSON.stringify({ id: '15235', name: 'PAGE D\'EPREUVE', is_published: true }) });
  const r = await fb.identite({ token: 'T', pageId: '15235' });
  assert.equal(r.ok, true);
  assert.equal(r.page.name, 'PAGE D\'EPREUVE');
});
await epreuve('identite : jeton absent, refus net', async () => {
  const r = await fb.identite({ pageId: '15235' });
  assert.equal(r.ok, false);
  assert.match(r.erreur, /jeton absent/);
});
await epreuve('UNE ERREUR META EST UNE ERREUR, meme en HTTP 200', async () => {
  faussefetch({ http: 200, corps: JSON.stringify({ error: { message: 'Session has expired', code: 190 } }) });
  const r = await fb.identite({ token: 'T', pageId: '1' });
  assert.equal(r.ok, false);
  assert.match(r.erreur, /expired/);
  assert.equal(r.code, 190);
});
await epreuve('le réseau injoignable ne se confond pas avec un refus', async () => {
  faussefetch(new Error('getaddrinfo ENOTFOUND'));
  const r = await fb.identite({ token: 'T', pageId: '1' });
  assert.equal(r.ok, false);
  assert.match(r.erreur, /réseau injoignable/);
});
await epreuve('une réponse illisible est signalée, pas avalée', async () => {
  faussefetch({ corps: '<html>oups</html>' });
  const r = await fb.identite({ token: 'T', pageId: '1' });
  assert.equal(r.ok, false);
  assert.match(r.erreur, /illisible/);
});
await epreuve('recentes rend la liste', async () => {
  faussefetch({ corps: JSON.stringify({ data: [{ id: '1_2', message: 'youtu.be/EPREUVE0001' }] }) });
  const r = await fb.recentes({ token: 'T', pageId: '1' });
  assert.equal(r.ok, true);
  assert.equal(r.publications.length, 1);
});
await epreuve('publierLien envoie bien message ET lien', async () => {
  faussefetch({ corps: JSON.stringify({ id: '15235_999' }) });
  const r = await fb.publierLien({ token: 'T', pageId: '15235', message: 'MESSAGE D\'EPREUVE', link: 'https://x' });
  assert.equal(r.ok, true);
  assert.equal(r.id, '15235_999');
  const envoye = faussefetch.dernier.options.body;
  assert.ok(envoye.includes('MESSAGE'));
  assert.ok(envoye.includes('link=https%3A%2F%2Fx'));
  assert.equal(faussefetch.dernier.options.method, 'POST');
});
await epreuve('UN JETON NE PART JAMAIS DANS L\'ADRESSE D\'UN POST', async () => {
  faussefetch({ corps: JSON.stringify({ id: '1_2' }) });
  await fb.publierLien({ token: 'SECRET', pageId: '1', message: 'm' });
  assert.ok(!faussefetch.dernier.url.includes('SECRET'));
  assert.ok(faussefetch.dernier.options.body.includes('access_token=SECRET'));
});
await epreuve('un message vide est refusé avant tout envoi', async () => {
  let appele = false;
  global.fetch = async () => { appele = true; };
  const r = await fb.publierLien({ token: 'T', pageId: '1', message: '   ' });
  assert.equal(r.ok, false);
  assert.equal(appele, false, 'rien ne doit partir');
});
await epreuve('SANS IDENTIFIANT RENDU, ON NE DIT PAS QUE C\'EST PUBLIE', async () => {
  faussefetch({ corps: JSON.stringify({ success: true }) });
  const r = await fb.publierLien({ token: 'T', pageId: '1', message: 'm' });
  assert.equal(r.ok, false);
  assert.match(r.erreur, /aucun identifiant/);
});
await epreuve('relire rend la publication', async () => {
  faussefetch({ corps: JSON.stringify({ id: '1_2', permalink_url: 'https://www.facebook.com/1_2' }) });
  const r = await fb.relire({ token: 'T', postId: '1_2' });
  assert.equal(r.ok, true);
  assert.match(r.publication.permalink_url, /facebook\.com/);
});

global.fetch = vrai;

// LE COMPTE DES RATEES EST SUR LA DERNIERE LIGNE, TOUJOURS.
// Le 5 décembre, une épreuve fausse est passée inaperçue parce que je
// regardais la fin de la sortie au lieu de la lire. « 41 épreuve(s) » ne
// disait rien du nombre de réussites. Désormais la dernière ligne porte les
// deux chiffres, et le mot ECHEC quand il y a lieu.
if (rates > 0) {
  console.log(`\n  ECHEC : ${n} épreuve(s), ${rates} ratée(s).`);
} else {
  console.log(`\n  ${n} épreuve(s), 0 ratée(s).`);
}
