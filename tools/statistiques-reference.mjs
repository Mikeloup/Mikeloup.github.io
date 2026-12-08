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
// Pour lire la Page Facebook avec EXACTEMENT la même fonction que le relais
// des émissions, plutôt qu'une seconde version de la même requête.
import * as fb from '../src/facebook.mjs';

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
      // CE NOMBRE EST ARRONDI PAR YOUTUBE, ET IL FAUT LE DIRE.
      //
      // Au-delà de mille abonnés, l'API rend la valeur arrondie que le public
      // voit — « 14.2K » devient 14200. Relevé tous les jours, il ne bouge
      // donc pas : mesuré du 2 au 8 décembre, il valait 14200 les onze fois.
      // Sans cette note, on lit une semaine de stagnation là où il n'y a
      // qu'un arrondi, et on en tire des conclusions sur la croissance.
      abonnes: s.subscriberCount !== undefined
        ? mesure(Number(s.subscriberCount), 'abonnés',
                 s.hiddenSubscriberCount ? 'compteur masqué publiquement'
                   : 'ARRONDI par YouTube au-delà de 1 000 : ne bouge qu\'au passage '
                     + 'd\'un palier. Inutilisable pour suivre une évolution quotidienne.')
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
  //
  // ON ENREGISTRE LE JOUR AUQUEL LE CHIFFRE APPARTIENT (8 décembre).
  //
  // « period=day » rend une série, et on en prenait la dernière valeur sans
  // dire de quel jour il s'agissait. Deux relevés du même jour donnaient donc
  // des nombres incomparables : le 6 décembre, 893 à 07h53 et 380 à 14h22 —
  // un cumul journalier ne décroît pas, donc les deux lectures ne portaient
  // pas sur la même journée. Sans « end_time », la série ne veut rien dire,
  // et un tableau de bord la tracerait comme une courbe.
  try {
    const d = await json(`${IG}/${id}/insights`
      + `?metric=reach&period=day&access_token=${jeton}`);
    const derniere = d?.data?.[0]?.values?.at(-1);
    const v = derniere?.value;
    const fin = derniere?.end_time;
    out.portee_jour = v !== undefined
      ? mesure(v, 'comptes atteints',
               fin ? `journée s'achevant le ${String(fin).slice(0, 19)}`
                 : 'JOUR INCONNU : Instagram n\'a pas rendu end_time — ne pas comparer '
                   + 'ce chiffre à un autre relevé')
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
  // ON ENREGISTRE QUEL CHAMP A DONNE LE NOMBRE (8 décembre).
  //
  // « messageable_players » et « players » ne veulent pas dire la même chose,
  // et la note ne disait pas lequel avait répondu.
  //
  //   players             = tous les enregistrements d'inscription, Y COMPRIS
  //                         ceux qui se sont désabonnés ou ont révoqué
  //                         l'autorisation du navigateur ;
  //   messageable_players = ceux qu'on peut réellement atteindre.
  //
  // Le 7 décembre, ce relevé a rendu 17. Et un envoi a été refusé par
  // OneSignal avec « All included players are not subscribed ». Les deux sont
  // compatibles SI le 17 venait de « players » : dix-sept traces, personne
  // d'atteignable. Ils sont contradictoires si le 17 venait de
  // « messageable_players ».
  //
  // Sans savoir lequel, on ne peut pas trancher — et c'est toute la
  // différence entre « il faut recruter des abonnés » et « il faut réparer
  // l'envoi ». On le note donc.
  const portes = [
    ['GET /apps/{id}', `https://api.onesignal.com/apps/${app}`,
     (d) => {
       if (d.messageable_players !== undefined && d.messageable_players !== null) {
         return { n: d.messageable_players, champ: 'messageable_players (atteignables)' };
       }
       if (d.players !== undefined && d.players !== null) {
         return { n: d.players, champ: 'players (inscriptions, désabonnés compris)' };
       }
       return null;
     }],
    ['GET /players', `https://api.onesignal.com/players?app_id=${app}&limit=1`,
     (d) => (d.total_count === undefined || d.total_count === null ? null
       : { n: d.total_count, champ: 'total_count (inscriptions, désabonnés compris)' })],
    ['GET /api/v1/players', `https://onesignal.com/api/v1/players?app_id=${app}&limit=1`,
     (d) => (d.total_count === undefined || d.total_count === null ? null
       : { n: d.total_count, champ: 'total_count (inscriptions, désabonnés compris)' })],
  ];
  const refus = [];
  for (const [nom, url, extraire] of portes) {
    for (const prefixe of ['Key', 'Basic']) {
      try {
        const d = await json(url, { headers: { Authorization: `${prefixe} ${cle}` } });
        const r = extraire(d);
        if (r && r.n !== undefined && r.n !== null) {
          return {
            abonnes: mesure(Number(r.n), 'inscrits',
                            `${nom}, en-tête ${prefixe}, champ ${r.champ}`),
          };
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
//
// LE RELEVÉ ÉTAIT AVEUGLE SUR LE SEUL CANAL QUI POUSSE (8 décembre).
//
// Cette fonction ne lisait rien : elle rendait « indisponible » avec une
// raison écrite en dur — « ce qui existe est un GROUPE, pas une Page » — et
// « ce qu'il faut : créer la Page officielle Tandem TV ».
//
// C'était vrai le 2 décembre. La Page existe depuis le 5. Elle est passée de
// 0 à 42 puis 58 abonnés en trois jours, et le relais y publie les émissions
// — douze sur douze le 7 décembre, avec leurs permaliens. Autrement dit : le
// relevé de référence annonçait « impossible, créez la Page » à propos du
// canal qui progresse le plus vite, pendant que ce canal publiait.
//
// Un verdict écrit en dur ne vieillit pas avec le monde. Celui-ci a tenu
// trois jours de trop, et c'est la même famille de faute que tout le reste de
// la semaine : une absence que rien ne regardait.
async function facebook() {
  const token = process.env.FACEBOOK_PAGE_TOKEN;
  const pageId = process.env.FACEBOOK_PAGE_ID;
  if (!token) {
    return {
      audience: indisponible('secret FACEBOOK_PAGE_TOKEN absent de cette exécution',
                             'le passer au workflow, comme pour le relais des émissions'),
    };
  }
  if (!pageId) {
    return {
      audience: indisponible('secret FACEBOOK_PAGE_ID absent de cette exécution',
                             'le passer au workflow, comme pour le relais des émissions'),
    };
  }
  const r = await fb.identite({ token, pageId });
  if (!r.ok) {
    return { audience: indisponible(`la Page ne répond pas — ${r.erreur}`,
                                    'vérifier la validité du jeton de Page') };
  }
  const out = { page: mesure(r.page?.name, null, r.page?.link || null) };
  // UN NOMBRE ABSENT N'EST PAS ZÉRO. C'est la règle de ce fichier, et elle
  // compte doublement ici : une Page jeune peut ne pas rendre fan_count, et
  // inscrire 0 ferait croire à une audience perdue.
  const n = r.page?.fan_count;
  out.audience = (n === undefined || n === null || Number.isNaN(Number(n)))
    ? indisponible('fan_count non rendu par la Page',
                   'une Page très jeune peut ne pas le publier')
    : mesure(Number(n), 'abonnés',
             r.page?.is_published === false ? 'Page NON publiée' : 'Page publiée');
  return out;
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
  // « await » depuis le 8 décembre : facebook() interroge maintenant la Page
  // au lieu de rendre un verdict écrit en dur. Sans lui, le relevé
  // enregistrerait une promesse à la place des chiffres.
  facebook: await facebook(),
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
