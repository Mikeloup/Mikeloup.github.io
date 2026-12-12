/**
 * LE QUATRIEME VOLET DU TABLEAU DE BORD TANDEM 360 (ordre de mission, § 12).
 *
 * Les rapports quotidiens de Tandem 360 sont des pages autonomes deposees
 * dans assets/360/<dossier>/ par la machine de Michael. Ce volet-ci est
 * ecrit par la construction du site, dans le MEME dossier et avec la meme
 * tenue visuelle, et se recalcule a chaque reconstruction.
 *
 * POURQUOI IL EST SEPARE DES RAPPORTS QUOTIDIENS. Ceux-la sont ecrits par un
 * script Python sur le Mac, qui ne vit pas dans ce depot : y ajouter une
 * section demanderait de modifier une machine depuis une autre. Le volet est
 * donc une page a lui, dans le meme dossier -- et un fichier JSON l'accompagne
 * pour que le script du Mac puisse un jour y puiser ses chiffres en une ligne,
 * sans jamais recalculer quoi que ce soit.
 *
 * LE NOM DU DOSSIER N'EST PAS ECRIT ICI. Il est lu sur le disque. Ce depot
 * est public : une adresse secrete ecrite dans le code ne serait plus
 * secrete. Elle ne l'est deja pas beaucoup -- une URL difficile a deviner
 * n'est pas une authentification (STAT-06) -- mais inutile d'aggraver.
 *
 * AUCUN CHIFFRE N'EST INVENTE. Ce qui n'a pas ete mesure se dit « inconnu »,
 * jamais zero (R-11), et les journaux absents se disent absents.
 */

const ech = (s = '') => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const STYLE = `
:root{
  --brand:#180058; --rouge:#c8102e; --accent:#2b5fd9; --bg:#fbfaf7;
  --line:#e4dfd3; --text:#15123a; --muted:#6a6455; --radius:3px;
  --carte:#ffffff; --bon:#1a7f45; --zebre:#faf8f4;
}
@media (prefers-color-scheme: dark){
  :root{
    --bg:#131019; --text:#eceaf4; --muted:#a39d91; --line:#2e2a3a;
    --carte:#1b1826; --accent:#8aa6f0; --rouge:#ff6b7f; --bon:#5fd18d;
    --brand:#cfc8ff; --zebre:#201c2c;
  }
}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);
  font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,
  "Helvetica Neue",Arial,sans-serif;-webkit-text-size-adjust:100%}
.enveloppe{max-width:1000px;margin:0 auto;padding:28px 16px 64px}
header{border-bottom:3px solid var(--rouge);padding-bottom:14px;margin-bottom:8px}
h1{font-size:26px;margin:0 0 2px;color:var(--brand);letter-spacing:-.01em}
.produit{color:var(--muted);font-size:13px;margin:0}
h2{font-size:13px;letter-spacing:.09em;text-transform:uppercase;
  color:var(--muted);margin:34px 0 10px;font-weight:600}
.petit{font-size:12.5px;color:var(--muted)}
table{width:100%;border-collapse:collapse;margin:0 0 6px}
th,td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--line);
  font-size:14.5px;vertical-align:top}
th{color:var(--muted);font-weight:600;font-size:12.5px;
  text-transform:uppercase;letter-spacing:.05em}
tbody tr:nth-child(even){background:var(--zebre)}
td.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.cartes{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));
  gap:10px;margin:0 0 6px}
.carte{background:var(--carte);border:1px solid var(--line);
  border-radius:var(--radius);padding:12px 14px}
.carte b{display:block;font-size:26px;line-height:1.1;color:var(--brand);
  font-variant-numeric:tabular-nums}
.carte span{display:block;font-size:12.5px;color:var(--muted);margin-top:3px}
.inconnu{color:var(--muted);font-style:italic}
.alerte{border-left:3px solid var(--rouge);padding-left:12px;margin:12px 0}
.bon{color:var(--bon)}
code{font-size:12.5px;background:var(--zebre);padding:1px 4px;border-radius:2px}
`;

/** « 12 décembre 2026 » à partir d'une date. */
function enClair(d) {
  return d.toLocaleDateString('fr-FR',
    { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

/**
 * Le volet, en HTML autonome.
 *
 * @param {object} faits  ce que donne ray.dossier()
 * @param {object} indic  ce que donne ray.indicateurs()
 * @param {object} journaux  { veille, archivage, bilans } : tableaux de
 *        lignes deja lues, ou null quand le journal n'a pas pu etre lu --
 *        et null ne devient JAMAIS zero.
 */
export function panneauRayonnement({ faits, indic, journaux = {}, references = [], quand = new Date() }) {
  const n = (x) => String(x);
  const carte = (valeur, mot) => `<div class="carte"><b>${ech(n(valeur))}</b><span>${mot}</span></div>`;

  // L'ARCHIVAGE. Une reference est archivee quand son champ porte une
  // adresse ; « non » n'est pas une adresse.
  const publiees = references.filter((r) => r && r.publier !== false);
  const archivees = references.filter(
    (r) => typeof r?.archive === 'string' && /^https?:\/\//.test(r.archive)).length;

  // LA VEILLE. Les sept derniers jours ou elle a parle.
  const veille = Array.isArray(journaux.veille) ? journaux.veille : null;
  let cadence;
  if (journaux.veille === 'absent') {
    cadence = '<p class="inconnu">Le journal de veille n’existe pas encore : '
      + 'la chaîne n’a jamais écrit. Premier passage prévu à 8 h, heure d’Israël.</p>';
  } else if (!veille) {
    cadence = '<p class="inconnu">Journal de veille illisible — cadence inconnue. '
      + 'Ce n’est pas « elle n’a pas tourné ».</p>';
  } else if (!veille.length) {
    cadence = '<p class="inconnu">La veille n’a encore jamais écrit : elle n’a pas '
      + 'encore tourné. Premier passage prévu à 8 h, heure d’Israël.</p>';
  } else {
    const parJour = new Map();
    for (const l of veille) {
      const j = String(l.quand || '').slice(0, 10);
      if (j) parJour.set(j, (parJour.get(j) || 0) + 1);
    }
    const jours = [...parJour.keys()].sort().reverse().slice(0, 7);
    const derniere = veille[veille.length - 1];
    cadence = `<table><thead><tr><th>Jour</th><th class="n">Passages</th></tr></thead><tbody>`
      + jours.map((j) => `<tr><td>${ech(j)}</td><td class="n">${parJour.get(j)}</td></tr>`).join('')
      + '</tbody></table>'
      + `<p class="petit">Dernier passage : ${ech(String(derniere.quand || '').slice(0, 16))} — `
      + `état « ${ech(derniere.etat || '?')} », ${ech(n(derniere.nouvelles ?? '?'))} nouvelle(s) piste(s).</p>`;
  }

  const archivage = Array.isArray(journaux.archivage) ? journaux.archivage : null;
  const dernierArch = archivage && archivage.length ? archivage[archivage.length - 1] : null;
  const archivageAbsent = journaux.archivage === 'absent';

  const bilans = Array.isArray(journaux.bilans) ? journaux.bilans : null;
  const dernierBilan = bilans && bilans.length ? bilans[bilans.length - 1] : null;
  const bilansAbsent = journaux.bilans === 'absent';

  const parAnnee = Object.entries(indic.parAnnee || {}).sort((a, b) => b[0].localeCompare(a[0]));

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer">
<title>Tandem 360 — Rayonnement médiatique</title>
<style>${STYLE}</style>
</head>
<body>
<div class="enveloppe">
<header>
  <h1>Tandem&nbsp;360 — <span style="font-weight:400">rayonnement médiatique</span></h1>
  <p class="produit">Recalculé à chaque reconstruction du site — ${ech(enClair(quand))}.
    Les chiffres sortent du registre, jamais d’une saisie.</p>
</header>

<h2>Ce que d’autres médias font de nos émissions</h2>
<div class="cartes">
  ${carte(indic.citations_independantes, 'citations journalistiques indépendantes')}
  ${carte(indic.reprises, 'reprises d’émissions')}
  ${carte(indic.references_institutionnelles, 'références institutionnelles')}
  ${carte(faits.total, 'publications au total')}
  ${carte(faits.nombre_medias, 'médias différents')}
  ${carte(faits.pays.length, 'pays')}
</div>
<p class="petit">Les catégories « annuaire » (${ech(n(indic.exclus_annuaires))}) et
  « non vérifiée » (${ech(n(indic.exclus_non_verifiees))}) sont retirées de tous
  ces chiffres. Elles ne sont pas du rayonnement.</p>

<h2>Par année de parution</h2>
<table><thead><tr><th>Année</th><th class="n">Publications</th></tr></thead><tbody>
${parAnnee.map(([a, c]) => `<tr><td>${ech(a)}</td><td class="n">${ech(n(c))}</td></tr>`).join('\n')}
</tbody></table>

<h2>Ce qui attend une relecture humaine</h2>
<p>${ech(n(indic.en_attente_validation))} piste(s) en attente de vérification.
  Elles n’apparaissent sur aucune page publique et ne comptent dans aucun chiffre
  tant qu’un humain ne les a pas lues à la source.</p>

<h2>Archivage des références</h2>
<div class="cartes">
  ${carte(archivees, archivees > 1 ? 'références avec une copie' : 'référence avec une copie')}
  ${carte(Math.max(0, faits.total - archivees), 'encore sans copie')}
</div>
${dernierArch
    ? `<p class="petit">Dernier passage : ${ech(String(dernierArch.quand || '').slice(0, 16))} — `
      + `${ech(n(dernierArch.archivees ?? '?'))} copie(s), `
      + `${ech(n(dernierArch.restantes ?? '?'))} restante(s).</p>`
    : `<p class="inconnu">${archivageAbsent
      ? 'Le journal d’archivage n’existe pas encore : la chaîne n’a jamais tourné.'
      : 'Aucun passage d’archivage enregistré pour l’instant.'}</p>`}

<h2>La veille quotidienne</h2>
${cadence}

<h2>Le bilan mensuel</h2>
${dernierBilan
    ? `<p>Dernier bilan : <strong>${ech(dernierBilan.mois || '?')}</strong>, `
      + `${ech(n(dernierBilan.ajoutees ?? '?'))} référence(s) ajoutée(s), `
      + `déposé le ${ech(String(dernierBilan.quand || '').slice(0, 10))}.</p>`
    : `<p class="inconnu">${bilansAbsent
      ? 'Le journal des bilans n’existe pas encore : aucun bilan n’a été déposé.'
      : 'Aucun bilan mensuel déposé pour l’instant.'} Le premier est prévu le premier lundi du mois.</p>`}

<h2>Ce qui n’est pas mesuré</h2>
<div class="alerte">
  <p>Liens entrants vers tandemtv.net :
    <strong>${ech(n(indic.liens_entrants.oui))}</strong> oui,
    <strong>${ech(n(indic.liens_entrants.non))}</strong> non,
    <strong class="inconnu">${ech(n(indic.liens_entrants.inconnus))} inconnus</strong>.
    Un inconnu n’est pas un zéro.</p>
  <p>L’audience apportée par ces reprises n’est pas mesurée, et le lien vers
    l’émission concernée est vide sur la plupart des références.</p>
</div>

<p class="petit">Page privée, <code>noindex</code> — mais une adresse difficile à
  deviner n’est pas une authentification. Ne la diffusez pas.
  La version publique : <a href="/dans-les-medias/">tandemtv.net/dans-les-medias/</a></p>
</div>
</body>
</html>
`;
}
