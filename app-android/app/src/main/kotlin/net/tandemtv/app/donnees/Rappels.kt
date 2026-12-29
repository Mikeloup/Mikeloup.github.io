package net.tandemtv.app.donnees

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import net.tandemtv.app.MainActivity
import net.tandemtv.app.R
import net.tandemtv.coeur.Formats
import net.tandemtv.coeur.Programme
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant

/**
 * « Me le rappeler » : une notification un peu avant l'emission. Android peut
 * decaler une alarme simple de quelques minutes ; le texte donne donc l'heure
 * de l'emission, jamais « dans 5 minutes ».
 */
object Rappels {
    private const val CANAL = "rappels"
    private const val AVANCE = 8 * 60L

    /** debut (secondes) -> texte. */
    var prevus by mutableStateOf(lire()); private set

    private fun lire(): Map<Long, String> = runCatching {
        val a = JSONArray(Memoire.prefs.getString("rappels", "[]"))
        (0 until a.length()).map { a.getJSONObject(it) }.associate { it.getLong("debut") to it.getString("texte") }
    }.getOrDefault(emptyMap()).filterKeys { it > Instant.now().epochSecond }

    private fun ecrire(m: Map<Long, String>) {
        prevus = m.filterKeys { it > Instant.now().epochSecond }
        val a = JSONArray()
        for ((d, t) in prevus) a.put(JSONObject().put("debut", d).put("texte", t))
        Memoire.prefs.edit().putString("rappels", a.toString()).apply()
    }

    fun creerCanal(c: Context) {
        c.getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CANAL, "Rappels de Tandem TV", NotificationManager.IMPORTANCE_HIGH)
                .apply { description = "Les émissions que vous avez demandé de vous rappeler" },
        )
    }

    fun prevu(p: Programme) = p.debut.epochSecond in prevus

    fun basculer(c: Context, p: Programme) {
        val d = p.debut.epochSecond
        if (d in prevus) {
            c.getSystemService(AlarmManager::class.java).cancel(intention(c, d))
            ecrire(prevus - d)
        } else {
            ecrire(prevus + (d to listOf(p.emission, p.sujet).filter { it.isNotEmpty() }.joinToString(" · ")))
            programmer(c, d)
        }
    }

    /** Android oublie les alarmes au redemarrage. */
    fun toutReprogrammer(c: Context) = prevus.keys.forEach { programmer(c, it) }

    private fun programmer(c: Context, debut: Long) {
        val quand = maxOf(System.currentTimeMillis() + 5_000, (debut - AVANCE) * 1000)
        c.getSystemService(AlarmManager::class.java).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, quand, intention(c, debut))
    }

    private fun intention(c: Context, debut: Long) = PendingIntent.getBroadcast(
        c, debut.toInt(), Intent(c, RecepteurRappel::class.java).putExtra("debut", debut),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    internal fun montrer(c: Context, debut: Long) {
        val texte = prevus[debut] ?: return
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        val ouvrir = PendingIntent.getActivity(
            c, debut.toInt(), Intent(Intent.ACTION_VIEW, Uri.parse("tandemtv://tv"), c, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE,
        )
        val n = NotificationCompat.Builder(c, CANAL).setSmallIcon(R.drawable.ic_notification).setColor(0xFF2B2AB8.toInt())
            .setContentTitle("À ${Formats.heureH(Instant.ofEpochSecond(debut))} sur Tandem TV").setContentText(texte)
            .setAutoCancel(true).setContentIntent(ouvrir).build()
        NotificationManagerCompat.from(c).notify(debut.toInt(), n)
    }
}

class RecepteurRappel : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) = Rappels.montrer(c, i.getLongExtra("debut", 0))
}

class RecepteurDemarrage : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        if (i.action == Intent.ACTION_BOOT_COMPLETED || i.action == Intent.ACTION_MY_PACKAGE_REPLACED) Rappels.toutReprogrammer(c)
    }
}
