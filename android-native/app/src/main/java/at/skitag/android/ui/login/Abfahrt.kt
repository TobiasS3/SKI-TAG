package at.skitag.android.ui.login

import android.provider.Settings
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalContext
import at.skitag.android.ui.SkiFarben
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.max

/*
 * Nach dem Login wie in views/login/login-view.js:
 * ein Skifahrer carvt in einer S-Kurve von oben rechts nach unten links und zieht eine Schneespur,
 * dazu wächst vom Einloggen-Knopf aus ein dunkler Kreis (Iris) über den Bildschirm.
 * Gäste sehen nur die Iris, der Skifahrer wartet dort in der Ansicht-Auswahl.
 */

private val KURVE = CubicBezierEasing(0.45f, 0.05f, 0.4f, 1f)
private val IRIS = CubicBezierEasing(0.65f, 0f, 0.35f, 1f)

// Skifahrer von der Seite, in der Hocke, fährt nach links (gleiche Form wie SKIER in login-view.js)
private class Teil(val d: String, val farbe: Color, val strich: Float = 0f)
private val SKIFAHRER = listOf(
    Teil("M6 50 L58 56", Color(0xFF0E0E10), 3.5f),
    Teil("M10 49 C6 48 4 46 5 44", Color(0xFF0E0E10), 3f),
    Teil("M44 22 L56 46", Color(0xFF55555D), 2f),
    Teil("M30 42 L22 51 M34 42 L36 53", Color(0xFF2A2A30), 5f),
    Teil("M28 24 L36 40 L30 43 Z", Color(0xFF2A2A30)),
    Teil("M24 16 C30 14 38 20 37 30 L31 33 C27 28 24 22 24 16 Z", Color(0xFFFF2D2D)),
    Teil("M30 22 L44 22", Color(0xFFFF2D2D), 4.5f),
    Teil("M27.5 12 A5.5 5.5 0 1 1 16.5 12 A5.5 5.5 0 1 1 27.5 12 Z", Color(0xFFF2C9A4)),
    Teil("M16.5 11 C17 5 27 5 27.5 10 Z", Color(0xFF2F6DFF)),
    Teil("M17 10 L21 10 A1.5 1.5 0 0 1 21 13 L17 13 A1.5 1.5 0 0 1 17 10 Z", Color(0xFF0E0E10)),
)

/** Skifahrer (64 × 64) zeichnen; Mitte unten (50 % / 85 %) liegt auf [bei]. */
fun DrawScope.skifahrer(bei: Offset, groesse: Float, winkel: Float = 0f) {
    val pfade = skifahrerPfade
    translate(bei.x - groesse * 0.5f, bei.y - groesse * 0.85f) {
        rotate(winkel, pivot = Offset(groesse * 0.5f, groesse * 0.85f)) {
            scale(groesse / 64f, pivot = Offset.Zero) {
                pfade.forEach { (p, t) ->
                    if (t.strich > 0f) drawPath(p, t.farbe, style = Stroke(t.strich, cap = StrokeCap.Round))
                    else drawPath(p, t.farbe)
                }
            }
        }
    }
}

private val skifahrerPfade by lazy { SKIFAHRER.map { PathParser().parsePathString(it.d).toPath() to it } }

@Composable
fun Abfahrt(knopf: Offset, mitSkifahrer: Boolean, onFertig: () -> Unit) {
    val context = LocalContext.current
    val ruhig = remember {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }
    val fahrt = remember { Animatable(0f) }
    val iris = remember { Animatable(0f) }

    LaunchedEffect(Unit) {
        if (ruhig) { iris.snapTo(1f); onFertig(); return@LaunchedEffect }
        if (mitSkifahrer) {
            launch { delay(250); fahrt.animateTo(1f, tween(1750, easing = KURVE)) }
            delay(900)
            iris.animateTo(1f, tween(700, delayMillis = 180, easing = IRIS))
            delay(2400L - 900 - 880)
        } else {
            delay(250)
            iris.animateTo(1f, tween(700, delayMillis = 180, easing = IRIS))
        }
        onFertig()
    }

    Canvas(Modifier.fillMaxSize()) {
        val w = size.width; val h = size.height
        fun Int.dp() = this * density
        // Iris: Kreis aus Nachtblau, Mitte am Einloggen-Knopf
        if (iris.value > 0f) {
            val r = iris.value * max(w, h) * 1.6f
            drawCircle(SkiFarben.night, radius = r, center = knopf)
        }
        if (!mitSkifahrer || fahrt.value <= 0f) return@Canvas
        // S-Kurve wie im Browser: rechts oben hinein, links unten hinaus
        val pfad = Path().apply {
            moveTo(w + 60.dp(), h * 0.1f)
            cubicTo(w * 0.15f, h * 0.2f, w * 0.95f, h * 0.5f, w * 0.45f, h * 0.6f)
            // „S“ spiegelt den letzten Kontrollpunkt
            cubicTo(w * 0.45f * 2 - w * 0.95f, h * 0.6f * 2 - h * 0.5f, w * 0.05f, h * 0.75f, -80.dp(), h * 0.95f)
        }
        val mess = PathMeasure().apply { setPath(pfad, false) }
        val bis = mess.length * fahrt.value
        val spur = Path()
        mess.getSegment(0f, bis, spur, true)
        val verblassen = 0.4f - 0.3f * fahrt.value
        drawPath(spur, Color.White.copy(alpha = verblassen), style = Stroke(18.dp(), cap = StrokeCap.Round))
        drawPath(spur, Color.White, style = Stroke(5.dp(), cap = StrokeCap.Round))
        // Skifahrer schwingt beim Fahren hin und her (−8°, 14°, −10°, 6°)
        val t = fahrt.value
        val winkel = when {
            t < 0.35f -> -8f + (22f * t / 0.35f)
            t < 0.65f -> 14f - 24f * (t - 0.35f) / 0.3f
            else -> -10f + 16f * (t - 0.65f) / 0.35f
        }
        skifahrer(mess.getPosition(bis), 64.dp(), winkel)
    }
}
