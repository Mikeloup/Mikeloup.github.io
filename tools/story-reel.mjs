// -----------------------------------------------------------------------------
// UN REEL D'INTERVIEW PASSE AUSSI EN STORY.
//
// Demande de Michael du 1er janvier 2027 : seuls les Flashs partaient en story.
//
// Ce programme tourne sur GitHub, APRES « Publier un Reel Instagram ». Il relit
// le journal de ce workflow et ne fait rien sauf si un Reel d'EMISSION vient
// d'etre publie (fichier TTVxxxxxxxx.mp4 de la release « reels »). Le Reel du
// Flash, lui, vient de la release « flash » : il a deja ses propres stories.
// Rien a changer sur le Mac mini ni dans la publication du Reel.
//
// UNE SEULE STORY PAR REEL. Une story accepte 60 secondes, et nos Reels en font
// 60 a 86. On garde le debut et on s'arrete sur la derniere vraie pause de la
// voix avant la limite, avec un court fondu : jamais au milieu d'un mot.
//
// LE LIEN. L'API de Meta refuse les autocollants de lien. Un bandeau dans
// l'image renvoie donc a la bio. Il est pose entre la zone qu'Instagram
// recouvre en haut (250 px) et les visages, a droite du logo : il ne couvre le
// titre ni dans l'ancienne presentation ni dans « image entiere » (1er janvier).
//
// PAS DE DOUBLON. Une story n'a pas de legende : on ne peut pas la reconnaitre
// sur le compte. Le temoin est le fichier depose dans la release
// « stories-reels » AVANT l'envoi a Instagram. S'il existe deja, on s'arrete.
// Un envoi rate n'est donc pas retente : mieux vaut une story en moins qu'en
// double. Pour la refaire, effacer ce fichier puis relancer a la main.
//
// Variables : JOURNAL (fichier texte) ou VIDEO_URL ; PUBLIER=oui pour publier ;
// SORTIE (dossier) ; INSTAGRAM_TOKEN et GH_TOKEN seulement pour publier.
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';

const lancer = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BANDEAU = path.join(ROOT, 'tools', 'story-reel', 'bandeau.png');
const DEPOT = 'Mikeloup/Mikeloup.github.io';
const RELEASE = 'stories-reels';

export const DUREE_MAX = 59.5;   // la limite de Meta est 60, on garde une marge
const COUPE_MIN = 45;            // on ne cherche pas de pause avant
const PAS = 0.05;                // finesse de la mesure du son, en secondes
const FONDU = 0.35;

const ADRESSE = /^https:\/\/github\.com\/mikeloup\/mikeloup\.github\.io\/releases\/download\/reels\/(TTV\d{8})\.mp4$/i;

/** L'identifiant de l'emission, ou null si ce n'est pas un Reel d'emission. */
export const emissionDe = (url) => ADRESSE.exec(String(url || '').trim())?.[1] || null;

/** L'adresse du Reel d'emission REELLEMENT publie d'apres le journal, ou null. */
export function reelPublie(journal) {
  const t = String(journal || '');
  if (!/^\S+ SUCCES : Reel publié/m.test(t)) return null;
  const url = /^\S+ +VIDEO_URL: (\S+)\s*$/m.exec(t)?.[1];
  return emissionDe(url) ? url : null;
}

/**
 * Ou arreter la story. `niveaux` : energie du son en dB, un point tous les PAS.
 *
 * Une pause = un creux nettement sous le niveau habituel de la voix. On note
 * chaque pause par sa longueur, avec un leger avantage aux plus tardives :
 * une fin de phrase se reconnait a une pause plus longue qu'une respiration.
 */
export function choisirLaFin(niveaux, duree, maxi = DUREE_MAX, mini = COUPE_MIN) {
  if (duree <= maxi) return { fin: duree, pause: null };
  const tries = niveaux.filter((v) => v > -90).sort((a, b) => a - b);
  const seuil = (tries[Math.floor(tries.length / 2)] ?? -30) - 14;
  let meilleur = null;
  let debut = null;
  const noter = (a, b) => {
    const longueur = b - a;
    // Le fondu doit tenir dans la pause : on s'arrete a 0,4 s au plus dedans.
    const fin = Math.min(a + Math.min(longueur, 0.4), maxi);
    if (longueur < 0.15 || a < mini || a > maxi - 0.15) return;
    const note = Math.min(longueur, 1) + 0.03 * (a - mini);
    if (!meilleur || note > meilleur.note) meilleur = { note, fin, pause: longueur };
  };
  niveaux.forEach((v, i) => {
    if (v < seuil) { if (debut === null) debut = i; return; }
    if (debut !== null) { noter(debut * PAS, i * PAS); debut = null; }
  });
  if (debut !== null) noter(debut * PAS, niveaux.length * PAS);
  return meilleur ? { fin: meilleur.fin, pause: meilleur.pause } : { fin: maxi, pause: null };
}

async function dureeDe(video) {
  const { stdout } = await lancer('ffprobe', ['-v', 'error', '-show_entries',
    'format=duration', '-of', 'csv=p=0', video]);
  return Number(stdout.trim());
}

export async function niveauxDe(video) {
  const { stdout } = await lancer('ffmpeg', ['-v', 'error', '-i', video, '-vn', '-ac', '1',
    '-ar', '16000', '-f', 's16le', '-'], { encoding: 'buffer', maxBuffer: 64 * 1048576 });
  const n = 16000 * PAS;
  const niveaux = [];
  for (let i = 0; (i + n) * 2 <= stdout.length; i += n) {
    let somme = 0;
    for (let k = 0; k < n; k += 1) somme += (stdout.readInt16LE((i + k) * 2) / 32768) ** 2;
    niveaux.push(10 * Math.log10(somme / n + 1e-12));
  }
  return niveaux;
}

/** Fabrique la story. Rend { fin, pause, duree }. */
export async function fabriquer(video, sortie) {
  const duree = await dureeDe(video);
  const { fin, pause } = choisirLaFin(await niveauxDe(video), duree);
  const fondu = (fin - FONDU).toFixed(2);
  await lancer('ffmpeg', ['-v', 'error', '-y', '-t', fin.toFixed(2), '-i', video, '-i', BANDEAU,
    '-filter_complex',
    `[0:v]scale=1080:1920,setsar=1[a];[a][1:v]overlay=0:244,fade=t=out:st=${fondu}:d=${FONDU}[v];`
    + `[0:a]afade=t=out:st=${fondu}:d=${FONDU}[s]`,
    '-map', '[v]', '-map', '[s]', '-t', fin.toFixed(2),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-maxrate', '10M', '-bufsize', '20M',
    '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-r', '30',
    '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-movflags', '+faststart', sortie]);
  const vraie = await dureeDe(sortie);
  const poids = (await fs.stat(sortie)).size / 1048576;
  if (!(vraie >= 3 && vraie < 60)) throw new Error(`durée refusée : ${vraie} s`);
  if (poids >= 100) throw new Error(`poids refusé : ${poids.toFixed(0)} Mo`);
  return { duree, fin: vraie, pause, poids };
}

/**
 * Le Mac mini remplace les fichiers de la release « reels » environ toutes les
 * heures : l'adresse peut manquer un instant. On retente, sans risque de
 * doublon puisque rien n'est encore depose ni envoye.
 */
export async function telecharger(url, essais = 5, pause = 45000) {
  let motif = '';
  for (let i = 1; i <= essais; i += 1) {
    try {
      const rep = await fetch(url);
      if (rep.ok) return Buffer.from(await rep.arrayBuffer());
      motif = `HTTP ${rep.status}`;
    } catch (e) { motif = e.message; }
    console.log(`Reel injoignable (${motif}), essai ${i} sur ${essais}.`);
    if (i < essais) await new Promise((r) => setTimeout(r, pause));
  }
  throw new Error(`Reel inaccessible après ${essais} essais (${motif}).`);
}

async function principal() {
  let url = (process.env.VIDEO_URL || '').trim();
  if (process.env.JOURNAL) url = reelPublie(await fs.readFile(process.env.JOURNAL, 'utf8'));
  const emission = emissionDe(url);
  if (!emission) {
    console.log("Pas un Reel d'émission publié à l'instant : aucune story à faire.");
    return;
  }
  const publier = String(process.env.PUBLIER || 'non').toLowerCase() === 'oui';
  const dossier = process.env.SORTIE || '.';
  const nom = `reel-${emission}-story.mp4`;
  console.log(`Reel : ${url}`);

  const gh = (...args) => lancer('gh', [...args, '--repo', DEPOT]);
  if (publier) {
    if (!process.env.INSTAGRAM_TOKEN) throw new Error('INSTAGRAM_TOKEN absent.');
    // Une release illisible arrete tout : sans temoin, on risquerait un doublon.
    const { stdout } = await gh('release', 'view', RELEASE, '--json', 'assets', '--jq', '.assets[].name');
    if (stdout.split('\n').includes(nom)) {
      console.log(`DEJA FAITE : ${nom} existe. Rien n'a été envoyé.`);
      return;
    }
  }

  const contenu = await telecharger(url);
  await fs.mkdir(dossier, { recursive: true });
  const source = path.join(dossier, `source-${emission}.mp4`);
  const sortie = path.join(dossier, nom);
  await fs.writeFile(source, contenu);
  const r = await fabriquer(source, sortie);
  await fs.rm(source);
  console.log(`Story : ${r.fin.toFixed(1)} s sur ${r.duree.toFixed(1)} s, ${r.poids.toFixed(1)} Mo, `
    + (r.pause ? `arrêt sur une pause de ${r.pause.toFixed(2)} s.` : 'sans pause trouvée ou sans coupe.'));

  if (!publier) { console.log("Aperçu seulement : rien n'a été envoyé à Instagram."); return; }

  // Sans --clobber : si un autre passage l'a deposee entre-temps, ceci echoue.
  await gh('release', 'upload', RELEASE, sortie);
  const config = JSON.parse(await fs.readFile(path.join(ROOT, 'site.config.json'), 'utf8'));
  const { publierStory } = await import('../src/instagram.mjs');
  const p = await publierStory({
    token: process.env.INSTAGRAM_TOKEN,
    userId: config.instagram?.userId,
    videoUrl: `https://github.com/${DEPOT}/releases/download/${RELEASE}/${nom}`,
  });
  if (!p.ok) throw new Error(`${p.erreur} (pas de nouvel essai : voir en tête du programme)`);
  console.log(`SUCCES : story publiée (identifiant ${p.id}).`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  principal().catch((e) => { console.error(`ECHEC : ${e.message}`); process.exit(1); });
}
