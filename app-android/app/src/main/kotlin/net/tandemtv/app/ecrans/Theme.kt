package net.tandemtv.app.ecrans

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import net.tandemtv.app.R

/** L'identite de l'app : la nuit, aux couleurs de Tandem (les memes que sur l'iPhone). */
object Couleurs {
    val Nuit = Color(0xFF0B071F)
    val Rouge = Color(0xFFFF5C72)
    /** Fonds rouges avec du texte blanc : plus fonce, il se lit. */
    val RougeFond = Color(0xFFE01E37)
    val Marine = Color(0xFF180058)
    val Ciel = Color(0xFF68A0F8)
    val Bleu = Color(0xFF2B2AB8)
    val Accent = Color(0xFF8FB6FF)
    val Phrase = Color(0xFFCFD9FF)
    val Second = Color.White.copy(alpha = 0.62f)
    val Tiers = Color.White.copy(alpha = 0.5f)
    val Carte = Color.White.copy(alpha = 0.06f)

    val FondBleu = Brush.linearGradient(listOf(Marine, Bleu))
    val FondAccueil = Brush.verticalGradient(listOf(Nuit, Color(0xFF140A3D), Nuit))
    fun teinte(c: Color) = Brush.linearGradient(listOf(c.copy(alpha = 0.26f), Color.White.copy(alpha = 0.04f)))
}

/** La police des titres (proche de celle du site) et celle du logo. */
val PoliceTitre = FontFamily(
    Font(R.font.titre_gras, FontWeight.Bold), Font(R.font.titre_gras_italique, FontWeight.Bold, FontStyle.Italic),
)
val PoliceLogo = FontFamily(Font(R.font.poppins_extrabold, FontWeight.ExtraBold))

@Composable
fun ThemeTandem(contenu: @Composable () -> Unit) {
    val d = LocalDensity.current
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = Couleurs.Accent, onPrimary = Couleurs.Nuit, secondary = Couleurs.Rouge, tertiary = Couleurs.Ciel,
            background = Couleurs.Nuit, onBackground = Color.White, surface = Couleurs.Nuit, onSurface = Color.White,
            surfaceVariant = Color(0xFF1B1636), onSurfaceVariant = Couleurs.Second,
            surfaceContainer = Color(0xFF1A1533), surfaceContainerHigh = Color(0xFF211B3F), surfaceContainerHighest = Color(0xFF29224B),
            surfaceContainerLow = Color(0xFF150F2C), error = Couleurs.Rouge,
        ),
    ) {
        // Gros caracteres suivis, mais plafonnes pour que rien ne deborde.
        CompositionLocalProvider(LocalDensity provides Density(d.density, minOf(d.fontScale, 1.6f)), content = contenu)
    }
}

/** Un texte, en une ligne de code. Les tailles sont celles de l'iPhone. */
@Composable
fun Txt(
    texte: String, taille: Int = 15, poids: FontWeight = FontWeight.Normal, couleur: Color = Color.White,
    modifier: Modifier = Modifier, lignes: Int = Int.MAX_VALUE, centre: Boolean = false, espace: Float = 0f,
    italique: Boolean = false, police: FontFamily? = null, interligne: TextUnit = 1.28.em, style: TextStyle = TextStyle.Default,
) = Text(
    texte, modifier, color = couleur, fontSize = taille.sp, fontWeight = poids, letterSpacing = espace.sp,
    maxLines = lignes, overflow = TextOverflow.Ellipsis, textAlign = if (centre) TextAlign.Center else TextAlign.Start,
    fontStyle = if (italique) FontStyle.Italic else FontStyle.Normal, fontFamily = police, lineHeight = interligne, style = style,
)

@Composable
fun Titre(texte: String, taille: Int = 21, modifier: Modifier = Modifier, lignes: Int = Int.MAX_VALUE) =
    Txt(texte, taille, FontWeight.Bold, modifier = modifier, lignes = lignes, police = PoliceTitre, interligne = 1.2.em)

/** « EMISSION », « PRESENTE » : la petite etiquette rouge ou grise au-dessus d'un titre. */
@Composable
fun Etiquette(texte: String, couleur: Color = Couleurs.Rouge, modifier: Modifier = Modifier, taille: Int = 12, lignes: Int = 1) =
    Txt(texte, taille, FontWeight.Black, couleur, modifier, lignes = lignes, espace = 0.8f)
