package net.tandemtv.coeur

import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter

/** Un intervenant partenaire (emission produite ailleurs, diffusee sur Annatel). */
data class Partenaire(
    val id: String, val nom: String, val emission: String, val description: String,
    val image: String, val lien: String, val dernier: Instant,
) {
    val portrait: String? get() = animateurs[id]?.let(Portraits::url)
    val initiales: String get() = nom.split(" ").filter { it.length > 2 }.take(2).joinToString("") { it.take(1) }

    companion object {
        private val exclues = setOf("dover-tsahal", "leon-le-media", "betsarfatit", "kfir-almagor")
        private val personnes = setOf("solal-israel")
        private val animateurs = mapOf("un-jour-une-histoire" to "haim-musicant")

        /** Du plus recemment diffuse au plus ancien, d'apres la grille Annatel exportee. */
        fun liste(partenaires: String, grille: String, emissions: String, maintenant: Instant = Instant.now()): List<Partenaire> {
            val sources = JSONObject(partenaires).optJSONObject("sources") ?: return emptyList()
            val ems = JSONObject(emissions)
            val f = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")
            val dernier = HashMap<String, Instant>()
            for (l in JSONObject(grille).optJSONArray("rows").objets()) {
                val canal = l.texte("channel_id")
                val quand = "${l.texte("date_diffusion")} ${l.texte("heure_debut").ifEmpty { "00:00" }.take(5)}"
                val d = runCatching { LocalDateTime.parse(quand, f).atZone(ISRAEL).toInstant() }.getOrNull() ?: continue
                if (d <= maintenant && d > (dernier[canal] ?: Instant.EPOCH)) dernier[canal] = d
            }
            return sources.keys().asSequence().filter { it !in exclues }.mapNotNull { cle ->
                val s = sources.optJSONObject(cle) ?: return@mapNotNull null
                val progs = s.textes("programmes")
                val d = progs.mapNotNull { dernier[it] }.maxOrNull() ?: return@mapNotNull null
                val emission = s.texte("nom").ifEmpty { cle }
                // Le nom de l'animateur ; une source sans animateur connu n'est pas affichee.
                val nom = progs.mapNotNull { ems.optJSONObject(it)?.texte("presentateur") }.firstOrNull { it.isNotEmpty() }
                    ?: (if (cle in personnes) emission else return@mapNotNull null)
                Partenaire(cle, nom, emission, s.texte("description"), s.texte("image"), s.texte("url"), d)
            }.sortedByDescending { it.dernier }.toList()
        }
    }
}

/** Les portraits valides par Michael (tete et epaules). */
object Portraits {
    private val valides = setOf(
        "william-zerbib", "jerome-haas", "stephane-goldin", "galith-benzimra", "rony-akrich", "rony-hayot",
        "sylvie-zerbib", "haim-musicant", "sophie-bria", "andre-darmon", "myriam-danan",
    )
    fun url(slug: String): String? = if (slug in valides) Site.url("/assets/portraits/$slug.jpg") else null
}

data class Sondage(val id: String, val question: String, val choix: List<String>, val adresse: String) {
    companion object {
        const val COMPTEUR = "https://tandem-sondage.mikeloup1976.workers.dev/"
        /** /app/sondage.json, ou la question brute du depot (avec sa date de fin). */
        fun lire(json: String, aujourdhui: LocalDate = LocalDate.now(ISRAEL)): Sondage? {
            val o = JSONObject(json)
            val fin = o.texte("fin")
            if (fin.isNotEmpty() && fin < aujourdhui.toString()) return null
            val s = Sondage(o.texte("id"), o.texte("question"), o.textes("choix"), o.texte("adresse").ifEmpty { COMPTEUR })
            return s.takeIf { it.id.isNotEmpty() && it.question.isNotEmpty() && it.choix.size >= 2 }
        }
    }
}

data class Resultats(val total: Int, val votes: List<Int>) {
    fun part(i: Int): Double = if (total > 0) (votes.getOrNull(i) ?: 0).toDouble() / total else 0.0
    companion object {
        fun lire(json: String): Resultats? {
            val o = JSONObject(json)
            val v = o.optJSONArray("votes") ?: return null
            return Resultats(o.entier("total"), (0 until v.length()).map { v.optInt(it) })
        }
    }
}

enum class Ville(val code: String, val nom: String, val fuseau: String) {
    JERUSALEM("281184", "Jérusalem", "Asia/Jerusalem"), TEL_AVIV("293397", "Tel-Aviv", "Asia/Jerusalem"),
    NETANYA("294071", "Netanya", "Asia/Jerusalem"), ASHDOD("295629", "Ashdod", "Asia/Jerusalem"),
    PARIS("2988507", "Paris", "Europe/Paris"), MARSEILLE("2995469", "Marseille", "Europe/Paris"),
    LYON("2996944", "Lyon", "Europe/Paris"), NICE("2990440", "Nice", "Europe/Paris"),
    STRASBOURG("2973783", "Strasbourg", "Europe/Paris"), BRUXELLES("2800866", "Bruxelles", "Europe/Brussels"),
    GENEVE("2660646", "Genève", "Europe/Zurich"), MONTREAL("6077243", "Montréal", "America/Toronto"),
    NEW_YORK("5128581", "New York", "America/New_York");

    val hebcal: String get() = "https://www.hebcal.com/shabbat?cfg=json&geonameid=$code&M=on&lg=fr"

    companion object { fun de(code: String?): Ville = entries.firstOrNull { it.code == code } ?: JERUSALEM }
}

/** Bougies, havdala et paracha, par Hebcal. */
data class Chabbat(val bougies: List<Instant>, val havdalas: List<Instant>, val paracha: String) {

    /** « Vayéra · bougies vendredi 16:12 à Jérusalem ». */
    fun ligne(ville: Ville): String? {
        val b = bougies.firstOrNull() ?: return null
        val quand = DateTimeFormatter.ofPattern("EEEE HH:mm", java.util.Locale.FRENCH).withZone(java.time.ZoneId.of(ville.fuseau)).format(b)
        return "${paracha.ifEmpty { "Chabbat" }} · bougies $quand à ${ville.nom}"
    }

    /** La fenetre de silence en cours ou a venir : premier allumage -> havdala. */
    fun fenetre(maintenant: Instant = Instant.now()): Pair<Instant, Instant>? {
        val fin = havdalas.firstOrNull { it > maintenant } ?: return null
        val debut = bougies.firstOrNull { it < fin && it > fin.minusSeconds(4L * 86_400) } ?: fin.minusSeconds(26L * 3600)
        return debut to fin
    }

    companion object {
        fun lire(json: String): Chabbat {
            val items = JSONObject(json).optJSONArray("items").objets()
            fun dates(cat: String) = items.filter { it.texte("category") == cat }.mapNotNull { Site.date(it.texte("date")) }.sorted()
            return Chabbat(dates("candles"), dates("havdalah"),
                items.firstOrNull { it.texte("category") == "parashat" }?.texte("title") ?: "")
        }
    }
}

/** Ou mene un lien : tandemtv://… (notifications, widget) ou une page du site. */
sealed interface Cible {
    data object Radio : Cible
    data object Tele : Cible
    data class Edition(val slug: String) : Cible
    data class Fiche(val id: String) : Cible

    companion object {
        fun lire(lien: String): Cible? {
            val u = runCatching { java.net.URI(lien) }.getOrNull() ?: return null
            val parties = (u.path ?: "").split("/").filter { it.isNotEmpty() }
            if (u.scheme == "tandemtv") return when (u.host) {
                "radio" -> Radio
                "tv" -> Tele
                "flash" -> Edition(parties.firstOrNull() ?: "")
                "video" -> parties.firstOrNull()?.let(::Fiche)
                else -> null
            }
            if (u.scheme != "https" && u.scheme != "http") return null
            return when (parties.firstOrNull()) {
                "video" -> parties.getOrNull(1)?.let(::Fiche)
                "flash-info", "flash" -> Edition(u.fragment?.takeIf { it.startsWith("e-") }?.drop(2) ?: "")
                "tandem-radio" -> Radio
                else -> null
            }
        }
    }
}
