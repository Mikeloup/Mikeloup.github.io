package net.tandemtv.app.ecrans

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.SnapshotStateList
import androidx.compose.ui.graphics.toArgb
import net.tandemtv.app.donnees.Memoire
import net.tandemtv.coeur.Cible
import net.tandemtv.coeur.Site

enum class Onglet(val cle: String, val titre: String) {
    ACCUEIL("accueil", "Accueil"), ANTENNE("radio", "Antenne"), VIDEOS("emissions", "Vidéos"),
    FLASH("flash", "Flash Info"), PLUS("plus", "Plus"),
}

/** Les pages qu'on empile dans un onglet. */
sealed interface Page {
    data class Video(val id: String) : Page
    data class Emission(val slug: String) : Page
    data class Personne(val slug: String) : Page
    data class Partenaire(val id: String) : Page
    data class Flash(val slug: String) : Page
    data class Sujet(val slug: String) : Page
    data class Media(val id: String) : Page
    data class Texte(val slug: String) : Page
    data object Top10 : Page
    data object Historique : Page
    data object Emissions : Page
    data object Recherche : Page
    data object Grille : Page
    data object Revue : Page
    data object Invites : Page
    data object Chroniqueurs : Page
    data object Sujets : Page
    data object Medias : Page
    data object APropos : Page
    data object Reglages : Page
    data object MesAlertes : Page
}

/** Ou l'on est dans l'app. Vit hors des ecrans : une rotation ne perd rien. */
object Nav {
    var onglet by mutableStateOf(Onglet.ACCUEIL)
    private val piles = Onglet.entries.associateWith { mutableStateListOf<Page>() }
    val pile: SnapshotStateList<Page> get() = piles.getValue(onglet)

    /** Le Flash plein ecran ouvert depuis l'accueil (rang de l'edition). */
    var flashPleinEcran by mutableStateOf<Int?>(null)
    var bienvenue by mutableStateOf(false)
    /** Onglet Antenne : la TV ou la radio. */
    var radioChoisie by mutableStateOf(Memoire.prefs.getString("direct", "tv") == "radio"); private set

    fun ouvrir(p: Page) { if (pile.lastOrNull() != p) pile.add(p) }
    fun retour(): Boolean = when {
        flashPleinEcran != null -> { flashPleinEcran = null; true }
        pile.isNotEmpty() -> { pile.removeAt(pile.lastIndex); true }
        onglet != Onglet.ACCUEIL -> { onglet = Onglet.ACCUEIL; true }
        else -> false
    }

    /** Toucher l'onglet deja ouvert ramene a son debut. */
    fun choisir(o: Onglet) { if (o == onglet) pile.clear() else onglet = o }

    fun choisirDirect(radio: Boolean) {
        radioChoisie = radio
        Memoire.prefs.edit().putString("direct", if (radio) "radio" else "tv").apply()
    }
    fun antenne(radio: Boolean) { choisirDirect(radio); flashPleinEcran = null; onglet = Onglet.ANTENNE; pile.clear() }
    fun accueil(p: Page) { flashPleinEcran = null; onglet = Onglet.ACCUEIL; ouvrir(p) }

    /**
     * Un lien touche dans un texte ou une fiche : page de l'app si elle existe,
     * sinon le navigateur, dans l'app.
     */
    fun lien(c: Context, adresse: String) {
        val complet = if (adresse.startsWith("/")) Site.url(adresse) ?: return else adresse
        if (complet.startsWith("mailto:")) return ecrire(c, complet)
        val chemin = runCatching { Uri.parse(complet) }.getOrNull() ?: return
        if (chemin.host?.endsWith("tandemtv.net") == true) {
            val parties = chemin.pathSegments
            if (parties.firstOrNull() == "sujets" && parties.size > 1) return ouvrir(Page.Sujet(parties[1]))
            when (val cible = Cible.lire(complet)) {
                is Cible.Fiche -> return ouvrir(Page.Video(cible.id))
                is Cible.Edition -> return ouvrir(Page.Flash(cible.slug))
                Cible.Radio -> return antenne(radio = true)
                else -> {}
            }
        }
        web(c, complet)
    }

    fun web(c: Context, url: String) {
        val couleurs = CustomTabColorSchemeParams.Builder().setToolbarColor(Couleurs.Nuit.toArgb()).build()
        runCatching {
            CustomTabsIntent.Builder().setDefaultColorSchemeParams(couleurs).setShowTitle(true).build().launchUrl(c, Uri.parse(url))
        }.onFailure { dehors(c, url) }
    }

    /** Ouvre l'app concernee (YouTube, Instagram) ou le navigateur. */
    fun dehors(c: Context, url: String) {
        runCatching { c.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    }

    fun ecrire(c: Context, mailto: String) {
        runCatching { c.startActivity(Intent(Intent.ACTION_SENDTO, Uri.parse(mailto)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    }

    fun mail(c: Context, adresse: String, objet: String = "", corps: String = "") {
        val p = listOf("subject" to objet, "body" to corps).filter { it.second.isNotEmpty() }.joinToString("&") { "${it.first}=${Uri.encode(it.second)}" }
        ecrire(c, "mailto:$adresse" + if (p.isEmpty()) "" else "?$p")
    }

    fun partager(c: Context, texte: String, url: String) {
        val i = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, listOf(texte, url).filter { it.isNotEmpty() }.joinToString("\n"))
        runCatching { c.startActivity(Intent.createChooser(i, null).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    }
}
