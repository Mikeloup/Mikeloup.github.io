// -----------------------------------------------------------------------------
// Les extraits d'interviews en Reels sur la Page Facebook : les DECISIONS.
//
// Rien ici ne parle à Meta, sauf commenter(). Tout le reste est du calcul pur,
// pour pouvoir être éprouvé sans jeton : quel extrait, quel jour, quel texte.
// L'outil qui publie est tools/facebook-reels.mjs.
// -----------------------------------------------------------------------------

import { PUBLIE, ECHOUE, INDETERMINE } from './journal.mjs';

const API = 'https://graph.facebook.com/v21.0';
export const CANAL = 'facebook';
export const TYPE = 'reel-interview';
export const RELEASE = 'https://github.com/mikeloup/mikeloup.github.io/releases/download/reels';

/** Deux refus de Meta le même jour : on attend le lendemain. */
export const ECHECS_MAX_PAR_JOUR = 2;

/** La date (AAAA-MM-JJ), le jour de semaine (0 = dimanche) et l'heure en Israël. */
export function heureIsrael(quand = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(quand)).map((x) => [x.type, x.value]));
  const date = `${p.year}-${p.month}-${p.day}`;
  return { date, jour: new Date(`${date}T12:00:00Z`).getUTCDay(), heure: Number(p.hour) };
}

/**
 * Est-ce le moment de publier ? Rend `{ oui, pourquoi }`.
 *
 * On raisonne en FENETRE et non en heure pile : les horloges GitHub partent
 * parfois avec des heures de retard, et la chaîne est surtout réveillée par
 * les déploiements du site. Rien le samedi ; le vendredi, avant Chabbat.
 */
export function moment(reglages, quand = new Date()) {
  const { date, jour, heure } = heureIsrael(quand);
  if (reglages?.actif !== true) return { oui: false, pourquoi: 'la publication automatique est éteinte (actif : false)' };
  if (reglages.debut && date < reglages.debut) return { oui: false, pourquoi: `le test commence le ${reglages.debut}` };
  if (reglages.fin && date > reglages.fin) return { oui: false, pourquoi: `le test s'est terminé le ${reglages.fin}` };
  if (jour === 6) return { oui: false, pourquoi: 'rien le samedi' };
  const [de, a] = reglages.fenetre?.[jour === 5 ? 'vendredi' : 'semaine'] || [];
  if (!(heure >= de && heure < a)) return { oui: false, pourquoi: `hors de la fenêtre ${de} h - ${a} h (il est ${heure} h en Israël)` };
  return { oui: true, pourquoi: '' };
}

/**
 * Le test est-il en cours ? Pendant ce temps, les émissions ne partent plus en
 * lien : l'extrait les remplace, avec l'adresse en premier commentaire.
 */
export function testEnCours(reglages, quand = new Date()) {
  const { date } = heureIsrael(quand);
  return reglages?.actif === true && date >= reglages.debut && date <= reglages.fin;
}

const desReels = (lignes) => (lignes || []).filter((l) => l?.canal === CANAL && l?.type === TYPE);

/** Ce que le journal interdit aujourd'hui. Rend une phrase, ou '' si la voie est libre. */
export function freinDuJour(lignes, quand = new Date()) {
  const { date } = heureIsrael(quand);
  const duJour = desReels(lignes).filter((l) => heureIsrael(l.quand).date === date);
  // UN ENVOI INCERTAIN COMPTE COMME UN ENVOI : mieux vaut un jour sans extrait
  // que deux extraits le même jour, ou deux fois le même.
  if (duJour.some((l) => l.etat === PUBLIE || l.etat === INDETERMINE)) return 'un extrait est déjà parti aujourd\'hui';
  if (duJour.filter((l) => l.etat === ECHOUE).length >= ECHECS_MAX_PAR_JOUR) return `${ECHECS_MAX_PAR_JOUR} échecs aujourd'hui : on réessaiera demain`;
  return '';
}

/** Le premier extrait de la liste que le journal ne porte ni publié ni incertain. */
export function prochain(extraits, lignes) {
  const pris = new Set(desReels(lignes)
    .filter((l) => l.etat === PUBLIE || l.etat === INDETERMINE).map((l) => l.quoi));
  return (extraits || []).find((e) => !pris.has(e.id)) || null;
}

/** L'adresse publique du fichier, que Meta vient chercher lui-même. */
export const adresseFichier = (extrait) => `${RELEASE}/${extrait.id}.mp4`;

/** Le texte. PREMIERE LIGNE = EMPREINTE : c'est elle qu'on cherche sur la Page. */
export function legende(extrait) {
  return [
    extrait.titre,
    `Un extrait de « ${extrait.emission} », sur Tandem TV.\nL'émission entière est en premier commentaire.`,
    'Suivez la Page Tandem TV pour voir les prochains extraits.',
  ].join('\n\n');
}

export const commentaire = (extrait) => `L'émission entière : https://youtu.be/${extrait.youtube}`;

/** Déjà sur la Page ? true, false, ou null si l'on n'a pas pu regarder. */
export function dejaSurLaPage(videos, extrait) {
  if (!Array.isArray(videos)) return null;
  return videos.some((v) => [v?.title, String(v?.description || '').split('\n')[0]]
    .some((t) => String(t || '').trim() === extrait.titre));
}

/** Les défauts de la liste. Un tableau vide veut dire qu'elle est saine. */
export function defauts(extraits) {
  const d = [];
  const vus = new Set();
  for (const e of extraits || []) {
    if (!/^TTV\d{8}$/.test(e.id || '')) d.push(`identifiant illisible : ${e.id}`);
    if (!/^[\w-]{11}$/.test(e.youtube || '')) d.push(`${e.id} : adresse YouTube absente ou fausse`);
    if (!String(e.titre || '').trim() || !String(e.emission || '').trim()) d.push(`${e.id} : titre ou émission vide`);
    for (const cle of [e.id, e.titre]) {
      if (vus.has(cle)) d.push(`en double : ${cle}`);
      vus.add(cle);
    }
  }
  return d;
}

/** Écrit un commentaire au nom de la Page. Public à la seconde. */
export async function commenter({ token, objetId, message }) {
  if (!token || !objetId || !message) return { ok: false, erreur: 'jeton, publication ou message absent' };
  try {
    const r = await fetch(`${API}/${encodeURIComponent(objetId)}/comments`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ message, access_token: token }).toString(),
    });
    const d = await r.json();
    if (d?.error) return { ok: false, erreur: d.error.message || `HTTP ${r.status}` };
    return d?.id ? { ok: true, id: d.id } : { ok: false, erreur: 'Meta n\'a rendu aucun identifiant' };
  } catch (e) {
    return { ok: false, erreur: e.message };
  }
}
