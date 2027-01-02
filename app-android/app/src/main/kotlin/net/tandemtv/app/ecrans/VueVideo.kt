package net.tandemtv.app.ecrans

import android.view.LayoutInflater
import androidx.annotation.OptIn
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import net.tandemtv.app.R

/** Une video : avec les commandes d'Android (TV), ou juste l'image (Flash). */
@OptIn(UnstableApi::class)
@Composable
fun VueVideo(p: ExoPlayer?, commandes: Boolean, modifier: Modifier = Modifier, pleinEcran: (() -> Unit)? = null, masquee: Boolean = false) {
    AndroidView(
        { c ->
            // TextureView (dans le fichier xml) : l'image suit le defilement sans trembler.
            (LayoutInflater.from(c).inflate(R.layout.vue_video, null) as PlayerView).apply {
                useController = commandes
                controllerAutoShow = false
                resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
                setShowNextButton(false); setShowPreviousButton(false)
                setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING)
                if (pleinEcran != null) setFullscreenButtonClickListener { pleinEcran() }
            }
        },
        modifier,
        update = { it.useController = commandes; it.player = if (masquee) null else p; it.keepScreenOn = p != null && !masquee },
        onRelease = { it.player = null },
    )
}
