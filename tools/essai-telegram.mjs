// Épreuves du relais Telegram.
//
// N'appelle AUCUNE API, n'envoie rien, ne touche à aucun jeton : on donne des
// fiches et des réponses connues, et on vérifie que chacune tombe du bon côté.
import assert from 'node:assert/strict';
import * as T from '../src/telegram.mjs';

let n = 0; let rates = 0;
function ep(nom, f) {
  n += 1;
  try { f(); console.log(`  ok   ${nom}`); } catch (e) {
    rates += 1; console.log(`  RATE ${nom}\n       ${e.message}`); process.exitCode = 1;
  }
}

console.log('\nEPREUVES DU RELAIS TELEGRAM\n');

const SITE = 'https://www.tandemtv.net';
const R2 = 'https://pub-c4f0916694d64a50b659c0915f2549ee.r2.dev/flash';

const fiche = (o = {}) => ({
  slug: '2026-12-11-soir',
  date: '2026-12-11',
  moment: 'soir',
  relu: true,
  mots: 346,
  duree_s: 151,
  titres: ['Washington menace Israël de sanctions en 2027',
    'Eisenkot investi Premier ministre d’Israël',
    'Lieberman : priorités et réformes à la Défense',
    'Benjamin Netanyahou'],
  videos: { '16x9': `${R2}/flash-2026-12-11-soir-16x9.mp4` },
  ...o,
});

// --- l'adresse de la vidéo ---------------------------------------------------
ep('LA VERTICALE PASSE AVANT L\'HORIZONTALE (Michael, 24/12)', () => {
  const wa = `${R2}/flash-2026-12-11-soir-whatsapp.mp4?v=123`;
  const f = fiche();
  f.videos.whatsapp = wa;
  assert.equal(T.videoDe(f), wa);
  const c = T.corpsSendVideo({ destination: '@x', video: wa, legende: '' });
  assert.deepEqual([c.width, c.height], [720, 1280]);
});
ep('sans verticale, l\'horizontale part quand même', () => {
  assert.equal(T.videoDe(fiche()), `${R2}/flash-2026-12-11-soir-16x9.mp4`);
});
ep('UNE FICHE SANS VIDEO rend null, jamais une adresse inventée', () => {
  assert.equal(T.videoDe(fiche({ videos: {} })), null);
  assert.equal(T.videoDe(fiche({ videos: undefined })), null);
  assert.equal(T.videoDe({}), null);
});
ep('la 9x16 d\'origine, trop lourde, n\'est jamais prise', () => {
  assert.equal(T.videoDe(fiche({ videos: { '9x16': `${R2}/x.mp4` } })), null);
});
ep('ce qui n\'est pas une adresse http n\'est pas une vidéo', () => {
  assert.equal(T.videoDe(fiche({ videos: { '16x9': '/chemin/local.mp4' } })), null);
  assert.equal(T.videoDe(fiche({ videos: { '16x9': 42 } })), null);
});

// --- l'échappement -----------------------------------------------------------
ep('les trois caractères du mode HTML sont échappés', () => {
  assert.equal(T.echapper('a & b < c > d'), 'a &amp; b &lt; c &gt; d');
});
ep('les apostrophes et accents passent intacts', () => {
  assert.equal(T.echapper('L’édition d\'Israël'), 'L’édition d\'Israël');
});
ep('un titre contenant une fausse balise ne casse pas la légende', () => {
  const l = T.legende(fiche({ titres: ['<b>faux gras</b> et <script>'] }), { site: SITE });
  assert.ok(!l.texte.includes('<script>'), l.texte);
  assert.ok(l.texte.includes('&lt;script&gt;'), l.texte);
  // le vrai gras du titre, lui, reste
  assert.ok(l.texte.startsWith('<b>'), l.texte);
});

// --- la légende --------------------------------------------------------------
ep('la légende dit le MEME titre que la page', () => {
  const l = T.legende(fiche(), { site: SITE });
  assert.ok(l.texte.includes('vendredi 11 décembre · Flash de la soirée'), l.texte);
});
ep('les quatre sujets y sont, à puces', () => {
  const l = T.legende(fiche(), { site: SITE });
  assert.equal(l.sujets_gardes, 4);
  assert.equal((l.texte.match(/^• /gm) || []).length, 4);
});
ep('ni la durée ni le nombre de mots ne sont dits (Michael, 14/12)', () => {
  const l = T.legende(fiche(), { site: SITE });
  assert.ok(!l.texte.includes('346 mots'), l.texte);
  assert.ok(!l.texte.includes('2 min 31 s'), l.texte);
});
ep('le lien pointe vers l\'ANCRE de l\'édition, pas la page nue', () => {
  const l = T.legende(fiche(), { site: SITE });
  assert.ok(l.texte.includes(`${SITE}/flash-info/#e-2026-12-11-soir`), l.texte);
});
ep('une barre oblique en trop sur le site ne double pas dans le lien', () => {
  const l = T.legende(fiche(), { site: `${SITE}/` });
  assert.ok(l.texte.includes(`${SITE}/flash-info/`), l.texte);
  assert.ok(!l.texte.includes('.net//'), l.texte);
});
ep('UNE LEGENDE TROP LONGUE PERD DES SUJETS, elle n\'est pas coupée en plein mot', () => {
  const long = 'x'.repeat(400);
  const l = T.legende(fiche({ titres: [long, long, long, long] }), { site: SITE, max: 600 });
  assert.ok(l.texte.length <= 600, `${l.texte.length}`);
  assert.ok(l.sujets_gardes < 4, `${l.sujets_gardes}`);
  // ce qui reste est entier : aucun sujet tronqué
  for (const ligne of l.texte.split('\n').filter((x) => x.startsWith('• '))) {
    assert.equal(ligne, `• ${long}`);
  }
});
ep('même sans aucun sujet, le titre et le lien sont là', () => {
  const l = T.legende(fiche({ titres: [] }), { site: SITE });
  assert.equal(l.sujets_gardes, 0);
  assert.ok(l.texte.includes('Flash de la soirée'), l.texte);
  assert.ok(l.texte.includes('#e-2026-12-11-soir'), l.texte);
});
ep('la vraie édition du 11 décembre tient très largement dans la limite', () => {
  const l = T.legende(fiche(), { site: SITE });
  assert.ok(l.texte.length < T.LEGENDE_MAX, `${l.texte.length}`);
  assert.equal(l.sujets_gardes, l.sujets_total);
});

// --- la durée ----------------------------------------------------------------
ep('la durée se lit en minutes et secondes', () => {
  assert.equal(T.duree(151), '2 min 31 s');
  assert.equal(T.duree(60), '1 min 00 s');
  assert.equal(T.duree(45), '45 s');
});
ep('UNE DUREE ABSENTE NE DEVIENT PAS « 0 s »', () => {
  assert.equal(T.duree(0), '');
  assert.equal(T.duree(null), '');
  assert.equal(T.duree(undefined), '');
  assert.equal(T.duree('bonjour'), '');
});

// --- par quelle voie ---------------------------------------------------------
ep('une vidéo de 9 Mo part par son ADRESSE : rien ne transite', () => {
  assert.equal(T.voieDEnvoi(9 * 1024 * 1024), T.PAR_ADRESSE);
});
ep('à 20 Mo pile on passe encore par l\'adresse', () => {
  assert.equal(T.voieDEnvoi(T.PAR_ADRESSE_MAX), T.PAR_ADRESSE);
});
ep('AU-DELA DE 20 Mo l\'adresse ne suffit plus : on téléverse', () => {
  assert.equal(T.voieDEnvoi(T.PAR_ADRESSE_MAX + 1), T.PAR_TELEVERSEMENT);
  assert.equal(T.voieDEnvoi(49 * 1024 * 1024), T.PAR_TELEVERSEMENT);
});
ep('au-delà de 50 Mo Telegram n\'en veut pas, et on le dit', () => {
  assert.equal(T.voieDEnvoi(T.PAR_TELEVERSEMENT_MAX + 1), T.TROP_LOURDE);
});
ep('NE PAS SAVOIR LE POIDS N\'EST PAS « C\'EST PETIT »', () => {
  assert.equal(T.voieDEnvoi(null), T.POIDS_INCONNU);
  assert.equal(T.voieDEnvoi(0), T.POIDS_INCONNU);
  assert.equal(T.voieDEnvoi(undefined), T.POIDS_INCONNU);
  assert.equal(T.voieDEnvoi('gros'), T.POIDS_INCONNU);
});

// --- faut-il envoyer ? -------------------------------------------------------
ep('une édition fraîche, avec vidéo, jamais publiée : on envoie', () => {
  const v = T.faut_il_envoyer({ fiche: fiche(), fraicheur: 'fraiche', legende_longueur: 296 });
  assert.equal(v.envoyer, true);
  assert.equal(v.pourquoi, T.ENVOYER);
});
ep('DEJA PUBLIEE PASSE AVANT TOUT : jamais de doublon', () => {
  const v = T.faut_il_envoyer({
    fiche: fiche(), dejaPublie: true, fraicheur: 'fraiche', legende_longueur: 296,
  });
  assert.equal(v.envoyer, false);
  assert.equal(v.pourquoi, T.DEJA_PUBLIEE);
});
ep('déjà publiée l\'emporte même sur une fiche sans vidéo', () => {
  const v = T.faut_il_envoyer({ fiche: fiche({ videos: {} }), dejaPublie: true });
  assert.equal(v.pourquoi, T.DEJA_PUBLIEE);
});
ep('sans vidéo, on n\'envoie rien', () => {
  const v = T.faut_il_envoyer({ fiche: fiche({ videos: {} }), fraicheur: 'fraiche' });
  assert.equal(v.envoyer, false);
  assert.equal(v.pourquoi, T.SANS_VIDEO);
});
ep('UNE EDITION PERIMEE NE PART PAS', () => {
  const v = T.faut_il_envoyer({ fiche: fiche(), fraicheur: 'perimee' });
  assert.equal(v.envoyer, false);
  assert.equal(v.pourquoi, T.PERIMEE);
});
ep('UN AGE INDETERMINABLE NE PART PAS NON PLUS -- on ne devine pas', () => {
  const v = T.faut_il_envoyer({ fiche: fiche(), fraicheur: 'age-inconnu' });
  assert.equal(v.envoyer, false);
  assert.equal(v.pourquoi, T.AGE_INCONNU);
});
ep('une légende qui dépasse la limite bloque l\'envoi', () => {
  const v = T.faut_il_envoyer({
    fiche: fiche(), fraicheur: 'fraiche', legende_longueur: T.LEGENDE_MAX + 1,
  });
  assert.equal(v.envoyer, false);
  assert.equal(v.pourquoi, T.LEGENDE_TROP_LONGUE);
});
ep('une fiche vide ne passe pas', () => {
  assert.equal(T.faut_il_envoyer({ fiche: null }).envoyer, false);
  assert.equal(T.faut_il_envoyer({ fiche: {} }).envoyer, false);
});
ep('chaque refus a une phrase en français, et elle est différente', () => {
  const vus = new Set();
  for (const r of [T.ENVOYER, T.DEJA_PUBLIEE, T.SANS_VIDEO, T.PERIMEE,
    T.AGE_INCONNU, T.LEGENDE_TROP_LONGUE]) {
    const p = T.quoiDire(r, '2026-12-11-soir');
    assert.ok(p.length > 15, `${r} : « ${p} »`);
    assert.ok(p.includes('2026-12-11-soir'), p);
    vus.add(p);
  }
  assert.equal(vus.size, 6, 'les six phrases doivent être distinctes');
});

// --- le corps de la requête --------------------------------------------------
ep('le corps porte la destination, la vidéo, la légende et le mode HTML', () => {
  const c = T.corpsSendVideo({
    destination: '@tandem_tv', video: `${R2}/x.mp4`, legende: 'bonjour',
  });
  assert.equal(c.chat_id, '@tandem_tv');
  assert.equal(c.video, `${R2}/x.mp4`);
  assert.equal(c.caption, 'bonjour');
  assert.equal(c.parse_mode, 'HTML');
  assert.equal(c.supports_streaming, true);
});
ep('LE JETON N\'EST JAMAIS DANS LE CORPS', () => {
  const c = T.corpsSendVideo({
    destination: '@tandem_tv', video: `${R2}/x.mp4`, legende: 'bonjour',
  });
  const brut = JSON.stringify(c);
  assert.ok(!/\d{6,}:[A-Za-z0-9_-]{30,}/.test(brut), brut);
  assert.ok(!Object.keys(c).some((k) => /token|jeton/i.test(k)), brut);
});

// --- ce que Telegram répond --------------------------------------------------
ep('une réponse ok avec un message_id vaut publié', () => {
  const v = T.jugerReponse({ http: 200, corps: JSON.stringify({ ok: true, result: { message_id: 412 } }) });
  assert.equal(v.ok, true);
  assert.equal(v.id, '412');
});
ep('UNE REPONSE 200 ILLISIBLE N\'EST PAS UN SUCCES', () => {
  assert.equal(T.jugerReponse({ http: 200, corps: 'ceci n est pas du json' }).ok, false);
  assert.equal(T.jugerReponse({ http: 200, corps: '' }).ok, false);
  assert.equal(T.jugerReponse({}).ok, false);
});
ep('un ok:true sans message_id n\'est pas une publication', () => {
  const v = T.jugerReponse({ http: 200, corps: JSON.stringify({ ok: true, result: {} }) });
  assert.equal(v.ok, false);
  assert.match(v.detail, /identifiant/);
});
ep('un refus de Telegram est repris mot pour mot', () => {
  const v = T.jugerReponse({
    http: 400,
    corps: JSON.stringify({ ok: false, description: 'Bad Request: chat not found' }),
  });
  assert.equal(v.ok, false);
  assert.match(v.detail, /chat not found/);
});
ep('un corps déjà décodé est accepté tel quel', () => {
  const v = T.jugerReponse({ http: 200, corps: { ok: true, result: { message_id: 7 } } });
  assert.equal(v.ok, true);
  assert.equal(v.id, '7');
});

// --- l'adresse publique du message -------------------------------------------
ep('un groupe public donne une adresse lisible par tous', () => {
  assert.equal(T.adresseDuMessage('@tandem_tv', '412'), 'https://t.me/tandem_tv/412');
});
ep('UN GROUPE PRIVE N\'A PAS D\'ADRESSE PUBLIQUE : on n\'en invente pas', () => {
  assert.equal(T.adresseDuMessage('-1001348773737', '412'), '');
  assert.equal(T.adresseDuMessage('@tandem_tv', ''), '');
});

// --- l'envoi du fichier lui-même ----------------------------------------------
ep('au-delà de 20 Mo, le formulaire porte le fichier, ses dimensions et la légende', () => {
  const f = T.formulaireSendVideo(T.corpsSendVideo({
    destination: '@tandem_tv', video: `${R2}/flash-2026-12-22-soir-9x16.mp4`, legende: 'bonjour',
  }), new Uint8Array([1, 2, 3]));
  assert.equal(f.get('chat_id'), '@tandem_tv');
  assert.equal(f.get('caption'), 'bonjour');
  assert.equal(f.get('parse_mode'), 'HTML');
  assert.equal(f.get('width'), '1080');
  assert.equal(f.get('height'), '1920');
  assert.equal(f.get('video').size, 3);
  assert.equal(f.get('video').type, 'video/mp4');
});

// --- la reprise quand Telegram est injoignable --------------------------------
const panne = (...causes) => Object.assign(new TypeError('fetch failed'), {
  cause: causes.length > 1 ? Object.assign(new AggregateError(causes), { code: causes[0].code }) : causes[0],
});
const connexion = (code) => Object.assign(new Error(code), { code, syscall: 'connect' });
const BON = { http: 200, corps: { ok: true, result: { message_id: 7 } } };
/** Joue une suite de réponses ; rend le verdict, les essais et les attentes. */
async function jouer(suite) {
  let essais = 0;
  const attentes = [];
  const v = await T.envoyerAvecReprise({
    poster: async () => {
      const r = suite[Math.min(essais, suite.length - 1)];
      essais += 1;
      if (r instanceof Error) throw r;
      return r;
    },
    attendre: async (ms) => { attentes.push(ms); },
  });
  return { v, essais, attentes };
}
const lente = panne(connexion('ETIMEDOUT'), connexion('ENETUNREACH'));
const reprise = await jouer([lente, BON]);
const rompue = await jouer([panne(Object.assign(new Error('x'), { code: 'UND_ERR_SOCKET' })), BON]);
const lue = await jouer([panne(Object.assign(new Error('x'), { code: 'ETIMEDOUT', syscall: 'read' })), BON]);
const refus = await jouer([{ http: 400, corps: { ok: false, description: 'non' } }, BON]);
const morte = await jouer([lente]);

ep('une connexion jamais ouverte est reprise au bout de 5 s', () => {
  assert.equal(reprise.v.ok, true);
  assert.equal(reprise.v.id, '7');
  assert.equal(reprise.essais, 2);
  assert.deepEqual(reprise.attentes, [5000]);
  assert.match(reprise.v.detail, /essai 2/);
});
ep('UNE CONNEXION COUPEE APRES L\'ENVOI N\'EST JAMAIS REPRISE : risque de doublon', () => {
  for (const c of [rompue, lue]) {
    assert.equal(c.v.ok, false);
    assert.equal(c.essais, 1);
  }
});
ep('un refus de Telegram n\'est pas repris', () => {
  assert.equal(refus.v.ok, false);
  assert.equal(refus.essais, 1);
});
ep('une panne durable s\'arrête, et dit pourquoi', () => {
  assert.equal(morte.v.ok, false);
  assert.equal(morte.essais, T.REPRISES.length + 1);
  assert.match(morte.v.detail, /ETIMEDOUT, ENETUNREACH/);
});
ep('sans cause connue, on ne conclut pas que rien n\'est parti', () => {
  assert.equal(T.jamaisPartie(new TypeError('fetch failed')), false);
});

if (rates) console.log(`ECHEC : ${n} épreuve(s), ${rates} ratée(s).`);
else console.log(`  ${n} épreuve(s), ${rates} ratée(s).`);
