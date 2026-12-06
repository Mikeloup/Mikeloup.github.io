// -----------------------------------------------------------------------------
// Le Flash Info sur la Page Facebook, déclenché à la main.
//
// C'EST POUR LUI QUE LA PAGE EXISTE. Michael, le 5 décembre : « cette page a
// ete creee pour les flashs infos sur facebook faut pas oublier ». Les vidéos
// YouTube viennent en plus.
//
// VIDEO NATIVE, PAS UN LIEN. Meta va chercher le fichier lui-même sur R2 :
// rien ne transite par la machine qui lance ceci. Une vidéo native se lit dans
// le fil, un lien demande un clic.
//
// DEUX MODES, ET LE PRUDENT EST CELUI PAR DEFAUT :
//   PUBLIER absent ou différent de « oui » : montre tout, n'envoie rien.
//   PUBLIER=oui : publie réellement, et c'est public à la seconde.
//
// Variables : FACEBOOK_PAGE_TOKEN, FACEBOOK_PAGE_ID (obligatoires),
// EDITION (slug, ex. 2026-12-05-soir ; à défaut la plus récente),
// PUBLIER, FORCER=oui pour passer outre le garde-fou du doublon.
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as fb from '../src/facebook.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOSSIER = path.join(ROOT, 'data', 'flash');

const token = process.env.FACEBOOK_PAGE_TOKEN;
const pageId = process.env.FACEBOOK_PAGE_ID;
const publier = String(process.env.PUBLIER || '').trim().toLowerCase() === 'oui';
const forcer = String(process.env.FORCER || '').trim().toLowerCase() === 'oui';
const voulue = String(process.env.EDITION || '').trim();

if (!token) { console.error('ECHEC : FACEBOOK_PAGE_TOKEN absent.'); process.exit(1); }
if (!pageId) { console.error('ECHEC : FACEBOOK_PAGE_ID absent.'); process.exit(1); }

const config = JSON.parse(await fs.readFile(path.join(ROOT, 'site.config.json'), 'utf8'));

// --- 1. QUELLE EDITION ? ------------------------------------------------------
let fichiers;
try {
  fichiers = (await fs.readdir(DOSSIER)).filter((n) => n.endsWith('.json')).sort();
} catch (e) {
  console.error(`ECHEC : le dossier des éditions est illisible (${e.message}).`);
  process.exit(1);
}
if (!fichiers.length) { console.error('ECHEC : aucune édition dans data/flash/.'); process.exit(1); }

// CE QUE L'AUTOMATIQUE EXIGE, ET QUE LA MAIN N'EXIGEAIT PAS.
//
// A la main, prendre « la plus recente » est commode. En automatique c'est
// dangereux : si l'edition du soir manque, « la plus recente » serait celle
// de midi, et la chaine publierait le mauvais flash en croyant bien faire.
// Un repli silencieux est un piege.
//
// MOMENT et JOUR fabriquent donc le slug ATTENDU, et rien d'autre ne passe.
const moment = String(process.env.MOMENT || '').trim().toLowerCase();
const jour = String(process.env.JOUR || '').trim();
let exige = '';
if (moment) {
  if (!['matin', 'midi', 'soir'].includes(moment)) {
    console.error(`ECHEC : MOMENT « ${moment} » inconnu.`);
    process.exit(1);
  }
  // Le jour par defaut est celui d'Israel, pas celui du serveur : une chaine
  // qui tourne a 18h15 UTC est deja le lendemain nulle part, mais autant que
  // la date vienne du bon fuseau.
  const d = jour || new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  exige = `${d}-${moment}`;
}

const nom = exige ? `${exige}.json` : (voulue ? `${voulue}.json` : fichiers[fichiers.length - 1]);
if (exige && !fichiers.includes(nom)) {
  // CE N'EST PAS UN ECHEC : l'edition n'est pas encore deposee. Le passage
  // suivant la trouvera. On le dit clairement plutot que de publier autre
  // chose.
  console.log('');
  console.log(`Edition attendue « ${exige} » : pas encore deposee.`);
  console.log('RIEN N\'A ETE PUBLIE, et c\'est voulu. Le passage suivant reessaiera.');
  process.exit(0);
}
if (!fichiers.includes(nom)) {
  console.error(`ECHEC : édition « ${voulue} » introuvable.`);
  console.error(`   Les cinq dernières : ${fichiers.slice(-5).map((f) => f.replace(/\.json$/, '')).join(', ')}`);
  process.exit(1);
}
const edition = JSON.parse(await fs.readFile(path.join(DOSSIER, nom), 'utf8'));

// LE SLUG DOIT ETRE LISIBLE. Sans lui, pas de titre, donc pas d'empreinte,
// donc pas de garde-fou contre le doublon : on s'arrête plutôt que publier
// quelque chose qu'on ne saura pas reconnaître demain.
if (!fb.lireSlug(edition.slug)) {
  console.error(`ECHEC : slug illisible « ${edition.slug} ». On n'invente pas de date.`);
  process.exit(1);
}

console.log('');
const pourquoi = exige ? `exigée par MOMENT=${moment}`
  : (voulue ? 'choisie à la main' : 'la plus récente');
console.log(`Édition : ${edition.slug}   (${fichiers.length} connues, ${pourquoi})`);
const releve = edition.relu === true ? 'relu avant diffusion'
  : (edition.relu === false ? 'diffusé sans relecture' : 'pas encore passé à l\'antenne');
console.log(`          ${releve} · ${edition.mots ?? '?'} mots · ${edition.duree_s ?? '?'} s`);
// ON NE FILTRE PAS SUR « relu ». Décision de Michael, 3 décembre : les
// éditions non relues sont passées à l'antenne, elles ont droit de cité.

// --- 2. LA PAGE REPOND-ELLE ? -------------------------------------------------
const qui = await fb.identite({ token, pageId });
if (!qui.ok) { console.error(`ECHEC : la Page ne répond pas. ${qui.erreur}`); process.exit(1); }
console.log(`Page    : ${qui.page.name} [${qui.page.id}] — `
  + `${qui.page.is_published ? 'publiée' : 'NON publiée'}, ${qui.page.fan_count ?? '?'} abonné(s)`);

// --- 3. LE FICHIER EST-IL VRAIMENT SERVI ? ------------------------------------
const adresse = fb.videoDe(edition);
if (!adresse) {
  console.error('ECHEC : cette édition n\'a pas de vidéo 16/9.');
  process.exit(1);
}
const fichier = await fb.verifierAdresse(adresse);
console.log('');
console.log(`Vidéo   : ${adresse}`);
if (fichier.ok) {
  const mo = fichier.taille ? `${(fichier.taille / 1048576).toFixed(1)} Mo` : 'taille inconnue';
  console.log(`          servie — HTTP ${fichier.http}, ${fichier.type}, ${mo}`);
} else {
  console.error(`          NON SERVIE : ${fichier.erreur}`);
  console.error('ECHEC : on ne demande pas à Meta d\'aller chercher un fichier absent.');
  process.exit(1);
}

// --- 4. DEJA PUBLIEE ? TROIS ETATS ------------------------------------------
const lues = await fb.videosRecentes({ token, pageId, limite: 25 });
const deja = lues.ok ? fb.flashDejaPublie(lues.publications, edition) : null;
if (deja === true) {
  console.log('Doublon : cette édition est DEJA sur la Page.');
} else if (deja === false) {
  console.log(`Doublon : non — rien d'elle dans les ${lues.publications.length} dernières vidéos.`);
} else {
  console.log(`Doublon : INDETERMINE — je n'ai pas pu relire la Page${lues.ok ? '' : ` (${lues.erreur})`}.`);
}

// --- 5. CE QUI SERAIT PUBLIE --------------------------------------------------
const titre = fb.titreFlash(edition);
const texte = fb.legendeFlash(edition, { config });
console.log('');
console.log('--- Publication envisagée ---------------------------------------');
console.log(`Titre   : ${titre}`);
console.log('Texte   :');
console.log(texte);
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

const resultat = await fb.publierVideo({
  token, pageId, fileUrl: adresse, title: titre, description: texte,
});
if (!resultat.ok) {
  console.error(`ECHEC : ${resultat.erreur}`);
  if (resultat.code) console.error(`        code Meta ${resultat.code}`);
  console.error('');
  console.error('Si Meta parle d\'autorisation, c\'est probablement « publish_video »,');
  console.error('qui n\'est PAS proposée par le cas d\'utilisation « Tout gérer sur');
  console.error('votre Page ». Recopiez la phrase exacte ci-dessus : c\'est elle qui');
  console.error('dira quoi faire, et non une supposition.');
  process.exit(1);
}

// UN IDENTIFIANT RENDU N'EST PAS UNE VIDEO EN LIGNE. On relit, et on exige
// que la relecture porte LE MEME identifiant.
const relu = await fb.relireVideo({ token, videoId: resultat.id });
if (!relu.ok) {
  console.error(`PUBLIEE (${resultat.id}) mais IMPOSSIBLE A RELIRE : ${relu.erreur}`);
  console.error('Allez voir la Page : c\'est le seul juge.');
  process.exit(1);
}
if (String(relu.video?.id) !== String(resultat.id)) {
  console.error(`PUBLIEE (${resultat.id}) mais la relecture a rendu un AUTRE objet `
    + `(${relu.video?.id}). Je ne confirme rien.`);
  process.exit(1);
}
console.log(`SUCCES : vidéo ${relu.video.id}`);
console.log(`         ${relu.video.permalink_url || '(sans adresse rendue)'}`);
console.log(`         créée le ${relu.video.created_time || '?'}`);
if (relu.video.status) {
  console.log(`         état de l'encodage : ${JSON.stringify(relu.video.status)}`);
  console.log('         Meta encode la vidéo après coup : elle peut mettre');
  console.log('         une minute ou deux à devenir lisible dans le fil.');
}
