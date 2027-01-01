// Instagram est remplace par un faux : aucun appel reel ne peut sortir.
import { publierReel, comptesAIdentifier } from '../src/instagram.mjs';
import fs from 'node:fs';
import assert from 'node:assert';

// 1. Qui identifie-t-on ?
const carnet = { identifies: {
  'David Lisnard': { compte: '@compte.cite', confirme: true },
  'Pas Confirme': { compte: 'non_confirme', confirme: false },
  'Presque Oui': { compte: 'presque', confirme: 'true' },
  'Sans Fiche': 'chaine_seule',
  'Compte Faux': { compte: 'https://exemple.test/x', confirme: true },
  'Élie Ben': { compte: 'elie.ben', confirme: true },
} };
const qui = (t, exclus) => comptesAIdentifier([t], carnet, exclus);
assert.deepEqual(qui('David Lisnard peut-il gagner ? | Un Invite'), ['compte.cite']);
assert.deepEqual(qui('Lisnard peut-il gagner ?'), []);
assert.deepEqual(qui('David Lisnardin'), []);
assert.deepEqual(qui('Jean-David Lisnard'), []);
assert.deepEqual(qui('Pas Confirme, Presque Oui, Sans Fiche, Compte Faux'), []);
assert.deepEqual(qui('avec E\u0301lie Ben.'), ['elie.ben']);
assert.deepEqual(qui('Élie Benamou'), []);
assert.deepEqual(qui('David Lisnard', ['Compte.Cite']), []);
assert.deepEqual(comptesAIdentifier(['David Lisnard'], {}), []);
const reel = JSON.parse(fs.readFileSync(new URL('../data/instagram-collaborateurs.json', import.meta.url), 'utf8'));
for (const f of Object.values(reel.identifies)) assert(typeof f === 'object' && f.compte);

// 2. L'envoi et ses replis.
const attendre = globalThis.setTimeout;
globalThis.setTimeout = (f) => attendre(f, 0);
async function cas(nom, collaborateurs, identifies, { refuse = () => null, enLigneApresErreur = false } = {}) {
  const envois = []; let publies = 0, erreurs = 0;
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url); const rep = (x, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => x });
    if (o.method === 'POST' && u.endsWith('/media')) {
      const p = new URLSearchParams(o.body);
      const c = JSON.parse(p.get('collaborators') || '[]');
      const t = JSON.parse(p.get('user_tags') || '[]');
      assert(t.every((x) => Object.keys(x).join() === 'username'));
      assert(p.get('user_tags') !== '[]');
      const e = [c, t.map((x) => x.username)]; envois.push(e);
      const m = refuse(...e); if (m) { erreurs += 1; return rep({ error: m }, false); }
      return rep({ id: 'c1' });
    }
    if (o.method === 'POST') { publies += 1; return rep({ id: 'p1' }); }
    if (u.includes('/me') || u.includes('/media?')) {
      return rep({ data: enLigneApresErreur && erreurs ? [{ caption: 'Une legende assez longue' }] : [] });
    }
    return rep({ status_code: 'FINISHED' });
  };
  const r = await publierReel({ token: 'faux', userId: '1', videoUrl: 'https://exemple.test/a.mp4', caption: 'Une legende assez longue', collaborateurs, identifies });
  console.log(nom, '->', JSON.stringify({ envois, publies, ok: r.ok, refus: r.refus, refusIdentification: r.refusIdentification }));
  assert(publies <= 1); assert(envois.length <= 3);
  return { r, envois, publies };
}
const muet = { message: 'An unexpected error has occurred' };
const nomme = (n) => ({ message: 'Invalid parameter', error_user_msg: `@${n} cannot be tagged.` });

let t = await cas('tout accepte', ['a.b'], ['cite']);
assert.deepEqual(t.envois, [[['a.b'], ['cite']]]); assert.equal(t.r.refusIdentification, undefined);
t = await cas('personne a identifier', ['a.b'], []);
assert.deepEqual(t.envois, [[['a.b'], []]]);
t = await cas('identification refusee, sans nom', ['a.b'], ['cite'], { refuse: (c, i) => (i.length ? muet : null) });
assert.deepEqual(t.envois[1], [['a.b'], []]); assert.equal(t.publies, 1);
assert.equal(t.r.refus, undefined); assert.deepEqual(t.r.refusIdentification.possibles, ['cite']);
t = await cas('identification refusee, compte nomme', ['a.b'], ['cite', 'autre'], { refuse: (c, i) => (i.includes('cite') ? nomme('cite') : null) });
assert.deepEqual(t.envois[1], [['a.b'], ['autre']]); assert.deepEqual(t.r.refusIdentification.surs, ['cite']); assert.equal(t.r.refus, undefined);
t = await cas('coauteur refuse, compte nomme', ['a.b'], ['cite'], { refuse: (c) => (c.length ? nomme('a.b') : null) });
assert.deepEqual(t.envois[1], [[], ['cite']]); assert.deepEqual(t.r.refus.surs, ['a.b']); assert.equal(t.r.refusIdentification, undefined);
t = await cas('tout refuse, sans nom', ['a.b'], ['cite'], { refuse: (c, i) => (c.length || i.length ? muet : null) });
assert.equal(t.envois.length, 3); assert.equal(t.publies, 1); assert(t.r.refus && t.r.refusIdentification);
t = await cas('identification seule refusee', [], ['cite'], { refuse: (c, i) => (i.length ? muet : null) });
assert.deepEqual(t.envois[1], [[], []]); assert.equal(t.publies, 1); assert.equal(t.r.refus, undefined);
t = await cas('erreur mais deja en ligne', [], ['cite'], { refuse: () => muet, enLigneApresErreur: true });
assert.equal(t.publies, 0); assert.equal(t.envois.length, 1);
t = await cas('video refusee pour tous', ['a.b'], ['cite'], { refuse: () => ({ message: 'bad video' }) });
assert.equal(t.publies, 0); assert.equal(t.r.ok, false);
console.log('essais identification : tous bons');
