package net.tandemtv.app.donnees

import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import net.tandemtv.app.TandemApp
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit

object Reseau {
    const val AGENT = "TandemTV-Android"

    val client: OkHttpClient by lazy {
        OkHttpClient.Builder().callTimeout(25, TimeUnit.SECONDS)
            .addInterceptor { c ->
                val r = c.request()
                c.proceed(if (r.header("User-Agent") != null) r else r.newBuilder().header("User-Agent", AGENT).build())
            }.build()
    }

    /** Le corps d'une adresse, ou nul (hors ligne, erreur du serveur). */
    suspend fun octets(url: String): ByteArray? = withContext(Dispatchers.IO) {
        runCatching {
            client.newCall(Request.Builder().url(url).build()).execute().use { r ->
                if (r.isSuccessful) r.body.bytes() else null
            }
        }.getOrNull()
    }

    suspend fun texte(url: String): String? = octets(url)?.decodeToString()

    suspend fun envoyer(url: String, json: String, methode: String = "POST"): String? = withContext(Dispatchers.IO) {
        runCatching {
            val corps = json.toRequestBody("application/json; charset=utf-8".toMediaType())
            client.newCall(Request.Builder().url(url).method(methode, corps).build()).execute().use { r ->
                if (r.isSuccessful) r.body.string() else null
            }
        }.getOrNull()
    }

    private val gestionnaire get() = TandemApp.contexte.getSystemService(ConnectivityManager::class.java)

    /** 4G ou partage de connexion : on menage le forfait. */
    val limite: Boolean get() = runCatching { gestionnaire.isActiveNetworkMetered }.getOrDefault(false)

    /** Economiseur de donnees allume : pas de TV automatique sur l'accueil. */
    val econome: Boolean get() = runCatching {
        limite && gestionnaire.restrictBackgroundStatus == ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED
    }.getOrDefault(false)

    val enWifi: Boolean get() = runCatching {
        gestionnaire.getNetworkCapabilities(gestionnaire.activeNetwork)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true
    }.getOrDefault(false)
}
