// Instagram est remplace par un faux : aucun appel reel ne peut sortir.
import { publierReel, comptesDesignes } from '../src/instagram.mjs';
import assert from 'node:assert';
const attendre = globalThis.setTimeout;
globalThis.setTimeout = (f) => attendre(f, 0);
async function cas(nom, comptes, { refuse = () => null, enLigneApresErreur = false, relecture = true }) {
  const envois = []; let publies = 0, erreurs = 0;
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url); const rep = (x, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => x });
    if (o.method === 'POST' && u.endsWith('/media')) {
      const c = JSON.parse(new URLSearchParams(o.body).get('collaborators') || '[]'); envois.push(c);
      const m = refuse(c); if (m) { erreurs += 1; return rep({ error: m }, false); }
      return rep({ id: 'c1' });
    }
    if (o.method === 'POST') { publies += 1; return rep({ id: 'p1' }); }
    if (u.includes('/me') || u.includes('/media?')) {
      if (!relecture && erreurs) return rep({}, false);
      return rep({ data: enLigneApresErreur && erreurs ? [{ caption: 'Une legende assez longue' }] : [] });
    }
    return rep({ status_code: 'FINISHED' });
  };
  const r = await publierReel({ token: 'faux', userId: '1', videoUrl: 'https://exemple.test/a.mp4', caption: 'Une legende assez longue', collaborateurs: comptes });
  console.log(nom, '->', JSON.stringify({ envois, publies, ok: r.ok, refus: r.refus?.surs }));
  assert(publies <= 1); assert(envois.length <= 3); return { r, envois, publies };
}
const nomme = (n) => (c) => (c.includes(n) ? { message: 'Invalid parameter', error_user_msg: `@${n} cannot be invited.` } : null);
const muet = (c) => (c.length ? { message: 'An unexpected error has occurred' } : null);
let t = await cas('tout accepte', ['a.b', 'invite_ok'], {}); assert.equal(t.envois.length, 1);
t = await cas('refus qui nomme l invite', ['a.b', 'invite_ok'], { refuse: nomme('invite_ok') }); assert.deepEqual(t.envois[1], ['a.b']); assert.equal(t.publies, 1);
t = await cas('refus sans nom', ['a.b', 'invite_ok'], { refuse: muet }); assert.deepEqual(t.envois[1], []); assert.equal(t.publies, 1); assert.deepEqual(t.r.refus.surs, []);
t = await cas('erreur mais deja en ligne', ['a.b'], { refuse: muet, enLigneApresErreur: true }); assert.equal(t.publies, 0); assert.equal(t.envois.length, 1);
t = await cas('relecture impossible', ['a.b'], { refuse: muet, relecture: false }); assert.equal(t.publies, 0); assert.equal(t.r.ok, false);
t = await cas('video refusee pour tous', ['a.b', 'c'], { refuse: () => ({ message: 'bad video' }) }); assert.equal(t.publies, 0); assert.equal(t.r.refus, undefined);
assert.deepEqual(comptesDesignes('compte haas.jerome2 refuse', ['haas.jerome']), []);
assert.deepEqual(comptesDesignes('@haas.jerome.', ['haas.jerome']), ['haas.jerome']);
console.log('essais envoi : tous bons');
