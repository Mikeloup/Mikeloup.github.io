package net.tandemtv.app.donnees

import android.content.Context
import android.content.SharedPreferences
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.edit
import net.tandemtv.app.TandemApp
import net.tandemtv.coeur.Ville
import org.json.JSONArray
import org.json.JSONObject

/**
 * Ce que l'app retient pour l'utilisateur, sur le telephone seulement : ou il
 * en est dans les videos, les emissions qu'il suit, sa ville.
 */
object Memoire {
    val prefs: SharedPreferences by lazy { TandemApp.contexte.getSharedPreferences("memoire", Context.MODE_PRIVATE) }

    /** Position de lecture (secondes) par video. */
    var positions by mutableStateOf(lirePositions()); private set
    /** Videos ouvertes, la plus recente d'abord (200 au plus). */
    var historique by mutableStateOf(lireListe("historique")); private set
    var suivies by mutableStateOf(lireListe("suivies").toSet()); private set
    /** « Ma liste » : videos gardees pour plus tard. */
    var maListe by mutableStateOf(lireListe("maListe")); private set
    var ville by mutableStateOf(Ville.de(prefs.getString("ville", null))); private set

    fun choisirVille(v: Ville) { ville = v; prefs.edit { putString("ville", v.code) } }

    fun noterPosition(secondes: Double, id: String) {
        if (!secondes.isFinite() || secondes < 0) return
        if (historique.firstOrNull() != id) {
            historique = (listOf(id) + (historique - id)).take(200)
            ecrire("historique", historique)
        }
        val gardees = historique.toSet()
        positions = (positions + (id to secondes)).filterKeys { it in gardees }
        prefs.edit { putString("positions", JSONObject(positions).toString()) }
    }

    fun effacerHistorique() {
        historique = emptyList(); positions = emptyMap()
        prefs.edit { remove("historique"); remove("positions") }
    }

    fun suit(slug: String) = slug in suivies
    fun basculerSuivi(slug: String) {
        suivies = if (slug in suivies) suivies - slug else suivies + slug
        ecrire("suivies", suivies)
    }

    fun dansMaListe(id: String) = id in maListe
    fun basculerMaListe(id: String) {
        maListe = if (id in maListe) maListe - id else listOf(id) + maListe
        ecrire("maListe", maListe)
    }

    fun lireListe(cle: String): List<String> = runCatching {
        val a = JSONArray(prefs.getString(cle, "[]"))
        (0 until a.length()).map { a.getString(it) }
    }.getOrDefault(emptyList())

    fun ecrire(cle: String, liste: Collection<String>) = prefs.edit { putString(cle, JSONArray(liste).toString()) }

    private fun lirePositions(): Map<String, Double> = runCatching {
        val o = JSONObject(prefs.getString("positions", "{}")!!)
        o.keys().asSequence().associateWith { o.getDouble(it) }
    }.getOrDefault(emptyMap())
}
