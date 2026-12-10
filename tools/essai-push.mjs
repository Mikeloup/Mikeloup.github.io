// Épreuves du verdict sur les réponses de OneSignal (ANO-10).
//
// N'appelle AUCUNE API, n'envoie rien : on donne des réponses connues et on
// vérifie que chacune tombe du bon côté.
import assert from 'node:assert/strict';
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


if (rates) console.log(`ECHEC : ${n} épreuve(s), ${rates} ratée(s).`);
else console.log(`  ${n} épreuve(s), ${rates} ratée(s).`);
