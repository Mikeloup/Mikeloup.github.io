package net.tandemtv.coeur

import org.json.JSONObject
import java.time.Instant
import java.time.temporal.ChronoUnit

/** Une emission de Tandem Radio : a venir, en cours ou passee. */
data class PassageRadio(val emission: String, val titre: String, val debut: Instant?)

/** Ce que publie le programmateur du Mac mini (Worker /radio). */
data class ProgrammeRadio(
    val enCours: PassageRadio?, val aSuivre: PassageRadio?,
    val prochains: List<PassageRadio>, val derniers: List<PassageRadio>,
) {
    companion object {
        val VIDE = ProgrammeRadio(null, null, emptyList(), emptyList())

        fun lire(json: String, maintenant: Instant = Instant.now()): ProgrammeRadio {
            val o = JSONObject(json)
            fun passage(x: JSONObject?) = x?.texte("emission")?.takeIf { it.isNotEmpty() }
                ?.let { PassageRadio(it, x.texte("titre"), Site.date(x.texte("debut"))) }
            // Rien de plus vieux que 10 min, rien de trop lointain : sinon le mini est muet.
            fun frais(p: PassageRadio, heures: Long) = p.debut != null &&
                p.debut > maintenant.minusSeconds(600) && p.debut < maintenant.plusSeconds(heures * 3600)
            return ProgrammeRadio(
                passage(o.optJSONObject("en_cours")),
                passage(o.optJSONObject("a_suivre"))?.takeIf { frais(it, 3) },
                o.optJSONArray("prochains").objets().mapNotNull(::passage).filter { frais(it, 6) },
                o.optJSONArray("derniers").objets().mapNotNull(::passage),
            )
        }
    }
}

object EnDirect {
    /** Titre annonce par Radiolize : « Emission — sujet ». */
    fun titre(json: String): String? {
        val s = JSONObject(json).optJSONObject("now_playing")?.optJSONObject("song") ?: return null
        return listOf(s.texte("artist").trim(), s.texte("title").trim()).filter { it.isNotEmpty() }.joinToString(" — ")
    }

    /** Les passages precedents (secours quand le mini ne publie rien). */
    fun historique(json: String): List<PassageRadio> =
        JSONObject(json).optJSONArray("song_history").objets().mapNotNull { h ->
            val t = h.optJSONObject("song")?.texte("text")?.trim().orEmpty()
            if (t.isEmpty()) return@mapNotNull null
            val (e, s) = couper(t)
            PassageRadio(e, s, (h.opt("played_at") as? Number)?.let { Instant.ofEpochSecond(it.toLong()) })
        }

    /** « Emission — sujet » ou « Emission - sujet » en deux morceaux. */
    fun couper(t: String): Pair<String, String> {
        for (sep in listOf(" — ", " - ")) {
            val i = t.indexOf(sep)
            if (i > 0) return t.substring(0, i).trim() to t.substring(i + sep.length).trim()
        }
        return t.trim() to ""
    }

    /** Le prochain Flash de la radio : a l'heure pile. */
    fun prochainFlash(maintenant: Instant = Instant.now()): Instant =
        maintenant.truncatedTo(ChronoUnit.HOURS).plus(1, ChronoUnit.HOURS)
}
