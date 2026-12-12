/**
 * EPREUVES DU PILIER RAYONNEMENT.
 *
 * Ce qu'elles protegent, et pourquoi chacune existe :
 *
 *  - un annuaire de podcast ne doit JAMAIS pouvoir compter comme une citation
 *    de presse. C'est la faute la plus facile a commettre et la plus difficile
 *    a rattraper, parce qu'un chiffre flatteur ne declenche aucune alarme ;
 *  - une mention non verifiee ne doit jamais atteindre le site. La page
 *    publique est lue par les medias qu'elle cite : une erreur y est publique ;
 *  - une donnee non mesuree doit se dire « inconnue » et non « zero » (R-11) ;
 *  - ce depot est PUBLIC : une note interne qui s'y glisse est une fuite.
 *
 * Executer : node tools/essai-rayonnement.mjs
 */
import fs from 'node:fs/promises';
import * as ray from '../src/rayonnement.mjs';

let faites = 0;
let ratees = 0;

function veut(nom, reel, attendu) {
  faites += 1;
  const a = JSON.stringify(reel);
  const b = JSON.stringify(attendu);
  if (a === b) return;
  ratees += 1;
  console.log(`  RATEE  ${nom}\n         attendu ${b}\n         obtenu  ${a}`);
}

function vrai(nom, condition) { veut(nom, !!condition, true); }

const base = {
  id: 'x', media: 'M', titre: 'T', url: 'https://exemple.test/a',
  categorie: 'A', statut_verification: ray.VERIFIE, date_verification: '2026-12-12',
};

// ---------------------------------------------------------------- publication
vrai('une citation A verifiee avec URL est publiable', ray.estPubliable(base));

veut('un ANNUAIRE (F) n’est jamais publiable, meme verifie',
  ray.estPubliable({ ...base, categorie: 'F' }), false);

veut('une NON VERIFIEE (G) n’est jamais publiable, meme avec une URL',
  ray.estPubliable({ ...base, categorie: 'G' }), false);

veut('une categorie valide mais un statut non verifie ne publie pas',
  ray.estPubliable({ ...base, statut_verification: 'partiellement-verifie' }), false);

veut('une entree INFIRMEE ne publie pas',
  ray.estPubliable({ ...base, statut_verification: 'infirme' }), false);

veut('une entree verifiee SANS URL ne publie pas -- on ne publie pas un lien '
  + 'qui n’existe pas', ray.estPubliable({ ...base, url: '' }), false);

veut('une entree vide ne publie pas', ray.estPubliable(null), false);

// ------------------------------------------------------------------ indicateurs
{
  const refs = [
    { ...base, id: 'a1', categorie: 'A', groupe_doublon: 'g1', domaine: 'un.test' },
    { ...base, id: 'f1', categorie: 'F', groupe_doublon: 'g2', domaine: 'annuaire.test' },
    { ...base, id: 'g1', categorie: 'G', groupe_doublon: 'g3', domaine: 'piste.test' },
  ];
  const i = ray.indicateurs(refs);
  veut('UN ANNUAIRE ET UNE PISTE NE GONFLENT PAS LE TOTAL : 3 entrees, '
    + '1 seule compte', i.rayonnement_total, 1);
  veut('les annuaires exclus sont comptes a part, pour que le retrait se voie',
    i.exclus_annuaires, 1);
  veut('les non verifiees exclues sont comptees a part',
    i.exclus_non_verifiees, 1);
  veut('les domaines distincts ignorent aussi F et G', i.domaines_distincts, 1);
  veut('une seule citation independante', i.citations_independantes, 1);
}

// --------------------------------------------------------------------- doublons
{
  const refs = [
    { ...base, id: 'vo', date_publication: '2025-03-01', groupe_doublon: 'enquete' },
    { ...base, id: 'traduction', date_publication: '2025-03-04', groupe_doublon: 'enquete' },
  ];
  const u = ray.dedoublonner(refs);
  veut('deux publications d’une meme enquete ne font qu’une reference',
    u.length, 1);
  veut('le representant retenu est l’ORIGINAL, pas sa traduction',
    u[0].id, 'vo');
  veut('le nombre de doublons absorbes est conserve', u[0].doublons, 1);
  veut('une enquete publiee deux fois compte UNE fois dans les indicateurs',
    ray.indicateurs(refs).rayonnement_total, 1);
}

{
  const refs = [
    { ...base, id: 'seule-1', groupe_doublon: '' },
    { ...base, id: 'seule-2', groupe_doublon: '' },
  ];
  veut('SANS groupe declare, deux entrees restent DEUX : on ne fusionne '
    + 'jamais par defaut', ray.dedoublonner(refs).length, 2);
}

// ------------------------------------------------------- inconnu n’est pas zero
{
  const i = ray.indicateurs([
    { ...base, id: 'l1', groupe_doublon: 'l1' },
    { ...base, id: 'l2', groupe_doublon: 'l2', lien_entrant_site: 'oui' },
    { ...base, id: 'l3', groupe_doublon: 'l3', lien_entrant_site: 'non' },
  ]);
  veut('un lien entrant non mesure se compte comme INCONNU',
    i.liens_entrants, { oui: 1, non: 1, inconnus: 1 });
}

// --------------------------------------------------------------- la validation
veut('une entree sans titre est signalee',
  ray.valider({ ...base, titre: '' }).some((m) => m.includes('titre')), true);

veut('une categorie inventee est signalee',
  ray.valider({ ...base, categorie: 'Z' }).some((m) => m.includes('catégorie inconnue')), true);

veut('« verifie » SANS date de verification est signale -- sinon le mot '
  + 'remplace le travail (R-03)',
  ray.valider({ ...base, date_verification: '' })
    .some((m) => m.includes('sans date')), true);

veut('un champ publier qui CONTREDIT le calcul est signale (R-16)',
  ray.valider({ ...base, publier: false }).some((m) => m.includes('contredit')), true);

veut('UNE NOTE INTERNE DANS LE DEPOT PUBLIC EST SIGNALEE COMME UNE FUITE',
  ray.valider({ ...base, note_interne: 'ne pas dire a X' })
    .some((m) => m.includes('PUBLIC')), true);

veut('une entree correcte ne declenche rien', ray.valider(base), []);

// ------------------------------------------------- le registre reel du depot
{
  const brut = JSON.parse(
    await fs.readFile(new URL('../data/rayonnement/registre.json', import.meta.url), 'utf8'),
  );
  const refs = brut.references;
  vrai('le registre reel porte au moins une reference', refs.length > 0);

  const defauts = refs.flatMap((r) => ray.valider(r).map((m) => `${r.id} : ${m}`));
  veut('LE REGISTRE REEL NE PORTE AUCUN DEFAUT', defauts, []);

  const ids = refs.map((r) => r.id);
  veut('aucun identifiant en double dans le registre reel',
    ids.length - new Set(ids).size, 0);

  // Les deux entrees les plus sensibles du registre, nommement.
  const blast = refs.find((r) => r.id === 'blast-2026-12-11-lisnard');
  vrai('l’article de Blast est bien au registre', !!blast);
  // CE GARDE-FOU A SERVI, ET C'EST POUR CELA QU'IL CHANGE AUJOURD'HUI.
  //
  // Du matin au midi du 12 decembre, cette epreuve exigeait que l'article de
  // Blast NE SOIT PAS publiable : son existence etait etablie, mais la
  // presence de Tandem TV dans le corps du texte ne l'etait pas -- trois
  // tentatives de lecture n'avaient rendu que le chapeau. L'epreuve a tenu la
  // page propre pendant tout ce temps.
  //
  // L'article a ensuite ete lu en entier, dans un vrai navigateur. La phrase
  // existe. On remplace donc l'interdiction par ce qui doit rester vrai : le
  // passage exact est au registre, et la chaine n'est pas mise en cause.
  vrai('l’article de Blast est desormais publiable, APRES lecture integrale',
    ray.estPubliable(blast));
  vrai('LE PASSAGE EXACT EST AU REGISTRE, et non un resume de memoire',
    /sur la webt[ée]l[ée]\s+Tandem TV/i.test(blast.passage));
  veut('et Tandem TV n’y est pas mise en cause', blast.mise_en_cause, false);
  vrai('l’entree reste marquee sensible : l’enquete est critique',
    blast.sensible === true);

  const onu = refs.find((r) => r.id === 'onu-s-2025-130');
  vrai('le document S/2025/130 est bien au registre', !!onu);
  veut('LE DOCUMENT S/2025/130 N’EST PAS PUBLIABLE', ray.estPubliable(onu), false);
  vrai('le contexte de S/2025/130 dit explicitement que ce n’est PAS une '
    + 'reconnaissance par les Nations unies',
  /n.est pas une reconnaissance/i.test(onu.contexte));

  // Et la verite du jour, inscrite comme une epreuve pour qu'une derive se
  // voie : si un jour ce chiffre passe a 1, c'est que quelqu'un a verifie une
  // citation independante -- ou qu'il a mal classe une reprise.
  const i = ray.indicateurs(refs);
  // LA PREMIERE CITATION INDEPENDANTE, trouvee le 12 decembre 2026 et nommee
  // ici. Ce n'est pas un chiffre decoratif : une reprise mal classee en A
  // ferait monter ce compteur sans qu'aucune enquete nouvelle n'existe. On
  // verrouille donc le chiffre ET l'identite de la citation.
  veut('QUATRE citations journalistiques independantes verifiees',
    i.citations_independantes, 4);
  {
    const a = refs.filter((r) => r.categorie === 'A' && ray.estPubliable(r));
    veut('et ce sont bien L’Orient, les deux enquetes de Blast et la depeche '
      + 'de SIWEL',
      a.map((r) => r.id).sort(),
      ['blast-2025-08-02-paul-amar', 'blast-2026-12-11-lisnard',
        'orient-today-2024-02-27-tsav9', 'siwel-2026-11-mehenni']);
    // UNE CITATION N'EST PAS FORCEMENT CRITIQUE, et l'epreuve a failli le faire
    // croire. Les trois premieres l'etaient -- Blast deux fois, L'Orient --
    // d'ou la regle trop large. La depeche de SIWEL, elle, est factuelle.
    // Ce qui doit rester vrai, c'est que CHAQUE entree porte un jugement
    // explicite sur sa sensibilite, pas qu'elles soient toutes sensibles.
    vrai('chaque citation porte un verdict explicite de sensibilite',
      a.every((r) => typeof r.sensible === 'boolean'));
    vrai('les trois enquetes critiques sont bien marquees sensibles',
      a.filter((r) => /blast|orient/.test(r.id)).every((r) => r.sensible === true));
    vrai('MAIS AUCUNE NE MET TANDEM TV EN CAUSE, et le registre le dit',
      a.every((r) => r.mise_en_cause === false));
    vrai('et chacune dit en toutes lettres que la chaine est citee comme source',
      a.every((r) => /cit[ée]e comme source|n.est pas mise en cause/i.test(r.contexte)));
  }
  {
    // Les deux publications d'une meme enquete -- francaise et anglaise --
    // portent le meme groupe : elles ne comptent QUE POUR UNE. C'est le cas
    // reel que l'ordre de mission nommait, et il est desormais dans le
    // registre, pas seulement dans les epreuves.
    // DEUX MEDIAS DIFFERENTS SUR UN MEME SUJET NE SONT PAS DES DOUBLONS.
    // Kabyle.com et SIWEL ont tous deux couvert l'entretien de Ferhat Mehenni.
    // Les avoir groupes, un instant, faisait disparaitre la depeche de SIWEL
    // -- et avec elle une citation independante. Le groupe ne reunit que les
    // publications d'un MEME article.
    const mehenni = refs.filter((r) => /mehenni/.test(r.id) && ray.estPubliable(r));
    veut('Kabyle.com et SIWEL comptent pour DEUX', mehenni.length, 2);
    veut('et ne partagent aucun groupe de doublon',
      new Set(mehenni.map((r) => r.groupe_doublon)).size, 2);
  }
  {
    const g = refs.filter((r) => r.groupe_doublon === 'orient-tsav9');
    veut('l’enquete de L’Orient existe en deux publications', g.length, 2);
    veut('et ne compte que pour UNE dans les indicateurs',
      ray.dedoublonner(g.filter(ray.estPubliable)).length, 1);
  }
  vrai('les reprises restent la masse du rayonnement', i.reprises > 0);
}


// ============================================================== LA VEILLE ===

veut('« Tandem TV » est reconnu',
  ray.semblePertinent({ titre: 'Entretien sur Tandem TV' }), true);
veut('« tandemtv.net » est reconnu dans une URL',
  ray.semblePertinent({ titre: 'x', url: 'https://m.test/a?s=tandemtv.net' }), true);
veut('le nom en hebreu est reconnu',
  ray.semblePertinent({ titre: 'ראיון ב טנדם' }), true);
veut('« tandem » SEUL ne suffit pas -- sinon les tandems de velo entrent',
  ray.semblePertinent({ titre: 'Le tandem de la droite se dessine' }), false);
veut('LA SERIE POLICIERE « Tandem » EST ECARTEE : c’est l’homonyme qui '
  + 'remplit les resultats',
ray.semblePertinent({ titre: 'Tandem TV, serie policiere', url: 'https://www.imdb.com/x' }), false);
veut('une fiche marchande est ecartee',
  ray.semblePertinent({ titre: 'Tandem TV', url: 'https://www.amazon.in/Tandem-TV/dp/B0' }), false);

veut('les parametres de campagne ne creent pas un doublon',
  ray.urlNormalisee('https://M.test/Article/?utm_source=x&fbclid=y#bas'),
  'https://m.test/article');
veut('deux URL identiques a la casse pres se valent',
  ray.urlNormalisee('https://m.test/A/') === ray.urlNormalisee('https://M.test/a'), true);

veut('le domaine est lu sans le www', ray.domaineDe('https://www.Blast-Info.fr/a'), 'blast-info.fr');
veut('une URL illisible rend un domaine vide, pas une exception', ray.domaineDe('pas une url'), '');

{
  const refs = [{ ...base, url: 'https://m.test/article' }];
  vrai('UN ARTICLE DEJA AU REGISTRE EST RECONNU MALGRE SES PARAMETRES',
    ray.dejaConnu({ url: 'https://m.test/article?utm_campaign=z' }, refs));
  veut('un article inconnu n’est pas dit connu',
    ray.dejaConnu({ url: 'https://m.test/autre' }, refs), false);
}

{
  const c = ray.candidatVersEntree(
    { titre: 'Tandem TV citee', url: 'https://m.test/a', source: 'Flux X' },
    { aujourdhui: new Date('2026-12-12T09:00:00Z') },
  );
  veut('UNE TROUVAILLE AUTOMATIQUE ARRIVE TOUJOURS EN CATEGORIE G',
    c.categorie, 'G');
  veut('elle n’est jamais marquee verifiee', c.statut_verification, 'non-verifie');
  veut('elle n’est JAMAIS publiable : une machine n’a pas lu l’article',
    ray.estPubliable(c), false);
  veut('la mise en cause reste inconnue, et non « non »', c.mise_en_cause, 'inconnu');
  veut('elle ne porte aucune note interne dans un depot public', c.note_interne, '');
  veut('une trouvaille automatique passe la validation sans defaut',
    ray.valider(c), []);
}

{
  const xml = `<?xml version="1.0"?><rss><channel>
    <item><title><![CDATA[Goldin sur Tandem TV]]></title>
      <link>https://tj.test/a</link><pubDate>Wed, 10 Dec 2026 08:00:00 +0000</pubDate>
      <description>&lt;p&gt;Un entretien&lt;/p&gt;</description></item>
    <item><title>Le tandem de la droite</title><link>https://autre.test/b</link></item>
  </channel></rss>`;
  const lus = ray.lireFlux(xml, { source: 'test' });
  veut('le lecteur de flux lit les deux entrees', lus.length, 2);
  veut('il sort le CDATA sans ses balises', lus[0].titre, 'Goldin sur Tandem TV');
  veut('il nettoie le HTML echappe du resume', lus[0].resume, 'Un entretien');

  const t = ray.trier(lus, [], { aujourdhui: new Date('2026-12-12T09:00:00Z') });
  veut('un seul des deux est retenu : l’autre est un homonyme', t.nouveaux.length, 1);
  veut('l’ecarte est compte, pas oublie en silence', t.ecartes, 1);

  // RELANCE : le meme passage, registre deja rempli.
  const t2 = ray.trier(lus, t.nouveaux, { aujourdhui: new Date('2026-12-12T09:00:00Z') });
  veut('RELANCER LA VEILLE NE CREE AUCUN DOUBLON', t2.nouveaux.length, 0);
  veut('et le deja-connu est compte comme tel', t2.deja_connus, 1);

  // Deux flux rapportant le meme article dans le MEME passage.
  const t3 = ray.trier([lus[0], { ...lus[0], url: 'https://tj.test/a?utm_source=x' }], [],
    { aujourdhui: new Date('2026-12-12T09:00:00Z') });
  veut('deux flux qui rapportent le meme article ne font qu’une piste',
    t3.nouveaux.length, 1);
}

veut('un flux vide ne fait pas lever le lecteur', ray.lireFlux('').length, 0);
veut('un flux abime ne fait pas lever le lecteur',
  ray.lireFlux('<rss><channel><item><title>cassé').length, 0);


// ------------------------------------------------- dossier partenaires (S14)
// Ce que ces epreuves protegent : la page /sponsoring/ est une page de VENTE.
// Un chiffre flatteur y a toutes les chances de survivre a la relecture, et
// aucune de declencher une alarme. Elles verrouillent donc ce qui ne doit
// jamais y entrer.
{
  const annuaire = {
    ...base, id: 'ann', media: 'Annuaire', categorie: 'F',
    url: 'https://annuaire.test/x', domaine: 'annuaire.test',
  };
  const piste = {
    ...base, id: 'pis', media: 'Piste', categorie: 'G',
    statut_verification: 'non-verifie', url: 'https://piste.test/x',
    domaine: 'piste.test',
  };
  const citation = {
    ...base, id: 'cit', media: 'Un Journal', categorie: 'A',
    url: 'https://journal.test/a', domaine: 'journal.test', pays: 'FR',
    date_publication: '2024-03-02', titre: 'Une enquête',
  };
  const reprise = {
    ...base, id: 'rep', media: 'Une Revue', categorie: 'B',
    url: 'https://revue.test/a', domaine: 'revue.test', pays: 'IL',
    date_publication: '2026-01-05', titre: 'Un entretien repris',
  };

  const d = ray.dossier([annuaire, piste, citation, reprise]);
  veut('LE DOSSIER NE COMPTE QUE LES MEDIAS PUBLIABLES', d.total, 2);
  veut('un annuaire n’entre pas dans le dossier partenaires',
    d.medias.some((m) => m.media === 'Annuaire'), false);
  veut('une piste non verifiee n’entre pas dans le dossier partenaires',
    d.medias.some((m) => m.media === 'Piste'), false);
  veut('les citations journalistiques sont comptees a part', d.citations, 1);
  veut('et elles passent en tete de la vitrine', d.medias[0].media, 'Un Journal');
  veut('les pays sont distincts et tries', d.pays, ['FR', 'IL']);
  veut('la premiere annee est lue, jamais devinee', d.premiere_annee, '2024');

  // Un meme media avec deux articles reste UN media -- sinon le dossier
  // annonce treize medias quand il en a sept.
  const deux = ray.dossier([citation,
    { ...citation, id: 'cit2', url: 'https://journal.test/b', date_publication: '2026-06-01', titre: 'Une suite' }]);
  veut('deux articles d’un meme media font un seul media', deux.nombre_medias, 1);
  veut('et le media porte le compte de ses publications', deux.medias[0].nombre, 2);
  veut('l’exemple montre est le plus RECENT des deux',
    deux.medias[0].exemple.titre, 'Une suite');

  // R-11 : rien a montrer n'est pas zero a montrer.
  const vide = ray.dossier([]);
  veut('un registre vide ne donne pas une annee inventee', vide.premiere_annee, null);
  veut('un registre vide ne donne pas de media', vide.nombre_medias, 0);
}

// Le registre reel, lu par la page annonceurs.
{
  const reel = JSON.parse(await fs.readFile(
    new URL('../data/rayonnement/registre.json', import.meta.url), 'utf8'));
  const d = ray.dossier(reel.references);
  vrai('le registre reel alimente le dossier partenaires', d.total > 0 && d.nombre_medias > 0);
  veut('aucune categorie F ou G n’atteint le dossier',
    d.medias.filter((m) => m.categories.some((c) => c === 'F' || c === 'G')).length, 0);
  vrai('le nombre de citations du dossier est celui des indicateurs',
    d.citations === ray.indicateurs(reel.references).citations_independantes);
}

// LA PAGE ANNONCEURS N’ECRIT AUCUN CHIFFRE A LA MAIN. C'est la seule epreuve
// qui lise le rendu : un chiffre en dur dans le pilier passerait toutes les
// autres.
{
  const rendu = await fs.readFile(
    new URL('../src/render.mjs', import.meta.url), 'utf8');
  const i = rendu.indexOf('function pilierRayonnement');
  vrai('le pilier du rayonnement existe dans la page annonceurs', i > 0);
  const corps = rendu.slice(i, rendu.indexOf('\n}', i));
  veut('le pilier n’ecrit aucun nombre en dur',
    /\b(?!0\b|1\b|4\b)\d{1,}\b/.test(corps.replace(/slice\(0, 4\)/g, '')), false);
  vrai('le pilier renvoie du vide quand le registre est vide',
    /if \(!d \|\| !d\.total/.test(corps));
  vrai('le pilier dit qu’une reprise ne vaut pas approbation',
    corps.includes('ne vaut pas approbation'));
  vrai('le pilier renvoie vers la liste publique',
    corps.includes('/dans-les-medias/'));
  vrai('LA PAGE ANNONCEURS RECOIT LES FAITS, elle ne les recalcule pas',
    rendu.includes('annonceursPage({ config, rayonnement = null })'));
}

// Les acces reclames par la section 5 de l'ordre de mission.
{
  const apropos = await fs.readFile(
    new URL('../content/a-propos.md', import.meta.url), 'utf8');
  vrai('la presentation institutionnelle renvoie a la revue de presse',
    apropos.includes('(/dans-les-medias/)'));
  const rendu = await fs.readFile(
    new URL('../src/render.mjs', import.meta.url), 'utf8');
  const j = rendu.indexOf('export function partenairesMediasPage');
  const page = rendu.slice(j, rendu.indexOf('\n}\n', j));
  vrai('la page des partenaires medias renvoie a la revue de presse',
    page.includes('/dans-les-medias/'));
}

// ------------------------------------------------- bilan mensuel (S13)
{
  veut('le mois precedent de janvier est decembre de l’annee d’avant',
    ray.moisPrecedent(new Date('2027-01-04T09:00:00Z')), '2026-12');
  veut('le mois precedent de mars est fevrier',
    ray.moisPrecedent(new Date('2026-03-02T09:00:00Z')), '2026-02');
  veut('un mois se dit en toutes lettres', ray.moisEnClair('2026-11'), 'novembre 2026');
  veut('un mois illisible ne devient pas un mois invente',
    ray.moisEnClair('n’importe quoi'), 'n’importe quoi');
  veut('un mois 13 n’existe pas et n’est pas invente',
    ray.moisEnClair('2026-13'), '2026-13');

  const vieux = {
    ...base, id: 'v', media: 'Vieux Journal', categorie: 'B',
    url: 'https://vieux.test/a', domaine: 'vieux.test', pays: 'FR',
    date_publication: '2024-05-04', date_decouverte: '2026-11-20',
    titre: 'Un article de 2024',
  };
  const frais = {
    ...base, id: 'f', media: 'Journal Frais', categorie: 'A',
    url: 'https://frais.test/a', domaine: 'frais.test', pays: 'FR',
    date_publication: '2026-11-08', date_decouverte: '2026-11-09',
    titre: 'Un article de novembre',
  };
  const piste = {
    ...base, id: 'p', media: 'Piste', categorie: 'G',
    statut_verification: 'non-verifie', url: 'https://piste.test/a',
    date_decouverte: '2026-11-21', titre: 'Une piste',
  };

  const b = ray.rapportMensuel([vieux, frais, piste], { mois: '2026-11' });
  veut('UN ARTICLE ANCIEN DECOUVERT CE MOIS-CI EST UN AJOUT DU MOIS',
    b.ajoutees.map((r) => r.id), ['f', 'v']);
  veut('mais il n’est pas une PARUTION du mois', b.parues.map((r) => r.id), ['f']);
  veut('une piste non verifiee n’entre dans aucun des deux',
    b.ajoutees.concat(b.parues).some((r) => r.id === 'p'), false);
  vrai('le titre du bilan nomme le mois en clair',
    b.titre.includes('novembre 2026'));
  vrai('le texte distingue les ajouts des parutions',
    b.texte.includes('ajoutées au registre') && b.texte.includes('parue pendant le mois'));

  // UN MOIS VIDE DOIT PRODUIRE UN BILAN, et le dire.
  const vide = ray.rapportMensuel([vieux, frais], { mois: '2026-09' });
  veut('un mois sans rien n’a aucun ajout', vide.ajoutees.length, 0);
  vrai('UN MOIS VIDE PRODUIT QUAND MEME UN TEXTE', vide.texte.length > 100);
  vrai('et il dit en clair qu’il n’y a rien eu',
    vide.texte.includes('Aucune référence nouvelle'));

  // R-11 : la cadence de la veille, inconnue n'est pas zero.
  vrai('sans journal de veille, la cadence est INCONNUE', vide.cadence.connue === false);
  vrai('et le texte le dit au lieu d’afficher zero',
    vide.texte.includes('Cadence inconnue'));

  const journal = [
    { quand: '2026-11-03T06:00:00.000Z', etat: 'rien' },
    { quand: '2026-11-03T06:05:00.000Z', etat: 'rien' },
    { quand: '2026-11-04T06:00:00.000Z', etat: 'echec' },
    { quand: '2026-10-30T06:00:00.000Z', etat: 'rien' },
  ];
  const c = ray.rapportMensuel([frais], { mois: '2026-11', journalVeille: journal });
  veut('deux passages le meme jour font UN jour de cadence', c.cadence.jours, 2);
  veut('novembre compte trente jours', c.cadence.jours_du_mois, 30);
  veut('les passages en echec sont comptes a part', c.cadence.echecs, 1);
  vrai('une cadence tres inferieure au mois declenche un avertissement',
    c.texte.includes('Des jours manquent'));

  // Une liste longue ne se deroule pas entierement, ET LE DIT.
  const beaucoup = Array.from({ length: 40 }, (_, k) => ({
    ...base, id: `m${k}`, media: `Media ${k}`, domaine: `m${k}.test`,
    url: `https://m${k}.test/a`, categorie: 'B',
    date_publication: '2026-11-02', date_decouverte: '2026-11-03',
    titre: `Titre ${k}`,
  }));
  const long = ray.rapportMensuel(beaucoup, { mois: '2026-11' });
  veut('toutes les references sont comptees', long.ajoutees.length, 40);
  const sectionAjouts = long.texte.slice(
    long.texte.indexOf('CE QUI EST ENTRÉ'), long.texte.indexOf('ÉTAT DU REGISTRE'));
  veut('mais la liste affichee est bornee a quinze',
    (sectionAjouts.match(/\n  · /g) || []).length, 15);
  vrai('ET LA TRONCATURE EST ANNONCEE', long.texte.includes('autre(s), non détaillée(s)'));
}

// La chaine du bilan mensuel : ce que le fichier YAML doit contenir.
{
  const yml = await fs.readFile(
    new URL('../.github/workflows/bilan-mensuel-rayonnement.yml', import.meta.url), 'utf8');
  vrai('le bilan tourne les lundis du 1er au 7', /cron: '[0-9]+ [0-9]+ 1-7 \* 1'/.test(yml));
  vrai('il a deux horloges, pour le changement d’heure',
    (yml.match(/cron:/g) || []).length === 2);
  vrai('il peut etre lance a la main sur un mois choisi', yml.includes('workflow_dispatch'));
  vrai('il eprouve le code AVANT de calculer le bilan',
    yml.indexOf('essai-rayonnement.mjs') < yml.indexOf('rapport-mensuel-rayonnement.mjs'));
  vrai('il n’APPELLE pas OneSignal',
    !/onesignal\.com/i.test(yml) && !/ONESIGNAL_/.test(yml));
  vrai('et il dit en commentaire pourquoi', /onesignal/i.test(yml));
  vrai('il depose une issue', yml.includes('gh issue create'));
  vrai('UN BILAN QUI NE PART PAS FAIT ECHOUER LA CHAINE',
    yml.includes("::error::Le bilan mensuel n'a pas pu être déposé"));
  vrai('il reessaie sans etiquette avant d’abandonner',
    (yml.match(/gh issue create/g) || []).length >= 2);
  vrai('il ajoute a l’index AVANT de comparer',
    yml.indexOf('git add -- data/rayonnement/journal-bilans.jsonl')
      < yml.indexOf('git diff --cached --quiet'));
  vrai('il n’utilise jamais git add -A', !yml.includes('git add -A'));
}

// La veille : son alerte ne doit plus pouvoir echouer en silence.
{
  const yml = await fs.readFile(
    new URL('../.github/workflows/veille-rayonnement.yml', import.meta.url), 'utf8');
  vrai('UNE PISTE TROUVEE DONT PERSONNE N’EST PREVENU FAIT ECHOUER LA CHAINE',
    yml.includes("::error::${NB} piste(s) trouvée(s)"));
  vrai('la veille aussi reessaie sans etiquette',
    (yml.match(/gh issue create/g) || []).length >= 2);
}

// ------------------------------------------------- archivage (S11)
{
  // La forme reelle, relevee le 12 decembre 2026 sur l'article de Blast.
  const vraie = '{"url":"www.blast-info.fr/a","archived_snapshots":{"closest":'
    + '{"status":"200","available":true,"url":"http://web.archive.org/web/'
    + '20260421021909/https://www.blast-info.fr/a","timestamp":"20260421021909"}}}';
  const d = ray.lireDisponibilite(vraie);
  veut('une copie existante est reconnue', d.etat, 'archivee');
  vrai('et son adresse est servie en https', d.url.startsWith('https://web.archive.org/'));
  veut('sa date est lisible par un humain', d.quand, '2026-04-21');

  veut('pas de copie se dit « absente »',
    ray.lireDisponibilite('{"archived_snapshots":{}}').etat, 'absente');
  veut('une copie annoncee indisponible n’est pas une copie',
    ray.lireDisponibilite('{"archived_snapshots":{"closest":{"available":false}}}').etat,
    'absente');
  veut('une copie en erreur 404 n’est pas une copie',
    ray.lireDisponibilite('{"archived_snapshots":{"closest":{"available":true,'
      + '"status":"404","url":"http://x/"}}}').etat, 'absente');

  // LA DISTINCTION QUI COMPTE : « pas de copie » declenche une demande,
  // « je n’ai pas compris » n’en declenche aucune (R-02, R-22).
  veut('UNE REPONSE INEXPLOITABLE N’EST PAS UNE ABSENCE DE COPIE',
    ray.lireDisponibilite('pas du json').etat, 'illisible');
  veut('une reponse vide non plus', ray.lireDisponibilite('').etat, 'illisible');
  veut('une reponse sans le champ attendu non plus',
    ray.lireDisponibilite('{"url":"x"}').etat, 'illisible');
  veut('une copie sans adresse n’est pas exploitable',
    ray.lireDisponibilite('{"archived_snapshots":{"closest":{"available":true,'
      + '"status":"200"}}}').etat, 'illisible');

  veut('un horodatage abime ne devient pas une date', ray.dateArchive('nimportequoi'), null);
  veut('un treizieme mois n’existe pas', ray.dateArchive('20261301000000'), null);
  veut('un horodatage valide devient une date', ray.dateArchive('20221231235959'), '2022-12-31');

  // Ce qui reste a archiver.
  const sans = { ...base, id: 's', url: 'https://a.test/1', domaine: 'a.test', archive: 'non' };
  const avec = { ...base, id: 'a', url: 'https://b.test/1', domaine: 'b.test',
    archive: 'https://web.archive.org/web/20260101000000/https://b.test/1' };
  const piste = { ...base, id: 'p', categorie: 'G', statut_verification: 'non-verifie',
    url: 'https://c.test/1', domaine: 'c.test', archive: 'non' };
  vrai('une adresse d’archive compte comme une archive', ray.estArchivee(avec));
  vrai('le mot « non » n’est pas une archive', !ray.estArchivee(sans));
  vrai('un champ absent non plus', !ray.estArchivee({ ...base }));
  veut('seules les references publiees sont a archiver',
    ray.aArchiver([sans, avec, piste]).map((r) => r.id), ['s']);
  veut('UNE PISTE NON VERIFIEE N’EST JAMAIS ARCHIVEE',
    ray.aArchiver([piste]).length, 0);

  // LE PIEGE DU 12 DECEMBRE 2026. aArchiver() rend des COPIES : ecrire dedans
  // ne change rien au registre, et l'outil annoncait des copies enregistrees
  // qui ne l'etaient pas (R-01). Les trois epreuves qui suivent verrouillent
  // le piege ET son remede.
  const registre = [sans, avec, piste];
  const copie = ray.aArchiver(registre)[0];
  vrai('aArchiver rend une COPIE, jamais l’entrée du registre', copie !== sans);
  vrai('parIdentifiant rend l’entrée VRAIE',
    ray.parIdentifiant(registre, 's') === sans);
  veut('un identifiant inconnu ne rend rien',
    ray.parIdentifiant(registre, 'inexistant'), null);
  veut('un identifiant vide ne rend rien', ray.parIdentifiant(registre, ''), null);

  // Bout en bout : poser une archive via l'objet repris doit se voir.
  const repris = ray.parIdentifiant(registre, 's');
  repris.archive = 'https://web.archive.org/web/20260101000000/https://a.test/1';
  vrai('ECRIRE DANS L’ENTREE REPRISE SE VOIT DANS LE REGISTRE',
    ray.estArchivee(sans));
  veut('et elle sort de la liste à archiver', ray.aArchiver(registre).length, 0);
  sans.archive = 'non';
}

// La chaine d'archivage.
{
  const yml = await fs.readFile(
    new URL('../.github/workflows/archivage-rayonnement.yml', import.meta.url), 'utf8');
  vrai('elle tourne une fois par semaine', /cron: '[0-9]+ [0-9]+ \* \* 0'/.test(yml));
  vrai('elle éprouve le code AVANT tout appel réseau',
    yml.indexOf('essai-rayonnement.mjs') < yml.indexOf('archiver-rayonnement.mjs'));
  vrai('elle peut tourner à blanc', yml.includes('--a-blanc'));
  vrai('elle dépose son journal même en cas d’échec', yml.includes('if: always()'));
  vrai('elle ajoute à l’index AVANT de comparer',
    yml.indexOf('git add -- data/rayonnement/registre.json')
      < yml.indexOf('git diff --cached --quiet'));
  vrai('elle n’utilise jamais git add -A', !yml.includes('git add -A'));
  vrai('SON COMMIT NE SAUTE PAS LA RECONSTRUCTION du site',
    !/Archivage des références du rayonnement.*skip ci/.test(yml));
}

// L'outil lui-meme : ce qu'il ne doit jamais faire.
{
  const outil = await fs.readFile(
    new URL('../tools/archiver-rayonnement.mjs', import.meta.url), 'utf8');
  const appels = [...outil.matchAll(/demander\(\s*`([^`]+)`/g)].map((m) => m[1]);
  vrai('il fait au moins deux sortes d’appels', appels.length >= 2);
  veut('IL NE S’ADRESSE QU’A ARCHIVE.ORG — jamais au média lui-même',
    appels.filter((u) => !/^https:\/\/(archive\.org|web\.archive\.org)\//.test(u)), []);
  vrai('il ne confirme une copie qu’après l’avoir revérifiée',
    outil.includes('On ne CROIT pas la demande sur parole'));
  vrai('aucune réponse du tout fait échouer le passage',
    /candidats\.length && !reponses/.test(outil));
  vrai('IL REPREND LES ENTREES DU REGISTRE PAR IDENTIFIANT, pas les copies',
    outil.includes('ray.parIdentifiant(registre.references'));
  vrai('un essai à blanc n’écrit rien, pas même en mémoire',
    /if \(!A_BLANC\) \{\s*ref\.archive/.test(outil));
  vrai('et il dit que rien n’a été écrit', outil.includes("RIEN n'a été écrit"));
  // Une copie demandee n'est pas visible tout de suite : mesure du
  // 12 decembre 2026 sur l'article de Blast.
  vrai('il réessaie plusieurs fois avant de renoncer à confirmer une copie',
    /const ATTENTES_COPIE = \[[^\]]+\]/.test(outil));
  const attentes = JSON.parse(
    (/const ATTENTES_COPIE = (\[[^\]]+\])/.exec(outil) || [])[1] || '[]');
  vrai('au moins trois tentatives', attentes.length >= 3);
  vrai('et elles s’espacent', attentes.every((v, k) => k === 0 || v > attentes[k - 1]));
  vrai('une copie non confirmée n’est PAS un échec : elle sera reprise',
    outil.includes('sera reprise'));
}

// La page publique montre la copie quand elle existe, et seulement alors.
{
  const rendu = await fs.readFile(
    new URL('../src/render.mjs', import.meta.url), 'utf8');
  vrai('la carte peut porter une copie d’archive', rendu.includes('rp-archive'));
  vrai('et seulement si l’adresse en est une',
    /test\(r\.archive \|\| ''\)/.test(rendu));
}

console.log(`\n${faites} épreuve(s), ${ratees} ratée(s).`);
if (ratees) process.exit(1);
