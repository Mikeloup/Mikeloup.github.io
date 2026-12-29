package net.tandemtv.app.lecteur

import android.content.Context
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.HttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import net.tandemtv.app.donnees.Reseau

/** Fabrique les lecteurs video (TV en direct, Flash). */
@OptIn(UnstableApi::class)
object Tele {
    private val MEDIA = AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build()

    fun lecteur(c: Context, url: String, son: Boolean): ExoPlayer {
        val http = DefaultHttpDataSource.Factory().setUserAgent(Reseau.AGENT).setAllowCrossProtocolRedirects(true)
        return ExoPlayer.Builder(c).setMediaSourceFactory(DefaultMediaSourceFactory(DefaultDataSource.Factory(c, http)))
            .setHandleAudioBecomingNoisy(true).build().apply {
                son(this, son)
                setMediaItem(MediaItem.fromUri(url))
            }
    }

    /** Muet : sans toucher au son des autres apps. Avec le son : on prend la parole. */
    fun son(p: ExoPlayer, oui: Boolean) {
        p.volume = if (oui) 1f else 0f
        p.setAudioAttributes(MEDIA, oui)
    }

    /** L'apercu de l'accueil est muet et petit : en 4G, on menage le forfait. */
    fun menager(p: ExoPlayer) {
        val b = p.trackSelectionParameters.buildUpon()
        if (Reseau.limite) b.setMaxVideoBitrate(800_000).setMaxVideoSize(960, 540) else b.clearVideoSizeConstraints().setMaxVideoBitrate(Int.MAX_VALUE)
        p.trackSelectionParameters = b.build()
    }

    /** Refus du serveur (403) : en pratique, un Wi-Fi d'entreprise qui bloque la video. */
    fun bloque(e: PlaybackException?): Boolean =
        generateSequence<Throwable>(e) { it.cause }.any { it is HttpDataSource.InvalidResponseCodeException && it.responseCode in listOf(403, 451) }

    const val MESSAGE_BLOQUE = "Ce réseau Wi-Fi bloque la TV. Essayez en 4G."
}
