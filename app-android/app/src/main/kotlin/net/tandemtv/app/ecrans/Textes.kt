package net.tandemtv.app.ecrans

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.OpenInNew
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.SmartDisplay
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import net.tandemtv.app.donnees.Contenu
import net.tandemtv.app.donnees.Reseau
import net.tandemtv.coeur.Bloc
import net.tandemtv.coeur.Bout
import net.tandemtv.coeur.Formats
import net.tandemtv.coeur.PageTexte
import net.tandemtv.coeur.RevueDePresse
import net.tandemtv.coeur.Site
import net.tandemtv.coeur.majuscule

/** Gras, italique et liens du markdown du site. */
@Composable
fun TexteEnrichi(texte: String, taille: Int = 17, couleur: Color = Color.White.copy(alpha = 0.92f), modifier: Modifier = Modifier, italique: Boolean = false) {
    val c = LocalContext.current
    val a: AnnotatedString = remember(texte) {
        buildAnnotatedString {
            for (b in Bout.lire(texte)) {
                val s = SpanStyle(fontWeight = if (b.gras) FontWeight.Bold else null, fontStyle = if (b.italique) FontStyle.Italic else null)
                val lien = b.lien
                if (lien != null) withLink(LinkAnnotation.Clickable(lien, TextLinkStyles(SpanStyle(color = Couleurs.Ciel, textDecoration = TextDecoration.Underline))) { Nav.lien(c, lien) }) { withStyle(s) { append(b.texte) } }
                else withStyle(s) { append(b.texte) }
            }
        }
    }
    Text(a, modifier, color = couleur, fontSize = taille.sp, fontStyle = if (italique) FontStyle.Italic else null, lineHeight = 1.42.em)
}

@Composable
private fun VueBloc(b: Bloc) {
    val c = LocalContext.current
    when (b.genre) {
        Bloc.Genre.INTERTITRE -> Titre(b.texte, 22, Modifier.padding(top = 10.dp))
        Bloc.Genre.SOUS_TITRE -> Txt(b.texte, 17, FontWeight.SemiBold, Couleurs.Ciel, Modifier.padding(top = 4.dp))
        Bloc.Genre.SEPARATEUR -> Box(Modifier.padding(vertical = 6.dp).size(40.dp, 3.dp).background(Couleurs.RougeFond))
        Bloc.Genre.PUCE -> Row(horizontalArrangement = Arrangement.spacedBy(9.dp)) { Box(Modifier.padding(top = 10.dp).size(5.dp).background(Couleurs.Ciel, CircleShape)); TexteEnrichi(b.texte) }
        Bloc.Genre.CITATION -> Row(Modifier.height(androidx.compose.foundation.layout.IntrinsicSize.Min), Arrangement.spacedBy(10.dp)) {
            Box(Modifier.width(3.dp).fillMaxHeight().background(Couleurs.RougeFond)); TexteEnrichi(b.texte, couleur = Color.White.copy(alpha = 0.85f), italique = true)
        }
        Bloc.Genre.PARAGRAPHE -> TexteEnrichi(b.texte)
        Bloc.Genre.VIDEO -> Contenu.catalogue.video(b.texte)?.let { v -> Carte(rayon = 12.dp) { LigneVideo(v) } }
            ?: LienIcone("Voir l'émission sur YouTube", Icons.Filled.SmartDisplay) { Nav.dehors(c, "https://www.youtube.com/watch?v=${b.texte}") }
    }
}

// --- Sujets ------------------------------------------------------------------------------

@Composable
fun SujetsEcran() {
    val c = Contenu.catalogue
    LaunchedEffect(Unit) { Contenu.chargerSujets() }
    val groupes = remember(c.sujets) { c.sujets.groupBy { it.groupe.ifEmpty { "Autres sujets" } }.toList() }
    CadrePage("Sujets") {
        LazyColumn(contentPadding = PaddingValues(vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(26.dp)) {
            item {
                Txt(
                    "Des dossiers construits à partir de ce qui a été dit à l'antenne de Tandem TV, avec les émissions d'où ils viennent.",
                    couleur = Color.White.copy(alpha = 0.75f), modifier = Modifier.padding(horizontal = 16.dp),
                )
            }
            if (groupes.isEmpty()) item { Attente() }
            items(groupes, key = { it.first }) { (nom, liste) ->
                Rangee(nom, espace = 12.dp) {
                    items(liste, key = { it.slug }) { s ->
                        Column(Modifier.width(260.dp).clickable { Nav.ouvrir(Page.Sujet(s.slug)) }, Arrangement.spacedBy(5.dp)) {
                            Vignette(Site.url(s.photo))
                            Txt(s.menu, 15, FontWeight.Bold, lignes = 2)
                            Txt(s.description, 12, couleur = Color.White.copy(alpha = 0.65f), lignes = 3)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun SujetEcran(slug: String) {
    val c = Contenu.catalogue
    LaunchedEffect(Unit) { Contenu.chargerSujets() }
    val s = c.sujets.firstOrNull { it.slug == slug } ?: return CadrePage("Sujets") { Attente() }
    val blocs = remember(s) { Bloc.lire(s.texte) }
    CadrePage(s.menu) {
        LazyColumn(contentPadding = PaddingValues(bottom = 30.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            if (s.photo.isNotEmpty()) item {
                Box {
                    Vignette(Site.url(s.photo), Modifier.fillMaxWidth(), rayon = 0.dp)
                    if (s.credit.isNotEmpty()) Txt(s.credit, 9, modifier = Modifier.align(Alignment.BottomEnd).padding(6.dp).background(Color.Black.copy(alpha = 0.45f)).padding(4.dp))
                }
            }
            item { Column(Modifier.padding(horizontal = 16.dp), Arrangement.spacedBy(8.dp)) { if (s.groupe.isNotEmpty()) Etiquette(s.groupe.uppercase()); Titre(s.titre, 28) } }
            items(blocs) { b -> Box(Modifier.padding(horizontal = 16.dp)) { VueBloc(b) } }
        }
    }
}

/** Confidentialite et mentions legales : le texte du site, mis en page dans l'app. */
@Composable
fun PageTexteEcran(slug: String) {
    val titre = if (slug == "confidentialite") "Politique de confidentialité" else "Mentions légales"
    var page by remember { mutableStateOf<PageTexte?>(null) }
    var echec by remember { mutableStateOf(false) }
    LaunchedEffect(slug) { page = Contenu.page(slug); echec = page == null }
    val blocs = remember(page) { page?.let { Bloc.lire(it.texte) }.orEmpty() }
    CadrePage("") {
        LazyColumn(contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 30.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            item { Titre(titre, 28) }
            if (echec) item { Txt("Cette page se lit aussi sur tandemtv.net.", couleur = Couleurs.Second) } else if (page == null) item { Attente() }
            items(blocs) { VueBloc(it) }
        }
    }
}

// --- Revue de presse ----------------------------------------------------------------------

@Composable
fun RevueEcran() {
    val adresse = Contenu.catalogue.config.revueDePresse
    var revue by remember { mutableStateOf<RevueDePresse?>(null) }
    var essai by remember { mutableIntStateOf(0) }
    var echec by remember { mutableStateOf(false) }
    LaunchedEffect(essai) {
        val html = Reseau.texte(adresse)
        val r = withContext(Dispatchers.Default) { html?.let { runCatching { RevueDePresse.lire(it) }.getOrNull() } }
        if (r != null && r.rubriques.isNotEmpty()) revue = r else echec = true
    }
    CadrePage("Revue de presse") {
        val r = revue
        if (r == null && echec) Column(Modifier.fillMaxWidth().padding(40.dp), Arrangement.spacedBy(10.dp), Alignment.CenterHorizontally) {
            Txt("La revue de presse n'est pas disponible pour le moment.", couleur = Couleurs.Second, centre = true)
            TextButton({ echec = false; essai++ }) { Txt("Réessayer", 15, FontWeight.Bold, Couleurs.Accent) }
        } else if (r == null) Attente()
        else LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Etiquette("REVUE DE PRESSE")
                    Titre(Formats.datesEnToutesLettres(r.titre.replace("Revue de presse ", "")).majuscule(), 26)
                    Txt("Les principales actualités israéliennes en français, recoupées entre plusieurs médias.", couleur = Couleurs.Second)
                }
            }
            for (rub in r.rubriques) {
                item { TitreBarre(rub.nom.uppercase()) { Txt(it, 17, FontWeight.Black) } }
                items(rub.articles) { a ->
                    Carte(rayon = 16.dp) {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Titre(a.titre, 20)
                            a.paragraphes.forEach { Txt(it, 17, couleur = Color.White.copy(alpha = 0.9f), interligne = 1.42.em) }
                        }
                    }
                }
            }
            if (r.sources.isNotEmpty()) item { Column(Modifier.padding(top = 6.dp), Arrangement.spacedBy(6.dp)) { Etiquette("SOURCES CONSULTÉES", Couleurs.Second); Txt(r.sources, 13, couleur = Color.White.copy(alpha = 0.7f)) } }
        }
    }
}

@Composable
private fun TitreBarre(texte: String, titre: @Composable (String) -> Unit) = Row(Modifier.padding(top = 10.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
    Box(Modifier.size(4.dp, 20.dp).background(Couleurs.RougeFond)); titre(texte)
}

// --- Qui sommes-nous -----------------------------------------------------------------------------

@Composable
fun AProposEcran() {
    val c = Contenu.catalogue
    val contexte = LocalContext.current
    LaunchedEffect(Unit) { Contenu.chargerMediasAmis() }
    CadrePage("Qui sommes-nous") {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), Arrangement.spacedBy(24.dp)) {
            Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(14.dp), Alignment.CenterHorizontally) {
                Logo(90.dp)
                Txt("Israël et le monde juif : interviews, infos et analyses, à la télé, à la radio et en vidéo.", 19, FontWeight.Bold, centre = true, italique = true, police = PoliceTitre)
            }
            Partie("La chaîne") {
                TexteEnrichi("**Tandem TV** est une chaîne de télévision francophone basée en Israël, diffusée sur le **canal 14 du bouquet Annatel TV**, sur Internet, et désormais sur **Tandem Radio**.")
                TexteEnrichi("Notre travail tient en une idée simple : donner le temps à la parole. Là où l'actualité sur Israël et le Proche-Orient se traite ailleurs en séquences de quelques minutes, Tandem TV fait le pari de l'entretien long, mené jusqu'au bout, et de l'analyse qui accepte la complexité.")
            }
            Partie("Notre ligne éditoriale") {
                TexteEnrichi("Nous couvrons l'actualité d'Israël, du monde juif et de la scène internationale à travers des **interviews exclusives** et des **analyses approfondies** : politique, société, justice, médias, histoire, spiritualité et culture.")
                TexteEnrichi("Nous recevons des voix qui ne pensent pas la même chose. Les propos tenus par nos invités n'engagent qu'eux : notre rôle est de leur donner un cadre pour s'expliquer vraiment, et au spectateur les moyens de se faire son opinion.")
            }
            Partie("L'équipe") {
                TexteEnrichi("**Michael Wolf** dirige la publication. Chaque émission est portée par un journaliste ou un intervieweur qui lui donne son ton.")
                LienIcone("Les visages de Tandem", Icons.Filled.Groups) { Nav.ouvrir(Page.Invites) }
            }
            Partie("Nous écrire") {
                TexteEnrichi("Question, proposition de sujet, demande d'interview ou signalement d'erreur : nous répondons généralement sous 48 heures ouvrées.")
                BoutonMail("Écrire à la rédaction", Icons.Filled.Email) { Nav.mail(contexte, c.config.contact) }
                BoutonMail("Proposer un invité ou un sujet", Icons.Filled.PersonAdd) { Nav.mail(contexte, c.config.contact, "Proposition d'invité ou de sujet") }
                BoutonMail("Partenariat média", Icons.Filled.Link) { Nav.mail(contexte, c.config.contact, "Partenariat") }
            }
            if (c.mediasAmis.isNotEmpty()) Partie("Nos partenaires") {
                TexteEnrichi("Tandem TV n'avance pas seule. Voici les médias avec lesquels la chaîne collabore.")
                c.mediasAmis.forEach { m ->
                    Carte {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                                AsyncImage(Site.url(m.logo), null, Modifier.size(56.dp).clip(RoundedCornerShape(10.dp)).background(Color.White))
                                Column { Txt(m.nom, 17, FontWeight.SemiBold); if (m.baseline.isNotEmpty()) Txt(m.baseline, 12, couleur = Couleurs.Ciel) }
                            }
                            if (m.visuel.isNotEmpty()) AsyncImage(Site.url(m.visuel), null, Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)), contentScale = ContentScale.FillWidth)
                            Txt(m.description, 15, couleur = Color.White.copy(alpha = 0.85f))
                            m.liens.forEach { l -> LienIcone(l.libelle, Icons.Filled.OpenInNew) { Nav.dehors(contexte, l.url) } }
                        }
                    }
                }
            }
            Partie("Droits et rediffusion") { TexteEnrichi("Les vidéos de Tandem TV sont sa propriété. Toute reprise, même partielle, demande un accord écrit préalable.") }
        }
    }
}

@Composable
private fun Partie(titre: String, contenu: @Composable () -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(10.dp)) { TitreBarre(titre) { Titre(it) }; contenu() }

@Composable
private fun BoutonMail(titre: String, icone: ImageVector, action: () -> Unit) = Row(
    Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color.White.copy(alpha = 0.07f)).clickable(onClick = action).padding(14.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically,
) {
    Icon(icone, null, Modifier.size(22.dp), Color.White); Txt(titre, 15, FontWeight.SemiBold, modifier = Modifier.weight(1f)); Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = Couleurs.Second)
}
