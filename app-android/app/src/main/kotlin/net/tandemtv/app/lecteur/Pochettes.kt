package net.tandemtv.app.lecteur

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import net.tandemtv.app.R
import net.tandemtv.app.donnees.Contenu
import net.tandemtv.app.donnees.Reseau
import net.tandemtv.coeur.Site
import net.tandemtv.coeur.Visuel
import net.tandemtv.coeur.simplifier
import java.io.ByteArrayOutputStream

/** Les pochettes carrees : ecran verrouille, notification, Android Auto. */
object Pochettes {
    private const val COTE = 512
    private val gardees = object : LinkedHashMap<String, ByteArray>(16, 0.75f, true) {
        override fun removeEldestEntry(e: MutableMap.MutableEntry<String, ByteArray>) = size > 24
    }

    suspend fun radio(c: Context, v: Visuel?): ByteArray = garder("radio-${v?.url}") {
        v?.let { image(it.url) }?.let { if (v.carre) carre(it) else entiere(it) } ?: logo(c)
    } ?: logo(c).jpeg()

    /** La pochette « Flash Info », avec le soleil levant, le soleil ou la lune. */
    suspend fun flash(c: Context, moment: String, cote: Int = COTE): ByteArray = garder("flash-$moment-$cote") {
        val adresse = Contenu.catalogue.config.pochettes.entries.firstOrNull { simplifier(it.key) == "flash info" }?.value
        val fond = adresse?.let(Site::url)?.let { image(it) }?.let(::carre) ?: return@garder null
        pastille(c, fond, moment).let { if (cote == COTE) it else Bitmap.createScaledBitmap(it, cote, cote, true) }
    } ?: pastille(c, logo(c), moment).jpeg()

    suspend fun petite(c: Context, v: Visuel?): ByteArray = garder("petite-${v?.url}") {
        val b = radio(c, v)
        Bitmap.createScaledBitmap(BitmapFactory.decodeByteArray(b, 0, b.size), 320, 320, true)
    } ?: logo(c).jpeg()

    private suspend fun garder(cle: String, faire: suspend () -> Bitmap?): ByteArray? {
        synchronized(gardees) { gardees[cle] }?.let { return it }
        return withContext(Dispatchers.IO) {
            val o = runCatching { faire()?.jpeg() }.getOrNull() ?: return@withContext null
            // Sans reseau on a le logo : ne pas le garder pour toujours.
            synchronized(gardees) { gardees[cle] = o }
            o
        }
    }

    private suspend fun image(url: String): Bitmap? =
        Reseau.octets(url)?.let { BitmapFactory.decodeByteArray(it, 0, it.size) }?.let(::sansBandes)

    private fun logo(c: Context): Bitmap = BitmapFactory.decodeResource(c.resources, R.drawable.radio_pochette)

    private fun Bitmap.jpeg() = ByteArrayOutputStream().also { compress(Bitmap.CompressFormat.JPEG, 85, it) }.toByteArray()

    /** Vignette YouTube 4:3 : on retire les bandes noires. */
    private fun sansBandes(b: Bitmap): Bitmap {
        if (kotlin.math.abs(b.width.toFloat() / b.height - 4f / 3) > 0.03f) return b
        val h = b.width * 9 / 16
        return Bitmap.createBitmap(b, 0, (b.height - h) / 2, b.width, h)
    }

    private fun carre(b: Bitmap): Bitmap = Bitmap.createScaledBitmap(b, COTE, COTE, true)

    /** L'image entiere sur sa propre copie floue : aucun titre ni visage coupe. */
    private fun entiere(b: Bitmap): Bitmap {
        val r = Bitmap.createBitmap(COTE, COTE, Bitmap.Config.ARGB_8888)
        val g = Canvas(r)
        val p = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
        // Flou bon marche : reduite a presque rien, puis agrandie en deux temps.
        val cote = minOf(b.width, b.height)
        val centre = Bitmap.createBitmap(b, (b.width - cote) / 2, (b.height - cote) / 2, cote, cote)
        var flou = Bitmap.createScaledBitmap(centre, 64, 64, true)
        flou = Bitmap.createScaledBitmap(flou, 10, 10, true)
        flou = Bitmap.createScaledBitmap(flou, 48, 48, true)
        g.drawBitmap(flou, null, Rect(0, 0, COTE, COTE), p)
        g.drawColor(Color.argb(70, 11, 7, 31))
        val h = COTE.toFloat() * b.height / b.width
        g.drawBitmap(b, null, RectF(0f, (COTE - h) / 2, COTE.toFloat(), (COTE + h) / 2), p)
        return r
    }

    private fun pastille(c: Context, fond: Bitmap, moment: String): Bitmap {
        val icone = when (moment) {
            "matin" -> R.drawable.ic_matin
            "midi" -> R.drawable.ic_midi
            "soir" -> R.drawable.ic_soir
            else -> return carre(fond)
        }
        val r = carre(fond).copy(Bitmap.Config.ARGB_8888, true)
        val g = Canvas(r)
        val d = COTE * 0.29f
        val x = COTE * 0.95f - d
        g.drawOval(RectF(x, x, x + d, x + d), Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFFE01E37.toInt() })
        ContextCompat.getDrawable(c, icone)?.apply {
            val m = d * 0.17f
            setBounds((x + m).toInt(), (x + m).toInt(), (x + d - m).toInt(), (x + d - m).toInt())
            draw(g)
        }
        return r
    }
}
