package net.tandemtv.app.lecteur

import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.session.DefaultMediaNotificationProvider
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaConstants
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionError
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.ListenableFuture
import com.google.common.util.concurrent.SettableFuture
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import net.tandemtv.app.MainActivity
import net.tandemtv.app.R
import net.tandemtv.app.donnees.Contenu
import net.tandemtv.app.donnees.Reseau
import net.tandemtv.coeur.Flash
import net.tandemtv.coeur.Formats
import net.tandemtv.coeur.simplifier

/**
 * Le seul lecteur audio de l'app : la radio, ou un Flash Info. Il sert le
 * telephone, l'ecran verrouille, les ecouteurs et Android Auto.
 */
@OptIn(UnstableApi::class)
class ServiceAudio : MediaLibraryService() {
    private lateinit var exo: ExoPlayer
    private lateinit var session: MediaLibrarySession
    private val portee: CoroutineScope = MainScope()
    private var pochette: Job? = null

    override fun onCreate() {
        super.onCreate()
        val http = DefaultHttpDataSource.Factory().setUserAgent(Reseau.AGENT)
            .setAllowCrossProtocolRedirects(true).setConnectTimeoutMs(10_000).setReadTimeoutMs(12_000)
        exo = ExoPlayer.Builder(this)
            .setMediaSourceFactory(DefaultMediaSourceFactory(DefaultDataSource.Factory(this, http)))
            .setAudioAttributes(
                AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true,
            )
            .setHandleAudioBecomingNoisy(true)      // ecouteurs debranches : pause
            .setWakeMode(C.WAKE_MODE_NETWORK)       // ecran eteint : le reseau reste
            .build()
        // Un Flash est une video : on n'en joue que le son.
        exo.trackSelectionParameters = exo.trackSelectionParameters.buildUpon().setTrackTypeDisabled(C.TRACK_TYPE_VIDEO, true).build()
        exo.addListener(object : Player.Listener {
            override fun onEvents(p: Player, e: Player.Events) = LecteurAudio.etat(p)
            override fun onPlayerError(error: PlaybackException) {
                if (!radio) LecteurAudio.erreur = "Lecture impossible pour le moment."
            }
        })
        val ouvrir = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        session = MediaLibrarySession.Builder(this, Direct(exo), Bibliotheque()).setSessionActivity(ouvrir).build()
        setMediaNotificationProvider(
            DefaultMediaNotificationProvider.Builder(this).setChannelName(R.string.app_name).build().apply { setSmallIcon(R.drawable.ic_notification) },
        )
        LecteurAudio.surAntenne = ::majAntenne
        portee.launch { while (isActive) { delay(2_000); veiller() } }
    }

    override fun onGetSession(info: MediaSession.ControllerInfo) = session

    override fun onDestroy() {
        LecteurAudio.surAntenne = null
        LecteurAudio.voitureActive = false
        portee.cancel()
        session.release()
        exo.release()
        LecteurAudio.oublier()
        super.onDestroy()
    }

    private val radio get() = exo.currentMediaItem?.mediaId == RADIO

    /**
     * La radio ne « reprend » pas la ou elle s'etait arretee : apres une
     * pause on revient a l'antenne, sinon on entend un son vieux de dix minutes.
     */
    private inner class Direct(p: ExoPlayer) : ForwardingPlayer(p) {
        override fun play() { if (radio && !playWhenReady) { stop(); prepare() }; super.play() }
        override fun setPlayWhenReady(oui: Boolean) { if (oui) play() else super.setPlayWhenReady(false) }
    }

    // --- Reconnexion de la radio : tunnel, 4G faible ----------------------------------

    private var attente = 0
    private var essais = 0
    private var prochain = 0L

    /** Tant que l'auditeur n'a pas mis en pause, on relance : 8 s, 16 s, puis toutes les 30 s. */
    private fun veiller() {
        if (!radio || !exo.playWhenReady || exo.playbackSuppressionReason != Player.PLAYBACK_SUPPRESSION_REASON_NONE) { attente = 0; return }
        if (exo.isPlaying) {
            attente = 0
            if (essais > 0) { essais = 0; prochain = 0; LecteurAudio.erreur = null }
            return
        }
        if (exo.playbackState == Player.STATE_BUFFERING) attente += 2
        val tombe = exo.playbackState == Player.STATE_IDLE || exo.playbackState == Player.STATE_ENDED || attente >= 12
        val t = System.currentTimeMillis()
        if (!tombe || t < prochain) return
        essais++
        attente = 0
        prochain = t + minOf(30_000L, 8_000L shl minOf(essais - 1, 2))
        LecteurAudio.erreur = "Connexion perdue. Reconnexion…"
        exo.stop()
        exo.prepare()
    }

    // --- Ce que montrent l'ecran verrouille et la voiture --------------------------------

    /** Le titre a change a l'antenne : meme flux, nouveaux textes, sans couper le son. */
    private fun majAntenne() {
        session.connectedControllers.forEach { c ->
            for (p in listOf(ANTENNE, PROGRAMME)) session.notifyChildrenChanged(c, p, Int.MAX_VALUE, null)
        }
        if (!radio) return
        pochette?.cancel()
        pochette = portee.launch {
            val item = itemRadio()
            if (!radio) return@launch
            val m = exo.currentMediaItem?.mediaMetadata
            if (m?.title != item.mediaMetadata.title || m?.artist != item.mediaMetadata.artist ||
                !m?.artworkData.contentEquals(item.mediaMetadata.artworkData)) exo.replaceMediaItem(0, item)
        }
    }

    /** Le sujet de l'episode en grand, l'emission dessous. */
    private suspend fun itemRadio(petite: Boolean = false): MediaItem {
        val (emission, sujet) = LecteurAudio.morceaux
        val connu = LecteurAudio.titreEnCours.isNotEmpty()
        val image = if (petite) Pochettes.petite(this, LecteurAudio.visuel) else Pochettes.radio(this, LecteurAudio.visuel)
        return item(
            RADIO, if (connu) sujet else LecteurAudio.nomRadio, if (connu) emission else "À l'antenne", image,
            Contenu.catalogue.config.radioFlux, MediaMetadata.MEDIA_TYPE_RADIO_STATION, station = LecteurAudio.nomRadio,
        )
    }

    private suspend fun itemFlash(f: Flash, petite: Boolean = false) = item(
        FLASH + f.slug, f.intitule(), if (petite) f.titres.take(2).joinToString(" · ") else "Flash Info · Tandem TV",
        Pochettes.flash(this, f.moment, if (petite) 320 else 512), f.media.orEmpty(), MediaMetadata.MEDIA_TYPE_NEWS,
    )

    private fun item(id: String, titre: String, sous: String, image: ByteArray?, url: String, type: Int, station: String? = null, groupe: String? = null): MediaItem {
        val m = MediaMetadata.Builder().setTitle(titre).setArtist(sous).setSubtitle(sous).setStation(station)
            .setIsPlayable(true).setIsBrowsable(false).setMediaType(type)
        if (image != null) m.setArtworkData(image, MediaMetadata.PICTURE_TYPE_FRONT_COVER)
        if (groupe != null) m.setExtras(Bundle().apply { putString(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_GROUP_TITLE, groupe) })
        return MediaItem.Builder().setMediaId(id).setUri(url).setMediaMetadata(m.build()).build()
    }

    private fun MediaItem.dans(groupe: String) = buildUpon().setMediaMetadata(
        mediaMetadata.buildUpon().setExtras(Bundle().apply { putString(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_GROUP_TITLE, groupe) }).build(),
    ).build()

    /** Retrouve l'element complet a partir de son identifiant ou d'une demande vocale. */
    private suspend fun resoudre(id: String, parole: String?): MediaItem {
        Contenu.chargerSiBesoin()
        if (id.startsWith(FLASH)) {
            Contenu.catalogue.flashs.firstOrNull { it.slug == id.removePrefix(FLASH) && it.media != null }?.let { return itemFlash(it) }
        }
        if (parole != null && demandeFlash(parole)) Contenu.catalogue.flashs.firstOrNull { it.media != null }?.let { return itemFlash(it) }
        if (LecteurAudio.titreEnCours.isEmpty()) portee.launch { LecteurAudio.relever() }
        return itemRadio()
    }

    private fun demandeFlash(parole: String) = simplifier(parole).split(Regex("\\W+")).any { it in setOf("flash", "info", "infos", "journal", "news", "actualites") }

    // --- Android Auto : trois onglets, Antenne, Flash Info, Programme ------------------------

    private inner class Bibliotheque : MediaLibrarySession.Callback {
        override fun onGetLibraryRoot(s: MediaLibrarySession, qui: MediaSession.ControllerInfo, p: LibraryParams?): ListenableFuture<LibraryResult<MediaItem>> {
            val extras = Bundle().apply {
                putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_PLAYABLE, MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_LIST_ITEM)
                putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_BROWSABLE, MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_LIST_ITEM)
            }
            if (qui.packageName != packageName) {
                LecteurAudio.voitureActive = true
                portee.launch { Contenu.chargerSiBesoin(); LecteurAudio.relever() }
            }
            return reponse { LibraryResult.ofItem(dossier(RACINE, "Tandem TV", 0), LibraryParams.Builder().setExtras(extras).build()) }
        }

        override fun onGetChildren(s: MediaLibrarySession, qui: MediaSession.ControllerInfo, parent: String, page: Int, taille: Int, p: LibraryParams?): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> =
            reponse {
                val tous = enfants(parent) ?: return@reponse LibraryResult.ofError(SessionError.ERROR_BAD_VALUE)
                val debut = page.toLong() * taille
                LibraryResult.ofItemList(tous.drop(minOf(debut, tous.size.toLong()).toInt()).take(taille), p)
            }

        override fun onGetItem(s: MediaLibrarySession, qui: MediaSession.ControllerInfo, id: String): ListenableFuture<LibraryResult<MediaItem>> =
            reponse { LibraryResult.ofItem(resoudre(id, null), null) }

        override fun onSearch(s: MediaLibrarySession, qui: MediaSession.ControllerInfo, q: String, p: LibraryParams?): ListenableFuture<LibraryResult<Void>> =
            reponse {
                s.notifySearchResultChanged(qui, q, trouver(q).size, p)
                LibraryResult.ofVoid()
            }

        override fun onGetSearchResult(s: MediaLibrarySession, qui: MediaSession.ControllerInfo, q: String, page: Int, taille: Int, p: LibraryParams?): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> =
            reponse { LibraryResult.ofItemList(if (page == 0) trouver(q).take(taille) else emptyList(), p) }

        override fun onAddMediaItems(s: MediaSession, qui: MediaSession.ControllerInfo, items: MutableList<MediaItem>): ListenableFuture<MutableList<MediaItem>> =
            reponse { mutableListOf(resoudre(items.firstOrNull()?.mediaId.orEmpty(), items.firstOrNull()?.requestMetadata?.searchQuery)) }

        /** Bouton lecture des ecouteurs, ou « reprendre » apres un redemarrage : la radio. */
        override fun onPlaybackResumption(s: MediaSession, qui: MediaSession.ControllerInfo, pourJouer: Boolean): ListenableFuture<MediaSession.MediaItemsWithStartPosition> =
            reponse { MediaSession.MediaItemsWithStartPosition(listOf(itemRadio()), 0, C.TIME_UNSET) }
    }

    private suspend fun enfants(parent: String): List<MediaItem>? = when (parent) {
        RACINE -> listOf(
            dossier(ANTENNE, "Antenne", R.drawable.ic_antenne), dossier(FLASHS, "Flash Info", R.drawable.ic_eclair),
            dossier(PROGRAMME, "Programme", R.drawable.ic_horloge),
        )
        ANTENNE -> {
            Contenu.chargerSiBesoin()
            listOf(itemRadio(petite = true).dans("À l'antenne")) +
                listOfNotNull(flashsLisibles().firstOrNull()?.let { itemFlash(it, petite = true).dans("Dernier Flash") })
        }
        FLASHS -> { Contenu.chargerSiBesoin(); flashsLisibles().take(10).map { itemFlash(it, petite = true) } }
        PROGRAMME -> {
            if (LecteurAudio.radio.prochains.isEmpty()) LecteurAudio.relever()
            // Une ligne touchee lance la radio : le programme n'est pas a la demande.
            LecteurAudio.radio.prochains.take(12).mapIndexed { i, x ->
                item("$PROGRAMME-$i", listOfNotNull(x.debut?.let(Formats::heureH), x.emission).joinToString(" · "), x.titre, null, "", MediaMetadata.MEDIA_TYPE_RADIO_STATION)
            }.ifEmpty { listOf(itemRadio(petite = true)) }
        }
        else -> null
    }

    private fun flashsLisibles() = Contenu.catalogue.flashs.filter { it.media != null }

    private suspend fun trouver(q: String): List<MediaItem> {
        Contenu.chargerSiBesoin()
        val flashs = flashsLisibles().take(3).map { itemFlash(it, petite = true) }
        val direct = listOf(itemRadio(petite = true))
        return if (demandeFlash(q)) flashs + direct else direct + flashs
    }

    private fun dossier(id: String, titre: String, icone: Int): MediaItem = MediaItem.Builder().setMediaId(id).setMediaMetadata(
        MediaMetadata.Builder().setTitle(titre).setIsBrowsable(true).setIsPlayable(false).setMediaType(MediaMetadata.MEDIA_TYPE_FOLDER_MIXED)
            .setArtworkUri(if (icone == 0) null else Uri.parse("android.resource://$packageName/$icone")).build(),
    ).build()

    /** Une reponse calculee sur le fil principal, rendue quand elle est prete. */
    private fun <T : Any> reponse(calcul: suspend () -> T): ListenableFuture<T> {
        val f = SettableFuture.create<T>()
        portee.launch {
            try { f.set(calcul()) } catch (e: Exception) { f.setException(e) }
        }
        return f
    }

    companion object {
        const val RADIO = "radio"
        const val FLASH = "flash:"
        private const val RACINE = "racine"
        private const val ANTENNE = "antenne"
        private const val FLASHS = "flashs"
        private const val PROGRAMME = "programme"

    }
}
