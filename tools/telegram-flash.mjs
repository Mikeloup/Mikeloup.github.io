// -----------------------------------------------------------------------------
// LE FLASH PART SUR TELEGRAM.
//
// A LA LIVRAISON, CET OUTIL EST MUET. `PUBLIER` vaut « non » par défaut et
// l'atelier n'a aucun déclencheur automatique : il ne part que si Michael le
// lance à la main. D-14 : rien de public en automatique avant de l'avoir vu
// fonctionner une fois.
//
// CE QU'IL FAIT, DANS CET ORDRE
//   1. choisit l'édition (celle demandée, sinon la plus récente déposée) ;
//   2. juge sa fraîcheur — sauf si un humain l'a nommée explicitement ;
//   3. relit le journal : cette édition est-elle DÉJÀ partie ?
//   4. demande à R2 le poids de la vidéo, pour savoir par quelle voie ;
//   5. compose la légende ;
//   6. dit tout cela à l'écran — et s'arrête là si PUBLIER n'est pas « oui » ;
//   7. envoie, relit la réponse, et n'inscrit au journal que ce qui porte un
//      identifiant de message rendu par Telegram.
//
// LE JETON NE SORT JAMAIS. Il est dans l'adresse de l'API, et cette adresse
// n'est imprimée nulle part, ni en cas de succès ni en cas d'erreur.
// -----------------------------------------------------------------------------

import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../src/editions.mjs';
import * as J from '../src/journal.mjs';
import * as P from '../src/push.mjs';
import * as T from '../src/telegram.mjs';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const JETON = process.env.TELEGRAM_BOT_TOKEN || '';
const DESTINATION = process.env.TELEGRAM_DESTINATION || '@tandem_tv';
const SITE = process.env.SITE_URL || 'https://www.tandemtv.net';
const VOULUE = (process.env.EDITION || '').trim();
// A LA MAIN SEULEMENT, pour une édition nommée : une autre vidéo que celle de la
// fiche, et le renvoi d'une édition dont le message a été supprimé.
const VIDEO = (process.env.VIDEO || '').trim();
const REMPLACER = (process.env.REMPLACER || '').trim().toLowerCase() === 'oui';
const PUBLIER = (process.env.PUBLIER || 'non').trim().toLowerCase() === 'oui';

// NODE N'ATTEND QUE 250 ms PAR ADRESSE quand un nom en a plusieurs. Une
// connexion IPv4 un peu lente est alors abandonnée pour l'IPv6 ; si la machine
// n'a pas de route IPv6, `fetch` échoue aussitôt. C'est la cause probable des
// deux pannes, le 16 et le 21 décembre : 264 et 277 ms, soit ce délai.
net.setDefaultAutoSelectFamilyAttemptTimeout(5000);

const dire = (s = '') => console.log(s);

/** Le poids annoncé par R2, ou null. NE PAS SAVOIR SE DIT. */
async function poidsDe(url) {
  try {
    const r = await fetch(url, { method: 'HEAD', redirect: 'follow' });
    if (!r.ok) return { octets: null, detail: `HTTP ${r.status}` };
    const n = Number(r.headers.get('content-length'));
    if (!Number.isFinite(n) || n <= 0) return { octets: null, detail: 'sans content-length' };
    return { octets: n, detail: `${(n / 1048576).toFixed(1)} Mo` };
  } catch (e) {
    return { octets: null, detail: `injoignable (${e.message.slice(0, 60)})` };
  }
}

async function envoyer(corps, octets = null) {
  // L'adresse contient le jeton : elle ne doit apparaître dans AUCUNE trace.
  const adresse = `https://api.telegram.org/bot${JETON}/sendVideo`;
  return T.envoyerAvecReprise({
    dire,
    poster: async () => {
      const r = await fetch(adresse, {
        method: 'POST',
        ...(octets
          ? { body: T.formulaireSendVideo(corps, octets) }
          : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps) }),
      });
      return { http: r.status, corps: await r.text() };
    },
  });
}

async function main() {
  dire('');
  dire('LE FLASH SUR TELEGRAM');
  dire(`  destination : ${DESTINATION}`);
  dire(`  jeton       : ${JETON ? 'présent, NON AFFICHÉ' : 'ABSENT'}`);
  dire(`  mode        : ${PUBLIER ? 'PUBLICATION REELLE' : 'aperçu — rien ne partira'}`);
  dire('');

  if (!JETON) {
    dire('ARRET : TELEGRAM_BOT_TOKEN absent. Rien n\'a été tenté.');
    return 1;
  }

  if ((VIDEO || REMPLACER) && !VOULUE) {
    dire('ARRET : VIDEO et REMPLACER demandent une édition nommée.');
    return 1;
  }
  if (VIDEO && !/^https:\/\//.test(VIDEO)) {
    dire('ARRET : VIDEO doit être une adresse https.');
    return 1;
  }

  // --- 1. l'édition ----------------------------------------------------------
  const lu = await E.lireEditions(RACINE);
  if (!lu.lisible) {
    dire(`ARRET : ${E.DOSSIER_FLASH} illisible (${lu.erreur}).`);
    dire('        Un dossier absent n\'est pas « aucune édition ».');
    return 1;
  }
  // LE MEME TRI QUE `deLaSemaine`, mot pour mot. `rang()` rend une CHAINE
  // (« 2026-12-11-2 »), pas un nombre : une soustraction y donne NaN, le tri
  // ne fait rien, et « la plus récente » devient la première du disque. C'est
  // exactement ce qui s'est produit au premier essai, à 19h40.
  const rangees = lu.editions
    .filter((e) => E.rang(e.slug))
    .sort((a, b) => String(E.rang(b.slug)).localeCompare(String(E.rang(a.slug))));
  const fiche = VOULUE
    ? rangees.find((e) => e.slug === VOULUE)
    : rangees[0];
  if (!fiche) {
    dire(VOULUE
      ? `ARRET : aucune édition nommée « ${VOULUE} » dans ${E.DOSSIER_FLASH}.`
      : `ARRET : aucune édition déposée dans ${E.DOSSIER_FLASH}.`);
    return 1;
  }
  dire(`édition     : ${fiche.slug}${VOULUE ? ' (nommée à la main)' : ' (la plus récente)'}`);

  // --- 2. la fraîcheur -------------------------------------------------------
  // UN HUMAIN QUI NOMME UNE EDITION A DECIDE. La règle des trois heures existe
  // pour les départs automatiques, afin qu'un rattrapage ne publie pas une
  // actualité de la veille. Elle n'a pas à contredire une demande explicite.
  let fraicheur = 'fraiche';
  if (VOULUE) {
    dire('fraîcheur   : non jugée — édition nommée explicitement');
  } else {
    const heure = E.heureDAntenne(fiche.date || fiche.slug.slice(0, 10), fiche.moment);
    const v = P.jugerFraicheur({ heureAntenne: heure });
    fraicheur = v.etat;
    dire(`fraîcheur   : ${v.etat}${v.detail ? ` — ${v.detail}` : ''}`);
  }

  // --- 3. le journal ---------------------------------------------------------
  const lignes = await J.lire(RACINE, { fichier: J.FICHIER_TELEGRAM });
  const deja = J.aEtePublie(lignes, { canal: T.CANAL, quoi: fiche.slug });
  dire(`journal     : ${lignes.length} ligne(s) — cette édition : ${deja ? 'DÉJÀ PARTIE' : 'jamais partie'}`);

  // --- 4. la vidéo -----------------------------------------------------------
  const video = VIDEO || T.videoDe(fiche);
  let voie = T.POIDS_INCONNU;
  if (video) {
    const p = await poidsDe(video);
    voie = T.voieDEnvoi(p.octets);
    dire(`vidéo       : ${p.detail} → envoi par ${voie}`);
    dire(`              ${video}`);
  } else {
    dire('vidéo       : AUCUNE dans la fiche');
  }

  // --- 5. la légende ---------------------------------------------------------
  const L = T.legende(fiche, { site: SITE });
  dire(`légende     : ${L.texte.length}/${T.LEGENDE_MAX} caractères, `
    + `${L.sujets_gardes}/${L.sujets_total} sujet(s)`);

  // --- 6. faut-il envoyer ? --------------------------------------------------
  const verdict = T.faut_il_envoyer({
    fiche, dejaPublie: deja && !REMPLACER, fraicheur, legende_longueur: L.texte.length,
  });
  dire('');
  dire('--- ce qui partirait, mot pour mot -----------------------------------');
  dire(L.texte);
  dire('--- fin de la légende ------------------------------------------------');
  dire('');
  dire(`verdict     : ${T.quoiDire(verdict.pourquoi, fiche.slug)}`);

  if (!verdict.envoyer) {
    dire('');
    dire('Rien n\'a été envoyé.');
    // Un refus n'est pas un échec de la chaîne : il est prévu, et raconté.
    return 0;
  }
  if (voie === T.TROP_LOURDE) {
    dire('ARRET : la vidéo dépasse ce que Telegram accepte. Rien n\'est envoyé.');
    return 1;
  }
  if (voie === T.POIDS_INCONNU) {
    dire('ARRET : R2 n\'a pas dit le poids de la vidéo. On ne tente pas un envoi');
    dire('        dont on ignore s\'il peut aboutir — on ne devine pas.');
    return 1;
  }

  if (!PUBLIER) {
    dire('');
    dire('APERÇU : tout est en place, et rien n\'est parti.');
    dire('         Relance avec publier = oui pour envoyer vraiment.');
    return 0;
  }

  // --- 7. l'envoi ------------------------------------------------------------
  dire('');
  dire('envoi…');
  // AU-DELÀ DE 20 Mo, Telegram ne va pas chercher la vidéo : on lui envoie le
  // fichier. C'est le cas des vidéos illustrées, à partir du 22 décembre.
  let octets = null;
  if (voie === T.PAR_TELEVERSEMENT) {
    const f = await fetch(video);
    if (!f.ok) {
      dire(`ARRET : vidéo illisible (HTTP ${f.status}). Rien n'est envoyé.`);
      return 1;
    }
    octets = await f.arrayBuffer();
  }
  const r = await envoyer(T.corpsSendVideo({
    destination: DESTINATION, video, legende: L.texte,
  }), octets);
  const adresse = r.ok ? T.adresseDuMessage(DESTINATION, r.id) : '';
  dire(r.ok
    ? `PUBLIE : message ${r.id}${adresse ? ` — ${adresse}` : ''}`
    : `ECHEC : ${r.detail}`);

  await J.inscrire(RACINE, {
    canal: T.CANAL,
    type: 'flash',
    quoi: fiche.slug,
    etat: r.ok ? J.PUBLIE : J.ECHOUE,
    id: r.id,
    adresse,
    detail: r.detail,
  }, { fichier: J.FICHIER_TELEGRAM });
  dire(`journal     : ligne inscrite dans ${J.FICHIER_TELEGRAM}`);

  return r.ok ? 0 : 1;
}

main().then((c) => { process.exitCode = c; }, (e) => {
  console.error(`ARRET : ${e.message}`);
  process.exitCode = 1;
});
