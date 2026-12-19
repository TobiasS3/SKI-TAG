package at.skitag.android.ui

import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.annotation.DrawableRes
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import android.graphics.Color as AColor

/** Material Symbol aus res/drawable (ic_*.xml) */
@Composable
fun Symbol(@DrawableRes id: Int, beschreibung: String? = null, modifier: Modifier = Modifier, farbe: Color = LocalContentColor.current) {
    Icon(painterResource(id), beschreibung, modifier, tint = farbe)
}

/**
 * Helle Uhr und Akku-Anzeige in der Statusleiste, solange dieser Bildschirm dunkel ist (Login).
 * Danach wieder passend zum Hell-/Dunkel-Modus.
 */
@Composable
fun HelleStatusleiste() {
    val activity = LocalContext.current as? ComponentActivity ?: return
    val dunkelModus = isSystemInDarkTheme()
    DisposableEffect(activity, dunkelModus) {
        activity.enableEdgeToEdge(statusBarStyle = SystemBarStyle.dark(AColor.TRANSPARENT))
        onDispose {
            activity.enableEdgeToEdge(
                statusBarStyle = SystemBarStyle.auto(AColor.TRANSPARENT, AColor.TRANSPARENT) { dunkelModus },
            )
        }
    }
}

/** „#2f9be0“ → Color */
fun farbeAus(hex: String): Color = runCatching { Color(AColor.parseColor(hex)) }.getOrDefault(SkiFarben.sky)
