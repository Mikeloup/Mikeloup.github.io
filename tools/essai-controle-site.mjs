// Épreuves du contrôle du site. Tous les jeux sont marqués comme fabriqués.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as c from './controle-site.mjs';
import * as jrn from '../src/journal.mjs';

let n = 0, rates = 0;
function ep(nom, f) {
  n += 1;
  try {
    const r = f();
    // UNE EPREUVE QUI REND UNE PROMESSE AFFICHAIT « ok » PUIS ECHOUAIT APRES.
    // Attrape le 10 decembre dans le bac a sable : deux epreuves ecrites en
    // « async () => » rendaient une promesse, le try la laissait passer, et le
    // compteur annoncait « 0 ratee » pendant que le code de sortie valait 1.
    // Un compteur qui ne peut pas voir un echec ne garde rien (R-14).
    if (r && typeof r.then === 'function') {
      throw new Error('epreuve asynchrone dans une suite synchrone : '
        + 'ecrire l\'epreuve sans « async », ou attendre la promesse');
    }
    console.log(`  ok   ${nom}`);
  } catch (e) {
    rates += 1; console.log(`  RATE ${nom}\n       ${e.message}`); process.exitCode = 1;
  }
}

ep('la racine du site perd sa barre finale', () => {
  assert.equal(c.racine({ siteUrl: 'https://www.tandemtv.net/' }), 'https://www.tandemtv.net');
  assert.equal(c.racine({}), 'https://www.tandemtv.net');
});
ep('onze fils podcast attendus', () => {
  assert.equal(c.FILS.length, 11);
  assert.ok(c.FILS.includes('flash-info'));
});

// --- pages ---
ep('une page qui repond et contient le marqueur est bonne', () => {
  assert.equal(c.jugerPage({ http: 200, texte: 'xx MARQUEUR yy', attendus: ['MARQUEUR'] }).etat, c.BON);
});
ep('UN 404 EST MAUVAIS', () => {
  assert.equal(c.jugerPage({ http: 404, texte: '' }).etat, c.MAUVAIS);
});
ep('PAS DE REPONSE N\'EST PAS UN ECHEC : c\'est INCONNU', () => {
  assert.equal(c.jugerPage({ http: null }).etat, c.INCONNU);
});
ep('un 200 sans le marqueur attendu est mauvais', () => {
  const j = c.jugerPage({ http: 200, texte: 'rien', attendus: ['MARQUEUR'] });
  assert.equal(j.etat, c.MAUVAIS);
  assert.match(j.detail, /absent/);
});

// --- videos ---
const bonne = { http: 200, type: 'video/mp4', ranges: 'bytes', httpRange: 206, debut: 'xxxxftypisom' };
ep('une video servie, typee et partielle est bonne', () => {
  assert.equal(c.jugerVideo(bonne).etat, c.BON);
});
ep('UNE PIECE JOINTE N\'EST PAS UNE VIDEO LISIBLE', () => {
  const j = c.jugerVideo({ ...bonne, type: 'application/octet-stream' });
  assert.equal(j.etat, c.MAUVAIS);
  assert.match(j.detail, /pas en vidéo/);
});
ep('sans lecture partielle, aucun lecteur ne demarre', () => {
  const j = c.jugerVideo({ ...bonne, httpRange: 200 });
  assert.equal(j.etat, c.MAUVAIS);
  assert.match(j.detail, /partielle refusée/);
});
ep('des premiers octets sans marque MP4 sont refuses', () => {
  const j = c.jugerVideo({ ...bonne, debut: '<!doctype html>' });
  assert.equal(j.etat, c.MAUVAIS);
  assert.match(j.detail, /marque MP4/);
});
ep('une video injoignable est INCONNUE, pas mauvaise', () => {
  assert.equal(c.jugerVideo({ http: null }).etat, c.INCONNU);
});
ep('un type absent est traite comme non-video', () => {
  assert.equal(c.jugerVideo({ ...bonne, type: null }).etat, c.MAUVAIS);
});

// --- fils ---
ep('un fil avec des episodes est bon', () => {
  const j = c.jugerFil({ http: 200, texte: '<rss ><item >a</item><item >b</item></rss>' });
  assert.equal(j.etat, c.BON);
  assert.match(j.detail, /2 épisode/);
});
ep('UN FIL VIDE EST MAUVAIS, meme en HTTP 200', () => {
  assert.equal(c.jugerFil({ http: 200, texte: '<rss ></rss>' }).etat, c.MAUVAIS);
});
ep('une page HTML servie a la place d\'un fil est refusee', () => {
  const j = c.jugerFil({ http: 200, texte: '<!doctype html><html></html>' });
  assert.equal(j.etat, c.MAUVAIS);
  assert.match(j.detail, /pas un flux/);
});
ep('un fil injoignable est INCONNU', () => {
  assert.equal(c.jugerFil({ http: null }).etat, c.INCONNU);
});

// --- LES LIENS DU PIED DE PAGE (SITE-06, 6 decembre) ------------------------
{
  const pied = '<a href="https://www.youtube.com/@tandem_tv">YouTube</a>'
    + '<a href="https://www.facebook.com/TandemTV.Israel">Facebook</a>'
    + '<a href="https://www.facebook.com/groups/1425584844147065">Groupe Facebook</a>'
    + '<a href="https://www.instagram.com/tandem_tv_2/">Instagram</a>';

  ep('un pied de page complet est bon', () => {
    const j = c.jugerLiens({ http: 200, texte: pied });
    assert.equal(j.etat, c.BON);
  });
  ep('LA DISPARITION DU GROUPE EST UN ECHEC (D-10)', () => {
    // « Page et groupe sont complementaires, ne pas remplacer
    // systematiquement les liens. » Si une modification malheureuse retirait
    // le groupe, il disparaitrait des 2 748 pages d'un coup.
    const sansGroupe = pied.replace(/<a href="https:\/\/www\.facebook\.com\/groups[^<]*<\/a>/, '');
    const j = c.jugerLiens({ http: 200, texte: sansGroupe });
    assert.equal(j.etat, c.MAUVAIS);
    assert.match(j.detail, /groupe/);
  });
  ep('la disparition de la Page est un echec aussi', () => {
    const sansPage = pied.replace('https://www.facebook.com/TandemTV.Israel', 'https://exemple.invalid');
    assert.equal(c.jugerLiens({ http: 200, texte: sansPage }).etat, c.MAUVAIS);
  });
  ep('le detail NOMME ce qui manque, jamais un refus muet', () => {
    const j = c.jugerLiens({ http: 200, texte: '<html></html>' });
    assert.equal(j.etat, c.MAUVAIS);
    for (const a of c.LIENS_ATTENDUS) assert.ok(j.detail.includes(a.quoi), a.quoi);
  });
  ep('une page injoignable est INCONNU, pas MAUVAIS', () => {
    assert.equal(c.jugerLiens({ http: null, texte: '' }).etat, c.INCONNU);
  });
  ep('on peut n\'exiger qu\'un lien, pour la page du Flash', () => {
    const j = c.jugerLiens({
      http: 200,
      texte: '<a href="https://www.facebook.com/TandemTV.Israel">Facebook</a>',
      attendus: [{ quoi: 'la Page', motif: 'facebook.com/TandemTV.Israel' }],
    });
    assert.equal(j.etat, c.BON);
  });
}

// --- LES TROIS EDITIONS DU JOUR (SITE-04, 6 decembre) -----------------------
//
// Les slugs ci-dessous sont des DATES, pas du contenu : il n'y a rien a
// confondre avec du vrai. Ils reproduisent l'etat reel du 6 decembre, ou deux
// editions manquaient sans que rien ne le dise.
{
  // samedi 6 decembre 2026, 12h20 en Israel = 10h20 UTC
  const M = new Date('2026-12-06T10:20:00Z');
  const presents = ['2026-12-04-matin', '2026-12-04-midi',
    '2026-12-05-matin', '2026-12-05-soir', '2026-12-06-matin', '2026-12-06-midi'];

  ep('le jour se lit dans le fuseau d\'Israel, pas celui du serveur', () => {
    // 22h30 UTC le 5 decembre, c'est deja le 6 en Israel.
    assert.equal(c.jourEnIsrael(new Date('2026-12-05T22:30:00Z')), '2026-12-06');
  });
  ep('le decalage d\'Israel est CALCULE, pas ecrit en dur', () => {
    assert.equal(c.decalageIsrael('2026-12-06'), '+02:00');
    // l'heure d'ete : un « +02:00 » en dur se tromperait d'une heure
    assert.equal(c.decalageIsrael('2026-07-06'), '+03:00');
  });
  ep('les trois moments sont matin, midi, soir -- et rien d\'autre', () => {
    assert.deepEqual(c.MOMENTS.map((m) => m.nom), ['matin', 'midi', 'soir']);
  });
  ep('une edition presente est vue presente', () => {
    const a = c.editionsAttendues({ slugs: presents, maintenant: M, jours: 1 });
    assert.equal(a.find((e) => e.slug === '2026-12-06-matin').etat, 'presente');
  });
  ep('L\'EDITION DU SOIR N\'EST PAS MANQUANTE A MIDI : elle est A VENIR', () => {
    const a = c.editionsAttendues({ slugs: presents, maintenant: M, jours: 1 });
    assert.equal(a.find((e) => e.slug === '2026-12-06-soir').etat, 'a-venir');
  });
  ep('LES DEUX TROUS REELS SONT TROUVES', () => {
    const a = c.editionsAttendues({ slugs: presents, maintenant: M, jours: 3 });
    const manquantes = a.filter((e) => e.etat === 'manquante').map((e) => e.slug);
    assert.deepEqual(manquantes, ['2026-12-04-soir', '2026-12-05-midi']);
  });
  ep('le delai de grace empeche de crier trop tot', () => {
    // 13h00 en Israel : l'edition de midi n'a que 30 minutes de retard.
    const a = c.editionsAttendues({
      slugs: ['2026-12-06-matin'], maintenant: new Date('2026-12-06T11:00:00Z'), jours: 1,
    });
    assert.equal(a.find((e) => e.slug === '2026-12-06-midi').etat, 'a-venir');
  });
  ep('passe le delai de grace, le manque est declare', () => {
    // 15h00 en Israel : deux heures et demie de retard.
    const a = c.editionsAttendues({
      slugs: ['2026-12-06-matin'], maintenant: new Date('2026-12-06T13:00:00Z'), jours: 1,
    });
    assert.equal(a.find((e) => e.slug === '2026-12-06-midi').etat, 'manquante');
  });
  ep('ON NE CRIE QUE POUR LES TROUS RECENTS', () => {
    // Au 6 decembre, des deux trous reels seul celui du 5 est dans les deux
    // derniers jours. Crier chaque matin pour celui du 4 jusqu'a la fin des
    // temps, c'est apprendre a ne plus ecouter (R-14).
    const a = c.editionsAttendues({ slugs: presents, maintenant: M, jours: 7 });
    assert.deepEqual(c.trousACrier(a, M).map((e) => e.slug), ['2026-12-05-midi']);
  });
  ep('les trous anciens sont vus mais ne crient pas', () => {
    const a = c.editionsAttendues({ slugs: presents, maintenant: M, jours: 7 });
    const tous = a.filter((e) => e.etat === 'manquante').length;
    assert.ok(tous > c.trousACrier(a, M).length, 'il doit rester des trous non criants');
  });
  ep('sans aucune edition connue, tout ce qui est echu manque', () => {
    // A 12h20 en Israel, seul le matin est echu : midi passe a 12h30 et porte
    // en plus deux heures de grace. C'est l'epreuve qui me l'a appris -- je
    // l'avais ecrite en attendant « matin, midi ».
    const a = c.editionsAttendues({ slugs: [], maintenant: M, jours: 1 });
    assert.deepEqual(a.filter((e) => e.etat === 'manquante').map((e) => e.moment), ['matin']);
    assert.deepEqual(a.filter((e) => e.etat === 'a-venir').map((e) => e.moment),
      ['midi', 'soir']);
  });
  ep('AVANT LA PREMIERE EDITION, IL N\'Y A PAS DE TROU', () => {
    // Le Flash a commence le 1er decembre au soir. Sans cette borne, le
    // controle reprochait au service de ne pas avoir existe le 30 novembre.
    const a = c.editionsAttendues({
      slugs: ['2026-12-01-soir', '2026-12-02-matin'], maintenant: M, jours: 7,
    });
    assert.ok(!a.some((e) => e.jour === '2026-11-30'), 'le 30 novembre ne doit pas etre juge');
    assert.ok(!a.some((e) => e.slug === '2026-12-01-matin'), 'avant la premiere, rien a juger');
    assert.ok(!a.some((e) => e.slug === '2026-12-01-midi'), 'avant la premiere, rien a juger');
    assert.equal(a[0].slug, '2026-12-01-soir');
  });
  ep('la borne se lit dans les donnees, pas dans une date ecrite en dur', () => {
    const a = c.editionsAttendues({ slugs: ['2026-12-05-soir'], maintenant: M, jours: 7 });
    assert.equal(a[0].slug, '2026-12-05-soir');
    assert.ok(!a.some((e) => e.jour < '2026-12-05'));
  });
  ep('en fin de journee, les trois sont echues', () => {
    // 23h00 en Israel : plus rien n'est « a venir ».
    const a = c.editionsAttendues({
      slugs: [], maintenant: new Date('2026-12-06T21:00:00Z'), jours: 1,
    });
    assert.deepEqual(a.filter((e) => e.etat === 'manquante').map((e) => e.moment),
      ['matin', 'midi', 'soir']);
  });
}

// -----------------------------------------------------------------------------
// LE VERDICT ECRIT DANS LE DEPOT, ET LE DECLENCHEUR (10 decembre 2026)
// -----------------------------------------------------------------------------
console.log('\n--- LE VERDICT, ET CE QUI LE DECLENCHE ---');

const R = (quoi, etat, detail = '') => ({ quoi, etat, detail });

ep('ZERO CONTROLE N EST PAS UN CONTROLE REUSSI', () => {
  // C'est le cas qui compte : une execution arretee avant d'avoir rien
  // regarde ne doit pas ecrire un vert au journal (R-01).
  for (const vide of [[], null, undefined, 'texte', [null, 'x', 42]]) {
    const r = c.resumeDuControle(vide);
    assert.equal(r.etat, c.INCONNU, `${JSON.stringify(vide)} devrait valoir inconnu`);
    assert.equal(r.total, 0);
  }
  const l = c.lignesDuControle({ resultats: [] });
  assert.equal(l.length, 1);
  assert.equal(l[0].etat, c.INCONNU);
  assert.match(l[0].detail, /AUCUN controle execute/);
});

ep('tout au vert : un seul etat, et c\'est bon', () => {
  const r = c.resumeDuControle([R('a', c.BON), R('b', c.BON, '3 episode(s)')]);
  assert.equal(r.etat, c.BON);
  assert.equal(r.bons, 2);
  assert.equal(r.mauvais.length, 0);
  assert.equal(r.sansReponse.length, 0);
});

ep('UN SEUL MAUVAIS L EMPORTE SUR DIX BONS', () => {
  const r = c.resumeDuControle([
    R('a', c.BON), R('b', c.BON), R('c', c.MAUVAIS, 'HTTP 404'), R('d', c.BON),
  ]);
  assert.equal(r.etat, c.MAUVAIS);
  assert.equal(r.bons, 3);
  assert.deepEqual(r.mauvais.map((x) => x.quoi), ['c']);
});

ep('UN SANS-REPONSE N EST PAS UN SUCCES', () => {
  const r = c.resumeDuControle([R('a', c.BON), R('b', c.INCONNU, 'reseau refuse')]);
  assert.equal(r.etat, c.INCONNU);
  assert.deepEqual(r.sansReponse.map((x) => x.quoi), ['b']);
});

ep('UN ETAT INATTENDU REJOINT LES SANS-REPONSE, il ne passe pas pour bon', () => {
  // Si quelqu'un invente un quatrieme etat un jour, il ne doit pas etre
  // compte comme une reussite par distraction.
  const r = c.resumeDuControle([R('a', c.BON), R('b', 'peut-etre'), R('c', '')]);
  assert.equal(r.etat, c.INCONNU);
  assert.equal(r.bons, 1);
  assert.equal(r.sansReponse.length, 2);
});

ep('le resume compte les trois etats, et le dit', () => {
  const l = c.lignesDuControle({
    resultats: [R('a', c.BON), R('b', c.MAUVAIS, 'HTTP 500'), R('c', c.INCONNU, 'refuse')],
    declencheur: 'push',
  });
  assert.match(l[0].detail, /3 controle\(s\) : 1 bon\(s\), 1 mauvais, 1 sans reponse/);
  assert.match(l[0].detail, /\[push\]/);
});

ep('CHAQUE DEFAUT A SA PROPRE LIGNE, nommee en entier', () => {
  // Le resume est tronque a 300 caracteres par le journal : si les defauts ne
  // vivaient que dedans, c'est justement ce qu'on cherche qui serait coupe.
  const long = 'x'.repeat(400);
  const l = c.lignesDuControle({
    resultats: [R('video 2026-12-10-soir', c.MAUVAIS, long), R('fil flash-info', c.INCONNU, 'rien')],
    id: '48578152704',
    adresse: 'https://github.com/Mikeloup/Mikeloup.github.io/actions/runs/48578152704',
  });
  assert.equal(l.length, 3);
  assert.equal(l[1].quoi, 'video 2026-12-10-soir');
  assert.equal(l[1].type, 'defaut');
  assert.equal(l[1].detail, long);
  assert.equal(l[2].quoi, 'fil flash-info');
  assert.equal(l[2].type, 'sans-reponse');
  for (const x of l) {
    assert.equal(x.canal, c.CANAL);
    assert.equal(x.id, '48578152704');
    assert.match(x.adresse, /actions\/runs\/48578152704$/);
  }
});

ep('un controle lance a la main n\'a pas de numero, et ce n\'est pas une anomalie', () => {
  const l = c.lignesDuControle({ resultats: [R('a', c.BON)], declencheur: 'a la main' });
  assert.equal(l[0].id, '');
  assert.equal(l[0].adresse, '');
  assert.equal(l[0].etat, c.BON);
});

ep('les lignes passent le formateur du journal sans rien perdre', () => {
  const j = jrn;
  const l = c.lignesDuControle({ resultats: [R('a', c.BON), R('b', c.MAUVAIS, 'HTTP 404')] });
  for (const x of l) {
    const relu = JSON.parse(j.ligne(x));
    assert.equal(relu.canal, 'site');
    assert.ok(relu.quand.endsWith('Z'));
    assert.equal(typeof relu.etat, 'string');
    assert.ok(relu.etat.length > 0);
  }
});

// --- ne pas crier deux fois ---
const EDS = 'éditions des 2 derniers jours';
const DEF = (quoi, detail, quand) => ({ canal: 'site', type: 'defaut', quoi, detail, quand });
const crier = (mauvais, journal, quand = '2026-12-24T12:00:00Z') => c.defautsACrier({
  mauvais, journal, maintenant: new Date(quand),
}).length;

ep('une edition manquante crie une fois, puis se tait', () => {
  const m = [R(EDS, c.MAUVAIS, '2026-12-23-matin (manquante)')];
  assert.equal(crier(m, []), 1);
  assert.equal(crier(m, [DEF(EDS, '2026-12-23-matin (manquante)', '2026-12-23T10:11:00Z')]), 0);
});
ep('UNE DEUXIEME EDITION MANQUANTE CRIE, meme a cote d une ancienne', () => {
  const j = [DEF(EDS, '2026-12-23-matin (manquante)', '2026-12-23T10:11:00Z')];
  assert.equal(crier([R(EDS, c.MAUVAIS, '2026-12-23-matin (manquante), 2026-12-24-midi (manquante)')], j), 1);
});
ep('une edition restante ne recrie pas quand l autre sort de la fenetre', () => {
  const j = [DEF(EDS, '2026-12-13-soir (manquante), 2026-12-14-matin (manquante)', '2026-12-14T10:06:00Z')];
  assert.equal(crier([R(EDS, c.MAUVAIS, '2026-12-14-matin (manquante)')], j, '2026-12-15T10:00:00Z'), 0);
});
ep('une panne de page est redite toutes les 24 h, meme si on passe chaque heure', () => {
  const m = [R('accueil', c.MAUVAIS, 'HTTP 500')];
  const j = [];
  let cris = 0;
  for (let h = 0; h < 72; h += 1) {
    const quand = new Date(Date.parse('2026-12-20T00:00:00Z') + h * 3600000).toISOString();
    cris += crier(m, j, quand);
    j.push(DEF('accueil', 'HTTP 500', quand));
  }
  assert.equal(cris, 3);
});
ep('un autre defaut n est pas couvert par un defaut deja dit', () => {
  const j = [DEF('accueil', 'HTTP 500', '2026-12-24T11:00:00Z')];
  assert.equal(crier([R('fil flash-info', c.MAUVAIS, 'HTTP 500')], j), 1);
  assert.equal(crier([R('accueil', c.MAUVAIS, 'HTTP 404')], j), 1);
});

ep('LE CONTROLE PART D UN DEPOT, PAS SEULEMENT D UNE HORLOGE (R-19)', () => {
  const y = fs.readFileSync(new URL('../.github/workflows/controle-site.yml', import.meta.url), 'utf8');
  // Les lignes de commentaire ne valent pas verification : le defaut du
  // 9 decembre etait exactement celui-la (R-20).
  const code = y.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  assert.match(code, /^on:/m, 'le workflow doit declarer ses declencheurs');
  assert.match(code, /^\s{2}push:/m, 'il doit partir d\'un depot');
  assert.match(code, /'data\/flash\/\*\*'/, 'et ce depot est celui des editions');
  assert.match(code, /^\s{2}schedule:/m, 'l\'horloge reste, en filet');
  assert.match(code, /cancel-in-progress:\s*false/, 'jamais d\'annulation en cours de route');
  assert.match(code, /contents:\s*write/, 'il doit pouvoir inscrire son verdict');
  assert.match(code, /if:\s*always\(\)/, 'le verdict s\'inscrit AUSSI quand le controle echoue');
  assert.match(code, /journal-controle-site\.jsonl/, 'et c\'est bien ce fichier-la');
  // UN FICHIER NEUF N'EST PAS UN FICHIER MODIFIE, et git ne les voit pas de la
  // meme facon. « git diff --quiet -- <chemin> » sort en 0 sur un fichier non
  // suivi : l'etape croyait le journal inchange et n'a rien commite, le soir
  // meme ou cette chaine a ete posee. On ajoute AVANT de comparer.
  assert.match(code, /git add -- data\/journal-controle-site\.jsonl/,
    'le journal doit etre ajoute a l\'index');
  assert.match(code, /git diff --cached --quiet -- data\/journal-controle-site\.jsonl/,
    'et la comparaison doit porter sur l\'index, pas sur l\'arbre de travail');
  const iAdd = code.indexOf('git add -- data/journal-controle-site.jsonl');
  const iDiff = code.indexOf('git diff --cached --quiet -- data/journal-controle-site.jsonl');
  assert.ok(iAdd > 0 && iDiff > iAdd, 'on ajoute d\'abord, on compare ensuite');
  assert.ok(!/git diff --quiet -- data\/journal-controle-site/.test(code),
    'la comparaison aveugle aux fichiers neufs ne doit plus etre la');
  assert.match(code, /\[skip ci\]/, 'le commit du journal ne doit pas relancer la construction');
});

console.log(rates ? `\n  ECHEC : ${n} épreuve(s), ${rates} ratée(s).` : `\n  ${n} épreuve(s), 0 ratée(s).`);
