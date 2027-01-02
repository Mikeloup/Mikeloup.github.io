package net.tandemtv.coeur

import java.time.Instant

/** Visuel de ce qui passe a la radio. « carre » = pochette faite main. */
data class Visuel(val url: String, val nom: String, val carre: Boolean)

data class Antenne(val enCours: Programme?, val ensuite: Pair<Instant, Programme>?, val fin: Instant?)

/** Tout le contenu connu a un instant donne, et les questions qu'on lui pose. */
data class Catalogue(
    val config: ConfigApp = ConfigApp(),
    val videos: List<Video> = emptyList(),
    val emissions: List<Emission> = emptyList(),
    val flashs: List<Flash> = emptyList(),
    val medias: List<ReferenceMedia> = emptyList(),
    val personnes: List<Personne> = emptyList(),
    val grille: List<Programme> = emptyList(),
    val categories: List<Categorie> = emptyList(),
    val categoriesParVideo: Map<String, List<String>> = emptyMap(),
    val sujets: List<Sujet> = emptyList(),
    val mediasAmis: List<MediaAmi> = emptyList(),
    val chargement: Boolean = false,
    val horsLigne: Boolean = false,
) {
    private val parId: Map<String, Video> by lazy { videos.associateBy { it.id } }
    private val titresSimples: List<Pair<Video, String>> by lazy { videos.map { it to simplifier(it.titre) } }
    private val botte: List<Pair<Video, String>> by lazy {
        videos.map { it to simplifier("${it.titre} ${it.emission} ${it.resume}") }
    }
    private val gensParVideo: Map<String, List<Personne>> by lazy {
        val m = HashMap<String, MutableList<Personne>>()
        for (p in personnes) for (id in p.videoIds.toSet()) m.getOrPut(id) { mutableListOf() }.add(p)
        // L'equipe d'abord, puis par ordre alphabetique.
        m.mapValues { (_, l) -> l.sortedWith(compareBy({ if (it.presente.isEmpty()) 1 else 0 }, { it.nom })) }
    }

    fun video(id: String): Video? = parId[id]
    fun emission(slug: String): Emission? = emissions.firstOrNull { it.slug == slug }
    fun personne(slug: String): Personne? = personnes.firstOrNull { it.slug == slug }
    val dernierFlash: Flash? get() = flashs.firstOrNull()

    fun videosDe(e: Emission): List<Video> =
        e.videos.mapNotNull { parId[it] }.ifEmpty { videos.filter { it.emissionSlug == e.slug } }

    fun videosDe(p: Personne): List<Video> =
        p.videoIds.distinct().mapNotNull { parId[it] }.sortedByDescending { it.date ?: Instant.EPOCH }

    fun personnesDe(v: Video): List<Personne> = gensParVideo[v.id] ?: emptyList()

    fun filtrer(liste: List<Video>, categorie: String?): List<Video> =
        if (categorie == null) liste else liste.filter { categoriesParVideo[it.id]?.contains(categorie) == true }

    /** Les categories presentes dans une liste, avec leur nombre de videos. */
    fun categoriesDe(liste: List<Video>): List<Pair<Categorie, Int>> {
        val n = HashMap<String, Int>()
        for (v in liste) for (s in categoriesParVideo[v.id].orEmpty()) n[s] = (n[s] ?: 0) + 1
        return categories.mapNotNull { c -> n[c.slug]?.let { c to it } }
    }

    fun rechercher(texte: String): List<Video> {
        val mots = simplifier(texte).split(" ").filter { it.isNotEmpty() }
        if (mots.isEmpty()) return emptyList()
        return botte.filter { (_, b) -> mots.all { it in b } }.map { it.first }
    }

    /** Recherche dans une liste : titre, resume, emission, intervenants. */
    fun chercherDans(liste: List<Video>, texte: String): List<Video> {
        val t = simplifier(texte)
        if (t.isEmpty()) return liste
        return liste.filter { v ->
            t in simplifier("${v.titre} ${v.emission} ${v.resume}") || personnesDe(v).any { t in simplifier(it.nom) }
        }
    }

    /** Les plus vues du mois (vues YouTube). */
    fun top10(maintenant: Instant = Instant.now()): List<Video> {
        val limite = maintenant.minusSeconds(30L * 86_400)
        var l = videos.filter { (it.date ?: Instant.EPOCH) > limite && it.vues > 0 }
        if (l.size < 5) l = videos.filter { it.vues > 0 }
        return l.sortedByDescending { it.vues }.take(10)
    }

    /** Les articles qui nomment Tandem d'abord, puis tous les autres. */
    val mediasVitrine: List<ReferenceMedia> get() {
        val (a, b) = medias.partition { it.titre.contains("tandem", ignoreCase = true) }
        return a + b
    }

    // --- La television ---------------------------------------------------------

    /**
     * Ce qui passe a la TV. Seules les heures fixes sont sures : on repart du
     * dernier rendez-vous fixe et on enchaine les durees reelles.
     */
    fun antenne(maintenant: Instant = Instant.now()): Antenne {
        val l = grille
        val a = l.indexOfLast { it.fixe && it.debut <= maintenant }
        if (a < 0) {
            val s = l.firstOrNull { it.debut > maintenant }
            return Antenne(null, s?.let { it.debut to it }, null)
        }
        var ensuite: Pair<Instant, Programme>? = null
        var finPrecedente = l[a].debut
        for (k in a until l.size) {
            val x = l[k]
            val debut = if (k == a || x.fixe) x.debut else maxOf(finPrecedente, x.debut)
            if (debut > maintenant) { ensuite = debut to x; break }
            val suivant = l.getOrNull(k + 1)
            val d = dureeTV(x)
            val fin = when {
                d != null -> debut.plusSeconds(d.toLong())
                suivant != null -> maxOf(debut.plusSeconds(60), suivant.debut)
                else -> debut.plusSeconds(1800)
            }
            if (maintenant < fin) {
                val s = suivant?.let { (if (it.fixe) it.debut else maxOf(fin, it.debut)) to it }
                // Fin reelle, sans depasser le rendez-vous suivant.
                return Antenne(x, s, if (s != null) minOf(fin, s.first) else fin)
            }
            // Entre la fin d'une video et le rendez-vous fixe suivant : des clips.
            if (suivant != null && suivant.fixe && suivant.debut > maintenant) { ensuite = suivant.debut to suivant; break }
            finPrecedente = fin
        }
        return Antenne(null, ensuite, null)
    }

    private fun parTitre(titre: String): Video? {
        val t = simplifier(titre)
        if (t.length < 8) return null
        return titresSimples.firstOrNull { (_, s) -> s.isNotEmpty() && (s.startsWith(t) || t.startsWith(s)) }?.first
    }

    fun videoDuProgramme(p: Programme): Video? = parId[p.video] ?: parTitre(p.titre)

    fun emissionNommee(nom: String): Emission? {
        val n = simplifier(nom)
        return if (n.isEmpty()) null else emissions.firstOrNull { simplifier(it.titre) == n }
    }

    private fun dureeTV(p: Programme): Int? =
        p.duree.takeIf { it > 0 } ?: videoDuProgramme(p)?.duree?.takeIf { it > 0 }

    /** Les rendez-vous FIXES de la soiree (17 h - minuit, Israel), quatre au plus. */
    fun ceSoir(maintenant: Instant = Instant.now()): List<Programme> {
        val jour = maintenant.atZone(ISRAEL).toLocalDate()
        val debut = jour.atTime(17, 0).atZone(ISRAEL).toInstant()
        val fin = jour.plusDays(1).atStartOfDay(ISRAEL).toInstant()
        return grille.filter { it.fixe && it.emission.isNotEmpty() && it.debut > maintenant && it.debut >= debut && it.debut < fin }
            .distinctBy { it.debut }.take(4)
    }

    // --- La radio --------------------------------------------------------------

    /** Visuel de l'emission annoncee (« Studio 420 — Le corps ne ment jamais »). */
    fun visuelRadio(annonce: String): Visuel? {
        val t = simplifier(annonce)
        if (t.isEmpty()) return null
        for ((nom, adresse) in config.pochettes) {
            if (simplifier(nom) in t) Site.url(adresse)?.let { return Visuel(it, nom, true) }
        }
        val e = emissions.filter { e ->
            val n = simplifier(e.titre)
            n.length >= 4 && (n in t || n.split(" - ").any { it.length >= 6 && it in t })
        }.maxByOrNull { it.titre.length } ?: return null
        val nom = e.titre.substringBefore(" - ")
        // La vignette de l'EPISODE diffuse, jamais celle d'un autre episode.
        episode(t, e)?.let { return Visuel(it.vignette, nom, false) }
        val n = simplifier(e.titre)
        personnes.firstOrNull { it.nom.length >= 5 && simplifier(it.nom) in n }
            ?.let { p -> Site.url(p.photo) }?.let { return Visuel(it, nom, false) }
        return null
    }

    /** L'episode dont le titre ressemble le plus a l'annonce. */
    private fun episode(annonce: String, e: Emission): Video? {
        val nom = simplifier(e.titre)
        var sujet = annonce
        for (m in listOf(nom) + nom.split(" - ")) sujet = sujet.replace(m, " ")
        val cherches = mots(sujet).toSet()
        if (cherches.isEmpty()) return null
        // Un seul mot (« Acco ») : seulement dans la meme emission.
        val seul = cherches.size == 1
        var meilleur: Video? = null
        var note = 0.0
        for ((v, s) in titresSimples) {
            if (seul && v.emissionSlug != e.slug) continue
            val titre = mots(s).toSet()
            val score = cherches.count { it in titre }.toDouble() / cherches.size +
                (if (v.emissionSlug == e.slug) 0.1 else 0.0) - maxOf(0, titre.size - cherches.size) * 0.001
            if (score > note) { note = score; meilleur = v }
        }
        return if (note >= 0.6) meilleur else null
    }

    private fun mots(s: String): List<String> = s.split(Regex("[^\\p{L}\\p{N}]+")).filter { it.length >= 4 }
}
