#!/usr/bin/env node
// -----------------------------------------------------------------------------
// Générateur du site Tandem TV.
//
//   node build.mjs           → build réel (nécessite YOUTUBE_API_KEY)
//   node build.mjs --demo    → build avec les données de démonstration
//
// Le site produit est entièrement statique et se trouve dans ./dist
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as yt from './src/youtube.mjs';
import { markdownToHtml } from './src/markdown.mjs';
import {
  slugify, escapeHtml, truncate, excerpt, paginate, cleanDescription, smartTitle,
  titreLisible, titreDecoratif,
} from './src/util.mjs';
import * as R from './src/render.mjs';
import { collecterPersonnes } from './src/personnes.mjs';
import { lireTranscription } from './src/transcriptions.mjs';
import * as ray from './src/rayonnement.mjs';
import { panneauRayonnement } from './src/panneau-rayonnement.mjs';
import { prepareGrille, indexerVideos, jourIsrael } from './src/grille.mjs';
import { lireArchive } from './src/archive.mjs';
import {
  indexerTranscriptions, videosDuSujet, MINI_TETE_RENVOI,
} from './src/maillage-sujets.mjs';
import {
  reglesDuQuotidien, idsDuRendezVous, reprisesDuQuotidien, estLeRendezVousQuotidien,
} from './src/rendez-vous-quotidien.mjs';
import * as insta from './src/instagram.mjs';
import * as push from './src/push.mjs';
import { videosAPartager } from './src/partage.mjs';
import { ficheDuSoir } from './tools/ce-soir.mjs';
import { categoriesPourApp, classerVideo } from './src/categories.mjs';
import * as alertes from './src/alertes.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(ROOT, 'dist');
const PER_PAGE = 24;

const DEMO = process.argv.includes('--demo') || process.env.DEMO === '1';

/**
 * Empreinte du contenu d'un fichier d'assets, pour l'ajouter a son adresse.
 *
 * Le 29 aout 2026 : une modification du CSS publiee, verifiee correcte sur le
 * serveur, s'affichait cassee sur le telephone de Michael -- nouveau HTML,
 * ancien CSS. La feuille de style s'appelle toujours /assets/style.css et
 * GitHub Pages la sert avec cache-control: max-age=600 ; un navigateur qui
 * l'avait chargee peu avant gardait l'ancienne, et Safari plus longtemps
 * encore. Un fichier qui change de contenu doit changer d'adresse, sinon on
 * ne sait jamais quelle version le visiteur regarde.
 */
async function empreinte(relatif) {
  try {
    const contenu = await fs.readFile(path.join(ROOT, relatif));
    return createHash('sha1').update(contenu).digest('hex').slice(0, 8);
  } catch {
    return '';  // pas d'empreinte plutot qu'une construction qui echoue
  }
}
const buildTime = process.env.SOURCE_DATE || new Date().toISOString();
// `buildTime` est une CHAINE ISO. Toute soustraction directe avec un nombre
// de millisecondes rend NaN — et `NaN < seuil` vaut false, silencieusement.
// C'est ainsi que la detection des nouveautes n'a jamais rien detecte :
// aucune erreur, aucun avertissement, juste « aucune nouvelle video » a
// chaque execution. D'ou cette horloge numerique, a utiliser pour tout
// calcul de duree.
const buildMs = Date.parse(buildTime);

const log = (...a) => console.log('▸', ...a);
const warn = (...a) => console.warn('⚠', ...a);

// --- Petits helpers fichiers -------------------------------------------------

async function writeFile(relPath, contents) {
  const full = path.join(DIST, relPath);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, contents, 'utf8');
}

// Adresses reellement produites par le site. Sert de garde-fou aux pages de
// transfert : le 8 aout 2026, l'ancienne adresse Wix « /partenaires » a ecrase
// la toute nouvelle page « Nos partenaires », parce que les transferts sont
// ecrits APRES les pages. Le menu pointait vers une redirection vers
// /sponsoring/, sans aucune erreur nulle part.
const PAGES_ECRITES = new Set();

// Transferts refuses faute de destination. Rempli par transfererAnciennesAdresses,
// affiche en fin de construction : c'est du contenu qui existait et que Google
// connait encore, mais dont la page d'arrivee a disparu.
const TRANSFERTS_SANS_CIBLE = [];

// Le menu se construit par ajouts successifs (Sujets, Grille TV, partenaires…)
// au fur et a mesure que les donnees sont chargees. Une page ecrite avant la
// fin de ces ajouts sort avec un menu incomplet -- sans erreur, sans trace.
// C'est arrive aux 500 fiches d'invites, privees de l'entree « Sujets »
// pendant des semaines parce qu'elles etaient ecrites trente lignes trop tot.
// Ce drapeau ne repare rien : il fait du bruit, ce qui suffit a l'empecher de
// recommencer.
let MENU_FIGE = false;
const PAGES_AVANT_MENU = [];

// --- Mise en page des pages de sujet ---------------------------------------
//
// Une page de sujet fait 1 500 a 4 000 mots. Sans reperes, elle se lit comme un
// bloc : on ne sait pas ce qu'on va y trouver, ni ou l'on en est. Trois objets
// suffisent, et aucun ne demande d'ecrire quoi que ce soit dans le Markdown --
// tout est deduit du texte deja ecrit.
//
//   1. le chapo   : le paragraphe « En bref », detache et encadre ;
//   2. le sommaire: les intertitres, cliquables, a partir de quatre ;
//   3. les renvois: « Page detaillee » et « Sur le meme sujet », en cartes.
//
// Le principe est le meme que pour les vignettes : on transforme le HTML APRES
// la conversion Markdown. Ecrire ces balises dans le contenu ne marcherait pas
// -- le convertisseur les echapperait, et le lecteur verrait « <div> » en
// toutes lettres. C'est arrive, et c'est pour ca que build.mjs le signale.
function identifiantTitre(texte, pris) {
  const base = String(texte)
    .replace(/<[^>]*>/g, '')
    .replace(/&[a-z]+;|&#\d+;/gi, ' ')
    .normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'section';
  let id = base;
  let n = 2;
  while (pris.has(id)) { id = `${base}-${n}`; n += 1; }
  pris.add(id);
  return id;
}

function mettreEnPageSujet(html, ouverture = '') {
  let out = html;

  // 1. Le chapo : le premier paragraphe de l'article, detache et encadre.
  //
  //    La premiere version reconnaissait la formule « En bref. » ecrite en
  //    tete de page. Michael, 1er septembre : ces pages « font trop fiches,
  //    trop techniques ». Un article n'annonce pas qu'il resume -- il attaque.
  //    On prend donc simplement le premier paragraphe qui suit le titre, ce
  //    qui est la definition meme du chapeau en presse ecrite, et ce qui
  //    marche aussi bien sur les pages qui portaient encore l'ancienne
  //    formule.
  out = out.replace(/(<\/h1>\s*)<p>([\s\S]*?)<\/p>/,
    (_, avant, dedans) => `${avant}<div class="chapo"><p>${dedans}</p></div>`);

  // 2. Les identifiants d'ancrage, puis le sommaire.
  const pris = new Set();
  const titres = [];
  out = out.replace(/<h2>([\s\S]*?)<\/h2>/g, (_, dedans) => {
    const id = identifiantTitre(dedans, pris);
    titres.push({ id, texte: dedans });
    return `<h2 id="${id}">${dedans}</h2>`;
  });
  // En dessous de quatre intertitres, un sommaire encombre plus qu'il n'aide.
  if (titres.length >= 4) {
    const sommaire = `<nav class="sommaire" aria-label="Sommaire">`
      + `<h2>Sur cette page</h2><ol>`
      + titres.map((t) => `<li><a href="#${t.id}">${t.texte}</a></li>`).join('')
      + `</ol></nav>`;
    // Juste apres le chapo s'il existe, sinon juste apres le titre principal.
    if (out.includes('</div>') && /<div class="chapo">/.test(out)) {
      out = out.replace(/(<div class="chapo">[\s\S]*?<\/div>)/, `$1${sommaire}`);
    } else {
      out = out.replace(/(<\/h1>)/, `$1${sommaire}`);
    }
  }

  // 2 bis. La photographie d'ouverture, si la page en a une.
  //
  //    Elle se place apres le chapo et avant le sommaire, comme dans un
  //    journal : le titre, l'attaque, l'image, puis les reperes. Elle ne se
  //    pose PAS a l'endroit de la premiere video : cet endroit varie d'une
  //    page a l'autre, et sur certaines il tombe trois ecrans plus bas -- une
  //    image d'ouverture qu'il faut aller chercher n'ouvre rien.
  if (ouverture) {
    const poser = (motif) => { out = out.replace(motif, (m) => `${m}${ouverture}`); };
    const poserAvant = (motif) => { out = out.replace(motif, (m) => `${ouverture}${m}`); };
    if (/<nav class="sommaire"/.test(out)) poserAvant(/<nav class="sommaire"/);
    else if (/<div class="chapo">/.test(out)) poser(/<div class="chapo">[\s\S]*?<\/div>/);
    else poser(/<\/h1>/);
  }

  // 3. Les renvois vers une page detaillee : un paragraphe qui commence par
  //    une fleche. C'est une convention d'ecriture, pas une balise.
  out = out.replace(/<p>(→[\s\S]*?)<\/p>/g, '<p class="lien-detail">$1</p>');

  // 4. La liste de fin, sous « Sur le meme sujet ».
  out = out.replace(/(<h2[^>]*>Sur le m[^<]*<\/h2>\s*)<ul>/,
    '$1<ul class="liens-connexes">');

  return out;
}

/**
 * Recopie sur le site les videos verticales du Flash que le bouton WhatsApp
 * envoie (24/12/2026). Rend { slug: adresse }. Une video qui manque ne casse
 * rien : l'edition n'est pas dans la liste, et son bouton envoie le lien.
 */
async function copierVideosAPartager(editions) {
  const copiees = {};
  for (const v of videosAPartager(editions)) {
    try {
      const r = await fetch(v.source, { signal: AbortSignal.timeout(60000) });
      const octets = Buffer.from(await r.arrayBuffer());
      if (!r.ok || octets.subarray(4, 8).toString('latin1') !== 'ftyp') {
        throw new Error(`HTTP ${r.status}, ${octets.length} octets`);
      }
      const cible = path.join(DIST, v.chemin);
      await fs.mkdir(path.dirname(cible), { recursive: true });
      await fs.writeFile(cible, octets);
      copiees[v.slug] = `${v.chemin}${v.version}`;
      log(`Flash Info : vidéo à partager ${v.slug}, ${(octets.length / 1048576).toFixed(1)} Mo`);
    } catch (e) {
      warn(`Flash Info : vidéo à partager ${v.slug} absente (${e.message}), le bouton WhatsApp envoie le lien`);
    }
  }
  return copiees;
}

async function writePage(routePath, html) {
  if (!MENU_FIGE) PAGES_AVANT_MENU.push(routePath);
  const rel = routePath.endsWith('.html')
    ? routePath.replace(/^\//, '')
    : path.join(routePath.replace(/^\//, ''), 'index.html');
  PAGES_ECRITES.add(`/${String(routePath).replace(/^\//, '').replace(/\/$/, '')}`);
  await writeFile(rel, html);
}

async function copyDir(from, to) {
  await fs.mkdir(to, { recursive: true });
  for (const entry of await fs.readdir(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) await copyDir(src, dst);
    else await fs.copyFile(src, dst);
  }
}

async function readJson(p, fallback = null) {
  try {
    return JSON.parse(await fs.readFile(p, 'utf8'));
  } catch {
    return fallback;
  }
}

async function readText(p, fallback = '') {
  try {
    return await fs.readFile(p, 'utf8');
  } catch {
    return fallback;
  }
}

// --- Récupération des données ------------------------------------------------

async function collectFromApi(config) {
  yt.setApiKey(process.env.YOUTUBE_API_KEY);

  log('Chaîne…');
  const channel = await yt.fetchChannel(config.channelId, config.channelHandle);
  log(`  ${channel.title} — ${channel.videoCount} vidéos, ${channel.subscribers} abonnés`);

  log('Playlists…');
  const playlists = await yt.fetchPlaylists(channel.id);
  log(`  ${playlists.length} playlist(s) trouvée(s)`);

  log('Contenu des playlists…');
  for (const p of playlists) {
    p.videoIds = await yt.fetchPlaylistVideoIds(p.id);
    log(`  ${p.title} → ${p.videoIds.length}`);
  }

  log('Toutes les vidéos de la chaîne…');
  const uploadIds = await yt.fetchPlaylistVideoIds(channel.uploadsPlaylistId);
  log(`  ${uploadIds.length} vidéo(s) publiée(s)`);

  const allIds = [...new Set([...uploadIds, ...playlists.flatMap((p) => p.videoIds)])];
  log(`Détail de ${allIds.length} vidéo(s)…`);
  const videos = await yt.fetchVideos(allIds);

  const partenaires = await collecterPartenaires();

  log(`Quota API consommé : ~${yt.getQuotaUsed()} unités sur 10 000/jour — ${yt.detailQuota()}`);
  return { channel, playlists, videos, partenaires, fetchedAt: buildTime };
}

/**
 * Récupère le catalogue, en évitant d'appeler YouTube quand ce n'est pas utile.
 *
 * Le site se reconstruit à chaque envoi sur la branche principale — y compris
 * lorsque seule la grille de diffusion a bougé, ce qui arrive plusieurs fois
 * par heure. Or une synchronisation complète coûte plus de cent unités de
 * quota, et YouTube n'en accorde que dix mille par jour : à ce rythme, la
 * chaîne cesserait purement et simplement de se mettre à jour, un matin, sans
 * prévenir.
 *
 * On garde donc le catalogue en mémoire d'une exécution à l'autre. En deçà de
 * 'cacheMinutes', on le réutilise tel quel — zéro appel réseau. Au-delà, on
 * resynchronise. Les reconstructions déclenchées par la grille deviennent
 * gratuites, et les synchronisations programmées continuent d'apporter les
 * nouvelles vidéos au rythme prévu.
 */
/**
 * Fiches publiques des chaînes tierces dont Tandem TV diffuse les programmes.
 *
 * Isolé du reste de la collecte pour une raison précise : le catalogue peut
 * venir du cache, écrit avant que cette fonction n'existe ou avant l'ajout
 * d'une nouvelle source. Dans ce cas le cache ne contient rien pour elles, et
 * la page afficherait des fiches nues sans que rien ne l'explique. On peut donc
 * l'appeler séparément — huit unités de quota, sur dix mille.
 */
async function collecterPartenaires() {
  const partenaires = {};
  const dossier = await readJson(path.join(ROOT, 'data', 'partenaires.json'), null);
  const aLire = Object.entries(dossier?.sources || {})
    .map(([cle, s]) => [cle, /youtube\.com\/@([^/?#\s]+)/i.exec(s.url || '')?.[1]])
    .filter(([, h]) => h);
  if (!aLire.length) return partenaires;

  // Radio Shalom alimente deux fiches : une seule interrogation suffit.
  const parHandle = new Map();
  const uniques = [...new Set(aLire.map(([, h]) => h))];
  log(`Programmes extérieurs : ${uniques.length} chaîne(s) YouTube à lire pour ${aLire.length} fiche(s)…`);
  for (const handle of uniques) {
    const fiche = await yt.fetchChaineTierce(handle);
    if (fiche) parHandle.set(handle, fiche);
    else warn(`Chaîne tierce introuvable : @${handle}. Les fiches concernées s'afficheront avec les seules informations saisies à la main.`);
  }
  for (const [cle, handle] of aLire) {
    if (parHandle.has(handle)) partenaires[cle] = parHandle.get(handle);
  }
  return partenaires;
}

/**
 * Date a laquelle chaque video est apparue pour la premiere fois dans notre
 * catalogue.
 *
 * Pourquoi ne pas se fier a `publishedAt` : Michael televerse ses videos en
 * prive, parfois des semaines a l'avance, et les rend publiques quand il le
 * decide. YouTube est cense mettre `publishedAt` a jour a ce moment-la ; dans
 * les faits, on a constate le 7 aout 2026 qu'une video passee en public depuis
 * moins de 48 h portait encore une date bien anterieure. Toute logique de
 * « nouveaute » fondee sur cette date rate donc precisement les videos qui
 * comptent.
 *
 * Cette empreinte-ci ne peut pas mentir : une video n'entre dans le catalogue
 * qu'une fois publique, puisque l'API n'expose rien d'autre. Le jour ou nous la
 * voyons pour la premiere fois EST le jour de sa publication.
 *
 * Deux precautions contre l'inondation :
 *   - au tout premier passage (aucun cache), tout le catalogue est date de sa
 *     publication YouTube — sinon mille cent videos paraitraient nouvelles ;
 *   - une video deja presente dans l'ancien cache mais sans empreinte (cas de
 *     la migration) herite de sa date YouTube, pas de l'instant present.
 */
function marquerPremiereVue(data, ancien) {
  const videos = data?.videos || [];
  const anciennes = ancien?.videos || [];
  const idsConnus = new Set(anciennes.map((v) => v.id));
  const empreintes = new Map(anciennes.filter((v) => v.vuLe).map((v) => [v.id, v.vuLe]));
  const premierPassage = idsConnus.size === 0;

  let nouvelles = 0;
  for (const v of videos) {
    if (empreintes.has(v.id)) { v.vuLe = empreintes.get(v.id); continue; }
    if (premierPassage || idsConnus.has(v.id)) { v.vuLe = v.publishedAt || buildTime; continue; }
    v.vuLe = buildTime;
    nouvelles += 1;
  }
  if (nouvelles) log(`${nouvelles} vidéo(s) apparue(s) dans le catalogue à cette synchronisation.`);
}

// Au-dela de ce delai sans avoir pu lire YouTube, la construction ne se
// contente plus d'un avertissement dans un journal que personne n'ouvre : elle
// affiche une erreur rouge sur GitHub. Une journee de tolerance : assez pour
// absorber une panne d'API ou un quota atteint en fin de journee, trop peu
// pour qu'une emission manque a l'appel sans que personne le sache.
const TOLERANCE_CACHE_HEURES = 24;

async function collectData(config) {
  const cachePath = path.join(ROOT, 'data', 'cache.json');
  const cacheMinutes = Number(process.env.CACHE_MINUTES ?? config.youtube?.cacheMinutes ?? 100);

  if (!DEMO && !process.env.YOUTUBE_API_KEY) {
    throw new Error(
      "YOUTUBE_API_KEY absente. Sur GitHub : Settings → Secrets and variables → Actions → "
      + "New repository secret, nom « YOUTUBE_API_KEY ». En local : "
      + "YOUTUBE_API_KEY=votre_clé node build.mjs (ou node build.mjs --demo pour la démo).",
    );
  }

  if (DEMO) {
    const demo = await readJson(path.join(ROOT, 'data', 'demo.json'));
    if (!demo) throw new Error('data/demo.json introuvable.');
    log('Mode démonstration : données fictives.');
    return demo;
  }

  // Catalogue encore frais : on ne dérange pas YouTube.
  if (cacheMinutes > 0 && !process.env.FORCE_SYNC) {
    const cached = await readJson(cachePath);
    const age = cached?.fetchedAt
      ? (buildMs - Date.parse(cached.fetchedAt)) / 60000
      : Infinity;
    if (cached?.videos?.length && age >= 0 && age < cacheMinutes) {
      log(`Catalogue repris du cache (${Math.round(age)} min, seuil ${cacheMinutes} min) — aucun appel à YouTube.`);
      // Le cache peut être antérieur à l'ajout d'une source extérieure : on
      // comble le manque plutôt que de publier des fiches vides pendant deux
      // heures, sans que personne comprenne pourquoi.
      if (!cached.partenaires) {
        yt.setApiKey(process.env.YOUTUBE_API_KEY);
        cached.partenaires = await collecterPartenaires();
        await fs.writeFile(cachePath, JSON.stringify(cached), 'utf8');
      }
      return cached;
    }
  }

  try {
    const data = await collectFromApi(config);
    marquerPremiereVue(data, await readJson(cachePath));
    await fs.mkdir(path.dirname(cachePath), { recursive: true });
    await fs.writeFile(cachePath, JSON.stringify(data), 'utf8');
    return data;
  } catch (err) {
    // Combien la tentative RATEE a-t-elle coute ? Le 11 septembre 2026, la
    // reponse etait 9 985 unites sur 10 000 -- et le journal ne la donnait
    // nulle part, parce que le seul endroit qui affichait le quota etait la
    // derniere ligne de collectFromApi, jamais atteinte en cas d'echec. On a
    // cherche trois jours une panne de cle alors que le chiffre, ecrit ici,
    // aurait designe le coupable en une ligne.
    warn(`Échec de l'appel API : ${err.message}`);
    warn(`Quota consommé par cette tentative : ~${yt.getQuotaUsed()} unités (${yt.detailQuota()}).`);
    const cached = await readJson(cachePath);
    if (cached) {
      // Le repli sur le cache est une bonne idee pour une panne de dix
      // minutes. C'en est une mauvaise pour une panne de trois jours.
      //
      // Constat du 11 septembre 2026 : le site n'avait plus lu YouTube depuis
      // le 8, et il ne s'en plaignait nulle part. Deux flash info manquaient,
      // les compteurs de vues etaient figes, et chaque construction se
      // terminait en vert. Michael s'en est apercu tout seul, en regardant sa
      // page d'accueil -- c'est-a-dire par le seul moyen qui restait.
      //
      // Passe ce delai, la construction echoue donc franchement. Le site
      // deja en ligne reste en ligne (rien n'est deploye), mais la
      // construction passe au rouge et GitHub previent. Un repli qui ne
      // previent personne n'est pas un repli, c'est une panne deguisee.
      const heures = cached.fetchedAt
        ? (buildMs - Date.parse(cached.fetchedAt)) / 3_600_000
        : Infinity;
      if (heures > TOLERANCE_CACHE_HEURES) {
        const combien = Number.isFinite(heures) ? `${Math.round(heures)} h` : 'une durée inconnue';
        const phrase = `Le catalogue YouTube n'a pas pu être relu depuis ${combien} `
          + `(dernière synchronisation réussie : ${cached.fetchedAt || 'inconnue'}). `
          + 'Le site publié est donc périmé d\'autant : les nouvelles vidéos manquent et les '
          + 'compteurs de vues sont figés. Vérifiez la clé YOUTUBE_API_KEY — quota Google Cloud, '
          + `validité. Quota consommé par cette tentative : ~${yt.getQuotaUsed()} unités `
          + `(${yt.detailQuota()}). Cause d'origine : ${err.message}`;
        // Pourquoi une annonce et non un arret.
        //
        // La premiere version arretait la construction. C'etait la reponse
        // logique -- et le piege : le site cesse alors d'etre publie, donc la
        // correction elle-meme ne part plus. Un garde-fou qui empeche de
        // reparer ne protege plus, il enferme.
        //
        // On publie donc, mais on crie. « ::error:: » est le format que GitHub
        // reconnait : le message s'affiche en rouge en tete de la
        // construction, visible sans meme ouvrir le journal. Et le pied de
        // page du site affiche desormais la vraie date de synchronisation, au
        // lieu de l'heure de construction qui laissait croire a une mise a
        // jour qui n'avait pas eu lieu.
        console.log(`::error title=Catalogue YouTube périmé::${phrase.replace(/\n/g, ' ')}`);
        warn(phrase);
        return cached;
      }
      warn(`Utilisation du cache de la dernière synchronisation réussie `
        + `(${heures < 1 ? 'moins d\'une heure' : `${Math.round(heures)} h`}).`);
      return cached;
    }
    throw err;
  }
}

// --- Mise en forme des données -----------------------------------------------

/** Clé de comparaison insensible à la casse, aux accents et aux espaces. */
function normKey(str = '') {
  return String(str)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Repare les fautes d'accent arrivees de YouTube, a l'affichage seulement.
 *
 * Les descriptions sont ecrites dans YouTube Studio, souvent vite, parfois
 * depuis un telephone : « en Israel », « Jerome Haas », « l'Etat Hebreu ».
 * Le site les recopiait telles quelles.
 *
 * La liste des corrections n'a pas ete devinee. Elle a ete etablie le 29 aout
 * 2026 en comparant, dans le catalogue lui-meme, chaque mot ecrit sans accent
 * aux mots accentues presents ailleurs : « Israel » 35 fois contre « Israel »
 * accentue 149 fois, « Jerome » 16 fois contre « Jerome » accentue 29 fois.
 * On ne corrige que ce que la chaine ecrit deja correctement autre part.
 *
 * Ce que cette methode proposait et qu'on a REFUSE : « laisse » -> « laisse »
 * accentue, « lance » -> « lance » accentue, « expose », « frappe », « cesse »,
 * « ferme », « affiche », « livre », « des », « sur », « meme ». Ces mots
 * existent en francais sans accent. Les corriger aurait invente des fautes la
 * ou il n'y en avait pas. Une machine sait reperer un candidat ; elle ne sait
 * pas decider a sa place.
 *
 * Les noms propres qui s'ecrivent vraiment sans accent sont mis a l'abri
 * AVANT correction : « Nelly Ben Israel », « Israel Start Up Nation »,
 * « Dental Volunteers for Israel », « Mychef Israel ». Sans cette etape, une
 * correction sur 6 aurait abime un nom propre.
 */
/**
 * Corrige a l'affichage le titre d'une rubrique, sans toucher a son adresse.
 *
 * La cle de `display.renames` est le titre de la playlist tel qu'il est ecrit
 * sur YouTube. Mais ce titre peut arriver en majuscules (smartTitle le remet
 * alors en minuscules) et son apostrophe peut etre droite ou courbe selon le
 * clavier utilise ce jour-la. Chercher la cle a l'identique, c'est prendre le
 * risque qu'une correction ne s'applique jamais sans que rien ne le signale.
 *
 * On essaie donc, dans l'ordre : le titre brut, le titre affiche, puis une
 * comparaison sourde aux apostrophes, aux accents et a la casse. Cette
 * derniere n'est permissive que parce que la liste des cles est ecrite a la
 * main : elle ne peut rapprocher que des titres qu'on a explicitement demande
 * de corriger.
 */
function renommer(config, titreBrut, titreAffiche) {
  const renames = config.display?.renames;
  if (!renames) return titreAffiche;
  if (renames[titreBrut] !== undefined) return renames[titreBrut];
  if (renames[titreAffiche] !== undefined) return renames[titreAffiche];
  const sourd = (t) => String(t || '')
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
  const cible = sourd(titreBrut);
  const cibleAffichee = sourd(titreAffiche);
  for (const [cle, valeur] of Object.entries(renames)) {
    const k = sourd(cle);
    if (k === cible || k === cibleAffichee) return valeur;
  }
  return titreAffiche;
}

function corrigerOrthographe(texte, config) {
  const regles = config.display?.orthographe;
  if (!texte || !regles?.corriger) return texte;

  // 1. Mise a l'abri des noms propres, par un jeton qu'aucune regle ne touche.
  const abris = [];
  let out = String(texte);
  for (const expression of regles.proteger || []) {
    if (!expression) continue;
    const motif = new RegExp(expression.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
    out = out.replace(motif, () => {
      abris.push(expression);
      return `\u0000${abris.length - 1}\u0000`;
    });
  }

  // 2. Correction mot entier, casse respectee (les cles portent leur casse).
  for (const [faux, bon] of Object.entries(regles.corriger)) {
    const motif = new RegExp(`(?<![\\p{L}\\p{M}])${faux.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{M}])`, 'gu');
    out = out.replace(motif, bon);
  }

  // 3. Retour des noms propres.
  return out.replace(/\u0000(\d+)\u0000/g, (_, i) => abris[Number(i)]);
}

function buildModel(config, data) {
  // Titres écrits en caractères décoratifs Unicode : illisibles pour Google.
  // On les ramène à des lettres ordinaires et on garde la liste pour le journal.
  const titresCorriges = [];
  const byId = new Map(data.videos.map((v) => {
    const titre = titreLisible(v.title);
    if (titreDecoratif(v.title)) titresCorriges.push({ id: v.id, avant: v.title, apres: titre });
    return [v.id, {
      ...v,
      title: corrigerOrthographe(titre, config),
      // Description : celle de YouTube d'abord, toujours. Le texte ecrit a la
      // main ne sert QUE si YouTube ne dit rien.
      //
      // Mesure du 29 aout 2026 : 16 videos du catalogue n'avaient aucune
      // description -- dont des entretiens de 26 a 44 minutes avec Jacques
      // Tarnero, Michael Prazan, Jonathan Siksou. Leur page n'offrait rien a
      // lire, ni au visiteur ni a Google.
      //
      // Le sens de la regle : le jour ou Michael renseigne la description sur
      // YouTube, elle reprend la main toute seule. Rien a supprimer ici, aucun
      // doublon possible, et aucun risque qu'un texte de secours survive a
      // celui qu'il a ecrit lui-meme.
      description: corrigerOrthographe(
        cleanDescription(v.description, titre) || (data.presentations?.[v.id] || ''),
        config,
      ),
      playlists: [],
    }];
  }));
  if (titresCorriges.length) {
    log(`${titresCorriges.length} titre(s) en caractères décoratifs normalisé(s) pour Google :`);
    for (const t of titresCorriges.slice(0, 10)) log(`   ${t.avant}  →  ${t.apres}`);
  }

  // 1. Playlists exclues par la configuration (titre ou identifiant).
  const excluded = new Set((config.playlists?.exclude || []).map(normKey));
  let playlists = data.playlists.filter((p) => !excluded.has(normKey(p.title)) && !excluded.has(p.id));
  if (playlists.length !== data.playlists.length) {
    log(`${data.playlists.length - playlists.length} playlist(s) exclue(s) par la configuration.`);
  }

  // 2. Fusion des playlists qui ne diffèrent que par la casse ou les accents.
  if (config.playlists?.mergeDuplicates !== false) {
    const merged = new Map();
    for (const p of playlists) {
      const key = normKey(p.title);
      const found = merged.get(key);
      if (!found) {
        merged.set(key, { ...p, videoIds: [...p.videoIds] });
      } else {
        found.videoIds.push(...p.videoIds);
        if ((p.description || '').length > (found.description || '').length) found.description = p.description;
        if (!found.thumbnail) found.thumbnail = p.thumbnail;
      }
    }
    const before = playlists.length;
    playlists = [...merged.values()].map((p) => ({ ...p, videoIds: [...new Set(p.videoIds)] }));
    if (before !== playlists.length) log(`${before - playlists.length} playlist(s) en doublon fusionnée(s).`);
  }

  // 3. Ordre : `order` d'abord, puis activité la plus récente.
  const order = config.playlists?.order || [];
  const rank = (p) => {
    const i = order.findIndex((o) => normKey(o) === normKey(p.title) || o === p.id);
    return i === -1 ? order.length + 1 : i;
  };

  const themeKeys = new Set((config.groups?.themes?.playlists || []).map(normKey));

  const categories = playlists
    .map((p) => {
      const videos = p.videoIds
        .map((id) => byId.get(id))
        .filter(Boolean)
        // Même règle que pour allVideos, et c'est la même fonction : une
        // rubrique ne doit pas contenir ce que le catalogue rejette.
        .filter(yt.entreDansLeSite)
        .sort((a2, b2) => new Date(b2.publishedAt) - new Date(a2.publishedAt));
      return {
        ...p,
        rawTitle: p.title,
        // L'affichage corrige les titres tout en majuscules ; les comparaisons
        // (thèmes, exclusions, ordre) continuent de porter sur le titre d'origine.
        //
        // `display.renames` passe avant : c'est la seule façon de corriger une
        // faute que YouTube nous envoie. La playlist s'appelle « Cafe Daat »
        // sans accent sur YouTube ; smartTitle ne peut rien pour elle, il
        // corrige les majuscules, pas l'orthographe. Renommer la playlist sur
        // YouTube marcherait aussi, mais dépendrait d'un geste manuel qu'un
        // futur renommage effacerait — et l'adresse /emissions/cafe-daat/, elle,
        // est déjà indexée par Google. Le slug reste donc calculé sur le titre
        // BRUT : on corrige ce que le visiteur lit, jamais l'adresse.
        title: (() => {
          const affiche = config.display?.smartCase === false
            ? p.title
            : smartTitle(p.title, config.display?.properNouns || []);
          return renommer(config, p.title, affiche);
        })(),
        slug: slugify(p.title),
        group: themeKeys.has(normKey(p.title)) ? 'themes' : 'shows',
        videos,
      };
    })
    .filter((c) => c.videos.length >= (config.playlists?.minVideos ?? 1))
    .sort((a2, b2) => rank(a2) - rank(b2)
      || new Date(b2.videos[0]?.publishedAt || 0) - new Date(a2.videos[0]?.publishedAt || 0)
      || b2.videos.length - a2.videos.length);

  // 4. Slugs uniques
  const seen = new Map();
  for (const c of categories) {
    const n = (seen.get(c.slug) || 0) + 1;
    seen.set(c.slug, n);
    if (n > 1) c.slug = `${c.slug}-${n}`;
  }

  // 5. Rattachement des vidéos à leurs rubriques : une émission d'abord,
  //    pour que l'étiquette affichée sur une vignette soit le rendez-vous.
  const ordered = [...categories].sort((a2, b2) => (a2.group === 'shows' ? 0 : 1) - (b2.group === 'shows' ? 0 : 1));
  for (const c of ordered) {
    for (const v of c.videos) v.playlists.push({ id: c.id, title: c.title, slug: c.slug, group: c.group });
  }

  const allVideos = [...byId.values()]
    // La règle d'entrée dans le site vit dans src/youtube.mjs, une seule fois.
    // Elle était écrite ici en deux filtres, et les fiches d'invités, qui
    // passent par cat.videos, ne la connaissaient pas du tout.
    .filter(yt.entreDansLeSite)
    .sort((a2, b2) => new Date(b2.publishedAt) - new Date(a2.publishedAt));

  // Une rubrique sort des menus quand elle n'a rien publié depuis N mois.
  const maxAgeMonths = config.playlists?.menuMaxAgeMonths ?? 0;
  const cutoff = maxAgeMonths > 0
    ? new Date(buildMs - maxAgeMonths * 30.44 * 86_400_000)
    : null;
  // Règle mixte : une rubrique reste au menu si elle a publié récemment
  // OU si son catalogue dépasse un certain volume.
  const menuMin = config.playlists?.menuMinVideos ?? 0;
  const inMenu = (c) => {
    const recent = !cutoff
      || (c.videos[0]?.publishedAt ? new Date(c.videos[0].publishedAt) >= cutoff : false);
    const substantial = menuMin > 0 && c.videos.length >= menuMin;
    return recent || substantial;
  };
  // Volontairement PAS de sous-familles « à l'antenne » / « archives ».
  //
  // Michael, 10 août 2026 : « je ne veux pas de tris dans emissions, juste
  // toutes les émissions passées et présentes ». Et il a raison : classer une
  // rubrique en « archives » revient à déclarer l'émission terminée, ce qui est
  // une décision éditoriale — la sienne — pas le résultat d'un calcul sur une
  // date de dernière publication. Une émission peut reprendre.
  // Le menu reste un raccourci vers les rubriques les plus fournies ou les plus
  // actives ; la page /emissions/ liste tout, sans hiérarchie.
  const shows = categories.filter((c) => c.group === 'shows');
  const themes = categories.filter((c) => c.group === 'themes');
  // Ordre des menus et des index : par activité récente (défaut) ou alphabétique.
  // `categories` est déjà trié par activité, un simple filtre conserve cet ordre.
  const alpha = (list) => [...list].sort((a2, b2) => a2.title.localeCompare(b2.title, 'fr', { sensitivity: 'base' }));
  const sortMode = config.playlists?.sort === 'alpha' ? alpha : ((list) => list);
  const nav = {
    shows,
    themes,
    showsIndex: sortMode(shows),
    themesIndex: sortMode(themes),
    menuShows: sortMode(shows.filter(inMenu)),
    menuThemes: sortMode(themes.filter(inMenu)),
  };
  if (cutoff || menuMin) {
    const shown = nav.menuShows.length + nav.menuThemes.length;
    log(`Menus : ${shown} rubrique(s) sur ${categories.length} `
      + `(actives depuis moins de ${maxAgeMonths} mois, ou ${menuMin}+ vidéos). `
      + 'Les autres restent dans le catalogue et la recherche.');
  }

  return { channel: data.channel, categories, allVideos, byId, nav };
}

// --- Fichiers annexes --------------------------------------------------------

function rssFeed(config, videos, { title = config.siteName, path = '/rss.xml', description = config.description } = {}) {
  const items = videos.slice(0, 50).map((v) => `
  <item>
    <title>${escapeHtml(v.title)}</title>
    <link>${config.siteUrl}/video/${v.id}/</link>
    <guid isPermaLink="true">${config.siteUrl}/video/${v.id}/</guid>
    <pubDate>${new Date(v.publishedAt).toUTCString()}</pubDate>
    ${v.playlists?.[0] ? `<category>${escapeHtml(v.playlists[0].title)}</category>` : ''}
    <description>${escapeHtml(excerpt(v.description, 500) || v.title)}</description>
  </item>`).join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>${escapeHtml(title)}</title>
  <link>${config.siteUrl}/</link>
  <atom:link href="${config.siteUrl}${path}" rel="self" type="application/rss+xml"/>
  <description>${escapeHtml(description)}</description>
  <language>${config.lang}</language>
  <lastBuildDate>${new Date(buildTime).toUTCString()}</lastBuildDate>
${items}
</channel>
</rss>`;
}

/** Rend une URL absolue (les miniatures YouTube le sont déjà). */
function absoluteUrl(config, url) {
  if (!url) return '';
  return /^https?:\/\//.test(url) ? url : `${config.siteUrl}${url.startsWith('/') ? '' : '/'}${url}`;
}

/**
 * Sitemap vidéo au format Google : une entrée par vidéo, avec le lecteur,
 * la miniature, la durée et la date. C'est le signal le plus explicite pour
 * l'indexation vidéo.
 */
function videoSitemap(config, videos) {
  const items = videos
    .filter((v) => v.duration > 0 && v.duration <= 28_800)
    .map((v) => `  <url>
    <loc>${config.siteUrl}/video/${v.id}/</loc>
    <video:video>
      <video:thumbnail_loc>${escapeHtml(absoluteUrl(config, v.thumbnail) || `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`)}</video:thumbnail_loc>
      <video:title>${escapeHtml(truncate(v.title, 100))}</video:title>
      <video:description>${escapeHtml(excerpt(v.description, 2000) || v.title)}</video:description>
      <video:player_loc allow_embed="yes">https://www.youtube-nocookie.com/embed/${v.id}</video:player_loc>
      <video:duration>${v.duration}</video:duration>
      <video:publication_date>${new Date(v.publishedAt).toISOString()}</video:publication_date>
      <video:family_friendly>yes</video:family_friendly>
      <video:live>no</video:live>
      <video:uploader info="${config.channelUrl}">${escapeHtml(config.siteName)}</video:uploader>
    </video:video>
  </url>`).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${items}
</urlset>`;
}

/**
 * Sitemap Google Actualités. Google exige des articles de moins de 48 heures,
 * mille au maximum — au-delà, le fichier est ignoré. Le nôtre est donc
 * volontairement minuscule : uniquement ce qui vient de paraître.
 */
function newsSitemap(config, videos) {
  const limite = Date.now() - 48 * 3600 * 1000;
  const recentes = videos
    .filter((v) => v.publishedAt && new Date(v.publishedAt).getTime() >= limite)
    .slice(0, 1000);

  const corps = recentes.map((v) => `  <url>
    <loc>${config.siteUrl}/video/${v.id}/</loc>
    <news:news>
      <news:publication>
        <news:name>${escapeHtml(config.siteName)}</news:name>
        <news:language>${config.lang || 'fr'}</news:language>
      </news:publication>
      <news:publication_date>${new Date(v.publishedAt).toISOString()}</news:publication_date>
      <news:title>${escapeHtml(v.title)}</news:title>
    </news:news>
  </url>`).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${corps}
</urlset>`;
}

function sitemapIndex(config, files) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${files.map((f) => `  <sitemap><loc>${config.siteUrl}/${f}</loc><lastmod>${new Date(buildTime).toISOString().slice(0, 10)}</lastmod></sitemap>`).join('\n')}
</sitemapindex>`;
}

/** La plus récente de deux dates ; une date absente ou illisible ne compte pas. */
function plusRecente(a, b) {
  const t = (d) => { const n = d ? new Date(d).getTime() : NaN; return Number.isNaN(n) ? -1 : n; };
  return t(b) > t(a) ? b : a;
}

function sitemap(config, urls) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${config.siteUrl}${u.loc}</loc>${u.lastmod ? `<lastmod>${new Date(u.lastmod).toISOString().slice(0, 10)}</lastmod>` : ''}<changefreq>${u.freq || 'weekly'}</changefreq><priority>${u.priority || '0.6'}</priority></url>`).join('\n')}
</urlset>`;
}

// --- Build -------------------------------------------------------------------

async function main() {
  const t0 = Date.now();
  const config = JSON.parse(await fs.readFile(path.join(ROOT, 'site.config.json'), 'utf8'));
  // Les adresses des assets portent l'empreinte de leur contenu : un fichier
  // modifie change d'adresse et ne peut donc pas etre servi depuis un cache.
  config.empreintes = {
    css: await empreinte('assets/style.css'),
    js: await empreinte('assets/app.js'),
    // La page Sponsoring est autonome : elle a sa propre feuille et son
    // propre script, qui ne sont charges que par elle.
    annonceursCss: await empreinte('assets/annonceurs.css'),
    annonceursJs: await empreinte('assets/annonceurs.js'),
  };
  config.siteUrl = config.siteUrl.replace(/\/$/, '');
  config.titresGoogle = await readJson(path.join(ROOT, 'data', 'titres-google.json'), {});
  config.datesTextes = await readJson(path.join(ROOT, 'data', 'dates-textes.json'), {});

  const data = await collectData(config);
  // Textes de presentation ecrits a la main pour les videos dont la description
  // YouTube est vide. Charges ici pour etre passes au modele.
  data.presentations = await readJson(path.join(ROOT, 'data', 'presentations.json'), {});
  // Reglages d'accueil (bandeau du journal, renommages de rubriques). Ils sont
  // lus AVANT le modele : un renommage applique apres coup ne toucherait ni le
  // menu, ni les pages de rubrique, ni le fil RSS.
  const accueil = await readJson(path.join(ROOT, 'data', 'accueil.json'), {});
  if (accueil.renommages && Object.keys(accueil.renommages).length) {
    // Les renommages vivent ici plutot que dans site.config.json parce que ce
    // dernier est restaure depuis le depot a chaque publication automatique :
    // une correction ecrite la serait effacee dix minutes plus tard.
    config.display = {
      ...config.display,
      renames: { ...(config.display?.renames || {}), ...accueil.renommages },
    };
  }
  // La date de la derniere lecture REUSSIE de YouTube, pour le pied de page.
  // Jusqu'ici il affichait l'heure de construction, ce qui laissait croire a
  // une synchronisation qui n'avait pas eu lieu.
  config.synchroYouTube = data.fetchedAt || null;
  // Videos tenues hors du site a la main. La regle vit dans src/youtube.mjs ;
  // ici on ne fait que lui donner la liste, AVANT que le modele ne filtre quoi
  // que ce soit -- une exclusion declaree trop tard ne s'appliquerait a rien.
  const exclues = await readJson(path.join(ROOT, 'data', 'videos-exclues.json'), {});
  // Ce qui distingue une exclusion d'un commentaire, c'est la FORME de la clef,
  // pas son premier caractere.
  //
  // La premiere version ecartait tout ce qui commencait par un souligne, pour
  // laisser passer les clefs « _comment ». Elle a tenu jusqu'au 11 septembre
  // 2026, jour ou il a fallu ecarter la reprise courte du Flash Info du 9 :
  // son identifiant YouTube est « _TO_X94sYQY ». Les identifiants YouTube sont
  // ecrits en base64url -- onze caracteres pris dans A-Z a-z 0-9 _ et - --, et
  // un identifiant sur soixante-quatre commence donc par un souligne. Celui-la
  // aurait ete jete avec les commentaires, sans un mot dans le journal :
  // l'exclusion aurait paru faite, et le doublon serait reste sur le site.
  //
  // Un identifiant se reconnait donc a sa forme exacte. Avec une reserve, que
  // le premier essai a manquee : « _comment_jt » fait lui aussi onze
  // caracteres pris dans le meme alphabet. La forme seule ne suffit pas ; on
  // exige en plus que la clef ne soit pas un commentaire declare -- c'est-a-
  // dire qu'elle ne commence pas par « _comment ». Les deux criteres ensemble
  // ne laissent aucune ambiguite, et ce qui n'est ni l'un ni l'autre est
  // signale plutot que devine.
  const EST_IDENTIFIANT = (k) => /^[A-Za-z0-9_-]{11}$/.test(k) && !k.startsWith('_comment');
  const fichesExclues = Object.fromEntries(
    Object.entries(exclues).filter(([id]) => EST_IDENTIFIANT(id)));
  const clefsIgnorees = Object.keys(exclues)
    .filter((k) => !EST_IDENTIFIANT(k) && !k.startsWith('_'));
  if (clefsIgnorees.length) {
    warn(`data/videos-exclues.json : ${clefsIgnorees.length} clef(s) qui ne sont ni un `
      + `identifiant YouTube (11 caractères) ni un commentaire (« _… ») : `
      + `${clefsIgnorees.join(', ')}. Elles n'écartent rien.`);
  }
  yt.declarerVideosExclues(fichesExclues);

  // LES REPRISES COURTES DU RENDEZ-VOUS QUOTIDIEN.
  //
  // Michael, 18 septembre 2026, devant sa page d'accueil : « ben la tu vois
  // 2 shorts ». Chaque jour d'edition, la chaine porte deux videos : l'edition
  // complete, rangee dans la playlist, et une reprise courte pour les reseaux,
  // rangee nulle part. La reprise etant publiee la derniere, c'est elle qui
  // prenait la une.
  //
  // Le calcul se fait ICI, avant buildModel, pour la meme raison que la liste
  // manuelle juste au-dessus : une exclusion declaree apres coup ne
  // s'appliquerait a rien. Et il se fait sur les playlists BRUTES, parce qu'a
  // ce moment-la les videos ne connaissent pas encore leur rubrique.
  const reglesJT = reglesDuQuotidien(accueil);
  const idsJTdeLaPlaylist = idsDuRendezVous(data.playlists, reglesJT, slugify);
  const reprises = reprisesDuQuotidien(data.videos, reglesJT, idsJTdeLaPlaylist);
  yt.declarerReprisesDuQuotidien(reprises.map((v) => v.id));

  const { channel, categories, allVideos, byId, nav } = buildModel(config, data);

  // LE RENDEZ-VOUS QUOTIDIEN NE PARAIT QUE DANS SA RUBRIQUE ET DANS SON BANDEAU.
  //
  // Michael, 18 septembre 2026 : « pas ailleurs que dans sa categorie/son
  // bandeau ». L'accueil respectait deja la regle ; l'inventaire du meme jour,
  // fait en marquant six editions et en cherchant le marqueur dans les 1 310
  // pages produites, a montre qu'elle ne tenait nulle part ailleurs :
  //
  //   - « Tout le catalogue » (/emissions/) : les editions en tete de page 1 ;
  //   - l'ENCHAINEMENT AUTOMATIQUE : 479 pages video sur 1 106 enchainaient sur
  //     la meme edition. Une video sans rubrique enchaine sur la plus recente
  //     du catalogue, et le Flash Info l'est presque toujours ;
  //   - la page /merci/ (« les dernieres publications ») ;
  //   - les anciennes adresses (blog, les-articles/…), qui recopient le
  //     contenu de leur destination -- corrigees par ricochet.
  //
  // On MARQUE la video une fois, ici, et chaque liste lit la marque. Le calcul
  // ne se refait pas a cinq endroits qui finiraient par diverger.
  //
  // Ce qui reste INCHANGE, par decision de Michael du 18/09 : la recherche du
  // site, le flux RSS general et les sitemaps. Le Flash Info ne s'impose nulle
  // part, mais qui le cherche le trouve, et Google continue de l'indexer.
  for (const v of allVideos) v.estLeRendezVousQuotidien = estLeRendezVousQuotidien(v, reglesJT);
  const horsQuotidien = allVideos.filter((v) => !v.estLeRendezVousQuotidien);
  const nbQuotidien = allVideos.length - horsQuotidien.length;
  if (nbQuotidien) {
    log(`${nbQuotidien} edition(s) du rendez-vous quotidien : gardees dans leur rubrique, `
      + `dans le bandeau, dans la recherche et dans les sitemaps -- retirees du catalogue, `
      + `de l'enchainement automatique et de la page « merci ».`);
  }

  // On NOMME ce qu'on a ecarte. La regle assume un risque -- une vraie edition
  // oubliee de la playlist disparaitrait du site -- et ce risque n'est
  // acceptable que si l'oubli se voit le jour meme.
  if (reprises.length) {
    log(`${reprises.length} reprise(s) courte(s) du rendez-vous quotidien tenue(s) hors du site `
      + `(titre reconnu, absente de la playlist) :`);
    for (const v of reprises.slice(0, 10)) {
      log(`   ${v.id}  ${v.duration || '?'}s  ${(v.publishedAt || '').slice(0, 10)}  « ${v.title} »`);
    }
    if (reprises.length > 10) log(`   … et ${reprises.length - 10} autre(s).`);
    log(`   Si l'une d'elles est une VRAIE edition, elle n'a pas ete rangee dans la playlist `
      + `« ${[...reglesJT.slugs][0]} » sur YouTube : l'y ajouter la remet sur le site.`);
  }
  const ecartees = Object.keys(fichesExclues)
    .filter((id) => data.videos.some((v) => v.id === id));
  if (ecartees.length) {
    log(`${ecartees.length} vidéo(s) tenue(s) hors du site à la main : `
      + ecartees.map((id) => `${id} (${fichesExclues[id]})`).join(', '));
  }
  // Une exclusion qui ne correspond a aucune video du catalogue est une faute
  // de frappe : elle ne protege de rien et personne ne s'en apercevrait.
  const fantomes = Object.keys(fichesExclues).filter((id) => !ecartees.includes(id));
  if (fantomes.length) {
    warn(`data/videos-exclues.json cite ${fantomes.length} identifiant(s) absent(s) du `
      + `catalogue YouTube : ${fantomes.join(', ')}. Vérifiez l'identifiant.`);
  }
  // Les Shorts reperes par leur forme, et non par leur duree ni par leur titre.
  const verticales = data.videos.filter((v) => v.estVertical);
  if (verticales.length) {
    log(`${verticales.length} vidéo(s) verticale(s) écartée(s) du site (reprises pour les réseaux) :`);
    for (const v of verticales.slice(0, 12)) log(`   ${v.id} · ${Math.round(v.duration)} s · ${v.title}`);
  }

  if (!allVideos.length) throw new Error('Aucune vidéo récupérée : build interrompu.');
  log(`${allVideos.length} vidéos, ${categories.length} rubriques (${nav.shows.length} émissions, ${nav.themes.length} thèmes).`);

  // Présentation des rubriques. La plupart des playlists YouTube n'ont pas de
  // description : sans ce fichier, les pages de rubrique n'affichent aucun
  // texte, ni pour le visiteur ni pour Google. Un texte écrit à la main
  // l'emporte sur celui venu de YouTube.
  const textesRubriques = await readJson(path.join(ROOT, 'data', 'rubriques.json'), {});
  let ecrites = 0;
  for (const c of categories) {
    const t = textesRubriques[c.slug];
    if (typeof t === 'string' && t.trim()) { c.description = t.trim(); ecrites++; }
  }
  const muettes = categories.filter((c) => !(c.description || '').trim());
  log(`Présentations de rubriques : ${ecrites} écrites à la main, ${categories.length - ecrites - muettes.length} venues de YouTube, ${muettes.length} sans texte.`);
  if (muettes.length) {
    warn(`Rubriques sans présentation : ${muettes.map((c) => c.slug).join(', ')}`);
    // Une rubrique sans texte est invisible pour Google et muette pour le
    // visiteur. Pour en écrire la présentation il faut savoir de quoi elle
    // parle : le journal livre donc, pour chacune, son présentateur supposé et
    // ses titres les plus récents. C'est la matière qui manque, et elle n'est
    // nulle part ailleurs.
    log('Matière pour rédiger ces présentations — présentateur, nombre de vidéos, derniers titres :');
    for (const c of muettes) {
      const titres = c.videos.slice(0, 5).map((v) => `« ${truncate(v.title, 80)} »`).join(' · ');
      log(`   [${c.slug}] ${c.title} — ${c.videos.length} vidéo(s)`);
      log(`      ${titres}`);
    }
  }

  await fs.rm(DIST, { recursive: true, force: true });
  await fs.mkdir(DIST, { recursive: true });

  const ctx = { config, categories, nav, buildTime, channel };
  const urls = [];

  // Les transcriptions sont chargées AVANT les fiches de personnes, et ce
  // n'est pas un detail d'ordre : depuis le 28 aout, une video transcrite
  // compte comme « quelque chose a dire » sur la personne qui y parle. Une
  // page d'invite adossee a trois mille mots de ce qu'il a reellement dit
  // n'est pas une page vide -- c'est le contraire. Le critere reste celui
  // pose le 18 aout : du texte, pas un nombre de passages.
  //
  // La reconnaissance « ce fichier appartient a cette video » vit ici et
  // nulle part ailleurs : elle accepte l'identifiant YouTube comme le titre,
  // et la refaire une seconde fois pour les personnes aurait garanti que les
  // deux finissent par diverger.
  // Transcriptions déposées à la main dans data/transcriptions/<id>.<srt|vtt|txt>.
  // Elles ne sont ni produites ni devinées ici : sans fichier, pas de bloc.
  const lexique = await readJson(path.join(ROOT, 'data', 'lexique-transcription.json'), {});
  // Questions relues a la main (voir le _comment du fichier). Elles alimentent
  // le sommaire de repli des pages video quand la description YouTube n'a pas
  // de chapitres. Fichier absent = pas de bloc, et rien ne casse.
  const questionsRelues = await readJson(path.join(ROOT, 'data', 'questions-transcriptions.json'), {});
  delete questionsRelues._comment;
  const transcriptions = new Map();
  const sansVideo = [];
  try {
    const dossier = path.join(ROOT, 'data', 'transcriptions');
    for (const nom of await fs.readdir(dossier)) {
      const ext = path.extname(nom).toLowerCase();
      if (!['.srt', '.vtt', '.txt'].includes(ext)) continue;
      const base = path.basename(nom, ext);
      // Le fichier peut être nommé par l'identifiant de la vidéo, ou tout
      // simplement par son titre : les outils de transcription reprennent le
      // titre, et renommer mille fichiers à la main n'a pas de sens.
      const id = allVideos.some((v) => v.id === base)
        ? base
        : (allVideos.find((v) => normKey(v.title) === normKey(base))
          || (normKey(base).length > 20
            ? allVideos.find((v) => normKey(v.title).startsWith(normKey(base)))
            : null))?.id;
      if (!id) { sansVideo.push(nom); continue; }
      const t = lireTranscription(await readText(path.join(dossier, nom)), {
        corrections: lexique.corrections || {}, extension: ext,
      });
      if (t) transcriptions.set(id, t);
    }
  } catch { /* dossier absent : rien à faire */ }
  if (sansVideo.length) {
    warn(`${sansVideo.length} fichier(s) de transcription sans vidéo correspondante — renommez-les avec l'identifiant YouTube ou le titre exact :`);
    sansVideo.forEach((n) => warn(`   ${n}`));
  }
  if (transcriptions.size) {
    const mots = [...transcriptions.values()].reduce((n, t) => n + t.mots, 0);
    log(`${transcriptions.size} transcription(s) chargée(s), ${mots.toLocaleString('fr-FR')} mots au total.`);
  }


  // Fiches des invités et des présentateurs. Les données de Search Console
  // montrent que l'essentiel des recherches menant au site sont des recherches
  // de noms : ce sont ces pages qui leur répondent.
  const fichesManuelles = await readJson(path.join(ROOT, 'data', 'personnes.json'), {});
  const { personnes, presentateurParRubrique, fichesOrphelines } =
    collecterPersonnes(categories, allVideos, fichesManuelles,
                       new Set(transcriptions.keys()));
  if (fichesOrphelines?.length) {
    warn(`${fichesOrphelines.length} fiche(s) de personnes.json ne correspondent à personne `
      + `— orthographe à vérifier : ${fichesOrphelines.join(', ')}`);
  }
  ctx.presentateurParRubrique = presentateurParRubrique;

  const personnesParVideo = new Map();
  for (const p of personnes) {
    for (const v of p.videos) {
      if (!personnesParVideo.has(v.id)) personnesParVideo.set(v.id, []);
      personnesParVideo.get(v.id).push(p);
    }
  }
  ctx.personnesParVideo = personnesParVideo;



  // Grille des programmes du canal 14, si un export est présent.
  const grilleBrute = await readJson(path.join(ROOT, 'data', 'grille.json'), null);
  const grilleEmissions = await readJson(path.join(ROOT, 'data', 'grille-emissions.json'), {});
  const grille = grilleBrute
    ? prepareGrille(grilleBrute, {
      emissions: grilleEmissions,
      index: indexerVideos(allVideos),
      aujourdhui: jourIsrael(new Date(buildTime)),
      arrondi: config.tv?.arrondiMinutes ?? 5,
      // La régie exporte sept jours ; on n'en montre que trois tant que la
      // fiabilité de J-3 à J-6 n'a pas été mesurée. Voir prepareGrille.
      joursAffiches: config.tv?.joursAffiches ?? 3,
      smartTitre: (t) => smartTitle(t, config.display?.properNouns || []),
      rubriques: categories.map((c) => ({ slug: c.slug, title: c.title })),
    })
    : null;
  ctx.grille = grille;
  if (grille) nav.grille = true;   // fait apparaître l'entrée « Grille TV » dans le menu

  // --- Programmes diffusés mais non produits par Tandem TV -------------------
  //
  // Ils n'ont aucune vidéo dans le catalogue : sans cette page, ils occupent
  // l'antenne plusieurs fois par jour et n'existent nulle part sur le site.
  // On les regroupe par source — une chaîne peut fournir plusieurs émissions —
  // et on lit dans la grille leur rythme réel de diffusion.
  const dossierPart = await readJson(path.join(ROOT, 'data', 'partenaires.json'), null);
  const partenaires = [];
  if (dossierPart?.sources) {
    const fiches = data.partenaires || {};

    // Occurrences par identifiant de programme, horaires et clips confondus.
    const passages = new Map();
    const ajouter = (id, date, heure) => {
      if (!id) return;
      if (!passages.has(id)) passages.set(id, []);
      passages.get(id).push([date, heure]);
    };
    if (grille) {
      for (const j of grille.jours) {
        for (const p of j.programmes) {
          if (p.type === 'programme') ajouter(p.id, j.date, p.heure);
          else if (p.type === 'clips') for (const id of p.ids || []) ajouter(id, j.date, p.heure || '');
        }
      }
    }
    const nbJours = grille?.jours?.length || 1;

    for (const [cle, src] of Object.entries(dossierPart.sources)) {
      const fiche = fiches[cle] || null;
      const reseau = /instagram\.com/i.test(src.url || '') ? 'instagram'
        : (/youtube\.com/i.test(src.url || '') ? 'youtube' : 'web');

      const programmes = (src.programmes || []).map((id) => ({
        id,
        nom: grilleEmissions[id]?.nom || String(id).replace(/_/g, ' '),
        passages: (passages.get(id) || []).length,
      }));

      const tous = (src.programmes || []).flatMap((id) => passages.get(id) || []);
      const avecHeure = tous.filter(([, h]) => h).sort((a, b) => (a[0] + a[1] < b[0] + b[1] ? -1 : 1));

      partenaires.push({
        cle,
        // Ce qui est saisi à la main l'emporte : Michael connaît ses partenaires
        // mieux que la fiche YouTube, qui est parfois vide ou mal tenue.
        // Dernier recours si YouTube n'a rien rendu : le nom de l'émission
        // elle-même, toujours plus parlant qu'un identifiant technique.
        nom: src.nom || fiche?.title || programmes[0]?.nom || cle,
        // Quand le nom affiché n'est pas celui de la chaîne d'origine — deux
        // émissions de Radio Shalom présentées séparément, par exemple — on dit
        // d'où elles viennent, sinon le texte repris de YouTube parle d'une
        // maison que rien ne nomme sur la fiche.
        source: (src.nom && fiche?.title && src.nom !== fiche.title) ? fiche.title : '',
        url: src.url || '',
        reseau,
        avatar: src.image || fiche?.avatar || '',
        description: src.description || excerpt(fiche?.description || '', 240),
        abonnes: fiche?.subscribers || 0,
        programmes,
        passages: tous.length,
        parJour: tous.length / nbJours,
        prochains: avecHeure.slice(0, 40),
        // Certaines sources n'ont volontairement pas de texte : inutile de le
        // rappeler à chaque construction, un avertissement qu'on ignore finit
        // par masquer ceux qui comptent.
        texteFacultatif: Boolean(src.texteFacultatif),
      });
    }

    // Les plus présents à l'antenne d'abord : c'est l'ordre que produirait un
    // téléspectateur à qui on demanderait qui il voit le plus souvent.
    partenaires.sort((a, b) => b.passages - a.passages || a.nom.localeCompare(b.nom, 'fr'));
  }
  ctx.partenaires = partenaires;
  // Index programme → source, pour que la grille puisse nommer, illustrer et
  // relier ce qu'elle diffuse sans le produire.
  const externes = new Map();
  for (const p of partenaires) {
    for (const e of p.programmes) externes.set(e.id, { cle: p.cle, nom: p.nom, avatar: p.avatar });
  }
  ctx.externes = externes;

  // --- Prochaines diffusions ------------------------------------------------
  //
  // La grille sait quand chaque programme repasse. Jusqu'ici cette information
  // ne vivait que sur la page grille ; elle a bien plus de valeur là où le
  // visiteur se trouve déjà — sur la page d'une vidéo qu'il vient de regarder,
  // ou sur celle d'une émission qu'il suit. C'est ce qui distingue un catalogue
  // d'un programme de télévision : savoir quand ça repasse.
  //
  // On ne pose sur chaque page que les créneaux qui la concernent : quelques
  // dizaines d'octets, là où embarquer la grille entière coûterait 5 ko par page.
  const diffusionsVideo = new Map();
  const diffusionsRubrique = new Map();
  if (grille) {
    for (const j of grille.jours) {
      for (const p of j.programmes) {
        if (p.type !== 'programme' || !p.heure) continue;
        const creneau = [j.date, p.heure, p.fixe ? 1 : 0];
        if (p.videoId) {
          if (!diffusionsVideo.has(p.videoId)) diffusionsVideo.set(p.videoId, []);
          diffusionsVideo.get(p.videoId).push(creneau);
        }
        if (p.rubrique) {
          if (!diffusionsRubrique.has(p.rubrique)) diffusionsRubrique.set(p.rubrique, []);
          diffusionsRubrique.get(p.rubrique).push([...creneau, p.titre || '']);
        }
      }
    }
    const tri = (a, b) => (a[0] + a[1] < b[0] + b[1] ? -1 : 1);
    for (const v of diffusionsVideo.values()) v.sort(tri);
    for (const v of diffusionsRubrique.values()) v.sort(tri);
    log(`Prochaines diffusions : ${diffusionsVideo.size} vidéo(s) et ${diffusionsRubrique.size} rubrique(s) annoncent leur passage à l'antenne.`);
  }
  ctx.diffusionsVideo = diffusionsVideo;
  ctx.diffusionsRubrique = diffusionsRubrique;

  // --- Ordre des rubriques --------------------------------------------------
  //
  // Michael, 10 août 2026 : « je trierai d'abord par les émissions
  // actuellement diffusées, ensuite par nombre de vidéos par émission ».
  //
  // « Actuellement diffusée » se lit dans la grille du canal 14, pas dans les
  // dates de publication YouTube : une émission peut n'avoir rien publié
  // depuis des mois et passer à l'antenne cette semaine. C'est un fait
  // vérifiable, pas un jugement sur la vitalité d'une rubrique — d'où le refus,
  // plus haut, de trier en « archives » et « à l'antenne ».
  //
  // Ce tri arrive ici, et pas au moment où `nav` est construit, pour une raison
  // simple : la grille n'est lue qu'après. On réordonne donc les listes déjà
  // constituées, sans toucher à leur contenu.
  const ordreAlpha = (a, b) => a.title.localeCompare(b.title, 'fr', { sensitivity: 'base' });
  // Les listes exhaustives passent en ordre alphabétique : sur 76 rubriques,
  // c'est le seul ordre où le visiteur qui cherche « Guide en Tandem » sait
  // d'avance où regarder. L'ordre par activité n'a de sens que sur une liste
  // courte, or celle-ci ne l'est pas.
  nav.showsIndex = [...nav.showsIndex].sort(ordreAlpha);
  nav.themesIndex = [...nav.themesIndex].sort(ordreAlpha);

  // Le menu déroulant « Émissions » ne garde QUE ce qui passe à l'antenne.
  //
  // Michael, 10 août 2026. Le menu cesse d'être un palmarès calculé pour
  // devenir un fait : voici ce que la chaîne diffuse en ce moment. Tout le
  // reste est à un clic, sur une page qui s'annonce comme exhaustive.
  //
  // Le risque était qu'une émission hebdomadaire sorte du menu les semaines
  // creuses, faisant changer la navigation toute seule. Vérifié sur les 15
  // journées de grille disponibles le 10 août, en fenêtre glissante de 3 et de
  // 7 jours : le même ensemble de 7 rubriques à chaque fois, sans exception.
  //
  // Les thèmes (Gaza, Antisémitisme, Iran…) ne sont pas des rendez-vous
  // d'antenne : leur menu garde la règle d'origine, sans quoi il se viderait.
  // À l'intérieur, la plus fraîche d'abord — Michael, 10 août : « si la dernière
  // vidéo publiée est une interview de Jérôme, il vient en première position ».
  // `categories` trie déjà les vidéos de chaque rubrique du plus récent au plus
  // ancien : la date à comparer est donc celle de la première.
  const derniereVideo = (c) => c.videos[0]?.publishedAt || '';
  const plusRecenteDAbord = (a, b) => (derniereVideo(b) < derniereVideo(a) ? -1
    : derniereVideo(b) > derniereVideo(a) ? 1 : ordreAlpha(a, b));
  if (diffusionsRubrique.size) {
    const aLAntenne = nav.shows.filter((c) => diffusionsRubrique.has(c.slug)).sort(plusRecenteDAbord);
    if (aLAntenne.length) {
      nav.menuShows = aLAntenne;
      log(`Menu « Émissions » : ${aLAntenne.length} rubrique(s) à l'antenne, la plus fraîche d'abord — `
        + aLAntenne.map((c) => `${c.title} (${derniereVideo(c).slice(0, 10)})`).join(', '));
    }
  }
  nav.menuThemes = [...nav.menuThemes].sort(ordreAlpha);

  // --- Historique de diffusion ---------------------------------------------
  //
  // Ce que la chaîne a réellement diffusé, relu dans l'archive nocturne. À la
  // différence de tout le reste du site, cette information ne peut pas être
  // reconstituée après coup : elle n'existe que parce qu'on la conserve depuis
  // le 2 août 2026.
  const archive = await lireArchive(path.join(ROOT, 'data', 'grille-archive'), {
    emissions: grilleEmissions,
    index: indexerVideos(allVideos),
    smartTitre: (t) => smartTitle(t, config.display?.properNouns || []),
    rubriques: categories.map((c) => ({ slug: c.slug, title: c.title })),
    joursMax: config.tv?.historiqueJours ?? 120,
  });
  ctx.archive = archive;
  if (archive.jours) {
    log(`Historique de diffusion : ${archive.jours} journée(s) archivée(s) du ${archive.premier} au ${archive.dernier} — ${archive.parVideo.size} vidéo(s) avec un passage daté.`);
  }
  // Les pages de sujet sont declarees sous « sujets/ » dans site.config.json.
  // Une seule ligne les fait apparaitre au menu : leur simple existence.
  if ((config.pages || []).some((pg) => pg.slug.startsWith('sujets/'))) nav.sujets = true;
  if (partenaires.length) nav.partenaires = true;

  // Medias amis (une radio, un groupe Telegram…). Distinct des producteurs
  // ci-dessus : aucun programme n'est echange, c'est un partenariat editorial.
  const medias = await readJson(path.join(ROOT, 'data', 'partenaires-medias.json'), null);
  if (medias?.partenaires?.length) { nav.medias = true; ctx.medias = medias; }

  // Le menu est complet a partir d'ici. Tout ce qui s'ecrit avant sort avec un
  // menu tronque -- d'ou le deplacement des fiches d'invites, qui etaient
  // generees bien plus haut.
  MENU_FIGE = true;
  if (PAGES_AVANT_MENU.length) {
    warn(`${PAGES_AVANT_MENU.length} page(s) ecrite(s) avant que le menu soit complet `
      + `(${PAGES_AVANT_MENU.slice(0, 3).join(', ')}) : leur menu est incomplet.`);
  }

  if (personnes.length) {
    await writePage('/invites/', R.personIndexPage({ ...ctx, personnes }));
    urls.push({ loc: '/invites/', freq: 'weekly', priority: '0.6' });
    for (const personne of personnes) {
      await writePage(`/invites/${personne.slug}/`, R.personPage({ ...ctx, personne }));
      urls.push({
        loc: `/invites/${personne.slug}/`,
        freq: 'monthly',
        priority: '0.6',
        lastmod: plusRecente(personne.videos[0]?.publishedAt, config.datesTextes?.fiches?.[personne.slug]),
      });
    }
    log(`${personnes.length} fiche(s) d'invités ou de présentateurs : ${personnes.slice(0, 6).map((p) => `${p.nom} (${p.videos.length})`).join(', ')}…`);
  }
  if (grille) {
    const relies = grille.jours.flatMap((j) => j.programmes).filter((p) => p.videoId).length;
    const a = grille.apparies;
    log(`Grille TV : ${grille.jours.length} journée(s), ${grille.total} programme(s), ${relies} relié(s) à une vidéo du site (${a.titre} par le titre, ${a.rubrique} par la rubrique).`);
    if (grille.sansCatalogue.length) {
      log(`${grille.sansCatalogue.length} programme(s) extérieur(s) sans replay, ce qui est normal : ${grille.sansCatalogue.join(', ')}`);
    }
    if (grille.nonApparies.length) {
      warn(`${grille.nonApparies.length} diffusion(s) d'une production Tandem TV sans vidéo correspondante — les 12 premières :`);
      for (const x of grille.nonApparies.slice(0, 12)) warn(`   ${x}`);
    }
    if (grille.orphelines.length) {
      warn(`${grille.orphelines.length} rubrique(s) de la grille pointent vers une adresse qui n'existe plus (playlist renommée ?). Le rattachement s'est fait par le nom de l'émission ; corrigez le champ « site » dans data/grille-emissions.json :`);
      for (const o of grille.orphelines) warn(`   ${o}`);
    }
    if (grille.perimee) warn("Grille TV périmée : l'export ne couvre plus aucune journée à venir.");
    const inconnus = [...new Set(grilleBrute.rows.map((r) => r.channel_id))].filter((id) => !grilleEmissions[id]);
    if (inconnus.length) warn(`Programmes sans nom d'affichage dans data/grille-emissions.json : ${inconnus.join(', ')}`);
    await writePage('/grille/', R.grillePage({ ...ctx, grille }));
    urls.push({ loc: '/grille/', freq: 'daily', priority: '0.8' });
  }

  // Accueil.
  //
  // Le chapeau vient de content/accueil.md : la page d'accueil ne contenait
  // aucune phrase rédigée, ce qui la rendait muette pour un visiteur qui
  // arrive de Google sans connaître la chaîne — et quasi vide pour Google
  // lui-même. Supprimer le fichier fait simplement disparaître le bloc.
  let introHtml = '';
  const introMd = await readText(path.join(ROOT, 'content', 'accueil.md'));
  if (introMd && introMd.trim()) introHtml = markdownToHtml(introMd.trim());

  // Portrait du présentateur en tête de chaque rangée d'émission.
  // Rapprochement insensible aux accents : le nom retenu pour l'affichage
  // (« Jérôme Haas ») n'est pas toujours celui lu dans le titre de la rubrique.
  const sansAccents = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const parNom = new Map(personnes.map((p) => [sansAccents(p.nom), p]));
  const personneParRubrique = new Map();
  for (const [slug, nom] of presentateurParRubrique) {
    const p = parNom.get(sansAccents(nom));
    if (p) personneParRubrique.set(slug, p);
  }

  if (partenaires.length) {
    await writePage('/autres-programmes/', R.partenairesPage({ ...ctx }));
    urls.push({ loc: '/autres-programmes/', freq: 'weekly', priority: '0.7' });
    const sansTexte = partenaires.filter((p) => !p.description && !p.texteFacultatif).map((p) => p.nom);
    log(`Autres programmes : ${partenaires.length} source(s), ${partenaires.reduce((n, p) => n + p.programmes.length, 0)} émission(s), ${partenaires.reduce((n, p) => n + p.passages, 0)} passage(s) dans la grille.`);
    if (sansTexte.length) warn(`${sansTexte.length} source(s) sans texte de présentation : ${sansTexte.join(', ')}`);
  }

  if (ctx.medias) {
    await writePage('/partenaires/', R.partenairesMediasPage({ ...ctx }));
    urls.push({ loc: '/partenaires/', freq: 'monthly', priority: '0.6' });
    log(`Partenaires médias : ${ctx.medias.partenaires.length} média(s) présenté(s).`);
  }

  // Le rendez-vous quotidien, s'il y en a un. La rubrique est designee dans
  // site.config.json (home.jt) par son adresse, pas devinee d'apres son titre :
  // « JT », « journal » et « edition » apparaissent dans trop de titres pour
  // qu'une recherche par mot soit sure.
  // Les reglages de l'accueil vivent dans data/accueil.json, PAS dans
  // site.config.json : la publication automatique restaure ce dernier depuis
  // le depot a chaque passage (pour ne jamais publier une modification locale
  // par accident), et un reglage ecrit la serait efface dix minutes plus tard.
  // Plusieurs adresses peuvent etre proposees pour la rubrique du journal : la
  // premiere qui existe l'emporte. C'est ce qui permet de renommer la playlist
  // sur YouTube -- et donc de changer son adresse -- sans que le bandeau
  // disparaisse sans bruit le jour ou Michael s'en occupe.
  const slugsJT = [accueil.jt?.rubrique].flat().filter(Boolean).map((x) => String(x).trim());
  const rubriqueJT = slugsJT.map((s2) => categories.find((c) => c.slug === s2)).find(Boolean) || null;
  if (slugsJT.length && !rubriqueJT) {
    warn(`data/accueil.json désigne ${slugsJT.map((x) => `« ${x} »`).join(' ou ')} comme rubrique du `
      + "journal quotidien, mais aucune rubrique ne porte ces adresses. Le bandeau ne s'affichera pas.");
  }

  // Les reprises courtes, elles, ont deja ete ecartees et nommees plus haut,
  // avant la construction du modele. Rien a refaire ici : une regle, un
  // endroit.
  // Les editions du Flash Info sont lues ICI, et pas plus bas pres de la
  // page /flash/, parce que l'accueil en a besoin AVANT : son bandeau
  // quotidien les affiche. La page /flash/ reutilise la meme liste.
  const editionsFlash = [];
  try {
    const dossierFlash = path.join(ROOT, 'data', 'flash');
    for (const nom of (await fs.readdir(dossierFlash)).sort()) {
      if (!nom.endsWith('.json')) continue;
      const e = await readJson(path.join(dossierFlash, nom), null);
      if (e && e.slug) editionsFlash.push(e);
    }
  } catch (err) {
    if (err?.code !== 'ENOENT') warn(`Flash Info : ${err.message}`);
  }
  await writePage('/', R.homePage({
    ...ctx, latest: allVideos, personnes, personneParRubrique, introHtml,
    jt: rubriqueJT, jtEditions: accueil.jt?.editions, reglesJT, editionsFlash,
  }));
  urls.push({ loc: '/', freq: 'daily', priority: '1.0', lastmod: allVideos[0]?.publishedAt });

  // Catalogue complet (sous /emissions/), paginé
  const allPages = paginate(horsQuotidien, PER_PAGE);
  for (const [i, pageVideos] of allPages.entries()) {
    const page = i + 1;
    const route = page === 1 ? '/emissions/' : `/emissions/page/${page}/`;
    await writePage(route, R.groupIndexPage({
      ...ctx, group: 'shows', items: nav.showsIndex, videos: pageVideos, page, totalPages: allPages.length,
    }));
    urls.push({ loc: route, freq: 'daily', priority: page === 1 ? '0.9' : '0.4' });
  }

  // Index des thèmes
  await writePage('/themes/', R.groupIndexPage({
    ...ctx, group: 'themes', items: nav.themesIndex, rows: nav.themes, videos: null, page: 1, totalPages: 1,
  }));
  urls.push({ loc: '/themes/', freq: 'weekly', priority: '0.8' });

  // Une page (paginée) par rubrique
  for (const category of categories) {
    // Un flux par rubrique : on suit un rendez-vous précis sans recevoir toute
    // la chaîne. Coût nul, et c'est un canal que personne ne peut nous couper.
    await writeFile(`emissions/${category.slug}/rss.xml`, rssFeed(config, category.videos, {
      title: `${config.siteName} — ${category.title}`,
      path: `/emissions/${category.slug}/rss.xml`,
      description: category.description
        ? truncate(category.description, 400)
        : `Toutes les vidéos de la rubrique « ${category.title} » sur ${config.siteName}.`,
    }));

    const pages = paginate(category.videos, PER_PAGE);
    for (const [i, pageVideos] of pages.entries()) {
      const page = i + 1;
      const route = page === 1 ? `/emissions/${category.slug}/` : `/emissions/${category.slug}/page/${page}/`;
      await writePage(route, R.categoryPage({
        ...ctx, category, videos: pageVideos, page, totalPages: pages.length,
      }));
      urls.push({ loc: route, freq: 'weekly', priority: page === 1 ? '0.8' : '0.4', lastmod: category.videos[0]?.publishedAt });
    }
  }

  // Une page par vidéo
  let pagesQuiEst = 0;
  let pagesQuestions = 0;
  // LE RAPPROCHEMENT SUJETS <-> VIDEOS, CALCULE UNE SEULE FOIS.
  //
  // 19/09. Hier, le maillage n'allait que dans un sens : les pages de sujet
  // pointaient vers les videos. L'inverse manquait, et c'est le sens qui
  // compte le plus -- les pages video sont indexees et visitees, les pages de
  // sujet ne recevaient que deux a neuf liens, tous venus d'une autre page de
  // sujet. Search Console, ce matin : Cesaree, Jerusalem hors les murs et le
  // doigt de la Galilee sont « Discovered - currently not indexed ». Google
  // les connait, les a vues dans le sitemap, et juge qu'elles ne valent pas la
  // place. Des liens depuis de vraies pages sont exactement ce qui manque.
  //
  // Le calcul monte donc avant la boucle des pages video, et sert aux deux.
  const indexSujets = indexerTranscriptions(transcriptions);
  const pagesSujets = (config.pages || [])
    .filter((pg) => (pg.slug || '').startsWith('sujets/'));
  const videosParSujet = new Map();
  const sujetsParVideo = new Map();
  if (indexSujets.total) {
    for (const pg of pagesSujets) {
      const trouvees = videosDuSujet(pg, indexSujets, { max: 6 });
      videosParSujet.set(pg.slug, trouvees);
      // Une video ne renvoie qu'au sujet qui la revendique le plus fort : deux
      // renvois sous une meme video se contrediraient.
      for (const r of trouvees) {
        // Le renvoi affirme que la video PARLE de ce sujet : elle doit en
        // prononcer le mot, pas seulement partager son vocabulaire.
        if ((r.tete || 0) < MINI_TETE_RENVOI) continue;
        const mieux = sujetsParVideo.get(r.id);
        if (!mieux || r.score > mieux.score) {
          sujetsParVideo.set(r.id, { slug: pg.slug, titre: pg.title, score: r.score });
        }
      }
    }
  }

  for (const video of allVideos) {
    const cat = video.playlists?.[0];
    const pool = cat ? categories.find((c) => c.slug === cat.slug).videos : allVideos;
    // « A suivre » et l'enchainement automatique. Le Flash Info n'y entre pas
    // -- sauf quand on regarde justement une edition : la suite naturelle
    // d'une edition est l'edition voisine, et on est alors DANS sa rubrique.
    const related = pool
      .filter((v) => v.id !== video.id)
      .filter((v) => video.estLeRendezVousQuotidien || !v.estLeRendezVousQuotidien)
      .slice(0, 8);
    // On COMPTE les pages qui portent « Qui est … ? », au lieu de l'estimer.
    //
    // 18/09/2026. Le bloc ne s'affiche que si la chaine a vraiment dit quelque
    // chose de la personne (fiche ecrite a la main, ou presentation tiree
    // d'une autre video). Combien de pages en beneficient reellement, seul un
    // build sur les VRAIES donnees peut le dire : en demonstration, les titres
    // sont fictifs et aucun nom n'y est reconnu. Le journal le dira donc a
    // chaque publication -- et si le compte est bas, c'est data/personnes.json
    // qu'il faut nourrir, en commencant par les dix noms que Search Console
    // montre comme cherches.
    const htmlVideo = R.videoPage({
      ...ctx, video, related, transcription: transcriptions.get(video.id) || null,
      sujet: sujetsParVideo.get(video.id) || null,
      questions: questionsRelues[video.id] || null,
    });
    if (htmlVideo.includes('class="qui-est"')) pagesQuiEst++;
    if (htmlVideo.includes('chapters-questions')) pagesQuestions++;
    await writePage(`/video/${video.id}/`, htmlVideo);
    urls.push({ loc: `/video/${video.id}/`, freq: 'monthly', priority: '0.7', lastmod: plusRecente(video.publishedAt, config.datesTextes?.videos?.[video.id]) });
  }
  log(`« Les questions posées » : ${pagesQuestions} page(s) vidéo sur ${allVideos.length} `
    + `(bloc de repli, affiché seulement quand la description YouTube n'a pas de chapitres).`);
  log(`« Qui est … ? » : ${pagesQuiEst} page(s) vidéo sur ${allVideos.length} portent le bloc `
    + `(${Math.round((100 * pagesQuiEst) / Math.max(1, allVideos.length))} %).`);
  if (pagesQuiEst === 0 && allVideos.length > 50) {
    warn("Aucune page vidéo ne porte « Qui est … ? ». Le bloc exige qu'on sache quelque chose "
      + "de la personne : renseignez « role » ou « texte » dans data/personnes.json.");
  }

  // Pages éditoriales (Markdown) — la liste est pilotée par site.config.json
  const contentDir = path.join(ROOT, 'content');
  // MAILLAGE SUJETS -> VIDEOS.
  //
  // Mesure du 18/09 : les dix-neuf pages de sujet recevaient entre deux et
  // neuf liens internes, TOUS depuis une autre page de sujet, et
  // « /sujets/histoire-de-jerusalem/ » ne pointait vers aucune video, aucune
  // emission, aucun invite. Un ilot ferme a cote d'un catalogue de 1 022
  // transcriptions sur les memes sujets.
  //
  // L'index se construit une seule fois, a partir des transcriptions DEJA
  // chargees : aucun fichier n'est relu.
  let liensSujets = 0;
  const sujetsEcrits = [];
  // Photographies d'ouverture. Ce fichier n'est jamais écrit à la main : il est
  // produit par publication/recuperer-images.js, qui interroge Wikimedia
  // Commons, vérifie la licence, télécharge l'image et recopie ici le nom de
  // l'auteur, la licence et le lien source. Une page sans photo n'a pas
  // d'entrée : c'est un fichier facultatif, et son absence n'est pas une
  // erreur.
  const photosSujets = await readJson(path.join(ROOT, 'data', 'photos-sujets.json'), {});
  // LE REGISTRE DU RAYONNEMENT (pilier 4). Lu une seule fois, pour toutes les
  // pages. Un registre absent ou abime ne doit PAS faire echouer la
  // construction du site : la page se contente alors de dire qu'elle est vide.
  // Mais le defaut est CRIE, sinon une rubrique vide passerait pour un choix.
  const registreRay = await readJson(
    path.join(ROOT, 'data', 'rayonnement', 'registre.json'), { references: [] },
  );
  const rayDefauts = (registreRay.references || [])
    .flatMap((r) => ray.valider(r).map((m) => `${r.id || '?'} : ${m}`));
  if (rayDefauts.length) {
    warn(`data/rayonnement/registre.json : ${rayDefauts.length} defaut(s) -- `
      + rayDefauts.slice(0, 3).join(' ; '));
  }
  const rayPubliables = ray.pourLeSite(registreRay.references || []);
  const rayIndic = ray.indicateurs(registreRay.references || []);
  // Les memes faits, lus pour les annonceurs : la page /sponsoring/ en a besoin
  // (section « Pourquoi communiquer sur Tandem TV »), et elle les prend ici
  // plutot que de les ecrire a la main -- un argument de vente chiffre qui
  // vieillit est un argument qui mentira.
  ctx.rayonnement = ray.dossier(registreRay.references || []);
  // LES LOGOS DES MEDIAS, s'ils ont ete telecharges (tools/logos-rayonnement.mjs).
  // On lit le DOSSIER, pas une liste ecrite a la main : ajouter un logo suffit
  // a le faire apparaitre, en retirer un fait revenir le monogramme. Rien a
  // tenir a jour, donc rien qui puisse mentir.
  const rayLogos = new Map();
  try {
    for (const nom of await fs.readdir(path.join(ROOT, 'assets', 'medias', 'rayonnement'))) {
      const domaine = nom.replace(/\.[a-z0-9]+$/i, '');
      if (domaine) rayLogos.set(domaine, nom);
    }
  } catch { /* dossier absent : tout le monde garde son monogramme */ }
  const photosOrphelines = Object.keys(photosSujets)
    .filter((slug) => !(config.pages || []).some((p) => p.slug === slug));
  if (photosOrphelines.length) {
    warn(`data/photos-sujets.json décrit ${photosOrphelines.length} photo(s) pour des pages `
      + `qui n'existent pas : ${photosOrphelines.join(', ')}. Elles ne s'afficheront nulle part.`);
  }
  // Pages juridiques pour l'app (Confidentialite, Mentions legales), en
  // markdown, notes deja remplies.
  const pagesApp = [];
  for (const pg of config.pages || []) {
    let md;
    try {
      md = await fs.readFile(path.join(contentDir, `${pg.slug}.md`), 'utf8');
    } catch {
      warn(`Page « ${pg.title} » ignorée : content/${pg.slug}.md est introuvable.`);
      continue;
    }
    const analyticsNote = config.analytics?.cloudflareToken
      ? "La fréquentation du site est mesurée avec **Cloudflare Web Analytics**. Cet outil ne dépose aucun cookie, n'utilise pas d'empreinte numérique et ne permet pas de vous identifier ni de vous suivre d'un site à l'autre. Il compte les pages vues et les provenances, de façon agrégée."
      : "Aucun outil de mesure d'audience n'est actif à ce jour. Si nous en installons un, ce sera une solution respectueuse de la vie privée, sans cookie et sans identification individuelle, et cette page sera mise à jour en conséquence.";
    const pushNote = config.push?.oneSignalAppId
      ? "Le site propose de vous prévenir des nouvelles vidéos par notification du navigateur. **Rien ne se déclenche sans votre accord explicite** : tant que vous n'avez pas accepté, aucun identifiant n'est créé. Si vous acceptez, votre navigateur génère un identifiant technique anonyme, confié à notre prestataire **OneSignal**, qui achemine les notifications. Cet identifiant n'est associé ni à votre nom, ni à votre adresse électronique — nous ne les connaissons pas. Vous pouvez retirer cette autorisation à tout moment dans les réglages de votre navigateur, sans avoir à nous en informer. Voir la [politique de confidentialité de OneSignal](https://onesignal.com/privacy_policy)."
      : "Le site n'envoie aucune notification.";
    const newsletterNote = config.newsletter?.formId
      ? "Le site propose de recevoir les nouvelles vidéos par courrier électronique. **L'inscription est volontaire** : seule l'adresse que vous saisissez vous-même est enregistrée, et rien d'autre — ni nom, ni suivi de navigation. Elle est confiée à notre prestataire d'expédition **Kit** (Kit.com, ex-ConvertKit), qui l'utilise uniquement pour acheminer ces envois. Nous ne la cédons, ne la louons et ne la vendons à personne. Chaque message contient un lien de désinscription qui prend effet immédiatement ; vous pouvez aussi nous écrire pour être retiré de la liste. Voir la [politique de confidentialité de Kit](https://kit.com/privacy)."
      : "Le site ne propose pas de lettre d'information et ne collecte aucune adresse électronique.";
    // {{rendezvous}} — les emissions encore a l'antenne, calculees a chaque
    // construction. Michael, 28 aout 2026 : « dans les rdv de la chaine ne mets
    // que les chaines des 4 derniers mois, le reste dans Toutes les emissions ».
    // Une liste ecrite a la main aurait vieilli des la premiere emission
    // arretee, et personne ne s'en serait apercu. Ici elle se corrige seule :
    // une rubrique qui cesse de publier disparait toute seule au bout de
    // quatre mois, et une nouvelle apparait des sa premiere video.
    const RENDEZ_VOUS_MOIS = 4;
    const limiteRdv = buildMs - RENDEZ_VOUS_MOIS * 30.44 * 86_400_000;
    const rendezVous = (nav.shows || [])
      .filter((c) => c.videos[0]?.publishedAt
        && Date.parse(c.videos[0].publishedAt) >= limiteRdv)
      .map((c) => `- **[${c.title}](/emissions/${c.slug}/)**`
        + ` — ${c.videos.length} vidéo${c.videos.length > 1 ? 's' : ''}`)
      .join('\n');
    // {{video:IDENTIFIANT}} — la vignette de l'emission, dans la page du sujet.
    //
    // Michael, 28 aout 2026 : « pourquoi ne pas mettre le lien vers la video
    // dans les sujets (avec la vignette) pour illustrer ». Une page de sujet
    // sans image, c'est exactement le defaut qu'on venait de reparer sur les
    // anciennes adresses : Google n'a rien a montrer, et le lecteur non plus.
    //
    // On reutilise la vignette du site (videoCard), pas une image ecrite a la
    // main : titre, duree, date et rubrique restent justes tout seuls.
    //
    // Le remplacement se fait APRES la conversion Markdown. Injecter du HTML
    // avant, c'est laisser le convertisseur l'emballer dans un paragraphe.
    const cartes = [];
    // La PREMIERE video d'une page de sujet devient une image d'ouverture large,
    // pas une vignette dans une grille.
    //
    // Michael, 1er septembre : « pour les images je n'ai rien d'autre que les
    // videos elles-memes ». Les emissions sont tournees en studio -- une image
    // extraite d'une video montre un presentateur, pas un site -- et les fonds
    // projetes derriere lui appartiennent a des tiers. En revanche, les
    // vignettes YouTube de la chaine lui appartiennent, existent deja en
    // 1280x720, et sont composees pour donner envie. C'est la seule source
    // d'images disponible sans droits a demander ni fichier a telecharger.
    //
    // 2 septembre : quand la page a une PHOTOGRAPHIE libre de droits, c'est
    // elle qui ouvre -- elle montre le lieu, pas le plateau. La video reprend
    // alors sa place de vignette dans le fil. Deux grandes images l'une sous
    // l'autre repousseraient le texte hors de l'ecran.
    const photo = photosSujets[pg.slug];
    let premiere = true;
    const poserVignette = (h) => h.replace(
      /<p>\s*\{\{video:([A-Za-z0-9_-]{4,24})\}\}\s*<\/p>|\{\{video:([A-Za-z0-9_-]{4,24})\}\}/g,
      (_, a, b) => {
        const id = a || b;
        const video = byId.get(id);
        if (!video) {
          warn(`content/${pg.slug}.md appelle la video ${id}, absente du catalogue : `
            + 'la vignette est retiree.');
          return '';
        }
        cartes.push(video);
        if (premiere && pg.slug.startsWith('sujets/')) {
          premiere = false;
          // Quand la page a une photographie, c'est elle qui ouvre, tout en
          // haut ; la video reprend ici sa place de vignette dans le fil.
          if (photo) return `<div class="grid">${R.videoCard(video, { accroche: true })}</div>`;
          return R.ouvertureSujet(video);
        }
        return `<div class="grid">${R.videoCard(video, { accroche: true })}</div>`;
      },
    );
    // Une balise HTML ecrite dans une page de contenu ne s'execute pas : le
    // convertisseur l'echappe, et le LECTEUR voit « XI<sup>e</sup> » en toutes
    // lettres. C'est arrive aux deux pages de sujet, restees deux jours en
    // ligne avec huit balises visibles, parce que la relecture s'etait faite
    // sur le fichier markdown et non sur la page publiee.
    //
    // Le convertisseur a raison d'echapper -- c'est ce qui empeche une page de
    // contenu d'injecter n'importe quoi. Ce qui manquait, c'est que personne
    // ne le disait. Les exposants s'ecrivent en Unicode : « XIe » avec un e
    // en exposant, « Ier » de meme, sans aucune balise.
    const balises = [...new Set(md.match(/<\/?[a-z][a-z0-9]*(?:\s[^>]*)?>/gi) || [])];
    if (balises.length) {
      warn(`content/${pg.slug}.md contient ${balises.length} balise(s) HTML `
        + `(${balises.slice(0, 4).join(' ')}) : elles s'afficheront telles quelles `
        + 'au lecteur. Utilisez les caracteres Unicode, ou du markdown.');
    }
    // {{rayonnement}} -- la revue de presse, construite depuis le registre et
    // jamais ecrite a la main. Comme pour {{video:…}}, la substitution se fait
    // APRES la conversion markdown : le convertisseur echapperait le HTML.
    const poserRayonnement = (h) => h.replace(
      /<p>\s*\{\{rayonnement\}\}\s*<\/p>|\{\{rayonnement\}\}/g,
      () => R.blocRayonnement(rayPubliables,
        { categories: ray.CATEGORIES, logos: rayLogos }),
    );
    // {{radio-direct}} -- le lecteur de l'antenne en continu (page
    // tandem-radio). Pose apres la conversion, comme {{rayonnement}}.
    const poserRadio = (h) => h.replace(
      /<p>\s*\{\{radio-direct\}\}\s*<\/p>|\{\{radio-direct\}\}/g,
      () => R.lecteurRadio(config.app || {}),
    );
    const html = poserRadio(poserRayonnement(poserVignette(markdownToHtml(md
      .replace(/\{\{rendezvous\}\}/g, rendezVous)
      .replace(/\{\{email\}\}/g, config.contactEmail)
      .replace(/\{\{analytics\}\}/g, analyticsNote)
      .replace(/\{\{push\}\}/g, pushNote)
      .replace(/\{\{newsletter\}\}/g, newsletterNote)))));
    if (['confidentialite', 'mentions-legales'].includes(pg.slug)) {
      pagesApp.push({
        slug: pg.slug,
        titre: pg.title || '',
        texte: md
          .replace(/\{\{email\}\}/g, config.contactEmail)
          .replace(/\{\{analytics\}\}/g, analyticsNote)
          .replace(/\{\{push\}\}/g, pushNote)
          .replace(/\{\{newsletter\}\}/g, newsletterNote),
      });
    }
    // La mise en page (chapo, sommaire, renvois) ne s'applique qu'aux pages de
    // sujet : les mentions legales n'ont pas besoin d'un sommaire.
    let htmlFinal = pg.slug.startsWith('sujets/')
      ? mettreEnPageSujet(html, photo ? R.ouverturePhoto(photo) : '')
      : html;
    const estSujet = pg.slug.startsWith('sujets/');

    // « A voir sur Tandem TV » : les videos qui parlent VRAIMENT du sujet,
    // trouvees dans les transcriptions. Celles que la page cite deja a la main
    // ({{video:…}}) sont ecartees -- on ne montre pas deux fois la meme.
    //
    // Quatre au maximum, et RIEN en dessous du score plancher : une rubrique
    // « A voir » qui se trompe une fois sur trois cesse d'etre lue. Le
    // 18 septembre, ce plancher a vide la page « Tsipori » -- le catalogue ne
    // couvre pas ce site, et il vaut mieux le dire en n'affichant rien.
    if (estSujet && indexSujets.total) {
      const dejaCitees = new Set(cartes.map((v) => v.id));
      const trouvees = (videosParSujet.get(pg.slug) || [])
        .map((r) => byId.get(r.id))
        .filter((v) => v && !dejaCitees.has(v.id) && yt.entreDansLeSite(v))
        .slice(0, 4);
      if (trouvees.length) {
        liensSujets += trouvees.length;
        htmlFinal += `
<section class="row sujet-videos">
  <div class="row-head">
    <h2 class="row-title">À voir sur ${escapeHtml(config.siteName)}</h2>
  </div>
  <p class="muted small">Ces émissions parlent de ce sujet — repérées dans leur transcription,
    pas choisies au hasard.</p>
  ${R.gridPublique(trouvees)}
</section>`;
      }
    }
    await writePage(`/${pg.slug}/`, R.contentPage({
      ...ctx,
      title: pg.title,
      libelle: pg.menuTitle || pg.title,
      description: pg.description || `${pg.title} — ${config.siteName}.`,
      canonical: `/${pg.slug}/`,
      html: htmlFinal,
      estSujet,
      section: pg.groupe,
      datePublished: pg.datePublished,
      dateModified: pg.dateModified,
      // L'image de partage de la page est sa photo d'ouverture quand elle en a
      // une, sinon celle de sa premiere emission. Rien a declarer dans
      // site.config.json : la page qui montre une image la porte aussi dans
      // Google et sur les reseaux. L'adresse doit etre absolue -- un chemin
      // relatif dans une balise og:image n'est suivi par aucun reseau.
      image: photo
        ? `${config.siteUrl.replace(/\/$/, '')}/assets/${photo.fichier}`
        : (cartes[0]?.thumbnail || (cartes[0] ? `https://i.ytimg.com/vi/${cartes[0].id}/maxresdefault.jpg` : undefined)),
    }));
    urls.push({ loc: `/${pg.slug}/`, freq: 'monthly', priority: '0.5' });
    if (pg.slug.startsWith('sujets/')) sujetsEcrits.push(pg);
  }

  if (indexSujets.total) {
    log(`Maillage des sujets : ${liensSujets} lien(s) vers des vidéos ajouté(s) sur `
      + `${sujetsEcrits.length} page(s) de sujet.`);
  }

  // Sommaire des pages de sujet.
  //
  // La liste ne s'ecrit nulle part a la main : elle est faite des pages
  // REELLEMENT produites juste au-dessus. Une page declaree dont le fichier
  // Markdown manque est ignoree par la boucle -- elle ne doit donc pas non plus
  // figurer ici, sinon le sommaire promet une page qui renvoie une erreur.
  if (sujetsEcrits.length) {
    // Une liste a puces de vingt lignes ne se lit pas : on n'y distingue ni les
    // familles, ni ce qui vaut la peine d'etre ouvert. Les sujets sont donc
    // ranges par groupe -- l'ordre des groupes est celui de leur premiere
    // apparition dans site.config.json, donc pilotable sans toucher au code --
    // et presentes en cartes titre + resume.
    const GROUPE_PAR_DEFAUT = 'Autres sujets';
    const groupes = new Map();
    for (const pg of sujetsEcrits) {
      const nom = pg.groupe || GROUPE_PAR_DEFAUT;
      if (!groupes.has(nom)) groupes.set(nom, []);
      groupes.get(nom).push(pg);
    }
    const carte = (pg) => `<li class="sujet-carte"><a href="/${pg.slug}/">`
      + `<span class="sujet-titre">${escapeHtml(pg.menuTitle || pg.title)}</span>`
      + (pg.description ? `<span class="sujet-desc">${escapeHtml(pg.description)}</span>` : '')
      + '</a></li>';
    const blocs = [...groupes.entries()].map(([nom, pages]) => `<section class="sujets-groupe">`
      + `<h2>${escapeHtml(nom)}</h2>`
      + (config.groupesSujets?.[nom]
        ? `<p class="sujets-intro">${escapeHtml(config.groupesSujets[nom])}</p>` : '')
      + `<ul class="sujets-cartes">${pages.map(carte).join('')}</ul>`
      + '</section>').join('');
    const entete = `<h1>Sujets</h1>`
      + `<p class="chapo">Des réponses construites à partir de ce qui a été dit à l'antenne `
      + `de ${escapeHtml(config.siteName)}, avec les émissions d'où elles viennent. `
      + `<strong>${sujetsEcrits.length} sujets</strong> à ce jour.</p>`;
    await writePage('/sujets/', R.contentPage({
      ...ctx,
      title: 'Sujets',
      description: `Les sujets traités à l'antenne de ${config.siteName}, expliqués et sourcés.`,
      canonical: '/sujets/',
      html: entete + blocs,
    }));
    urls.push({ loc: '/sujets/', freq: 'weekly', priority: '0.6' });
  }

  // Sponsoring — « Communiquer sur Tandem TV ».
  //
  // 23/09/2026 : validee par Michael, la page annonceurs prend la place de
  // l'ancienne page sponsoring, qui n'est plus ecrite nulle part. C'est la
  // seule page du site qui puisse rapporter de l'argent : elle est donc la
  // mieux placee du sitemap apres l'accueil. L'ancienne adresse /annonceurs/,
  // ou Michael a relu la page pendant sa mise au point, renvoie ici (voir
  // data/anciennes-adresses.json).
  // --- Le Flash Info (03/12/2026) -------------------------------------------
  //
  // Alimente par data/flash/*.json, ecrits par la chaine Tandem 360, et PAS
  // par la section « jt » de data/accueil.json : celle-ci filtre les videos
  // YouTube par leur titre, or deux editions sur trois partiront en non
  // repertorie et resteront invisibles de l'API publique. Voir le commentaire
  // de flashPage() dans src/render.mjs.
  if (editionsFlash.length) {
    // L'ADRESSE DE REFERENCE EST /flash-info/ DEPUIS LE 04/12/2026.
    // Mesure depuis l'exterieur ce jour-la : /flash/index.html rendait 200
    // avec le bon contenu, tandis que /flash/ et /flash echouaient, alors
    // que /grille/ et /grille passaient. La page etait donc publiee et
    // bonne : c'est l'adresse qui etait refusee, en amont du site. Le
    // bandeau de l'accueil y envoyait pourtant tous les visiteurs.
    const videosPartage = await copierVideosAPartager(editionsFlash);
    const pageFlash = R.flashPage({ ...ctx, editions: editionsFlash, videosPartage });
    await writePage('/flash-info/', pageFlash);
    urls.push({ loc: '/flash-info/', freq: 'daily', priority: '0.9' });
    // L'ancienne adresse continue d'exister pour les liens deja partages.
    // Elle n'est plus dans le sitemap : inutile d'envoyer les moteurs sur
    // une adresse dont on sait qu'elle peut etre refusee.
    await writePage('/flash/', pageFlash);
    log(`Flash Info : ${editionsFlash.length} édition(s) sur /flash-info/ `
        + `(et toujours sur /flash/)`);
  } else {
    // Un silence s'explique. Sans cette ligne, l'absence de page ressemble
    // a un oubli plutot qu'a une absence de matiere.
    log('Flash Info : aucune édition dans data/flash/, page non générée');
  }

  await writePage('/sponsoring/', R.annonceursPage(ctx));
  urls.push({ loc: '/sponsoring/', freq: 'monthly', priority: '0.8' });

  // 01/10/2026 : page de collecte, a l'ancienne adresse Wix /dons, qui
  // recevait encore de vraies visites sans mener nulle part (voir
  // data/anciennes-adresses.json). Document autonome comme /sponsoring/ :
  // l'annexe A du dossier de campagne interdit toute sortie vers le site.
  // Priorite haute : c'est la page des dons, sans date de fin.
  await writePage('/dons/', R.donsPage(ctx));
  urls.push({ loc: '/dons/', freq: 'weekly', priority: '0.9' });

  // Page d'arrivée après inscription à la lettre (Kit y renvoie l'abonné)
  if (config.newsletter?.formId) {
    await writePage('/merci/', R.thanksPage({ ...ctx, latest: horsQuotidien.slice(0, 4) }));
  }

  // Page « Installer » : le site est déjà une application, encore faut-il le dire
  await writePage('/installer/', R.installPage(ctx));
  urls.push({ loc: '/installer/', freq: 'monthly', priority: '0.5' });

  // Page « Suivre » : tous les canaux d'abonnement au même endroit
  await writePage('/suivre/', R.followPage(ctx));
  urls.push({ loc: '/suivre/', freq: 'monthly', priority: '0.6' });

  // Annuaire des personnes, en JSON.
  //
  // Les fiches d'invites existent deja en HTML, une par personne. Mais la
  // question « qui est passe, et dans quelle emission » ne se lit nulle part
  // d'un seul coup : il faut ouvrir cinq cents pages. Ce fichier repond a la
  // question en un seul appel.
  //
  // Il n'est pas construit a part : il recopie EXACTEMENT ce que les pages
  // affichent, a partir du meme objet `personnes`. Un annuaire calcule
  // autrement finirait par diverger des pages, et l'on ne saurait plus lequel
  // des deux ment.
  if (personnes.length) {
    await writeFile('invites.json', JSON.stringify({
      genere: new Date().toISOString(),
      personnes: personnes.map((p) => ({
        nom: p.nom,
        slug: p.slug,
        page: `/invites/${p.slug}/`,
        role: p.fiche?.role || p.identite || '',
        // Pour l'app iPhone (19/12) : la presentation et le portrait de la fiche.
        texte: p.fiche?.texte || '',
        photo: p.fiche?.photo || '',
        presente: p.presente,               // emissions qu'elle presente
        emissions: p.rubriques,             // emissions ou elle apparait
        videos: p.videos.map((v) => ({
          id: v.id,
          titre: v.title,
          emission: v.playlists?.[0]?.title || '',
          date: v.publishedAt || '',
          vues: v.views || 0,
        })),
      })),
    }, null, 1));
  }

  // Recherche (index JSON + page cliente)
  await writePage('/recherche/', R.searchPage(ctx));
  await writeFile('search.json', JSON.stringify(allVideos.map((v) => ({
    i: v.id,
    t: v.title,
    d: excerpt(v.description, 220),
    p: v.publishedAt,
    c: v.playlists?.[0]?.title || '',
    s: v.playlists?.[0]?.slug || '',
    u: v.duration,
    n: v.thumbnail,
    v: v.views || 0,
    f: v.vuLe || v.publishedAt || null,
  }))));
  urls.push({ loc: '/recherche/', freq: 'monthly', priority: '0.3' });

  // --- Flux de l'application iPhone (16/12/2026) ----------------------------
  //
  // L'app native lit ces fichiers, et rien d'autre : elle n'a pas de serveur
  // a elle. Ils recopient ce que les pages affichent (memes objets), pour que
  // l'app et le site ne divergent jamais. L'adresse du flux radio vit ICI,
  // dans site.config.json (cle « app ») : la changer ne demande pas de
  // nouvelle version de l'app.
  const appConf = config.app || {};
  await writeFile('app/config.json', JSON.stringify({
    genere: new Date().toISOString(),
    radio: {
      nom: appConf.radioNom || 'Tandem Radio',
      flux: appConf.radioFlux || '',
      enDirect: appConf.radioEnDirect || '',
      pochettes: appConf.radioPochettes || {},
      // « A suivre » publie par le programmateur du mini (19/12).
      aSuivre: appConf.radioASuivre || '',
    },
    tv: {
      nom: appConf.tvNom || 'Tandem TV',
      flux: appConf.tvFlux || '',
    },
    liens: {
      revueDePresse: appConf.revueDePresse || '',
      contact: config.contactEmail || '',
      site: config.siteUrl,
      youtube: config.social?.youtube || '',
    },
  }));
  await writeFile('app/emissions.json', JSON.stringify(
    categories
      .filter((c) => c.videos.length)
      .map((c) => ({
        slug: c.slug,
        titre: c.title,
        groupe: c.group,
        nombre: c.videos.length,
        derniere: c.videos[0]?.publishedAt || null,
        image: c.videos[0]?.thumbnail || '',
        videos: c.videos.slice(0, 60).map((v) => v.id),
      }))
      .sort((a2, b2) => new Date(b2.derniere || 0) - new Date(a2.derniere || 0)),
  ));
  await writeFile('app/flash.json', JSON.stringify(
    [...editionsFlash]
      .sort((a2, b2) => (b2.slug > a2.slug ? 1 : -1))
      .slice(0, 30)
      .map((e) => ({
        slug: e.slug,
        edition: e.edition,
        date: e.date,
        moment: e.moment,
        duree: e.duree_s || 0,
        titres: e.titres || [],
        texte: e.texte || '',
        video: e.videos?.['16x9'] || '',
      })),
  ));
  // Catégories des vidéos (26/12) : pastilles de l'onglet Vidéos et des
  // émissions de l'app. Classement relu + automatique pour les nouvelles.
  await writeFile('app/categories.json', JSON.stringify(categoriesPourApp(
    allVideos,
    await readJson(path.join(ROOT, 'data', 'categories-videos.json'), null),
  )));
  // La grille, pour « En ce moment / Ensuite » de l'accueil de l'app. Les
  // heures sont celles d'Israel, comme sur la page /grille/.
  await writeFile('app/grille.json', JSON.stringify(
    (grille?.jours || []).slice(0, 2).map((j) => ({
      date: j.date,
      programmes: j.programmes
        .filter((x) => x.type === 'programme' && (x.heureExacte || x.heure))
        .map((x) => ({
          heure: x.heureExacte || x.heure,
          emission: x.emission || '',
          titre: x.titre || '',
          video: x.videoId || '',
          duree: x.duree || 0,
          fixe: !!x.heureExacte,
        })),
    })),
  ));
  // Le sondage de l'accueil de l'app : data/sondage.json, question proposee
  // par Claude et validee par Michael (18/12). Les votes vont au Worker
  // « tandem-sondage » (adresse : site.config.json, app.sondageAdresse).
  {
    const sondage = await readJson(path.join(ROOT, 'data', 'sondage.json'), null);
    const actif = sondage && sondage.id && sondage.question && Array.isArray(sondage.choix)
      && sondage.choix.length >= 2 && (!sondage.fin || sondage.fin >= new Date().toISOString().slice(0, 10));
    await writeFile('app/sondage.json', JSON.stringify(actif ? {
      id: sondage.id,
      question: sondage.question,
      choix: sondage.choix,
      fin: sondage.fin || '',
      adresse: appConf.sondageAdresse || '',
    } : {}));
  }
  // Les pages « Sujets » pour l'app (Michael, 19/12 : en ecrans natifs).
  // Le texte part en markdown brut ({{video:ID}} compris) : l'app le met en
  // page elle-meme.
  {
    const photos = await readJson(path.join(ROOT, 'data', 'photos-sujets.json'), {});
    const sujets = [];
    for (const pg of (config.pages || []).filter((x) => (x.slug || '').startsWith('sujets/'))) {
      const nom = pg.slug.slice('sujets/'.length);
      let texte = '';
      try { texte = await fs.readFile(path.join(ROOT, 'content', 'sujets', `${nom}.md`), 'utf8'); } catch { continue; }
      const ph = photos[pg.slug];
      sujets.push({
        slug: nom,
        titre: pg.title || '',
        menu: pg.menuTitle || pg.title || '',
        description: pg.description || '',
        groupe: pg.groupe || '',
        date: pg.dateModified || pg.datePublished || '',
        photo: ph?.fichier ? `/assets/${ph.fichier}` : '',
        credit: ph?.auteur ? `Photo : ${ph.auteur}${ph.licence ? ` (${ph.licence})` : ''}` : '',
        texte,
      });
    }
    await writeFile('app/sujets.json', JSON.stringify(sujets));
  }
  // Medias amis, pour la page « Qui sommes-nous » de l'app.
  {
    const pm = await readJson(path.join(ROOT, 'data', 'partenaires-medias.json'), {});
    await writeFile('app/partenaires.json', JSON.stringify(pm.partenaires || []));
  }
  await writeFile('app/pages.json', JSON.stringify(pagesApp));
  await writeFile('app/medias.json', JSON.stringify(
    rayPubliables.map((r) => ({
      id: r.id,
      media: r.media,
      titre: r.titre,
      date: r.date_publication || '',
      url: r.url,
      pays: r.pays || '',
      langue: r.langue || '',
      // Pour la fiche dans l'app (Michael, 18/12 : une page de l'app, pas un
      // lien) : le resume deja public sur /dans-les-medias/, les personnes,
      // et la video Tandem citee.
      resume: r.resume || '',
      personnes: Array.isArray(r.personnes) ? r.personnes : [],
      emission: r.emission || '',
      video: ((r.url_youtube || '').match(/(?:v=|youtu\.be\/|shorts\/)([\w-]{11})/) || [])[1] || '',
    })),
  ));

  // 404, flux, sitemap, robots, assets
  await writePage('/404.html', R.notFoundPage(ctx));
  await writeFile('rss.xml', rssFeed(config, allVideos));
  await writeFile('sitemap.xml', sitemap(config, urls));
  await writeFile('sitemap-video.xml', videoSitemap(config, allVideos));
  await writeFile('sitemap-news.xml', newsSitemap(config, allVideos));
  await writeFile('sitemap-index.xml', sitemapIndex(config, ['sitemap.xml', 'sitemap-video.xml', 'sitemap-news.xml']));
  await writeFile('robots.txt',
    `User-agent: *\nAllow: /\n\n`
    + `Sitemap: ${config.siteUrl}/sitemap-index.xml\n`
    + `Sitemap: ${config.siteUrl}/sitemap.xml\n`
    + `Sitemap: ${config.siteUrl}/sitemap-video.xml\n`
    + `Sitemap: ${config.siteUrl}/sitemap-news.xml\n`);
  await writeFile('.nojekyll', '');

  // Liens universels de l'app iPhone (Michael, 25/12) : un lien tandemtv.net
  // vers une video, le Flash ou la radio, touche dans WhatsApp, ouvre l'app
  // si elle est installee (sinon le site, comme avant). Apple lit ce fichier
  // a l'installation de l'app. .nojekyll ci-dessus permet de servir .well-known.
  await writeFile('.well-known/apple-app-site-association', JSON.stringify({
    applinks: {
      details: [{
        appIDs: ['589AX83Q87.net.tandemtv.app'],
        components: [
          { '/': '/video/*', comment: 'une video' },
          { '/': '/flash-info/*', comment: 'le Flash Info' },
          { '/': '/flash/*', comment: 'ancienne adresse du Flash' },
          { '/': '/tandem-radio/*', comment: 'la radio' },
        ],
      }],
    },
  }, null, 2));

  // Manifeste : permet l'ajout à l'écran d'accueil (et les notifications sur iOS).
  await writeFile('manifest.webmanifest', JSON.stringify({
    name: config.siteName,
    short_name: config.siteName,
    description: config.description,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#180058',
    lang: config.lang,
    shortcuts: [
      { name: 'Dernières vidéos', url: '/' },
      { name: 'Toutes les émissions', url: '/emissions/' },
      { name: 'Rechercher', url: '/recherche/' },
    ],
    icons: [
      { src: '/favicon.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/favicon.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }, null, 2));

  // Agent de service : doit être servi à la racine du domaine.
  //
  // Un seul agent peut contrôler la racine d'un site. Celui de OneSignal occupe
  // déjà la place, on lui ajoute donc ici le gestionnaire « fetch » que Chrome
  // exige pour considérer le site comme installable — et qui sert au passage à
  // afficher un message correct en cas de coupure réseau. Rien n'est mis en
  // cache : le site reste toujours à jour.
  const swBody = `${config.push?.oneSignalAppId
    ? 'importScripts("https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js");\n\n'
    : ''}self.addEventListener('fetch', function (event) {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(function () {
    return new Response(
      '<!doctype html><html lang="fr"><meta charset="utf-8">'
      + '<meta name="viewport" content="width=device-width, initial-scale=1">'
      + '<title>Hors connexion — ${escapeHtml(config.siteName)}</title>'
      + '<body style="font-family:system-ui,sans-serif;max-width:34rem;margin:20vh auto;padding:0 1.5rem;text-align:center;color:#180058">'
      + '<h1>Pas de connexion</h1>'
      + '<p>Impossible de joindre ${escapeHtml(config.siteName)} pour le moment. '
      + 'Vérifiez votre connexion, puis réessayez.</p>'
      + '<p><button onclick="location.reload()" style="padding:.7rem 1.4rem;border:0;border-radius:6px;background:#180058;color:#fff;font-size:1rem;cursor:pointer">Réessayer</button></p>',
      { headers: { 'Content-Type': 'text/html; charset=utf-8' }, status: 503 },
    );
  }));
});
`;
  await writeFile(config.push?.oneSignalAppId ? 'OneSignalSDKWorker.js' : 'sw.js', swBody);

  // Anciennes adresses Wix : elles reçoivent encore l'essentiel du trafic Google
  await transfererAnciennesAdresses(config, categories, allVideos);
  await ecrireLiensCourts(config);

  const domain = config.siteUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
  if (domain && !domain.includes('github.io')) await writeFile('CNAME', `${domain}\n`);

  await copyDir(path.join(ROOT, 'assets'), path.join(DIST, 'assets'));

  // LE QUATRIEME VOLET DU TABLEAU DE BORD TANDEM 360 (ordre de mission, § 12).
  // Ecrit APRES la copie des assets, dans le dossier prive ou la machine de
  // Michael depose ses rapports quotidiens. Le nom du dossier est LU sur le
  // disque et jamais ecrit ici : ce depot est public.
  try {
    const racine360 = path.join(ROOT, 'assets', '360');
    const dossiers = (await fs.readdir(racine360, { withFileTypes: true }))
      .filter((e) => e.isDirectory()).map((e) => e.name);
    if (dossiers.length) {
      const lireJournal = async (nom) => {
        try {
          const brut = await fs.readFile(path.join(ROOT, 'data', 'rayonnement', nom), 'utf8');
          return brut.split('\n').filter(Boolean)
            .map((l) => { try { return JSON.parse(l); } catch { return null; } })
            .filter(Boolean);
        } catch (e) {
          // ABSENT et ILLISIBLE ne sont pas la meme chose. Un journal qui
          // n'existe pas encore dit « cette chaine n'a jamais ecrit » ; un
          // journal qu'on n'arrive pas a lire dit « je ne sais pas ». Les
          // confondre ferait passer une panne pour un debut (R-22).
          return e && e.code === 'ENOENT' ? 'absent' : null;
        }
      };
      const journaux = {
        veille: await lireJournal('journal-veille.jsonl'),
        archivage: await lireJournal('journal-archivage.jsonl'),
        bilans: await lireJournal('journal-bilans.jsonl'),
      };
      const html = panneauRayonnement({
        faits: ctx.rayonnement, indic: rayIndic, journaux,
        references: registreRay.references || [], quand: new Date(),
      });
      for (const d of dossiers) {
        const cible = path.join(DIST, 'assets', '360', d);
        await fs.mkdir(cible, { recursive: true });
        await fs.writeFile(path.join(cible, 'rayonnement.html'), html);
        // Les memes chiffres en JSON : le script du Mac pourra les reprendre
        // sans jamais les recalculer (R-25 : une seule source).
        await fs.writeFile(path.join(cible, 'rayonnement.json'),
          `${JSON.stringify({
            calcule_le: new Date().toISOString(),
            citations_independantes: rayIndic.citations_independantes,
            reprises: rayIndic.reprises,
            references_institutionnelles: rayIndic.references_institutionnelles,
            total_publie: ctx.rayonnement.total,
            medias: ctx.rayonnement.nombre_medias,
            pays: ctx.rayonnement.pays,
            depuis: ctx.rayonnement.premiere_annee,
            en_attente_validation: rayIndic.en_attente_validation,
            liens_entrants: rayIndic.liens_entrants,
            exclus_annuaires: rayIndic.exclus_annuaires,
            exclus_non_verifiees: rayIndic.exclus_non_verifiees,
          }, null, 2)}\n`);
      }
    }
  } catch { /* pas de dossier 360 : le site se construit sans */ }
  // favicon.ico : aucune page du site ne le demande -- chaque page declare
  // <link rel="icon" href="/favicon.png">, et les navigateurs recents s'y
  // tiennent. Mais les robots et lecteurs de flux qui ignorent la balise vont
  // chercher /favicon.ico a la racine, et recevaient un 404 (verifie le
  // 29 aout 2026). Trois kilo-octets pour ne plus repondre « absent » a une
  // question qu'on nous pose quand meme.
  for (const f of ['favicon.png', 'favicon.ico']) {
    try {
      await fs.copyFile(path.join(ROOT, 'assets', f), path.join(DIST, f));
    } catch { /* facultatif */ }
  }

  if (TRANSFERTS_SANS_CIBLE.length) {
    warn(`${TRANSFERTS_SANS_CIBLE.length} ancienne(s) adresse(s) sans destination — `
      + 'aucun transfert écrit, le visiteur recevra le 404 du site :');
    TRANSFERTS_SANS_CIBLE.forEach((c) => warn(`   ${c}`));
    warn('   Corrigez la destination dans data/anciennes-adresses.json, ou créez la page.');
  }

  log(`✅ ${urls.length} pages générées dans dist/ en ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  await ecrireManifesteInsta(config, allVideos, await presentateursParRubrique(categories), personnesParVideo);

  // Page de coulisses : les stories 9:16 a publier a la main. Volontairement
  // hors menus, hors plan du site et non indexable — c'est un outil de travail,
  // pas une page pour le public.
  {
    const manif = await readJson(path.join(DIST, 'insta', 'manifest.json'), []);
    if (Array.isArray(manif) && manif.length) {
      await writePage('/story/', R.storiesPage({ ...ctx, stories: manif }));
      log(`Stories : ${manif.length} image(s) 9:16 proposée(s) sur /story/.`);
    }
  }
  await ecrireFicheDuSoir(config, grilleBrute, externes);
  await annonceNouveautes(config, allVideos, personnesParVideo);
}

// --- Détection des nouveautés ------------------------------------------------

/**
 * Remplit un modèle de texte : {emission}, {titre}, {site}.
 */
function fillTemplate(tpl, video, config) {
  return String(tpl || '')
    .replace(/\{emission\}/g, video.playlists?.[0]?.title || config.siteName)
    .replace(/\{titre\}/g, video.title)
    .replace(/\{site\}/g, config.siteName);
}

/**
 * Identifiants des vidéos déjà en ligne, lus dans le search.json publié.
 * Aucun état n'est stocké dans le dépôt : la version en ligne fait foi.
 * Renvoie null si la liste est illisible ou vide — dans ce cas on n'envoie
 * rien du tout : une annonce manquée vaut mieux qu'un envoi en double à
 * toute l'audience.
 */
async function fetchPublishedIds(config) {
  try {
    const res = await fetch(`${config.siteUrl}/search.json`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const published = await res.json();
    if (!Array.isArray(published) || published.length === 0) {
      warn('Nouveautés : liste publiée vide ou inattendue. Aucun envoi par sécurité.');
      return null;
    }
    return new Set(published.map((v) => v.i));
  } catch (err) {
    warn(`Nouveautés : liste publiée illisible (${err.message}). Aucun envoi.`);
    return null;
  }
}

/** Vidéos absentes de la version en ligne et publiées depuis moins de N heures. */
function freshVideos(allVideos, known, maxAgeHours) {
  const maxAgeMs = maxAgeHours * 3600 * 1000;
  return allVideos
    .filter((v) => !known.has(v.id))
    .filter((v) => v.publishedAt && (buildMs - Date.parse(v.publishedAt)) < maxAgeMs)
    .sort((a, b) => new Date(a.publishedAt) - new Date(b.publishedAt));
}

/**
 * Chef d'orchestre des annonces : la liste publiée n'est lue qu'une fois,
 * puis servie aux deux canaux (notifications navigateur, lettre d'information).
 */
async function annonceNouveautes(config, allVideos, personnesParVideo = new Map()) {
  if (DEMO) return;

  const push = Boolean(config.push?.oneSignalAppId) && config.push?.notifyOnNewVideos !== false;
  const lettre = Boolean(config.newsletter?.formId) && config.newsletter?.sendOnNewVideos !== false;
  const gram = Boolean(config.instagram?.enabled) && config.instagram?.publishOnNewVideos !== false;
  if (!push && !lettre && !gram) return;

  const known = await fetchPublishedIds(config);
  if (!known) return;

  if (push) await notifyNewVideos(config, allVideos, known);
  if (push) await alerterSuiveurs(config, allVideos, known, personnesParVideo);
  if (lettre) await sendNewsletter(config, allVideos, known);
  if (gram) await publierInstagram(config, allVideos, known, personnesParVideo);
}

// --- Instagram ---------------------------------------------------------------

/**
 * Publie les nouvelles vidéos sur Instagram, en invitant les comptes concernés
 * à collaborer.
 *
 * Publier est irréversible : on ne se contente pas de vérifier la clé, on
 * refuse de démarrer si un seul des garde-fous manque. Un compte Instagram
 * inondé de mille publications ne se rattrape pas.
 */
/** Une adresse répond-elle ? Sert à savoir si une vignette est déjà en ligne. */
async function enLigne(url) {
  try {
    const res = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Liste des vignettes 4:5 à fabriquer, déposée dans dist/insta/manifest.json.
 *
 * C'est `tools/vignette-insta.py` qui les dessine, juste après cette
 * construction : Node sait assembler un site, pas composer une image, et
 * ajouter une dépendance de traitement d'image au projet pour cela seul
 * serait payer cher un besoin marginal.
 */
/**
 * Nom du chroniqueur, par rubrique du site.
 *
 * Deux sources, la seconde l'emportant : le champ `presentateur` des
 * programmes de la grille (relié à une rubrique par son champ `site`), et la
 * table `presentateurs` de personnes.json, qui permet de nommer une rubrique
 * qui ne passe pas à l'antenne.
 *
 * On ecarte le nom quand il figure deja dans le titre de la rubrique :
 * « L'édito de Rony Hayot » suivi de « Rony Hayot » se lirait comme un
 * begaiement — arbitrage de Michael, 8 aout 2026.
 */
async function presentateursParRubrique(categories) {
  const emissions = await readJson(path.join(ROOT, 'data', 'grille-emissions.json'), {});
  const personnes = await readJson(path.join(ROOT, 'data', 'personnes.json'), {});
  const parSlug = new Map();
  for (const e of Object.values(emissions)) {
    if (e && typeof e === 'object' && e.site && e.presentateur) parSlug.set(e.site, e.presentateur);
  }
  for (const [titre, nom] of Object.entries(personnes.presentateurs || {})) {
    const c = categories.find((x) => normKey(x.title) === normKey(titre));
    if (c && nom) parSlug.set(c.slug, nom);
  }
  for (const c of categories) {
    const nom = parSlug.get(c.slug);
    if (nom && normKey(c.title).includes(normKey(nom))) parSlug.delete(c.slug);
  }
  return parSlug;
}

async function ecrireManifesteInsta(config, allVideos, presentateurs = new Map(), personnesParVideo = new Map()) {
  // Volontairement independant de `instagram.enabled` : les vignettes sont de
  // simples images sur le site, sans effet de bord. Les fabriquer avant
  // d'activer la publication permet de les regarder en vrai — et de corriger
  // la maquette — sans rien publier.
  // Volontairement genereux : les huit dernieres videos publiques, sans
  // condition d'age. Une vignette est une simple image sur le site — la
  // fabriquer pour rien ne coute rien, tandis qu'une vignette manquante fait
  // reporter la publication d'un tour. La severite est du cote de la
  // publication, pas de l'illustration.
  const recentes = allVideos
    .filter((v) => v.privacy === 'public')
    .sort((a, b) => Date.parse(b.vuLe || b.publishedAt || 0) - Date.parse(a.vuLe || a.publishedAt || 0))
    .slice(0, 8);
  if (!recentes.length) { log('Instagram : aucune vidéo publique, aucune vignette à fabriquer.'); return; }

  const tv = config.tv || {};
  const pied = `À revoir sur ${String(config.siteUrl || '').replace(/^https?:\/\/(www\.)?/, '')}`
    + `  ·  canal ${tv.channelNumber || '14'} du bouquet Annatel TV`;

  // La legende et les collaborations sont calculees ICI, et deposees dans le
  // manifeste. Raison : la publication ne peut pas avoir lieu pendant cette
  // construction — la vignette n'est en ligne qu'apres le deploiement. Un
  // workflow separe, declenche des que le deploiement reussit, reprend ce
  // manifeste et publie. Sans ces deux champs il lui faudrait refaire tout le
  // travail du site (rubriques, invites, carnet) pour reconstituer une phrase.
  const carnet = await readJson(path.join(ROOT, 'data', 'instagram-collaborateurs.json'), {});

  const dossier = path.join(DIST, 'insta');
  await fs.mkdir(dossier, { recursive: true });
  await fs.writeFile(path.join(dossier, 'manifest.json'), JSON.stringify(
    recentes.map((v) => {
      const cat = v.playlists?.[0];
      const invites = (personnesParVideo.get(v.id) || []).map((p) => p.nom);
      return {
        id: v.id,
        titre: v.title,
        rubrique: cat?.title || '',
        presentateur: presentateurs.get(cat?.slug) || '',
        pied,
        image: v.thumbnail || `https://i.ytimg.com/vi/${v.id}/maxresdefault.jpg`,
        vuLe: v.vuLe || v.publishedAt || '',
        // Ajoutee le 04/10/2026 : l'outil Instagram en a besoin pour
        // verifier qu'une « nouveaute » n'est pas une archive redatee.
        publication: v.publishedAt || '',
        youtube: `https://www.youtube.com/watch?v=${v.id}`,
        legende: insta.legende(v, { config, emission: cat?.title || '', invites }),
        collaborateurs: insta.collaborateursDe(v, {
          emissionSlug: cat?.slug || '', invites, carnet,
        }),
      };
    }), null, 2), 'utf8');
  log(`Instagram : ${recentes.length} vignette(s) 4:5 à fabriquer.`);
}


/**
 * Fiche « ce soir sur le canal 14 », deposee dans dist/insta/.
 *
 * Ecrite a chaque construction : la grille peut changer jusqu'a son
 * verrouillage, et la fiche doit toujours refleter la derniere version en
 * ligne. C'est le workflow du soir qui decide quand publier — ici on ne fait
 * que preparer.
 */
async function ecrireFicheDuSoir(config, grilleBrute, externes = new Map()) {
  if (!grilleBrute) return;
  const jour = jourIsrael(new Date(buildTime));
  // Logo de chaque programme extérieur : l'image saisie à la main si elle
  // existe, sinon l'avatar de la chaîne YouTube relevé à la synchronisation.
  const avatars = {};
  for (const [id, e] of externes) if (e?.avatar) avatars[id] = e.avatar;
  const fiche = ficheDuSoir({
    grilleBrute,
    jour,
    emissions: await readJson(path.join(ROOT, 'data', 'grille-emissions.json'), {}),
    partenaires: await readJson(path.join(ROOT, 'data', 'partenaires.json'), {}),
    carnet: await readJson(path.join(ROOT, 'data', 'instagram-collaborateurs.json'), {}),
    personnes: await readJson(path.join(ROOT, 'data', 'personnes.json'), {}),
    avatars,
    config,
  });
  if (!fiche) { log('Ce soir : aucun programme à heure fixe ce soir, pas de fiche.'); return; }

  const dossier = path.join(DIST, 'insta');
  await fs.mkdir(dossier, { recursive: true });
  await fs.writeFile(path.join(dossier, 'ce-soir.json'),
    JSON.stringify(fiche, null, 2), 'utf8');
  log(`Ce soir : ${fiche.lignes.length} programme(s) — `
    + `${fiche.lignes.map((l) => `${l.heure} ${l.rubrique}`).join(' · ')}`
    + (fiche.collaborateurs.length ? ` — collaborations : @${fiche.collaborateurs.join(', @')}` : ''));
}

async function publierInstagram(config, allVideos, known, personnesParVideo = new Map()) {
  const token = process.env.INSTAGRAM_TOKEN;
  const userId = config.instagram?.userId;
  if (!token) { warn('Instagram : secret INSTAGRAM_TOKEN absent, aucune publication.'); return; }
  if (!userId) { warn('Instagram : « userId » absent de site.config.json, aucune publication.'); return; }

  // Mémoire : ce qu'Instagram a réellement publié, et non ce que nous croyons
  // avoir publié. En cas d'échec de lecture, on s'abstient — republier une
  // vidéo devant toute l'audience coûte plus cher que sauter un tour.
  const recentes = await insta.legendesRecentes({ token, userId });
  if (recentes === null) {
    warn('Instagram : impossible de relire les publications récentes. Aucune publication ce tour-ci.');
    return;
  }
  const dejaPublie = (titre) => {
    const t = String(titre || '').trim();
    return t.length > 8 && recentes.some((m) => m.texte.includes(t));
  };

  // Espacement minimal entre deux publications. Le site se reconstruit toutes
  // les quinze minutes : sans ce frein, l'activation initiale déverserait
  // quarante-huit heures de vidéos en une matinée. Un fil qui se remplit d'un
  // coup fait fuir, et fait chuter la moyenne de vues par publication.
  const espacement = (config.instagram?.minMinutesBetween ?? 180) * 60000;
  const derniere = Math.max(0, ...recentes.map((m) => m.date || 0));
  if (derniere && buildMs - derniere < espacement) {
    const reste = Math.ceil((espacement - (buildMs - derniere)) / 60000);
    log(`Instagram : publication précédente trop récente, prochaine dans ~${reste} min.`);
    return;
  }

  // Candidates : les vidéos parues récemment, qu'elles soient déjà en ligne
  // sur le site ou non — car leur vignette 4:5 n'est mise en ligne qu'à la
  // construction suivante (voir plus bas).
  const heures = config.instagram?.maxAgeHours ?? 48;
  // Le garde-fou d'age vit desormais dans src/instagram.mjs, appele a
  // l'identique par ce chemin-ci ET par tools/instagram-video.mjs. Il etait
  // auparavant recopie dans les deux : ecrit le 04/10 dans l'outil, oublie
  // ici, d'ou les deux « Experts » de mars 2025 publies le 23/10.
  const candidates = allVideos
    // Seules les vidéos réellement publiques. Michael téléverse en privé puis
    // publie quand il le décide : annoncer plus tôt enverrait les curieux vers
    // une vidéo qui n'existe pas encore pour eux.
    .filter((v) => v.privacy === 'public')
    .filter((v) => v.vuLe && (buildMs - Date.parse(v.vuLe)) < heures * 3600 * 1000)
    .filter((v) => {
      const verdict = insta.videoAutoriseeSurInstagram(v, config, buildMs);
      if (!verdict.ok) log(`Instagram : écartée (${verdict.raison})`);
      return verdict.ok;
    })
    .sort((a, b) => new Date(a.vuLe) - new Date(b.vuLe))
    .filter((v) => !dejaPublie(v.title));

  if (!candidates.length) { log('Instagram : aucune nouvelle vidéo à publier.'); return; }

  const max = config.instagram?.maxPerRun ?? 1;
  const carnet = await readJson(path.join(ROOT, 'data', 'instagram-collaborateurs.json'), {});
  let publiees = 0;

  for (const video of candidates) {
    if (publiees >= max) {
      log(`Instagram : ${candidates.length - publiees} vidéo(s) en attente, publiées aux prochains tours.`);
      break;
    }

    // La vignette 4:5 est fabriquée pendant CETTE construction, mais elle ne
    // sera en ligne qu'après le déploiement. Instagram, lui, va chercher
    // l'image à son adresse publique : on ne publie donc que si elle y est
    // déjà. Une vidéo trop fraîche attend simplement le tour suivant.
    const imageUrl = `${config.siteUrl}/insta/${video.id}.jpg`;
    if (!(await enLigne(imageUrl))) {
      log(`Instagram : vignette pas encore en ligne pour « ${truncate(video.title, 50)} », publication reportée.`);
      continue;
    }

    const cat = video.playlists?.[0];
    const invites = (personnesParVideo.get(video.id) || []).map((p) => p.nom);
    const collaborateurs = insta.collaborateursDe(video, {
      emissionSlug: cat?.slug || '', invites, carnet,
    });

    publiees += 1;
    const resultat = await insta.publier({
      token,
      userId,
      imageUrl,
      caption: insta.legende(video, { config, emission: cat?.title || '', invites }),
      collaborateurs,
    });

    if (resultat.ok) {
      log(`Instagram : « ${truncate(video.title, 60)} » publiée${collaborateurs.length ? ` — collaboration proposée à ${collaborateurs.map((c) => `@${c}`).join(', ')}` : ''}.`);
    } else {
      warn(`Instagram : publication refusée pour « ${truncate(video.title, 60)} » — ${resultat.erreur}`);
    }
  }
}


// --- Transfert des anciennes adresses Wix ------------------------------------

const MOTS_VIDES = new Set(('le la les un une des du de d l au aux et ou en dans sur pour par avec sans '
  + 'post posts blog article articles page video videos emission emissions les fr en index html php '
  + 'ce ces cet cette qui que quoi son sa ses nos vos leur est sont ont ils elles nous vous mais donc '
  + 'car ne pas plus tout tous').split(' '));

function motsUtiles(str) {
  return String(str || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    .split(' ')
    .filter((w) => w.length > 2 && !MOTS_VIDES.has(w));
}

/** Score de recouvrement entre les mots demandés et ceux d'un titre. */
function recouvrement(demandes, disponibles) {
  let hits = 0;
  for (const w of demandes) {
    for (const h of disponibles) {
      if (h === w || (w.length >= 4 && h.startsWith(w)) || (h.length >= 4 && w.startsWith(h))) { hits++; break; }
    }
  }
  return { hits, score: demandes.length ? hits / demandes.length : 0 };
}

/**
 * Page de transfert vers une adresse du nouveau site.
 *
 * GitHub Pages ne sait pas produire de redirection 301. On écrit donc une page
 * qui porte une adresse canonique (c'est elle que Google suit pour transmettre
 * l'ancienneté), un rafraîchissement immédiat, et un lien visible pour le cas
 * où le navigateur n'exécute rien. Surtout pas de `noindex` : il empêcherait
 * justement la consolidation qu'on recherche.
 */
// Une ancienne adresse ne redirige plus : elle PORTE le contenu.
//
// Constate le 28 aout 2026 dans l'export Search Console de six mois. Sur les
// 81 303 impressions du site, 73 672 -- 90 % -- tombent sur les anciennes
// adresses Wix. /post/interview-de-samuel-madar... en fait 5 633 a elle
// seule, en position 6,9. Ce sont ELLES que Google classe, et non les pages
// vers lesquelles elles renvoient : /invites/myriam-shermer/ fait 1
// impression la ou /post/myriam-shermer-... en fait 450.
//
// Or la page de transfert ne pesait que 400 octets : un titre, un lien, une
// redirection. Aucune image, aucune fiche VideoObject. Google ne pouvait donc
// afficher aucune vignette -- c'est Michael qui l'a vu le premier sur sa
// capture du 28 aout : « dommage qu'il n'y ait pas de photo ou de video
// affichee ». La page /video/... correspondante, elle, est complete :
// og:image, twitter:card, VideoObject. Elle n'est simplement jamais montree.
// Le rapport « Apparence dans les resultats » le confirme : 266 impressions
// en Videos sur six mois, position 66.
//
// Six mois sans que Google bascule sur les nouvelles adresses, parce que
// GitHub Pages ne sait pas repondre une redirection HTTP 301 : la redirection
// est ecrite en JavaScript, un signal faible que Google met tres longtemps a
// suivre. On cesse donc d'attendre la bascule.
//
// L'ancienne adresse sert desormais une COPIE de sa page de destination, avec
// l'adresse canonique de celle-ci. Google garde le classement qu'il a deja,
// sur une page qui peut enfin porter une vignette et un resultat video ; le
// visiteur arrive sur du contenu reel au lieu d'un eclair de redirection ; et
// le canonique continue de transmettre l'anciennete vers la nouvelle adresse.
//
// Si la destination est illisible, on retombe sur l'ancienne coquille de
// redirection : degrade, mais jamais casse.

/**
 * Le HTML de la page de destination, tel qu'il vient d'etre ecrit dans dist/.
 * Les transferts sont produits APRES les pages (voir PAGES_ECRITES), donc le
 * fichier est la. Renvoie null si on ne peut pas le lire.
 */
async function contenuDeLaDestination(cible) {
  const rel = cible.replace(/^\//, '').replace(/\/$/, '');
  const candidats = rel.endsWith('.html')
    ? [rel]
    : [path.join(rel, 'index.html'), `${rel}.html`];
  for (const candidat of candidats) {
    try {
      return await fs.readFile(path.join(DIST, candidat), 'utf8');
    } catch { /* on essaie la forme suivante */ }
  }
  return null;
}

/**
 * La copie, avec une seule chose imposee : l'adresse canonique.
 *
 * Le canonique de la copie DOIT designer la destination, jamais l'ancienne
 * adresse -- sinon les deux pages se disputent le meme contenu et Google n'en
 * consolide aucune. La page copiee porte deja le bon canonique puisqu'elle
 * pointe sur elle-meme ; on le reecrit quand meme, pour que la regle vive ici
 * et ne depende pas de ce qu'une autre fonction aura pense a faire.
 *
 * On retire aussi toute redirection automatique heritee : une page qui porte
 * le contenu ne doit surtout pas fuir avant d'etre lue.
 */
function pageMiroir(html, abs) {
  let out = html.replace(/<meta\s+http-equiv=["']refresh["'][^>]*>/gi, '');
  const lien = `<link rel="canonical" href="${escapeHtml(abs)}">`;
  out = /<link\s+rel=["']canonical["'][^>]*>/i.test(out)
    ? out.replace(/<link\s+rel=["']canonical["'][^>]*>/i, lien)
    : out.replace(/<\/head>/i, `${lien}\n</head>`);
  const og = `<meta property="og:url" content="${escapeHtml(abs)}">`;
  if (/<meta\s+property=["']og:url["'][^>]*>/i.test(out)) {
    out = out.replace(/<meta\s+property=["']og:url["'][^>]*>/i, og);
  }
  return out;
}

function pageDeRedirection(config, abs, libelle) {
  return `<!doctype html>
<html lang="${config.lang}">
<head>
<meta charset="utf-8">
<title>${escapeHtml(libelle)} — ${escapeHtml(config.siteName)}</title>
<link rel="canonical" href="${escapeHtml(abs)}">
<meta http-equiv="refresh" content="0; url=${escapeHtml(abs)}">
<meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body style="font-family:system-ui,sans-serif;max-width:36rem;margin:20vh auto;padding:0 1.5rem;text-align:center;color:#180058">
<p>Cette page a déménagé.</p>
<p><a href="${escapeHtml(abs)}" style="color:#180058;font-weight:600">${escapeHtml(libelle)}</a></p>
<script>location.replace(${JSON.stringify(abs)});</script>
</body>
</html>`;
}

async function pageDeTransfert(config, cible, libelle) {
  const abs = `${config.siteUrl.replace(/\/$/, '')}${cible}`;
  const copie = await contenuDeLaDestination(cible);
  return copie ? pageMiroir(copie, abs) : pageDeRedirection(config, abs, libelle);
}

/**
 * LES LIENS COURTS, POUR LES STORIES INSTAGRAM.
 *
 * Meta n'autorise AUCUN sticker sur une story deposee par l'API : ni lien,
 * ni sondage, ni mention. Verifie le 21 novembre 2026 sur quatre sources,
 * dont deux d'octobre et de novembre : « No API field adds a link to a
 * Story ». Aucune autorisation, aucune revue d'application, aucun
 * partenariat ne le debloque.
 *
 * Un lien CLIQUABLE est donc impossible. Mais un lien COURT ecrit en grand
 * sur l'image se tape en trois secondes -- et il marche vraiment,
 * contrairement a la bio ou personne ne va (Michael, 21/11/2026 : « on peut
 * quand meme creer la story et mettre par exemple le lien youtube ailleurs
 * (pas dans la bio, personne n y va) »).
 *
 * D'ou ces pages : tandemtv.net/v/<code> renvoie vers la video YouTube.
 *
 * Elles ne sont PAS indexees. Ce sont des raccourcis, pas du contenu : les
 * laisser entrer dans l'index ferait concurrence aux vraies pages du site
 * sur leurs propres titres.
 *
 * Comme le reste du site, la redirection se fait par meta refresh : GitHub
 * Pages ne sait pas repondre une redirection HTTP 301.
 */
async function ecrireLiensCourts(config) {
  let brut;
  try {
    brut = JSON.parse(await fs.readFile(path.join(ROOT, 'data', 'liens-courts.json'), 'utf8'));
  } catch (err) {
    // Fichier absent ou illisible : aucun lien court, et on le DIT. Un
    // raccourci qui disparait en silence enverrait les spectateurs d'une
    // story sur une page d'erreur.
    warn(`   data/liens-courts.json illisible (${err.message}) : aucun lien court ecrit.`);
    return;
  }
  const liens = (brut && brut.liens) || {};
  let faits = 0;
  for (const [code, entree] of Object.entries(liens)) {
    const vers = typeof entree === 'string' ? entree : (entree && entree.vers);
    if (!vers || !/^https?:\/\//i.test(vers)) {
      warn(`   lien court « ${code} » ignore : destination absente ou non absolue.`);
      continue;
    }
    if (!/^[A-Za-z0-9_-]{1,24}$/.test(code)) {
      warn(`   lien court « ${code} » ignore : le code doit tenir en lettres, chiffres, - et _.`);
      continue;
    }
    const titre = (typeof entree === 'object' && entree.titre) || 'Voir la vidéo';
    const page = `<!doctype html>
<html lang="${config.lang}">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex,follow">
<title>${escapeHtml(titre)} — ${escapeHtml(config.siteName)}</title>
<meta http-equiv="refresh" content="0; url=${escapeHtml(vers)}">
<meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body style="font-family:system-ui,sans-serif;max-width:36rem;margin:20vh auto;padding:0 1.5rem;text-align:center;color:#180058">
<p>Ouverture de la vidéo…</p>
<p><a href="${escapeHtml(vers)}" style="color:#180058;font-weight:600">${escapeHtml(titre)}</a></p>
<script>location.replace(${JSON.stringify(vers)});</script>
</body>
</html>`;
    await writeFile(path.join('v', code, 'index.html'), page);
    faits += 1;
  }
  if (faits) log(`   ${faits} lien(s) court(s) ecrit(s) sous /v/.`);
}

async function transfererAnciennesAdresses(config, categories, allVideos) {
  const carte = await readJson(path.join(ROOT, 'data', 'anciennes-adresses.json'));
  if (!carte) return [];

  const ecrire = async (ancien, cible, libelle) => {
    const rel = ancien.replace(/^\//, '').replace(/\/$/, '');
    // Jamais par-dessus une vraie page. Une ancienne adresse qui porte
    // aujourd'hui le nom d'une page du site n'est plus une ancienne adresse :
    // c'est une collision, et la page vivante l'emporte toujours.
    if (PAGES_ECRITES.has(`/${rel}`)) {
      warn(`L'ancienne adresse /${rel}/ porte le nom d'une page existante du site : `
        + 'le transfert est ignoré, la page est conservée. Retirez cette entrée de '
        + 'data/anciennes-adresses.json.');
      return false;
    }

    // Et surtout : ne JAMAIS transférer vers une page qui n'existe pas.
    //
    // Constaté en ligne le 18 août 2026 sur
    // /post/frères-musulmans-…-florence-bergeaud-blackler : la redirection
    // partait correctement vers /invites/florence-bergeaud-blackler/ — qui
    // n'existe pas. Le visiteur atterrissait sur la page d'erreur nue de
    // GitHub (« Unicorn! »), sans logo, sans menu, sans la moindre issue.
    //
    // Un garde-fou existait, mais il se contentait d'un avertissement dans le
    // journal de construction, que personne ne lit. Un contrôle qui n'empêche
    // rien ne protège de rien : il est désormais bloquant. Sans transfert, le
    // visiteur reçoit le 404 du site — celui qui porte le menu et propose la
    // vidéo la plus proche. Une page d'erreur utile vaut mieux qu'une
    // redirection vers le vide.
    const dest = `/${cible.replace(/^\//, '').replace(/\/$/, '')}`;
    if (!PAGES_ECRITES.has(dest)) {
      TRANSFERTS_SANS_CIBLE.push(`${ancien} → ${cible}`);
      return false;
    }
    const page = await pageDeTransfert(config, cible, libelle);
    await writeFile(path.join(rel, 'index.html'), page);

    // ET le meme contenu en FICHIER, a cote du dossier. Ce doublon repare la
    // plus grosse fuite de trafic du site, decouverte dans Search Console le
    // 18 aout 2026 : six des dix pages les plus visitees renvoyaient une
    // erreur 404, soit plus d'un tiers des clics de trois mois.
    //
    // Le defaut ne touchait QUE les adresses accentuees. Demandee sans barre
    // finale -- la forme exacte que Google a indexee --, une adresse qui
    // designe un DOSSIER fait repondre a GitHub Pages une redirection vers la
    // meme adresse suivie d'une barre. Et dans cette redirection, il
    // ré-encode : « é » (%C3%A9) devient « Ã© » (%C3%83%C2%A9). L'adresse
    // obtenue ne correspond plus a rien, et c'est un 404.
    //
    // Verifie en vrai, les trois cas :
    //   /post/…-lucas-moulard            (sans accent) -> fonctionne
    //   /post/le-7-octobre-vécu-…        (accent)      -> 404
    //   /post/le-7-octobre-vécu-…/index.html           -> fonctionne
    // Le fichier de transfert etait donc bien en ligne ; seule la resolution
    // du dossier le rendait inatteignable.
    //
    // Un FICHIER, lui, se sert directement : pas de barre a ajouter, donc pas
    // de redirection, donc rien a ré-encoder. Le dossier reste ecrit pour la
    // forme avec barre finale, qui marche deja et que des liens exterieurs
    // peuvent porter.
    if (!rel.endsWith('.html')) await writeFile(`${rel}.html`, page);
    return true;
  };

  const urls = [];
  for (const [ancien, cible] of Object.entries(carte.manuel || {})) {
    if (await ecrire(ancien, cible, 'Continuer sur Tandem TV')) urls.push(ancien);
  }

  // Rubriques renommées sur YouTube.
  //
  // L'adresse d'une rubrique dérive du titre de sa playlist : la renommer
  // déplace la page, et tout ce que Google savait d'elle tombe dans le vide.
  // On garde donc un pont depuis l'ancienne adresse. La cible est désignée par
  // le NOUVEAU TITRE, pas par la nouvelle adresse — un accent ou une majuscule
  // qui diffère de ce qu'on avait prévu ne casse alors rien.
  const cleNom = (x) => String(x || '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const parNomRubrique = new Map(categories.map((c) => [cleNom(c.title), c]));
  let renommees = 0;
  for (const [ancienSlug, nouveauTitre] of Object.entries(carte.renommees || {})) {
    const c = parNomRubrique.get(cleNom(nouveauTitre));
    if (!c) {
      warn(`Rubrique renommée introuvable : « ${nouveauTitre} ». L'ancienne adresse /emissions/${ancienSlug}/ reste orpheline — vérifiez l'orthographe exacte du titre de la playlist sur YouTube.`);
      continue;
    }
    if (c.slug === ancienSlug) continue;      // renommage pas encore visible côté YouTube
    if (!await ecrire(`/emissions/${ancienSlug}/`, `/emissions/${c.slug}/`, c.title)) continue;
    urls.push(`/emissions/${ancienSlug}/`);
    renommees++;

    // LES PAGES SUIVANTES DE LA RUBRIQUE RENOMMEE, 19 septembre 2026.
    //
    // Le renommage ne redirigeait que la page 1. Search Console montre
    // pourtant /emissions/l-invite-de-william-zerbib/page/2/ et
    // /emissions/l-analyse-de-stephane-goldin/page/2/ -- deux rubriques
    // renommees, dont la deuxieme page repond 404 alors que la premiere est
    // correctement pontee. Une rubrique de 91 videos en a douze.
    //
    // On ponte donc autant de pages que la NOUVELLE rubrique en compte. Au-dela
    // il n'y a rien a montrer, et ecrire un transfert vers une page inexistante
    // est precisement ce que `ecrire` refuse.
    const pagesRubrique = Math.max(1, Math.ceil((c.videos?.length || 0) / PER_PAGE));
    for (let i = 2; i <= pagesRubrique; i++) {
      if (await ecrire(`/emissions/${ancienSlug}/page/${i}/`,
                       `/emissions/${c.slug}/page/${i}/`, c.title)) {
        urls.push(`/emissions/${ancienSlug}/page/${i}/`);
      }
    }
  }
  if (renommees) log(`${renommees} rubrique(s) renommée(s) : ancienne adresse redirigée.`);

  const rubriques = categories.map((c) => ({ c, mots: motsUtiles(c.title) }));
  const videos = allVideos.map((v) => ({ v, mots: motsUtiles(`${v.title} ${v.playlists?.[0]?.title || ''}`) }));

  let versVideo = 0; let versRubrique = 0; const sansSuite = [];

  for (const ancien of carte.auto || []) {
    const demandes = motsUtiles(decodeURIComponent(ancien).replace(/^\/post\//, ''));
    if (demandes.length < 2) { sansSuite.push(ancien); continue; }

    // Une ancienne adresse de rubrique doit conduire à la rubrique.
    let meilleureRubrique = null;
    for (const r of rubriques) {
      const { hits, score } = recouvrement(demandes, r.mots);
      if (!meilleureRubrique || score > meilleureRubrique.score) meilleureRubrique = { r, score, hits };
    }
    if (meilleureRubrique && meilleureRubrique.score >= 0.8 && meilleureRubrique.hits >= 2) {
      if (await ecrire(ancien, `/emissions/${meilleureRubrique.r.c.slug}/`, meilleureRubrique.r.c.title)) {
        urls.push(ancien); versRubrique++;
      }
      continue;
    }

    let best = null; let second = 0;
    for (const item of videos) {
      const { hits, score } = recouvrement(demandes, item.mots);
      if (!best || score > best.score) { second = best ? best.score : 0; best = { item, score, hits }; }
      else if (score > second) second = score;
    }

    // Trois conditions cumulées, comme pour le rattrapage côté navigateur :
    // mieux vaut laisser une erreur 404 qu'envoyer Google sur la mauvaise page.
    if (best && best.score >= 0.8 && best.hits >= 3 && best.score - second >= 0.2) {
      if (await ecrire(ancien, `/video/${best.item.v.id}/`, best.item.v.title)) {
        urls.push(ancien); versVideo++;
      }
    } else {
      sansSuite.push(ancien);
    }
  }

  log(`Anciennes adresses : ${urls.length} transfert(s) écrit(s) — ${Object.keys(carte.manuel || {}).length} imposé(s), ${versRubrique} vers une rubrique, ${versVideo} vers une vidéo.`);

  // Rapport publié : il permet de contrôler l'état des transferts depuis
  // l'extérieur, sans avoir à ouvrir le journal des Actions GitHub. Ce n'est
  // pas une page : rien n'y renvoie, et le fichier n'apparaît pas au sitemap.
  await writeFile('rapport-transferts.json', JSON.stringify({
    genere: buildTime,
    transferts: urls.length,
    imposes: Object.keys(carte.manuel || {}).length,
    versRubrique,
    versVideo,
    sansCorrespondance: sansSuite,
  }, null, 1));

  if (sansSuite.length) {
    warn(`Anciennes adresses : ${sansSuite.length} sans correspondance certaine, laissées en 404 (le rattrapage du navigateur prend le relais) :`);
    sansSuite.forEach((u) => warn(`   ${u}`));
  }
  return urls;
}

// --- Notifications navigateur ------------------------------------------------

async function notifyNewVideos(config, allVideos, known) {
  const appId = config.push.oneSignalAppId;
  const apiKey = process.env.ONESIGNAL_API_KEY;
  if (!apiKey) {
    warn('Notifications : secret ONESIGNAL_API_KEY absent, aucun envoi.');
    return;
  }

  const fresh = freshVideos(allVideos, known, config.push?.maxAgeHours ?? 72);

  if (fresh.length === 0) {
    log('Notifications : aucune nouvelle vidéo à annoncer.');
    return;
  }

  const max = config.push?.maxPerRun ?? 3;
  if (fresh.length > max) {
    warn(`Notifications : ${fresh.length} nouveautés détectées, seules les ${max} plus récentes seront annoncées.`);
  }
  const candidates = fresh.slice(-max);

  // LE PLAFOND DU JOUR (10 decembre).
  //
  // `maxPerRun` limite UNE construction, et le site se construit toutes les
  // quinze minutes -- quatre-vingt-seize fois par jour. Rien ne limitait le
  // total d'une journee, et depuis ce soir le Flash envoie en plus ses trois
  // editions tout seul.
  //
  // Un abonne agace ne se desabonne pas : il BLOQUE les notifications dans
  // son navigateur, qui ne redemandera plus jamais. On ne perd pas un abonne
  // pour un jour, on le perd pour toujours.
  //
  // ON DEMANDE A ONESIGNAL CE QU'IL A ENVOYE. Un compteur local demanderait
  // un fichier, donc un commit, donc un etat qui peut diverger du reel.
  // La regle du plafond vit dans src/push.mjs, ou elle est eprouvee.
  let compte = { connu: false };
  try {
    const h = await fetch(push.adresseHistorique(appId), {
      headers: { Authorization: `Key ${apiKey}` },
    });
    compte = push.compterDuJour(await h.text());
  } catch (e) {
    warn(`Notifications : historique du jour illisible (${e.message}).`);
  }
  const verdict = push.jugerPlafond({ compte, voulu: candidates.length });
  log(`Notifications : ${verdict.phrase}`);
  if (verdict.combien === 0) return;
  const toSend = candidates.slice(-verdict.combien);

  const fill = (tpl, video) => fillTemplate(tpl, video, config);

  for (const video of toSend) {
    const payload = {
      app_id: appId,
      // LE DESTINATAIRE VIT DANS src/push.mjs, ET IL Y EST EPROUVE.
      // Il etait ecrit ici en dur, et dans tools/notification-flash.mjs en
      // dur, et il nommait un segment qui n'existe pas chez OneSignal
      // (« Subscribed Users »). Aucune notification de nouvelle video n'est
      // donc jamais partie non plus. Voir le commentaire de push.SEGMENT.
      ...push.destinataires('videos', { config }),
      headings: { en: fill(config.push?.titleTemplate || 'Nouvelle vidéo · {emission}', video) },
      contents: { en: fill(config.push?.bodyTemplate || '{titre}', video) },
      // Navigateur : la page de la video. App iPhone : la video dans l'app.
      web_url: `${config.siteUrl}/video/${video.id}/`,
      app_url: `tandemtv://video/${video.id}`,
      chrome_web_image: video.thumbnail || `https://i.ytimg.com/vi/${video.id}/maxresdefault.jpg`,
    };

    try {
      const res = await fetch('https://api.onesignal.com/notifications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Key ${apiKey}`,
        },
        body: JSON.stringify(payload),
      });
      const body = await res.text();

      // LE VERDICT VIT DANS src/push.mjs, ET NULLE PART AILLEURS (ANO-10).
      //
      // Ce qu'il y avait ici : `res.ok && !/"errors"/.test(body)`. Deux
      // fautes. Chercher un MOT dans le texte brut, d'abord — c'est R-14, et
      // une réponse contenant « errors » pour une autre raison passait pour un
      // échec. Et surtout, un refus n'était qu'un `warn` : la construction se
      // terminait en vert, personne ne voyait rien.
      //
      // Troisième point, celui qui donne son nom à ANO-10 : « All included
      // players are not subscribed » n'est pas un refus, c'est « il n'y a
      // personne à prévenir ». Le compte a zéro abonné, donc cette réponse
      // arrive à chaque vidéo. La compter comme un échec fabriquait une alarme
      // permanente — celle qu'on apprend à ignorer, et dans laquelle un vrai
      // refus se noierait.
      const verdict = push.juger({ http: res.status, corps: body });
      const quoi = push.quoiDire(verdict, video.title);
      if (quoi.crier) {
        // ON NE FAIT PAS ECHOUER LA CONSTRUCTION : le site vaut mieux que la
        // notification. MAIS ON CRIE. Même patron que le catalogue YouTube
        // périmé plus haut : « ::error » devient une annotation visible sur
        // l'exécution, au lieu d'un avertissement dans un journal que personne
        // n'ouvre.
        warn(quoi.phrase);
        console.log(`::error title=Notification refusée::${quoi.phrase.replace(/\n/g, ' ')}`);
      } else {
        log(quoi.phrase);
      }
    } catch (err) {
      // Une exception, c'est l'indéterminé par excellence : on ne sait même pas
      // si la requête est partie. Elle crie aussi.
      const phrase = `Notification impossible pour « ${video.title} » : ${err.message}`;
      warn(phrase);
      console.log(`::error title=Notification impossible::${phrase.replace(/\n/g, ' ')}`);
    }
  }
}

// --- Alertes « Me prévenir » de l'app (26/12) ---------------------------------
//
// Les choix des abonnés vivent dans le Worker tandem-sondage (voir
// src/alertes.mjs : l'offre gratuite de OneSignal ne garde que six étiquettes
// par abonné). Une alerte vise des identifiants précis ; elle ne passe pas par
// le plafond du jour, qui protège TOUTE l'audience, et elle est marquée
// « alerte » pour ne pas le consommer. En mode essai (défaut), seuls les
// testeurs de push.alertesTesteurs reçoivent ; le journal dit qui aurait reçu.
async function alerterSuiveurs(config, allVideos, known, personnesParVideo = new Map()) {
  const m = alertes.mode(config);
  if (m === 'non') return;
  const appId = config.push.oneSignalAppId;
  const apiKey = process.env.ONESIGNAL_API_KEY;
  const cle = (process.env.ALERTES_CLE || '').trim();
  const adresse = config.push?.alertesAdresse || 'https://tandem-sondage.mikeloup1976.workers.dev/alertes';
  if (!apiKey || !cle) {
    log('Alertes : secret ONESIGNAL_API_KEY ou ALERTES_CLE absent, aucune alerte.');
    return;
  }
  const fresh = freshVideos(allVideos, known, config.push?.maxAgeHours ?? 72)
    .slice(-(config.push?.maxPerRun ?? 3));
  if (fresh.length === 0) return;

  let carte = {};
  let silences = {};
  try {
    const r = await fetch(adresse, { headers: { 'x-cle': cle } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const lu = await r.json();
    carte = lu.abonnes || {};
    silences = lu.silences || {};
  } catch (e) {
    warn(`Alertes : liste des suivis illisible (${e.message}), aucune alerte.`);
    return;
  }
  const relu = (await readJson(path.join(ROOT, 'data', 'categories-videos.json'), null)) || {};
  const nomsCat = Object.fromEntries((relu.categories || []).map((c) => [c.slug, c.titre]));
  const fill = (tpl, video) => fillTemplate(tpl, video, config);

  for (const video of fresh) {
    const invites = personnesParVideo.get(video.id) || [];
    const cats = relu.videos?.[video.id] || classerVideo({
      titre: video.title, resume: video.description || '', emission: video.playlists?.[0]?.title || '',
    });
    const suivis = alertes.suivisDeVideo(video, { invites, categories: cats });
    const liste = alertes.aPrevenir(suivis, carte);
    const { envoyer, retenus } = alertes.filtrer(liste, config);
    log(`Alertes « ${video.title} » : ${liste.length} suiveur(s) [${suivis.join(', ')}], `
      + `${envoyer.length} envoi(s)${m === 'essai' ? `, ${retenus.length} retenu(s) par le mode essai` : ''}.`);
    // Un envoi par raison : le titre dit pourquoi on est prévenu.
    const parRaison = new Map();
    for (const x of envoyer) {
      if (!parRaison.has(x.raison)) parRaison.set(x.raison, []);
      parRaison.get(x.raison).push(x.abonne);
    }
    for (const [raison, tous] of parRaison) {
      const quoi = alertes.libelle(raison, { invites, video, categories: nomsCat });
      // Chabbat et fêtes (28/12) : qui est dans sa fenêtre reçoit l'alerte
      // à la havdala (send_after), les autres tout de suite.
      for (const { apres, ids } of alertes.repartirSilence(tous, silences, Date.now())) {
      if (apres) log(`Alertes : ${ids.length} envoi(s) retenu(s) jusqu'à la fin du Chabbat (${apres}).`);
      for (let i = 0; i < ids.length; i += 2000) {
        const payload = {
          app_id: appId,
          name: alertes.NOM_ALERTE,
          target_channel: 'push',
          include_subscription_ids: ids.slice(i, i + 2000),
          ...(apres ? { send_after: apres } : {}),
          headings: { en: `Alerte · ${quoi}` },
          contents: { en: fill('{titre}', video) },
          web_url: `${config.siteUrl}/video/${video.id}/`,
          app_url: `tandemtv://video/${video.id}`,
        };
        try {
          const res = await fetch('https://api.onesignal.com/notifications', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Key ${apiKey}` },
            body: JSON.stringify(payload),
          });
          const dit = push.quoiDire(push.juger({ http: res.status, corps: await res.text() }), `alerte ${quoi}`);
          if (dit.crier) warn(dit.phrase); else log(dit.phrase);
        } catch (e) {
          warn(`Alerte impossible (${quoi}) : ${e.message}`);
        }
      }
      }
    }
  }
}

// --- Lettre d'information (Kit) ----------------------------------------------

/**
 * Crée chez Kit une diffusion par nouvelle vidéo et la programme deux minutes
 * plus tard. On programme au lieu d'envoyer sur-le-champ parce que l'API ne
 * propose pas d'envoi immédiat : sans `send_at`, la diffusion resterait un
 * brouillon dans le tableau de bord.
 *
 * Mêmes garde-fous que les notifications : rien n'est envoyé si la liste
 * publiée est illisible, si la vidéo est trop ancienne, ou au-delà de
 * `maxPerRun` envois par synchronisation.
 */
async function sendNewsletter(config, allVideos, known) {
  const apiKey = process.env.KIT_API_KEY;
  const n = config.newsletter;

  if (!apiKey) {
    warn("Lettre d'information : secret KIT_API_KEY absent, aucun envoi.");
    return;
  }

  const fresh = freshVideos(allVideos, known, n.maxAgeHours ?? 72);
  if (fresh.length === 0) {
    log("Lettre d'information : aucune nouvelle vidéo à annoncer.");
    return;
  }

  const max = n.maxPerRun ?? 2;
  if (fresh.length > max) {
    warn(`Lettre d'information : ${fresh.length} nouveautés détectées, seules les ${max} plus récentes seront envoyées.`);
  }
  const toSend = fresh.slice(-max);

  // Deux minutes de battement : le temps que la page de la vidéo soit en ligne
  // sur GitHub Pages avant que le premier abonné ne clique.
  const sendAt = new Date(buildMs + 2 * 60 * 1000).toISOString();

  for (const video of toSend) {
    const subject = fillTemplate(n.subjectTemplate || '{emission} — {titre}', video, config);
    const intro = fillTemplate(n.introTemplate || '', video, config);
    const payload = {
      subject,
      preview_text: intro || video.title,
      description: `Envoi automatique — ${video.title}`,
      content: R.newsletterEmail(config, video, { intro }),
      public: false,
      published_at: null,
      send_at: sendAt,
      subscriber_filter: null,
    };

    try {
      const res = await fetch('https://api.kit.com/v4/broadcasts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Kit-Api-Key': apiKey,
        },
        body: JSON.stringify(payload),
      });
      const body = await res.text();
      if (res.ok) {
        log(`Lettre d'information programmée : ${video.title}`);
      } else {
        warn(`Lettre d'information refusée pour « ${video.title} » — HTTP ${res.status} ${body.slice(0, 300)}`);
      }
    } catch (err) {
      warn(`Lettre d'information impossible pour « ${video.title} » : ${err.message}`);
    }
  }
}

main().catch((err) => {
  console.error('\n❌ Build échoué :', err.message);
  process.exit(1);
});
