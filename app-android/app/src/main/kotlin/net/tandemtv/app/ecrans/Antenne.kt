package net.tandemtv.app.ecrans

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.provider.Settings
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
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
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bedtime
import androidx.compose.material.icons.filled.Cast
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Sensors
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.SpeakerGroup
import androidx.compose.material.icons.filled.Tv
import androidx.compose.material.icons.filled.TvOff
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import kotlinx.coroutines.delay
import net.tandemtv.app.MainActivity
import net.tandemtv.app.donnees.Contenu
import net.tandemtv.app.lecteur.LecteurAudio
import net.tandemtv.app.lecteur.Tele
import net.tandemtv.coeur.EnDirect
import net.tandemtv.coeur.Formats

/** L'onglet du milieu : la television et la radio. */
@Composable
fun AntenneEcran() {
    val pip = LocalPetiteFenetre.current
    Column(Modifier.fillMaxSize().background(Couleurs.Nuit)) {
        if (!pip) BarreTitre("Antenne", retour = false)
        if (!pip) Row(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), Arrangement.spacedBy(10.dp)) {
            BoutonDirect("Tandem TV", Icons.Filled.Tv, !Nav.radioChoisie, Modifier.weight(1f)) { Nav.choisirDirect(false) }
            BoutonDirect("Tandem Radio", Icons.Filled.Sensors, Nav.radioChoisie, Modifier.weight(1f)) { Nav.choisirDirect(true) }
        }
        if (Nav.radioChoisie) RadioEcran() else TeleEcran()
    }
}

@Composable
private fun BoutonDirect(titre: String, icone: ImageVector, actif: Boolean, modifier: Modifier, action: () -> Unit) = Row(
    modifier.clip(RoundedCornerShape(14.dp)).background(if (actif) Couleurs.RougeFond else Color.White.copy(alpha = 0.08f))
        .contour(Color.White.copy(alpha = if (actif) 0f else 0.12f), 14.dp).clickable(onClick = action).semantics { selected = actif }.padding(vertical = 12.dp),
    Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally), Alignment.CenterVertically,
) {
    val teinte = if (actif) Color.White else Color.White.copy(alpha = 0.65f)
    if (actif) PointVivant() else Box(Modifier.size(8.dp).background(Couleurs.Rouge, CircleShape))
    Icon(icone, null, Modifier.size(18.dp), teinte)
    Txt(titre, 15, FontWeight.Bold, teinte, lignes = 1)
}

// --- La television ----------------------------------------------------------------------

@Composable
private fun TeleEcran() {
    val c = Contenu.catalogue
    val contexte = LocalContext.current
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()), Arrangement.spacedBy(16.dp)) {
        LecteurTele(c.config.tvFlux, Modifier.fillMaxWidth().aspectRatio(16f / 9))
        Column(Modifier.padding(horizontal = 16.dp), Arrangement.spacedBy(4.dp)) {
            ALAntenne()
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Txt(c.config.tvNom, 27, FontWeight.Bold, modifier = Modifier.weight(1f), lignes = 1)
                Row(
                    Modifier.clip(CircleShape).background(Couleurs.Bleu).clickable { surLaTele(contexte) }.padding(horizontal = 12.dp, vertical = 9.dp),
                    Arrangement.spacedBy(6.dp), Alignment.CenterVertically,
                ) { Icon(Icons.Filled.Cast, null, Modifier.size(18.dp), Color.White); Txt("Sur la télé", 15, FontWeight.SemiBold, lignes = 1) }
                Box(Modifier.size(40.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.1f)).clickable { Nav.partager(contexte, "Je regarde Tandem TV", "https://www.tandemtv.net/") }, Alignment.Center) {
                    Icon(Icons.Filled.Share, "Partager Tandem TV", Modifier.size(19.dp), Color.White)
                }
            }
        }
        if (c.videos.isNotEmpty()) Rangee("Dernières vidéos", espace = 14.dp) { videos(c.videos.take(10)) }
        Spacer(Modifier.height(20.dp))
    }
}

/** L'equivalent d'AirPlay : Android envoie l'ecran vers une television proche. */
private fun surLaTele(c: Context) {
    for (action in listOf(Settings.ACTION_CAST_SETTINGS, "android.settings.WIFI_DISPLAY_SETTINGS", Settings.ACTION_WIRELESS_SETTINGS)) {
        if (runCatching { c.startActivity(Intent(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess) return
    }
}

@Composable
private fun LecteurTele(flux: String, modifier: Modifier) {
    val contexte = LocalContext.current
    val vie = LocalLifecycleOwner.current.lifecycle
    val activite = contexte as? MainActivity
    var essai by remember { mutableIntStateOf(0) }
    var indisponible by remember { mutableStateOf(false) }
    var bloque by remember { mutableStateOf(false) }
    val p = remember(flux) { Tele.lecteur(contexte, flux, son = true) }

    DisposableEffect(p) {
        if (LecteurAudio.actif) LecteurAudio.pause()
        val e = object : Player.Listener {
            override fun onPlaybackStateChanged(etat: Int) { if (etat == Player.STATE_READY) { indisponible = false; bloque = false; essai = 0 } }
            override fun onPlayerError(x: PlaybackException) { bloque = Tele.bloque(x); essai++; if (essai >= 3) indisponible = true }
            override fun onIsPlayingChanged(joue: Boolean) { activite?.imageDansImage(joue) }
        }
        p.addListener(e)
        onDispose { activite?.imageDansImage(false); p.release() }
    }
    // Un flux qui tombe : on reessaie seul (2 s, puis toutes les 15 s).
    LaunchedEffect(p, vie) {
        vie.repeatOnLifecycle(Lifecycle.State.STARTED) {
            p.seekToDefaultPosition(); p.prepare(); p.play()
            try {
                var depuis = 0
                while (true) {
                    delay(1_000)
                    depuis = if (p.playbackState == Player.STATE_IDLE || p.playbackState == Player.STATE_ENDED) depuis + 1 else 0
                    if (depuis >= if (essai >= 3) 15 else 2) { depuis = 0; p.seekToDefaultPosition(); p.prepare(); p.play() }
                }
            } finally { p.stop() }
        }
    }
    LaunchedEffect(LecteurAudio.enLecture) { if (LecteurAudio.enLecture) p.pause() }

    Box(modifier.background(Color.Black), Alignment.Center) {
        VueVideo(p, commandes = !LocalPetiteFenetre.current, modifier = Modifier.fillMaxSize(), pleinEcran = { activite?.pleinEcran(p) }, masquee = activite?.enPleinEcran == true)
        if (indisponible) Column(Modifier.fillMaxSize().background(Color.Black).padding(20.dp), Arrangement.spacedBy(8.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) {
            Icon(Icons.Filled.TvOff, null, Modifier.size(40.dp), Couleurs.Second)
            Txt(if (bloque) Tele.MESSAGE_BLOQUE else "Tandem TV ne répond pas pour le moment.", couleur = Couleurs.Second, centre = true)
            TextButton({ indisponible = false; essai = 0; p.seekToDefaultPosition(); p.prepare(); p.play() }) { Txt("Réessayer", 15, FontWeight.Bold, Couleurs.Accent) }
        }
    }
}

// --- La radio -----------------------------------------------------------------------------

@Composable
private fun RadioEcran() {
    val l = LecteurAudio
    val contexte = LocalContext.current
    val direct = l.source == LecteurAudio.Source.Direct
    val joue = direct && l.enLecture
    val taille by animateFloatAsState(if (joue) 1f else 0.94f, spring(0.6f, 300f), label = "pochette")
    val (emission, sujet) = if (" — " in l.titreEnCours) l.morceaux else l.titreEnCours.ifEmpty { "L'actualité d'Israël et du monde juif" } to ""
    Column(
        Modifier.fillMaxSize().background(Brush.radialGradient(listOf(Color(0xFF331F8C), Couleurs.Nuit), androidx.compose.ui.geometry.Offset(540f, 0f), 1500f))
            .verticalScroll(rememberScrollState()).padding(16.dp),
        Arrangement.spacedBy(22.dp), Alignment.CenterHorizontally,
    ) {
        VisuelEntier(l.visuel?.url, Modifier.padding(top = 8.dp).size(280.dp).scale(taille).shadow(24.dp, RoundedCornerShape(28.dp), spotColor = Color(0xFF6680FF)).clip(RoundedCornerShape(28.dp)), 20.dp)
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(5.dp)) {
            ALAntenne()
            Txt(emission, 22, FontWeight.Bold, centre = true, lignes = 2)
            if (sujet.isNotEmpty()) Txt(sujet, 15, couleur = Couleurs.Second, centre = true, lignes = 3)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(32.dp), verticalAlignment = Alignment.CenterVertically) {
            Minuteur()
            Box(
                Modifier.size(84.dp).shadow(16.dp, CircleShape, spotColor = Color.White).background(Color.White, CircleShape).clip(CircleShape)
                    .clickable { if (direct) l.basculer() else l.ecouterDirect() },
                Alignment.Center,
            ) {
                if (direct && l.enAttente) CircularProgressIndicator(Modifier.size(36.dp), Color.Black)
                else Icon(if (joue) Icons.Filled.Pause else Icons.Filled.PlayArrow, if (joue) "Pause" else "Écouter Tandem Radio", Modifier.size(46.dp), Couleurs.Marine)
            }
            BoutonIcone(Icons.Filled.SpeakerGroup, "Choisir la sortie du son", taille = 26.dp) {
                (contexte as? Activity)?.let { androidx.mediarouter.app.SystemOutputSwitcherDialogController.showDialog(it) }
            }
        }
        LienIcone("Partager", Icons.Filled.Share) { Nav.partager(contexte, "J'écoute Tandem Radio", "https://www.tandemtv.net/tandem-radio/") }
        l.erreur?.let { Txt(it, 13, couleur = Couleurs.Rouge, centre = true) }
        AuProgramme()
        Spacer(Modifier.height(30.dp))
    }
}

@Composable
private fun Minuteur() {
    val l = LecteurAudio
    var menu by remember { mutableStateOf(false) }
    val maintenant = horloge(15)
    Box {
        Column(Modifier.size(52.dp).clip(CircleShape).clickable { menu = true }, Arrangement.Center, Alignment.CenterHorizontally) {
            val teinte = if (l.finMinuteur == null) Color.White else Couleurs.Ciel
            Icon(Icons.Filled.Bedtime, "Minuteur de la radio", Modifier.size(24.dp), teinte)
            l.finMinuteur?.let { fin -> Txt("${maxOf(1L, (fin.epochSecond - maintenant.epochSecond + 59) / 60)} min", 11, FontWeight.Bold, teinte, lignes = 1) }
        }
        DropdownMenu(menu, { menu = false }) {
            if (l.finMinuteur != null) DropdownMenuItem({ Txt("Annuler le minuteur", 16) }, { l.regler(null); menu = false })
            for (m in listOf(15, 30, 60)) DropdownMenuItem({ Txt("Arrêter dans $m min", 16) }, { l.regler(m); menu = false })
        }
    }
}

/** « Au programme » : les prochaines emissions ; sans programme publie, le prochain Flash. */
@Composable
private fun AuProgramme() {
    val maintenant = horloge(30)
    val liste = LecteurAudio.radio.prochains
    Carte(rayon = 18.dp) {
        Column {
            Etiquette("AU PROGRAMME", modifier = Modifier.padding(bottom = 6.dp))
            if (liste.isEmpty()) LigneHeure(Formats.heure(EnDirect.prochainFlash(maintenant)), "Flash Info", "")
            liste.forEachIndexed { i, p ->
                if (i > 0) HorizontalDivider(color = Color.White.copy(alpha = 0.12f))
                LigneHeure(p.debut?.let(Formats::heure).orEmpty(), p.emission, p.titre)
            }
        }
    }
}

@Composable
fun LigneHeure(heure: String, titre: String, detail: String, modifier: Modifier = Modifier, maintenant: Boolean = false) =
    Row(modifier.fillMaxWidth().padding(vertical = 8.dp), Arrangement.spacedBy(14.dp)) {
        Txt(heure, 15, FontWeight.Bold, if (maintenant) Couleurs.Rouge else Color.White, Modifier.width(50.dp))
        Column(Modifier.weight(1f), Arrangement.spacedBy(2.dp)) {
            if (maintenant) Etiquette("EN CE MOMENT", taille = 11)
            Txt(titre, 15, FontWeight.SemiBold)
            if (detail.isNotEmpty()) Txt(detail, 12, couleur = Color.White.copy(alpha = 0.65f), lignes = 2)
        }
    }
