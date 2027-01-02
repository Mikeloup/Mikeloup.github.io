package net.tandemtv.app.ecrans

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.OpenInNew
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import coil3.compose.AsyncImage
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.face.FaceDetection
import java.time.Instant
import kotlin.coroutines.resume
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import net.tandemtv.app.donnees.Contenu
import net.tandemtv.app.donnees.Reseau
import net.tandemtv.coeur.Partenaire
import net.tandemtv.coeur.Personne
import net.tandemtv.coeur.Portraits
import net.tandemtv.coeur.Site
import net.tandemtv.coeur.simplifier

/** Un chroniqueur : de Tandem TV (derniere video) ou partenaire (dernier passage a l'antenne). */
private class Chroniqueur(val nom: String, val date: Instant, val personne: Personne?, val partenaire: Partenaire?)

@Composable
private fun chroniqueurs(): List<Chroniqueur> {
    val c = Contenu.catalogue
    val partenaires = Contenu.partenaires
    LaunchedEffect(Unit) { Contenu.chargerPartenaires() }
    return remember(c, partenaires) {
        (c.personnes.filter { it.equipe }.map { Chroniqueur(it.nom, c.videosDe(it).firstOrNull()?.date ?: Instant.EPOCH, it, null) } +
            partenaires.map { Chroniqueur(it.nom, it.dernier, null, it) }).sortedByDescending { it.date }
    }
}

@Composable
fun InvitesEcran() {
    val c = Contenu.catalogue
    var recherche by rememberSaveable { mutableStateOf("") }
    val equipe = chroniqueurs()
    val invites = remember(c) {
        val ordre = java.text.Collator.getInstance(java.util.Locale.FRENCH)
        c.personnes.filter { !it.equipe }.sortedWith { a, b -> ordre.compare(a.nom, b.nom) }
    }
    val t = simplifier(recherche)
    CadrePage("Invités et intervenants") {
        LazyVerticalGrid(
            GridCells.Adaptive(150.dp), Modifier.fillMaxSize().imePadding(), contentPadding = PaddingValues(16.dp),
            horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            fun large(cle: String, contenu: @Composable () -> Unit) = item(cle, span = { GridItemSpan(maxLineSpan) }) { contenu() }
            large("champ") { ChampRecherche(recherche, "Un nom", Modifier.fillMaxWidth()) { recherche = it } }
            if (c.personnes.isEmpty()) large("attente") { Attente() }
            if (t.isEmpty()) {
                if (equipe.isNotEmpty()) {
                    large("t1") { Titre("Chroniqueurs", 22) }
                    items(minOf(10, equipe.size), key = { "c-${equipe[it].nom}" }) { CarteChroniqueur(equipe[it]) }
                    if (equipe.size > 10) large("tous") { TextButton({ Nav.ouvrir(Page.Chroniqueurs) }) { Txt("Voir tous les chroniqueurs", 15, FontWeight.SemiBold, Couleurs.Ciel) } }
                }
                if (invites.isNotEmpty()) {
                    large("t2") { Titre("Invités", 22) }
                    items(invites.size, key = { "i-${invites[it].slug}" }) { CartePersonne(invites[it]) }
                }
            } else {
                val trouves = c.personnes.filter { t in simplifier("${it.nom} ${it.role}") }
                items(trouves.size, key = { "r-${trouves[it].slug}" }) { CartePersonne(trouves[it]) }
                if (trouves.isEmpty()) large("rien") { Txt("Personne à ce nom.", couleur = Couleurs.Second) }
            }
        }
    }
}

@Composable
fun ChroniqueursEcran() {
    val tous = chroniqueurs()
    CadrePage("Chroniqueurs") {
        LazyVerticalGrid(GridCells.Adaptive(150.dp), contentPadding = PaddingValues(16.dp), horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
            items(tous.size) { CarteChroniqueur(tous[it]) }
        }
    }
}

@Composable
private fun CarteNom(nom: String, qualite: String, action: () -> Unit, image: @Composable () -> Unit) =
    Column(Modifier.clickable(onClick = action), Arrangement.spacedBy(3.dp)) {
        Box(Modifier.fillMaxWidth().aspectRatio(1f).clip(RoundedCornerShape(12.dp))) { image() }
        Txt(nom, 15, FontWeight.Bold, lignes = 2, modifier = Modifier.padding(top = 3.dp))
        if (qualite.isNotEmpty()) Txt(qualite, 12, couleur = Color.White.copy(alpha = 0.65f))
    }

/** Fond rouge Tandem pour l'equipe, bordeaux pour les partenaires. */
@Composable
private fun CarteChroniqueur(x: Chroniqueur) {
    x.personne?.let { p -> CarteNom(p.nom, "Chroniqueur Tandem TV", { Nav.ouvrir(Page.Personne(p.slug)) }) { Portrait(p, Modifier.fillMaxSize(), Couleurs.Rouge) } }
    x.partenaire?.let { p -> CarteNom(p.nom, "Chroniqueur Partenaire", { Nav.ouvrir(Page.Partenaire(p.id)) }) { ImagePartenaire(p, Modifier.fillMaxSize()) } }
}

@Composable
private fun CartePersonne(p: Personne) = CarteNom(p.nom, "", { Nav.ouvrir(Page.Personne(p.slug)) }) { Portrait(p, Modifier.fillMaxSize()) }

@Composable
private fun ImagePartenaire(p: Partenaire, modifier: Modifier) = Box(modifier.background(Color(0xFF9E1740)), Alignment.Center) {
    Txt(p.initiales, 34, FontWeight.Black, Color.White.copy(alpha = 0.55f))
    AsyncImage(p.portrait ?: Site.url(p.image), p.nom, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
}

@Composable
fun PartenaireEcran(id: String) {
    val p = Contenu.partenaires.firstOrNull { it.id == id } ?: return CadrePage("Partenaire") { Attente() }
    val contexte = LocalContext.current
    CadrePage(p.nom) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), Arrangement.spacedBy(16.dp)) {
            ImagePartenaire(p, Modifier.align(Alignment.CenterHorizontally).width(260.dp).aspectRatio(1f).clip(RoundedCornerShape(16.dp)))
            Titre(p.nom, 26)
            Txt((if (p.emission == p.nom) "Partenaire" else "${p.emission} · partenaire") + " diffusé sur Tandem TV", 12, FontWeight.SemiBold, Couleurs.Ciel)
            if (p.description.isNotEmpty()) Txt(p.description, 17, couleur = Color.White.copy(alpha = 0.9f))
            if (p.lien.isNotEmpty()) GrosBouton(if ("instagram" in p.lien) "Voir sur Instagram" else "Voir la chaîne YouTube", Icons.Filled.OpenInNew, Couleurs.Bleu, Modifier.fillMaxWidth()) { Nav.dehors(contexte, p.lien) }
        }
    }
}

@Composable
fun PersonneEcran(slug: String) {
    val c = Contenu.catalogue
    val p = c.personne(slug) ?: return CadrePage("Invité") { EtatVide("Cette personne est introuvable.") }
    val videos = remember(c, slug) { c.videosDe(p) }
    CadrePage(p.nom, actions = { BoutonAlerte("p:$slug") }) {
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Portrait(p, Modifier.size(110.dp).clip(CircleShape).border(2.dp, Couleurs.Ciel.copy(alpha = 0.6f), CircleShape))
                    Column(Modifier.weight(1f), Arrangement.spacedBy(5.dp)) {
                        Titre(p.nom, 26)
                        if (p.role.isNotEmpty()) Txt(p.role, 15, couleur = Color.White.copy(alpha = 0.75f))
                        Txt("${videos.size} vidéo${if (videos.size > 1) "s" else ""} sur Tandem TV", 12, FontWeight.SemiBold, Couleurs.Ciel)
                    }
                }
            }
            if (p.texte.isNotEmpty()) item { Txt(p.texte, 17, couleur = Color.White.copy(alpha = 0.9f), interligne = 1.4.em) }
            if (p.presente.isNotEmpty()) item { Column(verticalArrangement = Arrangement.spacedBy(5.dp)) { Etiquette("PRÉSENTE"); Txt(p.presente.joinToString(" · "), 15, FontWeight.SemiBold) } }
            if (videos.isNotEmpty()) item { Txt("Ses passages à l'antenne", 17, FontWeight.SemiBold) }
            items(videos, key = { it.id }) { LigneVideo(it) }
        }
    }
}

// --- Portraits ------------------------------------------------------------------------------

/**
 * Le portrait valide, sinon la photo du site, sinon le visage decoupe dans la
 * vignette d'une de ses videos, sinon ses initiales.
 */
@Composable
fun Portrait(p: Personne, modifier: Modifier, fond: Color = Couleurs.Marine, taille: Int = 34) {
    val c = Contenu.catalogue
    var image by remember(p.slug) { mutableStateOf<Bitmap?>(null) }
    var fini by remember(p.slug) { mutableStateOf(false) }
    LaunchedEffect(p.slug) {
        val directes = listOfNotNull(Portraits.url(p.slug), Site.url(p.photo))
        image = directes.firstNotNullOfOrNull { Visages.image(it, recadrer = false) }
            ?: c.videosDe(p).take(4).firstNotNullOfOrNull { Visages.image(it.vignette, recadrer = true) }
        fini = true
    }
    Box(modifier.background(fond), Alignment.Center) {
        val i = image
        if (i != null) Image(i.asImageBitmap(), p.nom, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
        else if (fini) Txt(p.initiales, taille, FontWeight.Black, Color.White.copy(alpha = 0.55f), lignes = 1)
    }
}

/** Telecharge et, au besoin, recadre sur le plus grand visage. Garde en memoire. */
private object Visages {
    private val gardees = LruCache<String, Bitmap>(80)
    private val echecs = HashSet<String>()
    private val tour = Mutex()   // une analyse a la fois
    private val detecteur by lazy { FaceDetection.getClient() }

    suspend fun image(url: String, recadrer: Boolean): Bitmap? {
        val cle = if (recadrer) "$url#v" else url
        gardees.get(cle)?.let { return it }
        if (cle in echecs) return null
        val o = Reseau.octets(url) ?: return null
        val r = withContext(Dispatchers.Default) {
            val b = BitmapFactory.decodeByteArray(o, 0, o.size) ?: return@withContext null
            if (recadrer) tour.withLock { visage(b) } else if (b.width > 600) Bitmap.createScaledBitmap(b, 600, 600 * b.height / b.width, true) else b
        }
        if (r != null) gardees.put(cle, r) else echecs += cle
        return r
    }

    private suspend fun visage(b: Bitmap): Bitmap? {
        val f = suspendCancellableCoroutine { suite ->
            detecteur.process(InputImage.fromBitmap(b, 0)).addOnCompleteListener { t -> suite.resume(if (t.isSuccessful) t.result else emptyList()) }
        }.map { it.boundingBox }.maxByOrNull { it.width() } ?: return null
        if (f.width() < b.width * 0.06) return null
        val cote = minOf(maxOf(f.width(), f.height()) * 2, b.width, b.height)
        val x = (f.centerX() - cote / 2).coerceIn(0, b.width - cote)
        val y = (f.centerY() - cote / 2 - (cote * 0.06).toInt()).coerceIn(0, b.height - cote)
        return Bitmap.createBitmap(b, x, y, cote, cote)
    }
}
