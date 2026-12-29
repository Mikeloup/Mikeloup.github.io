package net.tandemtv.app.donnees

import android.Manifest
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.edit
import com.onesignal.OneSignal
import com.onesignal.notifications.INotificationClickEvent
import com.onesignal.notifications.INotificationClickListener
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import net.tandemtv.app.MainActivity
import net.tandemtv.app.TandemApp
import net.tandemtv.coeur.Chabbat
import net.tandemtv.coeur.Cible
import net.tandemtv.coeur.Ville
import org.json.JSONArray
import org.json.JSONObject

/**
 * Notifications « nouveau Flash » et « nouvelle video », par OneSignal : la
 * meme application que le site et l'iPhone, donc les memes envois et les memes
 * etiquettes (sans_flash, sans_videos, silence_debut, silence_fin).
 */
object Notifications {
    private const val APP_ID = "89a3a773-175a-47aa-95a3-b7fddb28a462"
    private const val ACCORD = "accordNotifications"
    private val prefs get() = Memoire.prefs

    fun demarrer(contexte: Context) {
        // Rien n'est confie a OneSignal tant que l'utilisateur n'a pas accepte.
        OneSignal.consentRequired = true
        if (prefs.getBoolean(ACCORD, false)) OneSignal.consentGiven = true
        OneSignal.initWithContext(contexte, APP_ID)
        OneSignal.Notifications.addClickListener(object : INotificationClickListener {
            override fun onClick(event: INotificationClickEvent) {
                val lien = event.result.url ?: event.notification.launchURL ?: return
                // Une page de l'app s'ouvre dans l'app ; le reste, dans le navigateur.
                val i = Intent(Intent.ACTION_VIEW, Uri.parse(lien)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                if (Cible.lire(lien) != null) i.setClass(contexte, MainActivity::class.java)
                runCatching { contexte.startActivity(i) }
            }
        })
        if (prefs.getBoolean(ACCORD, false)) resynchroniser()
    }

    // --- Autorisation ---------------------------------------------------------

    /** Relu a chaque retour dans l'app. */
    var autorisees by mutableStateOf(false); private set
    var recoitFlash by mutableStateOf(prefs.getBoolean("notif-flash", true)); private set

    enum class ModeVideos(val cle: String, val titre: String) {
        TOUTES("toutes", "Toutes"), ALERTES("alertes", "Mes alertes"), AUCUNE("aucune", "Aucune")
    }

    var modeVideos by mutableStateOf(ModeVideos.entries.firstOrNull { it.cle == prefs.getString("modeVideos", null) } ?: ModeVideos.TOUTES)
        private set
    var silenceChabbat by mutableStateOf(prefs.getBoolean("silenceChabbat", false)); private set

    fun relire(contexte: Context) {
        autorisees = contexte.getSystemService(NotificationManager::class.java).areNotificationsEnabled()
    }

    /** L'utilisateur a dit oui a la question d'Android. */
    fun accepter(contexte: Context) {
        relire(contexte)
        if (!autorisees) return
        prefs.edit { putBoolean(ACCORD, true) }
        OneSignal.consentGiven = true
        OneSignal.User.pushSubscription.optIn()
        resynchroniser()
    }

    /** Android 13+ pose la question ; refusee deux fois, seuls les reglages restent. */
    val permission: String? = if (Build.VERSION.SDK_INT >= 33) Manifest.permission.POST_NOTIFICATIONS else null

    fun ouvrirReglages(contexte: Context) {
        contexte.startActivity(
            Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, contexte.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
    }

    // --- Choix ------------------------------------------------------------------

    private fun etiquette(nom: String, posee: Boolean) {
        if (!prefs.getBoolean(ACCORD, false)) return
        if (posee) OneSignal.User.addTag(nom, "1") else OneSignal.User.removeTag(nom)
    }

    fun reglerFlash(oui: Boolean) {
        recoitFlash = oui
        prefs.edit { putBoolean("notif-flash", oui) }
        etiquette("sans_flash", !oui)
    }

    /** « Mes alertes » coupe l'annonce generale comme « Aucune » : seules restent les alertes choisies. */
    fun reglerVideos(m: ModeVideos) {
        modeVideos = m
        prefs.edit { putString("modeVideos", m.cle) }
        etiquette("sans_videos", m != ModeVideos.TOUTES)
    }

    /** Le telephone fait foi : on reecrit les etiquettes d'apres les choix gardes. */
    private fun resynchroniser() {
        if (!recoitFlash) etiquette("sans_flash", true)
        if (modeVideos != ModeVideos.TOUTES) etiquette("sans_videos", true)
        TandemApp.portee.launch {
            Alertes.synchroniser()
            delay(8_000)   // l'identifiant d'abonnement arrive apres quelques secondes
            Alertes.synchroniser()
        }
    }

    // --- Chabbat et fetes ---------------------------------------------------------

    fun reglerSilence(oui: Boolean) {
        silenceChabbat = oui
        prefs.edit { putBoolean("silenceChabbat", oui) }
        TandemApp.portee.launch { majSilence(Memoire.ville) }
    }

    /** Pose la fenetre du prochain Chabbat ou de la prochaine fete ; a chaque ouverture. */
    suspend fun majSilence(ville: Ville) {
        val accord = prefs.getBoolean(ACCORD, false)
        if (!silenceChabbat) {
            if (prefs.contains("silenceFenetre")) {
                if (accord) OneSignal.User.removeTags(listOf("silence_debut", "silence_fin"))
                prefs.edit { remove("silenceFenetre") }
                Alertes.synchroniser()
            }
            return
        }
        val c = Reseau.texte(ville.hebcal)?.let { runCatching { Chabbat.lire(it) }.getOrNull() } ?: return
        val (d, f) = c.fenetre() ?: return
        if (accord) OneSignal.User.addTags(mapOf("silence_debut" to "${d.epochSecond}", "silence_fin" to "${f.epochSecond}"))
        prefs.edit { putString("silenceFenetre", "${d.epochSecond},${f.epochSecond}") }
        Alertes.synchroniser()
    }

    val fenetreSilence: List<Long>?
        get() = if (!silenceChabbat) null else prefs.getString("silenceFenetre", null)?.split(",")?.mapNotNull { it.toLongOrNull() }?.takeIf { it.size == 2 }
}

/**
 * Alertes « Me prevenir » : seulement les videos d'une emission (e:), d'un
 * invite (p:), d'une categorie (c:) ou d'un sujet precis (s:). Les choix vont
 * au meme serveur que ceux de l'iPhone.
 */
object Alertes {
    private const val ADRESSE = "https://tandem-sondage.mikeloup1976.workers.dev/alertes"

    /** Les memes que SUJETS dans src/alertes.mjs. */
    val sujets = listOf(
        "iran" to "Iran", "hezbollah" to "Hezbollah", "gaza" to "Hamas et Gaza", "otages" to "Otages",
        "liban" to "Liban", "syrie" to "Syrie", "judee-samarie" to "Judée-Samarie",
        "antisemitisme" to "Antisémitisme", "alya" to "Alya", "tsahal" to "Tsahal",
    )

    var suivis by mutableStateOf(Memoire.lireListe("alertes").toSet()); private set

    fun suit(s: String) = s in suivis

    fun basculer(s: String) {
        suivis = if (s in suivis) suivis - s else suivis + s
        Memoire.ecrire("alertes", suivis)
        TandemApp.portee.launch { synchroniser() }
    }

    fun tout(type: String): List<String> = suivis.filter { it.startsWith("$type:") }.map { it.drop(2) }.sorted()

    val identifiant: String
        get() = if (Memoire.prefs.getBoolean("accordNotifications", false)) runCatching { OneSignal.User.pushSubscription.id }.getOrDefault("") else ""

    suspend fun synchroniser() {
        val abonne = identifiant
        if (abonne.isEmpty() || abonne.startsWith("local-")) return
        val corps = JSONObject().put("abonne", abonne).put("suivis", JSONArray(suivis))
        Notifications.fenetreSilence?.let { corps.put("silence", JSONArray(it)) }
        Reseau.envoyer(ADRESSE, corps.toString(), "PUT")
    }
}
