// Worker Cloudflare « tandem-sondage » : compte les votes du sondage de
// l'app Tandem TV. Une liaison KV nommée VOTES est nécessaire.
//
//   GET  /?id=2026-12-18                 -> { id, total, votes: [n0, n1, ...] }
//   POST /  {"id":"2026-12-18","choix":2} -> idem, après avoir compté le vote
//
// Un vote par appareil et par sondage : l'app envoie un identifiant anonyme
// (« appareil »), et l'adresse IP sert de garde-fou (50 votes au plus par
// IP et par sondage). Aucune donnée personnelle n'est gardée : seulement des
// empreintes SHA-256, effacées au bout de 30 jours.
//
// Aussi, depuis le 19/12 : « À suivre » de Tandem Radio.
//   GET /radio  -> ce que le programmateur du Mac mini a publié en dernier
//   PUT /radio  (en-tête x-cle = variable secrète RADIO_CLE) -> enregistre

const ENTETES = {
  'content-type': 'application/json; charset=utf-8',
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
  'access-control-allow-headers': 'content-type',
};
const repondre = (corps, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: ENTETES });
const ID = /^[0-9a-z-]{1,40}$/;

async function empreinte(texte) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

async function lire(env, id) {
  const brut = await env.VOTES.get(`compte:${id}`);
  const votes = brut ? JSON.parse(brut) : [];
  return { id, total: votes.reduce((a, b) => a + b, 0), votes };
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: ENTETES });
    const url = new URL(req.url);

    if (url.pathname === '/radio') {
      if (req.method === 'GET') {
        const brut = await env.VOTES.get('radio:a-suivre');
        return repondre(brut ? JSON.parse(brut) : {});
      }
      if (req.method === 'PUT') {
        if (!env.RADIO_CLE || req.headers.get('x-cle') !== env.RADIO_CLE) return repondre({ erreur: 'cle' }, 403);
        const texte = await req.text();
        if (texte.length > 4000) return repondre({ erreur: 'taille' }, 413);
        try { JSON.parse(texte); } catch { return repondre({ erreur: 'json' }, 400); }
        await env.VOTES.put('radio:a-suivre', texte, { expirationTtl: 6 * 3600 });
        return repondre({ ok: true });
      }
      return repondre({ erreur: 'methode' }, 405);
    }

    if (req.method === 'GET') {
      const id = url.searchParams.get('id') || '';
      if (!ID.test(id)) return repondre({ erreur: 'id' }, 400);
      return repondre(await lire(env, id));
    }

    if (req.method === 'POST') {
      let d;
      try { d = await req.json(); } catch { return repondre({ erreur: 'json' }, 400); }
      const id = String(d.id || '');
      const choix = Number(d.choix);
      const appareil = String(d.appareil || '').slice(0, 80);
      if (!ID.test(id) || !Number.isInteger(choix) || choix < 0 || choix > 9 || !appareil) {
        return repondre({ erreur: 'vote' }, 400);
      }
      const trente = { expirationTtl: 30 * 86400 };
      const cleAppareil = `a:${id}:${await empreinte(appareil)}`;
      if (await env.VOTES.get(cleAppareil)) return repondre({ ...(await lire(env, id)), deja: true });
      const ip = req.headers.get('cf-connecting-ip') || '';
      const cleIp = `ip:${id}:${await empreinte(ip)}`;
      const parIp = Number(await env.VOTES.get(cleIp) || 0);
      if (parIp >= 50) return repondre({ ...(await lire(env, id)), limite: true }, 429);

      const actuel = await lire(env, id);
      const votes = actuel.votes.slice();
      while (votes.length <= choix) votes.push(0);
      votes[choix] += 1;
      await env.VOTES.put(`compte:${id}`, JSON.stringify(votes));
      await env.VOTES.put(cleAppareil, '1', trente);
      await env.VOTES.put(cleIp, String(parIp + 1), trente);
      return repondre({ id, total: actuel.total + 1, votes });
    }
    return repondre({ erreur: 'methode' }, 405);
  },
};
