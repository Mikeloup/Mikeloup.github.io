/**
 * EPREUVES DU VOLET « RAYONNEMENT » DU TABLEAU DE BORD (§ 12).
 *
 * Ce que ces epreuves protegent : ce volet est une page de PILOTAGE. Michael
 * y lit des chiffres pour decider. Un zero affiche a la place d'un
 * « inconnu » l'amenerait a conclure qu'une chaine ne trouve rien alors
 * qu'elle n'a jamais tourne -- c'est exactement la faute qui a laisse
 * `surveillanceflash` morte neuf jours.
 *
 *   node tools/essai-panneau-rayonnement.mjs
 */
import { panneauRayonnement } from '../src/panneau-rayonnement.mjs';

let faites = 0;
let ratees = 0;
function vrai(nom, condition) {
  faites += 1;
  if (condition) return;
  ratees += 1;
  console.log(`  RATEE  ${nom}`);
}
// Les balises retirees laissent des espaces en trop : on les resserre,
// sinon « <b>4</b><span>citations » devient « 4  citations ».
const sansBalises = (h) => h.replace(/<style[\s\S]*?<\/style>/g, '')
  .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

const faits = {
  total: 36, nombre_medias: 13, pays: ['DZ', 'FR', 'IL', 'LB'], premiere_annee: '2022',
};
const indic = {
  citations_independantes: 4, reprises: 24, references_institutionnelles: 0,
  en_attente_validation: 12, exclus_annuaires: 1, exclus_non_verifiees: 10,
  parAnnee: { 2026: 6, 2025: 11 },
  liens_entrants: { oui: 0, non: 0, inconnus: 36 },
};
const refs = [
  { id: 'a', archive: 'https://web.archive.org/web/1/x' },
  { id: 'b', archive: 'non' },
];

// JOURNAL ABSENT : « jamais tourne », pas « rien trouve ».
{
  const h = panneauRayonnement({
    faits, indic, references: refs,
    journaux: { veille: 'absent', archivage: 'absent', bilans: 'absent' },
  });
  const t = sansBalises(h);
  vrai('un journal ABSENT se dit « n’existe pas encore »',
    t.includes('n’existe pas encore'));
  vrai('et jamais « zéro passage »', !/0 passage/.test(t));
  vrai('la page est en noindex', h.includes('noindex'));
  vrai('elle ne contient aucun reste de code', !h.includes("' + '"));
  vrai('elle rappelle qu’une adresse secrète n’est pas une authentification',
    t.includes('n’est pas une authentification'));
}

// JOURNAL ILLISIBLE : « je ne sais pas », distinct de « absent ».
{
  const t = sansBalises(panneauRayonnement({
    faits, indic, references: refs, journaux: { veille: null },
  }));
  vrai('un journal ILLISIBLE se dit « cadence inconnue »', t.includes('cadence inconnue'));
  vrai('ET IL SE DISTINGUE D’UN JOURNAL ABSENT', !t.includes('n’existe pas encore : la chaîne'));
}

// JOURNAL LU : la cadence se compte par JOUR, pas par passage.
{
  const t = sansBalises(panneauRayonnement({
    faits, indic, references: refs,
    journaux: {
      veille: [
        { quand: '2026-12-11T06:00:00Z', etat: 'rien', nouvelles: 0 },
        { quand: '2026-12-11T06:05:00Z', etat: 'rien', nouvelles: 0 },
        { quand: '2026-12-12T06:00:00Z', etat: 'trouve', nouvelles: 2 },
      ],
      archivage: [{ quand: '2026-12-12T12:22:00Z', archivees: 1, restantes: 35 }],
      bilans: [{ quand: '2026-12-12T11:57:00Z', mois: '2026-11', ajoutees: 0 }],
    },
  }));
  vrai('deux jours distincts apparaissent', t.includes('2026-12-11') && t.includes('2026-12-12'));
  vrai('le dernier passage est nommé', t.includes('Dernier passage'));
  vrai('le dernier bilan est nommé', t.includes('2026-11'));
}

// LES CHIFFRES : inconnu n'est jamais presente comme un zero.
{
  const t = sansBalises(panneauRayonnement({ faits, indic, references: refs, journaux: {} }));
  vrai('UN INCONNU EST DIT INCONNU', t.includes('36 inconnus'));
  vrai('et la page le rappelle en toutes lettres', t.includes('Un inconnu n’est pas un zéro'));
  vrai('les annuaires et pistes retirés sont nommés',
    t.includes('annuaire') && t.includes('non vérifiée'));
  vrai('une référence avec adresse compte comme archivée, « non » ne compte pas',
    /1\s*référence avec une copie/.test(t) && /35\s*encore sans copie/.test(t));
  vrai('les quatre chiffres clés sont là',
    t.includes('4 citations') && t.includes('24 reprises')
    && t.includes('13 médias') && t.includes('36 publications'));
}

console.log(`\n${faites} épreuve(s), ${ratees} ratée(s).`);
if (ratees) process.exit(1);
