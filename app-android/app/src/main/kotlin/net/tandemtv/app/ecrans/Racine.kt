package net.tandemtv.app.ecrans

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.DirectionsCar
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.filled.Sensors
import androidx.compose.material.icons.filled.Tv
import androidx.compose.material.icons.filled.VideoLibrary
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import kotlinx.coroutines.launch
import net.tandemtv.app.MainActivity
import net.tandemtv.app.donnees.Memoire
import net.tandemtv.app.donnees.Notifications

/** Reglages de lancement pour les essais et les captures (versions d'essai seulement). */
object Essais {
    var filtre: String? = null
    var categorie: String? = null
}

/**
 * Demande l'autorisation d'Android, seulement quand l'utilisateur dit oui dans
 * l'app. Rend une fonction : demander { accorde -> … }.
 */
@Composable
fun demanderNotifications(): ((Boolean) -> Unit) -> Unit {
    val c = LocalContext.current
    var suite by remember { mutableStateOf<(Boolean) -> Unit>({}) }
    val question = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        Memoire.prefs.edit().putBoolean("notifDemandee", true).apply()
        if (ok) Notifications.accepter(c)
        suite(ok)
    }
    return { apres ->
        suite = apres
        val accordee = Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        Notifications.relire(c)
        when {
            accordee && Notifications.autorisees -> { Notifications.accepter(c); apres(true) }
            // Coupees dans les parametres, ou refusees deux fois : seul le telephone peut changer d'avis.
            accordee || (Memoire.prefs.getBoolean("notifDemandee", false) && (c as? MainActivity)?.let { !ActivityCompat.shouldShowRequestPermissionRationale(it, Manifest.permission.POST_NOTIFICATIONS) } == true) -> {
                Notifications.ouvrirReglages(c); apres(false)
            }
            else -> question.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }
}

/** Vrai quand l'app est reduite a la petite fenetre de la TV : on ne montre que l'image. */
val LocalPetiteFenetre = androidx.compose.runtime.compositionLocalOf { false }

@Composable
fun Racine() {
    val garde = rememberSaveableStateHolder()
    val pip = LocalPetiteFenetre.current
    BackHandler(Nav.pile.isNotEmpty() || Nav.onglet != Onglet.ACCUEIL || Nav.flashPleinEcran != null) { Nav.retour() }
    Box(Modifier.fillMaxSize().background(Couleurs.Nuit)) {
        Column {
            Box(Modifier.weight(1f)) {
                data class Lieu(val onglet: Onglet, val rang: Int, val page: Page?)
                AnimatedContent(
                    Lieu(Nav.onglet, Nav.pile.size, Nav.pile.lastOrNull()), label = "pages",
                    transitionSpec = {
                        if (initialState.onglet != targetState.onglet) fadeIn(tween(120)) togetherWith fadeOut(tween(120))
                        else {
                            val sens = if (targetState.rang >= initialState.rang) 1 else -1
                            (slideInHorizontally(tween(260)) { it / 4 * sens } + fadeIn(tween(200))) togetherWith (slideOutHorizontally(tween(260)) { -it / 4 * sens } + fadeOut(tween(160)))
                        }
                    },
                ) { l -> garde.SaveableStateProvider("${l.onglet}-${l.rang}-${l.page}") { if (l.page == null) RacineOnglet(l.onglet) else Destination(l.page) } }
            }
            // Pas de mini lecteur la ou l'on regarde ou ecoute deja en grand.
            if (!pip && (Nav.pile.isNotEmpty() || (Nav.onglet != Onglet.ANTENNE && Nav.onglet != Onglet.FLASH))) MiniLecteur()
            if (!pip) BarreOnglets()
        }
        Nav.flashPleinEcran?.let { i -> Box(Modifier.fillMaxSize().background(Color.Black).navigationBarsPadding()) { FlashVertical(i) { Nav.flashPleinEcran = null } } }
        if (Nav.bienvenue) PremierLancement()
    }
}

@Composable
private fun RacineOnglet(o: Onglet) = when (o) {
    Onglet.ACCUEIL -> AccueilEcran()
    Onglet.ANTENNE -> AntenneEcran()
    Onglet.VIDEOS -> VideosEcran()
    Onglet.FLASH -> if (Nav.flashPleinEcran == null) FlashVertical() else Unit
    Onglet.PLUS -> PlusEcran()
}

@Composable
private fun Destination(p: Page) = when (p) {
    is Page.Video -> VideoEcran(p.id)
    is Page.Emission -> EmissionEcran(p.slug)
    is Page.Personne -> PersonneEcran(p.slug)
    is Page.Partenaire -> PartenaireEcran(p.id)
    is Page.Flash -> FlashFiche(p.slug)
    is Page.Sujet -> SujetEcran(p.slug)
    is Page.Media -> MediaEcran(p.id)
    is Page.Texte -> PageTexteEcran(p.slug)
    Page.Top10 -> Top10Ecran()
    Page.Historique -> HistoriqueEcran()
    Page.Emissions -> EmissionsEcran()
    Page.Recherche -> RechercheEcran()
    Page.Grille -> GrilleEcran()
    Page.Revue -> RevueEcran()
    Page.Invites -> InvitesEcran()
    Page.Chroniqueurs -> ChroniqueursEcran()
    Page.Sujets -> SujetsEcran()
    Page.Medias -> MediasEcran()
    Page.APropos -> AProposEcran()
    Page.Reglages -> ReglagesEcran()
    Page.MesAlertes -> MesAlertesEcran()
}

@Composable
private fun BarreOnglets() = Column(Modifier.background(Color(0xFF110C28))) {
    HorizontalDivider(color = Color.White.copy(alpha = 0.08f))
    Row(Modifier.fillMaxWidth().navigationBarsPadding().height(56.dp)) {
        for (o in Onglet.entries) {
            val actif = o == Nav.onglet
            val teinte = if (actif) Couleurs.Accent else Color.White.copy(alpha = 0.6f)
            Column(
                Modifier.weight(1f).fillMaxHeight().clickable { Nav.choisir(o) }.semantics { selected = actif }, Arrangement.Center, Alignment.CenterHorizontally,
            ) {
                Icon(
                    when (o) {
                        Onglet.ACCUEIL -> Icons.Filled.Home
                        Onglet.ANTENNE -> Icons.Filled.Sensors
                        Onglet.VIDEOS -> Icons.Filled.VideoLibrary
                        Onglet.FLASH -> Icons.Filled.Bolt
                        Onglet.PLUS -> Icons.Filled.MoreHoriz
                    }, null, Modifier.size(25.dp), teinte,
                )
                Txt(o.titre, 11, if (actif) FontWeight.Bold else FontWeight.Medium, teinte, lignes = 1)
            }
        }
    }
}

// --- Accueil au premier lancement, une seule fois ---------------------------------------------

@Composable
private fun PremierLancement() {
    val pages = listOf(
        Triple(Icons.Filled.Tv, "Tandem TV", "La chaîne francophone d'Israël, sur Annatel canal 14 et ici, dans l'app."),
        Triple(Icons.Filled.DirectionsCar, "Tandem Radio", "La radio partout avec vous, et dans la voiture avec Android Auto."),
        Triple(Icons.Filled.Bolt, "Le Flash Info", "L'essentiel de l'actualité d'Israël, le matin, à midi et le soir."),
    )
    val etat = rememberPagerState { pages.size }
    val portee = rememberCoroutineScope()
    val demander = demanderNotifications()
    fun fini() {
        Memoire.prefs.edit().putBoolean("bienvenueVue", true).putBoolean("invitationNotifVue", true).apply()
        Nav.bienvenue = false
    }
    BackHandler { fini() }
    Column(
        Modifier.fillMaxSize().background(Couleurs.Nuit).clickable(remember { MutableInteractionSource() }, null) {}.statusBarsPadding().navigationBarsPadding().padding(bottom = 20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Logo(56.dp, Modifier.padding(top = 30.dp).height(56.dp))
        HorizontalPager(etat, Modifier.weight(1f)) { i ->
            Column(Modifier.fillMaxSize().padding(horizontal = 32.dp), Arrangement.spacedBy(22.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) {
                Icon(pages[i].first, null, Modifier.size(80.dp), if (i == 2) Couleurs.Rouge else Couleurs.Ciel)
                Txt(pages[i].second, 34, FontWeight.ExtraBold, centre = true, police = PoliceLogo)
                Txt(pages[i].third, 20, couleur = Color.White.copy(alpha = 0.85f), centre = true)
            }
        }
        Row(Modifier.padding(16.dp), Arrangement.spacedBy(8.dp)) {
            pages.indices.forEach { Box(Modifier.size(8.dp).background(if (it == etat.currentPage) Color.White else Color.White.copy(alpha = 0.3f), CircleShape)) }
        }
        val derniere = etat.currentPage == pages.lastIndex
        GrosBouton(if (derniere) "Recevoir les Flash Info" else "Continuer", null, Couleurs.RougeFond, Modifier.fillMaxWidth().padding(horizontal = 28.dp)) {
            if (derniere) demander { fini() } else portee.launch { etat.animateScrollToPage(etat.currentPage + 1) }
        }
        TextButton({ fini() }) { Txt(if (derniere) "Plus tard" else "Passer", 17, FontWeight.SemiBold, Couleurs.Second) }
    }
}
