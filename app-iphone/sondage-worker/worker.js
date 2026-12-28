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
//
// Et depuis le 26/12 : les alertes « Me prévenir » de l'app.
//   PUT /alertes  {"abonne":"<id OneSignal>","suivis":["e:…","p:…","c:…","s:iran"],"silence":[debut,fin]?}
//                 -> garde les choix de cet iPhone (liste vide = tout effacer)
//   GET /alertes  (en-tête x-cle = variable secrète ALERTES_CLE)
//                 -> { abonnes: { "<id>": [suivis] } }, lu par le site
// Rien d'autre n'est gardé : ni nom, ni adresse, seulement l'identifiant
// d'abonnement OneSignal (déjà connu de OneSignal) et la liste des suivis.
// Effacé de lui-même après 120 jours sans ouverture de l'app.

const ENTETES = {
  'content-type': 'application/json; charset=utf-8',
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
  'access-control-allow-headers': 'content-type, x-cle',
};
const repondre = (corps, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: ENTETES });
const ID = /^[0-9a-z-]{1,40}$/;
const ABONNE = /^[0-9a-f-]{20,64}$/i;
const SUIVI = /^[ecps]:[a-z0-9-]{1,60}$/;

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

    if (url.pathname === '/alertes') {
      if (req.method === 'PUT') {
        let d;
        try { d = await req.json(); } catch { return repondre({ erreur: 'json' }, 400); }
        const abonne = String(d.abonne || '');
        if (!ABONNE.test(abonne)) return repondre({ erreur: 'abonne' }, 400);
        const suivis = [...new Set((Array.isArray(d.suivis) ? d.suivis : []).map(String))].filter((x) => SUIVI.test(x));
        if (suivis.length > 200) return repondre({ erreur: 'taille' }, 413);
        // Chabbat et fêtes (28/12) : fenêtre [début, fin] en secondes Unix,
        // envoyée par l'app si l'option est allumée. L'alerte attend la fin.
        const w = Array.isArray(d.silence) && d.silence.length === 2 && d.silence.every((x) => Number.isInteger(x) && x > 0)
          && d.silence[1] > d.silence[0] && d.silence[1] - d.silence[0] < 5 * 86400 ? d.silence : null;
        if (suivis.length === 0) await env.VOTES.delete(`al:${abonne}`);
        else await env.VOTES.put(`al:${abonne}`, JSON.stringify(w ? { s: suivis, w } : suivis), { expirationTtl: 120 * 86400 });
        return repondre({ ok: true, suivis: suivis.length });
      }
      if (req.method === 'GET') {
        if (!env.ALERTES_CLE || req.headers.get('x-cle') !== env.ALERTES_CLE) return repondre({ erreur: 'cle' }, 403);
        const abonnes = {};
        const silences = {};
        let curseur;
        do {
          const page = await env.VOTES.list({ prefix: 'al:', cursor: curseur });
          for (const k of page.keys) {
            const brut = await env.VOTES.get(k.name);
            if (!brut) continue;
            const v = JSON.parse(brut);
            const id = k.name.slice(3);
            if (Array.isArray(v)) abonnes[id] = v;
            else { abonnes[id] = v.s || []; if (v.w) silences[id] = v.w; }
          }
          curseur = page.list_complete ? undefined : page.cursor;
        } while (curseur);
        return repondre({ abonnes, silences });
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
