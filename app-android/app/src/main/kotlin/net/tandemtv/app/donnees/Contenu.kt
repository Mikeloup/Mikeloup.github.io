package net.tandemtv.app.donnees

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import net.tandemtv.app.TandemApp
import net.tandemtv.coeur.Catalogue
import net.tandemtv.coeur.Categorie
import net.tandemtv.coeur.ConfigApp
import net.tandemtv.coeur.Emission
import net.tandemtv.coeur.Flash
import net.tandemtv.coeur.MediaAmi
import net.tandemtv.coeur.PageTexte
import net.tandemtv.coeur.Partenaire
import net.tandemtv.coeur.Personne
import net.tandemtv.coeur.Programme
import net.tandemtv.coeur.ReferenceMedia
import net.tandemtv.coeur.Site
import net.tandemtv.coeur.Sujet
import net.tandemtv.coeur.Video
import okhttp3.Request
import java.io.File
import java.io.IOException

/**
 * Charge le contenu du site et le garde en memoire. Chaque fichier recu est
 * aussi copie sur le telephone : sans reseau, l'app montre le dernier contenu
 * connu au lieu d'un ecran vide.
 */
object Contenu {
    /** Observable par Compose. */
    var catalogue by mutableStateOf(Catalogue())
        private set
    var partenaires by mutableStateOf<List<Partenaire>>(emptyList())
        private set

    private var dernier = 0L
    private var copiesLues = false
    private val verrou = Mutex()
    private val prefs get() = TandemApp.contexte.getSharedPreferences("etags", Context.MODE_PRIVATE)
    private val dossier by lazy { File(TandemApp.contexte.filesDir, "copies").apply { mkdirs() } }

    suspend fun chargerSiBesoin() {
        if (System.currentTimeMillis() - dernier > 120_000) charger()
    }

    suspend fun charger() = withContext(Dispatchers.Main) {
        if (verrou.isLocked) { verrou.withLock { }; return@withContext }   // deja en cours : on attend sa fin
        verrou.withLock {
            catalogue = catalogue.copy(chargement = true)
            if (!copiesLues) { copiesLues = true; assembler(copies = true) }
            assembler(copies = false)
            catalogue = catalogue.copy(chargement = false)
            if (!catalogue.horsLigne) dernier = System.currentTimeMillis()
        }
    }

    private class Lu<T>(val valeur: T?, val duReseau: Boolean)

    private suspend fun assembler(copies: Boolean) = coroutineScope {
        fun <T> prendre(chemin: String, lire: (String) -> T) = async(Dispatchers.IO) { lire(chemin, copies, lire) }
        val config = prendre("app/config.json", ConfigApp::lire)
        val videos = prendre("search.json", Video::liste)
        val emissions = prendre("app/emissions.json", Emission::liste)
        val flashs = prendre("app/flash.json", Flash::liste)
        val medias = prendre("app/medias.json", ReferenceMedia::liste)
        val grille = prendre("app/grille.json", Programme::grille)
        val personnes = prendre("invites.json", Personne::liste)
        val categories = prendre("app/categories.json", Categorie::fichier)
        val c = catalogue
        val v = videos.await().valeur?.ifEmpty { null } ?: c.videos
        val cat = categories.await().valeur?.takeIf { it.categories.isNotEmpty() }
        val nouveau = Catalogue(
            config = config.await().valeur ?: c.config,
            videos = v,
            emissions = emissions.await().valeur?.ifEmpty { null }
                ?: c.emissions.ifEmpty { withContext(Dispatchers.Default) { Emission.deduire(v) } },
            flashs = flashs.await().valeur?.ifEmpty { null } ?: c.flashs,
            medias = medias.await().valeur?.ifEmpty { null } ?: c.medias,
            personnes = personnes.await().valeur?.ifEmpty { null } ?: c.personnes,
            grille = grille.await().valeur?.ifEmpty { null } ?: c.grille,
            categories = cat?.categories ?: c.categories,
            categoriesParVideo = cat?.videos ?: c.categoriesParVideo,
            sujets = c.sujets, mediasAmis = c.mediasAmis, chargement = c.chargement,
            horsLigne = if (copies) c.horsLigne else !(config.await().duReseau && videos.await().duReseau),
        )
        catalogue = nouveau
    }

    suspend fun chargerSujets() {
        if (catalogue.sujets.isNotEmpty()) return
        val x = withContext(Dispatchers.IO) { lire("app/sujets.json", false, Sujet::liste).valeur }.orEmpty()
        catalogue = catalogue.copy(sujets = x)
    }

    suspend fun chargerMediasAmis() {
        if (catalogue.mediasAmis.isNotEmpty()) return
        val x = withContext(Dispatchers.IO) { lire("app/partenaires.json", false, MediaAmi::liste).valeur }.orEmpty()
        catalogue = catalogue.copy(mediasAmis = x)
    }

    /** « Confidentialite » ou « Mentions legales », telles que sur le site. */
    suspend fun page(slug: String): PageTexte? =
        withContext(Dispatchers.IO) { lire("app/pages.json", false) { PageTexte.lire(it, slug) }.valeur }

    /** Les intervenants partenaires, d'apres la grille Annatel du depot public. */
    suspend fun chargerPartenaires() {
        if (partenaires.isNotEmpty()) return
        partenaires = coroutineScope {
            val f = listOf("partenaires", "grille", "grille-emissions").map { async { Reseau.texte("${Site.DEPOT}data/$it.json") } }
            val (p, g, e) = f.map { it.await() }
            if (p == null || g == null || e == null) emptyList()
            else withContext(Dispatchers.Default) { runCatching { Partenaire.liste(p, g, e) }.getOrDefault(emptyList()) }
        }
    }

    /** Lit un fichier du site (ou sa copie). A appeler hors du fil principal. */
    private fun <T> lire(chemin: String, copieSeule: Boolean, lire: (String) -> T): Lu<T> {
        val copie = File(dossier, chemin.replace('/', '_'))
        fun deLaCopie(reseau: Boolean) =
            Lu(runCatching { lire(copie.readText()) }.getOrNull(), reseau)
        if (copieSeule) return if (copie.exists()) deLaCopie(false) else Lu(null, false)
        try {
            // ?v= contourne le cache de GitHub Pages (10 min) ; l'ETag evite de
            // retelecharger un fichier qui n'a pas change.
            val b = Request.Builder().url(Site.base.trimEnd('/') + "/" + chemin + "?v=" + System.currentTimeMillis() / 60_000)
            val etag = prefs.getString(chemin, null)
            if (etag != null && copie.exists()) b.header("If-None-Match", etag)
            Reseau.client.newCall(b.build()).execute().use { r ->
                if (r.code == 304) return deLaCopie(true)
                if (!r.isSuccessful) throw IOException("${r.code}")
                val corps = r.body.string()
                val valeur = lire(corps)   // illisible : on garde l'ancienne copie
                val tmp = File(dossier, copie.name + ".tmp")
                tmp.writeText(corps); tmp.renameTo(copie)
                prefs.edit().putString(chemin, r.header("ETag")).apply()
                return Lu(valeur, true)
            }
        } catch (_: Exception) {
            return deLaCopie(false)
        }
    }
}
