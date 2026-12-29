package net.tandemtv.app.ecrans

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.pager.VerticalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Notes
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import kotlinx.coroutines.awaitCancellation
import net.tandemtv.app.donnees.Contenu
import net.tandemtv.app.lecteur.LecteurAudio
import net.tandemtv.app.lecteur.Tele
import net.tandemtv.coeur.Flash

/**
 * Le Flash Info plein ecran, a faire defiler du pouce. Chaque page joue sa
 * video avec le son ; la suivante attend son tour.
 */
@kotlin.OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FlashVertical(depart: Int = 0, fermer: (() -> Unit)? = null) {
    val editions = Contenu.catalogue.flashs
    var texte by remember { mutableStateOf<Flash?>(null) }
    LaunchedEffect(Unit) { if (LecteurAudio.actif) LecteurAudio.pause() }
    Box(Modifier.fillMaxSize().background(Color.Black)) {
        if (editions.isEmpty()) Box(Modifier.fillMaxSize(), Alignment.Center) { EtatVide("Aucun Flash Info pour le moment.") }
        else {
            val pages = rememberPagerState(depart.coerceIn(0, editions.lastIndex)) { editions.size }
            VerticalPager(pages, key = { editions[it].slug }) { i -> PageFlash(editions[i], pages.settledPage == i) { texte = editions[i] } }
        }
        Row(Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 16.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Filled.Bolt, null, Modifier.size(20.dp), Color.White)
            Txt("FLASH INFO", 15, FontWeight.Black, modifier = Modifier.weight(1f).padding(start = 4.dp))
            if (fermer != null) Box(Modifier.size(42.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.15f)).clickable(onClick = fermer), Alignment.Center) { Icon(Icons.Filled.Close, "Fermer", tint = Color.White) }
        }
    }
    texte?.let { f ->
        ModalBottomSheet({ texte = null }, containerColor = Couleurs.Nuit) {
            Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(bottom = 30.dp)) { TexteFlash(f, sansLecture = true) }
        }
    }
}

@Composable
private fun PageFlash(f: Flash, active: Boolean, lireLeTexte: () -> Unit) {
    val contexte = LocalContext.current
    val vie = LocalLifecycleOwner.current.lifecycle
    var p by remember { mutableStateOf<ExoPlayer?>(null) }
    var pause by remember { mutableStateOf(false) }
    var erreur by remember { mutableStateOf(false) }
    // Un seul lecteur a la fois : celui de la page affichee.
    if (active && f.media != null) DisposableEffect(f.slug) {
        val l = Tele.lecteur(contexte, f.media!!, son = true)
        l.addListener(object : Player.Listener { override fun onPlayerError(x: PlaybackException) { erreur = true } })
        l.prepare(); l.play()
        p = l; pause = false; erreur = false
        onDispose { p = null; l.release() }
    }
    LaunchedEffect(p, vie) {
        val l = p ?: return@LaunchedEffect
        vie.repeatOnLifecycle(Lifecycle.State.STARTED) { if (!pause) l.play(); try { awaitCancellation() } finally { l.pause() } }
    }
    // Radio ou Flash lance d'ailleurs (ecouteurs, voiture) : la video se tait.
    LaunchedEffect(LecteurAudio.enLecture) { if (LecteurAudio.enLecture) { p?.pause(); pause = true } }
    Column(
        Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Couleurs.Marine, Color(0xFF0D0630), Color.Black))).statusBarsPadding().padding(horizontal = 20.dp).padding(top = 56.dp, bottom = 14.dp),
    ) {
        Column(Modifier.weight(1f), Arrangement.spacedBy(18.dp, Alignment.CenterVertically)) {
            Box(
                Modifier.fillMaxWidth().aspectRatio(16f / 9).clip(RoundedCornerShape(16.dp)).background(Color.Black).clickable {
                    p?.let { if (it.isPlaying) { it.pause(); pause = true } else { if (it.playbackState == Player.STATE_ENDED) it.seekTo(0); it.prepare(); it.play(); pause = false; erreur = false } }
                },
                Alignment.Center,
            ) {
                if (p != null) VueVideo(p, commandes = false, modifier = Modifier.fillMaxSize())
                if (erreur) Txt("Lecture impossible pour le moment.\nTouchez pour réessayer.", couleur = Color.White, centre = true)
                else if (pause) Icon(Icons.Filled.PlayArrow, "Lecture", Modifier.size(64.dp), Color.White.copy(alpha = 0.9f))
            }
            Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                Etiquette(f.intitule().uppercase())
                f.titres.take(4).forEach { Txt(it, 20, FontWeight.Bold) }
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Row(Modifier.clip(RoundedCornerShape(8.dp)).clickable(onClick = lireLeTexte).padding(8.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
                Icon(Icons.AutoMirrored.Filled.Notes, null, tint = Color.White); Txt("Lire le texte", 17, FontWeight.SemiBold)
            }
            Spacer(Modifier.weight(1f))
            BoutonIcone(Icons.Filled.Share, "Partager") { partagerFlash(contexte, f) }
        }
    }
}

private fun partagerFlash(c: android.content.Context, f: Flash) = Nav.partager(c, "", "https://www.tandemtv.net/flash-info/#e-${f.slug}")

/** Une edition ouverte depuis une notification : ecoute et texte. */
@Composable
fun FlashFiche(slug: String) {
    val c = Contenu.catalogue
    val contexte = LocalContext.current
    val f = c.flashs.firstOrNull { it.slug == slug } ?: c.dernierFlash ?: return CadrePage("Flash Info") { EtatVide("Aucun Flash Info pour le moment.") }
    CadrePage("Flash Info", actions = { BoutonIcone(Icons.Filled.Share, "Partager") { partagerFlash(contexte, f) } }) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) { TexteFlash(f) }
    }
}

@Composable
private fun TexteFlash(f: Flash, sansLecture: Boolean = false) = Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
    Row(verticalAlignment = Alignment.CenterVertically) { Icon(Icons.Filled.Bolt, null, Modifier.size(16.dp), Couleurs.Rouge); Etiquette("FLASH INFO") }
    Txt(f.intitule(), 22, FontWeight.Bold)
    if (f.duree > 0) Txt("${f.duree / 60} min ${f.duree % 60} s · présenté par Lia Netter", 13, couleur = Couleurs.Second)
    if (f.media != null && !sansLecture) {
        val joue = LecteurAudio.joue(f)
        GrosBouton(if (joue) "Pause" else "Écouter ce Flash", if (joue) Icons.Filled.Pause else Icons.Filled.PlayArrow, Couleurs.Bleu, Modifier.fillMaxWidth()) {
            if ((LecteurAudio.source as? LecteurAudio.Source.Edition)?.flash?.slug == f.slug) LecteurAudio.basculer() else LecteurAudio.ecouter(f)
        }
    }
    Txt("Les titres", 17, FontWeight.SemiBold)
    f.titres.forEach { Ligne(it, Couleurs.Rouge) }
    HorizontalDivider(color = Color.White.copy(alpha = 0.15f))
    f.paragraphes.forEach { Txt(it, 17, interligne = 1.45.em) }
}

@Composable
private fun Ligne(texte: String, couleur: Color) = Row(horizontalArrangement = Arrangement.spacedBy(9.dp)) {
    Box(Modifier.padding(top = 8.dp).size(6.dp).background(couleur, CircleShape)); Txt(texte, 17)
}
