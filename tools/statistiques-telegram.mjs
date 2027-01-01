// -----------------------------------------------------------------------------
// Relever les abonnes du canal Telegram et, si Telegram les montre, les vues
// des messages recents. Lecture seule : aucun message n'est envoye.
//
// Le bot n'a pas acces aux vues. On les lit sur la page publique du canal
// (t.me/s/...), qui n'existe que pour un CANAL public : un groupe n'en a pas.
// Ce qui n'est pas lisible reste null, avec la raison.
//
// Variables : TELEGRAM_BOT_TOKEN, TELEGRAM_DESTINATION (facultatif), ECRIRE=oui.
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOSSIER = path.join(ROOT, 'data', 'statistiques', 'telegram');
const JOURS = 22;

/** « 1.2K » -> 1200. Rend null si ce n'est pas un nombre. */
export function nombreCourt(t) {
  const m = String(t || '').trim().match(/^([\d.]+)\s*([KM]?)$/i);
  return m ? Math.round(Number(m[1]) * ({ K: 1e3, M: 1e6 }[m[2].toUpperCase()] || 1)) : null;
}

/** Les messages de la page publique : { id, publie_le, vues, debut }. */
export function messagesDeLaPage(html) {
  return String(html).split(/(?=<div class="tgme_widget_message_wrap)/).slice(1).map((bloc) => ({
    id: bloc.match(/data-post="[^"/]+\/(\d+)"/)?.[1] || null,
    publie_le: bloc.match(/<time[^>]*datetime="([^"]+)"/)?.[1] || null,
    vues: nombreCourt(bloc.match(/tgme_widget_message_views">([^<]+)</)?.[1]),
    debut: (bloc.match(/tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/)?.[1] || '')
      .replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '').trim().split('\n')[0].slice(0, 100),
  })).filter((m) => m.id && m.publie_le);
}

export async function relever({ jeton, canal, maintenant = Date.now() }) {
  const bot = async (methode) => {
    try {
      const r = await fetch(`https://api.telegram.org/bot${jeton}/${methode}`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: canal }),
      });
      const d = await r.json().catch(() => ({}));
      return d.ok ? { ok: true, valeur: d.result } : { ok: false, pourquoi: d.description || `HTTP ${r.status}` };
    } catch { return { ok: false, pourquoi: 'reseau' }; }   // jamais l'adresse : elle porte le jeton
  };
  const fiche = await bot('getChat');
  const compte = await bot('getChatMemberCount');
  const nom = fiche.valeur?.username || null;
  const sortie = {
    releve_le: new Date(maintenant).toISOString(), canal: nom, genre: fiche.valeur?.type || null,
    abonnes: compte.ok && Number.isFinite(compte.valeur) ? compte.valeur : null,
    messages: null, indisponible: {},
  };
  if (!compte.ok) sortie.indisponible.abonnes = compte.pourquoi;
  if (fiche.valeur?.type !== 'channel' || !nom) {
    sortie.indisponible.vues = 'pas un canal public : Telegram ne montre pas les vues';
    return sortie;
  }
  const depuis = maintenant - JOURS * 86400000;
  const tous = new Map(); let avant = '';
  try {
    for (let n = 0; n < 12; n += 1) {
      const r = await fetch(`https://t.me/s/${nom}${avant ? `?before=${avant}` : ''}`);
      const lot = r.ok ? messagesDeLaPage(await r.text()) : [];
      if (!lot.length) break;
      for (const m of lot) if (Date.parse(m.publie_le) >= depuis) tous.set(m.id, m);
      const plusVieux = Math.min(...lot.map((m) => Number(m.id)));
      if (lot.some((m) => Date.parse(m.publie_le) < depuis) || String(plusVieux) === avant) break;
      avant = String(plusVieux);
    }
  } catch { /* traite juste apres */ }
  if (tous.size) sortie.messages = [...tous.values()].sort((a, b) => b.id - a.id);
  else sortie.indisponible.vues = 'page publique du canal vide ou illisible';
  return sortie;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { TELEGRAM_BOT_TOKEN: jeton, TELEGRAM_DESTINATION: canal = '@tandem_tv' } = process.env;
  if (!jeton || !canal) { console.error('ECHEC : jeton ou canal Telegram absent.'); process.exit(1); }
  const r = await relever({ jeton, canal });
  console.log(`Telegram : ${r.abonnes ?? 'n/d'} abonnes, ${r.genre}, ${r.messages?.length ?? 'n/d'} messages en ${JOURS} jours ${JSON.stringify(r.indisponible)}`);
  for (const m of (r.messages || []).slice(0, 12)) console.log(`${m.publie_le.slice(0, 16)} | vues ${m.vues ?? 'n/d'} | ${m.debut.slice(0, 60)}`);
  if (String(process.env.ECRIRE || 'non').toLowerCase() === 'oui') {
    await fs.mkdir(DOSSIER, { recursive: true });
    const nom = `telegram-${r.releve_le.replace(/\D/g, '').slice(0, 14)}.json`;
    await fs.writeFile(path.join(DOSSIER, nom), JSON.stringify(r, null, 1) + '\n', 'utf8');
    console.log(`Ecrit : data/statistiques/telegram/${nom}`);
  }
}
