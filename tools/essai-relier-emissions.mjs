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

console.log(`\n${faites} épreuve(s), ${ratees} ratée(s).`);
if (ratees) process.exit(1);
