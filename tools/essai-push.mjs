// Épreuves du verdict sur les réponses de OneSignal (ANO-10).
//
// N'appelle AUCUNE API, n'envoie rien : on donne des réponses connues et on
// vérifie que chacune tombe du bon côté.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as p from '../src/push.mjs';

let n = 0; let rates = 0;
function ep(nom, f) {
  n += 1;
  try { f(); console.log(`  ok   ${nom}`); } catch (e) {
    rates += 1; console.log(`  RATE ${nom}\n       ${e.message}`); process.exitCode = 1;
  }
}

console.log('\nEPREUVES DU VERDICT ONESIGNAL\n');

const corps = (o) => JSON.stringify(o);

// --- ce qu'on ne sait pas lire -----------------------------------------------
ep('SANS REPONSE, c\'est INDETERMINE -- jamais un succes', () => {
  assert.equal(p.juger({ http: null, corps: '' }).etat, p.INDETERMINE);
  assert.equal(p.juger({}).etat, p.INDETERMINE);
});
ep('une reponse illisible est INDETERMINEE, et le code HTTP est dit', () => {
  const v = p.juger({ http: 200, corps: 'ceci n est pas du json' });
  assert.equal(v.etat, p.INDETERMINE);
  assert.match(v.detail, /200/);
});
ep('un JSON qui n\'est pas un objet ne passe pas pour un envoi', () => {
  assert.equal(p.juger({ http: 200, corps: 'null' }).etat, p.INDETERMINE);
  assert.equal(p.juger({ http: 200, corps: '42' }).etat, p.INDETERMINE);
  assert.equal(p.juger({ http: 200, corps: '"texte"' }).etat, p.INDETERMINE);
});
ep('une reponse 200 sans identifiant est INDETERMINEE', () => {
  assert.equal(p.juger({ http: 200, corps: corps({ recipients: 3 }) }).etat, p.INDETERMINE);
});

// --- PERSONNE N'EST ABONNE : ce n'est pas un echec --------------------------
ep('ANO-10 : « All included players are not subscribed » vaut PERSONNE', () => {
  const v = p.juger({
    http: 400,
    corps: corps({ errors: ['All included players are not subscribed'] }),
  });
  assert.equal(v.etat, p.PERSONNE);
  assert.match(v.detail, /aucun abonné/);
});
ep('la casse n\'a pas d\'importance', () => {
  const v = p.juger({ http: 400, corps: corps({ errors: ['ALL INCLUDED PLAYERS ARE NOT SUBSCRIBED'] }) });
  assert.equal(v.etat, p.PERSONNE);
});
ep('la phrase noyee dans une plus longue est reconnue', () => {
  const v = p.juger({
    http: 400,
    corps: corps({ errors: ['Error: All included players are not subscribed (0 recipients)'] }),
  });
  assert.equal(v.etat, p.PERSONNE);
});
ep('200 avec un identifiant mais ZERO destinataire vaut PERSONNE, pas « envoyee »', () => {
  const v = p.juger({ http: 200, corps: corps({ id: 'ID-EPREUVE', recipients: 0 }) });
  assert.equal(v.etat, p.PERSONNE);
  assert.equal(v.destinataires, 0);
  assert.match(v.detail, /ID-EPREUVE/);
});

// --- LA DIRECTION SURE : l'inconnu reste un refus ---------------------------
ep('LA DIRECTION SURE : une formulation inconnue reste REFUSEE', () => {
  // Plausible, mais pas dans la liste. On prefere une fausse alarme bruyante
  // a un vrai refus silencieux.
  const v = p.juger({ http: 400, corps: corps({ errors: ['No subscribed players found'] }) });
  assert.equal(v.etat, p.REFUSEE);
  assert.match(v.detail, /No subscribed players/);
});
ep('le mot « subscribed » seul ne suffit PAS a faire un « personne »', () => {
  assert.equal(p.estSansAbonne('subscribed'), false);
  assert.equal(p.estSansAbonne('players not subscribed'), false);
  assert.equal(p.estSansAbonne(''), false);
  assert.equal(p.estSansAbonne(null), false);
});

// --- les vrais refus ---------------------------------------------------------
ep('une erreur reelle est un REFUS, et son texte est rendu', () => {
  const v = p.juger({ http: 400, corps: corps({ errors: ['Invalid app_id format'] }) });
  assert.equal(v.etat, p.REFUSEE);
  assert.match(v.detail, /Invalid app_id/);
});
ep('des identifiants invalides sont nommes en clair', () => {
  const v = p.juger({ http: 400, corps: corps({ errors: { invalid_player_ids: ['x'] } }) });
  assert.equal(v.etat, p.REFUSEE);
  assert.match(v.detail, /identifiants invalides/);
});
ep('un 4xx sans bloc errors reste un refus', () => {
  const v = p.juger({ http: 403, corps: corps({ quelque: 'chose' }) });
  assert.equal(v.etat, p.REFUSEE);
  assert.match(v.detail, /403/);
});
ep('ON NE LIT PAS UN MOT DANS LE TEXTE : « errors » dans un libelle ne fait pas un refus', () => {
  // C'etait la faute de build.mjs : !/"errors"/.test(body) sur le texte brut.
  const v = p.juger({
    http: 200,
    corps: corps({ id: 'ID-EPREUVE', recipients: 2, external_id: 'rapport-errors-2026' }),
  });
  assert.equal(v.etat, p.ENVOYEE);
});

// --- l'envoi reussi -----------------------------------------------------------
ep('un envoi accepte rend son identifiant et ses destinataires', () => {
  const v = p.juger({ http: 200, corps: corps({ id: 'ID-EPREUVE', recipients: 42 }) });
  assert.equal(v.etat, p.ENVOYEE);
  assert.equal(v.detail, 'ID-EPREUVE');
  assert.equal(v.destinataires, 42);
});
ep('UN NOMBRE ABSENT N\'EST PAS ZERO : on ne l\'invente pas', () => {
  const v = p.juger({ http: 200, corps: corps({ id: 'ID-EPREUVE' }) });
  assert.equal(v.etat, p.ENVOYEE);
  assert.equal(v.destinataires, undefined);
});

// --- ce que la construction doit en faire ------------------------------------
ep('ON CRIE pour un refus et pour un indetermine, JAMAIS pour « personne »', () => {
  assert.equal(p.quoiDire({ etat: p.REFUSEE, detail: 'x' }).crier, true);
  assert.equal(p.quoiDire({ etat: p.INDETERMINE, detail: 'x' }).crier, true);
  assert.equal(p.quoiDire({ etat: p.PERSONNE, detail: 'x' }).crier, false);
  assert.equal(p.quoiDire({ etat: p.ENVOYEE, detail: 'x', destinataires: 1 }).crier, false);
});
ep('un indetermine dit qu\'on NE SAIT PAS, et non que c\'est parti', () => {
  const q = p.quoiDire({ etat: p.INDETERMINE, detail: 'réponse illisible' });
  assert.match(q.phrase, /ne sait pas/);
});
ep('le titre de la video apparait dans la phrase quand on le donne', () => {
  const q = p.quoiDire({ etat: p.REFUSEE, detail: 'x' }, 'TITRE D\'EPREUVE');
  assert.match(q.phrase, /TITRE D'EPREUVE/);
});
ep('un verdict vide ne fait pas tomber quoiDire : il crie', () => {
  assert.equal(p.quoiDire(null).crier, true);
  assert.equal(p.quoiDire(undefined).crier, true);
});
ep('un envoi sans nombre affiche « ? » et non « undefined »', () => {
  const q = p.quoiDire({ etat: p.ENVOYEE, detail: 'ID-EPREUVE' });
  assert.match(q.phrase, /\? destinataire/);
});

console.log('');

// --- A QUI L'ON PARLE (10 decembre) -----------------------------------------
//
// Le nom du segment etait ecrit deux fois, en dur, et il designait un segment
// qui n'existe pas. Ces epreuves le tiennent a un seul endroit.

ep('LE SEGMENT N EST PAS CELUI QUI N EXISTE PAS', () => {
  // Mesure du 10 decembre : les six segments de l'application sont
  // Total / Active / Inactive / Engaged Subscriptions, All SMS, All Email.
  assert.notEqual(p.SEGMENT, p.SEGMENT_FANTOME);
  assert.equal(p.SEGMENT_FANTOME, 'Subscribed Users');
});
ep('le segment est l un des six que OneSignal a reellement rendus', () => {
  const REELS = ['Total Subscriptions', 'Active Subscriptions', 'Inactive Subscriptions',
    'Engaged Subscriptions', 'All SMS Subscriptions', 'All Email Subscriptions'];
  assert.ok(REELS.includes(p.SEGMENT), `${p.SEGMENT} n'etait pas dans la liste du 10 decembre`);
});
ep('ON PARLE A TOUS : pas un segment qui trie sur l activite', () => {
  // Active/Inactive/Engaged excluent quelqu'un par un filtre. Total, non.
  assert.equal(p.SEGMENT, 'Total Subscriptions');
});
ep('le canal n est pas SMS ni e-mail', () => {
  assert.ok(!/SMS|Email/i.test(p.SEGMENT));
});

ep('DESTINATAIRES REND LE SEGMENT ET LE CANAL ENSEMBLE', () => {
  const d = p.destinataires();
  assert.deepEqual(d.included_segments, [p.SEGMENT]);
  assert.equal(d.target_channel, 'push');
});
ep('destinataires rend un objet NEUF a chaque appel', () => {
  // Sinon un appelant qui modifie la charge modifierait celle du suivant.
  const a = p.destinataires();
  const b = p.destinataires();
  assert.notEqual(a, b);
  assert.notEqual(a.included_segments, b.included_segments);
  a.included_segments.push('INTRUS');
  assert.deepEqual(p.destinataires().included_segments, [p.SEGMENT]);
});
ep('la charge s etale proprement : deux cles, pas une de plus', () => {
  assert.deepEqual(Object.keys(p.destinataires()).sort(), ['included_segments', 'target_channel']);
});

// --- LE CHOIX DANS L APP (24/12) --------------------------------------------
ep('INTERRUPTEUR ETEINT : le Flash et les videos gardent le segment eprouve', () => {
  for (const s of ['flash', 'videos']) {
    assert.deepEqual(p.destinataires(s, { config: {} }), p.destinataires());
    assert.deepEqual(p.destinataires(s, { config: { push: { respecterChoixApp: 'oui' } } }), p.destinataires(),
      'seul true allume le filtre');
  }
});
ep('INTERRUPTEUR ALLUME : on vise ceux qui n ont PAS l etiquette', () => {
  const config = { push: { respecterChoixApp: true } };
  const f = p.destinataires('flash', { config });
  assert.equal(f.target_channel, 'push');
  assert.equal(f.included_segments, undefined, 'OneSignal refuse segment ET filtre ensemble');
  assert.deepEqual(f.filters[0], { field: 'tag', key: 'sans_flash', relation: 'not_exists' });
  assert.equal(p.destinataires('videos', { config }).filters[0].key, 'sans_videos');
});
ep('OPTION CHABBAT : on ecarte seulement ceux qui sont dans leur fenetre', () => {
  const config = { push: { respecterChoixApp: true } };
  const f = p.destinataires('flash', { config, maintenant: 1_800_000_000_000 }).filters;
  const groupes = [[]];
  for (const x of f) { if (x.operator === 'OR') groupes.push([]); else groupes.at(-1).push(x); }
  assert.equal(groupes.length, 3);
  for (const g of groupes) assert.deepEqual(g[0], { field: 'tag', key: 'sans_flash', relation: 'not_exists' }, 'le choix du sujet vaut partout');
  assert.deepEqual(groupes[0][1], { field: 'tag', key: 'silence_fin', relation: 'not_exists' });
  assert.deepEqual(groupes[1][1], { field: 'tag', key: 'silence_fin', relation: '<', value: '1800000000' });
  assert.deepEqual(groupes[2][1], { field: 'tag', key: 'silence_debut', relation: '>', value: '1800000000' });
  // Simulation : qui recoit ?
  const recoit = (tags) => groupes.some(g => g.every(c => {
    const v = tags[c.key];
    if (c.relation === 'not_exists') return v === undefined;
    if (v === undefined) return false;
    return c.relation === '<' ? Number(v) < Number(c.value) : Number(v) > Number(c.value);
  }));
  const t = 1_800_000_000;
  assert.equal(recoit({}), true, 'abonne du site');
  assert.equal(recoit({ sans_flash: '1' }), false);
  assert.equal(recoit({ silence_debut: String(t - 100), silence_fin: String(t + 100) }), false, 'pendant Chabbat');
  assert.equal(recoit({ silence_debut: String(t + 100), silence_fin: String(t + 200) }), true, 'avant Chabbat');
  assert.equal(recoit({ silence_debut: String(t - 200), silence_fin: String(t - 100) }), true, 'apres Chabbat');
});
ep('les etiquettes de silence sont celles que pose l app iPhone', () => {
  const swift = readFileSync(new URL('../app-iphone/TandemTV/App/Notifications.swift', import.meta.url), 'utf8');
  assert.match(swift, /"silence_debut"/);
  assert.match(swift, /"silence_fin"/);
});
ep('un sujet inconnu retombe sur tout le monde, jamais sur personne', () => {
  const config = { push: { respecterChoixApp: true } };
  assert.deepEqual(p.destinataires('autre', { config }), p.destinataires());
});
ep('les etiquettes sont celles que pose l app iPhone', () => {
  const swift = readFileSync(new URL('../app-iphone/TandemTV/App/Notifications.swift', import.meta.url), 'utf8');
  assert.match(swift, /"sans_\\\(rawValue\)"/);
  assert.match(swift, /case flash, videos/);
  assert.deepEqual(p.ETIQUETTES, { flash: 'sans_flash', videos: 'sans_videos' });
});


// --- LE PLAFOND DU JOUR (10 decembre, soir) ---------------------------------
//
// Rien ne limitait le total d une journee, et le Flash envoie desormais ses
// trois editions tout seul. Un abonne agace ne se desabonne pas : il BLOQUE,
// et le navigateur ne redemande plus jamais.

ep('L ADRESSE DE L HISTORIQUE EST UNE LECTURE, et elle porte l application', () => {
  const u = p.adresseHistorique('APP D EPREUVE');
  assert.match(u, /^https:\/\/api\.onesignal\.com\/notifications\?/);
  assert.ok(!u.includes(' '), 'l identifiant n est pas echappe');
  assert.match(u, /app_id=APP%20D%20EPREUVE/);
});
ep('UNE LIMITE ABSURDE REDEVIENT LE MAXIMUM, jamais le minimum', () => {
  // Sous-compter les envois du jour ferait ENVOYER TROP : c est exactement ce
  // que ce plafond empeche. Mon premier jet ramenait -5 a 1 ; l epreuve l a
  // attrape. La direction sure est de compter large.
  for (const v of [0, -5, 1000, null, 'x', NaN, Infinity, undefined]) {
    assert.match(p.adresseHistorique('A', v), /limit=50(&|$)/, String(v));
  }
  assert.match(p.adresseHistorique('A', 10), /limit=10(&|$)/);
  assert.match(p.adresseHistorique('A', 7.9), /limit=7(&|$)/);
});

ep('LE JOUR COMMENCE A MINUIT EN ISRAEL, pas il y a 24 heures', () => {
  // « Il y a 24 heures » ferait glisser le plafond : une rafale d hier soir
  // mangerait le quota de ce matin.
  const d = new Date(p.debutDuJour(new Date('2026-12-10T14:00:00Z')));
  assert.equal(d.toISOString(), '2026-12-09T22:00:00.000Z');   // UTC+2 l hiver
});
ep('et le decalage d ete est pris en compte, sans etre code en dur', () => {
  const d = new Date(p.debutDuJour(new Date('2026-07-15T14:00:00Z')));
  assert.equal(d.toISOString(), '2026-07-14T21:00:00.000Z');   // UTC+3 l ete
});
ep('juste apres minuit en Israel, on est deja dans le jour nouveau', () => {
  const t = new Date('2026-12-09T22:30:00Z');  // 00h30 le 10 en Israel
  assert.equal(new Date(p.debutDuJour(t)).toISOString(), '2026-12-09T22:00:00.000Z');
});

const T = new Date('2026-12-10T14:00:00Z');
const seconde = (iso) => Math.floor(Date.parse(iso) / 1000);
ep('ON COMPTE CE QUI EST PARTI AUJOURD HUI, et rien d avant', () => {
  const corps = JSON.stringify({ notifications: [
    { queued_at: seconde('2026-12-10T06:00:00Z') },   // aujourd hui
    { queued_at: seconde('2026-12-10T10:00:00Z') },   // aujourd hui
    { queued_at: seconde('2026-12-09T20:00:00Z') },   // hier (avant 22h UTC)
  ] });
  assert.deepEqual(p.compterDuJour(corps, T), { connu: true, nombre: 2 });
});
ep('les deux formes de reponse sont lues : tableau nu, et objet', () => {
  const nu = JSON.stringify([{ queued_at: seconde('2026-12-10T06:00:00Z') }]);
  assert.equal(p.compterDuJour(nu, T).nombre, 1);
});
ep('UNE REPONSE ILLISIBLE N EST PAS « ZERO ENVOI » (R-13)', () => {
  for (const c of ['', 'pas du json', 'null', '{}', '{"notifications":null}', '42']) {
    assert.equal(p.compterDuJour(c, T).connu, false, c);
  }
});
ep('une entree sans horodatage est ignoree, elle ne fait pas tomber le compte', () => {
  const corps = JSON.stringify({ notifications: [
    null, {}, { queued_at: 'hier' }, { queued_at: seconde('2026-12-10T06:00:00Z') },
  ] });
  assert.deepEqual(p.compterDuJour(corps, T), { connu: true, nombre: 1 });
});

ep('SOUS LE PLAFOND, on envoie ce qu on voulait', () => {
  const v = p.jugerPlafond({ compte: { connu: true, nombre: 1 }, voulu: 2 });
  assert.equal(v.etat, 'libre');
  assert.equal(v.combien, 2);
});
ep('AU PLAFOND, on n envoie plus rien -- et on dit que le Flash passe quand meme', () => {
  const v = p.jugerPlafond({ compte: { connu: true, nombre: 5 }, voulu: 3 });
  assert.equal(v.etat, 'plafond');
  assert.equal(v.combien, 0);
  assert.match(v.phrase, /Flash/);
});
ep('PRES DU PLAFOND, on reduit au lieu de tout jeter', () => {
  const v = p.jugerPlafond({ compte: { connu: true, nombre: 4 }, voulu: 3 });
  assert.equal(v.etat, 'reduit');
  assert.equal(v.combien, 1);
});
ep('au-dela du plafond, le reste ne devient jamais negatif', () => {
  const v = p.jugerPlafond({ compte: { connu: true, nombre: 99 }, voulu: 3 });
  assert.equal(v.combien, 0);
});
ep('QUAND ON NE SAIT PAS, ON ENVOIE UNE SEULE NOUVEAUTE', () => {
  // S abstenir ferait taire une chaine entiere sur une panne de lecture ;
  // tout envoyer rouvrirait la porte qu on vient de fermer.
  const v = p.jugerPlafond({ compte: { connu: false }, voulu: 3 });
  assert.equal(v.etat, 'inconnu');
  assert.equal(v.combien, 1);
});
ep('et sans rien demander, on n envoie rien non plus', () => {
  assert.equal(p.jugerPlafond({ compte: { connu: true, nombre: 0 }, voulu: 0 }).combien, 0);
});
ep('jugerPlafond ne jette sur aucune forme', () => {
  for (const x of [undefined, {}, { compte: null }, { compte: 'x', voulu: 'y' }]) {
    const v = p.jugerPlafond(x);
    assert.equal(typeof v.etat, 'string', JSON.stringify(x));
    assert.ok(Number.isFinite(v.combien), JSON.stringify(x));
  }
});
ep('LE PLAFOND LAISSE LA PLACE AUX TROIS EDITIONS DU FLASH', () => {
  // Le site promet trois editions par jour (R-24). Si le plafond etait a
  // trois, une journee de videos les ferait taire.
  assert.ok(p.MAX_PAR_JOUR > 3, `MAX_PAR_JOUR vaut ${p.MAX_PAR_JOUR}`);
  assert.ok(p.MAX_PAR_JOUR <= 8, 'un plafond trop haut ne protege plus personne');
});
ep('chaque verdict porte une phrase lisible par un humain', () => {
  const vus = new Set();
  for (const c of [{ connu: true, nombre: 0 }, { connu: true, nombre: 4 },
    { connu: true, nombre: 5 }, { connu: false }]) {
    const v = p.jugerPlafond({ compte: c, voulu: 3 });
    vus.add(v.etat);
    assert.ok(v.phrase.length > 30, v.etat);
  }
  assert.equal(vus.size, 4, 'les quatre etats doivent etre distincts');
});

if (rates) console.log(`ECHEC : ${n} épreuve(s), ${rates} ratée(s).`);
else console.log(`  ${n} épreuve(s), ${rates} ratée(s).`);
