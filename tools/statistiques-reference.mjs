#!/usr/bin/env node
/**
 * tools/statistiques-reference.mjs
 *
 * L'ETAT INITIAL DE TANDEM 360. Le point zero.
 *
 * POURQUOI ICI ET PAS SUR LE MAC MINI
 * -----------------------------------
 * Les cles vivent dans les secrets GitHub de ce depot : CLOUDFLARE_API_TOKEN,
 * KIT_API_KEY, ONESIGNAL_API_KEY, INSTAGRAM_TOKEN, YOUTUBE_API_KEY. Le mini
 * ne les a pas et n'a pas a les avoir. La collecte tourne donc la ou elles
 * sont deja, sans qu'aucune cle ne voyage.
 *
 * LA REGLE QUI COMPTE
 * -------------------
 * Une donnee indisponible est enregistree comme INDISPONIBLE, jamais comme
 * zero. Un zero se compare, se moyenne, se trace sur une courbe -- et ment
 * pendant des mois. « Indisponible » dit ce qui manque et pourquoi.
 *
 * AUCUNE VALEUR SECRETE N'EST IMPRIMEE NI ECRITE. On dit « presente » ou
 * « absente », jamais le contenu.
 *
 * Usage :
 *   ECRIRE=non  node tools/statistiques-reference.mjs   (par defaut : affiche)
 *   ECRIRE=oui  node tools/statistiques-reference.mjs   (ecrit le releve)
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const ECRIRE = (process.env.ECRIRE || 'non') === 'oui';
const QUAND = new Date();
const DOSSIER = 'data/statistiques';

const mesure = (valeur, unite = null, note = null) =>
  ({ etat: 'mesure', valeur, unite, note });
const indisponible = (pourquoi, ceQuIlFaut = null) =>
  ({ etat: 'indisponible', valeur: null, pourquoi, ce_qu_il_faut: ceQuIlFaut });

const bref = (e) => `${e?.name || 'Erreur'}: ${String(e?.message || e).slice(0, 140)}`;

async function json(url, options = {}) {
  const r = await fetch(url, { ...options, signal: AbortSignal.timeout(25000) });
  const t = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status} ${t.slice(0, 160)}`);
  return JSON.parse(t);
}

// ---------------------------------------------------------------- YouTube
async function youtube(config) {
  const cle = process.env.YOUTUBE_API_KEY;
  if (!cle) {
    const p = 'secret YOUTUBE_API_KEY absent de ce dépôt';
    return { abonnes: indisponible(p), vues_totales: indisponible(p),
             videos_publiees: indisponible(p) };
  }
  const handle = (config.channelHandle || '@tandem_tv').replace(/^@/, '');
  try {
    const d = await json('https://www.googleapis.com/youtube/v3/channels'
      + `?part=statistics,snippet&forHandle=%40${encodeURIComponent(handle)}`
      + `&key=${cle}`);
    const it = (d.items || [])[0];
    if (!it) return { abonnes: indisponible(`aucune chaîne pour @${handle}`) };
    const s = it.statistics || {};
    return {
      chaine: mesure(it.snippet?.title, null, `@${handle}`),
      abonnes: s.subscriberCount !== undefined
        ? mesure(Number(s.subscriberCount), 'abonnés',
                 s.hiddenSubscriberCount ? 'compteur masqué publiquement' : null)
        : indisponible('subscriberCount absent de la réponse'),
      vues_totales: s.viewCount !== undefined
        ? mesure(Number(s.viewCount), 'vues') : indisponible('viewCount absent'),
      videos_publiees: s.videoCount !== undefined
        ? mesure(Number(s.videoCount), 'vidéos') : indisponible('videoCount absent'),
    };
  } catch (e) {
    return { abonnes: indisponible(bref(e), 'vérifier la clé et son quota') };
  }
}

// -------------------------------------------------------------- Instagram
// L'HOTE EST graph.instagram.com, PAS graph.facebook.com.
// src/instagram.mjs le dit depuis le debut : « Voie Instagram Login :
// l'hote est graph.instagram.com... Se tromper d'hote donne une erreur
// d'authentification incomprehensible : le jeton est valide, mais pas
// pour ce domaine. » Premier releve, 2 decembre : j'ai frappe a la
// mauvaise porte et obtenu « Cannot parse access token ».
const IG = 'https://graph.instagram.com/v21.0';

async function instagram(config) {
  const jeton = process.env.INSTAGRAM_TOKEN;
  const id = config?.instagram?.userId;
  if (!jeton) return { abonnes: indisponible('secret INSTAGRAM_TOKEN absent') };
  if (!id) return { abonnes: indisponible('instagram.userId absent de site.config.json') };
  const out = {};
  try {
    const d = await json(`${IG}/${id}`
      + `?fields=username,followers_count,media_count&access_token=${jeton}`);
    out.compte = mesure(d.username);
    out.abonnes = d.followers_count !== undefined
      ? mesure(d.followers_count, 'abonnés')
      : indisponible('followers_count non rendu : portée insuffisante',
                     'ajouter instagram_basic au jeton');
    out.publications = d.media_count !== undefined
      ? mesure(d.media_count, 'publications') : indisponible('media_count non rendu');
  } catch (e) {
    out.abonnes = indisponible(bref(e), 'vérifier la validité et les portées du jeton');
    return out;
  }
  // La portee des statistiques est distincte de celle de la lecture du compte.
  try {
    const d = await json(`${IG}/${id}/insights`
      + `?metric=reach&period=day&access_token=${jeton}`);
    const v = d?.data?.[0]?.values?.at(-1)?.value;
    out.portee_jour = v !== undefined ? mesure(v, 'comptes atteints')
      : indisponible('aucune valeur rendue');
  } catch (e) {
    out.portee_jour = indisponible(bref(e),
      'portée instagram_manage_insights sur le jeton');
  }
  return out;
}

// ------------------------------------------------------------- Cloudflare
async function cloudflare(config) {
  const jeton = process.env.CLOUDFLARE_API_TOKEN;
  const compte = config?.analytics?.cloudflareAccountId;
  const site = config?.analytics?.cloudflareSiteTag;
  if (!jeton) return { visites_7j: indisponible('secret CLOUDFLARE_API_TOKEN absent') };
  if (!compte || !site) {
    return { visites_7j: indisponible(
      'cloudflareAccountId ou cloudflareSiteTag absent de site.config.json') };
  }
  const depuis = new Date(QUAND.getTime() - 7 * 864e5).toISOString();
  const requete = {
    query: `query($compte:String!,$site:String!,$depuis:Time!){
      viewer{accounts(filter:{accountTag:$compte}){
        rumPageloadEventsAdaptiveGroups(
          limit:1,
          filter:{siteTag:$site, datetime_geq:$depuis}
        ){ count sum{visits} }
      }}}`,
    variables: { compte, site, depuis },
  };
  try {
    const d = await json('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: { Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(requete),
    });
    if (d.errors?.length) throw new Error(d.errors[0]?.message || 'erreur GraphQL');
    const g = d?.data?.viewer?.accounts?.[0]?.rumPageloadEventsAdaptiveGroups?.[0];
    return {
      pages_vues_7j: g?.count !== undefined ? mesure(g.count, 'pages vues sur 7 jours')
        : indisponible('aucune donnée rendue'),
      visites_7j: g?.sum?.visits !== undefined
        ? mesure(g.sum.visits, 'visites sur 7 jours')
        : indisponible('visits non rendu'),
    };
  } catch (e) {
    return { visites_7j: indisponible(bref(e),
      'un jeton d\'API Cloudflare avec la lecture Account Analytics') };
  }
}

// --------------------------------------------------------------- Kit
async function kit() {
  const cle = process.env.KIT_API_KEY;
  if (!cle) return { abonnes: indisponible('secret KIT_API_KEY absent') };
  try {
    // include_total_count : sans lui, Kit v4 rend la pagination par
    // curseurs et aucun total. Premier releve, 2 decembre : « le total
    // n'est pas dans la reponse ».
    const d = await json('https://api.kit.com/v4/subscribers'
      + '?per_page=1&status=active&include_total_count=true',
      { headers: { 'X-Kit-Api-Key': cle, Accept: 'application/json' } });
    const n = d?.pagination?.total_count ?? d?.total_count ?? d?.total_subscribers;
    if (n !== undefined) return { abonnes: mesure(Number(n), 'abonnés actifs') };
    // On NOMME ce qu'on a recu : la prochaine fois, la cause sera lisible
    // sans avoir a relancer pour deviner.
    const vus = [...Object.keys(d || {}),
                 ...Object.keys(d?.pagination || {}).map((k) => `pagination.${k}`)];
    return { abonnes: indisponible(
      `le total n'est pas dans la réponse ; champs reçus : ${vus.join(', ') || 'aucun'}`,
      'vérifier si l\'API Kit v4 expose encore include_total_count') };
  } catch (e) {
    return { abonnes: indisponible(bref(e), 'vérifier la clé API Kit (v4)') };
  }
}

// --------------------------------------------------------------- OneSignal
async function onesignal(config) {
  const cle = process.env.ONESIGNAL_API_KEY;
  const app = config?.push?.oneSignalAppId;
  if (!cle) return { abonnes: indisponible('secret ONESIGNAL_API_KEY absent') };
  if (!app) return { abonnes: indisponible('push.oneSignalAppId absent') };

  // DEUX PORTES, ET ON RAPPORTE CE QUE CHACUNE REPOND.
  // build.mjs envoie des notifications avec « Authorization: Key » sur
  // api.onesignal.com : la cle est donc bonne et l'hote aussi. Ce qui
  // echoue est la LECTURE. Chez OneSignal, une cle d'application peut
  // envoyer sans pouvoir lire les details du compte, qui demandent une
  // cle d'organisation. On essaie donc aussi /players, qui rend un total
  // et qu'une cle d'application sait parfois lire.
  const portes = [
    ['GET /apps/{id}', `https://api.onesignal.com/apps/${app}`,
     (d) => d.messageable_players ?? d.players],
    ['GET /players', `https://api.onesignal.com/players?app_id=${app}&limit=1`,
     (d) => d.total_count],
    ['GET /api/v1/players', `https://onesignal.com/api/v1/players?app_id=${app}&limit=1`,
     (d) => d.total_count],
  ];
  const refus = [];
  for (const [nom, url, extraire] of portes) {
    for (const prefixe of ['Key', 'Basic']) {
      try {
        const d = await json(url, { headers: { Authorization: `${prefixe} ${cle}` } });
        const n = extraire(d);
        if (n !== undefined && n !== null) {
          return { abonnes: mesure(Number(n), 'inscrits', `${nom}, en-tête ${prefixe}`) };
        }
        refus.push(`${nom} (${prefixe}) : répond, mais aucun total`);
      } catch (e) {
        refus.push(`${nom} (${prefixe}) : ${bref(e).slice(0, 70)}`);
      }
    }
  }
  return {
    abonnes: indisponible(
      `aucune des ${portes.length} portes n'a rendu de total — ${refus.join(' | ')}`,
      'une clé d\'organisation OneSignal (User Auth Key), distincte de la clé '
      + 'd\'application qui sert déjà aux envois'),
  };
}


// --------------------------------------------------------------- Facebook
function facebook() {
  return {
    audience: indisponible(
      'ce qui existe est un GROUPE, pas une Page : un groupe n\'a ni '
      + 'statistiques de Page ni publication automatique par l\'API',
      'créer la Page officielle Tandem TV'),
  };
}

// ---------------------------------------------------------------- Affichage
function afficher(releve) {
  let mesures = 0, manques = 0;
  for (const [section, valeurs] of Object.entries(releve)) {
    if (section.startsWith('_')) continue;
    console.log('');
    console.log('-'.repeat(64));
    console.log(`  ${section.toUpperCase()}`);
    console.log('-'.repeat(64));
    for (const [cle, d] of Object.entries(valeurs || {})) {
      if (d?.etat === 'mesure') {
        mesures++;
        const u = d.unite ? ` ${d.unite}` : '';
        console.log(`  ${cle.padEnd(22)} ${d.valeur}${u}`);
        if (d.note) console.log(`  ${''.padEnd(22)} (${d.note})`);
      } else {
        manques++;
        console.log(`  ${cle.padEnd(22)} INDISPONIBLE`);
        console.log(`  ${''.padEnd(22)} ${d?.pourquoi}`);
        if (d?.ce_qu_il_faut) {
          console.log(`  ${''.padEnd(22)} -> il faut : ${d.ce_qu_il_faut}`);
        }
      }
    }
  }
  return { mesures, manques };
}

// ---------------------------------------------------------------- Principal
const config = JSON.parse(await readFile('site.config.json', 'utf8'));

console.log('='.repeat(64));
console.log(`  ETAT INITIAL TANDEM 360 — ${QUAND.toISOString().slice(0, 16)} UTC`);
console.log('='.repeat(64));
console.log('  Une donnée indisponible est enregistrée comme indisponible,');
console.log('  jamais comme zéro. Aucune valeur secrète n\'est imprimée.');

const releve = {
  _quand: QUAND.toISOString(),
  _pourquoi: 'État initial avant le lancement de Tandem 360. '
    + 'Toute comparaison future part d\'ici.',
  youtube: await youtube(config),
  instagram: await instagram(config),
  site: await cloudflare(config),
  newsletter: await kit(),
  notifications: await onesignal(config),
  facebook: facebook(),
};

const { mesures, manques } = afficher(releve);
console.log('');
console.log('='.repeat(64));
console.log(`  ${mesures} donnée(s) mesurée(s), ${manques} indisponible(s).`);

if (!ECRIRE) {
  console.log('  ECRIRE=non : rien n\'a été écrit.');
  console.log('='.repeat(64));
  process.exit(0);
}

await mkdir(DOSSIER, { recursive: true });
// QUATORZE, pas quinze : le quinzieme caractere est le point des
// millisecondes, et avec « .json » cela donnait « etat-...15459..json ».
const horo = QUAND.toISOString().replace(/[-:T]/g, '').slice(0, 14);
await writeFile(`${DOSSIER}/etat-${horo}.json`,
  JSON.stringify(releve, null, 2) + '\n', 'utf8');
const initial = `${DOSSIER}/etat-initial.json`;
if (!existsSync(initial)) {
  await writeFile(initial, JSON.stringify(releve, null, 2) + '\n', 'utf8');
  console.log(`  ÉTAT INITIAL figé : ${initial} (il ne sera jamais réécrit)`);
}
console.log(`  relevé du jour : ${DOSSIER}/etat-${horo}.json`);
console.log('='.repeat(64));
