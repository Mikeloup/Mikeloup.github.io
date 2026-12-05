// Épreuves du module Facebook. On remplace fetch par un faux qui répond ce
// qu'on veut : on éprouve donc le CHEMIN D'ERREUR autant que le chemin heureux,
// ce qui est le seul endroit où les pannes se cachent.
import assert from 'node:assert/strict';
import * as fb from '../src/facebook.mjs';

let n = 0;
const vrai = global.fetch;
function epreuve(nom, f) {
  n += 1;
  return f().then(
    () => console.log(`  ok   ${nom}`),
    (e) => { console.log(`  RATE ${nom}\n       ${e.message}`); process.exitCode = 1; },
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

const config = { siteName: 'Tandem TV', tv: { channelNumber: '14' } };
const video = { id: 'abc12345678', title: 'Arrow 4 : ce que change l\'interception' };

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
  assert.equal(lignes[lignes.length - 1], 'youtu.be/abc12345678');
});
await epreuve('sans identifiant, pas d\'empreinte inventée', async () => {
  const t = fb.legende({ title: 'Sans numéro' }, { config });
  assert.ok(!t.includes('youtu.be'));
});
await epreuve('un modèle maison est respecté', async () => {
  const c = { ...config, facebook: { captionTemplate: 'DIRECT : {titre}' } };
  assert.ok(fb.legende(video, { config: c }).startsWith('DIRECT : Arrow 4'));
});
await epreuve('la rubrique absente ne laisse pas de tiret orphelin', async () => {
  const c = { ...config, facebook: { captionTemplate: '{emission} — {titre}' } };
  assert.equal(fb.legende(video, { config: c }).split('\n')[0], video.title);
});
await epreuve('le lien est l\'adresse YouTube complète', async () => {
  assert.equal(fb.lienDe(video), 'https://www.youtube.com/watch?v=abc12345678');
  assert.equal(fb.lienDe({}), '');
});

// --- dejaPublie : TROIS ETATS, pas deux -------------------------------------
await epreuve('déjà publié : reconnu par l\'empreinte', async () => {
  assert.equal(fb.dejaPublie([{ message: 'bla\n\nyoutu.be/abc12345678' }], video), true);
});
await epreuve('pas publié : rendu false', async () => {
  assert.equal(fb.dejaPublie([{ message: 'autre chose' }], video), false);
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
  faussefetch({ corps: JSON.stringify({ id: '15235', name: 'Tandem TV', is_published: true }) });
  const r = await fb.identite({ token: 'T', pageId: '15235' });
  assert.equal(r.ok, true);
  assert.equal(r.page.name, 'Tandem TV');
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
  faussefetch({ corps: JSON.stringify({ data: [{ id: '1_2', message: 'youtu.be/abc12345678' }] }) });
  const r = await fb.recentes({ token: 'T', pageId: '1' });
  assert.equal(r.ok, true);
  assert.equal(r.publications.length, 1);
});
await epreuve('publierLien envoie bien message ET lien', async () => {
  faussefetch({ corps: JSON.stringify({ id: '15235_999' }) });
  const r = await fb.publierLien({ token: 'T', pageId: '15235', message: 'bonjour', link: 'https://x' });
  assert.equal(r.ok, true);
  assert.equal(r.id, '15235_999');
  const envoye = faussefetch.dernier.options.body;
  assert.ok(envoye.includes('message=bonjour'));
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
console.log(`\n  ${n} épreuve(s).`);
