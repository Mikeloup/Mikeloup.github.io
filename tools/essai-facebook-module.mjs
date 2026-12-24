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

// =============================================================================
// LE FLASH INFO
// =============================================================================
const edition = {
  slug: '2026-12-05-soir',
  relu: true,
  titres: ['TITRE D\'EPREUVE UN', 'TITRE D\'EPREUVE DEUX'],
  videos: { '16x9': 'https://exemple.invalid/flash/EPREUVE-16x9.mp4' },
};

await epreuve('le slug est lu, moment compris', async () => {
  const lu = fb.lireSlug('2026-12-05-soir');
  assert.equal(lu.moment, 'soir');
  assert.equal(lu.jour, 5);
});
await epreuve('UN SLUG ILLISIBLE REND null, pas une date inventee', async () => {
  for (const s of ['', null, 'nimporte', '2026-13-45-soir', '2026-12-05-nuit']) {
    assert.equal(fb.lireSlug(s), null, `${s} doit rendre null`);
  }
});
await epreuve('le titre porte le moment et la date en francais', async () => {
  assert.equal(fb.titreFlash(edition), 'Flash Info de la soirée — samedi 5 décembre 2026');
});
await epreuve('« 1er » et non « 1 » le premier du mois', async () => {
  assert.match(fb.titreFlash({ slug: '2026-12-01-matin' }), /mardi 1er décembre/);
});
await epreuve('les trois moments ont leur libelle', async () => {
  assert.match(fb.titreFlash({ slug: '2026-12-05-matin' }), /du matin/);
  assert.match(fb.titreFlash({ slug: '2026-12-05-midi' }), /de la mi-journée/);
  assert.match(fb.titreFlash({ slug: '2026-12-05-soir' }), /de la soirée/);
});
// 13 DECEMBRE 2026 — AUCUN TITRE NE PORTE D'HEURE.
// Une heure dans un titre est une promesse, et le depot n'arrive pas a
// l'heure d'antenne : le 13, l'edition de midi est partie a 10h53 sous le
// titre « (12h30) ». Cette epreuve tombe si une heure revient un jour.
await epreuve('AUCUNE HEURE DANS UN TITRE DE FLASH', async () => {
  for (const m of ['matin', 'midi', 'soir']) {
    const t = fb.titreFlash({ slug: `2026-12-05-${m}` });
    assert.ok(!/\d{1,2}\s?h\s?\d{2}/.test(t), `une heure est revenue dans « ${t} »`);
  }
});
// LE DOUBLON QUE LE CHANGEMENT DE LIBELLE POUVAIT CREER.
// Le titre est l'empreinte qui repond a « est-ce deja sur la Page ? ». Les
// editions publiees avant le 13 decembre portent l'ancien libelle : si on ne
// le reconnaissait plus, le second depot du Mac les republierait.
await epreuve('UNE EDITION PUBLIEE SOUS L ANCIEN LIBELLE RESTE RECONNUE', async () => {
  const ed = { slug: '2026-12-05-soir' };
  assert.equal(fb.flashDejaPublie(
    [{ description: 'Flash Info du soir — samedi 5 décembre 2026\nbla' }], ed), true);
  assert.equal(fb.flashDejaPublie(
    [{ description: 'Flash Info de la soirée — samedi 5 décembre 2026' }], ed), true);
  assert.equal(fb.flashDejaPublie(
    [{ description: 'Flash Info de midi — samedi 5 décembre 2026' }], ed), false);
  assert.deepEqual(fb.titresPossiblesFlash({ slug: '2026-12-05-midi' }), [
    'Flash Info de la mi-journée — samedi 5 décembre 2026',
    'Flash Info de midi — samedi 5 décembre 2026',
  ]);
});
await epreuve('un slug casse ne fabrique pas de fausse date', async () => {
  assert.equal(fb.titreFlash({ slug: 'casse' }), 'Flash Info — Tandem TV');
});
await epreuve('L\'EMPREINTE DU FLASH EST LA PREMIERE LIGNE, avec l\'annee', async () => {
  const l = fb.legendeFlash(edition, { config }).split('\n');
  assert.equal(l[0], 'Flash Info de la soirée — samedi 5 décembre 2026');
  assert.match(l[0], /2026/, 'l\'annee rend la ligne unique');
});
await epreuve('les titres deviennent un sommaire a puces', async () => {
  const t = fb.legendeFlash(edition, { config });
  assert.ok(t.includes('Au sommaire :'));
  assert.ok(t.includes('• TITRE D\'EPREUVE UN'));
});
await epreuve('SANS TITRES, PAS DE SOMMAIRE VIDE', async () => {
  const t = fb.legendeFlash({ ...edition, titres: [] }, { config });
  assert.ok(!t.includes('Au sommaire'));
  assert.ok(!/\n\n\n/.test(t));
});
await epreuve('l\'adresse de la page des editions est dans le texte', async () => {
  assert.ok(fb.legendeFlash(edition, { config }).includes('tandemtv.net/flash-info/'));
});
await epreuve('la video verticale passe avant la 16/9', async () => {
  const deux = { videos: { ...edition.videos, whatsapp: 'https://exemple.invalid/flash/EPREUVE-whatsapp.mp4?v=1' } };
  assert.match(fb.videoDe(deux), /EPREUVE-whatsapp\.mp4\?v=1$/);
});
await epreuve('sans verticale, la video 16/9 est trouvee, et son absence rend \'\'', async () => {
  assert.match(fb.videoDe(edition), /EPREUVE-16x9\.mp4$/);
  assert.equal(fb.videoDe({ videos: {} }), '');
  assert.equal(fb.videoDe({}), '');
});
await epreuve('flashDejaPublie : reconnu par le titre', async () => {
  const pubs = [{ description: 'Flash Info de la soirée — samedi 5 décembre 2026\nbla' }];
  assert.equal(fb.flashDejaPublie(pubs, edition), true);
});
await epreuve('flashDejaPublie : une autre edition ne compte pas', async () => {
  const pubs = [{ description: 'Flash Info du matin — samedi 5 décembre 2026' }];
  assert.equal(fb.flashDejaPublie(pubs, edition), false);
});
await epreuve('flashDejaPublie : LISTE ILLISIBLE -> null', async () => {
  assert.equal(fb.flashDejaPublie(null, edition), null);
  assert.equal(fb.flashDejaPublie([], { slug: 'casse' }), null);
});

// --- le fichier est-il vraiment servi ? --------------------------------------
await epreuve('une video servie est acceptee', async () => {
  global.fetch = async () => ({ ok: true, status: 200,
    headers: { get: (k) => ({ 'content-type': 'video/mp4', 'content-length': '9000000' })[k.toLowerCase()] } });
  const r = await fb.verifierAdresse('https://exemple.invalid/x.mp4');
  assert.equal(r.ok, true);
  assert.equal(r.taille, 9000000);
});
await epreuve('UN 404 N\'EST PAS UN REFUS DE META', async () => {
  global.fetch = async () => ({ ok: false, status: 404, headers: { get: () => null } });
  const r = await fb.verifierAdresse('https://exemple.invalid/x.mp4');
  assert.equal(r.ok, false);
  assert.match(r.erreur, /HTTP 404/);
});
await epreuve('une page HTML servie a la place d\'une video est refusee', async () => {
  global.fetch = async () => ({ ok: true, status: 200,
    headers: { get: (k) => (k.toLowerCase() === 'content-type' ? 'text/html' : null) } });
  const r = await fb.verifierAdresse('https://exemple.invalid/x.mp4');
  assert.equal(r.ok, false);
  assert.match(r.erreur, /pas une video/);
});
await epreuve('une adresse vide est refusee sans appel reseau', async () => {
  let appele = false;
  global.fetch = async () => { appele = true; };
  const r = await fb.verifierAdresse('');
  assert.equal(r.ok, false);
  assert.equal(appele, false);
});

// --- la publication video ----------------------------------------------------
await epreuve('publierVideo envoie file_url, title et description', async () => {
  faussefetch({ corps: JSON.stringify({ id: 'VIDEO_1' }) });
  const r = await fb.publierVideo({ token: 'T', pageId: '1', fileUrl: 'https://exemple.invalid/x.mp4',
    title: 'TITRE D\'EPREUVE', description: 'TEXTE D\'EPREUVE' });
  assert.equal(r.ok, true);
  assert.equal(r.id, 'VIDEO_1');
  const envoye = faussefetch.dernier.options.body;
  assert.ok(envoye.includes('file_url=https'));
  assert.ok(envoye.includes('title='));
  assert.ok(envoye.includes('description='));
  assert.ok(faussefetch.dernier.url.endsWith('/1/videos'));
});
await epreuve('une adresse non publique est refusee AVANT tout envoi', async () => {
  let appele = false;
  global.fetch = async () => { appele = true; };
  const r = await fb.publierVideo({ token: 'T', pageId: '1', fileUrl: '/chemin/local.mp4' });
  assert.equal(r.ok, false);
  assert.equal(appele, false);
});
await epreuve('LE REFUS DE META EST RAPPORTE TEL QUEL', async () => {
  faussefetch({ corps: JSON.stringify({ error: { message: '(#200) Permissions error', code: 200 } }) });
  const r = await fb.publierVideo({ token: 'T', pageId: '1', fileUrl: 'https://exemple.invalid/x.mp4' });
  assert.equal(r.ok, false);
  assert.match(r.erreur, /Permissions error/);
  assert.equal(r.code, 200);
});
await epreuve('relireVideo rend la video', async () => {
  faussefetch({ corps: JSON.stringify({ id: 'VIDEO_1', permalink_url: '/x' }) });
  const r = await fb.relireVideo({ token: 'T', videoId: 'VIDEO_1' });
  assert.equal(r.ok, true);
  assert.equal(r.video.id, 'VIDEO_1');
});

global.fetch = vrai;

// LE COMPTE DES RATEES EST SUR LA DERNIERE LIGNE, TOUJOURS.
// Le 5 décembre, une épreuve fausse est passée inaperçue parce que je
// --- LA FRAICHEUR D'UNE EDITION (7 décembre, après la panne du soir) --------
{
  const soir = { slug: '2026-12-06-soir', date: '2026-12-06', moment: 'soir' };

  await epreuve('le décalage d\'Israël est CALCULÉ, pas écrit en dur', async () => {
    assert.equal(fb.decalageIsrael('2026-12-06'), '+02:00');
    assert.equal(fb.decalageIsrael('2026-07-06'), '+03:00');
  });
  await epreuve('une édition publiée juste après l\'antenne a quelques minutes', async () => {
    // 20h02 en Israël, soit 18h02 UTC : 32 minutes après 19h30.
    const a = fb.ageEnHeures(soir, new Date('2026-12-06T18:02:00Z'));
    assert.ok(a > 0.5 && a < 0.6, `age inattendu : ${a}`);
  });
  await epreuve('LA PANNE DU 6 DECEMBRE, REJOUEE — et ce que la fraicheur n\'aurait PAS sauve', async () => {
    // 19h30 en Israel, c'est 17h30 UTC. Les passages retardes ont tourne a
    // 00h09 et 01h14 UTC : l'edition avait donc 6 h 39 et 7 h 44.
    //
    // J'avais d'abord ecrit « 4 h 39 » dans cette epreuve, en comptant depuis
    // l'heure de l'horloge au lieu de l'heure d'antenne. L'epreuve a rate et
    // le code avait raison. La lecon vaut d'etre ecrite ici : la fraicheur
    // SEULE n'aurait pas sauve la soiree du 6 -- a 2h du matin, refuser est
    // le bon comportement. Ce qui repare vraiment, c'est le declenchement sur
    // le depot de l'edition, qui aurait publie a 20h02.
    assert.ok(Math.abs(fb.ageEnHeures(soir, new Date('2026-12-07T00:09:00Z')) - 6.65) < 0.02);
    assert.equal(fb.jugerFraicheur(soir, { maintenant: new Date('2026-12-07T00:09:00Z') }).etat,
      'perimee');
  });
  await epreuve('AU MOMENT DU DEPOT, elle est fraiche et elle part', async () => {
    // 20h01 locale = 18h01 UTC : trente et une minutes apres l'antenne.
    const v = fb.jugerFraicheur(soir, { maintenant: new Date('2026-12-06T18:01:00Z') });
    assert.equal(v.etat, 'fraiche');
    assert.ok(v.age < 0.6);
  });
  await epreuve('LE LENDEMAIN MATIN, ELLE EST PERIMEE ET NE PART PAS', async () => {
    const v = fb.jugerFraicheur(soir, { maintenant: new Date('2026-12-07T06:20:00Z') });
    assert.equal(v.etat, 'perimee');
    assert.match(v.phrase, /au-delà des 6 h/);
  });
  await epreuve('la limite est réglable', async () => {
    const t = new Date('2026-12-07T06:20:00Z');
    assert.equal(fb.jugerFraicheur(soir, { maintenant: t, max: 24 }).etat, 'fraiche');
  });
  await epreuve('UN AGE INCONNU N\'EST PAS UN AGE DE ZERO', async () => {
    // Ne pas savoir quel age a une actualite est une raison de ne pas la
    // publier, pas de la publier.
    assert.equal(fb.ageEnHeures({ date: 'pas-une-date', moment: 'soir' }), null);
    assert.equal(fb.ageEnHeures({ date: '2026-12-06', moment: 'nuit' }), null);
    assert.equal(fb.ageEnHeures(null), null);
    assert.equal(fb.jugerFraicheur({}).etat, 'inconnu');
  });
  await epreuve('les trois heures d\'antenne sont 7h30, 12h30 et 19h30', async () => {
    assert.deepEqual(fb.HEURES_ANTENNE.matin, [7, 30]);
    assert.deepEqual(fb.HEURES_ANTENNE.midi, [12, 30]);
    assert.deepEqual(fb.HEURES_ANTENNE.soir, [19, 30]);
  });
  await epreuve('une édition à venir a un âge négatif, et n\'est pas périmée', async () => {
    const v = fb.jugerFraicheur(soir, { maintenant: new Date('2026-12-06T16:00:00Z') });
    assert.ok(v.age < 0);
    assert.equal(v.etat, 'fraiche');
  });
}

// --- L'ECHO DU TITRE EN TETE DU DESCRIPTIF (6 décembre) ----------------------
//
// Les textes ci-dessous sont fabriqués. Aucun ne doit pouvoir être pris pour
// un vrai descriptif de la chaîne.

await epreuve('le coeur du titre laisse tomber le « | nom »', async () => {
  assert.equal(fb.coeurDuTitre('SUJET D\'EPREUVE | NOM D\'EPREUVE'), 'SUJET D\'EPREUVE');
  assert.equal(fb.coeurDuTitre('SUJET SANS BARRE'), 'SUJET SANS BARRE');
  assert.equal(fb.coeurDuTitre(''), '');
});
await epreuve('les points de suspension NE terminent PAS une phrase', async () => {
  // « Foie haché… À table avec » : s'arrêter aux suspensions couperait la
  // moitié d'un écho et laisserait l'autre.
  assert.equal(fb.premierePhrase('UN D\'EPREUVE… DEUX D\'EPREUVE. TROIS.').trim(),
    'UN D\'EPREUVE… DEUX D\'EPREUVE.');
});
await epreuve('la phrase emporte son guillemet fermant', async () => {
  assert.equal(fb.premierePhrase('« CITATION D\'EPREUVE. » SUITE D\'EPREUVE.').trim(),
    '« CITATION D\'EPREUVE. »');
});
await epreuve('UN DESCRIPTIF QUI EST LE TITRE EST COUPE', async () => {
  const r = fb.sansEchoDuTitre('SUJET D\'EPREUVE NUMERO UN | NOM',
    'Sujet d\'epreuve numero un. SUITE QUI APPORTE AUTRE CHOSE.');
  assert.equal(r.coupe, true);
  assert.equal(r.texte, 'SUITE QUI APPORTE AUTRE CHOSE.');
});
await epreuve('l\'accent et la ponctuation ne font pas rater l\'echo', async () => {
  const r = fb.sansEchoDuTitre('ÉPREUVE : SUJET ACCENTUÉ, AVEC VIRGULE',
    'Epreuve - sujet accentue avec virgule ! RESTE D\'EPREUVE.');
  assert.equal(r.coupe, true);
});
await epreuve('UNE PHRASE QUI REPREND QUATRE MOTS ET AJOUTE N\'EST PAS COUPEE', async () => {
  // Répéter n'est pas redire. C'est le cas majoritaire du 6 décembre : huit
  // descriptifs sur onze commençaient par un écho, et seuls trois
  // n'ajoutaient rien. Couper les cinq autres aurait perdu du texte.
  const r = fb.sansEchoDuTitre('SUJET D\'EPREUVE : POURQUOI EN PARLE-T-ON ? | NOM',
    'Sujet d\'epreuve reste un fait d\'epreuve peu connu de tous. SUITE.');
  assert.equal(r.coupe, false);
});
await epreuve('une premiere phrase sans rapport est gardee', async () => {
  const r = fb.sansEchoDuTitre('SUJET D\'EPREUVE | NOM',
    '« CITATION D\'EPREUVE SANS AUCUN RAPPORT. » SUITE D\'EPREUVE.');
  assert.equal(r.coupe, false);
});
await epreuve('UN ECHO QUI EST TOUT LE TEXTE N\'EST PAS COUPE', async () => {
  // Mieux vaut une redite qu'une publication sans descriptif.
  const r = fb.sansEchoDuTitre('SUJET D\'EPREUVE NUMERO UN | NOM', 'Sujet d\'epreuve numero un.');
  assert.equal(r.coupe, false);
  assert.equal(r.texte, 'Sujet d\'epreuve numero un.');
});
await epreuve('une phrase trop courte n\'est jamais coupee', async () => {
  const r = fb.sansEchoDuTitre('OUI', 'Oui. RESTE D\'EPREUVE.');
  assert.equal(r.coupe, false);
});
await epreuve('sans titre ou sans descriptif, on ne touche a rien', async () => {
  assert.equal(fb.sansEchoDuTitre('', 'TEXTE D\'EPREUVE.').coupe, false);
  assert.equal(fb.sansEchoDuTitre('TITRE D\'EPREUVE', '').coupe, false);
  assert.equal(fb.sansEchoDuTitre(undefined, undefined).texte, '');
});
await epreuve('la coupe RETIENT ce qu\'elle a retire, pour qu\'on puisse le montrer', async () => {
  const r = fb.sansEchoDuTitre('SUJET D\'EPREUVE NUMERO UN | NOM',
    'Sujet d\'epreuve numero un. RESTE D\'EPREUVE.');
  assert.equal(r.phrase, 'Sujet d\'epreuve numero un.');
});
await epreuve('LA LEGENDE APPLIQUE LA COUPE', async () => {
  const v = {
    id: 'EPREUVE0001',
    title: 'SUJET D\'EPREUVE NUMERO UN | NOM D\'EPREUVE',
    description: 'Sujet d\'epreuve numero un. RESTE D\'EPREUVE QUI DOIT SURVIVRE.',
  };
  const t = fb.legende(v, { config });
  assert.ok(t.includes('RESTE D\'EPREUVE QUI DOIT SURVIVRE.'));
  // le titre reste UNE fois, en tête — pas deux
  assert.equal(t.split('SUJET D\'EPREUVE NUMERO UN').length - 1, 1);
});
await epreuve('la legende ne perd rien quand il n\'y a pas d\'echo', async () => {
  const v = {
    id: 'EPREUVE0002',
    title: 'SUJET D\'EPREUVE NUMERO DEUX | NOM',
    description: 'PREMIERE PHRASE D\'EPREUVE SANS RAPPORT. DEUXIEME PHRASE.',
  };
  const t = fb.legende(v, { config });
  assert.ok(t.includes('PREMIERE PHRASE D\'EPREUVE SANS RAPPORT.'));
  assert.ok(t.includes('DEUXIEME PHRASE.'));
});

// regardais la fin de la sortie au lieu de la lire. « 41 épreuve(s) » ne
// disait rien du nombre de réussites. Désormais la dernière ligne porte les
// deux chiffres, et le mot ECHEC quand il y a lieu.
// --- L'ADRESSE COMPLETE (8 decembre) ----------------------------------------
//
// Le journal des publications n'existe que pour pouvoir etre ouvert des mois
// plus tard, sans jeton. Or Meta a rendu « /reel/1158849966528304/ » pour la
// premiere video native du Flash : un chemin relatif n'ouvre rien.

await epreuve('LE CAS REEL : le chemin relatif du 8 decembre devient un vrai lien', async () => {
  assert.equal(fb.adresseComplete('/reel/1158849966528304/'),
    'https://www.facebook.com/reel/1158849966528304/');
});
await epreuve('une adresse DEJA complete n\'est pas touchee', async () => {
  const u = 'https://www.facebook.com/122103959811567682/posts/122105936019567682';
  assert.equal(fb.adresseComplete(u), u);
  assert.equal(fb.adresseComplete('http://exemple.invalid/x'), 'http://exemple.invalid/x');
});
await epreuve('un chemin sans barre de tete recoit la barre', async () => {
  assert.equal(fb.adresseComplete('reel/123/'), 'https://www.facebook.com/reel/123/');
});
await epreuve('une adresse sans schema (« // ») recoit https', async () => {
  assert.equal(fb.adresseComplete('//www.facebook.com/x'), 'https://www.facebook.com/x');
});
await epreuve('UN VIDE RESTE UN VIDE : on n\'invente pas de lien', async () => {
  assert.equal(fb.adresseComplete(''), '');
  assert.equal(fb.adresseComplete(null), '');
  assert.equal(fb.adresseComplete(undefined), '');
  assert.equal(fb.adresseComplete('   '), '');
});
await epreuve('UN AUTRE SCHEMA EST REFUSE, pas rafistole', async () => {
  // Mieux vaut aucune adresse qu'une fausse : le journal est une preuve.
  assert.equal(fb.adresseComplete('mailto:quelquun@exemple.invalid'), '');
  assert.equal(fb.adresseComplete('javascript:alert(1)'), '');
  assert.equal(fb.adresseComplete('ftp://exemple.invalid/x'), '');
});
await epreuve('les espaces autour sont retires', async () => {
  assert.equal(fb.adresseComplete('  /reel/9/  '), 'https://www.facebook.com/reel/9/');
});
await epreuve('l\'hote est exporte, pour qu\'on puisse le lire au lieu de le deviner', async () => {
  assert.equal(fb.HOTE, 'https://www.facebook.com');
});

// --- LA DECISION SUR LE DOUBLON (9 decembre) --------------------------------
//
// Deux defauts trouves en auditant les 6, 7 et 8 decembre : un refus correct
// sortait en echec, et le garde-fou s'ouvrait quand la Page ne repondait pas.

await epreuve('DEJA SUR LA PAGE N EST PAS UNE PANNE : rien a faire, et on ne crie pas', async () => {
  const d = fb.decisionDoublon({ deja: true });
  assert.equal(d.action, fb.RIEN_A_FAIRE);
  assert.equal(d.crier, false);
  assert.match(d.phrase, /Déjà sur la Page/);
});
await epreuve('absente de la Page : on publie', async () => {
  assert.equal(fb.decisionDoublon({ deja: false }).action, fb.PUBLIER);
});

await epreuve('SUPPRIMEE A LA MAIN : l automatique ne la remet jamais en ligne', async () => {
  const d = fb.decisionDoublon({ deja: false, auJournal: true });
  assert.equal(d.action, fb.RIEN_A_FAIRE);
  assert.equal(d.crier, false);
  assert.match(d.phrase, /supprimée/);
});
await epreuve('supprimee puis redemandee a la main : on publie', async () => {
  assert.equal(fb.decisionDoublon({ deja: false, auJournal: true, aLaMain: true }).action,
    fb.PUBLIER);
});

await epreuve('EN AUTOMATIQUE, PAGE MUETTE : ON S ABSTIENT, ET ON CRIE', async () => {
  // Le defaut du 8 decembre : le code publiait, en ecrivant « vous l'avez
  // demande explicitement » -- alors que le declenchement automatique met
  // PUBLIER=oui tout seul.
  const d = fb.decisionDoublon({ deja: null, aLaMain: false });
  assert.equal(d.action, fb.S_ABSTENIR);
  assert.equal(d.crier, true);
  assert.match(d.phrase, /pas a l'aveugle|pas à l'aveugle/);
});
await epreuve('A LA MAIN, page muette : on publie -- vous avez demande', async () => {
  const d = fb.decisionDoublon({ deja: null, aLaMain: true });
  assert.equal(d.action, fb.PUBLIER);
  assert.equal(d.crier, false);
});
await epreuve('LE JOURNAL EST UNE SECONDE SOURCE : page muette mais deja au journal', async () => {
  const d = fb.decisionDoublon({ deja: null, aLaMain: false, auJournal: true });
  assert.equal(d.action, fb.RIEN_A_FAIRE);
  assert.equal(d.crier, false);
  assert.match(d.phrase, /journal/);
});
await epreuve('le journal tranche AUSSI quand on est a la main', async () => {
  assert.equal(fb.decisionDoublon({ deja: null, aLaMain: true, auJournal: true }).action,
    fb.RIEN_A_FAIRE);
});

await epreuve('FORCER PASSE AVANT TOUT, et reste previsible', async () => {
  for (const cas of [{ deja: true }, { deja: null }, { deja: null, auJournal: true },
    { deja: false }, { deja: true, aLaMain: true }]) {
    assert.equal(fb.decisionDoublon({ ...cas, forcer: true }).action, fb.PUBLIER,
      `forcer devrait publier pour ${JSON.stringify(cas)}`);
  }
});

await epreuve('SANS AUCUN ARGUMENT, on s abstient -- jamais on ne publie par defaut', async () => {
  // La direction sure : ce qu'on ne sait pas ne doit pas faire publier.
  const d = fb.decisionDoublon();
  assert.equal(d.action, fb.S_ABSTENIR);
  assert.equal(d.crier, true);
});
await epreuve('ON NE CRIE QUE POUR L ABSTENTION', async () => {
  const cas = [
    { deja: true }, { deja: false }, { deja: null, auJournal: true },
    { deja: null, aLaMain: true }, { forcer: true },
  ];
  for (const c of cas) assert.equal(fb.decisionDoublon(c).crier, false, JSON.stringify(c));
  assert.equal(fb.decisionDoublon({ deja: null }).crier, true);
});
await epreuve('les trois actions sont distinctes, et chacune porte une phrase', async () => {
  const vues = new Set();
  for (const c of [{ deja: true }, { deja: false }, { deja: null }]) {
    const d = fb.decisionDoublon(c);
    vues.add(d.action);
    assert.ok(typeof d.phrase === 'string' && d.phrase.length > 20, 'phrase trop courte');
  }
  assert.equal(vues.size, 3);
});

if (rates > 0) {
  console.log(`\n  ECHEC : ${n} épreuve(s), ${rates} ratée(s).`);
} else {
  console.log(`\n  ${n} épreuve(s), 0 ratée(s).`);
}
