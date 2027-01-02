package net.tandemtv.coeur

import org.json.JSONArray
import org.json.JSONObject
import java.text.Normalizer
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale

val ISRAEL: ZoneId = ZoneId.of("Asia/Jerusalem")

object Site {
    /** Remplacable au lancement pour les essais (« --es siteBase http://… »). */
    @Volatile var base = "https://www.tandemtv.net/"
    const val DEPOT = "https://raw.githubusercontent.com/Mikeloup/Mikeloup.github.io/main/"

    /** Une adresse du site peut etre absolue (https://…) ou relative (/assets/…). */
    fun url(texte: String): String? = when {
        texte.isBlank() -> null
        texte.startsWith("http") -> texte
        else -> base.trimEnd('/') + "/" + texte.trimStart('/')
    }

    fun date(texte: String?): Instant? {
        if (texte.isNullOrBlank()) return null
        runCatching { return Instant.parse(texte) }
        runCatching { return OffsetDateTime.parse(texte).toInstant() }
        runCatching { return LocalDate.parse(texte.take(10)).atStartOfDay(ZoneOffset.UTC).toInstant() }
        return null
    }
}

// --- JSON tolerant : un champ absent, nul ou d'un autre type ne casse rien ---

internal fun JSONObject.texte(k: String): String = if (isNull(k)) "" else (opt(k) as? String ?: opt(k)?.toString() ?: "")
internal fun JSONObject.entier(k: String): Int = (opt(k) as? Number)?.toInt() ?: 0
internal fun JSONObject.textes(k: String): List<String> = optJSONArray(k).textes()
internal fun JSONArray?.textes(): List<String> =
    if (this == null) emptyList() else (0 until length()).mapNotNull { opt(it) as? String }
internal fun JSONArray?.objets(): List<JSONObject> =
    if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }

/** Compare deux noms sans se soucier des accents, majuscules et apostrophes. */
fun simplifier(s: String): String =
    Normalizer.normalize(s, Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "")
        .lowercase(Locale.FRENCH)
        .replace("’", "'").replace("—", "-").replace("…", "...")
        .trim()

fun String.majuscule(): String = replaceFirstChar { it.titlecase(Locale.FRENCH) }

object Formats {
    private fun f(motif: String) = DateTimeFormatter.ofPattern(motif, Locale.FRENCH).withZone(ISRAEL)
    private val fHeure = f("HH:mm")
    private val fHeureH = f("HH'h'mm")
    private val fJour = f("EEEE d MMMM")
    private val fJourCourt = f("EEE d")
    private val fMois = f("MMM")
    private val fCourt = f("d MMM yyyy")

    /** « 10:00 », a l'heure d'Israel. */
    fun heure(t: Instant): String = fHeure.format(t)
    /** « 14h30 ». */
    fun heureH(t: Instant): String = fHeureH.format(t)
    fun jour(t: Instant): String = fJour.format(t)
    fun jourCourt(t: Instant): String = fJourCourt.format(t)
    fun mois(t: Instant): String = fMois.format(t)
    fun court(t: Instant): String = fCourt.format(t)

    /** « 12 min », « 1 h 05 » : une position dans une video. */
    fun minutes(secondes: Double): String {
        val m = (secondes / 60).toInt()
        return if (m >= 60) "%d h %02d".format(m / 60, m % 60) else "${maxOf(1, m)} min"
    }

    fun duree(s: Int): String = when {
        s <= 0 -> ""
        s >= 3600 -> "%d:%02d:%02d".format(s / 3600, (s % 3600) / 60, s % 60)
        else -> "%d:%02d".format(s / 60, s % 60)
    }

    fun ilYA(d: Instant?, maintenant: Instant = Instant.now()): String {
        d ?: return ""
        val m = Duration.between(d, maintenant).toMinutes()
        fun n(x: Long, mot: String, pluriel: String = mot + "s") = "il y a $x ${if (x > 1) pluriel else mot}"
        val jours = m / 1440
        return when {
            m < 1 -> "à l'instant"
            m < 60 -> n(m, "minute")
            m < 1440 -> n(m / 60, "heure")
            jours < 7 -> n(jours, "jour")
            jours < 30 -> n(jours / 7, "semaine")
            jours < 365 -> n(jours / 30, "mois", "mois")
            else -> n(jours / 365, "an")
        }
    }

    /** « 20/12/2026 » -> « dimanche 20 décembre ». */
    fun datesEnToutesLettres(t: String): String =
        Regex("\\b(\\d{1,2})/(\\d{1,2})/(\\d{4})\\b").replace(t) { m ->
            val (j, mo, a) = m.destructured
            runCatching {
                DateTimeFormatter.ofPattern("EEEE d MMMM", Locale.FRENCH).format(LocalDate.of(a.toInt(), mo.toInt(), j.toInt()))
            }.getOrDefault(m.value)
        }
}
