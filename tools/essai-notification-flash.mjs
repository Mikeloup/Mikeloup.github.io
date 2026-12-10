// Épreuves de la notification du Flash (OS-01).
//
// AUCUN FAUX VRAISEMBLABLE (R-07) : les sujets d'épreuve crient qu'ils sont
// fabriqués. Les dates, elles, sont des dates — il n'y a rien à confondre.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as push from '../src/push.mjs';
import * as n from './notification-flash.mjs';

let total = 0; let rates = 0;
function ep(nom, f) {
  total += 1;
  try { f(); console.log(`  ok   ${nom}`); } catch (e) {
    rates += 1; console.log(`  RATE ${nom}\n       ${e.message}`); process.exitCode = 1;
  }
}

const config = { siteUrl: 'https://www.tandemtv.net/' };
const edition = {
  slug: '2026-12-06-matin',
  moment: 'matin',
  titres: ['PREMIER SUJET D\'EPREUVE', 'DEUXIEME SUJET D\'EPREUVE'],
};

console.log('\nEPREUVES DE LA NOTIFICATION DU FLASH\n');

// --- l'UUID, éprouvé contre un vecteur PUBLIÉ -------------------------------
ep('L\'UUID V5 EST CONFORME A UN VECTEUR CONNU', () => {
  // Vecteur publie et verifiable : dans l'espace DNS, « python.org » donne
  // 886313e1-3b8a-5372-9b90-0c9aee199e5d. Eprouver l'implementation contre
  // elle-meme ne prouverait que sa constance, pas sa justesse.
  const DNS = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';
  assert.equal(n.uuid5('python.org', DNS), '886313e1-3b8a-5372-9b90-0c9aee199e5d');
});
ep('la version et la variante sont celles de la RFC', () => {
  const u = n.uuid5('EPREUVE');
  assert.equal(u[14], '5', 'le 15e caractere porte la version');
  assert.ok('89ab'.includes(u[19]), 'le 20e caractere porte la variante');
  assert.match(u, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
});
ep('LA MEME EDITION DONNE TOUJOURS LA MEME CLE', () => {
  assert.equal(n.cleIdempotence('2026-12-06-matin'), n.cleIdempotence('2026-12-06-matin'));
});
ep('deux editions differentes donnent deux cles differentes', () => {
  assert.notEqual(n.cleIdempotence('2026-12-06-matin'), n.cleIdempotence('2026-12-06-midi'));
  assert.notEqual(n.cleIdempotence('2026-12-06-matin'), n.cleIdempotence('2026-12-07-matin'));
});
ep('sans slug, pas de cle inventee', () => {
  assert.equal(n.cleIdempotence(''), null);
  assert.equal(n.cleIdempotence(undefined), null);
});

// --- le texte ---------------------------------------------------------------
ep('le titre nomme le moment de l\'edition', () => {
  assert.equal(n.texteNotification(edition, { config }).titre, 'Flash Info du matin');
  assert.equal(n.texteNotification({ ...edition, moment: 'soir' }, { config }).titre,
    'Flash Info du soir');
});
ep('un moment inconnu ne fabrique pas de formule bancale', () => {
  assert.equal(n.texteNotification({ ...edition, moment: 'nuit' }, { config }).titre, 'Flash Info');
});
ep('le corps porte les sujets, separes', () => {
  const t = n.texteNotification(edition, { config });
  assert.ok(t.corps.includes('PREMIER SUJET D\'EPREUVE'));
  assert.ok(t.corps.includes('DEUXIEME SUJET D\'EPREUVE'));
});
ep('SANS SUJET, ON N\'INVENTE PAS : on dit ce qu\'on sait', () => {
  const t = n.texteNotification({ ...edition, titres: [] }, { config });
  assert.ok(t.corps.length > 10);
  assert.ok(!t.corps.includes('undefined'));
});
ep('UN CORPS TROP LONG EST COUPE ENTRE DEUX SUJETS, jamais au milieu', () => {
  const longue = {
    ...edition,
    titres: ['SUJET D\'EPREUVE NUMERO UN QUI EST DEJA ASSEZ LONG POUR REMPLIR',
      'SUJET D\'EPREUVE NUMERO DEUX QUI NE DOIT PAS ETRE TRONQUE EN SON MILIEU'],
  };
  const t = n.texteNotification(longue, { config });
  assert.ok(t.corps.length <= 125);
  assert.ok(t.corps.includes('SUJET D\'EPREUVE NUMERO UN QUI EST DEJA ASSEZ LONG POUR REMPLIR'));
  assert.ok(!t.corps.includes('SUJET D\'EPREUVE NUMERO DEUX'));
});
ep('un seul sujet trop long est tronque plutot que perdu', () => {
  const t = n.texteNotification({ ...edition, titres: ['A'.repeat(300)] }, { config });
  assert.ok(t.corps.length <= 125 && t.corps.length > 50);
});
ep('l\'adresse mene a l\'edition precise, sans double barre', () => {
  const t = n.texteNotification(edition, { config });
  assert.equal(t.url, 'https://www.tandemtv.net/flash-info/#e-2026-12-06-matin');
});
ep('sans slug, l\'adresse reste celle de la page du Flash', () => {
  assert.equal(n.texteNotification({ moment: 'matin' }, { config }).url,
    'https://www.tandemtv.net/flash-info/');
});

// --- la charge --------------------------------------------------------------
ep('la charge porte la cle d\'idempotence', () => {
  const p = n.charge(edition, { config, appId: 'EPREUVE-APP' });
  assert.equal(p.idempotency_key, n.cleIdempotence(edition.slug));
  assert.equal(p.app_id, 'EPREUVE-APP');
  // 10 DECEMBRE : CETTE LIGNE GRAVAIT LA FAUTE.
  // Elle exigeait « Subscribed Users », un segment qui n'existe pas chez
  // OneSignal — et elle passait, puisque le code le demandait aussi. Une
  // epreuve qui recopie le code au lieu de dire ce qu'on attend de lui ne
  // protege rien : elle rend la faute plus difficile a corriger, parce que la
  // corriger fait rougir la suite. On compare desormais a la regle unique,
  // dont le nom est eprouve ailleurs contre la liste reelle des six segments.
  assert.deepEqual(p.included_segments, [push.SEGMENT]);
  assert.equal(p.target_channel, 'push');
});

// --- le verdict, en trois etats ---------------------------------------------
ep('une reponse avec identifiant vaut ENVOYEE', () => {
  const v = n.jugerReponse({ http: 200, corps: '{"id":"EPREUVE-0001","recipients":42}' });
  assert.equal(v.etat, n.ENVOYEE);
  assert.equal(v.destinataires, 42);
});
ep('un bloc « errors » vaut REFUSEE, meme en HTTP 200', () => {
  const v = n.jugerReponse({ http: 200, corps: '{"errors":["MESSAGE D\'EPREUVE"]}' });
  assert.equal(v.etat, n.REFUSEE);
  assert.match(v.detail, /EPREUVE/);
});
ep('ANO-10 : « personne n\'est abonne » n\'est PAS un refus', () => {
  const v = n.jugerReponse({
    http: 400, corps: '{"errors":["All included players are not subscribed"]}',
  });
  assert.equal(v.etat, n.PERSONNE);
  assert.notEqual(v.etat, n.REFUSEE);
});
ep('une formulation inconnue reste un REFUS : on se trompe du cote du bruit', () => {
  const v = n.jugerReponse({ http: 400, corps: '{"errors":["MESSAGE INCONNU D\'EPREUVE"]}' });
  assert.equal(v.etat, n.REFUSEE);
});
ep('un HTTP 400 vaut REFUSEE', () => {
  assert.equal(n.jugerReponse({ http: 400, corps: '{}' }).etat, n.REFUSEE);
});
ep('PAS DE REPONSE VAUT INDETERMINE, et non REFUSEE', () => {
  assert.equal(n.jugerReponse({ http: null, corps: '' }).etat, n.INDETERMINE);
});
ep('une reponse illisible vaut INDETERMINE', () => {
  assert.equal(n.jugerReponse({ http: 200, corps: 'pas du json' }).etat, n.INDETERMINE);
});
ep('UN 200 SANS IDENTIFIANT N\'EST PAS UN SUCCES', () => {
  // Un identifiant rendu est la seule preuve qu'une notification existe.
  assert.equal(n.jugerReponse({ http: 200, corps: '{"recipients":0}' }).etat, n.INDETERMINE);
});
ep('LE MOT « errors » DANS UN TEXTE NE SUFFIT PAS A CONDAMNER (R-14)', () => {
  // La version du site teste /"errors"/ sur le texte brut. Ici on lit le JSON :
  // un identifiant qui contiendrait ce mot ne doit pas faire croire a un echec.
  const v = n.jugerReponse({ http: 200, corps: '{"id":"no-errors-EPREUVE","recipients":1}' });
  assert.equal(v.etat, n.ENVOYEE);
});

console.log('');

// --- LE DESTINATAIRE, DANS LES DEUX CHEMINS (10 decembre) -------------------
//
// « Subscribed Users » n'existe pas chez OneSignal. Il etait ecrit en dur ici
// ET dans build.mjs, et aucune notification n'est jamais partie. Ces epreuves
// lisent LE CODE ACTIF des deux fichiers, commentaires retires -- le 8 et le
// 9 decembre, deux de mes verifications ont ete satisfaites par mes propres
// commentaires (R-20).

const actif = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')
  .split('\n').filter((x) => !/^\s*(\/\/|\*|\/\*)/.test(x)).join('\n');

ep('LA CHARGE PORTE LE BON SEGMENT, et il vient de src/push.mjs', () => {
  const c = n.charge({ slug: '2026-12-10-soir', titres: ['SUJET D EPREUVE'] },
    { config: { siteUrl: 'https://epreuve.invalid' }, appId: 'APP-D-EPREUVE' });
  assert.deepEqual(c.included_segments, [push.SEGMENT]);
  assert.equal(c.target_channel, 'push');
  assert.notDeepEqual(c.included_segments, [push.SEGMENT_FANTOME]);
});
ep('LE SEGMENT FANTOME A DISPARU DU CODE ACTIF DES DEUX CHEMINS', () => {
  for (const f of ['./notification-flash.mjs', '../build.mjs']) {
    assert.ok(!actif(f).includes(push.SEGMENT_FANTOME),
      `${f} nomme encore le segment qui n'existe pas`);
  }
});
ep('ET LES DEUX APPELLENT LA MEME REGLE', () => {
  for (const f of ['./notification-flash.mjs', '../build.mjs']) {
    assert.match(actif(f), /push\.destinataires\(\)/, f);
  }
});
ep('aucun des deux ne reecrit included_segments a la main', () => {
  // C'est ainsi que la regle avait fini par exister en deux versions.
  for (const f of ['./notification-flash.mjs', '../build.mjs']) {
    assert.ok(!/included_segments\s*:/.test(actif(f)),
      `${f} ecrit encore included_segments en dur`);
  }
});

// --- LE DECLENCHEMENT AUTOMATIQUE (10 decembre, soir) ----------------------
//
// Le site promet « une notification des qu une edition est en ligne », et les
// messages publies promettent les trois editions. Ces epreuves verifient que
// la machine tient ce qui est promis -- et surtout qu elle ne publie pas
// davantage qu on ne croit.

const WORKFLOW = fs.readFileSync(
  new URL('../.github/workflows/notification-flash.yml', import.meta.url), 'utf8',
);
const WF_ACTIF = WORKFLOW.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');

ep('LE DEPOT D UNE EDITION DECLENCHE, et c est le seul chemin rapide', () => {
  // Les crons de GitHub arrivent en retard : ceux du 8 decembre ont tourne
  // neuf a dix heures plus tard. Les evenements partent en moins d une minute.
  assert.match(WF_ACTIF, /^\s*push:/m);
  assert.match(WF_ACTIF, /data\/flash\/\*\*/);
});
ep('AUCUNE HORLOGE : pas de notification au milieu de la nuit', () => {
  assert.ok(!/^\s*schedule:/m.test(WF_ACTIF), 'une horloge a ete posee');
  assert.ok(!/cron:/.test(WF_ACTIF), 'un cron a ete pose');
});
ep('LA LIGNE QUI A COUTE QUINZE PUBLICATIONS EN NOVEMBRE N EST PAS LA', () => {
  // « inputs.publier || 'oui' » : sur un declenchement par evenement, l input
  // est vide, le repli s applique, et il vaut « oui » -- meme quand on a
  // demande un apercu. C est ainsi que la meme interview est sortie une
  // quinzaine de fois sur Instagram du 11 au 13 novembre.
  //
  // ATTENTION A CE QU ON CHERCHE. Le BON motif contient lui aussi
  // « inputs.publier || » -- c est sa fin. Interdire cette suite tout court
  // condamnait donc le bon code : mon premier jet de cette epreuve a rate
  // pour cette raison. Ce qui est dangereux, c est le repli DIRECT, celui
  // qui n est precede d aucune condition sur le declencheur.
  assert.ok(!/\$\{\{\s*inputs\.publier\s*\|\|/.test(WF_ACTIF),
    'le repli direct « ${{ inputs.publier || ... }} » est revenu');
  assert.match(WF_ACTIF, /github\.event_name == 'workflow_dispatch' && inputs\.publier \|\| 'oui'/);
});
ep('UN VERROU EMPECHE DEUX EXECUTIONS DE SE CHEVAUCHER', () => {
  assert.match(WF_ACTIF, /^concurrency:/m);
  assert.match(WF_ACTIF, /group: notification-flash/);
  assert.match(WF_ACTIF, /cancel-in-progress: false/);
  assert.ok(!/cancel-in-progress: true/.test(WF_ACTIF), 'annuler laisserait un envoi dans le doute');
});
ep('LES TROIS EDITIONS SONT PARCOURUES SUR UN DEPOT', () => {
  // Le message promet 7h30, 12h30 et 19h30. On tient les trois.
  assert.match(WF_ACTIF, /for m in matin midi soir/);
});
ep('A LA MAIN, c est l edition demandee et elle seule', () => {
  assert.match(WF_ACTIF, /if \[ -n "\$MOMENT_CHOISI" \]/);
  assert.match(WF_ACTIF, /MOMENT="\$MOMENT_CHOISI"/);
});
ep('les epreuves tournent AVANT l envoi', () => {
  const iEp = WF_ACTIF.indexOf('essai-notification-flash.mjs');
  const iEnvoi = WF_ACTIF.indexOf('MOMENT="$m" node tools/notification-flash.mjs');
  assert.ok(iEp > 0 && iEnvoi > iEp, 'l envoi passe avant les epreuves');
});
ep('LA CLE D IDEMPOTENCE EST LA MEME POUR UNE MEME EDITION', () => {
  // C est elle, et elle seule, qui empeche le second depot du Mac de produire
  // une deuxieme notification. Le Mac depose chaque edition DEUX FOIS.
  const a = n.cleIdempotence('2026-12-10-soir');
  assert.equal(a, n.cleIdempotence('2026-12-10-soir'));
  assert.notEqual(a, n.cleIdempotence('2026-12-10-midi'));
  assert.match(a, /^[0-9a-f-]{8}-[0-9a-f-]{4}-5[0-9a-f-]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/);
});

console.log(rates ? `ECHEC : ${total} épreuve(s), ${rates} ratée(s).`
  : `  ${total} épreuve(s), ${rates} ratée(s).`);
