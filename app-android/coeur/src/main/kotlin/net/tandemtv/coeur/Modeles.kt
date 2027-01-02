package net.tandemtv.coeur

import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime

/** Une video du catalogue (format compact de /search.json). */
data class Video(
    val id: String, val titre: String, val resume: String, val date: Instant?,
    val emission: String, val emissionSlug: String, val duree: Int, val image: String, val vues: Int,
) {
    val vignette: String get() = Site.url(image) ?: "https://i.ytimg.com/vi/$id/hqdefault.jpg"
    val vignetteHD: String get() = "https://i.ytimg.com/vi/$id/maxresdefault.jpg"
    val lienYouTube: String get() = "https://www.youtube.com/watch?v=$id"
    val lienSite: String get() = "https://www.tandemtv.net/video/$id/"
    val dureeLisible: String get() = Formats.duree(duree)

    /** Sans la signature « | Nom de l'invite » : l'emission est deja ecrite dessous. */
    val titreCourt: String get() {
        val i = titre.lastIndexOf(" | ")
        if (i < 0) return titre
        val debut = titre.substring(0, i).trim()
        return if (debut.length >= 12) debut else titre
    }

    companion object {
        fun liste(json: String): List<Video> = JSONArray(json).objets().mapNotNull { o ->
            val id = o.texte("i")
            if (id.isEmpty()) null else Video(
                id, o.texte("t"), o.texte("d"), Site.date(o.texte("p")), o.texte("c"), o.texte("s"),
                o.entier("u"), o.texte("n"), o.entier("v"),
            )
        }.sortedByDescending { it.date ?: Instant.EPOCH }
    }
}

data class Emission(
    val slug: String, val titre: String, val groupe: String, val nombre: Int,
    val derniere: Instant?, val image: String, val videos: List<String>,
) {
    companion object {
        fun liste(json: String): List<Emission> = JSONArray(json).objets().mapNotNull { o ->
            val slug = o.texte("slug")
            if (slug.isEmpty()) null else Emission(
                slug, o.texte("titre"), o.texte("groupe"), o.entier("nombre"),
                Site.date(o.texte("derniere")), o.texte("image"), o.textes("videos"),
            )
        }

        /** Si /app/emissions.json manque : on regroupe le catalogue. */
        fun deduire(videos: List<Video>): List<Emission> =
            videos.filter { it.emissionSlug.isNotEmpty() }.groupBy { it.emissionSlug }.map { (slug, l) ->
                Emission(slug, l[0].emission, "shows", l.size, l[0].date, l[0].vignette, l.take(60).map { it.id })
            }
    }
}

data class Flash(
    val slug: String, val edition: String, val date: Instant?, val moment: String,
    val duree: Int, val titres: List<String>, val texte: String, val video: String,
) {
    val media: String? get() = Site.url(video)

    /** « Flash de midi · aujourd'hui ». */
    fun intitule(aujourdhui: LocalDate = LocalDate.now(ISRAEL)): String {
        val d = date?.atZone(ISRAEL)?.toLocalDate()
        val jour = when (d) {
            null -> edition
            aujourdhui -> "aujourd'hui"
            aujourdhui.minusDays(1) -> "hier"
            else -> Formats.jour(date)
        }
        val m = when (moment) { "" -> ""; "midi" -> " de midi"; else -> " du $moment" }
        return "Flash$m · $jour"
    }

    /** « Édition de midi ». */
    val nomEdition: String get() = when (moment) {
        "matin" -> "Édition du matin"; "midi" -> "Édition de midi"; "soir" -> "Édition du soir"; else -> "Flash"
    }

    val paragraphes: List<String> get() = texte.replace("\r", "").split("\n").map { it.trim() }.filter { it.isNotEmpty() }

    companion object {
        fun liste(json: String): List<Flash> = JSONArray(json).objets().mapNotNull(::lire)

        /** Accepte aussi le format brut de data/flash (duree_s, videos.16x9). */
        fun lire(o: JSONObject): Flash? {
            val slug = o.texte("slug")
            if (slug.isEmpty()) return null
            return Flash(
                slug, o.texte("edition"), Site.date(o.texte("date")), o.texte("moment"),
                o.entier("duree").takeIf { it > 0 } ?: o.entier("duree_s"),
                o.textes("titres"), o.texte("texte"),
                o.texte("video").ifEmpty { o.optJSONObject("videos")?.texte("16x9") ?: "" },
            )
        }
    }
}

data class ReferenceMedia(
    val id: String, val media: String, val titre: String, val date: Instant?, val url: String,
    val pays: String, val resume: String, val personnes: List<String>, val emission: String, val video: String,
) {
    /** Le drapeau du pays (code ISO a deux lettres). */
    val drapeau: String get() = if (pays.length != 2) "" else
        pays.uppercase().map { String(Character.toChars(127397 + it.code)) }.joinToString("")

    companion object {
        fun liste(json: String): List<ReferenceMedia> = JSONArray(json).objets().map { o ->
            ReferenceMedia(
                o.texte("id"), o.texte("media"), o.texte("titre"), Site.date(o.texte("date")), o.texte("url"),
                o.texte("pays"), o.texte("resume"), o.textes("personnes"), o.texte("emission"), o.texte("video"),
            )
        }.sortedByDescending { it.date ?: Instant.EPOCH }
    }
}

/** Un programme de la grille TV, situe dans le temps (heures d'Israel). */
data class Programme(
    val debut: Instant, val emission: String, val titre: String, val video: String,
    /** Duree reelle en secondes, 0 si inconnue. */
    val duree: Int,
    /** Rendez-vous a heure fixe ; les autres heures sont estimees. */
    val fixe: Boolean,
) {
    /** Le sujet, sauf s'il repete le nom de l'emission. */
    val sujet: String get() = if (titre == emission) "" else titre

    companion object {
        fun grille(json: String): List<Programme> = JSONArray(json).objets().flatMap { j ->
            val jour = runCatching { LocalDate.parse(j.texte("date")) }.getOrNull() ?: return@flatMap emptyList()
            j.optJSONArray("programmes").objets().mapNotNull { p ->
                val h = runCatching { LocalTime.parse(p.texte("heure")) }.getOrNull() ?: return@mapNotNull null
                Programme(
                    LocalDateTime.of(jour, h).atZone(ISRAEL).toInstant(), p.texte("emission"), p.texte("titre"),
                    p.texte("video"), p.entier("duree"), p.optBoolean("fixe", true),
                )
            }
        }.sortedBy { it.debut }
    }
}

data class ConfigApp(
    val radioNom: String = "Tandem Radio",
    val radioFlux: String = "https://studio21.radiolize.com/radio/8190/radio.mp3",
    val radioEnDirect: String = "https://studio21.radiolize.com/api/nowplaying/113",
    val radioASuivre: String = "https://tandem-sondage.mikeloup1976.workers.dev/radio",
    val pochettes: Map<String, String> = mapOf(
        "Un jour une histoire" to "/assets/radio/un-jour-une-histoire.jpg",
        "Breslev Boost" to "/assets/radio/breslev-boost.jpg",
        "Le rendez-vous de Solal Fakiel" to "/assets/radio/solal-fakiel.jpg",
        "Flash Info" to "/assets/radio/flash-info.jpg",
        "Cartes postales" to "/assets/radio/cartes-postales.jpg",
    ),
    val tvNom: String = "Tandem TV",
    val tvFlux: String = "http://replay1-il.annatel.tv/tandem/video.m3u8",
    val revueDePresse: String = "https://revue-presse-builder.mikeloup1976.workers.dev/",
    val contact: String = "contact@tandemtv.org",
    val site: String = "https://www.tandemtv.net",
    val youtube: String = "https://www.youtube.com/@tandem_tv",
) {
    companion object {
        fun lire(json: String): ConfigApp {
            val o = JSONObject(json)
            val d = ConfigApp()
            val r = o.optJSONObject("radio") ?: JSONObject()
            val tv = o.optJSONObject("tv") ?: JSONObject()
            val l = o.optJSONObject("liens") ?: JSONObject()
            val p = r.optJSONObject("pochettes")
            return ConfigApp(
                r.texte("nom").ifEmpty { d.radioNom }, r.texte("flux").ifEmpty { d.radioFlux },
                r.texte("enDirect").ifEmpty { d.radioEnDirect }, r.texte("aSuivre").ifEmpty { d.radioASuivre },
                if (p == null) d.pochettes else p.keys().asSequence().associateWith { p.texte(it) },
                tv.texte("nom").ifEmpty { d.tvNom }, tv.texte("flux").ifEmpty { d.tvFlux },
                l.texte("revueDePresse").ifEmpty { d.revueDePresse }, l.texte("contact").ifEmpty { d.contact },
                l.texte("site").ifEmpty { d.site }, l.texte("youtube").ifEmpty { d.youtube },
            )
        }
    }
}

data class Personne(
    val nom: String, val slug: String, val role: String, val texte: String, val photo: String,
    val presente: List<String>, val emissions: List<String>, val videoIds: List<String>,
) {
    val initiales: String get() = nom.split(" ").filter { it.isNotEmpty() }.take(2).joinToString("") { it.take(1) }
    /** L'equipe : ceux qui presentent une emission Tandem (+ Andre Darmon, Israel Magazine). */
    val equipe: Boolean get() = presente.isNotEmpty() || slug == "andre-darmon"
    /** Une ligne pour la presenter : son role, sinon la premiere phrase de sa fiche. */
    val ligne: String get() = role.ifEmpty { texte.substringBefore(".").trim() }

    companion object {
        fun liste(json: String): List<Personne> = JSONObject(json).optJSONArray("personnes").objets().mapNotNull { o ->
            val nom = o.texte("nom")
            if (nom.isEmpty()) null else Personne(
                nom, o.texte("slug").ifEmpty { nom }, o.texte("role"), o.texte("texte"), o.texte("photo"),
                o.textes("presente"), o.textes("emissions"), o.optJSONArray("videos").objets().map { it.texte("id") },
            )
        }.sortedByDescending { it.videoIds.size }
    }
}

data class Sujet(
    val slug: String, val titre: String, val menu: String, val description: String,
    val groupe: String, val photo: String, val credit: String, val texte: String,
) {
    companion object {
        fun liste(json: String): List<Sujet> = JSONArray(json).objets().mapNotNull { o ->
            val slug = o.texte("slug")
            if (slug.isEmpty()) null else Sujet(
                slug, o.texte("titre"), o.texte("menu").ifEmpty { o.texte("titre") }, o.texte("description"),
                o.texte("groupe"), o.texte("photo"), o.texte("credit"), o.texte("texte"),
            )
        }
    }
}

data class Lien(val libelle: String, val url: String)

data class MediaAmi(
    val nom: String, val baseline: String, val logo: String, val visuel: String,
    val description: String, val liens: List<Lien>,
) {
    companion object {
        fun liste(json: String): List<MediaAmi> = JSONArray(json).objets().map { o ->
            MediaAmi(
                o.texte("nom"), o.texte("baseline"), o.texte("logo"), o.texte("visuel"), o.texte("description"),
                o.optJSONArray("liens").objets().map { Lien(it.texte("libelle"), it.texte("url")) },
            )
        }
    }
}

data class Categorie(val slug: String, val titre: String) {
    data class Fichier(val categories: List<Categorie>, val videos: Map<String, List<String>>)
    companion object {
        fun fichier(json: String): Fichier {
            val o = JSONObject(json)
            val v = o.optJSONObject("videos") ?: JSONObject()
            return Fichier(
                o.optJSONArray("categories").objets().map { Categorie(it.texte("slug"), it.texte("titre")) },
                v.keys().asSequence().associateWith { v.optJSONArray(it).textes() },
            )
        }
    }
}

data class PageTexte(val titre: String, val texte: String) {
    companion object {
        fun lire(json: String, slug: String): PageTexte? =
            JSONArray(json).objets().firstOrNull { it.texte("slug") == slug }
                ?.let { PageTexte(it.texte("titre"), applicationDAbord(it.texte("texte"))) }

        /** Dans l'app, la partie « L'application… » de la politique passe en premier. */
        fun applicationDAbord(texte: String): String {
            val parties = texte.split("\n## ").toMutableList()
            val i = parties.indexOfFirst { it.startsWith("L'application") || it.startsWith("L’application") }
            if (parties.size <= 2 || i <= 1) return texte
            parties.add(1, parties.removeAt(i))
            return parties.joinToString("\n## ")
        }
    }
}
