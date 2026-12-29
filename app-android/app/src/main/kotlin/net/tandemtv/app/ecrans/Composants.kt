package net.tandemtv.app.ecrans

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.LiveTv
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.NotificationsNone
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.WifiOff
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import coil3.compose.AsyncImage
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import net.tandemtv.app.R
import net.tandemtv.app.donnees.Alertes
import net.tandemtv.app.donnees.Contenu
import net.tandemtv.app.lecteur.LecteurAudio
import net.tandemtv.coeur.Formats
import net.tandemtv.coeur.Video
import java.time.Instant

/** L'heure, toutes les `secondes`, et tout de suite au retour dans l'app. */
@Composable
fun horloge(secondes: Int = 30): Instant {
    var t by remember { mutableStateOf(Instant.now()) }
    val vie = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(vie) {
        vie.repeatOnLifecycle(Lifecycle.State.RESUMED) { while (true) { t = Instant.now(); delay(secondes * 1000L) } }
    }
    return t
}

// --- Cadre d'une page ---------------------------------------------------------

/** Titre et fleche retour, puis le contenu de la page. */
@Composable
fun CadrePage(titre: String, actions: @Composable RowScope.() -> Unit = {}, retour: Boolean = true, contenu: @Composable BoxScope.() -> Unit) {
    Column(Modifier.fillMaxSize().background(Couleurs.Nuit)) {
        BarreTitre(titre, actions, retour)
        Box(Modifier.weight(1f).fillMaxWidth(), content = contenu)
    }
}

@Composable
fun BarreTitre(titre: String, actions: @Composable RowScope.() -> Unit = {}, retour: Boolean = true, fond: Color = Couleurs.Nuit) =
    androidx.compose.runtime.CompositionLocalProvider(LocalSurImage provides (fond == Color.Transparent)) {
    Row(
        Modifier.fillMaxWidth().background(fond).statusBarsPadding().height(52.dp).padding(horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (retour) BoutonIcone(Icons.AutoMirrored.Filled.ArrowBack, "Retour") { Nav.retour() } else Spacer(Modifier.width(12.dp))
        Txt(titre, 18, FontWeight.Bold, modifier = Modifier.weight(1f).padding(horizontal = 6.dp).semantics { heading() }, lignes = 1)
        actions()
    }
}

@Composable
fun BoutonIcone(icone: ImageVector, description: String, couleur: Color = Color.White, taille: Dp = 24.dp, action: () -> Unit) =
    IconButton(onClick = action) {
        // Sur une image, un rond sombre garde l'icone lisible.
        val rond = if (LocalSurImage.current) Modifier.size(40.dp).background(Color.Black.copy(alpha = 0.45f), CircleShape) else Modifier
        Box(rond, Alignment.Center) { Icon(icone, description, Modifier.size(taille), couleur) }
    }

private val LocalSurImage = androidx.compose.runtime.staticCompositionLocalOf { false }

/** Cloche « Me prevenir ». */
@Composable
fun BoutonAlerte(suivi: String) {
    val demander = demanderNotifications()
    val oui = Alertes.suit(suivi)
    BoutonIcone(
        if (oui) Icons.Filled.Notifications else Icons.Filled.NotificationsNone,
        if (oui) "Ne plus me prévenir" else "Me prévenir des nouvelles vidéos", if (oui) Couleurs.Ciel else Color.White,
    ) {
        Alertes.basculer(suivi)
        if (Alertes.suit(suivi)) demander {}
    }
}

// --- Images ---------------------------------------------------------------------

@Composable
fun Vignette(url: String?, modifier: Modifier = Modifier, duree: String = "", rayon: Dp = 10.dp) {
    Box(modifier.aspectRatio(16f / 9).clip(RoundedCornerShape(rayon)).background(Couleurs.Marine.copy(alpha = 0.5f))) {
        Icon(Icons.Filled.LiveTv, null, Modifier.align(Alignment.Center).size(26.dp), Color.White.copy(alpha = 0.25f))
        AsyncImage(url, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
        if (duree.isNotEmpty()) Txt(
            duree, 11, FontWeight.Bold,
            modifier = Modifier.align(Alignment.BottomEnd).padding(6.dp).background(Color.Black.copy(alpha = 0.75f), RoundedCornerShape(4.dp))
                .padding(horizontal = 5.dp, vertical = 1.dp),
        )
    }
}

@Composable
fun Logo(hauteur: Dp, modifier: Modifier = Modifier) = Image(painterResource(R.drawable.logo), "Tandem TV", modifier.height(hauteur))

@Composable
fun PochetteRadio(modifier: Modifier = Modifier) =
    Image(painterResource(R.drawable.radio_pochette), "Tandem Radio", modifier, contentScale = ContentScale.Crop)

// --- Videos -----------------------------------------------------------------------

/** Deux vignettes entieres et le debut d'une troisieme : on voit qu'on peut faire defiler. */
@Composable
fun largeurRangee(): Dp {
    val l = with(LocalDensity.current) { LocalWindowInfo.current.containerSize.width.toDp() }
    return ((l - 70.dp) / 2).coerceIn(140.dp, 260.dp)
}

@Composable
fun CarteVideo(v: Video, largeur: Dp = largeurRangee(), action: () -> Unit = { Nav.ouvrir(Page.Video(v.id)) }) {
    Column(Modifier.width(largeur).clickable(onClick = action), Arrangement.spacedBy(5.dp)) {
        Vignette(v.vignette, duree = v.dureeLisible)
        Txt(v.titreCourt, 15, FontWeight.SemiBold, lignes = 2)
        Txt(v.emission, 12, couleur = Couleurs.Second, lignes = 1)
    }
}

@Composable
fun LigneVideo(v: Video, modifier: Modifier = Modifier) {
    Row(modifier.fillMaxWidth().clickable { Nav.ouvrir(Page.Video(v.id)) }.padding(vertical = 2.dp), Arrangement.spacedBy(12.dp)) {
        Vignette(v.vignette, Modifier.width(140.dp), v.dureeLisible, 8.dp)
        Column(Modifier.weight(1f), Arrangement.spacedBy(3.dp)) {
            Txt(v.titre, 15, FontWeight.SemiBold, lignes = 3)
            Txt(v.emission, 12, couleur = Couleurs.Second, lignes = 1)
            Txt(Formats.ilYA(v.date), 11, couleur = Couleurs.Tiers)
        }
    }
}

@Composable
fun GrandeCarteVideo(v: Video) {
    Column(Modifier.fillMaxWidth().clickable { Nav.ouvrir(Page.Video(v.id)) }.padding(horizontal = 16.dp), Arrangement.spacedBy(7.dp)) {
        Vignette(v.vignette, Modifier.fillMaxWidth(), v.dureeLisible, 14.dp)
        Txt(v.titre, 17, FontWeight.SemiBold, lignes = 2)
        Txt(listOf(v.emission, Formats.ilYA(v.date)).filter { it.isNotEmpty() }.joinToString(" · "), 12, couleur = Couleurs.Second, lignes = 1)
    }
}

// --- Rangees -------------------------------------------------------------------------

@Composable
fun VoirTout(action: () -> Unit) = Row(
    Modifier.clip(RoundedCornerShape(6.dp)).clickable(onClick = action).padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically,
) {
    Txt("Voir tout", 15, FontWeight.SemiBold, Couleurs.Ciel, lignes = 1)
    Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, Modifier.size(18.dp), Couleurs.Ciel)
}

@Composable
fun Rangee(titre: String, voirTout: (() -> Unit)? = null, espace: Dp = 10.dp, contenu: LazyListScope.() -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Titre(titre, modifier = Modifier.weight(1f).semantics { heading() }, lignes = 1)
            if (voirTout != null) VoirTout(voirTout)
        }
        LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(espace), content = contenu)
    }
}

fun LazyListScope.videos(liste: List<Video>, largeur: Dp? = null) =
    items(liste.size, key = { liste[it].id }) { i -> CarteVideo(liste[i], largeur ?: largeurRangee()) }

// --- Petits elements ---------------------------------------------------------------------

@Composable
fun Badge(texte: String, modifier: Modifier = Modifier) = Txt(
    texte, 9, FontWeight.Black, modifier = modifier.background(Couleurs.RougeFond, RoundedCornerShape(3.dp)).padding(horizontal = 5.dp, vertical = 2.dp), lignes = 1, espace = 0.5f,
)

/** Le point qui bat a cote de « A L'ANTENNE ». */
@Composable
fun PointVivant(couleur: Color = Color.White, taille: Dp = 8.dp) {
    val a by rememberInfiniteTransition("bat").animateFloat(1f, 0.3f, infiniteRepeatable(tween(900), RepeatMode.Reverse), "bat")
    Box(Modifier.size(taille).alpha(a).background(couleur, CircleShape))
}

@Composable
fun ALAntenne() = Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
    Box(Modifier.size(9.dp).background(Couleurs.Rouge, CircleShape))
    Etiquette("À L'ANTENNE")
}

@Composable
fun Puce(texte: String, choisie: Boolean, petite: Boolean = false, action: () -> Unit) = Txt(
    texte, if (petite) 13 else 15, FontWeight.SemiBold, if (choisie) Color.Black else Color.White,
    Modifier.clip(CircleShape).background(if (choisie) Color.White else Color.White.copy(alpha = 0.12f)).clickable(onClick = action)
        .padding(horizontal = if (petite) 11.dp else 14.dp, vertical = if (petite) 6.dp else 8.dp),
    lignes = 1,
)

/** Une grosse action colore : « Regarder la TV », « Lire l'article ». */
@Composable
fun GrosBouton(texte: String, icone: ImageVector?, couleur: Color, modifier: Modifier = Modifier, action: () -> Unit) = Row(
    modifier.clip(RoundedCornerShape(10.dp)).background(couleur).clickable(onClick = action).padding(horizontal = 8.dp, vertical = 12.dp),
    Arrangement.Center, Alignment.CenterVertically,
) {
    if (icone != null) { Icon(icone, null, Modifier.size(20.dp), Color.White); Spacer(Modifier.width(6.dp)) }
    Txt(texte, 16, FontWeight.SemiBold, lignes = 1)
}

/** Un lien bleu avec son icone. */
@Composable
fun LienIcone(texte: String, icone: ImageVector, action: () -> Unit) = Row(
    Modifier.clip(RoundedCornerShape(8.dp)).clickable(onClick = action).padding(vertical = 6.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically,
) {
    Icon(icone, null, Modifier.size(20.dp), Couleurs.Ciel)
    Txt(texte, 15, FontWeight.SemiBold, Couleurs.Ciel)
}

@Composable
fun Carte(modifier: Modifier = Modifier, rayon: Dp = 14.dp, contenu: @Composable () -> Unit) =
    Box(modifier.fillMaxWidth().clip(RoundedCornerShape(rayon)).background(Couleurs.Carte).padding(14.dp)) { contenu() }

@Composable
fun BarreAvancement(part: Float, modifier: Modifier = Modifier) = Box(modifier.height(4.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.25f))) {
    Box(Modifier.fillMaxHeight().fillMaxWidth(part.coerceIn(0f, 1f)).background(Couleurs.RougeFond))
}

@Composable
fun ChampRecherche(texte: String, invite: String, modifier: Modifier = Modifier, changer: (String) -> Unit) {
    val focus = LocalFocusManager.current
    Row(
        modifier.clip(CircleShape).background(Color.White.copy(alpha = 0.1f)).height(42.dp).padding(start = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Filled.Search, null, Modifier.size(20.dp), Couleurs.Second)
        Box(Modifier.weight(1f).padding(horizontal = 8.dp)) {
            if (texte.isEmpty()) Txt(invite, 15, couleur = Couleurs.Second, lignes = 1)
            BasicTextField(
                texte, changer, Modifier.fillMaxWidth(), singleLine = true, textStyle = TextStyle(Color.White, 15.sp),
                cursorBrush = SolidColor(Couleurs.Ciel), keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, imeAction = ImeAction.Search),
                keyboardActions = KeyboardActions(onSearch = { focus.clearFocus() }),
            )
        }
        if (texte.isNotEmpty()) BoutonIcone(Icons.Filled.Cancel, "Effacer", Couleurs.Second, 20.dp) { changer("") }
    }
}

@Composable
fun BoutonRemonter(modifier: Modifier = Modifier, action: () -> Unit) = Box(
    modifier.padding(end = 18.dp, bottom = 20.dp).shadow(8.dp, CircleShape).size(48.dp).background(Couleurs.Bleu, CircleShape).clip(CircleShape).clickable(onClick = action),
    Alignment.Center,
) { Icon(Icons.Filled.ArrowUpward, "Remonter en haut", tint = Color.White) }

@Composable
fun Attente(modifier: Modifier = Modifier) =
    Box(modifier.fillMaxWidth().padding(top = 40.dp), Alignment.Center) { CircularProgressIndicator(color = Color.White, strokeWidth = 3.dp) }

@Composable
fun EtatVide(texte: String) {
    val portee = rememberCoroutineScope()
    if (Contenu.catalogue.chargement) return Attente()
    Column(Modifier.fillMaxWidth().padding(40.dp), Arrangement.spacedBy(10.dp), Alignment.CenterHorizontally) {
        Icon(Icons.Filled.WifiOff, null, Modifier.size(36.dp), Couleurs.Second)
        Txt(texte, couleur = Couleurs.Second, centre = true)
        TextButton({ portee.launch { Contenu.charger() } }) { Txt("Réessayer", 15, FontWeight.Bold, Couleurs.Accent) }
    }
}

// --- Mini lecteur, au-dessus des onglets ---------------------------------------------------

@Composable
fun MiniLecteur() {
    val l = LecteurAudio
    if (l.source == null) return
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp).clip(RoundedCornerShape(14.dp)).background(Color(0xFF241D45))
            .clickable { if (l.source == LecteurAudio.Source.Direct) Nav.antenne(radio = true) }
            .padding(start = 12.dp, end = 2.dp, top = 6.dp, bottom = 6.dp),
        Arrangement.spacedBy(10.dp), Alignment.CenterVertically,
    ) {
        PochetteRadio(Modifier.size(40.dp).clip(RoundedCornerShape(6.dp)))
        Column(Modifier.weight(1f)) {
            Txt(l.titreAffiche, 15, FontWeight.Bold, lignes = 1)
            Txt(l.erreur ?: l.sousTitreAffiche, 12, couleur = if (l.erreur != null) Couleurs.Rouge else Couleurs.Second, lignes = 1)
        }
        BoutonIcone(if (l.actif) Icons.Filled.Pause else Icons.Filled.PlayArrow, if (l.actif) "Pause" else "Lecture", taille = 28.dp) { l.basculer() }
        BoutonIcone(Icons.Filled.Close, "Arrêter la lecture", Couleurs.Second, 20.dp) { l.arreter() }
    }
}

fun Modifier.contour(c: Color, rayon: Dp, epaisseur: Dp = 1.dp) = border(epaisseur, c, RoundedCornerShape(rayon))
