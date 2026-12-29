package net.tandemtv.app.ecrans

import android.icu.text.SimpleDateFormat
import android.icu.util.HebrewCalendar
import android.icu.util.ULocale
import android.view.TextureView
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.filled.Headphones
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import net.tandemtv.app.donnees.Contenu
import net.tandemtv.app.donnees.Reseau
import net.tandemtv.app.lecteur.LecteurAudio
import net.tandemtv.app.lecteur.MoteurHero
import net.tandemtv.app.lecteur.Tele
import net.tandemtv.coeur.Formats
import net.tandemtv.coeur.majuscule
import java.time.Instant
import java.util.Date

private val OMBRE = TextStyle(shadow = Shadow(Color.Black.copy(alpha = 0.6f), blurRadius = 14f))

private fun dateHebraique(t: Instant): String {
    val l = ULocale("fr_FR@calendar=hebrew")
    return SimpleDateFormat("d MMMM y", l).apply { calendar = HebrewCalendar(l) }.format(Date.from(t))
}

/** La TV en direct, en grand, sans le son, recadree sur les visages. */
@Composable
fun HeroDirect() {
    val maintenant = horloge(30)
    val catalogue = Contenu.catalogue
    val ant = remember(catalogue, maintenant) { catalogue.antenne(maintenant) }
    // Entre deux emissions passent des clips : on annonce la suivante.
    val suivante = if (ant.enCours == null) ant.ensuite else null
    val p = ant.enCours ?: suivante?.second
    val emission = p?.emission.orEmpty().let { nom ->
        if (nom.isEmpty()) "" else (suivante?.let { "À suivre à ${Formats.heure(it.first)} · " } ?: "") + nom +
            (ant.fin?.takeIf { ant.enCours != null }?.let { " · jusqu'à ${Formats.heureH(it)}" } ?: "")
    }
    val sujet = if (suivante != null) "" else p?.sujet.orEmpty()
    var son by remember { mutableStateOf(false) }
    val couper = { son = false }

    Box(
        Modifier.fillMaxWidth().height(580.dp).clipToBounds().background(Color.Black)
            .clickable(remember { MutableInteractionSource() }, null) { Nav.antenne(radio = false) },
    ) {
        ImageTele(son, catalogue.config.tvFlux, couper)
        Box(
            Modifier.fillMaxSize().background(
                Brush.verticalGradient(
                    0f to Color.Black.copy(alpha = 0.8f), 0.14f to Color.Black.copy(alpha = 0.35f), 0.26f to Color.Transparent,
                    0.4f to Color.Transparent, 0.68f to Couleurs.Nuit.copy(alpha = 0.9f), 0.84f to Couleurs.Nuit,
                ),
            ),
        )
        Entete(maintenant, couper)
        Box(
            Modifier.align(Alignment.CenterEnd).offset(y = 55.dp).padding(end = 8.dp).size(48.dp).clip(CircleShape).clickable {
                son = !son
                if (son && LecteurAudio.actif) LecteurAudio.pause()
            },
            Alignment.Center,
        ) {
            Box(Modifier.size(30.dp).background(Color.Black.copy(alpha = 0.3f), CircleShape).border(1.dp, Color.White.copy(alpha = 0.7f), CircleShape), Alignment.Center) {
                Icon(
                    if (son) Icons.AutoMirrored.Filled.VolumeUp else Icons.AutoMirrored.Filled.VolumeOff,
                    if (son) "Couper le son" else "Activer le son", Modifier.size(15.dp), Color.White.copy(alpha = 0.9f),
                )
            }
        }
        Column(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(horizontal = 24.dp).padding(bottom = 14.dp),
            Arrangement.spacedBy(7.dp), Alignment.CenterHorizontally,
        ) {
            Row(
                Modifier.background(Couleurs.RougeFond, RoundedCornerShape(4.dp)).padding(horizontal = 9.dp, vertical = 3.dp),
                Arrangement.spacedBy(6.dp), Alignment.CenterVertically,
            ) { PointVivant(); Txt("À L'ANTENNE", 12, FontWeight.Black, espace = 0.8f) }
            Txt(catalogue.config.tvNom.uppercase(), 34, FontWeight.ExtraBold, centre = true, police = PoliceLogo, lignes = 2, style = OMBRE)
            Txt("La chaîne francophone d'Israël · canal 14 Annatel", 12, FontWeight.SemiBold, Color.White.copy(alpha = 0.85f), centre = true, lignes = 2, style = OMBRE)
            if (sujet.isNotEmpty()) Txt(sujet, 15, FontWeight.SemiBold, centre = true, lignes = 2)
            if (emission.isNotEmpty()) Txt(emission, 13, couleur = Color.White.copy(alpha = 0.75f), centre = true, lignes = 1)
            Row(Modifier.padding(top = 6.dp), Arrangement.spacedBy(10.dp)) {
                GrosBouton("Regarder la TV", Icons.Filled.PlayArrow, Couleurs.RougeFond, Modifier.weight(1f)) { couper(); Nav.antenne(radio = false) }
                GrosBouton("Écouter la radio", Icons.Filled.Headphones, Couleurs.Bleu, Modifier.weight(1f)) {
                    couper(); LecteurAudio.ecouterDirect(); Nav.antenne(radio = true)
                }
            }
        }
    }
}

@Composable
private fun Entete(maintenant: Instant, couper: () -> Unit) {
    Column(Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 16.dp).padding(top = 8.dp), Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Logo(46.dp)
            Spacer(Modifier.weight(1f))
            Column(horizontalAlignment = Alignment.End) {
                Txt("${Formats.jourCourt(maintenant).majuscule()} ${Formats.mois(maintenant)}", 12, FontWeight.SemiBold, style = OMBRE)
                Txt(remember(maintenant.epochSecond / 3600) { dateHebraique(maintenant) }, 11, couleur = Color.White.copy(alpha = 0.9f), style = OMBRE)
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Pastille("TV") { couper(); Nav.antenne(radio = false) }
            Pastille("Radio") { couper(); LecteurAudio.ecouterDirect() }
            Pastille("Vidéos") { Nav.onglet = Onglet.VIDEOS }
            Pastille("Flash Info") { Nav.onglet = Onglet.FLASH }
        }
    }
}

@Composable
private fun Pastille(texte: String, action: () -> Unit) = Txt(
    texte, 13, FontWeight.SemiBold,
    modifier = Modifier.clip(CircleShape).background(Color.Black.copy(alpha = 0.5f)).border(1.dp, Couleurs.Ciel.copy(alpha = 0.9f), CircleShape)
        .clickable(onClick = action).padding(horizontal = 12.dp, vertical = 6.dp),
    lignes = 1,
)

/** L'image du direct ; se reconnecte seule, s'arrete quand l'app n'est plus a l'ecran. */
@Composable
private fun ImageTele(son: Boolean, flux: String, couper: () -> Unit) {
    val c = LocalContext.current
    val vie = LocalLifecycleOwner.current.lifecycle
    var lecteur by remember { mutableStateOf<ExoPlayer?>(null) }
    var moteur by remember { mutableStateOf<MoteurHero?>(null) }
    var visible by remember { mutableStateOf(false) }
    var bloque by remember { mutableStateOf(false) }
    // Economiseur de donnees : pas de video d'apercu, le bouton « Regarder » reste.
    val permis = remember { !Reseau.econome } && flux.isNotEmpty()

    if (permis) {
        DisposableEffect(flux) {
            val p = Tele.lecteur(c, flux, son = false)
            Tele.menager(p)
            p.addListener(object : Player.Listener { override fun onRenderedFirstFrame() { visible = true; bloque = false } })
            val m = MoteurHero(c) { p.setVideoSurface(it) }
            lecteur = p
            moteur = m
            onDispose { p.clearVideoSurface(); p.release(); m.liberer(); lecteur = null; moteur = null }
        }
        LaunchedEffect(lecteur, vie) {
            val p = lecteur ?: return@LaunchedEffect
            vie.repeatOnLifecycle(Lifecycle.State.STARTED) {
                p.seekToDefaultPosition(); p.prepare(); p.play()
                launch { try { awaitCancellation() } finally { couper(); p.stop() } }
                var attente = 0
                while (true) {
                    delay(5_000)
                    val echec = p.playbackState == Player.STATE_IDLE || p.playbackState == Player.STATE_ENDED
                    if (p.playerError != null) bloque = Tele.bloque(p.playerError)
                    attente = if (p.isPlaying) 0 else attente + 1
                    if (echec || attente >= 4) { p.seekToDefaultPosition(); p.prepare(); p.play(); attente = 0 }
                }
            }
        }
        LaunchedEffect(son, lecteur) {
            val p = lecteur ?: return@LaunchedEffect
            Tele.son(p, son)
            moteur?.direct = son
            if (son) p.play()
        }
        // La radio demarre : la TV se tait.
        LaunchedEffect(LecteurAudio.enLecture) { if (LecteurAudio.enLecture) couper() }
        moteur?.let { m ->
            AndroidView({ TextureView(it).apply { isOpaque = true; surfaceTextureListener = m } }, Modifier.fillMaxSize().alpha(if (visible) 1f else 0f))
        }
    }
    Box(Modifier.fillMaxSize(), Alignment.Center) {
        if (bloque) Txt(
            Tele.MESSAGE_BLOQUE, 13, FontWeight.SemiBold, modifier = Modifier.offset(y = (-40).dp).background(Color.Black.copy(alpha = 0.55f), CircleShape).padding(horizontal = 14.dp, vertical = 8.dp),
        ) else if (!visible) Logo(95.dp, Modifier.alpha(0.4f))
    }
}
