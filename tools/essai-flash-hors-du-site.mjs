// Le Flash Info n'entre pas dans la liste des videos du site.
//
// On rejoue le cas reel du 5 decembre 2026 -- « Flash Info de midi —
// vendredi 4 decembre », 2 min 31, qui s'affichait en tete de la page
// d'accueil -- et on verifie surtout l'inverse : qu'aucune emission
// normale ne se fait prendre pour un Flash.
import * as yt from '../src/youtube.mjs';

let faites = 0;
let ratees = 0;

function epreuve(nom, f) {
  try {
    f();
    faites += 1;
    console.log(`  ok   ${nom}`);
  } catch (e) {
    ratees += 1;
    console.log(`  RATE ${nom}\n       ${e.message}`);
  }
}
function vrai(c, quoi) { if (!c) throw new Error(quoi); }

// Une fiche video comme en produit normalizeVideo(), reduite a ce que
// « entreDansLeSite » regarde.
const v = (title, extra = {}) => ({
  id: 'xxxxxxxxxxx', title, duration: 151,
  estRepriseCourte: /#shorts\b/i.test(title), estVertical: false, ...extra,
});

// --- le cas reel -----------------------------------------------------------

epreuve('le Flash de midi du 4 decembre est ecarte', () => {
  const f = v('Flash Info de midi — vendredi 4 décembre', { id: 'TGASHUXkqXg' });
  vrai(yt.estFlashInfo(f) === true, 'il n\'est pas reconnu comme Flash');
  vrai(yt.entreDansLeSite(f) === false, 'il entre encore dans le site');
});

epreuve('les trois moments sont ecartes', () => {
  for (const m of ['du matin', 'de midi', 'du soir']) {
    const f = v(`Flash Info ${m} — samedi 5 décembre`);
    vrai(yt.entreDansLeSite(f) === false, `« ${m} » passe encore`);
  }
});

epreuve('la casse et les espaces ne sauvent pas un Flash', () => {
  for (const t of ['  Flash Info de midi', 'FLASH INFO DU SOIR', 'flash  info du matin',
                   'Le Flash Info de midi — vendredi 4 décembre']) {
    vrai(yt.entreDansLeSite(v(t)) === false, `« ${t} » passe encore`);
  }
});

epreuve('un Flash long serait ecarte aussi', () => {
  // Les editions completes de septembre duraient 3 a 4 minutes et etaient,
  // elles, sur le site. La regle de Michael du 5 decembre ne distingue pas :
  // le Flash se lit sur /flash-info/.
  const f = v('Flash Info du soir — jeudi 3 décembre', { duration: 268 });
  vrai(yt.entreDansLeSite(f) === false, 'une edition longue entre encore');
});

// --- et surtout : aucune emission normale ne doit tomber dedans -----------

epreuve('une emission dont le titre commence par « Flash » n\'est pas un Flash Info', () => {
  for (const t of ['Flashback sur la guerre des Six Jours',
                   'Flash-ball : la police francaise en question',
                   'Flashmob a Tel-Aviv']) {
    vrai(yt.estFlashInfo(v(t)) === false, `« ${t} » a ete pris pour un Flash Info`);
    vrai(yt.entreDansLeSite(v(t)) === true, `« ${t} » a ete ecarte du site`);
  }
});

epreuve('« flash info » au milieu d\'un titre ne suffit pas', () => {
  const t = 'Israël : ce que le flash info du matin ne dit pas | Yana Grinshpun';
  vrai(yt.estFlashInfo(v(t)) === false, 'un titre d\'emission a ete pris pour un Flash');
  vrai(yt.entreDansLeSite(v(t)) === true, 'une emission a ete ecartee du site');
});

epreuve('les emissions reelles du site passent toujours', () => {
  for (const t of ['Le génocide des Tsiganes : pourquoi en parle-t-on si peu ? | Melchior Munoz',
                   'Du monastère au judaïsme : le jour où tout a basculé | Didier Meïr Long',
                   'Peut-on être religieux sans croire aux miracles ? | Rony Akrich',
                   'Arrow 4 : le bouclier d’Israël face à l’Iran | Stéphane Goldin']) {
    vrai(yt.entreDansLeSite(v(t, { duration: 900 })) === true, `« ${t} » a ete ecartee`);
  }
});

// --- les regles d'avant n'ont pas bouge -----------------------------------

epreuve('le plancher de 90 secondes tient encore', () => {
  vrai(yt.entreDansLeSite(v('Une emission courte', { duration: 80 })) === false,
       '80 secondes entrent encore');
  vrai(yt.entreDansLeSite(v('Une emission normale', { duration: 95 })) === true,
       '95 secondes sont refusees');
});

epreuve('le marqueur #Shorts tient encore', () => {
  vrai(yt.entreDansLeSite(v('Un extrait #Shorts', { duration: 200 })) === false,
       'le marqueur ne porte plus');
});

epreuve('une fiche vide ne fait pas tomber la regle', () => {
  vrai(yt.estFlashInfo(null) === false, 'null a fait quelque chose');
  vrai(yt.estFlashInfo({}) === false, 'une fiche sans titre a fait quelque chose');
  vrai(yt.entreDansLeSite(null) === false, 'null entre dans le site');
});

epreuve('la liste ecrite a la main garde le dernier mot', () => {
  yt.declarerVideosExclues({ aBcDeFgHiJk: 'pour l\'epreuve' });
  vrai(yt.entreDansLeSite(v('Une emission tout a fait normale',
                            { id: 'aBcDeFgHiJk', duration: 900 })) === false,
       'la liste manuelle ne porte plus');
  yt.declarerVideosExclues({});
});

console.log(`\n${faites} epreuve(s) passee(s), ${ratees} ratee(s).`);
process.exit(ratees ? 1 : 0);
