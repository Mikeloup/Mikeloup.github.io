package net.tandemtv.app

import android.app.PictureInPictureParams
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.util.Rational
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.annotation.OptIn
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.edit
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.lifecycleScope
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import com.google.android.play.core.review.ReviewManagerFactory
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import net.tandemtv.app.donnees.Contenu
import net.tandemtv.app.donnees.Memoire
import net.tandemtv.app.donnees.Notifications
import net.tandemtv.app.ecrans.Essais
import net.tandemtv.app.ecrans.Nav
import net.tandemtv.app.ecrans.Onglet
import net.tandemtv.app.ecrans.Page
import net.tandemtv.app.ecrans.Racine
import net.tandemtv.app.ecrans.ThemeTandem
import net.tandemtv.app.lecteur.LecteurAudio
import net.tandemtv.coeur.Cible
import net.tandemtv.coeur.Site

class MainActivity : ComponentActivity() {
    private val captures get() = BuildConfig.DEBUG && (intent.hasExtra("onglet") || intent.hasExtra("ouvrir"))

    override fun onCreate(etat: Bundle?) {
        setTheme(R.style.Theme_Tandem)
        super.onCreate(etat)
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
        // Vertical sur un telephone (les ecrans sont dessines pour) ; libre sur une tablette.
        if (resources.configuration.smallestScreenWidthDp < 600) requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        onBackPressedDispatcher.addCallback(this, retourPleinEcran)
        if (BuildConfig.DEBUG) intent.getStringExtra("siteBase")?.let { Site.base = it }
        setContent { ThemeTandem { Racine() } }
        if (etat == null) {
            val p = Memoire.prefs
            Nav.bienvenue = (BuildConfig.DEBUG && intent.getBooleanExtra("bienvenue", false)) || (!p.getBoolean("bienvenueVue", false) && !captures && intent.data == null)
            traiter(intent)
            if (BuildConfig.DEBUG) essais(intent)
        }
    }

    override fun onNewIntent(i: Intent) {
        super.onNewIntent(i)
        setIntent(i)
        traiter(i)
        if (BuildConfig.DEBUG) essais(i)
    }

    override fun onStart() {
        super.onStart()
        Notifications.relire(this)
        lifecycleScope.launch { Contenu.chargerSiBesoin(); LecteurAudio.relever() }
        lifecycleScope.launch { Notifications.majSilence(Memoire.ville) }
        if (!captures) compterOuverture()
    }

    // --- Liens : notifications, widget, raccourcis, pages du site ---------------------------

    private fun traiter(i: Intent) {
        if (i.action == MediaStore.INTENT_ACTION_MEDIA_PLAY_FROM_SEARCH) { Nav.antenne(radio = true); LecteurAudio.ecouterDirect(); return }
        val lien = i.data?.toString() ?: return
        when (val c = Cible.lire(lien)) {
            Cible.Radio -> { Nav.antenne(radio = true); if (!LecteurAudio.actif) LecteurAudio.ecouterDirect() }
            Cible.Tele -> Nav.antenne(radio = false)
            is Cible.Edition -> lifecycleScope.launch {
                Contenu.chargerSiBesoin()
                if (c.slug.isNotEmpty() && Contenu.catalogue.flashs.none { it.slug == c.slug }) Contenu.charger()
                Nav.accueil(Page.Flash(c.slug))
            }
            is Cible.Fiche -> lifecycleScope.launch {
                Contenu.chargerSiBesoin()
                // Video toute neuve : on recharge ; toujours absente, on l'ouvre sur YouTube.
                if (Contenu.catalogue.video(c.id) == null) Contenu.charger()
                if (Contenu.catalogue.video(c.id) != null) Nav.accueil(Page.Video(c.id)) else Nav.dehors(this@MainActivity, "https://www.youtube.com/watch?v=${c.id}")
            }
            null -> if (lien.startsWith("http")) Nav.web(this, lien)
        }
    }

    /** Ouvre un ecran precis pour les captures : --es onglet flash, --es ouvrir video… */
    private fun essais(i: Intent) {
        Essais.filtre = i.getStringExtra("filtre"); Essais.categorie = i.getStringExtra("categorie")
        i.getStringExtra("onglet")?.let { cle -> Onglet.entries.firstOrNull { it.cle == cle }?.let { Nav.onglet = it; Nav.pile.clear() } }
        i.getStringExtra("direct")?.let { Nav.choisirDirect(it == "radio") }
        if (i.getStringExtra("lecture") == "direct") LecteurAudio.ecouterDirect()
        val ouvrir = i.getStringExtra("ouvrir") ?: return
        val cle = i.getStringExtra("cle").orEmpty()
        lifecycleScope.launch {
            Contenu.chargerSiBesoin()
            val c = Contenu.catalogue
            when (ouvrir) {
                "video" -> (c.video(cle) ?: c.videos.firstOrNull { c.personnesDe(it).isNotEmpty() })?.let { Page.Video(it.id) }
                "emission" -> (c.emission(cle) ?: c.emissions.maxByOrNull { it.nombre })?.let { Page.Emission(it.slug) }
                "personne" -> Page.Personne(cle)
                "flash" -> Page.Flash(cle)
                "sujet" -> { Contenu.chargerSujets(); (Contenu.catalogue.sujets.firstOrNull { it.slug == cle } ?: Contenu.catalogue.sujets.firstOrNull())?.let { Page.Sujet(it.slug) } }
                "media" -> c.medias.firstOrNull()?.let { Page.Media(it.id) }
                "revue" -> Page.Revue
                "confidentialite" -> Page.Texte("confidentialite")
                "invites" -> Page.Invites
                "sujets" -> Page.Sujets
                "grille" -> Page.Grille
                "medias" -> Page.Medias
                "apropos" -> Page.APropos
                "reglages" -> Page.Reglages
                "alertes" -> Page.MesAlertes
                "recherche" -> Page.Recherche
                "historique" -> Page.Historique
                "emissions" -> Page.Emissions
                "top10" -> Page.Top10
                else -> null
            }?.let { Nav.pile.clear(); Nav.ouvrir(it) }
        }
    }

    // --- Note sur Google Play : apres plusieurs jours, une fois par version au plus -----------------

    private fun compterOuverture() {
        val p = Memoire.prefs
        val n = p.getInt("nbOuvertures", 0) + 1
        val premiere = p.getLong("premiereOuverture", 0L).takeIf { it > 0 } ?: System.currentTimeMillis()
        p.edit { putInt("nbOuvertures", n); putLong("premiereOuverture", premiere) }
        if (n < 6 || System.currentTimeMillis() - premiere < 3 * 86_400_000L || p.getInt("noteDemandee", 0) == BuildConfig.VERSION_CODE || Nav.bienvenue) return
        p.edit { putInt("noteDemandee", BuildConfig.VERSION_CODE) }
        lifecycleScope.launch {
            delay(4_000)
            val m = ReviewManagerFactory.create(this@MainActivity)
            m.requestReviewFlow().addOnCompleteListener { if (it.isSuccessful && !isFinishing) m.launchReviewFlow(this@MainActivity, it.result) }
        }
    }

    // --- Plein ecran (TV et videos), en paysage ---------------------------------------------------------

    /** Le lecteur de la TV affiche en ce moment, pour l'image dans l'image. */
    var lecteurTele: ExoPlayer? = null
    var enPleinEcran by mutableStateOf(false)
        private set
    private var calque: FrameLayout? = null
    private var fermeture: () -> Unit = {}
    private val retourPleinEcran = object : OnBackPressedCallback(false) { override fun handleOnBackPressed() = quitterPleinEcran() }

    fun pleinEcran(vue: View, fini: () -> Unit) {
        if (calque != null) return fini()
        fermeture = fini
        calque = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK); keepScreenOn = true
            addView(vue, FrameLayout.LayoutParams(-1, -1))
            (window.decorView as ViewGroup).addView(this, ViewGroup.LayoutParams(-1, -1))
        }
        enPleinEcran = true
        retourPleinEcran.remove(); onBackPressedDispatcher.addCallback(this, retourPleinEcran.apply { isEnabled = true })
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        if (Build.VERSION.SDK_INT >= 28) window.attributes = window.attributes.apply { layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES }
        WindowCompat.getInsetsController(window, window.decorView).apply {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE; hide(WindowInsetsCompat.Type.systemBars())
        }
    }

    @OptIn(UnstableApi::class)
    fun pleinEcran(p: ExoPlayer) {
        val v = PlayerView(this)
        v.setShowNextButton(false); v.setShowPreviousButton(false)
        v.setFullscreenButtonClickListener { quitterPleinEcran() }
        v.setFullscreenButtonState(true)
        enPleinEcran = true
        v.player = p
        pleinEcran(v) { v.player = null }
    }

    fun quitterPleinEcran() {
        val c = calque ?: return
        calque = null
        retourPleinEcran.isEnabled = false
        fermeture()
        fermeture = {}
        c.removeAllViews()
        (window.decorView as ViewGroup).removeView(c)
        enPleinEcran = false
        requestedOrientation = if (resources.configuration.smallestScreenWidthDp < 600) ActivityInfo.SCREEN_ORIENTATION_PORTRAIT else ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        WindowCompat.getInsetsController(window, window.decorView).show(WindowInsetsCompat.Type.systemBars())
    }

    // --- Image dans l'image : la TV continue dans un coin quand on quitte l'app ----------------------------

    private var teleJoue = false
    private val pipPossible get() = packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
    private fun reglages(): PictureInPictureParams = PictureInPictureParams.Builder().setAspectRatio(Rational(16, 9))
        .apply { if (Build.VERSION.SDK_INT >= 31) { setAutoEnterEnabled(teleJoue); setSeamlessResizeEnabled(true) } }.build()

    fun imageDansImage(joue: Boolean) {
        teleJoue = joue
        if (pipPossible && Build.VERSION.SDK_INT >= 31) runCatching { setPictureInPictureParams(reglages()) }
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (teleJoue && pipPossible && Build.VERSION.SDK_INT < 31) runCatching { enterPictureInPictureMode(reglages()) }
    }

    private var ouvertPourPip = false
    override fun onPictureInPictureModeChanged(dedans: Boolean, c: Configuration) {
        super.onPictureInPictureModeChanged(dedans, c)
        // La petite fenetre ne montre que la TV, pas toute l'app en miniature.
        if (dedans && !enPleinEcran) lecteurTele?.let { ouvertPourPip = true; pleinEcran(it) }
        (calque?.getChildAt(0) as? PlayerView)?.useController = !dedans
        if (!dedans && ouvertPourPip) { ouvertPourPip = false; quitterPleinEcran() }
    }
}
