// Épreuves du partage WhatsApp depuis la page du Flash.
//
// N'appelle rien, n'ouvre rien : on donne des fiches et on vérifie le texte
// et l'adresse produits. Une épreuve compare en plus avec la légende
// Telegram, pour que les deux ne divergent jamais (R-25).
import assert from 'node:assert/strict';
import * as W from '../src/partage.mjs';
import * as T from '../src/telegram.mjs';

let n = 0; let rates = 0;
function ep(nom, f) {
  n += 1;
  try { f(); console.log(`  ok   ${nom}`); } catch (e) {
    rates += 1; console.log(`  RATE ${nom}\n       ${e.message}`); process.exitCode = 1;
  }
}

console.log('\nEPREUVES DU PARTAGE WHATSAPP\n');

const SITE = 'https://www.tandemtv.net';
const fiche = (o = {}) => ({
  slug: '2026-12-11-soir',
  date: '2026-12-11',
  moment: 'soir',
  mots: 346,
  duree_s: 151,
  titres: ['Washington menace Israël de sanctions en 2027',
    'Eisenkot investi Premier ministre d’Israël',
    'Lieberman : priorités et réformes à la Défense',
    'Benjamin Netanyahou'],
  videos: { '16x9': 'https://pub-x.r2.dev/flash/flash-2026-12-11-soir-16x9.mp4' },
  ...o,
});

// --- le texte ----------------------------------------------------------------
ep('le titre est en gras à la mode WhatsApp, avec des astérisques', () => {
  const t = W.legendeWhatsApp(fiche(), { site: SITE }).texte;
  assert.ok(t.startsWith('*vendredi 11 décembre · Flash de la soirée*'), t);
  assert.ok(!t.includes('<b>'), 'le HTML de Telegram ne doit pas fuiter ici');
});
ep('les quatre sujets y sont, à puces', () => {
  const t = W.legendeWhatsApp(fiche(), { site: SITE }).texte;
  assert.equal((t.match(/^• /gm) || []).length, 4);
});
ep('le lien mène à l\'ANCRE de l\'édition, pas au fichier vidéo', () => {
  const t = W.legendeWhatsApp(fiche(), { site: SITE }).texte;
  assert.ok(t.includes(`${SITE}/flash-info/#e-2026-12-11-soir`), t);
  assert.ok(!t.includes('.mp4'), 'une adresse .mp4 collée dans WhatsApp est un lien nu');
});
ep('UN ASTERISQUE DANS UN TITRE NE CASSE PAS LA MISE EN FORME', () => {
  const t = W.legendeWhatsApp(fiche({ titres: ['Un *faux gras* et un _souligne_'] }),
    { site: SITE }).texte;
  const corps = t.split('\n').filter((l) => l.startsWith('• ')).join('');
  assert.ok(!corps.includes('*') && !corps.includes('_'), corps);
  // le gras du titre, lui, reste
  assert.ok(t.startsWith('*'), t);
});
ep('UN TEXTE TROP LONG PERD DES SUJETS, il n\'est pas coupé en plein mot', () => {
  const long = 'x'.repeat(500);
  const r = W.legendeWhatsApp(fiche({ titres: [long, long, long, long] }),
    { site: SITE, max: 700 });
  assert.ok(r.texte.length <= 700, `${r.texte.length}`);
  assert.ok(r.sujets_gardes < 4);
  for (const l of r.texte.split('\n').filter((x) => x.startsWith('• '))) {
    assert.equal(l, `• ${long}`);
  }
});
ep('sans sujet du tout, le titre et le lien restent', () => {
  const r = W.legendeWhatsApp(fiche({ titres: [] }), { site: SITE });
  assert.equal(r.sujets_gardes, 0);
  assert.ok(r.texte.includes('#e-2026-12-11-soir'), r.texte);
});
ep('une fiche sans slug mène quand même à la page du Flash', () => {
  const r = W.legendeWhatsApp({ titres: [] }, { site: SITE });
  assert.ok(r.texte.includes(`${SITE}/flash-info/`), r.texte);
  assert.ok(!r.texte.includes('#e-'), r.texte);
});
ep('une barre oblique en trop sur le site ne double pas', () => {
  const r = W.legendeWhatsApp(fiche(), { site: `${SITE}/` });
  assert.ok(!r.texte.includes('.net//'), r.texte);
});

// --- l'adresse ---------------------------------------------------------------
ep('l\'adresse ouvre WhatsApp avec le message encodé', () => {
  const u = W.lienWhatsApp('bonjour le monde & co');
  assert.ok(u.startsWith('https://wa.me/?text='), u);
  assert.ok(u.includes('%20') && u.includes('%26'), u);
  assert.ok(!u.includes(' '), 'une espace non encodée casse l\'adresse');
});
ep('LES SAUTS DE LIGNE ET LES ACCENTS SONT ENCODES', () => {
  const u = W.lienWhatsApp('ligne\nsuivante · Israël');
  assert.ok(u.includes('%0A'), u);
  assert.ok(!u.includes('\n'), u);
  assert.ok(!/[é·]/.test(u), u);
});
ep('on retrouve exactement le texte en décodant', () => {
  const t = W.legendeWhatsApp(fiche(), { site: SITE }).texte;
  const u = W.lienWhatsApp(t);
  assert.equal(decodeURIComponent(u.slice('https://wa.me/?text='.length)), t);
});
ep('l\'adresse reste courte pour une vraie édition', () => {
  const t = W.legendeWhatsApp(fiche(), { site: SITE }).texte;
  assert.ok(W.lienWhatsApp(t).length < 1200, `${W.lienWhatsApp(t).length}`);
});

// --- le bouton ---------------------------------------------------------------
ep('le bouton porte l\'adresse et dit ce qu\'il fait', () => {
  const b = W.boutonWhatsApp(fiche(), { site: SITE });
  assert.ok(b.includes('https://wa.me/?text='), b);
  assert.ok(b.includes('Envoyer sur WhatsApp'), b);
  assert.ok(b.includes('rel="noopener"'), b);
});
ep('LE BOUTON NE PROMET PAS DE CHOISIR LE GROUPE A SA PLACE', () => {
  const b = W.boutonWhatsApp(fiche(), { site: SITE });
  assert.ok(/vous choisissez le groupe/.test(b), b);
});
ep('l\'échappement de l\'appelant est bien appliqué a l\'adresse', () => {
  const b = W.boutonWhatsApp(fiche(), { site: SITE, echapper: () => 'ECHAPPE' });
  assert.ok(b.includes('href="ECHAPPE"'), b);
});

// --- ce qui ne doit JAMAIS diverger -----------------------------------------
ep('WHATSAPP ET TELEGRAM DISENT LES MEMES MOTS, seule la mise en forme change', () => {
  const f = fiche();
  const wa = W.legendeWhatsApp(f, { site: SITE }).texte;
  const tg = T.legende(f, { site: SITE }).texte;
  // on retire la mise en forme propre à chacun
  const nu = (s) => s.replace(/<\/?b>/g, '').replace(/^\*|\*$/gm, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
  assert.equal(nu(wa), nu(tg), 'les deux messages ont divergé');
});
ep('les deux portent le même lien d\'ancre', () => {
  const f = fiche();
  const a = W.piecesDuFlash(f, { site: SITE }).lien;
  assert.ok(T.legende(f, { site: SITE }).texte.includes(a), a);
});
ep('aucun des deux ne dit la durée ni le nombre de mots (Michael, 14/12)', () => {
  for (const s of [151, 60, 45, 0, null]) {
    const f = fiche({ duree_s: s });
    assert.equal(W.piecesDuFlash(f, { site: SITE }).meta, '', `duree_s=${s}`);
    assert.ok(!T.legende(f, { site: SITE }).texte.includes('mots'), `duree_s=${s}`);
  }
});

// --- la vidéo elle-même (24/12/2026) -----------------------------------------
const WA = 'https://pub-x.r2.dev/flash/flash-2026-12-11-soir-whatsapp.mp4?v=123';
ep('LA VIDEO SUR LE SITE est portée par le bouton, avec le texte', () => {
  const b = W.boutonWhatsApp(fiche(), { site: SITE, video: '/flash-video/x.mp4' });
  assert.ok(b.includes('data-video="/flash-video/x.mp4"') && b.includes('data-texte="*vendredi'), b);
  assert.ok(b.includes('https://wa.me/?text='), 'le lien de repli doit rester');
});
ep('sans vidéo, le bouton est celui d\'avant', () => {
  assert.ok(!W.boutonWhatsApp(fiche(), { site: SITE }).includes('data-video'));
});
ep('seules les trois dernières éditions sont recopiées sur le site', () => {
  const l = ['2026-12-10-soir', '2026-12-11-matin', '2026-12-11-midi', '2026-12-11-soir']
    .map((slug) => fiche({ slug, videos: { whatsapp: WA } }));
  assert.deepEqual(W.videosAPartager(l).map((v) => v.slug),
    ['2026-12-11-soir', '2026-12-11-midi', '2026-12-11-matin']);
  assert.equal(W.videosAPartager(l)[0].version, '?v=123');
});
ep('une édition sans vidéo allégée, ou au nom douteux, n\'est pas recopiée', () => {
  assert.deepEqual(W.videosAPartager([fiche()]), []);
  assert.deepEqual(W.videosAPartager([fiche({ slug: '../x', videos: { whatsapp: WA } })]), []);
});

if (rates) console.log(`ECHEC : ${n} épreuve(s), ${rates} ratée(s).`);
else console.log(`  ${n} épreuve(s), ${rates} ratée(s).`);
