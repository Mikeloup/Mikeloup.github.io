package net.tandemtv.app

import android.content.ComponentName
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.widget.FrameLayout
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.glance.appwidget.compose
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.session.MediaBrowser
import androidx.media3.session.SessionToken
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.google.common.util.concurrent.ListenableFuture
import java.io.File
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.runBlocking
import net.tandemtv.app.lecteur.ServiceAudio
import net.tandemtv.app.widget.WidgetRadio
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/** Parcourt la radio comme le fait Android Auto : trois onglets, puis lecture. */
@RunWith(AndroidJUnit4::class)
class VoitureTest {
    private val i = InstrumentationRegistry.getInstrumentation()
    private val c = i.targetContext
    private fun <T> principal(f: () -> T): T { var r: T? = null; i.runOnMainSync { r = f() }; @Suppress("UNCHECKED_CAST") return r as T }
    private fun <T> ListenableFuture<T>.attendre(): T = get(40, TimeUnit.SECONDS)
    private fun attendreQue(quoi: String, vrai: () -> Boolean) {
        repeat(80) { if (principal(vrai)) return; Thread.sleep(500) }
        throw AssertionError(quoi)
    }
    private fun dire(t: String) = android.util.Log.i("VOITURE", t)

    @Test fun contenuDansLaVoiture() {
        val b = principal { MediaBrowser.Builder(c, SessionToken(c, ComponentName(c, ServiceAudio::class.java))).buildAsync() }.attendre()
        val racine = principal { b.getLibraryRoot(null) }.attendre().value!!
        fun enfants(id: String): List<MediaItem> = principal { b.getChildren(id, 0, 50, null) }.attendre().value!!
        val onglets = enfants(racine.mediaId)
        assertEquals(listOf("Antenne", "Flash Info", "Programme"), onglets.map { it.mediaMetadata.title.toString() })
        val contenus = onglets.map { o -> enfants(o.mediaId).also { l -> dire("== ${o.mediaMetadata.title}"); l.forEach { dire("${it.mediaMetadata.title} | ${it.mediaMetadata.artist} | image ${it.mediaMetadata.artworkData?.size}") } } }
        contenus.forEach { assertTrue(it.isNotEmpty()) }

        // On touche la radio, puis le dernier Flash, puis on parle.
        principal { b.setMediaItem(contenus[0][0]); b.prepare(); b.play() }
        attendreQue("la radio ne demarre pas") { b.isPlaying }
        dire("radio : ${principal { b.mediaMetadata.title }}")
        principal { b.setMediaItem(contenus[1][0]); b.prepare(); b.play() }
        attendreQue("le Flash ne demarre pas") { b.isPlaying && b.currentMediaItem?.mediaId?.startsWith("flash:") == true }
        dire("flash : ${principal { b.mediaMetadata.title }}")
        fun parler(q: String) = principal {
            b.setMediaItem(MediaItem.Builder().setRequestMetadata(MediaItem.RequestMetadata.Builder().setSearchQuery(q).build()).build()); b.prepare(); b.play()
        }
        parler("Tandem Radio")
        attendreQue("la voix ne lance pas la radio") { b.isPlaying && b.currentMediaItem?.mediaId == "radio" }
        principal { b.pause() }
        attendreQue("pause") { !b.isPlaying }
        principal { b.play() }
        attendreQue("la radio ne revient pas apres une pause") { b.isPlaying && b.playbackState == Player.STATE_READY }
        principal { b.stop(); b.release() }
    }

    @Test fun widget() = runBlocking {
        for ((nom, l) in listOf("petit" to 160, "moyen" to 330)) {
            val vues = WidgetRadio().compose(c, size = DpSize(l.dp, 160.dp))
            i.runOnMainSync {
                val d = c.resources.displayMetrics.density
                val cadre = FrameLayout(c)
                cadre.addView(vues.apply(c, cadre))
                val (w, h) = (l * d).toInt() to (160 * d).toInt()
                cadre.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY))
                cadre.layout(0, 0, w, h)
                val image = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
                cadre.draw(Canvas(image))
                File(c.getExternalFilesDir(null), "widget-$nom.png").outputStream().use { image.compress(Bitmap.CompressFormat.PNG, 100, it) }
            }
        }
    }
}
