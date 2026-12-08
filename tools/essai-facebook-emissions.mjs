// Épreuves du relais des émissions longues vers Facebook (FB-08).
//
// AUCUN FAUX VRAISEMBLABLE (R-07). Tous les identifiants sont des
// « EPREUVE… », tous les titres crient qu'ils sont fabriqués. Si l'un d'eux
// apparaît dans une vraie sortie, on doit le voir en une seconde.
import assert from 'node:assert/strict';
import * as yt from '../src/youtube.mjs';
import * as rel from './facebook-emissions.mjs';

let n = 0;
let rates = 0;
function epreuve(nom, f) {
  n += 1;
  try { f(); console.log(`  ok   ${nom}`); } catch (e) {
    rates += 1; console.log(`  RATE ${nom}\n       ${e.message}`); process.exitCode = 1;
  }
}

const MAINTENANT = new Date('2026-12-06T09:00:00Z');
const il_y_a = (jours) => new Date(MAINTENANT.getTime() - jours * 86400000).toISOString();

/** Une émission d'épreuve : publique, longue, horizontale, récente. */
function emission(extra = {}) {
  return {
    id: 'EPREUVE0001',
    title: 'TITRE D\'EPREUVE — NE PAS PUBLIER',
    privacy: 'public',
    duration: 1800,
    isShort: false,
    publishedAt: il_y_a(1),
    ...extra,
  };
}

yt.declarerVideosExclues({ EPREUVE0009: 'RAISON D\'EPREUVE — fiche fabriquee' });
yt.declarerReprisesDuQuotidien(['EPREUVE0008']);

console.log('\nEPREUVES DU RELAIS DES EMISSIONS VERS FACEBOOK\n');

// --- l'âge ------------------------------------------------------------------
epreuve('sans date, l\'age est INCONNU et non zero', () => {
  assert.equal(rel.ageEnJours(null, MAINTENANT), null);
  assert.equal(rel.ageEnJours('', MAINTENANT), null);
});
epreuve('une date illisible donne INCONNU, pas une date par defaut', () => {
  assert.equal(rel.ageEnJours('pas-une-date', MAINTENANT), null);
  assert.equal(rel.ageEnJours('2026-13-45T00:00:00Z', MAINTENANT), null);
});
epreuve('une date franchement future donne INCONNU', () => {
  assert.equal(rel.ageEnJours(il_y_a(-2), MAINTENANT), null);
});
epreuve('une seconde d\'avance est toleree : les horloges diffrerent', () => {
  assert.equal(rel.ageEnJours(il_y_a(-1 / 86400), MAINTENANT), 0);
});
epreuve('deux jours font deux jours', () => {
  assert.equal(Math.round(rel.ageEnJours(il_y_a(2), MAINTENANT)), 2);
});

// --- ce qui ne part pas, et pourquoi ----------------------------------------
epreuve('une emission recente, publique et longue EST candidate', () => {
  assert.equal(rel.pourquoiPas(emission(), { maintenant: MAINTENANT }), null);
});
epreuve('une video privee ne part pas, et la raison le dit', () => {
  const r = rel.pourquoiPas(emission({ privacy: 'private' }), { maintenant: MAINTENANT });
  assert.match(r, /non publique/);
});
epreuve('une video « unlisted » ne part pas non plus', () => {
  assert.ok(rel.pourquoiPas(emission({ privacy: 'unlisted' }), { maintenant: MAINTENANT }));
});
epreuve('une fiche sans etat de visibilite ne part pas', () => {
  // Ne pas savoir si une video est publique n'est pas une raison de la
  // publier. Le defaut est le silence.
  assert.ok(rel.pourquoiPas(emission({ privacy: undefined }), { maintenant: MAINTENANT }));
});
epreuve('LE FLASH INFO NE PART JAMAIS EN LIEN, meme long et public (D-08)', () => {
  const r = rel.pourquoiPas(
    emission({ title: 'Flash Info du soir — EPREUVE', duration: 900 }),
    { maintenant: MAINTENANT },
  );
  assert.match(r, /Flash Info/);
});
epreuve('« Le Flash Info… » est reconnu aussi', () => {
  assert.ok(rel.pourquoiPas(emission({ title: 'Le Flash Info d\'EPREUVE' }), { maintenant: MAINTENANT }));
});
epreuve('une video ecartee a la main du site est ecartee de Facebook', () => {
  const r = rel.pourquoiPas(emission({ id: 'EPREUVE0009' }), { maintenant: MAINTENANT });
  assert.match(r, /a la main|à la main/);
  assert.match(r, /RAISON D'EPREUVE/);
});
epreuve('une reprise du rendez-vous quotidien ne part pas', () => {
  assert.ok(rel.pourquoiPas(emission({ id: 'EPREUVE0008' }), { maintenant: MAINTENANT }));
});
epreuve('trop courte : sous les 90 secondes du site', () => {
  const r = rel.pourquoiPas(emission({ duration: 80 }), { maintenant: MAINTENANT });
  assert.match(r, /trop courte/);
});
epreuve('un Short ne part pas', () => {
  assert.ok(rel.pourquoiPas(emission({ duration: 45, isShort: true }), { maintenant: MAINTENANT }));
});
epreuve('UNE DUREE INCONNUE N\'ECARTE PAS : on ne conclut pas sur rien', () => {
  // DUREE_MINIMALE_SITE : « une duree inconnue (0) ne fait pas sortir la
  // video ». Le relais suit la meme regle que le site, sans la rediscuter.
  assert.equal(rel.pourquoiPas(emission({ duration: 0 }), { maintenant: MAINTENANT }), null);
});
epreuve('AU-DELA DE LA FENETRE, on ne relaie pas : pas de rattrapage massif', () => {
  const r = rel.pourquoiPas(emission({ publishedAt: il_y_a(10) }), { maintenant: MAINTENANT });
  assert.match(r, /fenêtre|fenetre/);
});
epreuve('la fenetre est reglable, et une emission de 10 jours y entre si on l\'elargit', () => {
  assert.equal(rel.pourquoiPas(emission({ publishedAt: il_y_a(10) }),
    { maintenant: MAINTENANT, fenetre: 30 }), null);
});
epreuve('UNE DATE ILLISIBLE N\'EST PAS « A L\'INSTANT » : la video ne part pas', () => {
  const r = rel.pourquoiPas(emission({ publishedAt: 'pas-une-date' }), { maintenant: MAINTENANT });
  assert.match(r, /illisible/);
});
epreuve('une fiche vide ne part pas et ne fait pas tomber le tri', () => {
  assert.ok(rel.pourquoiPas(null, { maintenant: MAINTENANT }));
  assert.ok(rel.pourquoiPas({}, { maintenant: MAINTENANT }));
});

// --- le tri -----------------------------------------------------------------
epreuve('les candidates sortent de la PLUS ANCIENNE a la plus recente', () => {
  const { retenues } = rel.trier([
    emission({ id: 'EPREUVE0003', publishedAt: il_y_a(0.5) }),
    emission({ id: 'EPREUVE0001', publishedAt: il_y_a(2.5) }),
    emission({ id: 'EPREUVE0002', publishedAt: il_y_a(1.5) }),
  ], { maintenant: MAINTENANT });
  assert.deepEqual(retenues.map((v) => v.id), ['EPREUVE0001', 'EPREUVE0002', 'EPREUVE0003']);
});
epreuve('chaque ecartee porte une raison nommee, jamais un refus muet', () => {
  const { ecartees } = rel.trier([
    emission({ id: 'EPREUVE0004', privacy: 'private' }),
    emission({ id: 'EPREUVE0005', title: 'Flash Info d\'EPREUVE' }),
    emission({ id: 'EPREUVE0006', publishedAt: il_y_a(40) }),
  ], { maintenant: MAINTENANT });
  assert.equal(ecartees.length, 3);
  for (const e of ecartees) assert.ok(e.raison && e.raison.length > 8, 'raison trop courte');
});
epreuve('un tri sans video ne tombe pas', () => {
  assert.deepEqual(rel.trier(undefined).retenues, []);
  assert.deepEqual(rel.trier([]).ecartees, []);
});

// --- la correspondance, calculee et non stockee -----------------------------
epreuve('l\'empreinte youtu.be trouvee sur la Page vaut DEJA PUBLIEE', () => {
  const t = rel.correspondance(
    [{ message: 'MESSAGE D\'EPREUVE\n\nyoutu.be/EPREUVE0001' }],
    [emission()],
  );
  assert.equal(t[0].surFacebook, true);
});
epreuve('une Page lisible sans l\'empreinte vaut ABSENTE', () => {
  const t = rel.correspondance([{ message: 'AUTRE MESSAGE D\'EPREUVE' }], [emission()]);
  assert.equal(t[0].surFacebook, false);
});
epreuve('UNE PAGE ILLISIBLE VAUT INDETERMINE, ET NON « ABSENTE »', () => {
  // C'est toute la difference entre trois etats et deux (R-02). « Je n'ai pas
  // pu regarder » traduit en « elle n'y est pas » se paie en doublons publics.
  const t = rel.correspondance(null, [emission()]);
  assert.equal(t[0].surFacebook, null);
});
epreuve('la correspondance porte le titre et la date, pour etre lisible', () => {
  const t = rel.correspondance([], [emission()]);
  assert.equal(t[0].id, 'EPREUVE0001');
  assert.ok(String(t[0].titre).includes('EPREUVE'));
  assert.ok(t[0].publieLe);
});

// --- la fenetre du jour, et son extinction automatique ----------------------
const RATT = { fenetre_jours: 30, jusqu_au: '2026-12-14' };

epreuve('sans fiche de rattrapage, la fenetre est celle de tous les jours', () => {
  const f = rel.fenetreDuJour({ maintenant: MAINTENANT });
  assert.equal(f.jours, 3);
});
epreuve('pendant le rattrapage, la fenetre est elargie et le DIT', () => {
  const f = rel.fenetreDuJour({ rattrapage: RATT, maintenant: MAINTENANT });
  assert.equal(f.jours, 30);
  assert.match(f.pourquoi, /RATTRAPAGE/);
});
epreuve('LE DERNIER JOUR EST INCLUS, jusqu\'a minuit', () => {
  assert.equal(rel.fenetreDuJour({
    rattrapage: RATT, maintenant: new Date('2026-12-14T23:00:00Z'),
  }).jours, 30);
});
epreuve('LA FENETRE SE REFERME TOUTE SEULE le lendemain', () => {
  // Une fenetre de 30 jours oubliee ouverte, c'est le rattrapage massif que
  // D-17 interdit, revenu par la porte de derriere.
  const f = rel.fenetreDuJour({
    rattrapage: RATT, maintenant: new Date('2026-12-15T00:30:00Z'),
  });
  assert.equal(f.jours, 3);
  assert.match(f.pourquoi, /revenue d'elle-meme/);
});
epreuve('une fiche sans date n\'elargit RIEN', () => {
  assert.equal(rel.fenetreDuJour({
    rattrapage: { fenetre_jours: 30 }, maintenant: MAINTENANT,
  }).jours, 3);
});
epreuve('une date illisible n\'elargit RIEN', () => {
  assert.equal(rel.fenetreDuJour({
    rattrapage: { fenetre_jours: 30, jusqu_au: 'pas-une-date' }, maintenant: MAINTENANT,
  }).jours, 3);
});
epreuve('une fenetre nulle ou negative n\'elargit RIEN', () => {
  assert.equal(rel.fenetreDuJour({
    rattrapage: { fenetre_jours: 0, jusqu_au: '2026-12-14' }, maintenant: MAINTENANT,
  }).jours, 3);
  assert.equal(rel.fenetreDuJour({
    rattrapage: { fenetre_jours: -5, jusqu_au: '2026-12-14' }, maintenant: MAINTENANT,
  }).jours, 3);
});
epreuve('une fenetre demandee a la main passe devant le rattrapage', () => {
  const f = rel.fenetreDuJour({ rattrapage: RATT, maintenant: MAINTENANT, demandee: 60 });
  assert.equal(f.jours, 60);
  assert.match(f.pourquoi, /a la main/);
});

// --- les constantes ---------------------------------------------------------
epreuve('la fenetre par defaut est de 3 jours et on ne publie qu\'une fois', () => {
  assert.equal(rel.FENETRE_JOURS, 3);
  assert.equal(rel.COMBIEN_DEFAUT, 1);
});
epreuve('on relit assez de publications pour couvrir des mois', () => {
  assert.ok(rel.RELUES >= 50, 'une fenetre de lecture trop courte raterait les empreintes');
});

// --- LES NOUVEAUTES D'ABORD (D-23, 8 decembre) ------------------------------
//
// Le relais ne publie qu'UNE video par passage. Pendant un rattrapage, le tri
// par age seul faisait attendre l'emission du matin derriere tout l'arriere.

epreuve('LA FRONTIERE EST LA FENETRE ORDINAIRE : 3 jours pile est encore neuf', () => {
  assert.equal(rel.estNouvelle(emission({ publishedAt: il_y_a(3) }), { maintenant: MAINTENANT }), true);
  assert.equal(rel.estNouvelle(emission({ publishedAt: il_y_a(3.1) }), { maintenant: MAINTENANT }), false);
});
epreuve('une date illisible ne fait pas une nouveaute', () => {
  assert.equal(rel.estNouvelle(emission({ publishedAt: 'pas-une-date' }), { maintenant: MAINTENANT }), false);
  assert.equal(rel.estNouvelle(undefined, { maintenant: MAINTENANT }), false);
});
epreuve('la frontiere NE SUIT PAS la fenetre elargie : 20 jours reste du rattrapage', () => {
  // Meme en plein rattrapage de 30 jours, une video de 20 jours n'est pas neuve.
  assert.equal(
    rel.estNouvelle(emission({ publishedAt: il_y_a(20) }), { maintenant: MAINTENANT, ordinaire: 3 }),
    false,
  );
});

epreuve('HORS RATTRAPAGE, L\'ORDRE EST EXACTEMENT CELUI D\'AVANT', () => {
  // La regression qui compte : quand la fenetre effective vaut la fenetre
  // ordinaire, toutes les retenues sont neuves et le tri retombe sur l'age.
  const videos = [
    emission({ id: 'EPREUVE0003', publishedAt: il_y_a(0.5) }),
    emission({ id: 'EPREUVE0001', publishedAt: il_y_a(2.5) }),
    emission({ id: 'EPREUVE0002', publishedAt: il_y_a(1.5) }),
  ];
  const { retenues, nouvelles, rattrapage } = rel.trier(videos, { maintenant: MAINTENANT, fenetre: 3 });
  assert.deepEqual(retenues.map((v) => v.id), ['EPREUVE0001', 'EPREUVE0002', 'EPREUVE0003']);
  assert.equal(nouvelles, 3);
  assert.equal(rattrapage, 0);
});

epreuve('EN RATTRAPAGE, L\'EMISSION DU MATIN PASSE DEVANT TOUT L\'ARRIERE', () => {
  const videos = [
    emission({ id: 'EPREUVE0030', publishedAt: il_y_a(28) }),
    emission({ id: 'EPREUVE0020', publishedAt: il_y_a(20) }),
    emission({ id: 'EPREUVE0001', publishedAt: il_y_a(0.3) }),   // ce matin
    emission({ id: 'EPREUVE0010', publishedAt: il_y_a(10) }),
  ];
  const { retenues, nouvelles, rattrapage } = rel.trier(videos, { maintenant: MAINTENANT, fenetre: 30 });
  // Celle qui part avec COMBIEN=1, c'est la premiere.
  assert.equal(retenues[0].id, 'EPREUVE0001', 'la nouveaute doit partir la premiere');
  assert.equal(nouvelles, 1);
  assert.equal(rattrapage, 3);
});

epreuve('DANS CHAQUE GROUPE, l\'ordre de diffusion est preserve', () => {
  const videos = [
    emission({ id: 'EPREUVE0025', publishedAt: il_y_a(25) }),
    emission({ id: 'EPREUVE0002', publishedAt: il_y_a(2) }),
    emission({ id: 'EPREUVE0012', publishedAt: il_y_a(12) }),
    emission({ id: 'EPREUVE0001', publishedAt: il_y_a(0.2) }),
  ];
  const { retenues } = rel.trier(videos, { maintenant: MAINTENANT, fenetre: 30 });
  assert.deepEqual(retenues.map((v) => v.id), [
    'EPREUVE0002', 'EPREUVE0001',   // les deux neuves, de la plus ancienne a la plus recente
    'EPREUVE0025', 'EPREUVE0012',   // puis le rattrapage, pareil
  ]);
});

epreuve('une nouveaute arrivee en cours de rattrapage double la file au passage suivant', () => {
  // Le cas reel : le rattrapage tourne, et une emission sort. Au passage
  // suivant, c'est elle qui part -- pas la suivante de l'arriere.
  const arriere = [
    emission({ id: 'EPREUVE0018', publishedAt: il_y_a(18) }),
    emission({ id: 'EPREUVE0015', publishedAt: il_y_a(15) }),
  ];
  const avant = rel.trier(arriere, { maintenant: MAINTENANT, fenetre: 30 });
  assert.equal(avant.retenues[0].id, 'EPREUVE0018');

  const apres = rel.trier(
    [...arriere, emission({ id: 'EPREUVE0000', publishedAt: il_y_a(0.1) })],
    { maintenant: MAINTENANT, fenetre: 30 },
  );
  assert.equal(apres.retenues[0].id, 'EPREUVE0000');
});

epreuve('LE RATTRAPAGE N\'OUVRE PAS LA PORTE : les autres refus tiennent toujours', () => {
  // Une fenetre de 30 jours n'excuse ni un format court, ni une video privee.
  //
  // EPREUVE CORRIGEE le 8 decembre. J'avais ecrit « isShort: true » sur une
  // video de 1800 s, et accuse le code de la laisser passer. Le code avait
  // raison : entreDansLeSite() ne lit JAMAIS isShort -- il ecarte les formats
  // courts par la DUREE (90 s). Une video de trente minutes marquee Short est
  // une donnee impossible. Un vrai format court dure 45 s.
  const videos = [
    emission({ id: 'EPREUVE0040', publishedAt: il_y_a(5), privacy: 'private' }),
    emission({ id: 'EPREUVE0041', publishedAt: il_y_a(5), duration: 45, isShort: true }),
    emission({ id: 'EPREUVE0042', publishedAt: il_y_a(5) }),
  ];
  const { retenues, ecartees } = rel.trier(videos, { maintenant: MAINTENANT, fenetre: 30 });
  assert.deepEqual(retenues.map((v) => v.id), ['EPREUVE0042']);
  assert.equal(ecartees.length, 2);
  assert.ok(ecartees.some((e) => /trop courte/.test(e.raison)), 'le format court est refuse sur sa duree');
});

epreuve('sans aucune candidate, les comptes valent zero et non undefined', () => {
  const r = rel.trier([], { maintenant: MAINTENANT, fenetre: 30 });
  assert.equal(r.nouvelles, 0);
  assert.equal(r.rattrapage, 0);
  assert.deepEqual(r.retenues, []);
});

console.log('');
if (rates) console.log(`ECHEC : ${n} épreuve(s), ${rates} ratée(s).`);
else console.log(`  ${n} épreuve(s), ${rates} ratée(s).`);
