package net.tandemtv.app.ecrans

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.StarBorder
import androidx.compose.material.icons.filled.SwapVert
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import java.time.Instant
import kotlinx.coroutines.launch
import net.tandemtv.app.donnees.Contenu
import net.tandemtv.app.donnees.Memoire
import net.tandemtv.coeur.Categorie
import net.tandemtv.coeur.Emission
import net.tandemtv.coeur.Formats
import net.tandemtv.coeur.Site
import net.tandemtv.coeur.Video

/** Vrai des qu'on a fait defiler : montre « Remonter en haut ». */
@Composable
private fun defile(etat: LazyListState): Boolean {
    val d by remember(etat) { derivedStateOf { etat.firstVisibleItemIndex > 1 } }
    return d
}

@Composable
private fun androidx.compose.foundation.layout.BoxScope.Remonter(etat: LazyListState) {
    val portee = rememberCoroutineScope()
    AnimatedVisibility(defile(etat), Modifier.align(Alignment.BottomEnd), fadeIn() + scaleIn(), fadeOut() + scaleOut()) {
        BoutonRemonter { portee.launch { if (etat.firstVisibleItemIndex > 12) etat.scrollToItem(12); etat.animateScrollToItem(0) } }
    }
}

@Composable
fun PucesCategories(categories: List<Categorie>, choisie: String?, choisir: (String?) -> Unit) {
    val etat = rememberLazyListState(maxOf(0, categories.indexOfFirst { it.slug == choisie }))
    LazyRow(state = etat, contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        item { Puce("Tout", choisie == null) { choisir(null) } }
        items(categories, key = { it.slug }) { c -> Puce(c.titre, choisie == c.slug) { choisir(if (choisie == c.slug) null else c.slug) } }
    }
}

/** L'onglet Videos : tout le catalogue, par categorie et par emission. */
@kotlin.OptIn(ExperimentalFoundationApi::class, ExperimentalMaterial3Api::class)
@Composable
fun VideosEcran() {
    val c = Contenu.catalogue
    var emission by rememberSaveable { mutableStateOf(Essais.filtre) }
    var categorie by rememberSaveable { mutableStateOf(Essais.categorie) }
    val liste = remember(c, emission, categorie) { c.filtrer(emission?.let(c::emission)?.let(c::videosDe) ?: c.videos, categorie) }
    val etat = rememberLazyListState()
    val portee = rememberCoroutineScope()
    var tire by remember { mutableStateOf(false) }
    fun haut() { portee.launch { etat.scrollToItem(0) } }
    Column(Modifier.fillMaxSize().background(Couleurs.Nuit)) {
        BarreTitre("Vidéos", actions = {
            BoutonIcone(Icons.Filled.GridView, "Toutes les émissions") { Nav.ouvrir(Page.Emissions) }
            BoutonIcone(Icons.Filled.Search, "Rechercher") { Nav.ouvrir(Page.Recherche) }
        }, retour = false)
        Column(Modifier.padding(vertical = 8.dp), Arrangement.spacedBy(10.dp)) {
            if (c.categories.isNotEmpty()) PucesCategories(remember(c) { c.categoriesDe(c.videos).map { it.first } }, categorie) { categorie = it; haut() }
            LazyRow(
                state = rememberLazyListState(maxOf(0, c.emissions.indexOfFirst { it.slug == emission })),
                contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                item { Puce("Toutes les émissions", emission == null, petite = true) { emission = null; haut() } }
                items(c.emissions, key = { it.slug }) { e -> Puce(e.titre, emission == e.slug, petite = true) { emission = e.slug; haut() } }
            }
        }
        PullToRefreshBox(tire, { portee.launch { tire = true; Contenu.charger(); tire = false } }, Modifier.weight(1f)) {
            LazyColumn(Modifier.fillMaxSize(), etat, PaddingValues(top = 8.dp, bottom = 20.dp), verticalArrangement = Arrangement.spacedBy(22.dp)) {
                if (c.videos.isEmpty()) item { EtatVide("Les vidéos n'ont pas pu être chargées.") }
                else if (liste.isEmpty()) item { Txt("Aucune vidéo dans cette catégorie.", couleur = Couleurs.Second, modifier = Modifier.padding(16.dp)) }
                items(liste, key = { it.id }) { GrandeCarteVideo(it) }
            }
            Remonter(etat)
        }
    }
}

// --- Emissions ---------------------------------------------------------------------------

@Composable
fun EmissionsEcran() {
    val c = Contenu.catalogue
    CadrePage("Émissions") {
        if (c.emissions.isEmpty()) EtatVide("Les émissions n'ont pas pu être chargées.")
        else LazyVerticalGrid(GridCells.Adaptive(150.dp), contentPadding = PaddingValues(16.dp), horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
            items(c.emissions.size, key = { c.emissions[it].slug }) { i ->
                val e = c.emissions[i]
                Column(Modifier.clickable { Nav.ouvrir(Page.Emission(e.slug)) }, Arrangement.spacedBy(5.dp)) {
                    Vignette(c.videosDe(e).firstOrNull()?.vignette ?: Site.url(e.image))
                    Txt(e.titre, 15, FontWeight.SemiBold, lignes = 2)
                    Txt("${e.nombre} vidéo${if (e.nombre > 1) "s" else ""}", 12, couleur = Couleurs.Second)
                }
            }
        }
    }
}

private enum class Tri(val nom: String) { RECENTES("Les plus récentes"), ANCIENNES("Les plus anciennes"), VUES("Les plus vues") }

@Composable
fun EmissionEcran(slug: String) {
    val c = Contenu.catalogue
    val e = c.emission(slug) ?: return CadrePage("Émission") { EtatVide("Cette émission est introuvable.") }
    val toutes = remember(c, slug) { c.videosDe(e) }
    var recherche by rememberSaveable { mutableStateOf("") }
    var tri by rememberSaveable { mutableStateOf(Tri.RECENTES) }
    var categorie by rememberSaveable { mutableStateOf<String?>(null) }
    var menu by remember { mutableStateOf(false) }
    val liste = remember(toutes, recherche, tri, categorie) {
        val l = c.chercherDans(c.filtrer(toutes, categorie), recherche)
        when (tri) {
            Tri.RECENTES -> l.sortedByDescending { it.date ?: Instant.EPOCH }
            Tri.ANCIENNES -> l.sortedBy { it.date ?: Instant.EPOCH }
            Tri.VUES -> l.sortedByDescending { it.vues }
        }
    }
    val categories = remember(toutes) { c.categoriesDe(toutes).filter { it.second >= 2 }.map { it.first } }
    val etat = rememberLazyListState()
    Box(Modifier.fillMaxSize().background(Couleurs.Nuit)) {
        LazyColumn(Modifier.fillMaxSize().imePadding(), etat, PaddingValues(bottom = 20.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
            item("entete") {
                Box(Modifier.fillMaxWidth().height(300.dp).clipToBounds()) {
                    toutes.firstOrNull()?.let { ImageHD(it, Modifier.fillMaxSize()) }
                    Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0f to Color.Black.copy(alpha = 0.55f), 0.3f to Color.Transparent, 0.45f to Color.Transparent, 1f to Couleurs.Nuit)))
                    Column(Modifier.align(Alignment.BottomStart).padding(horizontal = 16.dp), Arrangement.spacedBy(3.dp)) {
                        Etiquette("ÉMISSION")
                        Txt(e.titre, 28, FontWeight.Black)
                        Txt("${toutes.size} vidéo${if (toutes.size > 1) "s" else ""}", couleur = Couleurs.Second)
                    }
                }
            }
            if (toutes.size > 5) item("outils") {
                Row(Modifier.padding(horizontal = 16.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
                    ChampRecherche(recherche, "Un sujet, un invité…", Modifier.weight(1f)) { recherche = it }
                    Box {
                        Box(Modifier.size(42.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.12f)).clickable { menu = true }, Alignment.Center) { Icon(Icons.Filled.SwapVert, "Trier : ${tri.nom}", tint = Color.White) }
                        DropdownMenu(menu, { menu = false }) {
                            for (t in Tri.entries) DropdownMenuItem({ Txt(t.nom, 16) }, { tri = t; menu = false }, trailingIcon = { if (t == tri) Icon(Icons.Filled.Check, null, tint = Couleurs.Ciel) })
                        }
                    }
                }
            }
            if (toutes.size > 5 && categories.size >= 2) item("categories") { PucesCategories(categories, categorie) { categorie = it } }
            if (liste.isEmpty()) item("rien") {
                Txt(if (recherche.isEmpty()) "Aucune vidéo dans cette catégorie." else "Aucune vidéo ne correspond à « $recherche ».", couleur = Couleurs.Second, modifier = Modifier.padding(horizontal = 16.dp))
            }
            items(liste, key = { it.id }) { GrandeCarteVideo(it) }
        }
        BarreTitre("", actions = {
            val suivie = Memoire.suit(slug)
            BoutonIcone(if (suivie) Icons.Filled.Star else Icons.Filled.StarBorder, if (suivie) "Ne plus suivre" else "Suivre l'émission", if (suivie) Color(0xFFFFD60A) else Color.White) { Memoire.basculerSuivi(slug) }
            BoutonAlerte("e:$slug")
        }, fond = if (defile(etat)) Couleurs.Nuit else Color.Transparent)
        Remonter(etat)
    }
}

/** La grande vignette, ou la normale si YouTube n'a pas la grande. */
@Composable
fun ImageHD(v: Video, modifier: Modifier) {
    var hd by remember(v.id) { mutableStateOf(true) }
    AsyncImage(if (hd) v.vignetteHD else v.vignette, null, modifier, contentScale = ContentScale.Crop, onError = { hd = false })
}

// --- Recherche ------------------------------------------------------------------------------

@Composable
fun RechercheEcran() {
    var texte by rememberSaveable { mutableStateOf("") }
    val c = Contenu.catalogue
    val trouvees = remember(c, texte) { c.rechercher(texte).take(80) }
    CadrePage("Recherche") {
        Column(Modifier.imePadding()) {
            ChampRecherche(texte, "Un invité, un sujet…", Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) { texte = it }
            if (trouvees.isEmpty()) Column(Modifier.fillMaxWidth().padding(top = 80.dp), Arrangement.spacedBy(8.dp), Alignment.CenterHorizontally) {
                Icon(Icons.Filled.Search, null, Modifier.size(44.dp), Couleurs.Second)
                Txt(if (texte.isBlank()) "Rechercher" else "Aucun résultat pour « $texte »", 20, FontWeight.Bold, centre = true)
                if (texte.isBlank()) Txt("Un invité, un sujet, une émission…", couleur = Couleurs.Second)
            } else LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) { items(trouvees, key = { it.id }) { LigneVideo(it) } }
        }
    }
}

// --- Deja regardees et « Ma liste » -------------------------------------------------------------

@Composable
fun HistoriqueEcran() {
    val c = Contenu.catalogue
    val m = Memoire
    var recherche by rememberSaveable { mutableStateOf("") }
    var confirmer by remember { mutableStateOf(false) }
    val liste = remember(c, m.maListe) { m.maListe.mapNotNull(c::video) }
    val vues = remember(c, m.historique, recherche) { c.chercherDans(m.historique.mapNotNull(c::video), recherche) }
    CadrePage("Déjà regardées", actions = {
        if (m.historique.isNotEmpty()) TextButton({ confirmer = true }) { Txt("Effacer", 15, FontWeight.SemiBold, Couleurs.Accent) }
    }) {
        LazyColumn(Modifier.fillMaxSize().imePadding(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            if (liste.isNotEmpty() && recherche.isEmpty()) {
                item("tl") { Titre("Ma liste") }
                items(liste, key = { "l-${it.id}" }) { LigneVideo(it) }
            }
            item("tv") { Titre("Déjà regardées", modifier = Modifier.padding(top = if (liste.isEmpty()) 0.dp else 12.dp)) }
            if (m.historique.size > 5) item("champ") { ChampRecherche(recherche, "Retrouver une vidéo…", Modifier.fillMaxWidth()) { recherche = it } }
            if (vues.isEmpty()) item("rien") { Txt(if (recherche.isEmpty()) "Les vidéos que vous ouvrez apparaîtront ici." else "Aucune vidéo ne correspond.", couleur = Couleurs.Second) }
            items(vues, key = { "v-${it.id}" }) { v ->
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) { LigneVideo(v); Avancement(v, m.positions[v.id] ?: 0.0) }
            }
        }
    }
    if (confirmer) AlertDialog(
        { confirmer = false }, confirmButton = { TextButton({ m.effacerHistorique(); confirmer = false }) { Txt("Effacer", 15, FontWeight.Bold, Couleurs.Rouge) } },
        dismissButton = { TextButton({ confirmer = false }) { Txt("Annuler", 15, couleur = Couleurs.Accent) } },
        title = { Txt("Effacer l'historique ?", 20, FontWeight.Bold) }, text = { Txt("Ma liste est conservée.") },
    )
}

@Composable
private fun Avancement(v: Video, position: Double) {
    if (v.duree <= 0 || position <= 0) return
    if (position / v.duree > 0.95 || position > v.duree - 60) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        Icon(Icons.Filled.CheckCircle, null, Modifier.size(14.dp), Couleurs.Ciel); Txt("Vue en entier", 11, FontWeight.SemiBold, Couleurs.Ciel)
    } else Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        BarreAvancement((position / v.duree).toFloat(), Modifier.width(140.dp)); Txt("Reprendre à ${Formats.minutes(position)}", 11, couleur = Couleurs.Second)
    }
}
