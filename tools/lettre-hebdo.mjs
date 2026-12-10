// -----------------------------------------------------------------------------
// Lettre d'information hebdomadaire.
//
// Ce script ne reconstruit rien et n'interroge pas YouTube : il lit le
// `search.json` du site en ligne, qui contient déjà tout ce qu'il faut — titre,
// rubrique, miniature, vues, et la date de première apparition au catalogue.
// Coût : une requête HTTP, zéro unité de quota, aucune dépendance au cache.
//
// Il choisit trois choses :
//   - la vidéo de tête : la plus récente de la période ;
//   - les autres de la période, dans l'ordre ;
//   - « À revoir » : parmi les vidéos plus anciennes, les plus vues — celles
//     qu'un abonné récent n'a jamais croisées.
//
// Puis il programme UN envoi chez Kit. Un seul, jamais plus : si l'exécution
// échouait à mi-chemin, mieux vaut une lettre manquée qu'une lettre en double.
//
// Trois modes, par la variable ENVOYER :
//   absent ou « non »  : aperçu dans le journal, rien n'est créé nulle part ;
//   « brouillon »      : la lettre est déposée chez Kit SANS date d'envoi. On
//                        peut alors l'ouvrir, voir la mise en page réelle, et
//                        décider d'envoyer depuis Kit — ou de la jeter ;
//   « oui »            : programmée, départ dans cinq minutes.
//
// Autres variables : KIT_API_KEY (obligatoire hors aperçu), FORCER=oui pour
// ignorer le contrôle de l'heure locale.
// -----------------------------------------------------------------------------

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as R from '../src/render.mjs';
import { reglesDuQuotidien, estLeRendezVousQuotidien } from '../src/rendez-vous-quotidien.mjs';
import * as EDITIONS from '../src/editions.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await fs.readFile(path.join(ROOT, 'site.config.json'), 'utf8'));
const n = config.newsletter || {};
const hebdo = n.hebdomadaire || {};

const mode = String(process.env.ENVOYER || 'non').toLowerCase();
const brouillon = mode === 'brouillon';
const envoyer = mode === 'oui' || brouillon;
const forcer = String(process.env.FORCER || '').toLowerCase() === 'oui';

// --- L'heure locale ----------------------------------------------------------
//
// GitHub ne connaît que l'heure UTC, Israël change d'heure deux fois par an.
// Le workflow se déclenche donc à deux heures UTC possibles, et c'est ce
// contrôle-ci qui décide laquelle est la bonne — sinon la lettre partirait
// deux fois, ou une heure trop tôt six mois par an.
const heureVoulue = Number(hebdo.heureLocale ?? 10);
const heureIsrael = Number(new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Asia/Jerusalem', hour: '2-digit', hour12: false,
}).format(new Date()));

// Fenetre, et non heure exacte : GitHub retarde couramment ses taches
// programmees de dix a trente minutes. Une egalite stricte fait manquer
// l'envoi de la semaine, en silence.
//
// ATTENTION — C'EST ICI QUE NAISSAIT LE DOUBLON.
// Les deux declenchements sont a 07h23 et 08h23 UTC. En ete (UTC+3) cela fait
// 10h23 ET 11h23 en Israel : les DEUX tombent dans la fenetre de trois heures,
// et les deux envoyaient. Le commentaire qui tenait cette place affirmait
// « le doublon reste impossible : Kit refuse deux brouillons portant le meme
// sujet, et le script verifie l'envoi de la semaine avant d'agir ». Les deux
// affirmations etaient fausses : Kit accepte, et aucune verification
// n'existait dans ce fichier. Un commentaire qui ment coute plus cher qu'un
// commentaire absent — on cherche le defaut partout ailleurs.
//
// La fenetre est conservee (elle protege des retards de GitHub) et le doublon
// est empeche plus bas, en demandant a Kit ce qu'il a deja recu.
const fenetre = Number(hebdo.fenetreHeures ?? 3);
if (!forcer && (heureIsrael < heureVoulue || heureIsrael >= heureVoulue + fenetre)) {
  console.log(`Lettre : il est ${heureIsrael} h en Israël, l'envoi est prévu entre `
    + `${heureVoulue} h et ${heureVoulue + fenetre} h. Rien à faire.`);
  process.exit(0);
}
if (!forcer && heureIsrael !== heureVoulue) {
  console.log(`Lettre : démarrage tardif (${heureIsrael} h au lieu de ${heureVoulue} h) — `
    + 'GitHub a retardé la tâche. On envoie quand même.');
}

// --- Le catalogue en ligne ---------------------------------------------------

const res = await fetch(`${config.siteUrl}/search.json`, { cache: 'no-store' });
if (!res.ok) {
  console.error(`ECHEC : search.json illisible (HTTP ${res.status}).`);
  process.exit(1);
}
const toutes = await res.json();
if (!Array.isArray(toutes) || !toutes.length) {
  console.error('ECHEC : catalogue vide.');
  process.exit(1);
}

const maintenant = Date.now();
const date = (v) => Date.parse(v.f || v.p || 0) || 0;
const jours = Number(hebdo.jours ?? 8);

// LE GARDE-FOU DU 4 OCTOBRE 2026.
//
// Ce qui s'est passe : le 2 octobre, la lettre hebdomadaire et le compte
// Instagram ont presente comme nouveautes des emissions vieilles de trois
// ans. Personne n'avait touche a ces outils.
//
// La cause : « nouveau » se jugeait sur vuLe seul -- la date d'entree au
// catalogue, reconstituee a partir d'un cache GitHub. Une construction ayant
// vu un catalogue tronque (panne de quota YouTube) redate du jour meme toutes
// les videos manquantes. Elles deviennent alors « nouvelles » pour tout le
// systeme, et le robot fait exactement ce qu'on lui a dit.
//
// Le garde-fou : une vraie nouveaute est recente DES DEUX COTES -- entree
// recemment au catalogue ET publiee il y a peu sur YouTube. On ne remplace
// pas vuLe par la date de publication : vuLe existe precisement parce qu'une
// video deposee en prive puis rendue publique porte encore sa date d'origine.
// On garde donc vuLe pour dire « nouvelle pour nous », et on ajoute une borne
// large sur la publication pour ecarter l'absurde. Trois mois laissent passer
// le cas legitime ; trois ans, non.
const publication = (v) => Date.parse(v.p || 0) || 0;
const joursPublication = Number(hebdo.maxPublicationAgeDays ?? 90);
const publieeRecemment = (v) => {
  const p = publication(v);
  return p > 0 && (maintenant - p) < joursPublication * 86400000;
};

// Le rendez-vous quotidien ne paraît qu'UNE fois dans la lettre.
//
// Michael, 11 septembre 2026 : « dans la newsletter ne mets qu'une seule
// vidéo du flash info (la dernière) même s'il y en a plusieurs ».
//
// Depuis que le Flash Info paraît tous les jours, sept des huit jours de la
// période en sont. La lettre, qui prend simplement les plus récentes, se
// remplissait donc d'éditions successives de la même émission — et les
// autres programmes de la semaine, ceux qu'un abonné n'a pas vus passer,
// disparaissaient derrière. On garde la dernière édition, qui est
// l'actualité du jour, et on rend la place au reste.
//
// La liste des rubriques concernées vient de data/accueil.json — le MÊME
// fichier qui décide du bandeau en haut de la page d'accueil. Une seule
// définition de « le rendez-vous quotidien », pas deux qui divergeront.
//
// 18/09/2026 : ce filtre ne regardait que la rubrique (le champ « s » de
// search.json). Les éditions des 16 et 17 septembre n'étant dans aucune
// playlist YouTube, leur rubrique valait "" — le filtre était aveugle et
// TOUTES les éditions de la semaine entraient dans la lettre. La question
// « est-ce le rendez-vous quotidien ? » vit maintenant dans une seule
// fonction, la même que celle de la page d'accueil, qui accepte aussi la
// signature du titre.
let reglesJT = reglesDuQuotidien(null);
try {
  const accueil = JSON.parse(await fs.readFile(path.join(ROOT, 'data', 'accueil.json'), 'utf8'));
  reglesJT = reglesDuQuotidien(accueil);
} catch {
  // Fichier absent ou illisible : on ne filtre rien plutôt que de risquer
  // une lettre vide. Une lettre trop pleine se lit ; une lettre vide, non.
}
const estQuotidien = (v) => estLeRendezVousQuotidien(v, reglesJT);

const parPeriode = toutes
  .filter((v) => maintenant - date(v) < jours * 86400000)
  .filter(publieeRecemment)
  .sort((a, b) => date(b) - date(a));

// LA RUBRIQUE DU FLASH INFO (NL-01, 8 décembre).
//
// La consigne du 11 septembre tient toujours : UNE seule édition citée, jamais
// plusieurs. Ce qui change, c'est sa place.
//
// Le Flash paraît trois fois par jour. La lettre prend la vidéo la plus
// récente comme une : c'était donc presque toujours une édition du Flash, et
// le SUJET DE L'E-MAIL portait son titre. Les émissions de la semaine — celles
// qu'un abonné n'a pas vues passer, et la raison d'être de cette lettre —
// arrivaient derrière.
//
// Le Flash sort donc de la liste principale et reçoit son bloc, comme il a sa
// rubrique et son bandeau sur le site. La une revient aux émissions.
//
// ÉTEINTE PAR DÉFAUT, ET CE N'EST PAS DE LA TIMIDITÉ.
//
// NL-03 exige « un aperçu avant le premier envoi modifié ». Or ce script part
// TOUT SEUL le vendredi à 7h23 UTC, et sur ce déclenchement `envoyer` vaut
// « oui ». Livrer la rubrique active, c'est donc l'envoyer vendredi à treize
// abonnés sans que personne l'ait regardée. La décision de l'avoir est prise
// (NL-01) ; celle de la laisser partir ne l'est pas.
//
// TROIS FAÇONS DE L'ALLUMER, de la plus légère à la plus définitive :
//   RUBRIQUE_FLASH=oui                       pour UNE exécution — c'est
//                                            l'aperçu, et ça n'engage rien ;
//   newsletter.hebdomadaire.rubriqueFlash    à true dans site.config.json,
//                                            une fois l'aperçu validé ;
//   et pour l'éteindre de nouveau, la même ligne à false.
const rubriqueFlash = String(process.env.RUBRIQUE_FLASH || '').toLowerCase() === 'oui'
  || hebdo.rubriqueFlash === true;

// LES ÉDITIONS DE LA RUBRIQUE SE LISENT DANS data/flash/, PAS DANS search.json.
//
// Mesure du 10 décembre 2026, sur cette exécution même : la rubrique venait
// d'être allumée, et l'aperçu a répondu « aucune édition cette semaine » alors
// que data/flash/ portait vingt éditions, dont trois du jour. Le Flash n'est
// pas sur YouTube — et quand il y sera, deux éditions sur trois y partiront en
// non répertorié. src/editions.mjs porte le détail et les épreuves.
//
// `flashs` (ci-dessous, lu dans search.json) garde un autre rôle, et un seul :
// ÉCARTER DE LA LISTE DES ÉMISSIONS les reprises du Flash qui s'y trouveraient.
// Ce filtre-là fonctionne, lui : il a été écrit le 18 septembre après que deux
// éditions sans playlist se soient invitées dans la lettre.
const surLeDisque = await EDITIONS.lireEditions(ROOT);
if (!surLeDisque.lisible) {
  console.log(`Lettre : data/flash/ est illisible (${surLeDisque.erreur}) — on ne dira pas `
    + "« aucune édition », on dit qu'on n'a pas pu regarder.");
}
for (const i of surLeDisque.ignorees) {
  console.log(`Lettre : fichier ignoré dans data/flash/ — ${i.nom} : ${i.raison}`);
}
const flashSemaine = EDITIONS.deLaSemaine(surLeDisque.editions, { maintenant: new Date(), jours });

const flashs = parPeriode.filter(estQuotidien);
let recentes;
if (rubriqueFlash) {
  recentes = parPeriode.filter((v) => !estQuotidien(v));
  if (flashs.length) {
    console.log(`Lettre : ${flashs.length} édition(s) du Flash Info sortie(s) de la liste `
      + `principale — elles ont leur rubrique, et une seule y est nommée.`);
  }
} else {
  let quotidienDejaPris = false;
  recentes = parPeriode.filter((v) => {
    if (!estQuotidien(v)) return true;
    if (quotidienDejaPris) return false;
    quotidienDejaPris = true;   // la liste est triée : c'est la plus récente
    return true;
  });
  const ecartees = parPeriode.length - recentes.length;
  if (ecartees) {
    console.log(`Lettre : ${ecartees} édition(s) plus ancienne(s) du rendez-vous quotidien `
      + `écartée(s) — seule la dernière figure dans la lettre.`);
  }
}

if (!recentes.length) {
  // ON DIT LAQUELLE DES DEUX SITUATIONS C'EST. « Aucune vidéo » serait faux
  // s'il y a eu vingt éditions du Flash et pas une émission : la lettre ne
  // part pas, mais la raison n'est pas la même, et la confondre ferait croire
  // à une semaine vide alors que l'antenne a tourné.
  if (rubriqueFlash && flashSemaine.length) {
    console.log(`Lettre : ${flashSemaine.length} édition(s) du Flash Info cette semaine, mais AUCUNE `
      + 'émission. Rien n\'est envoyé : une lettre qui ne porterait que le Flash '
      + 'n\'apporte rien à qui le suit déjà sur le site.');
  } else {
    console.log("Lettre : aucune vidéo depuis la dernière lettre. Rien n'est envoyé.");
  }
  process.exit(0);
}

const [une, ...suite] = recentes;
const autres = suite.slice(0, Number(hebdo.autres ?? 4));
const retenues = new Set([une, ...autres].map((v) => v.i));

// « À revoir » : les plus vues parmi les vidéos plus anciennes que la période,
// et pas trop vieilles non plus — une pépite d'il y a trois ans reste une
// pépite, mais l'actualité d'il y a trois ans ne l'est plus.
const moisRetour = Number(hebdo.moisRetour ?? 18);
const aRevoir = toutes
  .filter((v) => !retenues.has(v.i))
  // Et pas davantage dans « À revoir » : une édition d'actualité vieille de
  // trois semaines n'est pas une pépite à redécouvrir, c'est une nouvelle
  // périmée. Si vous préférez les y garder, retirer cette seule ligne.
  .filter((v) => !estQuotidien(v))
  .filter((v) => publication(v) > 0)
  .filter((v) => maintenant - publication(v) >= jours * 86400000)
  .filter((v) => maintenant - publication(v) < moisRetour * 30.44 * 86400000)
  .sort((a, b) => (b.v || 0) - (a.v || 0))
  .slice(0, Number(hebdo.aRevoir ?? 2));

// --- La lettre ---------------------------------------------------------------

// Introduction : ecrite par le contenu lui-meme plutot que figee dans la
// configuration. Une phrase fixe vieillit ; un decompte reste juste chaque
// semaine, et dit a l'abonne, en une ligne, ce qu'il va trouver.
const nb = 1 + autres.length;
const introAuto = `${nb === 1 ? 'Une nouvelle vidéo' : `${nb} nouvelles vidéos`} cette semaine sur `
  + `${config.siteName}${aRevoir.length ? `, et ${aRevoir.length === 1 ? 'une' : aRevoir.length} à revoir` : ''}.`;
const intro = hebdo.intro || introAuto;

const dateLettre = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Asia/Jerusalem', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
}).format(new Date());

const sujet = (hebdo.sujet || '{titre}')
  .replace(/\{titre\}/g, une.t || '')
  .replace(/\{emission\}/g, une.c || config.siteName)
  .replace(/\{site\}/g, config.siteName);

// L'ADRESSE DE LA RUBRIQUE : /flash-info/, ET PAS /flash/.
//
// Ce n'est pas un choix de style. build.mjs porte la mesure du 4 décembre :
// « /flash/index.html rendait 200 avec le bon contenu, tandis que /flash/ et
// /flash echouaient ». /flash-info/ est l'adresse de référence depuis ce
// jour-là ; /flash/ n'est gardée que pour les liens déjà partagés. Mettre la
// seconde dans une lettre serait envoyer treize personnes sur une page qui
// peut ne pas répondre.
const flash = rubriqueFlash
  ? EDITIONS.rubriqueDeLaLettre({
    editions: surLeDisque.editions,
    maintenant: new Date(),
    jours,
    lien: `${String(config.siteUrl || '').replace(/\/$/, '')}/flash-info/`,
  })
  : null;

const contenu = R.lettreHebdo(config, {
  une, autres, aRevoir, flash, intro, date: dateLettre,
});

console.log('--- Lettre hebdomadaire ------------------------------------------');
console.log(`Sujet   : ${sujet}`);
console.log(`Intro   : ${intro}`);
console.log(`En tête : ${une.t}`);
autres.forEach((v) => console.log(`Aussi   : ${v.t}`));
if (flash) {
  console.log(`Flash   : ${flash.combien} édition(s) cette semaine, une seule nommée :`);
  console.log(`          ${R.titreEdition(flash.derniere)}`);
  (flash.derniere.titres || []).filter(Boolean).slice(0, 4)
    .forEach((t) => console.log(`            · ${t}`));
  console.log(`          lien de la rubrique : ${flash.lien}#e-${flash.derniere.slug}`);
} else if (rubriqueFlash) {
  // ON DIT POURQUOI IL N'Y A RIEN. « Aucune édition » et « je n'ai pas pu
  // regarder » sont deux choses, et c'est la confusion des deux qui a laissé
  // passer une rubrique vide le 10 décembre.
  if (!surLeDisque.lisible) {
    console.log('Flash   : data/flash/ illisible — pas de rubrique, et on ne sait pas ce '
      + "qu'il y avait.");
  } else if (!surLeDisque.editions.length) {
    console.log('Flash   : aucune édition déposée dans data/flash/ — pas de rubrique.');
  } else {
    console.log(`Flash   : ${surLeDisque.editions.length} édition(s) sur le disque, mais aucune `
      + `dans les ${jours} derniers jours (ou sans vidéo) — pas de rubrique dans la lettre.`);
  }
} else {
  console.log('Flash   : rubrique désactivée (newsletter.hebdomadaire.rubriqueFlash = false).');
}
aRevoir.forEach((v) => console.log(`À revoir: ${v.t} (${v.v} vues)`));
console.log('------------------------------------------------------------------');

if (!envoyer) {
  console.log("Aperçu seulement : rien n'a été créé. Relancer avec ENVOYER=brouillon pour "
    + "déposer la lettre chez Kit et en voir la mise en page, ou ENVOYER=oui pour l'envoyer.");
  process.exit(0);
}

const apiKey = process.env.KIT_API_KEY;
if (!apiKey) { console.error('ECHEC : KIT_API_KEY absente.'); process.exit(1); }

// --- La lettre de la semaine est-elle deja partie ? --------------------------
//
// La seule memoire qui ne mente pas est celle de Kit. Un controle d'heure
// decide de ce qu'on CROIT devoir faire ; cette question-ci porte sur ce qui a
// REELLEMENT ete fait. Elle rend le doublon impossible quel que soit le nombre
// de declenchements — les deux crons, une relance manuelle, un « Run workflow »
// de trop.
//
// Trois reponses, jamais deux : oui, non, et « je ne sais pas ». Ne pas savoir
// vaut refus d'envoyer : une lettre en double part chez tous les abonnes et ne
// se rattrape pas.
const enTete = { Accept: 'application/json', 'X-Kit-Api-Key': apiKey };
let dejaEnvoyee = null;
try {
  const r = await fetch('https://api.kit.com/v4/broadcasts?per_page=25', { headers: enTete });
  if (r.ok) {
    const data = await r.json().catch(() => null);
    const liste = Array.isArray(data?.broadcasts) ? data.broadcasts : null;
    if (liste) {
      const jour = (x) => {
        const d = x ? new Date(x) : null;
        return d && !Number.isNaN(+d)
          ? new Intl.DateTimeFormat('fr-CA', { timeZone: 'Asia/Jerusalem' }).format(d) : '';
      };
      const aujourdhui = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
      dejaEnvoyee = liste.some((b) => {
        const memeSujet = String(b?.subject || '').trim() === sujet.trim();
        const memeJour = jour(b?.send_at) === aujourdhui || jour(b?.created_at) === aujourdhui;
        return memeSujet || memeJour;
      });
    }
  }
} catch { /* reseau : on reste a null, c'est-a-dire « je ne sais pas » */ }

if (dejaEnvoyee === true) {
  console.log('Lettre : une lettre portant ce sujet, ou datee d\'aujourd\'hui, existe deja '
    + "chez Kit. Rien n'a ete cree — c'est le second declenchement de la journee.");
  process.exit(0);
}
if (dejaEnvoyee === null) {
  console.error("ECHEC : impossible de relire les lettres recentes chez Kit. Rien n'est "
    + 'envoye : une lettre en double part chez tous les abonnes et ne se rattrape pas.');
  process.exit(1);
}

const envoi = await fetch('https://api.kit.com/v4/broadcasts', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Kit-Api-Key': apiKey,
  },
  body: JSON.stringify({
    subject: sujet,
    // Le texte d'apercu ne doit pas repeter l'objet : c'est la seule ligne
    // supplementaire visible dans la boite de reception, et elle decide de
    // l'ouverture autant que l'objet lui-meme.
    preview_text: intro,
    description: `Lettre hebdomadaire — ${une.t}`,
    content: contenu,
    public: false,
    published_at: null,
    // Un brouillon n'a pas de date : Kit le garde tel quel, et c'est Michael
    // qui déclenche l'envoi depuis son tableau de bord, après avoir vu la
    // mise en page réelle.
    send_at: brouillon ? null : new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    subscriber_filter: null,
  }),
});

const corps = await envoi.text();
if (!envoi.ok) {
  console.error(`ECHEC : Kit a refusé la lettre — HTTP ${envoi.status} ${corps.slice(0, 400)}`);
  process.exit(1);
}
console.log(brouillon
  ? 'SUCCES : brouillon déposé chez Kit. À relire et à envoyer depuis https://app.kit.com/broadcasts'
  : 'SUCCES : lettre programmée, envoi dans cinq minutes.');
