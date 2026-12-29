package net.tandemtv.app.ecrans

import android.annotation.SuppressLint
import android.graphics.Color as CouleurAndroid
import android.net.Uri
import android.view.View
import android.view.ViewGroup
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Sensors
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.SmartDisplay
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay
import net.tandemtv.app.MainActivity
import net.tandemtv.app.donnees.Contenu
import net.tandemtv.app.donnees.Memoire
import net.tandemtv.app.lecteur.LecteurAudio
import net.tandemtv.coeur.Formats
import net.tandemtv.coeur.Personne
import net.tandemtv.coeur.Video

@Composable
fun VideoEcran(id: String) {
    val c = Contenu.catalogue
    val v = c.video(id) ?: return CadrePage("Vidéo") { EtatVide("Cette vidéo n'est pas encore dans le catalogue.") }
    val contexte = LocalContext.current
    var ouvert by rememberSaveable { mutableStateOf(false) }
    val gens = remember(c, id) { c.personnesDe(v) }
    val autres = remember(c, id) { c.videos.filter { it.emissionSlug == v.emissionSlug && it.id != id }.take(10) }
    // Une video et la radio en meme temps, c'est deux voix : on coupe la radio.
    LaunchedEffect(id) { if (LecteurAudio.actif) LecteurAudio.pause() }
    CadrePage("") {
        Column(Modifier.fillMaxSize()) {
            LecteurYouTube(v, Modifier.fillMaxWidth().aspectRatio(16f / 9))
            Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(top = 14.dp, bottom = 20.dp), Arrangement.spacedBy(18.dp)) {
                Column(Modifier.padding(horizontal = 16.dp), Arrangement.spacedBy(10.dp)) {
                    Etiquette(v.emission.uppercase())
                    Txt(v.titre, 24, FontWeight.Black)
                    Txt(listOfNotNull(v.date?.let(Formats::court), v.dureeLisible.ifEmpty { null }, if (v.vues > 0) "%,d vues".format(java.util.Locale.FRENCH, v.vues) else null).joinToString("  ·  "), 13, couleur = Couleurs.Second)
                    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), Arrangement.SpaceBetween) {
                        val dedans = Memoire.dansMaListe(id)
                        Action(if (dedans) Icons.Filled.Check else Icons.Filled.Add, "Ma liste") { Memoire.basculerMaListe(id) }
                        Action(Icons.Filled.Share, "Partager") { Nav.partager(contexte, v.titre, v.lienSite) }
                        Action(Icons.Filled.SmartDisplay, "YouTube") { Nav.dehors(contexte, v.lienYouTube) }
                        Action(Icons.Filled.Sensors, "Radio") { LecteurAudio.ecouterDirect() }
                        Action(Icons.Filled.Email, "Nous écrire") { Nav.mail(contexte, c.config.contact, "${v.emission} : ${v.titre}") }
                    }
                    if (v.resume.isNotEmpty()) Column(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Color.White.copy(alpha = 0.07f)).clickable { ouvert = !ouvert }.animateContentSize().padding(14.dp),
                        Arrangement.spacedBy(6.dp),
                    ) {
                        Txt(v.resume, 15, couleur = Color.White.copy(alpha = 0.85f), lignes = if (ouvert) Int.MAX_VALUE else 3)
                        Txt(if (ouvert) "Réduire" else "Afficher plus", 15, FontWeight.Bold)
                    }
                }
                if (gens.isNotEmpty()) Column(Modifier.padding(horizontal = 16.dp), Arrangement.spacedBy(10.dp)) {
                    Titre(if (gens.size > 1) "Les intervenants" else "L'intervenant", 19)
                    gens.forEach { LigneIntervenant(it) }
                }
                if (autres.isNotEmpty()) Rangee("Dans la même émission", espace = 14.dp) { videos(autres, 220.dp) }
            }
        }
    }
}

@Composable
private fun Action(icone: ImageVector, texte: String, action: () -> Unit) =
    Column(Modifier.width(64.dp).clip(RoundedCornerShape(10.dp)).clickable(onClick = action), Arrangement.spacedBy(5.dp), Alignment.CenterHorizontally) {
        Box(Modifier.size(48.dp).background(Color.White.copy(alpha = 0.1f), CircleShape), Alignment.Center) { Icon(icone, null, Modifier.size(22.dp), Color.White) }
        Txt(texte, 11, lignes = 1)
    }

@Composable
private fun LigneIntervenant(p: Personne) = Row(
    Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Couleurs.Carte).clickable { Nav.ouvrir(Page.Personne(p.slug)) }.padding(10.dp),
    Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
) {
    Portrait(p, Modifier.size(52.dp).clip(CircleShape).border(1.5.dp, Couleurs.Ciel.copy(alpha = 0.5f), CircleShape), taille = 18)
    Column(Modifier.weight(1f)) {
        Txt(p.nom, 15, FontWeight.Bold)
        if (p.ligne.isNotEmpty()) Txt(p.ligne, 12, couleur = Color.White.copy(alpha = 0.7f), lignes = 2)
    }
    Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = Couleurs.Second)
}

/**
 * Le lecteur officiel de YouTube, la seule facon permise de lire une video
 * YouTube dans une app. La vignette le couvre le temps du chargement.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun LecteurYouTube(v: Video, modifier: Modifier) {
    var pret by remember(v.id) { mutableStateOf(false) }
    var web by remember(v.id) { mutableStateOf<WebView?>(null) }
    val activite = androidx.activity.compose.LocalActivity.current as? MainActivity
    val voile by animateFloatAsState(if (pret) 0f else 1f, tween(250), label = "vignette")
    val vie = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(v.id) { delay(6_000); pret = true }   // jamais plus de 6 s de vignette
    // Toutes les 5 s, on note ou en est la video (pour « Reprendre »).
    LaunchedEffect(web, vie) {
        val w = web ?: return@LaunchedEffect
        vie.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            w.onResume()
            try {
                while (true) {
                    delay(5_000)
                    w.evaluateJavascript("(function(){var v=document.querySelector('video');return v?v.currentTime:-1})()") { r ->
                        r?.toDoubleOrNull()?.takeIf { it > 0 }?.let { Memoire.noterPosition(it, v.id) }
                    }
                }
            } finally { w.onPause() }   // autre app a l'ecran : la video s'arrete
        }
    }
    Box(modifier.background(Color.Black).clipToBounds()) {
        key(v.id) {
            AndroidView({ c ->
                WebView(c).apply {
                    layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
                    setBackgroundColor(CouleurAndroid.BLACK)
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.mediaPlaybackRequiresUserGesture = false
                    isVerticalScrollBarEnabled = false; isHorizontalScrollBarEnabled = false
                    webViewClient = object : WebViewClient() {
                        override fun onPageFinished(vue: WebView, url: String) { vue.postDelayed({ pret = true }, 500) }
                        // « Regarder sur YouTube » : dans l'app YouTube, pas dans ce petit cadre.
                        override fun shouldOverrideUrlLoading(vue: WebView, r: WebResourceRequest): Boolean {
                            if ("/embed/" in r.url.path.orEmpty() || !r.isForMainFrame) return false
                            Nav.dehors(c, r.url.toString()); return true
                        }
                    }
                    webChromeClient = object : WebChromeClient() {
                        override fun onShowCustomView(vue: View, fini: CustomViewCallback) { activite?.pleinEcran(vue) { fini.onCustomViewHidden() } }
                        override fun onHideCustomView() { activite?.quitterPleinEcran() }
                    }
                    val depart = Memoire.positions[v.id] ?: 0.0
                    val fini = v.duree > 0 && depart > v.duree - 60
                    val u = Uri.parse("https://www.youtube-nocookie.com/embed/${v.id}").buildUpon()
                        .appendQueryParameter("playsinline", "1").appendQueryParameter("rel", "0").appendQueryParameter("modestbranding", "1")
                        .appendQueryParameter("origin", "https://www.tandemtv.net")
                    if (depart > 10 && !fini) u.appendQueryParameter("start", "${depart.toInt() - 3}")
                    // YouTube refuse les integrations sans « Referer » (erreur 153).
                    loadUrl(u.build().toString(), mapOf("Referer" to "https://www.tandemtv.net/"))
                    web = this
                }
            }, Modifier.fillMaxSize(), onRelease = { it.stopLoading(); it.loadUrl("about:blank"); it.destroy() })
        }
        if (voile > 0f) Box(Modifier.fillMaxSize().alpha(voile), Alignment.Center) {
            Vignette(v.vignette, Modifier.fillMaxSize(), rayon = 0.dp)
            Box(Modifier.size(64.dp).background(Couleurs.RougeFond, CircleShape), Alignment.Center) { Icon(Icons.Filled.PlayArrow, null, Modifier.size(34.dp), Color.White) }
        }
    }
}
