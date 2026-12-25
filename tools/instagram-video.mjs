// -----------------------------------------------------------------------------
// Publication d'une nouvelle video sur Instagram, APRES le deploiement.
//
// POURQUOI CE FICHIER EXISTE
// --------------------------
// Meta ne recoit pas l'image : il va la chercher a son adresse publique. Or la
// vignette 4:5 est fabriquee pendant la construction du site, et n'est en ligne
// qu'une fois le deploiement termine. La publication logee dans build.mjs se
// trouvait donc toujours un tour trop tot : elle constatait que la vignette
// n'existait pas encore et reportait a la construction suivante — deux heures
// plus tard. Constate en vrai le 8 aout 2026 : une video passee en public
// n'etait toujours pas publiee une heure apres.
//
// Ce script, lui, est declenche par la REUSSITE du deploiement. A ce moment la
// vignette est en ligne, la legende est prete dans le manifeste, et il n'y a
// plus qu'a publier. Delai : une minute au lieu de quatre heures.
//
// Il ne calcule rien : le site a deja ecrit la legende et les collaborations
// dans dist/insta/manifest.json. Ici on lit, on verifie, on publie.
//
// Memoire : Instagram lui-meme. Aucun fichier d'etat, donc aucun doublon
// possible meme si build.mjs publie de son cote au meme moment.
//
// Variables : INSTAGRAM_TOKEN, PUBLIER=oui (sinon simple apercu).
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as insta from '../src/instagram.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await fs.readFile(path.join(ROOT, 'site.config.json'), 'utf8'));

const token = process.env.INSTAGRAM_TOKEN;
const userId = config.instagram?.userId;
const publier = String(process.env.PUBLIER || 'non').toLowerCase() === 'oui';
const base = String(config.siteUrl || '').replace(/\/$/, '');

if (!config.instagram?.enabled) {
  console.log('Instagram : publication désactivée dans site.config.json. Rien à faire.');
  process.exit(0);
}

// EN APERCU, UN ECHEC N'EN EST PAS UN. Ce script passe a chaque deploiement en
// simple apercu : il n'y a rien a publier, donc rien de perdu. Le 5 decembre,
// un jeton expire a pourtant envoye dix-sept alertes dans la journee, alors
// que la veille du jeton s'en charge deja. On le dit sans faire echouer.
function echouer(message) {
  console.error(`ECHEC : ${message}`);
  if (!publier) { console.log(`::warning::apercu Instagram impossible — ${message}`); process.exit(0); }
  process.exit(1);
}

// 1. Le manifeste en ligne — celui du site deploye, pas celui d'un dossier local.
//    Juste apres un deploiement, GitHub Pages repond parfois 503 : on insiste.
let res = null;
let raison = '';
for (const attente of [0, 10, 20, 40]) {
  if (attente) await new Promise((r) => setTimeout(r, attente * 1000));
  try {
    res = await fetch(`${base}/insta/manifest.json`, { cache: 'no-store' });
    raison = `HTTP ${res.status}`;
    if (res.ok || res.status < 500) break;
  } catch (e) { res = null; raison = e.message; }
}
if (!res?.ok) echouer(`manifeste introuvable en ligne (${raison}).`);
const entrees = await res.json();
if (!Array.isArray(entrees) || !entrees.length) {
  console.log('Aucune vidéo dans le manifeste. Rien à faire.');
  process.exit(0);
}

// 2. Ce qu'Instagram a reellement publie. En cas d'echec de lecture on
//    s'abstient : republier devant toute l'audience coute plus cher qu'attendre.
if (!token || !userId) echouer('jeton ou identifiant absent.');
const recentes = await insta.legendesRecentes({ token, userId, limite: 25 });
if (recentes === null) echouer("impossible de relire les publications récentes. Rien n'est publié.");

// 3. Espacement minimal. Sans ce frein, une reprise de catalogue deverserait
//    huit publications en quelques minutes.
//
//    CE FREIN NE COMPTE QUE LES PLAQUETTES. Jusqu'au 27 aout 2026 il comptait
//    TOUTE publication du compte : la carte « CE SOIR » quotidienne et chaque
//    Reel repoussaient la plaquette de trois heures. Elle n'avait donc presque
//    jamais sa fenetre, et passe 48 h elle cessait d'etre candidate -- perdue
//    sans que personne ne le sache. Constate sur la plaquette de Rony Hayot,
//    « Deux communautes, un meme rejet ? », jamais publiee : journal du 19/08,
//    « Publication precedente trop recente : prochaine possible dans ~120 min. »
//
//    Espacer des plaquettes ENTRE ELLES est utile ; les espacer d'un Reel ne
//    protege de rien. Un frein qui empeche la seule chose qu'il devait cadencer
//    n'est pas un frein, c'est une panne.
const maintenant = Date.now();

const plaquettes = recentes.map((m) => [m, insta.estUnePlaquette(m, config)]);
const typesInconnus = plaquettes.some(([, p]) => p === null);

// Type de media indisponible : on ne devine pas. On retombe sur l'ancien
// comportement -- compter tout le monde -- qui est trop prudent mais jamais
// faux. Et on le DIT, pour que ce repli ne s'installe pas en silence.
const aCompter = typesInconnus
  ? recentes
  : plaquettes.filter(([, p]) => p === true).map(([m]) => m);
if (typesInconnus) {
  console.log('Note : Instagram n\'a pas rendu le type des publications. '
    + 'Espacement calcule sur toutes les publications, comme avant le 27/08.');
}

// PLAFOND QUOTIDIEN (06/10/2026).
//
// Les 3 et 4 octobre, le compte a recu une quinzaine de plaquettes d'emissions
// de mai 2023, a raison d'une toutes les trois heures. L'espacement a tenu --
// c'est le choix des videos qui etait faux. Mais il n'existait AUCUNE borne
// sur la journee : 3 heures d'ecart autorisent huit publications par jour.
//
// Tandem TV ne sort pas huit nouveautes par jour. Un plafond bas ne gene donc
// jamais la vie normale, et transforme le prochain accident -- quel qu'il
// soit, et il y en aura un -- en desagrement au lieu d'un deluge. C'est une
// ceinture, pas un reglage de confort : ne pas la monter sans raison.
//
// Il protege aussi d'une limite d'Instagram : 25 publications par 24 h
// glissantes, au-dela desquelles l'API refuse tout (erreur 9).
const parJour = Number(config.instagram?.maxPerDay ?? 3);
const depuis24h = aCompter.filter((m) => m.date && (maintenant - m.date) < 86400000).length;
if (parJour && depuis24h >= parJour) {
  console.log(`Plafond du jour atteint : ${depuis24h} plaquette(s) publiee(s) ces 24 h, `
    + `maximum ${parJour}. Rien n'est publie.`);
  process.exit(0);
}

const espacement = (config.instagram?.minMinutesBetween ?? 180) * 60000;
const derniere = Math.max(0, ...aCompter.map((m) => m.date || 0));
if (derniere && maintenant - derniere < espacement) {
  const reste = Math.ceil((espacement - (maintenant - derniere)) / 60000);
  console.log(`Plaquette précédente trop récente : prochaine possible dans ~${reste} min.`);
  process.exit(0);
}

// Plancher contre TOUTE publication, pour ne pas poster deux choses coup sur
// coup dans le fil. Volontairement court : a 20 minutes il ne peut pas affamer
// une candidate qui reste eligible 48 h, contrairement au frein ci-dessus.
const plancher = (config.instagram?.minMinutesApresToutePublication ?? 20) * 60000;
const derniereToutes = Math.max(0, ...recentes.map((m) => m.date || 0));
if (plancher && derniereToutes && maintenant - derniereToutes < plancher) {
  const reste = Math.ceil((plancher - (maintenant - derniereToutes)) / 60000);
  console.log(`Une autre publication vient de partir : on laisse ~${reste} min avant celle-ci.`);
  process.exit(0);
}

// 4. La plus ancienne des videos jamais publiees, pour respecter l'ordre de
//    parution. Un titre court ne suffit pas a identifier : on exige huit
//    caracteres, sans quoi « Katava » matcherait n'importe quoi.
// « Deja publiee ? » vit desormais dans src/instagram.mjs, appelee a
// l'identique par ce chemin-ci ET par build.mjs. La regle etait recopiee dans
// les deux, et comparait le TITRE : un titre retouche rendait le garde-fou
// aveugle et la video repartait. Voir dejaPublieeSurLeFil().
// LE GARDE-FOU DU 4 OCTOBRE 2026.
//
// Ce qui s'est passe : le 2 octobre, la lettre hebdomadaire et le compte
// Instagram ont presente comme nouveautes des emissions vieilles de trois
// ans. Personne n'avait touche a ces outils.
//
// La cause : « nouveau » se jugeait sur vuLe seul -- la date d'entree au
// catalogue, reconstituee a partir d'un cache GitHub. Une construction ayant
// vu un catalogue tronque (panne de quota YouTube) redate du jour meme toutes
// les videos manquantes. Elles deviennent alors « nouvelles » pour tout le
// systeme, et le robot fait exactement ce qu'on lui a dit.
//
// Le garde-fou : une vraie nouveaute est recente DES DEUX COTES -- entree
// recemment au catalogue ET publiee il y a peu sur YouTube. On ne remplace
// pas vuLe par la date de publication : vuLe existe precisement parce qu'une
// video deposee en prive puis rendue publique porte encore sa date d'origine.
// On garde donc vuLe pour dire « nouvelle pour nous », et on ajoute une borne
// large sur la publication pour ecarter l'absurde. Trois mois laissent passer
// le cas legitime ; trois ans, non.
//
// Au passage : le filtre disait « !e.vuLe || ... » -- une entree SANS date
// passait donc toujours. Elle est maintenant ecartee : rien plutot que faux.
const heures = config.instagram?.maxAgeHours ?? 48;
// Le garde-fou d'age ci-dessus vit desormais dans src/instagram.mjs, pour que
// la construction (build.mjs) applique EXACTEMENT la meme regle. Il y a aussi
// gagne un plancher de date absolu (consigne de Michael du 28/10/2026).
const candidates = entrees
  .filter((e) => e.legende && insta.dejaPublieeSurLeFil(recentes, e) !== true)
  .filter((e) => e.vuLe && (maintenant - Date.parse(e.vuLe)) < heures * 3600 * 1000)
  .filter((e) => {
    const verdict = insta.videoAutoriseeSurInstagram(e, config, maintenant);
    if (!verdict.ok) console.log(`Ecartee (${verdict.raison})`);
    return verdict.ok;
  })
  .sort((a, b) => Date.parse(a.vuLe || 0) - Date.parse(b.vuLe || 0));

if (!candidates.length) { console.log('Aucune nouvelle vidéo à publier.'); process.exit(0); }

const video = candidates[0];
const imageUrl = `${base}/insta/${video.id}.jpg`;

// 5. La vignette doit etre EN LIGNE. C'est tout l'objet de ce script, mais la
//    verification reste indispensable : un deploiement peut reussir sans que
//    l'image soit servie (cache, propagation).
const essai = await fetch(imageUrl, { headers: { range: 'bytes=0-1' } });
if (!essai.ok && essai.status !== 206) {
  echouer(`la vignette n'est pas en ligne (HTTP ${essai.status}) — ${imageUrl}`);
}
try { await essai.body?.cancel(); } catch { /* rien à fermer */ }

console.log('--- Publication -------------------------------------------------');
console.log(`Vidéo   : ${video.titre}`);
console.log(`Image   : ${imageUrl}`);
console.log(`Légende :\n${video.legende}`);
if (video.collaborateurs?.length) console.log(`Collaborations : @${video.collaborateurs.join(', @')}`);
console.log(`En attente : ${candidates.length - 1} autre(s) vidéo(s).`);
console.log('-----------------------------------------------------------------');

if (!publier) { console.log("Aperçu seulement : rien n'a été envoyé."); process.exit(0); }

const resultat = await insta.publier({
  token, userId, imageUrl, caption: video.legende,
  collaborateurs: video.collaborateurs || [],
});
if (resultat.ok) {
  console.log(`SUCCES : publiée (identifiant ${resultat.id}).`);
} else {
  console.error(`ECHEC : ${resultat.erreur}`);
  process.exit(1);
}
