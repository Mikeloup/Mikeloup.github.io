// -----------------------------------------------------------------------------
// Relever les statistiques des Stories AVANT qu'elles expirent.
//
// « Story media metrics are only available for 24 hours » (Meta). Il n'y a
// aucun rattrapage : une Story non mesuree dans sa journee est perdue pour
// toujours. L'abonnement « story_insights », qui previendrait avant
// l'expiration, n'existe PAS avec Instagram Login -- celui qu'utilise la
// chaine. On va donc chercher les chiffres soi-meme, plusieurs fois.
//
// CHAQUE METRIQUE EST DEMANDEE SEPAREMENT, une requete par metrique et par
// segment. Deux raisons mesurees, pas supposees :
//   - sous cinq spectateurs, Meta rend l'erreur 10 « Not enough viewers for
//     the media to show insights ». Grouper les metriques ferait perdre
//     TOUTES les autres a cause d'une seule ;
//   - « navigation » exige un parametre « breakdown » que les autres
//     metriques refusent : le demander a une metrique qui n'en accepte pas
//     rend « An unknown error has occurred ».
//
// UNE DONNEE INDISPONIBLE EST ECRITE COMME INDISPONIBLE, JAMAIS COMME ZERO.
// Zero spectateur et « Meta a refuse de repondre » sont deux faits
// differents, et les confondre fausserait toute lecture ulterieure.
//
// Variables : INSTAGRAM_TOKEN (secret), MEDIA_IDS (identifiants separes par
// des virgules), EDITION (ex. 2026-12-03-matin), ECRIRE=oui pour enregistrer.
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://graph.instagram.com/v21.0';   // PAS graph.facebook.com
const DOSSIER = path.join(ROOT, 'data', 'statistiques', 'stories');

// Les metriques que Meta documente pour media_product_type = STORY.
// « impressions » est deliberement absente : depreciee pour tout media cree
// apres le 2 juillet 2024.
const METRIQUES = [
  'views', 'reach', 'replies', 'shares', 'total_interactions',
  'profile_visits', 'follows',
];

// DEUX METRIQUES QUE META DOCUMENTE ET QUE L'API REFUSE.
// Mesure du 3 decembre 2026, premier releve reel, sur les quatre segments :
//   link_clicks    -> HTTP 400 « The metric link_clicks is not available
//                     on this endpoint »
//   facebook_views -> HTTP 400 « Fatal »
// Elles sont retirees du releve regulier pour ne pas salir douze passages
// par jour avec le meme refus. Le refus lui-meme reste grave dans le
// premier releve, deja enregistre dans le depot.
//
// QUAND LES RALLUMER, ET SEULEMENT ALORS :
//   link_clicks    : le jour ou une Story portera un autocollant de lien.
//                    Sans lien a cliquer, la metrique n'a rien a compter.
//   facebook_views : le jour ou une Page Facebook sera reliee au compte.
//                    « Fatal » est trop vague pour affirmer que c'est la
//                    cause -- c'est une hypothese a verifier ce jour-la,
//                    pas une conclusion.
const REFUSEES = ['link_clicks', 'facebook_views'];
const AVEC_BREAKDOWN = { navigation: 'story_navigation_action_type' };

const mesure = (valeur, note = null) => ({ etat: 'mesure', valeur, note });
const indisponible = (pourquoi) => ({ etat: 'indisponible', valeur: null, pourquoi });

const token = process.env.INSTAGRAM_TOKEN;
const edition = (process.env.EDITION || '').trim() || 'sans-edition';
const ecrire = String(process.env.ECRIRE || 'non').toLowerCase() === 'oui';
const ids = (process.env.MEDIA_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);

if (!token) { console.error('ECHEC : INSTAGRAM_TOKEN absent.'); process.exit(1); }

// SANS MEDIA_IDS, on lit la serie en cours. Ce fichier est ecrit par le Mac
// au moment de la publication ; il porte l'heure, donc on sait quand les
// vingt-quatre heures expirent. La source utilisee est TOUJOURS annoncee :
// un repli qui se declenche en silence est un piege.
// LE REGISTRE DES SERIES.
//
// « en-cours.json » ne porte qu'UNE serie : la derniere publiee. Depuis le
// 3 decembre il y a trois publications par jour et leurs fenetres de 24 h se
// chevauchent — des que le midi publie, le matin cesserait d'etre mesure.
// Dix-neuf heures de mesures perdues, et sans rattrapage possible.
//
// Le registre est donc tenu ICI, par le lecteur. A chaque passage on y verse
// la serie en cours, puis on mesure toutes celles encore dans leur fenetre.
// Rien a changer sur le Mac : il continue d'ecrire « en-cours.json », et le
// registre le rattrape au passage suivant — au plus tard deux heures apres la
// publication, tres loin des vingt-quatre.
const REGISTRE = path.join(DOSSIER, 'series.json');
const heures = (iso) => (Date.now() - Date.parse(iso)) / 3600000;

async function lireJson(f, defaut) {
  try { return JSON.parse(await fs.readFile(f, 'utf8')); } catch { return defaut; }
}

/** Ajoute une serie au registre si elle n'y est pas deja. Rend true si ajoutee. */
function verser(registre, s) {
  if (!s || !s.edition || !s.publie_le || !(s.media_ids || []).length) return false;
  if (registre.some((x) => x.edition === s.edition)) return false;
  registre.push({ edition: s.edition, publie_le: s.publie_le, media_ids: s.media_ids });
  return true;
}

let registre = (await lireJson(REGISTRE, null))?.series || [];
let aMesurer = [];

if (ids.length) {
  // MEDIA_IDS impose : on mesure exactement ce qu'on nous nomme, et rien
  // d'autre. C'est la porte de secours, elle ne doit dependre d'aucun fichier.
  aMesurer = [{ edition, media_ids: ids, publie_le: null }];
  console.log(`Source  : MEDIA_IDS (${ids.length} identifiant(s)), édition « ${edition} »`);
} else {
  const enCours = await lireJson(path.join(DOSSIER, 'en-cours.json'), null);
  if (verser(registre, enCours)) {
    console.log(`Registre: série « ${enCours.edition} » ajoutée depuis en-cours.json`);
  }
  if (!registre.length) {
    console.error('ECHEC : ni MEDIA_IDS, ni série en cours, ni registre.');
    process.exit(1);
  }
  // On jette ce qui a plus de trois jours : la fenetre est de 24 h, garder
  // trois jours laisse de quoi relire sans laisser le fichier enfler.
  registre = registre.filter((s) => heures(s.publie_le) < 72);
  for (const s of registre) {
    const h = heures(s.publie_le);
    if (h < 0) { console.log(`  « ${s.edition} » : publiée dans le futur, ignorée.`); continue; }
    if (h > 24) { console.log(`  « ${s.edition} » : ${h.toFixed(1)} h, fenêtre fermée.`); continue; }
    console.log(`  « ${s.edition} » : ${h.toFixed(1)} h, ${s.media_ids.length} segment(s) à mesurer.`);
    aMesurer.push(s);
  }
  if (!aMesurer.length) {
    console.log('Aucune série dans sa fenêtre de vingt-quatre heures.');
    if (ecrire) {
      await fs.mkdir(DOSSIER, { recursive: true });
      await fs.writeFile(REGISTRE, JSON.stringify({ series: registre }, null, 2) + '\n', 'utf8');
    }
    process.exit(0);
  }
}

/** Une requete, une metrique. Ne leve jamais. */
async function demander(id, metrique, breakdown) {
  const url = new URL(`${API}/${id}/insights`);
  url.searchParams.set('metric', metrique);
  if (breakdown) url.searchParams.set('breakdown', breakdown);
  url.searchParams.set('access_token', token);
  try {
    const res = await fetch(url);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const e = data?.error || {};
      const code = e.code === 10 ? 'moins de cinq spectateurs' : `HTTP ${res.status}`;
      return indisponible(`${code} — ${e.message || 'sans détail'}`);
    }
    const entree = (data.data || [])[0];
    if (!entree) return indisponible('réponse sans donnée');
    if (breakdown) {
      const r = entree.total_value?.breakdowns?.[0]?.results || [];
      if (!r.length) return indisponible('aucune ventilation rendue');
      const par = {};
      for (const x of r) par[String(x.dimension_values?.[0] ?? '?').toUpperCase()] = x.value;
      const total = Object.values(par).reduce((a, b) => a + (Number(b) || 0), 0);
      return mesure(par, `total ${total}`);
    }
    const v = entree.total_value?.value ?? entree.values?.[0]?.value;
    if (v === undefined || v === null) return indisponible('valeur absente de la réponse');
    return mesure(v);
  } catch (err) {
    return indisponible(`${err.name}: ${err.message}`);
  }
}

const maintenant = new Date();
let ecrits = 0;

for (const serie of aMesurer) {
  const nom2 = serie.edition || 'sans-edition';
  const releve = {
    edition: nom2,
    publie_le: serie.publie_le || null,
    releve_le: maintenant.toISOString(),
    segments: [],
    note: "Une donnée indisponible est enregistrée comme indisponible, jamais comme zéro.",
  };

  console.log('\n================================================================');
  console.log(`  STORIES — ${nom2}`);
  console.log(`  relevé du ${maintenant.toISOString()}`);
  console.log('================================================================');

  for (const [i2, id] of serie.media_ids.entries()) {
    const rang = i2 + 1;
    const seg = { rang, media_id: id, mesures: {} };
    console.log(`\n--- segment ${rang}  (${id})`);
    for (const m of METRIQUES) {
      // eslint-disable-next-line no-await-in-loop
      const r = await demander(id, m);
      seg.mesures[m] = r;
      console.log(r.etat === 'mesure'
        ? `  ${m.padEnd(19)} ${r.valeur}`
        : `  ${m.padEnd(19)} INDISPONIBLE — ${r.pourquoi}`);
    }
    for (const [m, b] of Object.entries(AVEC_BREAKDOWN)) {
      // eslint-disable-next-line no-await-in-loop
      const r = await demander(id, m, b);
      seg.mesures[m] = r;
      if (r.etat === 'mesure') {
        console.log(`  ${m.padEnd(19)} ${r.note}`);
        for (const [k, v] of Object.entries(r.valeur)) console.log(`    ${k.padEnd(17)} ${v}`);
      } else {
        console.log(`  ${m.padEnd(19)} INDISPONIBLE — ${r.pourquoi}`);
      }
    }
    releve.segments.push(seg);
  }

  // LE DECROCHAGE SE LIT AU POINT LE PLUS BAS, PAS AU DERNIER SEGMENT.
  // Une courbe 17 → 13 → 10 → 11 finit a 65 % de son depart, mais elle est
  // descendue a 59 %. Annoncer 65 % masquerait le creux, qui est justement
  // ce qu'on cherche.
  console.log('\n--- décrochage entre segments (portée) ---');
  const portees = releve.segments.map((s) => s.mesures.reach);
  const base = portees[0]?.etat === 'mesure' ? Number(portees[0].valeur) : null;
  let bas = null;
  for (const [i2, p] of portees.entries()) {
    if (p.etat !== 'mesure') { console.log(`  segment ${i2 + 1} : non mesurable`); continue; }
    const part = base ? (Number(p.valeur) / base) * 100 : null;
    if (part !== null && (bas === null || part < bas)) bas = part;
    console.log(`  segment ${i2 + 1} : ${p.valeur} comptes${part !== null ? ` (${part.toFixed(0)} % du segment 1)` : ''}`);
  }
  if (bas !== null) console.log(`  point le plus bas : ${bas.toFixed(0)} % du segment 1`);

  if (!ecrire) {
    console.log("\nLecture seule : rien n'a été enregistré. Relancer avec ECRIRE=oui.");
    continue;
  }

  await fs.mkdir(path.join(DOSSIER, nom2), { recursive: true });
  const nomFichier = `${maintenant.toISOString().replace(/[:.]/g, '-')}.json`;
  const chemin = path.join(DOSSIER, nom2, nomFichier);
  // On n'ecrase jamais un releve existant : son horodatage le rend unique,
  // et deux passages a la meme seconde n'arrivent pas. Si cela arrivait, le
  // second ecrirait le meme contenu.
  await fs.writeFile(chemin, JSON.stringify(releve, null, 2) + '\n', 'utf8');
  console.log(`\nÉcrit : data/statistiques/stories/${nom2}/${nomFichier}`);
  ecrits += 1;
}

if (ecrire && registre.length) {
  await fs.mkdir(DOSSIER, { recursive: true });
  await fs.writeFile(REGISTRE, JSON.stringify({ series: registre }, null, 2) + '\n', 'utf8');
  console.log(`Registre: ${registre.length} série(s) suivie(s) dans series.json`);
}
console.log(`\n${ecrits} relevé(s) écrit(s).`);
