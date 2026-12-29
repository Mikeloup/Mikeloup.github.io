package net.tandemtv.app.ecrans

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.DirectionsCar
import androidx.compose.material.icons.filled.FindInPage
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.Language
import androidx.compose.material.icons.filled.LocalFireDepartment
import androidx.compose.material.icons.filled.Map
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Newspaper
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.NotificationsActive
import androidx.compose.material.icons.filled.NotificationsNone
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.People
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.PlayCircle
import androidx.compose.material.icons.filled.Sensors
import androidx.compose.material.icons.filled.SmartDisplay
import androidx.compose.material.icons.filled.Tv
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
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
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import coil3.compose.AsyncImage
import kotlinx.coroutines.launch
import net.tandemtv.app.donnees.Contenu
import net.tandemtv.app.donnees.Memoire
import net.tandemtv.app.donnees.Notifications
import net.tandemtv.app.donnees.Rappels
import net.tandemtv.app.donnees.Reseau
import net.tandemtv.app.lecteur.LecteurAudio
import net.tandemtv.coeur.Chabbat
import net.tandemtv.coeur.EnDirect
import net.tandemtv.coeur.Flash
import net.tandemtv.coeur.Formats
import net.tandemtv.coeur.ISRAEL
import net.tandemtv.coeur.MotHebreu
import net.tandemtv.coeur.ReferenceMedia
import net.tandemtv.coeur.Resultats
import net.tandemtv.coeur.Site
import net.tandemtv.coeur.Sondage
import net.tandemtv.coeur.Video
import net.tandemtv.coeur.Ville
import net.tandemtv.coeur.majuscule

/** L'accueil : la TV en grand, la phrase, la radio, puis des rangees d'images. */
@Composable
fun AccueilEcran() {
    val c = Contenu.catalogue
    val m = Memoire
    val contexte = LocalContext.current
    var tire by remember { mutableStateOf(false) }
    val portee = rememberCoroutineScope()

    val aReprendre = remember(c, m.historique) {
        m.historique.firstOrNull()?.let(c::video)?.takeIf { v -> (m.positions[v.id] ?: 0.0).let { it > 30 && (v.duree <= 0 || it < v.duree - 60) } }
    }
    val liste = remember(c, m.maListe) { m.maListe.mapNotNull(c::video) }
    val suivies = remember(c, m.suivies) { if (m.suivies.isEmpty()) emptyList() else c.videos.filter { it.emissionSlug in m.suivies }.take(10) }
    val top10 = remember(c) { c.top10() }
    // Les premieres « Nouveautes » ne se remontrent pas en tete des rangees d'emissions.
    val rangees = remember(c) {
        val vues = c.videos.take(3).map { it.id }.toSet()
        c.emissions.take(3).map { e -> e to c.videosDe(e).filter { it.id !in vues }.take(10) }
    }

    val etat = rememberLazyListState()
    val descendu by remember { derivedStateOf { etat.firstVisibleItemIndex > 0 || etat.firstVisibleItemScrollOffset > 120 } }
    PullToRefreshBox(tire, { portee.launch { tire = true; Contenu.charger(); tire = false } }, Modifier.fillMaxSize().background(Couleurs.FondAccueil)) {
        LazyColumn(state = etat, contentPadding = PaddingValues(bottom = 24.dp)) {
            item("hero") { HeroDirect() }
            item("phrase") {
                Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp).padding(top = 6.dp), Arrangement.spacedBy(6.dp), Alignment.CenterHorizontally) {
                    Txt(
                        "Israël et le monde juif : interviews, infos et analyses, à la télé, à la radio et en vidéo.", 17, FontWeight.Bold,
                        Couleurs.Phrase, centre = true, italique = true, police = PoliceTitre,
                    )
                    LigneChabbat()
                }
            }
            item("radio") { BandeauRadio(Modifier.padding(horizontal = 16.dp).padding(top = 16.dp, bottom = 26.dp)) }
            fun bloc(cle: String, contenu: @Composable () -> Unit) = item(cle) { Box(Modifier.padding(bottom = 28.dp)) { contenu() } }

            item("invitation") { InvitationNotifications(Modifier.padding(horizontal = 16.dp).padding(bottom = 28.dp)) }
            if (aReprendre != null) bloc("reprendre") {
                Rangee("Reprendre la lecture", { Nav.ouvrir(Page.Historique) }) { item { CarteReprendre(aReprendre, m.positions[aReprendre.id] ?: 0.0) } }
            }
            if (liste.isNotEmpty()) bloc("liste") { Rangee("Ma liste", { Nav.ouvrir(Page.Historique) }) { videos(liste) } }
            if (c.videos.isEmpty()) bloc("vide") { EtatVide("Impossible de joindre tandemtv.net.") }
            else bloc("nouveautes") { Rangee("Nouveautés", { Nav.onglet = Onglet.VIDEOS }) { videos(c.videos.take(14)) } }
            if (suivies.isNotEmpty()) bloc("suivies") { Rangee("Vos émissions") { videos(suivies) } }
            if (c.flashs.isNotEmpty()) bloc("flash") {
                Rangee("Flash Info", { Nav.onglet = Onglet.FLASH }) {
                    itemsIndexed(c.flashs.take(9), key = { _, f -> f.slug }) { i, f -> CarteFlash(f, nouveau = i == 0) { Nav.flashPleinEcran = i } }
                }
            }
            item("soir") { CeSoirTV() }
            if (top10.size >= 3) bloc("top10") { RangeeTop10(top10) }
            for ((e, v) in rangees) if (v.isNotEmpty()) bloc("e-${e.slug}") { Rangee(e.titre, { Nav.ouvrir(Page.Emission(e.slug)) }) { videos(v) } }
            bloc("decouvrir") {
                Rangee("À découvrir") {
                    item { CarteRubrique("Revue de presse", "L'actualité du jour", Icons.Filled.FindInPage, Teintes.Orange, Page.Revue) }
                    item { CarteRubrique("Invités et intervenants", "Les visages de Tandem", Icons.Filled.Groups, Teintes.Menthe, Page.Invites) }
                    item { CarteRubrique("Sujets", "Israël, histoire, langue", Icons.Filled.Map, Teintes.Vert, Page.Sujets) }
                    item { CarteRubrique("Grille TV et radio", "Les horaires", Icons.Filled.CalendarMonth, Teintes.Bleu, Page.Grille) }
                    item { CarteRubrique("Dans les médias", "Ils parlent de nous", Icons.Filled.Newspaper, Teintes.Canard, Page.Medias) }
                    item { CarteRubrique("Qui sommes-nous", "La chaîne, nous écrire", Icons.Filled.People, Teintes.Rose, Page.APropos) }
                }
            }
            item("sondage") { SondageCarte(Modifier.padding(horizontal = 16.dp).padding(bottom = 28.dp)) }
            bloc("mot") { MotDuJourCarte(Modifier.padding(horizontal = 16.dp)) }
            bloc("ou") { OuNousRegarder(Modifier.padding(horizontal = 16.dp)) { Nav.dehors(contexte, it) } }
            if (c.medias.isNotEmpty()) item("medias") {
                Rangee("Ils parlent de Tandem TV") { items(c.mediasVitrine.take(8), key = { it.id }) { CarteMedia(it) } }
            }
        }
        // L'heure et la batterie restent lisibles quand les rangees passent dessous.
        AnimatedVisibility(descendu, enter = fadeIn(), exit = fadeOut()) {
            Box(Modifier.fillMaxWidth().background(Couleurs.Nuit.copy(alpha = 0.94f)).statusBarsPadding())
        }
    }
}

object Teintes {
    val Orange = Color(0xFFFF9F0A); val Menthe = Color(0xFF3FBFB4); val Vert = Color(0xFF30B65A); val Bleu = Color(0xFF0A84FF)
    val Canard = Color(0xFF40A8C0); val Rose = Color(0xFFFF4F7B); val Indigo = Color(0xFF5E5CE6); val Cyan = Color(0xFF32ADE6)
    val Violet = Color(0xFFBF5AF2); val Rouge = Color(0xFFE0394A)
}

// --- Chabbat, discret, sous la phrase ------------------------------------------------

@Composable
private fun LigneChabbat() {
    val ville = Memoire.ville
    val contexte = LocalContext.current
    var ligne by rememberSaveable { mutableStateOf<String?>(null) }
    var menu by remember { mutableStateOf(false) }
    LaunchedEffect(ville) {
        ligne = Reseau.texte(ville.hebcal)?.let { runCatching { Chabbat.lire(it).ligne(ville) }.getOrNull() } ?: ligne
    }
    val l = ligne ?: return
    Box {
        Row(Modifier.clip(CircleShape).clickable { menu = true }.padding(horizontal = 8.dp, vertical = 6.dp), Arrangement.spacedBy(5.dp), Alignment.CenterVertically) {
            Icon(Icons.Filled.LocalFireDepartment, null, Modifier.size(14.dp), Couleurs.Second)
            Txt(l, 12, couleur = Couleurs.Second)
            Icon(Icons.Filled.KeyboardArrowDown, "Changer de ville", Modifier.size(14.dp), Couleurs.Second)
        }
        DropdownMenu(menu, { menu = false }) {
            for (v in Ville.entries) DropdownMenuItem(
                { Txt(v.nom, 16) }, { Memoire.choisirVille(v); menu = false },
                trailingIcon = { if (v == ville) Icon(Icons.Filled.Check, null, tint = Couleurs.Ciel) },
            )
            DropdownMenuItem({ Txt("Horaires : Hebcal.com", 14, couleur = Couleurs.Ciel) }, { menu = false; Nav.dehors(contexte, "https://www.hebcal.com/") })
        }
    }
}

// --- La radio en bandeau -----------------------------------------------------------------

/** Le visuel entier (16:9 ou carre) sur sa propre copie floue. */
@Composable
fun VisuelEntier(url: String?, modifier: Modifier = Modifier, flou: Dp = 14.dp) {
    Box(modifier.clipToBounds().background(Couleurs.Marine), Alignment.Center) {
        if (url == null) PochetteRadio(Modifier.fillMaxSize())
        else {
            AsyncImage(url, null, Modifier.fillMaxSize().blur(flou).alpha(0.6f), contentScale = ContentScale.Crop)
            // Vignette YouTube 4:3 : ses bandes noires restent cachees.
            if ("ytimg" in url) AsyncImage(url, null, Modifier.fillMaxWidth().aspectRatio(16f / 9), contentScale = ContentScale.Crop)
            else AsyncImage(url, null, Modifier.fillMaxSize(), contentScale = ContentScale.Fit)
        }
    }
}

@Composable
private fun BandeauRadio(modifier: Modifier) {
    val l = LecteurAudio
    val maintenant = horloge(30)
    val joue = l.source == LecteurAudio.Source.Direct && l.enLecture
    val titre = if (" — " in l.titreEnCours) l.morceaux.first else l.titreEnCours.ifEmpty { l.nomRadio }
    Row(
        modifier.fillMaxWidth().height(androidx.compose.foundation.layout.IntrinsicSize.Min).clip(RoundedCornerShape(12.dp)).background(Couleurs.FondBleu)
            .clickable { if (!l.radioActive) l.ecouterDirect(); Nav.antenne(radio = true) },
        Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
    ) {
        VisuelEntier(l.visuel?.url, Modifier.width(112.dp).heightIn(min = 84.dp).fillMaxHeight())
        Column(Modifier.weight(1f).padding(vertical = 8.dp), Arrangement.spacedBy(3.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                Badge("NOUVEAU"); Txt("TANDEM RADIO", 11, FontWeight.Black, espace = 0.3f, lignes = 1)
            }
            Txt(titre, 15, FontWeight.Bold)
            val s = l.radio.aSuivre
            Txt(
                if (s?.debut != null) "À suivre · ${Formats.heure(s.debut!!)} : ${s.emission}" else "${Formats.heure(EnDirect.prochainFlash(maintenant))} : Flash Info",
                12, couleur = Color.White.copy(alpha = 0.75f),
            )
        }
        Box(Modifier.padding(end = 12.dp).size(40.dp).background(Color.White, CircleShape), Alignment.Center) {
            Icon(if (joue) Icons.Filled.Pause else Icons.Filled.PlayArrow, if (joue) "Radio en cours" else "Écouter Tandem Radio", tint = Couleurs.Marine)
        }
    }
}

// --- Invitation aux notifications, une seule fois ---------------------------------------------

@Composable
private fun InvitationNotifications(modifier: Modifier) {
    var vue by remember { mutableStateOf(Memoire.prefs.getBoolean("invitationNotifVue", false)) }
    val demander = demanderNotifications()
    if (vue || Notifications.autorisees) return
    fun fini() { vue = true; Memoire.prefs.edit().putBoolean("invitationNotifVue", true).apply() }
    Carte(modifier) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Filled.NotificationsActive, null, tint = Couleurs.Rouge)
            Column {
                Txt("Être prévenu d'un nouveau Flash ou d'une nouvelle vidéo ?", 15, FontWeight.SemiBold)
                Row {
                    TextButton({ demander { fini() } }) { Txt("Oui", 15, FontWeight.Bold, Couleurs.Accent) }
                    TextButton({ fini() }) { Txt("Plus tard", 15, couleur = Couleurs.Second) }
                }
            }
        }
    }
}

// --- Cartes des rangees ----------------------------------------------------------------------------

@Composable
private fun CarteReprendre(v: Video, position: Double) {
    Column(Modifier.width(200.dp).clickable { Nav.ouvrir(Page.Video(v.id)) }, Arrangement.spacedBy(6.dp)) {
        Box(contentAlignment = Alignment.Center) {
            Vignette(v.vignette, rayon = 8.dp)
            Box(Modifier.size(48.dp).background(Color.Black.copy(alpha = 0.45f), CircleShape), Alignment.Center) { Icon(Icons.Filled.PlayArrow, "Reprendre", tint = Color.White) }
            if (v.duree > 0) BarreAvancement((position / v.duree).toFloat(), Modifier.align(Alignment.BottomCenter).fillMaxWidth())
        }
        Txt(v.titre, 12, couleur = Couleurs.Second, lignes = 1)
    }
}

@Composable
private fun CarteFlash(f: Flash, nouveau: Boolean, action: () -> Unit) {
    val detail = (f.date?.let { Formats.jourCourt(it).majuscule() } ?: "") + if (f.duree > 0) " · ${maxOf(1, Math.round(f.duree / 60f))} min" else ""
    Box(
        Modifier.width(230.dp).heightIn(min = 160.dp).clip(RoundedCornerShape(10.dp)).background(Brush.linearGradient(listOf(Couleurs.Bleu, Couleurs.Marine)))
            .contour(if (nouveau) Couleurs.Ciel.copy(alpha = 0.8f) else Color.White.copy(alpha = 0.08f), 10.dp, if (nouveau) 1.5.dp else 1.dp).clickable(onClick = action)
            .drawBehind { drawRect(Couleurs.RougeFond, size = size.copy(width = 4.dp.toPx())) },
    ) {
        Column(Modifier.padding(start = 14.dp, end = 12.dp, top = 12.dp, bottom = 12.dp), Arrangement.spacedBy(5.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Filled.Bolt, null, Modifier.size(16.dp), Couleurs.Rouge)
                Txt("FLASH INFO", 12, FontWeight.Black, espace = 1f, modifier = Modifier.padding(start = 4.dp).weight(1f), lignes = 1)
                if (nouveau) Badge("NOUVEAU")
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Titre(f.nomEdition, 18, Modifier.weight(1f), lignes = 1)
                Icon(Icons.Filled.PlayCircle, "Regarder", Modifier.size(26.dp), Color.White.copy(alpha = 0.9f))
            }
            Txt(detail, 11, FontWeight.SemiBold, Color.White.copy(alpha = 0.75f))
            Txt(f.titres.firstOrNull().orEmpty(), 12, couleur = Color.White.copy(alpha = 0.92f), lignes = 3, modifier = Modifier.padding(top = 4.dp))
        }
    }
}

// --- « Ce soir sur Tandem TV » ----------------------------------------------------------------------

@Composable
private fun CeSoirTV() {
    val c = Contenu.catalogue
    val contexte = LocalContext.current
    val maintenant = horloge(60)
    val soir = remember(c.grille, maintenant) { c.ceSoir(maintenant) }
    val demander = demanderNotifications()
    if (soir.isEmpty()) return
    Box(Modifier.padding(bottom = 28.dp)) {
        Rangee("Ce soir sur Tandem TV", { Nav.ouvrir(Page.Grille) }) {
            items(soir, key = { it.debut.epochSecond }) { p ->
                val prevu = Rappels.prevu(p)
                Column(Modifier.width(largeurRangee()).heightIn(min = 154.dp).clip(RoundedCornerShape(12.dp)).background(Couleurs.Carte).padding(12.dp), Arrangement.SpaceBetween) {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Txt(Formats.heureH(p.debut), 20, FontWeight.Bold, Couleurs.Rouge)
                        Txt(p.emission, 15, FontWeight.SemiBold, lignes = 2)
                        if (p.sujet.isNotEmpty()) Txt(p.sujet, 12, couleur = Couleurs.Second, lignes = 2)
                    }
                    Row(
                        Modifier.padding(top = 8.dp).fillMaxWidth().clip(RoundedCornerShape(8.dp)).background(if (prevu) Couleurs.Bleu else Color.White.copy(alpha = 0.08f))
                            .clickable { if (prevu) Rappels.basculer(contexte, p) else demander { ok -> if (ok) Rappels.basculer(contexte, p) } }.padding(vertical = 8.dp),
                        Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally), Alignment.CenterVertically,
                    ) {
                        val teinte = if (prevu) Color.White else Couleurs.Ciel
                        Icon(if (prevu) Icons.Filled.Notifications else Icons.Filled.NotificationsNone, null, Modifier.size(15.dp), teinte)
                        Txt(if (prevu) "Rappel prévu" else "Me le rappeler", 12, FontWeight.Bold, teinte, lignes = 1)
                    }
                }
            }
        }
    }
}

// --- Top 10 ----------------------------------------------------------------------------------------------

@Composable
private fun RangeeTop10(liste: List<Video>) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
            Logo(38.dp)
            Txt("TOP 10", 24, FontWeight.Black, espace = 1f, lignes = 1)
            Txt("du moment", 14, FontWeight.SemiBold, Couleurs.Ciel, Modifier.weight(1f), lignes = 1)
            VoirTout { Nav.ouvrir(Page.Top10) }
        }
        LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            itemsIndexed(liste, key = { _, v -> v.id }) { i, v -> CarteTop10(i + 1, v) }
        }
    }
}

/** Le chiffre « en creux » : contour bleu ciel, interieur nuit. */
@Composable
private fun CarteTop10(rang: Int, v: Video) {
    val marge = if (rang >= 10) 76.dp else 48.dp
    Box(Modifier.clickable { Nav.ouvrir(Page.Video(v.id)) }.clearAndSetSemantics { contentDescription = "Numéro $rang : ${v.titre}" }) {
        val taille = if (rang >= 10) 76 else 98
        val gras = TextStyle(fontFeatureSettings = "tnum")
        Box(Modifier.offset(x = if (rang >= 10) (-4).dp else 0.dp, y = (90 - taille * 0.98f).dp)) {
            CompositionLocalProvider(LocalDensity provides androidx.compose.ui.unit.Density(LocalDensity.current.density, 1f)) {
                Txt("$rang", taille, FontWeight.Black, Couleurs.Nuit, lignes = 1, espace = -5f, interligne = 1.em, style = gras)
                Txt(
                    "$rang", taille, FontWeight.Black, Couleurs.Ciel, lignes = 1, espace = -5f, interligne = 1.em,
                    style = gras.copy(drawStyle = androidx.compose.ui.graphics.drawscope.Stroke(with(LocalDensity.current) { 2.5.dp.toPx() })),
                )
            }
        }
        Column(Modifier.padding(start = marge).width(160.dp), Arrangement.spacedBy(6.dp)) {
            Box {
                Vignette(v.vignette, rayon = 8.dp)
                Column(
                    Modifier.align(Alignment.TopEnd).background(Couleurs.RougeFond, RoundedCornerShape(topEnd = 8.dp, bottomStart = 4.dp)).padding(horizontal = 5.dp, vertical = 2.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) { Txt("TOP", 8, FontWeight.Black, interligne = 1.em); Txt("10", 13, FontWeight.Black, interligne = 1.em) }
            }
            Txt(v.titre, 12, FontWeight.SemiBold, lignes = 2)
        }
    }
}

@Composable
fun Top10Ecran() {
    val liste = remember(Contenu.catalogue) { Contenu.catalogue.top10() }
    CadrePage("Top 10 du moment") {
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            itemsIndexed(liste, key = { _, v -> v.id }) { i, v ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Txt("${i + 1}", 30, FontWeight.Black, Couleurs.Ciel, Modifier.width(48.dp))
                    LigneVideo(v)
                }
            }
        }
    }
}

// --- Rubriques, mot du jour, ou nous regarder, medias --------------------------------------------------------

@Composable
private fun CarteRubrique(titre: String, detail: String, icone: ImageVector, teinte: Color, page: Page) = Column(
    Modifier.width(150.dp).heightIn(min = 140.dp).clip(RoundedCornerShape(16.dp)).background(Couleurs.teinte(teinte)).contour(Color.White.copy(alpha = 0.08f), 16.dp)
        .clickable { Nav.ouvrir(page) }.padding(12.dp),
) {
    Box(Modifier.size(44.dp).background(teinte, RoundedCornerShape(12.dp)), Alignment.Center) { Icon(icone, null, Modifier.size(26.dp), Color.White) }
    Spacer(Modifier.height(12.dp))
    Txt(titre, 15, FontWeight.Bold, lignes = 2)
    Txt(detail, 12, couleur = Color.White.copy(alpha = 0.65f), lignes = 1)
}

@Composable
private fun MotDuJourCarte(modifier: Modifier) {
    val m = remember(horloge(600).atZone(ISRAEL).toLocalDate()) { MotHebreu.du() }
    Carte(modifier) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f), Arrangement.spacedBy(3.dp)) {
                Etiquette("LE MOT DU JOUR", Couleurs.Second, taille = 11)
                Txt(m.lecture, 17, FontWeight.SemiBold)
                Txt(m.sens, 15, couleur = Couleurs.Second)
            }
            Txt(m.hebreu, 30, FontWeight.Bold, style = TextStyle(textDirection = TextDirection.Rtl))
        }
    }
}

@Composable
private fun OuNousRegarder(modifier: Modifier, dehors: (String) -> Unit) {
    val config = Contenu.catalogue.config
    Carte(modifier, 12.dp) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Titre("Où nous regarder et nous écouter")
            LigneOu(Icons.Filled.Tv, "À la télé", "Annatel, canal 14") { Nav.antenne(radio = false) }
            LigneOu(Icons.Filled.Sensors, "À la radio", "Tandem Radio, en continu") { Nav.antenne(radio = true) }
            LigneOu(Icons.Filled.DirectionsCar, "En voiture", "Tandem Radio sur l'écran Android Auto", null)
            LigneOu(Icons.Filled.Mic, "Avec l'Assistant Google", "« Ok Google, écoute Tandem Radio »", null)
            LigneOu(Icons.Filled.SmartDisplay, "Sur YouTube", "@tandem_tv") { dehors(config.youtube) }
            LigneOu(Icons.Filled.Language, "Sur le site", "tandemtv.net") { dehors(config.site) }
        }
    }
}

@Composable
private fun LigneOu(icone: ImageVector, titre: String, detail: String, action: (() -> Unit)?) = Row(
    if (action != null) Modifier.fillMaxWidth().clickable(onClick = action) else Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
) {
    Box(Modifier.size(38.dp).background(Couleurs.Bleu, RoundedCornerShape(9.dp)), Alignment.Center) { Icon(icone, null, Modifier.size(20.dp), Color.White) }
    Column(Modifier.weight(1f)) {
        Txt(titre, 15, FontWeight.Bold)
        Txt(detail, 12, couleur = Color.White.copy(alpha = 0.75f))
    }
    if (action != null) Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = Couleurs.Ciel)
}

@Composable
private fun CarteMedia(r: ReferenceMedia) = Column(
    Modifier.width(230.dp).heightIn(min = 150.dp).clip(RoundedCornerShape(16.dp)).background(Color.White.copy(alpha = 0.07f)).clickable { Nav.ouvrir(Page.Media(r.id)) }.padding(14.dp),
    Arrangement.SpaceBetween,
) {
    Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
        Etiquette("${r.drapeau} ${r.media.uppercase()}".trim())
        Txt(r.titre, 15, FontWeight.SemiBold, lignes = 4)
    }
    r.date?.let { Txt(Formats.court(it), 11, couleur = Couleurs.Second, modifier = Modifier.padding(top = 6.dp)) }
}

// --- Le sondage de la semaine ------------------------------------------------------------------------------------

@Composable
private fun SondageCarte(modifier: Modifier) {
    var sondage by remember { mutableStateOf<Sondage?>(null) }
    var resultats by remember { mutableStateOf<Resultats?>(null) }
    var vote by remember { mutableStateOf<Int?>(null) }
    var envoi by remember { mutableStateOf(false) }
    val portee = rememberCoroutineScope()
    LaunchedEffect(Unit) {
        val s = Reseau.texte(Site.url("app/sondage.json")!!)?.let { runCatching { Sondage.lire(it) }.getOrNull() }
            ?: Reseau.texte(Site.DEPOT + "data/sondage.json")?.let { runCatching { Sondage.lire(it) }.getOrNull() } ?: return@LaunchedEffect
        vote = Memoire.prefs.getInt("vote-${s.id}", -1).takeIf { it >= 0 }
        if (vote != null) resultats = Reseau.texte("${s.adresse}?id=${s.id}")?.let { runCatching { Resultats.lire(it) }.getOrNull() }
        sondage = s
    }
    val s = sondage ?: return Spacer(Modifier.height(1.dp))
    fun voter(i: Int) = portee.launch {
        envoi = true
        val corps = org.json.JSONObject().put("id", s.id).put("choix", i).put("appareil", appareil())
        Reseau.envoyer(s.adresse, corps.toString())?.let { runCatching { Resultats.lire(it) }.getOrNull() }?.let {
            resultats = it; vote = i
            Memoire.prefs.edit().putInt("vote-${s.id}", i).apply()
        }
        envoi = false
    }
    Carte(modifier) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Etiquette("LE SONDAGE DE LA SEMAINE", Couleurs.Second, taille = 11)
            Txt(s.question, 17, FontWeight.SemiBold)
            val r = resultats
            s.choix.forEachIndexed { i, texte ->
                val fond = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(Color.White.copy(alpha = 0.08f))
                if (vote != null && r != null) Box(fond.height(androidx.compose.foundation.layout.IntrinsicSize.Min)) {
                    Box(Modifier.fillMaxHeight().fillMaxWidth(r.part(i).toFloat().coerceAtLeast(0.02f)).background(if (vote == i) Couleurs.Rouge.copy(alpha = 0.55f) else Color.White.copy(alpha = 0.14f)))
                    Row(Modifier.padding(horizontal = 12.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Txt(texte, 15, if (vote == i) FontWeight.Bold else FontWeight.Normal, modifier = Modifier.weight(1f))
                        Txt("${Math.round(r.part(i) * 100)} %", 15, FontWeight.Bold)
                    }
                } else Txt(texte, 15, FontWeight.SemiBold, modifier = fond.clickable(enabled = !envoi) { voter(i) }.padding(horizontal = 12.dp, vertical = 10.dp))
            }
            if (vote != null && r != null) Txt("${r.total} vote${if (r.total > 1) "s" else ""}", 12, couleur = Couleurs.Second)
        }
    }
}

/** Un numero tire au hasard, propre a cette installation : un vote par telephone. */
private fun appareil(): String = Memoire.prefs.getString("appareil", null)
    ?: java.util.UUID.randomUUID().toString().also { Memoire.prefs.edit().putString("appareil", it).apply() }
