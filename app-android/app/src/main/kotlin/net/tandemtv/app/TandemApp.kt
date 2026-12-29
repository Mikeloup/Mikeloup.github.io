package net.tandemtv.app

import android.app.Application
import android.content.Context
import coil3.ImageLoader
import coil3.PlatformContext
import coil3.SingletonImageLoader
import coil3.disk.DiskCache
import coil3.disk.directory
import coil3.memory.MemoryCache
import coil3.network.okhttp.OkHttpNetworkFetcherFactory
import coil3.request.crossfade
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.MainScope
import net.tandemtv.app.donnees.Notifications
import net.tandemtv.app.donnees.Rappels
import net.tandemtv.app.donnees.Reseau
import net.tandemtv.app.lecteur.LecteurAudio

class TandemApp : Application(), SingletonImageLoader.Factory {
    override fun onCreate() {
        super.onCreate()
        contexte = this
        Notifications.demarrer(this)
        Rappels.creerCanal(this)
        LecteurAudio.demarrer(this)
    }

    /** Les vignettes restent sur le telephone : moins de donnees, pas de cases vides. */
    override fun newImageLoader(context: PlatformContext): ImageLoader = ImageLoader.Builder(context)
        .components { add(OkHttpNetworkFetcherFactory(callFactory = { Reseau.client })) }
        .memoryCache { MemoryCache.Builder().maxSizePercent(context, 0.2).build() }
        .diskCache { DiskCache.Builder().directory(cacheDir.resolve("vignettes")).maxSizeBytes(300L * 1024 * 1024).build() }
        .crossfade(true)
        .build()

    companion object {
        lateinit var contexte: Context
            private set
        /** Vit autant que l'app : chargements, suivi de l'antenne. */
        val portee: CoroutineScope = MainScope()
        val disque = Dispatchers.IO
    }
}
