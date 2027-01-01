// -----------------------------------------------------------------------------
// Un extrait d'interview en Reel sur la Page Facebook, puis l'émission entière
// en premier commentaire.
//
// Décidé par Michael le 22 décembre 2026 : six extraits par semaine pendant
// quatre semaines. La liste et l'interrupteur sont dans data/facebook-reels.json,
// les décisions dans src/facebook-reels.mjs.
//
//   PUBLIER absent ou différent de « oui » : montre tout, n'envoie rien.
//   PUBLIER=oui : publie, si le jour, l'heure et le journal le permettent.
//   A_LA_MAIN=oui : ignore l'interrupteur et l'heure, jamais les doublons.
//   Une émission récente passe avant la liste : voir nouveautes().
//   EXTRAIT=TTV0000xxxx : cet extrait-là plutôt que le suivant de la liste.
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as fb from '../src/facebook.mjs';
import * as reels from '../src/facebook-reels.mjs';
import * as jrn from '../src/journal.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = (n) => String(process.env[n] || '').trim();
const token = env('FACEBOOK_PAGE_TOKEN');
const pageId = env('FACEBOOK_PAGE_ID');
const publier = env('PUBLIER').toLowerCase() === 'oui';
const aLaMain = env('A_LA_MAIN').toLowerCase() === 'oui';

const reglages = JSON.parse(await fs.readFile(path.join(ROOT, 'data/facebook-reels.json'), 'utf8'));
const mal = reels.defauts(reglages.extraits);
if (mal.length) { console.error(`ECHEC : liste à corriger.\n  ${mal.join('\n  ')}`); process.exit(1); }

const lignes = await jrn.lire(ROOT);

if (publier && !aLaMain) {
  const m = reels.moment(reglages);
  if (!m.oui) { console.log(`Rien à publier : ${m.pourquoi}.`); process.exit(0); }
}
if (publier) {
  const frein = reels.freinDuJour(lignes);
  if (frein) { console.log(`Rien à publier : ${frein}.`); process.exit(0); }
}

// LES NOUVEAUTES D'ABORD (Michael, 22/12/2026), puis le stock. Si GitHub ou le
// site ne répond pas, le stock suffit : jamais un jour vide pour cela.
async function lireNouveautes() {
  const lire = async (url, entetes = {}) => {
    const r = await fetch(url, { headers: entetes, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`HTTP ${r.status} sur ${url}`);
    return r.json();
  };
  const gh = env('GITHUB_TOKEN') ? { authorization: `Bearer ${env('GITHUB_TOKEN')}` } : {};
  const depot = 'https://api.github.com/repos/mikeloup/mikeloup.github.io/releases';
  try {
    const { id } = await lire(`${depot}/tags/reels`, gh);
    const fichiers = [];
    for (let page = 1; page <= 10; page += 1) {
      const lot = await lire(`${depot}/${id}/assets?per_page=100&page=${page}`, gh);
      fichiers.push(...lot);
      if (lot.length < 100) break;
    }
    const catalogue = await lire('https://www.tandemtv.net/search.json');
    return reels.nouveautes({ fichiers, catalogue, reglages });
  } catch (e) {
    console.log(`::warning title=Nouveautés illisibles::${e.message}. On prend dans le stock.`);
    return [];
  }
}
const nouvelles = await lireNouveautes();
console.log(`Nouveautés  : ${nouvelles.map((e) => `${e.id} (${e.titre})`).join(' ; ') || 'aucune'}`);
const file = [...nouvelles, ...reglages.extraits];

const voulu = env('EXTRAIT');
const extrait = voulu
  ? file.find((e) => e.id === voulu)
  : reels.prochain(file, lignes);
if (!extrait) {
  if (voulu) { console.error(`ECHEC : ${voulu} n'est pas dans la liste.`); process.exit(1); }
  console.log('Rien à publier : toute la liste est passée.');
  if (publier) console.log('::warning title=Extraits Facebook épuisés::Ajouter des extraits dans data/facebook-reels.json');
  process.exit(0);
}

const adresse = reels.adresseFichier(extrait);
const texte = reels.legende(extrait);
console.log(`Extrait     : ${extrait.id}\nFichier     : ${adresse}\n`);
console.log(`--- Texte ---\n${texte}\n--- Premier commentaire ---\n${reels.commentaire(extrait)}\n-------------\n`);

// github.com sert les fichiers d'une release en « application/octet-stream » :
// on vérifie donc la présence et la taille, pas le type.
let fichier;
try { fichier = await fetch(adresse, { method: 'HEAD', redirect: 'follow' }); } catch (e) { fichier = { ok: false, status: e.message }; }
const mo = Number(fichier.headers?.get('content-length') || 0) / 1048576;
if (!fichier.ok || mo < 1) {
  console.error(`ECHEC : le fichier n'est pas servi (HTTP ${fichier.status}, ${mo.toFixed(1)} Mo).`);
  process.exit(1);
}
console.log(`Fichier servi, ${mo.toFixed(1)} Mo.`);

if (!publier) { console.log('Essai à blanc : RIEN n\'a été envoyé à Facebook.'); process.exit(0); }
if (!token || !pageId) { console.error('ECHEC : jeton ou identifiant de Page absent.'); process.exit(1); }

const noter = async (etat, plus) => {
  const r = await jrn.inscrire(ROOT, { canal: reels.CANAL, type: reels.TYPE, quoi: extrait.id, etat, ...plus });
  if (!r.ok) console.log(`::warning::journal non écrit : ${r.erreur}`);
};

// LE JOURNAL PEUT MENTIR PAR OMISSION, si son envoi a échoué : la Page tranche.
const lues = await fb.videosRecentes({ token, pageId, limite: 50 });
const deja = lues.ok ? reels.dejaSurLaPage(lues.publications, extrait) : null;
if (deja === null) {
  console.log(`::error title=Extrait non publié::La Page ne répond pas (${lues.erreur}). On réessaiera.`);
  process.exit(0);
}
if (deja) {
  console.log('Déjà sur la Page, absent du journal : on l\'y inscrit, sans republier.');
  await noter(jrn.PUBLIE, { detail: `${extrait.titre} (retrouvé sur la Page)` });
  process.exit(0);
}

// VRAIS REELS (1/01/2027, en essai) : FORMAT=reel passe par l'API Reels de
// Meta ; sans lui, rien ne change (video ordinaire, comme avant).
// Condition de Michael (1/01/2027) : seul un fichier VERTICAL part en Reel.
// Une video horizontale reste une video ordinaire, jamais recadree ici.
function dimensions(url) {
  try {
    const out = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0',
      '-show_entries', 'stream=width,height', '-of', 'csv=p=0', url], { timeout: 60000 }).toString().trim();
    const [l, h] = out.split(',').map(Number);
    return l > 0 && h > 0 ? { l, h } : null;
  } catch { return null; }
}
const dim = env('FORMAT').toLowerCase() === 'reel' ? dimensions(adresse) : null;
const vertical = !!dim && dim.h / dim.l > 1.7;
if (env('FORMAT').toLowerCase() === 'reel') {
  console.log(`Dimensions  : ${dim ? `${dim.l}x${dim.h}` : 'illisibles'}${vertical ? '' : ' : pas en Reel'}`);
}
const enReel = env('FORMAT').toLowerCase() === 'reel' && vertical;
console.log(`Format      : ${enReel ? 'Reel Facebook (API Reels)' : 'video ordinaire (/videos)'}`);
const enVideo = () => fb.publierVideo({ token, pageId, fileUrl: adresse, title: extrait.titre, description: texte });
let envoi = enReel
  ? await fb.publierReelFacebook({ token, pageId, fileUrl: adresse, description: texte })
  : await enVideo();
// Refus AVANT la publication (start ou envoi : rien n'est en ligne, par exemple
// un extrait de plus de 90 s) : on publie en video ordinaire, comme avant.
// Refus au « finish » : on ne sait pas, on ne retente pas (doublon possible).
if (enReel && !envoi.ok && (envoi.etape === 'start' || envoi.etape === 'envoi')) {
  console.log(`::warning title=Reel refusé, envoi en vidéo::${envoi.erreur}`);
  envoi = await enVideo();
}
if (!envoi.ok) {
  // SANS CODE META, ON NE SAIT PAS : la coupure a pu arriver après l'envoi.
  // On ne retentera pas cet extrait tout seul.
  const etat = envoi.code ? jrn.ECHOUE : jrn.INDETERMINE;
  await noter(etat, { detail: envoi.erreur });
  console.log(`::error title=Extrait non publié sur Facebook::${extrait.id} : ${envoi.erreur}`);
  process.exit(1);
}

const relu = await fb.relireVideo({ token, videoId: envoi.id });
await noter(jrn.PUBLIE, {
  id: envoi.id,
  adresse: fb.adresseComplete(relu.video?.permalink_url || `/reel/${envoi.id}/`),
  detail: extrait.titre,
});
console.log(`PUBLIE : ${envoi.id}`);

// Meta prépare la vidéo pendant quelques instants, et refuse parfois un
// commentaire tant qu'elle n'est pas prête.
let com;
for (let essai = 1; essai <= 6; essai += 1) {
  await new Promise((r) => { setTimeout(r, 20000); });
  com = await reels.commenter({ token, objetId: envoi.id, message: reels.commentaire(extrait) });
  if (com.ok) break;
  console.log(`  commentaire refusé (${essai}/6) : ${com.erreur}`);
}
if (com.ok) console.log(`Premier commentaire : ${com.id}`);
else console.log(`::error title=Premier commentaire absent::L'extrait ${envoi.id} est en ligne sans le lien de l'émission.`);
