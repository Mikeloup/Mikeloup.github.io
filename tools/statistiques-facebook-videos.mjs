// -----------------------------------------------------------------------------
// Relever les vues des videos de la Page Facebook (trois dernieres semaines).
//
// Lecture seule. Les vues sont CUMULEES : on garde un releve date par passage.
// Le champ « views » d'une video de la Page se lit sans le droit read_insights.
//
// « copie » : video recopiee le 30/12/2026 depuis la nouvelle Page, a sa date
// d'origine. Ses premieres vues sont restees sur l'autre Page : le bilan doit
// le savoir, sinon la semaine parait plus faible qu'elle n'a ete.
//
// Variables : FACEBOOK_PAGE_TOKEN, FACEBOOK_PAGE_ID (secrets), ECRIRE=oui.
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://graph.facebook.com/v21.0';
const DOSSIER = path.join(ROOT, 'data', 'statistiques', 'facebook-videos');
const JOURS = 22;
const nombre = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));

/** Flash, extrait publie par notre relais, ou autre. */
export function categorie(video, extraits) {
  const titre = String(video.title || video.description || '').split('\n')[0];
  if (/\bflash\b/i.test(titre)) return 'flash';
  return extraits.has(String(video.id)) || extraits.has(titre.trim()) ? 'extrait' : 'autre';
}

async function lire(chemin, params) {
  const url = new URL(`${API}/${chemin}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${process.env.FACEBOOK_PAGE_TOKEN}` } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = data?.error || {};
    throw new Error(`HTTP ${res.status} ${e.code ?? ''} ${e.message || ''}`.trim());
  }
  return data;
}

export async function relever(pageId, extraits, maintenant = Date.now()) {
  const depuis = maintenant - JOURS * 86400000;
  const page = await lire(pageId, { fields: 'fan_count,followers_count' });
  const videos = []; let apres = null; let complet = false;
  for (let n = 0; n < 8 && !complet; n += 1) {
    const d = await lire(`${pageId}/videos`, {
      type: 'uploaded', limit: '50',
      fields: 'id,title,description,created_time,backdated_time,views,length,permalink_url',
      ...(apres ? { after: apres } : {}),
    });
    const lot = d.data || [];
    for (const v of lot) {
      const quand = v.backdated_time || v.created_time;
      if (Date.parse(quand) >= depuis) {
        videos.push({
          id: v.id, publie_le: quand, categorie: categorie(v, extraits),
          copie: Boolean(v.backdated_time), vues: nombre(v.views),
          titre: String(v.title || v.description || '').split('\n')[0].slice(0, 120),
        });
      }
    }
    // Une copie est classee a sa date d'envoi : on ne s'arrete que lorsqu'une
    // page entiere est plus ancienne que la fenetre.
    if (lot.length && lot.every((v) => Date.parse(v.created_time) < depuis)) complet = true;
    apres = d.paging?.cursors?.after;
    if (!apres || !d.paging?.next || !lot.length) complet = true;
  }
  return {
    releve_le: new Date(maintenant).toISOString(), page_id: String(pageId), jours: JOURS, complet,
    abonnes: nombre(page.fan_count), suivent: nombre(page.followers_count), videos,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { FACEBOOK_PAGE_TOKEN: jeton, FACEBOOK_PAGE_ID: pageId } = process.env;
  if (!jeton || !pageId) { console.error('ECHEC : jeton ou identifiant de Page absent.'); process.exit(1); }
  try {
    const journal = await fs.readFile(path.join(ROOT, 'data', 'journal-facebook.jsonl'), 'utf8').catch(() => '');
    const extraits = new Set();
    for (const ligne of journal.split('\n')) {
      try {
        const l = JSON.parse(ligne);
        // L'identifiant, et le titre : une copie a change d'identifiant.
        if (l.type === 'reel-interview') {
          if (l.id) extraits.add(String(l.id));
          if (l.detail?.includes(' | ')) extraits.add(String(l.detail).trim());
        }
      } catch { /* ligne vide ou abimee */ }
    }
    const r = await relever(pageId, extraits);
    console.log(`Facebook : ${r.abonnes ?? 'n/d'} abonnes, ${r.suivent ?? 'n/d'} suivent ; ${r.videos.length} videos en ${JOURS} jours (liste complete : ${r.complet ? 'oui' : 'NON'})`);
    for (const v of r.videos) console.log([v.publie_le.slice(0, 16), v.categorie.padEnd(7), v.copie ? 'copie' : '     ', `vues ${v.vues ?? 'n/d'}`, v.id, v.titre.slice(0, 55)].join(' | '));
    if (String(process.env.ECRIRE || 'non').toLowerCase() === 'oui') {
      await fs.mkdir(DOSSIER, { recursive: true });
      const nom = `facebook-${r.releve_le.replace(/\D/g, '').slice(0, 14)}.json`;
      await fs.writeFile(path.join(DOSSIER, nom), JSON.stringify(r, null, 1) + '\n', 'utf8');
      console.log(`Ecrit : data/statistiques/facebook-videos/${nom}`);
    }
  } catch (err) {
    console.error(`ECHEC : ${err.message}`);
    process.exit(1);
  }
}
