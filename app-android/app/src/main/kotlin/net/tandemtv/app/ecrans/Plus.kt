package net.tandemtv.app.ecrans

import android.os.Build
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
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
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.Feedback
import androidx.compose.material.icons.filled.FindInPage
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Language
import androidx.compose.material.icons.filled.Map
import androidx.compose.material.icons.filled.Newspaper
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.NotificationsActive
import androidx.compose.material.icons.filled.People
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.SmartDisplay
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import net.tandemtv.app.BuildConfig
import net.tandemtv.app.donnees.Alertes
import net.tandemtv.app.donnees.Contenu
import net.tandemtv.app.donnees.Memoire
import net.tandemtv.app.donnees.Notifications
import net.tandemtv.coeur.Chabbat
import net.tandemtv.coeur.Formats
import net.tandemtv.coeur.ReferenceMedia
import net.tandemtv.coeur.Site

@Composable
fun PlusEcran() {
    val c = Contenu.catalogue
    val contexte = LocalContext.current
    LazyVerticalGrid(
        GridCells.Adaptive(150.dp), Modifier.fillMaxSize().background(Couleurs.Nuit).statusBarsPadding(), contentPadding = PaddingValues(16.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        fun large(contenu: @Composable () -> Unit) = item(span = { GridItemSpan(maxLineSpan) }) { contenu() }
        large { Box(Modifier.padding(bottom = 10.dp), Alignment.Center) { Logo(64.dp) } }
        item { Tuile("Rechercher", "${c.videos.size} vidéos", Icons.Filled.Search, Teintes.Indigo, Page.Recherche) }
        item { Tuile("Déjà regardées", "Et ma liste", Icons.Filled.History, Teintes.Cyan, Page.Historique) }
        item { Tuile("Invités et intervenants", "Chroniqueurs et invités", Icons.Filled.Groups, Teintes.Menthe, Page.Invites) }
        item { Tuile("Sujets", "Israël, histoire, langue", Icons.Filled.Map, Teintes.Vert, Page.Sujets) }
        item { Tuile("Émissions", "${c.emissions.size} rendez-vous", Icons.Filled.GridView, Teintes.Violet, Page.Emissions) }
        item { Tuile("Grille TV et radio", "Les horaires", Icons.Filled.CalendarMonth, Teintes.Bleu, Page.Grille) }
        item { Tuile("Dans les médias", "${c.medias.size} articles", Icons.Filled.Newspaper, Teintes.Canard, Page.Medias) }
        item { Tuile("Revue de presse", "Matin, midi, soir", Icons.Filled.FindInPage, Teintes.Orange, Page.Revue) }
        item { Tuile("Qui sommes-nous", "Chaîne, contact, partenaires", Icons.Filled.People, Teintes.Rose, Page.APropos) }
        item { Tuile("Notifications et réglages", "Flash, vidéos, version", Icons.Filled.Notifications, Teintes.Rouge, Page.Reglages) }
        large {
            Column(Modifier.padding(top = 14.dp), Arrangement.spacedBy(12.dp)) {
                Txt("Nous suivre", 17, FontWeight.SemiBold)
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    Rond(Icons.Filled.SmartDisplay, "YouTube") { Nav.dehors(contexte, c.config.youtube) }
                    Rond(Icons.Filled.Language, "Site") { Nav.dehors(contexte, c.config.site) }
                    Rond(Icons.Filled.Email, "Nous écrire") { Nav.mail(contexte, c.config.contact) }
                }
            }
        }
        large {
            Column(Modifier.fillMaxWidth().padding(top = 14.dp), Arrangement.spacedBy(2.dp), Alignment.CenterHorizontally) {
                Row {
                    PetitLien("Confidentialité") { Nav.ouvrir(Page.Texte("confidentialite")) }
                    PetitLien("Mentions légales") { Nav.ouvrir(Page.Texte("mentions-legales")) }
                }
                Txt("Tandem TV · version ${BuildConfig.VERSION_NAME}", 13, couleur = Couleurs.Second)
                PetitLien("Horaires du Chabbat : Hebcal.com (CC BY 4.0)") { Nav.dehors(contexte, "https://www.hebcal.com/") }
                if (c.horsLigne) Txt("Hors ligne : dernier contenu connu", 13, couleur = Couleurs.Second)
            }
        }
    }
}

@Composable
private fun PetitLien(texte: String, action: () -> Unit) = TextButton(action) { Txt(texte, 13, couleur = Couleurs.Accent, centre = true) }

@Composable
private fun Tuile(titre: String, detail: String, icone: ImageVector, teinte: Color, page: Page) = Column(
    Modifier.fillMaxWidth().heightIn(min = 150.dp).clip(RoundedCornerShape(20.dp)).background(Couleurs.teinte(teinte)).contour(Color.White.copy(alpha = 0.08f), 20.dp).clickable { Nav.ouvrir(page) }.padding(14.dp),
    Arrangement.SpaceBetween,
) {
    Box(Modifier.size(48.dp).background(teinte, RoundedCornerShape(13.dp)), Alignment.Center) { Icon(icone, null, Modifier.size(28.dp), Color.White) }
    Column(Modifier.padding(top = 12.dp), Arrangement.spacedBy(2.dp)) {
        Txt(titre, 17, FontWeight.SemiBold, lignes = 2)
        Txt(detail, 12, couleur = Couleurs.Second, lignes = 1)
    }
}

@Composable
private fun Rond(icone: ImageVector, texte: String, action: () -> Unit) = Column(Modifier.clip(RoundedCornerShape(10.dp)).clickable(onClick = action), Arrangement.spacedBy(6.dp), Alignment.CenterHorizontally) {
    Box(Modifier.size(56.dp).background(Color.White.copy(alpha = 0.1f), CircleShape), Alignment.Center) { Icon(icone, null, tint = Color.White) }
    Txt(texte, 12, couleur = Couleurs.Second)
}

// --- Dans les medias -----------------------------------------------------------------------

@Composable
fun MediasEcran() {
    val l = Contenu.catalogue.medias
    CadrePage("Dans les médias") {
        if (l.isEmpty()) EtatVide("Rien à afficher pour le moment.")
        LazyColumn(contentPadding = PaddingValues(bottom = 20.dp)) {
            items(l, key = { it.id }) { r ->
                Column(Modifier.fillMaxWidth().clickable { Nav.ouvrir(Page.Media(r.id)) }.padding(horizontal = 16.dp, vertical = 12.dp), Arrangement.spacedBy(4.dp)) {
                    EnTeteMedia(r, 12)
                    Txt(r.titre, 17, FontWeight.SemiBold, lignes = 3)
                }
                HorizontalDivider(color = Color.White.copy(alpha = 0.1f))
            }
        }
    }
}

@Composable
private fun EnTeteMedia(r: ReferenceMedia, taille: Int) = Row(verticalAlignment = Alignment.CenterVertically) {
    Etiquette("${r.drapeau} ${r.media.uppercase()}".trim(), modifier = Modifier.weight(1f), taille = taille)
    r.date?.let { Txt(Formats.court(it), taille, couleur = Couleurs.Second) }
}

@Composable
fun MediaEcran(id: String) {
    val c = Contenu.catalogue
    val r = c.medias.firstOrNull { it.id == id } ?: return CadrePage("Dans les médias") { EtatVide("Cet article est introuvable.") }
    val contexte = LocalContext.current
    CadrePage(r.media) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), Arrangement.spacedBy(16.dp)) {
            EnTeteMedia(r, 15)
            Titre(r.titre, 26)
            if (r.resume.isNotEmpty()) Txt(r.resume, 17, couleur = Color.White.copy(alpha = 0.88f), interligne = 1.4.em)
            if (r.personnes.isNotEmpty()) Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Etiquette("AVEC", Couleurs.Second); Txt(r.personnes.joinToString(" · "), 15, FontWeight.SemiBold)
            }
            c.video(r.video)?.let { v -> Column(verticalArrangement = Arrangement.spacedBy(8.dp)) { Etiquette("LA VIDÉO TANDEM TV CITÉE", Couleurs.Second); LigneVideo(v) } }
            if (r.url.isNotEmpty()) GrosBouton("Lire l'article", Icons.Filled.Newspaper, Couleurs.Bleu, Modifier.fillMaxWidth()) { Nav.web(contexte, r.url) }
        }
    }
}

// --- Notifications et reglages ------------------------------------------------------------------

@Composable
private fun Section(titre: String, pied: String = "", contenu: @Composable () -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
    Txt(titre, 14, FontWeight.SemiBold, Couleurs.Second, Modifier.padding(start = 6.dp))
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Color.White.copy(alpha = 0.08f))) { contenu() }
    if (pied.isNotEmpty()) Txt(pied, 13, couleur = Couleurs.Second, modifier = Modifier.padding(horizontal = 6.dp))
}

@Composable
private fun LigneChoix(titre: String, detail: String, oui: Boolean, changer: (Boolean) -> Unit) = Row(
    Modifier.fillMaxWidth().clickable { changer(!oui) }.padding(horizontal = 14.dp, vertical = 8.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically,
) {
    Column(Modifier.weight(1f)) { Txt(titre, 17); if (detail.isNotEmpty()) Txt(detail, 13, couleur = Couleurs.Second) }
    Switch(oui, changer, colors = SwitchDefaults.colors(checkedTrackColor = Couleurs.RougeFond, checkedThumbColor = Color.White))
}

@Composable
private fun LigneAction(titre: String, icone: ImageVector? = null, valeur: String = "", action: (() -> Unit)? = null) = Row(
    Modifier.fillMaxWidth().then(if (action != null) Modifier.clickable(onClick = action) else Modifier).padding(14.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically,
) {
    if (icone != null) Icon(icone, null, Modifier.size(22.dp), Couleurs.Accent)
    Txt(titre, 17, modifier = Modifier.weight(1f))
    if (valeur.isNotEmpty()) Txt(valeur, 15, couleur = Couleurs.Second)
    if (action != null) Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = Couleurs.Second)
}

@Composable
fun ReglagesEcran() {
    val contexte = LocalContext.current
    val demander = demanderNotifications()
    val n = Notifications
    val version = "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})"
    CadrePage("Réglages") {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), Arrangement.spacedBy(22.dp)) {
            Section(
                "Notifications",
                if (n.autorisees) "Vous pouvez aussi tout couper dans les paramètres du téléphone, Notifications, Tandem TV."
                else "Un Flash Info ou une nouvelle vidéo : vous êtes prévenu dès que c'est en ligne.",
            ) {
                if (n.autorisees) {
                    LigneChoix("Flash Info", "Matin, midi et soir, dès qu'une édition est en ligne", n.recoitFlash, n::reglerFlash)
                    Column(Modifier.padding(horizontal = 14.dp, vertical = 8.dp), Arrangement.spacedBy(8.dp)) {
                        Column { Txt("Nouvelles vidéos", 17); Txt("Quand une émission ou une interview sort", 13, couleur = Couleurs.Second) }
                        val modes = Notifications.ModeVideos.entries
                        Segments(modes.map { it.titre }, modes.indexOf(n.modeVideos)) { n.reglerVideos(modes[it]) }
                    }
                    LigneAction("Mes alertes", Icons.Filled.NotificationsActive) { Nav.ouvrir(Page.MesAlertes) }
                } else LigneAction("Activer les notifications", Icons.Filled.NotificationsActive) { demander {} }
            }
            Section("Chabbat et fêtes") {
                LigneChoix("Pas de notifications pendant Chabbat et les fêtes", "Selon l'heure des bougies à ${Memoire.ville.nom}", n.silenceChabbat, n::reglerSilence)
            }
            Section("À propos de l'app") {
                LigneAction("Version", valeur = version)
                LigneAction("Signaler un problème", Icons.Filled.Feedback) {
                    Nav.mail(
                        contexte, Contenu.catalogue.config.contact, "App Tandem TV : un problème",
                        "Bonjour, voici ce qui ne va pas :\n\n\n———\nApplication Tandem TV $version\nAndroid ${Build.VERSION.RELEASE} · ${Build.MANUFACTURER} ${Build.MODEL}",
                    )
                }
                LigneAction("Confidentialité") { Nav.ouvrir(Page.Texte("confidentialite")) }
                LigneAction("Mentions légales") { Nav.ouvrir(Page.Texte("mentions-legales")) }
                LigneAction("Horaires du Chabbat : Hebcal.com (CC BY 4.0)") { Nav.dehors(contexte, "https://www.hebcal.com/") }
            }
        }
    }
}

@Composable
fun MesAlertesEcran() {
    val c = Contenu.catalogue
    val demander = demanderNotifications()
    @Composable fun ligne(suivi: String, titre: String) = LigneChoix(titre, "", Alertes.suit(suivi)) { Alertes.basculer(suivi); if (it) demander {} }
    // Une ligne coupee reste visible tant qu'on est sur la page.
    val emissions = remember { Alertes.tout("e") }
    val gens = remember { Alertes.tout("p") }
    CadrePage("Mes alertes") {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), Arrangement.spacedBy(22.dp)) {
            Section("Sujets") { for ((s, t) in Alertes.sujets) ligne("s:$s", t) }
            if (c.categories.isNotEmpty()) Section("Catégories") { for (x in c.categories) ligne("c:${x.slug}", x.titre) }
            if (emissions.isNotEmpty() || gens.isNotEmpty()) Section("Émissions et invités suivis") {
                for (s in emissions) ligne("e:$s", c.emission(s)?.titre ?: s)
                for (s in gens) ligne("p:$s", c.personne(s)?.nom ?: s)
            }
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Txt("Pour une émission ou un invité, touchez la cloche en haut de sa page.", 13, couleur = Couleurs.Second)
                if (Alertes.identifiant.isNotEmpty()) androidx.compose.foundation.text.selection.SelectionContainer { Txt(Alertes.identifiant, 11, couleur = Couleurs.Tiers) }
            }
        }
    }
}
