package at.skitag.android.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialExpressiveTheme
import androidx.compose.material3.MotionScheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/** SkiTag-Farben aus css/base/variables.css. Keine dynamischen Farben vom Handy-Hintergrund. */
object SkiFarben {
    val snow = Color(0xFFEFEFF1)
    val paper = Color(0xFFFFFFFF)
    val ice = Color(0xFFF2F2F4)
    val line = Color(0xFFE1E1E5)
    val ink = Color(0xFF0E0E10)
    val ink2 = Color(0xFF55555D)
    val ink3 = Color(0xFF8E8E97)
    val sky = Color(0xFF2F6DFF)
    val skyDeep = Color(0xFF1F55D6)
    val skySoft = Color(0xFFE9EFFF)
    val sun = Color(0xFFFF6A13)
    val sunDeep = Color(0xFFD24F00)
    val sunSoft = Color(0xFFFFF0E6)
    /** nur Notruf */
    val sos = Color(0xFFFF2D2D)
    val sosDeep = Color(0xFFD31616)
    val ok = Color(0xFF16B46B)
    val night = Color(0xFF0E0E10)
    val night2 = Color(0xFF1A1A1E)
    val night3 = Color(0xFF2A2A30)
    val nightText = Color(0xFFF4F4F6)
    val nightMuted = Color(0xFF9A9AA4)

    fun piste(farbe: String) = when (farbe) {
        "easy" -> Color(0xFF1F66D1)
        "intermediate" -> Color(0xFFE0242F)
        "freeride" -> Color(0xFFF08A24)
        else -> Color(0xFF0E0E10)
    }
}

private val Hell = lightColorScheme(
    primary = SkiFarben.ink,
    onPrimary = Color.White,
    primaryContainer = SkiFarben.skySoft,
    onPrimaryContainer = SkiFarben.skyDeep,
    secondary = SkiFarben.sky,
    onSecondary = Color.White,
    secondaryContainer = SkiFarben.skySoft,
    onSecondaryContainer = SkiFarben.skyDeep,
    tertiary = SkiFarben.sun,
    onTertiary = Color.White,
    tertiaryContainer = SkiFarben.sunSoft,
    onTertiaryContainer = SkiFarben.sunDeep,
    error = SkiFarben.sos,
    onError = Color.White,
    background = SkiFarben.snow,
    onBackground = SkiFarben.ink,
    surface = SkiFarben.paper,
    onSurface = SkiFarben.ink,
    surfaceVariant = SkiFarben.ice,
    onSurfaceVariant = SkiFarben.ink2,
    surfaceContainerLowest = SkiFarben.paper,
    surfaceContainerLow = Color(0xFFF7F7F8),
    surfaceContainer = SkiFarben.ice,
    surfaceContainerHigh = Color(0xFFEAEAED),
    surfaceContainerHighest = SkiFarben.line,
    outline = SkiFarben.ink3,
    outlineVariant = SkiFarben.line,
)

private val Dunkel = darkColorScheme(
    primary = SkiFarben.nightText,
    onPrimary = SkiFarben.night,
    primaryContainer = Color(0xFF1C2B55),
    onPrimaryContainer = Color(0xFFBFD0FF),
    secondary = Color(0xFF5B8CFF),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFF1C2B55),
    onSecondaryContainer = Color(0xFFBFD0FF),
    tertiary = SkiFarben.sun,
    onTertiary = Color.White,
    tertiaryContainer = Color(0xFF4A2410),
    onTertiaryContainer = Color(0xFFFFC9A8),
    error = SkiFarben.sos,
    onError = Color.White,
    background = SkiFarben.night,
    onBackground = SkiFarben.nightText,
    surface = SkiFarben.night2,
    onSurface = SkiFarben.nightText,
    surfaceVariant = SkiFarben.night3,
    onSurfaceVariant = SkiFarben.nightMuted,
    // im Dunkeln heben sich Karten und Listenblöcke hell vom Grund ab (im Hellen weiß auf grau)
    surfaceContainerLowest = Color(0xFF202025),
    surfaceContainerLow = Color(0xFF151518),
    surfaceContainer = Color(0xFF222227),
    surfaceContainerHigh = Color(0xFF26262C),
    surfaceContainerHighest = SkiFarben.night3,
    outline = SkiFarben.nightMuted,
    outlineVariant = Color(0xFF34343B),
)

private val Formen = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(24.dp),
    extraLarge = RoundedCornerShape(32.dp),
)

private val Basis = Typography()
private val Schrift = Basis.copy(
    displayLarge = Basis.displayLarge.copy(fontWeight = FontWeight.Black),
    displayMedium = Basis.displayMedium.copy(fontWeight = FontWeight.Black),
    displaySmall = Basis.displaySmall.copy(fontWeight = FontWeight.ExtraBold),
    headlineLarge = Basis.headlineLarge.copy(fontWeight = FontWeight.ExtraBold),
    headlineMedium = Basis.headlineMedium.copy(fontWeight = FontWeight.ExtraBold),
    headlineSmall = Basis.headlineSmall.copy(fontWeight = FontWeight.Bold),
    titleLarge = Basis.titleLarge.copy(fontWeight = FontWeight.Bold),
    titleMedium = Basis.titleMedium.copy(fontWeight = FontWeight.SemiBold),
)

@Composable
fun SkiTagTheme(dunkel: Boolean = isSystemInDarkTheme(), inhalt: @Composable () -> Unit) {
    // Material 3 Expressive: federnde Bewegungen (MotionScheme.expressive), Formen, die beim Drücken morphen.
    MaterialExpressiveTheme(
        colorScheme = if (dunkel) Dunkel else Hell,
        motionScheme = MotionScheme.expressive(),
        shapes = Formen,
        typography = Schrift,
        content = inhalt,
    )
}
