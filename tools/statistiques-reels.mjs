// -----------------------------------------------------------------------------
// Relever les vues et les reactions de chaque Reel des trois dernieres semaines.
//
// Lecture seule : ce programme ne publie, ne modifie et n'efface rien.
// Les chiffres de Meta sont CUMULES depuis la publication. On garde donc un
// releve date par passage : pour comparer deux semaines, le bilan du lundi
// prend des Reels releves au meme age.
//
// UNE DONNEE INDISPONIBLE RESTE INDISPONIBLE, JAMAIS ZERO (null + pourquoi).
//
// Variables : INSTAGRAM_TOKEN (secret), ECRIRE=oui pour enregistrer.
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://graph.instagram.com/v21.0';   // PAS graph.facebook.com
const DOSSIER = path.join(ROOT, 'data', 'statistiques', 'reels');
const JOURS = 22;
const METRIQUES = ['views', 'reach', 'likes', 'comments', 'shares', 'saved'];

/**
 * Flash : premiere ligne de la legende. Interview : la legende dit « L'interview
 * de ... ». Tout le reste (partenaires, autres emissions) est a part.
 */
export function categorie(legende) {
  const t = String(legende || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2019\u2018]/g, "'").toLowerCase();
  if (/\bflash\b/.test(t.split('\n')[0])) return 'flash';
  return /\bl'interview de\b/.test(t) ? 'interview' : 'autre';
}

async function lire(chemin, params) {
  const url = new URL(chemin.startsWith('http') ? chemin : `${API}/${chemin}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${process.env.INSTAGRAM_TOKEN}` } });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return { ok: true, data };
    const e = data?.error || {};
    return { ok: false, pourquoi: `HTTP ${res.status} ${e.code ?? ''} ${e.message || ''}`.trim() };
  } catch (err) {
    return { ok: false, pourquoi: `reseau : ${err.message}` };
  }
}

const valeur = (d, m) => {
  const x = (d?.data || []).find((l) => l.name === m);
  const v = x?.values?.[0]?.value ?? x?.total_value?.value;
  return Number.isFinite(v) ? v : null;
};

/** Toutes les metriques d'un coup ; si Meta refuse, une par une. */
export async function mesurer(id) {
  const mesures = {}; const pourquoi = {};
  const tout = await lire(`${id}/insights`, { metric: METRIQUES.join(',') });
  for (const m of METRIQUES) {
    let v = tout.ok ? valeur(tout.data, m) : null;
    if (v === null) {
      const seul = await lire(`${id}/insights`, { metric: m });
      v = seul.ok ? valeur(seul.data, m) : null;
      if (v === null) pourquoi[m] = seul.ok ? 'reponse sans valeur' : seul.pourquoi;
    }
    mesures[m] = v;
  }
  return { mesures, pourquoi };
}

export async function relever(maintenant = Date.now()) {
  const depuis = maintenant - JOURS * 86400000;
  const reels = []; let apres = null; let complet = false;
  for (let page = 0; page < 10 && !complet; page += 1) {
    const r = await lire('me/media', {
      fields: 'id,caption,timestamp,media_product_type,permalink,like_count,comments_count',
      limit: '50', ...(apres ? { after: apres } : {}),
    });
    if (!r.ok) throw new Error(`liste des publications illisible (${r.pourquoi})`);
    const lot = r.data.data || [];
    for (const m of lot) {
      if (Date.parse(m.timestamp) < depuis) { complet = true; continue; }
      if (m.media_product_type === 'REELS') reels.push(m);
    }
    apres = r.data.paging?.cursors?.after;
    if (!apres || !r.data.paging?.next || !lot.length) complet = true;
  }
  const sortie = [];
  for (const m of reels) {
    const { mesures, pourquoi } = await mesurer(m.id);
    // Ces deux compteurs ne demandent aucun droit particulier.
    if (mesures.likes === null && Number.isFinite(m.like_count)) { mesures.likes = m.like_count; delete pourquoi.likes; }
    if (mesures.comments === null && Number.isFinite(m.comments_count)) { mesures.comments = m.comments_count; delete pourquoi.comments; }
    sortie.push({
      id: m.id, publie_le: m.timestamp, categorie: categorie(m.caption), lien: m.permalink || null,
      debut: String(m.caption || '').split('\n')[0].slice(0, 120),
      emission: String(m.caption || '').split('\n').map((l) => l.trim()).filter(Boolean)[1]?.slice(0, 80) || null, ...mesures,
      ...(Object.keys(pourquoi).length ? { indisponible: pourquoi } : {}),
    });
  }
  return { releve_le: new Date(maintenant).toISOString(), jours: JOURS, complet, reels: sortie };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.env.INSTAGRAM_TOKEN) { console.error('ECHEC : INSTAGRAM_TOKEN absent.'); process.exit(1); }
  try {
    const r = await relever();
    console.log(`Reels depuis ${JOURS} jours : ${r.reels.length} (liste complete : ${r.complet ? 'oui' : 'NON'})`);
    for (const x of r.reels) {
      console.log([x.publie_le.slice(0, 16), x.categorie.padEnd(9), ...METRIQUES.map((m) => `${m} ${x[m] ?? 'n/d'}`), x.debut.slice(0, 40), x.emission].join(' | '));
      if (x.indisponible) console.log(`    indisponible : ${JSON.stringify(x.indisponible)}`);
    }
    if (String(process.env.ECRIRE || 'non').toLowerCase() === 'oui') {
      await fs.mkdir(DOSSIER, { recursive: true });
      const nom = `reels-${r.releve_le.replace(/\D/g, '').slice(0, 14)}.json`;
      await fs.writeFile(path.join(DOSSIER, nom), JSON.stringify(r, null, 1) + '\n', 'utf8');
      console.log(`Ecrit : data/statistiques/reels/${nom}`);
    }
  } catch (err) {
    console.error(`ECHEC : ${err.message}`);
    process.exit(1);
  }
}
