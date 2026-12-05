// -----------------------------------------------------------------------------
// Essai de publication sur la Page Facebook, déclenché à la main.
//
// POURQUOI CET OUTIL EXISTE. On ne découvre pas un réglage qui cloche au
// moment où la chaîne automatique part toute seule. Ce script emprunte
// exactement le même chemin — même texte, même lien, même API — mais quand on
// le décide, et en s'arrêtant avant d'envoyer tant qu'on ne lui dit pas le
// contraire.
//
// DEUX MODES, ET LE PRUDENT EST CELUI PAR DEFAUT :
//
//   PUBLIER absent ou différent de « oui » : affiche ce qui serait publié et
//   n'envoie RIEN. C'est un essai à blanc.
//
//   PUBLIER=oui : publie réellement. Une publication Facebook est publique dès
//   la seconde où elle paraît.
//
// Variables : FACEBOOK_PAGE_TOKEN, FACEBOOK_PAGE_ID, YOUTUBE_API_KEY
// (obligatoires), VIDEO_ID et PUBLIER (facultatifs), FORCER=oui pour passer
// outre le garde-fou du doublon.
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as yt from '../src/youtube.mjs';
import * as fb from '../src/facebook.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const token = process.env.FACEBOOK_PAGE_TOKEN;
const pageId = process.env.FACEBOOK_PAGE_ID;
const cle = process.env.YOUTUBE_API_KEY;
const publier = String(process.env.PUBLIER || '').trim().toLowerCase() === 'oui';
const forcer = String(process.env.FORCER || '').trim().toLowerCase() === 'oui';

if (!token) { console.error('ECHEC : FACEBOOK_PAGE_TOKEN absent.'); process.exit(1); }
if (!pageId) { console.error('ECHEC : FACEBOOK_PAGE_ID absent.'); process.exit(1); }
if (!cle) { console.error('ECHEC : YOUTUBE_API_KEY absent.'); process.exit(1); }

const config = JSON.parse(await fs.readFile(path.join(ROOT, 'site.config.json'), 'utf8'));
yt.setApiKey(cle);

// --- 1. LE JETON VIT-IL ENCORE ? ---------------------------------------------
// On le demande AVANT de fabriquer quoi que ce soit. Un jeton qui n'expire pas
// peut tout de même être révoqué, et la seule preuve qu'il marche est une
// réponse de Meta.
const qui = await fb.identite({ token, pageId });
if (!qui.ok) {
  console.error(`ECHEC : la Page ne répond pas. ${qui.erreur}`);
  process.exit(1);
}
console.log('');
console.log(`Page    : ${qui.page.name} [${qui.page.id}]`);
console.log(`          ${qui.page.is_published ? 'publiée' : 'NON publiée'}, `
  + `${qui.page.fan_count ?? '?'} abonné(s), ${qui.page.category || 'sans catégorie'}`);

// --- 2. QUELLE VIDEO ? --------------------------------------------------------
let videoId = String(process.env.VIDEO_ID || '').trim();
const dansUrl = videoId.match(/(?:v=|youtu\.be\/|shorts\/)([\w-]{11})/);
if (dansUrl) videoId = dansUrl[1];

if (!videoId) {
  const chaine = await yt.fetchChannel(config.channelId, config.channelHandle);
  const ids = await yt.fetchPlaylistVideoIds(chaine.uploadsPlaylistId);
  videoId = ids[0];
  console.log(`Vidéo   : aucune précisée, on prend la plus récente (${videoId}).`);
}

const [video] = await yt.fetchVideos([videoId]);
if (!video) { console.error(`ECHEC : vidéo ${videoId} introuvable.`); process.exit(1); }

// --- 3. EST-ELLE DEJA SUR LA PAGE ? ------------------------------------------
// TROIS ETATS, PAS DEUX. « Je n'ai pas pu regarder » n'est pas « elle n'y est
// pas » : c'est la faute que cette chaîne a déjà commise ailleurs cette
// semaine, et elle se paie en doublons publics.
const lues = await fb.recentes({ token, pageId, limite: 25 });
const deja = lues.ok ? fb.dejaPublie(lues.publications, video) : null;
if (deja === true) {
  console.log('Doublon : cette vidéo est DEJA sur la Page (empreinte youtu.be trouvée).');
} else if (deja === false) {
  console.log(`Doublon : non — rien de cette vidéo dans les ${lues.publications.length} dernières publications.`);
} else {
  console.log(`Doublon : INDETERMINE — je n'ai pas pu relire la Page${lues.ok ? '' : ` (${lues.erreur})`}.`);
}

// --- 4. LE DESCRIPTIF YOUTUBE, BRUT ET COUPE ---------------------------------
// ON MONTRE LES DEUX. Un texte tronque sans qu'on voie l'original ni la
// raison de la coupe, c'est une decision prise a votre place.
const brut = String(video.description || '');
const coupe = fb.extraitDescriptif(brut, {
  max: Number(config.facebook?.descriptifMax) > 0 ? Number(config.facebook.descriptifMax) : 600,
});
console.log('');
console.log(`Descriptif YouTube : ${brut.length} caractere(s), `
  + `${brut ? brut.split('\n').length : 0} ligne(s)`);
if (brut) {
  console.log('   --- tel qu\'il est sur YouTube, 12 premieres lignes ---');
  for (const l of brut.split('\n').slice(0, 12)) console.log(`   | ${l.slice(0, 110)}`);
  const reste = brut.split('\n').length - 12;
  if (reste > 0) console.log(`   | ... (${reste} ligne(s) de plus)`);
}
console.log(`   --- ce qui sera repris : ${coupe.raison} ---`);
if (coupe.texte) {
  for (const l of coupe.texte.split('\n')) console.log(`   > ${l}`);
} else {
  console.log('   > (rien — la publication n\'en portera pas)');
}

// --- 5. CE QUI SERAIT PUBLIE --------------------------------------------------
const message = fb.legende(video, { config });
const lien = fb.lienDe(video);

console.log('');
console.log('--- Publication envisagée ---------------------------------------');
console.log(`Titre   : ${video.title}`);
console.log(`Lien    : ${lien}`);
console.log('Texte   :');
console.log(message);
console.log('-----------------------------------------------------------------');
console.log('');

if (!publier) {
  console.log('Essai à blanc : RIEN n\'a été envoyé à Facebook.');
  console.log('Pour publier réellement, relancer avec PUBLIER=oui.');
  process.exit(0);
}

// --- 6. PUBLICATION REELLE ----------------------------------------------------
if (deja === true && !forcer) {
  console.error('ARRET : déjà publiée. Relancer avec FORCER=oui pour passer outre.');
  process.exit(1);
}
if (deja === null) {
  console.log('AVERTISSEMENT : le garde-fou du doublon n\'a pas pu se prononcer.');
  console.log('On publie parce que vous l\'avez demandé explicitement.');
}

const resultat = await fb.publierLien({ token, pageId, message, link: lien });
if (!resultat.ok) {
  console.error(`ECHEC : ${resultat.erreur}`);
  process.exit(1);
}

// UN IDENTIFIANT RENDU N'EST PAS UNE PUBLICATION VISIBLE. On relit.
const relu = await fb.relire({ token, postId: resultat.id });
if (!relu.ok) {
  console.error(`PUBLIE (${resultat.id}) mais IMPOSSIBLE A RELIRE : ${relu.erreur}`);
  console.error('Allez voir la Page : c\'est le seul juge.');
  process.exit(1);
}
// RELIRE N'EST PAS RECONNAITRE. Mon faux réseau a rendu un autre objet et
// l'outil a quand même écrit « SUCCES ». Une réponse qui arrive n'est une
// preuve que si elle parle de LA MEME publication.
if (String(relu.publication?.id) !== String(resultat.id)) {
  console.error(`PUBLIE (${resultat.id}) mais la relecture a rendu un AUTRE objet `
    + `(${relu.publication?.id}). Je ne confirme rien.`);
  console.error('Allez voir la Page : c\'est le seul juge.');
  process.exit(1);
}
console.log(`SUCCES : publication ${relu.publication.id}`);
console.log(`         ${relu.publication.permalink_url || '(sans adresse rendue)'}`);
console.log(`         créée le ${relu.publication.created_time || '?'}`);
