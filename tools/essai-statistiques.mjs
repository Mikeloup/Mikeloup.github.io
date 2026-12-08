// Épreuves du relevé de référence (§14).
//
// POURQUOI EN BOÎTE NOIRE. tools/statistiques-reference.mjs s'exécute à
// l'import : il lit site.config.json et interroge les plateformes au niveau du
// module. On ne peut donc pas importer ses fonctions pour les éprouver une à
// une. On le lance donc comme un programme, SANS AUCUN SECRET, et on vérifie
// ce qu'il dit — ce qui éprouve justement la règle qui compte.
//
// LA RÈGLE QUI COMPTE : « une donnée indisponible est enregistrée comme
// INDISPONIBLE, jamais comme zéro ». Un tableau de bord nourri de zéros
// inventés annoncerait une audience perdue là où il n'y a qu'une clé absente.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let n = 0; let rates = 0;
async function ep(nom, f) {
  n += 1;
  try { await f(); console.log(`  ok   ${nom}`); } catch (e) {
    rates += 1; console.log(`  RATE ${nom}\n       ${e.message}`); process.exitCode = 1;
  }
}

console.log('\nEPREUVES DU RELEVE DE REFERENCE\n');

// --- on le lance sans aucun secret ------------------------------------------
const SECRETS = ['YOUTUBE_API_KEY', 'INSTAGRAM_TOKEN', 'CLOUDFLARE_API_TOKEN',
  'KIT_API_KEY', 'ONESIGNAL_API_KEY', 'FACEBOOK_PAGE_TOKEN', 'FACEBOOK_PAGE_ID'];
const env = { ...process.env, ECRIRE: 'non' };
for (const s of SECRETS) delete env[s];

let sortie = '';
let code = 0;
try {
  sortie = execFileSync(process.execPath, ['tools/statistiques-reference.mjs'],
    { cwd: ROOT, env, encoding: 'utf8', timeout: 120000 });
} catch (e) {
  sortie = `${e.stdout || ''}${e.stderr || ''}`;
  code = e.status ?? 1;
}

await ep('SANS AUCUN SECRET, LE RELEVE NE TOMBE PAS : il rend 0', () => {
  assert.equal(code, 0, `sorti en ${code}\n${sortie.slice(-500)}`);
});
await ep('TOUT EST INDISPONIBLE, ET RIEN N\'EST MESURE A ZERO', () => {
  const m = sortie.match(/(\d+) donnée\(s\) mesurée\(s\), (\d+) indisponible\(s\)/);
  assert.ok(m, 'le compteur de fin est illisible');
  assert.equal(Number(m[1]), 0, 'aucune donnée ne devrait être mesurée sans secret');
  assert.ok(Number(m[2]) >= 8, `seulement ${m[2]} indisponible(s), au moins 8 attendues`);
});
await ep('CHAQUE RUBRIQUE DIT POURQUOI, et nomme le secret manquant', () => {
  for (const mot of ['YOUTUBE_API_KEY', 'INSTAGRAM_TOKEN', 'CLOUDFLARE_API_TOKEN',
    'KIT_API_KEY', 'ONESIGNAL_API_KEY', 'FACEBOOK_PAGE_TOKEN']) {
    assert.ok(sortie.includes(mot), `« ${mot} » n'est pas nommé dans la sortie`);
  }
});
await ep('ECRIRE=non n\'ecrit rien, et le dit', () => {
  assert.match(sortie, /rien n'a été écrit/);
});

// --- LA REGRESSION QUI COMPTE : le verdict ecrit en dur sur Facebook --------
const source = await fs.readFile(path.join(ROOT, 'tools/statistiques-reference.mjs'), 'utf8');

/**
 * La source SANS ses lignes de commentaire.
 *
 * TROISIÈME FOIS AUJOURD'HUI. Pour vérifier qu'un ancien code a disparu, j'ai
 * trois fois cherché sa chaîne dans tout le fichier — et trois fois le
 * NOUVEAU commentaire, qui cite l'ancien code pour expliquer la faute, a fait
 * échouer le contrôle alors que la correction était bonne. C'est R-14 commise
 * par le garde-fou qui la dénonce : chercher un mot au lieu de regarder la
 * chose.
 *
 * « Ce code a-t-il disparu ? » ne se demande donc pas au texte entier, mais au
 * CODE ACTIF. Ce fichier n'emploie que des commentaires de ligne.
 */
const codeActif = source
  .split('\n')
  .filter((l) => !l.trim().startsWith('//'))
  .join('\n');

await ep('LA RUBRIQUE FACEBOOK INTERROGE LA PAGE, elle ne recite plus un verdict', () => {
  // Le 2 décembre, cette fonction rendait « indisponible » avec une raison
  // écrite en dur : « ce qui existe est un GROUPE, pas une Page », et
  // « ce qu'il faut : créer la Page officielle Tandem TV ». C'était vrai ce
  // jour-là. La Page existe depuis le 5 décembre et compte 58 abonnés le 8.
  // Un verdict écrit en dur ne vieillit pas avec le monde.
  assert.ok(!codeActif.includes('créer la Page officielle'),
    'l\'ancien verdict « créer la Page officielle » est encore du code actif');
  assert.ok(!codeActif.includes('pas une Page'),
    'l\'ancienne raison « ce qui existe est un GROUPE, pas une Page » est encore active');
  assert.ok(codeActif.includes('fb.identite('),
    'la rubrique Facebook doit appeler fb.identite(), comme le relais des émissions');
  assert.ok(codeActif.includes('await facebook()'),
    'facebook() est asynchrone : sans await, le relevé enregistrerait une promesse');
});
await ep('UN fan_count ABSENT N\'EST PAS ZERO', () => {
  // La règle du fichier, appliquée au cas le plus tentant : une Page jeune.
  assert.match(codeActif, /fan_count non rendu/);
  assert.ok(/Number\.isNaN\(Number\(n\)\)/.test(codeActif),
    'un fan_count illisible doit tomber du côté indisponible');
});

// --- les notes qui rendent les chiffres interpretables ----------------------
await ep('LE COMPTEUR D\'ABONNES YOUTUBE EST ANNONCE COMME ARRONDI', () => {
  // Mesuré 14200 onze fois d'affilée du 2 au 8 décembre : c'est l'arrondi
  // public de YouTube, pas une semaine de stagnation.
  assert.ok(codeActif.includes('ARRONDI par YouTube'),
    'sans cette note, on lit une stagnation là où il n\'y a qu\'un arrondi');
});
await ep('LA PORTEE INSTAGRAM PORTE LE JOUR AUQUEL ELLE APPARTIENT', () => {
  // Le 6 décembre : 893 à 07h53 et 380 à 14h22. Un cumul journalier ne
  // décroît pas — les deux lectures ne portaient pas sur la même journée.
  assert.ok(codeActif.includes('end_time'),
    'end_time doit être lu, sans quoi deux relevés du même jour sont incomparables');
  assert.ok(codeActif.includes("journée s'achevant le"),
    'la note doit dire de quelle journée vient le chiffre');
});
await ep('ON ENREGISTRE QUEL CHAMP ONESIGNAL A REPONDU', () => {
  // « players » compte les désabonnés, « messageable_players » non. Le 17 du
  // 7 décembre ne veut pas dire la même chose selon le champ d'origine.
  assert.ok(codeActif.includes('messageable_players (atteignables)'), 'le champ atteignable doit être nommé');
  assert.ok(codeActif.includes('désabonnés compris'), 'le champ ambigu doit être nommé comme tel');
  assert.ok(codeActif.includes('champ ${r.champ}'), 'la note du relevé doit porter le champ utilisé');
});

// --- le workflow passe bien les secrets ------------------------------------
await ep('LE WORKFLOW PASSE LES DEUX SECRETS FACEBOOK', () => {
  // Une rubrique qui sait lire ne sert à rien si la clé n'arrive pas.
  const y = path.join(ROOT, '.github/workflows/statistiques.yml');
  return fs.readFile(y, 'utf8').then((t) => {
    assert.match(t, /FACEBOOK_PAGE_TOKEN: \$\{\{ secrets\.FACEBOOK_PAGE_TOKEN \}\}/);
    assert.match(t, /FACEBOOK_PAGE_ID: \$\{\{ secrets\.FACEBOOK_PAGE_ID \}\}/);
  });
});

console.log('');
if (rates) console.log(`ECHEC : ${n} épreuve(s), ${rates} ratée(s).`);
else console.log(`  ${n} épreuve(s), ${rates} ratée(s).`);
