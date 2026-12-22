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
//   EXTRAIT=TTV0000xxxx : cet extrait-là plutôt que le suivant de la liste.
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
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

const voulu = env('EXTRAIT');
const extrait = voulu
  ? reglages.extraits.find((e) => e.id === voulu)
  : reels.prochain(reglages.extraits, lignes);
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

const envoi = await fb.publierVideo({
  token, pageId, fileUrl: adresse, title: extrait.titre, description: texte,
});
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
