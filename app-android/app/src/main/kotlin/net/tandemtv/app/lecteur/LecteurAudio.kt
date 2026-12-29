package net.tandemtv.app.lecteur

import android.content.ComponentName
import android.content.Context
import android.os.SystemClock
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ProcessLifecycleOwner
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import net.tandemtv.app.TandemApp
import net.tandemtv.app.donnees.Contenu
import net.tandemtv.app.donnees.Reseau
import net.tandemtv.coeur.EnDirect
import net.tandemtv.coeur.Flash
import net.tandemtv.coeur.PassageRadio
import net.tandemtv.coeur.ProgrammeRadio
import net.tandemtv.coeur.Visuel
import java.time.Instant

/**
 * Ce que les ecrans voient du lecteur audio (la radio, ou un Flash Info) et
 * les commandes qu'ils lui donnent. Le son lui-meme vit dans ServiceAudio :
 * il continue ecran eteint et dans la voiture.
 */
object LecteurAudio {
    sealed interface Source {
        data object Direct : Source
        data class Edition(val flash: Flash) : Source
    }

    var source by mutableStateOf<Source?>(null); private set
    var enLecture by mutableStateOf(false); private set
    var enAttente by mutableStateOf(false); private set
    var erreur by mutableStateOf<String?>(null); internal set
    /** « Emission — sujet » annonce par la radio. */
    var titreEnCours by mutableStateOf(""); private set
    var visuel by mutableStateOf<Visuel?>(null); private set
    var radio by mutableStateOf(ProgrammeRadio.VIDE); private set
    var historiqueRadio by mutableStateOf<List<PassageRadio>>(emptyList()); private set
    var finMinuteur by mutableStateOf<Instant?>(null); private set

    private lateinit var contexte: Context
    private var controleur: MediaController? = null
    private var connexion = false
    private val enAttenteDeConnexion = mutableListOf<(MediaController) -> Unit>()
    private var minuteur: Job? = null
    /** Une voiture (ou un autre navigateur) affiche nos listes. */
    internal var voitureActive = false
    /** Prevenu a chaque nouveau titre ou programme (le service met a jour l'ecran verrouille). */
    internal var surAntenne: (() -> Unit)? = null

    fun demarrer(c: Context) {
        contexte = c
        TandemApp.portee.launch {
            Contenu.chargerSiBesoin()
            while (true) {
                // L'accueil montre ce qui passe a la radio meme sans l'ecouter ;
                // app fermee et silence : on ne derange pas le reseau.
                if (visible || voitureActive || (source == Source.Direct && (enLecture || enAttente))) relever()
                delay(30_000)
            }
        }
    }

    private val visible get() = ProcessLifecycleOwner.get().lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)

    suspend fun relever() {
        val config = Contenu.catalogue.config
        Reseau.texte(config.radioEnDirect)?.let { j ->
            runCatching {
                EnDirect.titre(j)?.let { titreEnCours = it }
                historiqueRadio = EnDirect.historique(j)
            }
        }
        radio = Reseau.texte(config.radioASuivre)?.let { runCatching { ProgrammeRadio.lire(it) }.getOrNull() } ?: ProgrammeRadio.VIDE
        visuel = Contenu.catalogue.visuelRadio(titreEnCours)
        surAntenne?.invoke()
    }

    val nomRadio get() = Contenu.catalogue.config.radioNom

    /** (emission, sujet). Sans tiret : tout est le sujet. */
    val morceaux: Pair<String, String> get() {
        val (e, s) = titreEnCours.split(" — ", limit = 2).let { if (it.size < 2) nomRadio to titreEnCours else it[0].trim() to it[1].trim() }
        return e.ifEmpty { nomRadio } to s.ifEmpty { e }
    }

    val titreAffiche: String get() = when (val s = source) {
        Source.Direct -> nomRadio
        is Source.Edition -> s.flash.intitule()
        null -> ""
    }
    val sousTitreAffiche: String get() = when (val s = source) {
        Source.Direct -> titreEnCours.ifEmpty { "À l'antenne" }
        is Source.Edition -> s.flash.titres.firstOrNull() ?: "Flash Info"
        null -> ""
    }
    val actif get() = enLecture || enAttente
    val radioActive get() = source == Source.Direct && actif
    fun joue(f: Flash) = (source as? Source.Edition)?.flash?.slug == f.slug && actif

    // --- Commandes -----------------------------------------------------------------

    fun ecouterDirect() = jouer(ServiceAudio.RADIO)

    fun ecouter(f: Flash) {
        if (f.media == null) { erreur = "Ce Flash n'a pas encore de son."; return }
        jouer(ServiceAudio.FLASH + f.slug)
    }

    private fun jouer(id: String) = avec {
        erreur = null
        it.setMediaItem(MediaItem.Builder().setMediaId(id).build())
        it.prepare()
        it.play()
    }

    fun basculer() { if (actif) pause() else reprendre() }
    fun pause() = avec { it.pause() }
    fun reprendre() = when (val s = source) {
        is Source.Edition -> avec { c ->
            if (c.playbackState == Player.STATE_ENDED || c.playbackState == Player.STATE_IDLE) ecouter(s.flash) else c.play()
        }
        else -> ecouterDirect()
    }
    fun arreter() = avec { it.stop(); it.clearMediaItems(); source = null }

    /** « Arreter dans 15, 30 ou 60 minutes ». */
    fun regler(minutes: Int?) {
        minuteur?.cancel()
        finMinuteur = minutes?.let { Instant.now().plusSeconds(it * 60L) }
        minutes ?: return
        val fin = SystemClock.elapsedRealtime() + minutes * 60_000L
        minuteur = TandemApp.portee.launch {
            while (SystemClock.elapsedRealtime() < fin) delay(minOf(20_000L, maxOf(200L, fin - SystemClock.elapsedRealtime())))
            pause()
            finMinuteur = null
        }
    }

    // --- Liaison avec le service ------------------------------------------------------

    private fun avec(action: (MediaController) -> Unit) {
        controleur?.takeIf { it.isConnected }?.let { action(it); return }
        enAttenteDeConnexion += action
        if (connexion) return
        connexion = true
        val f = MediaController.Builder(contexte, SessionToken(contexte, ComponentName(contexte, ServiceAudio::class.java))).buildAsync()
        f.addListener({
            connexion = false
            val c = runCatching { f.get() }.getOrNull()
            val actions = enAttenteDeConnexion.toList()
            enAttenteDeConnexion.clear()
            if (c == null) { erreur = "Lecture impossible pour le moment."; return@addListener }
            controleur = c
            actions.forEach { it(c) }
        }, ContextCompat.getMainExecutor(contexte))
    }

    /** Appele par le service a chaque changement du lecteur. */
    internal fun etat(p: Player) {
        val id = p.currentMediaItem?.mediaId.orEmpty()
        source = when {
            id == ServiceAudio.RADIO -> Source.Direct
            id.startsWith(ServiceAudio.FLASH) -> {
                val slug = id.removePrefix(ServiceAudio.FLASH)
                Contenu.catalogue.flashs.firstOrNull { it.slug == slug }?.let(Source::Edition) ?: source
            }
            else -> null
        }
        val fini = p.playbackState == Player.STATE_ENDED && source != Source.Direct
        enLecture = p.isPlaying
        enAttente = p.playWhenReady && !p.isPlaying && !fini && source != null &&
            p.playbackSuppressionReason == Player.PLAYBACK_SUPPRESSION_REASON_NONE &&
            (source == Source.Direct || p.playbackState != Player.STATE_IDLE)
    }

    internal fun oublier() {
        controleur = null
        source = null; enLecture = false; enAttente = false
    }
}
