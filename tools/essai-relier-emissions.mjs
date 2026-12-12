/**
 * EPREUVES DU RAPPROCHEMENT ARTICLE ↔ EMISSION (§ 5).
 *
 * Ce que ces epreuves protegent : un lien FAUX est pire qu'un lien absent. Le
 * lecteur d'un article de Blast clique « voir l'émission », tombe sur une
 * autre video, et c'est notre serieux qui est en cause. La note doit donc
 * etre severe, et surtout refuser ce qui est impossible.
 *
 *   node tools/essai-relier-emissions.mjs
 */
import { noter } from '../src/relier-emissions.mjs';
import { aplati } from '../src/catalogue.mjs';
import fs from 'node:fs/promises';

let faites = 0;
let ratees = 0;
function veut(nom, reel, attendu) {
  faites += 1;
  if (JSON.stringify(reel) === JSON.stringify(attendu)) return;
  ratees += 1;
  console.log(`  RATEE  ${nom}\n         attendu ${JSON.stringify(attendu)}\n         obtenu  ${JSON.stringify(reel)}`);
}
const vrai = (nom, c) => veut(nom, !!c, true);

const article = {
  titre: 'Ferhat Mehenni révèle la plantation d’un olivier en Kabylie',
  date_publication: '2026-11-15',
  personnes: ['Ferhat Mehenni'],
};

const bonne = {
  id: 'aaa', titre: 'Ferhat Mehenni : la Kabylie et Israël',
  texte: 'Entretien avec le président du GPK.', quand: '2026-11-10',
};
const autre = {
  id: 'bbb', titre: 'Stéphane Goldin : Israël trahi par Trump ?',
  texte: 'Édito.', quand: '2026-11-09',
};
const posterieure = {
  id: 'ccc', titre: 'Ferhat Mehenni : la Kabylie et Israël',
  texte: '', quand: '2026-12-01',
};

vrai('la bonne émission passe le seuil', noter(article, bonne).note >= 5);
vrai('une émission sans rapport ne le passe pas', noter(article, autre).note < 4);
vrai('ET LA BONNE DEVANCE NETTEMENT L’AUTRE',
  noter(article, bonne).note >= noter(article, autre).note + 3);

// L'interdit absolu : une video publiee APRES l'article.
veut('UNE VIDEO POSTERIEURE A L’ARTICLE EST DISQUALIFIEE',
  noter(article, posterieure).note, 0);
vrai('et la raison est dite',
  noter(article, posterieure).raisons[0].includes('postérieure'));

// Le nom dans la description pese moins que dans le titre.
const dansLeTexte = {
  id: 'ddd', titre: 'Les Kabyles et Israël', texte: 'Avec Ferhat Mehenni.',
  quand: '2026-11-10',
};
vrai('un nom dans la description compte moins que dans le titre',
  noter(article, dansLeTexte).note < noter(article, bonne).note);

// Les accents et la casse ne doivent rien changer.
const accents = { ...bonne, titre: 'FERHAT MEHENNI : LA KABYLIE ET ISRAEL' };
veut('les accents et la casse ne changent pas la note',
  noter(article, accents).note, noter(article, bonne).note);

// Les mots passe-partout ne doivent pas faire monter une note.
const passePartout = {
  id: 'eee', titre: 'Interview Tandem TV : Israël et la vidéo du jour',
  texte: '', quand: '2026-11-10',
};
vrai('« tandem », « israel », « interview » ne font pas une correspondance',
  noter({ titre: 'Tandem TV Israël interview vidéo', date_publication: '2026-11-15', personnes: [] },
    passePartout).note < 4);

// Sans personne nommee ni mot commun, rien.
veut('aucun indice donne une note nulle',
  noter({ titre: '', personnes: [] }, { id: 'f', titre: 'Autre chose', texte: '', quand: null }).note, 0);

// LES DEUX DEFAUTS MESURES LE 12 DECEMBRE 2026, en relisant les 36
// propositions une par une.

// 1. « Amar » se trouvait dans « Samarie ».
{
  const amar = { titre: 'Cher Paul Amar', date_publication: '2025-08-02', personnes: ['Paul Amar'] };
  const samarie = {
    id: 'x', titre: 'Judée Samarie : nouveau front pour Israël | Stéphane Goldin',
    texte: '', quand: '2025-07-01',
  };
  veut('UN BOUT DE NOM N’EST PAS UN NOM : « Amar » dans « Samarie » ne compte pas',
    noter(amar, samarie).raisons.some((r) => r.includes('Paul Amar')), false);
  const vraiAmar = {
    id: 'y', titre: 'Paul Amar : Macron, Israël, les juifs et l’islamisme',
    texte: '', quand: '2025-07-01',
  };
  vrai('mais le vrai nom compte',
    noter(amar, vraiAmar).raisons.some((r) => r.includes('Paul Amar')));
}

// 2. Le titre doit departager deux emissions d'un meme invite.
{
  const art = {
    titre: 'Stéphane Goldin invité de Tandem TV : Israël trahi par Trump ?',
    date_publication: '2026-06-17', personnes: ['Stéphane Goldin'],
  };
  const memeSujet = {
    id: 'a', titre: 'Israël trahi par Trump ? Le choc après l’accord avec l’Iran | Stéphane Goldin',
    texte: '', quand: '2026-06-17',
  };
  const autreSujet = {
    id: 'b', titre: 'Hamas, Hezbollah, Iran : Israël peut-il encore gagner ? | Stéphane Goldin',
    texte: 'Avec William Zerbib.', quand: '2026-06-05',
  };
  vrai('L’EMISSION QUI PORTE LE SUJET DE L’ARTICLE PASSE DEVANT',
    noter(art, memeSujet).note > noter(art, autreSujet).note);
  vrai('et la raison le dit',
    noter(art, memeSujet).raisons.some((r) => r.includes('recouvre')));
}

// APLATIR : un morceau de titre ecrit a la main doit retrouver le vrai titre,
// quelles que soient les apostrophes et les accents.
veut('les apostrophes courbes et droites se valent',
  aplati('désobéir à l’air du temps'), aplati("desobeir a l'air du temps"));
veut('la casse ne change rien', aplati('NEVE TZEDEK'), aplati('Neve Tzedek'));
veut('les espaces en trop sont resserres', aplati('  a   b  '), 'a b');

// L'OUTIL QUI APPLIQUE : ce qu'il doit refuser de faire.
{
  const outil = await fs.readFile(
    new URL('./appliquer-emissions.mjs', import.meta.url), 'utf8');
  vrai('UN MORCEAU QUI DESIGNE ZERO OU PLUSIEURS EMISSIONS EST REFUSE',
    /trouvees\.length !== 1/.test(outil));
  vrai('il n’écrase jamais une adresse déjà posée',
    outil.includes("rien n'est écrasé"));
  vrai('il reprend l’entrée du registre par identifiant, pas une copie',
    outil.includes('ray.parIdentifiant'));
  vrai('UNE SEULE DECISION REFUSEE FAIT ECHOUER LE PASSAGE',
    /if \(refusees\) process\.exit\(1\)/.test(outil));
  vrai('il sait tourner à blanc', outil.includes('--a-blanc'));
}

// Les decisions elles-memes : aucune ne doit viser une reference inconnue.
{
  const choix = JSON.parse(await fs.readFile(
    new URL('../data/rayonnement/choix-emissions.json', import.meta.url), 'utf8'));
  const registre = JSON.parse(await fs.readFile(
    new URL('../data/rayonnement/registre.json', import.meta.url), 'utf8'));
  const connus = new Set((registre.references || []).map((r) => r.id));
  const inconnus = Object.keys(choix.correspondances || {}).filter((i) => !connus.has(i));
  veut('toutes les décisions visent une référence existante', inconnus, []);
  vrai('et il y en a', Object.keys(choix.correspondances || {}).length > 0);
}

console.log(`\n${faites} épreuve(s), ${ratees} ratée(s).`);
if (ratees) process.exit(1);
