package at.skitag.android.ui.gast

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import at.skitag.android.R
import at.skitag.android.ui.SkiFarben
import at.skitag.android.ui.SkiSchrift
import at.skitag.android.ui.Symbol
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// Einmal nach dem Login: Der Miet-Chip verbindet sich mit der App (wie views/guest/chip-connect.js).
// Schwarzer Bildschirm, Chip in der Mitte, Statuszeilen haken sich ab, dann blendet alles weg.

private const val SCHRITT_MS = 380L
private const val HALTEN_MS = 650L
private val NACHT = Color(0xFF07080D)

@Composable
fun ChipVerbinden(chip: String?, info: () -> Triple<Pair<Double, Double>?, Int?, String?>, onFertig: () -> Unit) {
    val zeilen = remember { mutableStateListOf<Pair<String, String>>() }
    var verbunden by remember { mutableStateOf(false) }
    val weg = remember { Animatable(1f) }
    val chipRein = remember { Animatable(0f) }
    val haken = remember { Animatable(0f) }
    val haptik = LocalHapticFeedback.current
    val tSignal = stringResource(R.string.chip_step_signal)
    val tGps = stringResource(R.string.chip_step_gps)
    val tAkku = stringResource(R.string.chip_battery)
    val tGruppe = stringResource(R.string.chip_step_group)
    val tSos = stringResource(R.string.chip_step_sos)
    val tBereit = stringResource(R.string.chip_step_ready)
    LaunchedEffect(Unit) {
        launch { chipRein.animateTo(1f, spring(dampingRatio = 0.55f, stiffness = Spring.StiffnessLow)) }
        delay(500) // kurz warten, bis der Chip die erste Position geschickt hat
        val (pos, akku, gruppe) = info()
        val liste = buildList {
            add(tSignal to "▮▮▮▮")
            add(tGps to (pos?.let { "%.4f, %.4f".format(java.util.Locale.US, it.first, it.second) } ?: "…"))
            add(tAkku to (akku?.let { "$it %" } ?: "…"))
            gruppe?.let { add(tGruppe to it) }
            add(tSos to tBereit)
        }
        liste.forEach { z -> zeilen += z; haptik.performHapticFeedback(HapticFeedbackType.TextHandleMove); delay(SCHRITT_MS) }
        delay(150)
        verbunden = true
        haptik.performHapticFeedback(HapticFeedbackType.LongPress)
        haken.animateTo(1f, spring(dampingRatio = 0.5f))
        delay(HALTEN_MS)
        weg.animateTo(0f, tween(700))
        onFertig()
    }
    val ringe = rememberInfiniteTransition(label = "ringe")
    val phase by ringe.animateFloat(0f, 1f, infiniteRepeatable(tween(2400, easing = LinearEasing), RepeatMode.Restart), label = "phase")
    val led by ringe.animateFloat(0.3f, 1f, infiniteRepeatable(tween(700), RepeatMode.Reverse), label = "led")
    val gruen = SkiFarben.ok

    Column(
        Modifier.fillMaxSize().graphicsLayer { alpha = weg.value }.background(NACHT).padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
    ) {
        Box(Modifier.size(230.dp), contentAlignment = Alignment.Center) {
            Canvas(Modifier.fillMaxSize()) {
                // Funkringe laufen ruhig nach außen
                (0 until 3).forEach { i ->
                    val p = (phase + i / 3f) % 1f
                    val farbe = if (verbunden) gruen.copy(alpha = 0.7f * (1 - p)) else Color.White.copy(alpha = 0.9f * 0.4f * (1 - p))
                    drawCircle(farbe, size.minDimension / 2 * (0.42f + 0.68f * p), style = Stroke(1.dp.toPx()))
                }
            }
            Box(
                Modifier.size(112.dp).graphicsLayer {
                    val s = 0.6f + 0.4f * chipRein.value; scaleX = s; scaleY = s; rotationZ = -8f * (1 - chipRein.value); alpha = chipRein.value.coerceIn(0f, 1f)
                }.clip(RoundedCornerShape(36.dp))
                    .background(Brush.linearGradient(listOf(Color(0xFF3A3A42), Color(0xFF18181C), Color(0xFF0B0B0D))))
                    .border(1.dp, Color.White.copy(alpha = 0.06f), RoundedCornerShape(36.dp)),
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    Modifier.size(52.dp).clip(CircleShape).background(Brush.radialGradient(listOf(Color(0xFFFF6B6B), SkiFarben.sos, Color(0xFFB81010)))),
                    contentAlignment = Alignment.Center,
                ) { Text("SOS", color = Color.White, fontWeight = FontWeight.Black, fontSize = 13.sp, letterSpacing = 0.5.sp) }
                Box(
                    Modifier.align(Alignment.TopEnd).offset((-16).dp, 14.dp).size(7.dp).clip(CircleShape)
                        .background(if (verbunden) gruen else at.skitag.android.ui.GastFarben.sun.copy(alpha = led)),
                )
            }
            // Haken unten rechts am Chip
            Box(
                Modifier.offset(56.dp - 9.dp, 56.dp - 9.dp).size(38.dp).graphicsLayer { scaleX = haken.value; scaleY = haken.value }
                    .clip(CircleShape).background(NACHT).padding(4.dp).clip(CircleShape).background(gruen),
                contentAlignment = Alignment.Center,
            ) { Symbol(R.drawable.ic_js_check, null, Modifier.size(18.dp), Color.White) }
        }
        Spacer(Modifier.height(12.dp))
        chip?.let { Text(it, color = Color.White, fontSize = 27.sp, letterSpacing = 3.sp, fontFamily = SkiSchrift.anzeige) }
        Text(stringResource(if (verbunden) R.string.chip_connected else R.string.chip_connecting), fontWeight = FontWeight.SemiBold,
            color = if (verbunden) gruen else Color.White.copy(alpha = 0.6f), fontSize = 14.sp, modifier = Modifier.padding(top = 6.dp))
        Column(Modifier.padding(top = 16.dp).widthIn(max = 320.dp).fillMaxWidth().heightIn(min = 150.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            zeilen.forEach { (titel, wert) ->
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color.White.copy(alpha = 0.06f)).padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Symbol(R.drawable.ic_js_check, null, Modifier.size(16.dp), gruen)
                    Spacer(Modifier.width(10.dp))
                    Text(titel, color = Color.White.copy(alpha = 0.7f), fontSize = 14.sp, modifier = Modifier.weight(1f))
                    Text(wert, color = Color.White, fontSize = 14.sp, fontFamily = SkiSchrift.anzeige)
                }
            }
        }
    }
}
