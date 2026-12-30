// -----------------------------------------------------------------------------
// COPIE DES PUBLICATIONS DE LA NOUVELLE PAGE VERS L'ANCIENNE (30/12/2026).
//
// Michael : « Au final je veux une page avec les 4900 abonnés et toutes les
// publications. » L'ancienne Page (tandemtv2) redevient la seule ; ce qui est
// paru sur TandemTV.Israel depuis le 7 décembre y est recopié à sa date
// d'origine. Usage unique, à la main.
//
// MODE : verif  = le jeton expire-t-il ? N'affiche jamais le jeton.
//        apercu = montre ce qui partirait, n'envoie rien (défaut).
//        copie  = publie, COMBIEN au plus, ou seulement QUOI.
//
// LE GARDE-FOU DU DOUBLON EST LA PAGE ELLE-MÊME : relancer reprend où l'on en
// était. Si elle ne se laisse pas relire, rien ne part.
// -----------------------------------------------------------------------------
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as yt from '../src/youtube.mjs';
import * as fb from '../src/facebook.mjs';
import * as reels from '../src/facebook-reels.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://graph.facebook.com/v21.0';
const ANCIENNE = '1863583640420192';
const env = (n) => String(process.env[n] || '').trim();
const token = env('FACEBOOK_PAGE_TOKEN');
const pageId = env('FACEBOOK_PAGE_ID');
const mode = env('MODE') || 'apercu';
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
const lire = async (n) => JSON.parse(await fs.readFile(path.join(ROOT, n), 'utf8'));

async function appel(chemin, corps) {
  const url = `${API}/${chemin}`;
  try {
    const r = corps
      ? await fetch(url, { method: 'POST', body: new URLSearchParams({ ...corps, access_token: token }) })
      : await fetch(`${url}${url.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(token)}`);
    const d = await r.json();
    return d.error ? { ok: false, erreur: `${d.error.message} (code ${d.error.code})` } : { ok: true, d };
  } catch (e) { return { ok: false, erreur: `réseau ou réponse illisible : ${e.name}` }; }
}

if (!token || pageId !== ANCIENNE) {
  console.error('ECHEC : jeton absent, ou FACEBOOK_PAGE_ID n\'est pas l\'ancienne Page.');
  process.exit(1);
}

if (mode === 'verif') {
  const r = await appel(`debug_token?input_token=${encodeURIComponent(token)}`);
  if (!r.ok) { console.error(`ECHEC : ${r.erreur}`); process.exit(1); }
  const x = r.d.data;
  const date = (s) => (s === 0 ? 'JAMAIS' : (s ? new Date(s * 1000).toISOString() : 'inconnu'));
  console.log(`Type ${x.type}, valide ${x.is_valid}, Page attendue ${x.profile_id === ANCIENNE}`);
  console.log(`Expire : ${date(x.expires_at)} ; accès aux données : ${date(x.data_access_expires_at)}`);
  console.log(`Droits : ${(x.scopes || []).join(', ')}`);
  process.exit(0);
}

// --- La liste, tirée du journal ------------------------------------------------
const journal = (await fs.readFile(path.join(ROOT, 'data/journal-facebook.jsonl'), 'utf8'))
  .split('\n').filter(Boolean).map((l) => JSON.parse(l))
  .filter((l) => l.canal === 'facebook' && l.etat === 'publie' && l.quand < '2026-12-30T08:00');
const liste = [...new Map(journal.map((l) => [`${l.type} ${l.quoi}`, l])).values()]
  .sort((a, b) => a.quand.localeCompare(b.quand));

const config = await lire('site.config.json');
yt.setApiKey(env('YOUTUBE_API_KEY'));
const fiches = await yt.fetchVideos(liste.filter((l) => l.type === 'emission-lien').map((l) => l.quoi));
// Les trois extraits parus hors de la liste de data/facebook-reels.json.
const EXTRAITS = {
  TTV00001421: { youtube: 'SxT_8FkBGyQ' },
  TTV00001401: { youtube: 'o0EGC-E0Dnc' },
  TTV00001400: { youtube: 'CB2_M4qQ6b8' },
};
const catalogue = await (await fetch('https://www.tandemtv.net/search.json')).json();

async function preparer(l) {
  if (l.type === 'emission-lien') {
    const v = fiches.find((x) => x.id === l.quoi);
    if (!v) return { mal: 'vidéo YouTube introuvable ou privée' };
    return { message: fb.legende(v, { config }), link: fb.lienDe(v), marque: `youtu.be/${l.quoi}` };
  }
  if (l.type === 'flash-video-native') {
    const e = await lire(`data/flash/${l.quoi}.json`).catch(() => null);
    if (!e) return { mal: 'fiche du Flash absente' };
    const titre = fb.titreFlash(e);
    return { titre, message: fb.legendeFlash(e, { config }), video: fb.videoDe(e), marque: titre };
  }
  const x = EXTRAITS[l.quoi];
  const f = x && catalogue.find((v) => v.i === x.youtube);
  const emission = f?.c?.replace(/’/g, "'");
  if (!emission) return { mal: 'émission introuvable dans le catalogue du site' };
  const extrait = { id: l.quoi, titre: l.detail, emission, youtube: x.youtube };
  return {
    titre: extrait.titre, message: reels.legende(extrait), video: reels.adresseFichier(extrait),
    // Le titre seul ne suffit pas : l'émission en lien porte le même.
    marque: `${extrait.titre}\n\nUn extrait de`, commentaire: reels.commentaire(extrait),
  };
}

// --- Ce que la Page porte déjà -------------------------------------------------
const posts = await fb.recentes({ token, pageId, limite: 100 });
const videos = await fb.videosRecentes({ token, pageId, limite: 100 });
if (!posts.ok || !videos.ok) {
  console.error(`ECHEC : la Page ne se laisse pas relire (${posts.erreur || videos.erreur}). Rien ne part.`);
  process.exit(1);
}
const textes = [...posts.publications, ...videos.publications]
  .map((p) => `${p.title || ''}\n${p.message || ''}\n${p.description || ''}`);

if (mode === 'apercu') {
  console.log('Sur la Page :');
  for (const x of posts.publications.slice(0, 25)) console.log(`  ${x.created_time.slice(0, 16)}  ${String(x.message || '(sans texte)').split('\n')[0].slice(0, 90)}  ${x.permalink_url}`);
}
const quoi = env('QUOI').split(',').map((s) => s.trim()).filter(Boolean);
const combien = Number(env('COMBIEN')) || 1;
let faits = 0;
let rates = 0;
for (const l of liste) {
  if (quoi.length && !quoi.includes(l.quoi)) continue;
  const p = await preparer(l);
  const nom = `${l.quand.slice(0, 16)}  ${l.type}  ${l.quoi}`;
  if (p.mal) { console.log(`IMPOSSIBLE  ${nom} : ${p.mal}`); continue; }
  if (textes.some((t) => t.includes(p.marque))) { console.log(`DEJA LA     ${nom}`); continue; }
  if (p.video) {
    const h = await fetch(p.video, { method: 'HEAD' }).catch((e) => ({ ok: false, status: e.message }));
    if (!h.ok) { console.log(`IMPOSSIBLE  ${nom} : fichier non servi (${h.status})`); continue; }
  }
  if (mode !== 'copie') {
    console.log(`A COPIER    ${nom} : ${p.message.split('\n')[0].slice(0, 90)}`);
    if (quoi.length) console.log(`---\n${p.message}\n---\n${p.link || p.video}\n${p.commentaire || ''}`);
    continue;
  }
  if (faits >= combien) break;
  const quand = l.quand.replace(/\.\d+Z$/, '+0000');
  const r = p.video
    ? await appel(`${pageId}/videos`, {
      file_url: p.video, title: p.titre, description: p.message,
      backdated_post: JSON.stringify({ backdated_time: quand, backdated_time_granularity: 'min' }),
    })
    // Sur /feed, Meta retire dix heures à la date donnée (deux essais le 30/12) ;
    // on les ajoute, et la relecture affichée ci-dessous le vérifie.
    : await appel(`${pageId}/feed`, {
      message: p.message, link: p.link, backdated_time: String(Math.floor(Date.parse(l.quand) / 1000) + 36000), backdated_time_granularity: 'min',
    });
  if (!r.ok) {
    // On s'arrête au premier refus : insister ferait des doublons ou un blocage.
    console.log(`REFUSE      ${nom} : ${r.erreur}`);
    rates += 1;
    break;
  }
  faits += 1;
  await pause(p.video ? 25000 : 5000);
  const relu = await appel(`${r.d.id}?fields=id,created_time,permalink_url${p.video ? ',backdated_time,status' : ',backdated_time,is_published'}`);
  console.log(`COPIE       ${nom} -> ${r.d.id} ; relu : ${relu.ok ? JSON.stringify(relu.d) : relu.erreur}`);
  if (p.commentaire) {
    let c;
    for (let i = 0; i < 5; i += 1) {
      c = await reels.commenter({ token, objetId: r.d.id, message: p.commentaire });
      if (c.ok) break;
      await pause(20000);
    }
    console.log(`            premier commentaire : ${c.ok ? c.id : c.erreur}`);
  }
}
console.log(`\n${liste.length} au total dans le journal ; ${faits} copiée(s) ce passage.`);
process.exit(rates ? 1 : 0);
