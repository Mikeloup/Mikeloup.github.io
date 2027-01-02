package net.tandemtv.app.widget

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.ColorFilter
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalSize
import androidx.glance.action.ActionParameters
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.ActionCallback
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxHeight
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import net.tandemtv.app.MainActivity
import net.tandemtv.app.R
import net.tandemtv.app.donnees.Reseau
import net.tandemtv.app.lecteur.LecteurAudio
import net.tandemtv.coeur.Flash
import net.tandemtv.coeur.Site

/** Tandem Radio en un geste, et les titres du dernier Flash (relus toutes les 30 minutes). */
class WidgetRadio : GlanceAppWidget() {
    override val sizeMode = SizeMode.Responsive(setOf(DpSize(110.dp, 110.dp), DpSize(250.dp, 110.dp)))

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val flash = Reseau.texte(Site.url("app/flash.json")!!)
            ?.let { withContext(Dispatchers.Default) { runCatching { Flash.liste(it).firstOrNull() }.getOrNull() } }
        provideContent { Vue(flash) }
    }

    private fun style(taille: Int, couleur: Color = Color.White) =
        TextStyle(ColorProvider(couleur), taille.sp, FontWeight.Bold)

    @Composable
    private fun Vue(flash: Flash?) {
        Row(GlanceModifier.fillMaxSize().background(ImageProvider(R.drawable.fond_widget)).cornerRadius(22.dp).padding(14.dp)) {
            Column(GlanceModifier.fillMaxHeight()) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(GlanceModifier.size(7.dp).cornerRadius(4.dp).background(Color(0xFFE01E37))) {}
                    Spacer(GlanceModifier.width(5.dp))
                    Text("À L'ANTENNE", style = style(10))
                }
                Spacer(GlanceModifier.height(4.dp))
                Text("Tandem\nRadio", style = style(21))
                Spacer(GlanceModifier.defaultWeight())
                Row(
                    GlanceModifier.background(Color.White).cornerRadius(20.dp).padding(horizontal = 12.dp, vertical = 7.dp).clickable(actionRunCallback<Ecouter>()),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Image(ImageProvider(R.drawable.ic_lecture), null, GlanceModifier.size(18.dp), colorFilter = ColorFilter.tint(ColorProvider(MARINE)))
                    Text("Écouter", style = style(14, MARINE))
                }
            }
            if (LocalSize.current.width >= 250.dp) {
                Spacer(GlanceModifier.width(16.dp))
                val ouvrir = Intent(Intent.ACTION_VIEW, Uri.parse("tandemtv://flash"), net.tandemtv.app.TandemApp.contexte, MainActivity::class.java)
                Column(GlanceModifier.defaultWeight().fillMaxHeight().clickable(actionStartActivity(ouvrir))) {
                    Text(flash?.let { (if (it.moment == "midi") "FLASH DE MIDI" else "FLASH DU ${it.moment.uppercase()}") } ?: "FLASH INFO", style = style(10, Color(0xFFFF5C72)))
                    for (t in (flash?.titres ?: listOf("Les titres du dernier Flash Info s'afficheront ici.")).take(3)) {
                        Spacer(GlanceModifier.height(4.dp))
                        Text(t, style = TextStyle(ColorProvider(Color.White), 13.sp, FontWeight.Medium), maxLines = 2)
                    }
                }
            }
        }
    }

    private companion object { val MARINE = Color(0xFF180058) }
}

/** Le bouton du widget lance la radio sans ouvrir l'app (ou l'arrete). */
class Ecouter : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) = withContext(Dispatchers.Main) {
        if (LecteurAudio.radioActive) LecteurAudio.pause() else LecteurAudio.ecouterDirect()
    }
}

class RecepteurWidget : GlanceAppWidgetReceiver() {
    override val glanceAppWidget = WidgetRadio()
}
