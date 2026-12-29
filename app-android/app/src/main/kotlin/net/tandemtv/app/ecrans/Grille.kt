package net.tandemtv.app.ecrans

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import net.tandemtv.app.donnees.Contenu
import net.tandemtv.app.lecteur.LecteurAudio
import net.tandemtv.coeur.EnDirect
import net.tandemtv.coeur.Formats
import net.tandemtv.coeur.PassageRadio
import net.tandemtv.coeur.majuscule

/** Les programmes : la TV d'abord, puis la radio. */
@Composable
fun GrilleEcran() {
    var radio by rememberSaveable { mutableStateOf(false) }
    CadrePage("Grille TV et radio") {
        Column {
            Segments(listOf("Télévision", "Radio"), if (radio) 1 else 0, Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) { radio = it == 1 }
            if (radio) GrilleRadio() else GrilleTele()
        }
    }
}

@Composable
fun Segments(choix: List<String>, actif: Int, modifier: Modifier = Modifier, choisir: (Int) -> Unit) =
    Row(modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(Color.White.copy(alpha = 0.1f)).padding(3.dp)) {
        choix.forEachIndexed { i, t ->
            Txt(
                t, 14, FontWeight.SemiBold, centre = true, lignes = 1,
                modifier = Modifier.weight(1f).clip(RoundedCornerShape(8.dp)).background(if (i == actif) Color.White.copy(alpha = 0.25f) else Color.Transparent)
                    .clickable { choisir(i) }.semantics { selected = i == actif }.padding(vertical = 8.dp),
            )
        }
    }

@Composable
private fun EnTete(t: String) = Titre(t, 18, Modifier.fillMaxWidth().background(Couleurs.Nuit).padding(horizontal = 16.dp, vertical = 10.dp))

@Composable
private fun Ligne(heure: String, titre: String, detail: String, maintenant: Boolean, passe: Boolean, page: Page?) = LigneHeure(
    heure, titre, detail,
    Modifier.background(if (maintenant) Couleurs.Bleu.copy(alpha = 0.35f) else Color.Transparent)
        .then(if (page != null) Modifier.clickable { Nav.ouvrir(page) } else Modifier).alpha(if (passe) 0.5f else 1f).padding(horizontal = 16.dp),
    maintenant,
)

@Composable
private fun GrilleTele() {
    val c = Contenu.catalogue
    val t = horloge(60)
    val liste = c.grille
    val enCours = liste.indexOfLast { it.debut <= t }
    val jours = remember(liste) { liste.withIndex().groupBy { Formats.jour(it.value.debut) } }
    val etat = rememberLazyListState()
    // On arrive sur l'emission en cours, pas au debut de la journee.
    LaunchedEffect(liste) {
        if (enCours > 0) etat.scrollToItem(enCours + jours.keys.indexOf(Formats.jour(liste[enCours].debut)))
    }
    LazyColumn(state = etat, contentPadding = PaddingValues(bottom = 20.dp)) {
        if (liste.isEmpty()) item { Txt("La grille TV s'affichera ici dès qu'elle sera publiée.", couleur = Couleurs.Second, modifier = Modifier.padding(16.dp)) }
        for ((jour, programmes) in jours) {
            stickyHeader(jour) { EnTete(jour.majuscule()) }
            items(programmes, key = { it.index }) { (i, p) ->
                val page = remember(c, i) { c.videoDuProgramme(p)?.let { Page.Video(it.id) } ?: c.emissionNommee(p.emission)?.let { Page.Emission(it.slug) } }
                Ligne(Formats.heure(p.debut), p.emission, p.sujet, i == enCours, i < enCours, page)
            }
        }
    }
}

/** La radio n'a pas de grille figee : ce qui passe, la suite, ce qui vient de passer. */
@Composable
private fun GrilleRadio() {
    val c = Contenu.catalogue
    val l = LecteurAudio
    val t = horloge(60)
    LaunchedEffect(t) { l.relever() }
    val enCours = l.radio.enCours ?: l.titreEnCours.takeIf { it.isNotEmpty() }?.let { x -> EnDirect.couper(x).let { PassageRadio(it.first, it.second, null) } }
    val suite = l.radio.prochains.ifEmpty { listOfNotNull(l.radio.aSuivre) }.ifEmpty {
        val f = EnDirect.prochainFlash(t)
        (0L..2L).map { PassageRadio("Flash Info", "L'essentiel de l'actualité, à chaque heure pile", f.plusSeconds(it * 3600)) }
    }
    val passes = l.radio.derniers.ifEmpty { l.historiqueRadio }
    @Composable fun ligne(p: PassageRadio, maintenant: Boolean = false, passe: Boolean = false) = Ligne(
        p.debut?.let(Formats::heure).orEmpty(), p.emission, if (p.titre == p.emission) "" else p.titre, maintenant, passe, c.emissionNommee(p.emission)?.let { Page.Emission(it.slug) },
    )
    LazyColumn(contentPadding = PaddingValues(bottom = 20.dp)) {
        item { EnTete("Maintenant et à suivre") }
        if (enCours != null) item { ligne(enCours, maintenant = true) }
        items(suite) { ligne(it) }
        if (passes.isNotEmpty()) { item { EnTete("Vient de passer") }; items(passes) { ligne(it, passe = true) } }
    }
}
