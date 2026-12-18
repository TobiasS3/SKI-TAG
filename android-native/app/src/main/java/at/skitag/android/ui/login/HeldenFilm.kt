package at.skitag.android.ui.login

import android.provider.Settings
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameMillis
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PointMode
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.repeatOnLifecycle
import at.skitag.android.data.SkiKarte
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/*
 * Startfilm wie views/login/hero-film.js: Flug über das echte Skigebiet, gezeichnet aus den Kartendaten.
 * Gelände als Punkte, Pisten und Lifte wachsen vom Tal zum Gipfel, danach fahren drei Chips umher und funken.
 * Gezeichnet wird mit 24 Bildern pro Sekunde und nur, solange der Bildschirm sichtbar und die Tastatur zu ist.
 * Ist „Animationen entfernen“ eingeschaltet, bleibt ein Standbild.
 */

private val FARBEN = mapOf(
    "easy" to Color(0xFF4D8DFF),
    "intermediate" to Color(0xFFFF4D57),
    "advanced" to Color(0xFFEEF0F5),
    "expert" to Color(0xFFEEF0F5),
    "freeride" to Color(0xFFF59E3A),
    "lift" to Color.White.copy(alpha = 0.5f),
)
private val CHIP_FARBEN = listOf(Color(0xFF5B8CFF), Color(0xFFFF8A3D), Color(0xFF2FD08A))
private const val AUFBAU_S = 4.5f    // so lange wachsen die Linien
private const val HOEHE_Z = 2.4f     // Höhen überzeichnen, damit die Berge wirken
private const val NEIGUNG = 1.02f    // Blickwinkel von oben (Radiant)
private const val BILD_MS = 1000L / 24

private class Linie(val pts: FloatArray, val wachsen: Float)
private class Weg(val a: Int, val b: Int, val pts: FloatArray)
private class Chip(var knoten: Int, var saat: Int) { var weg: Weg? = null; var i = 0f; var vor = true }

private class Szene(
    val punkte: FloatArray,                   // x, y, z, alpha
    val linien: List<Pair<String, List<Linie>>>,
    val radius: Float,
    val wege: Map<Int, List<Weg>>,
    val chips: List<Chip>,
)

/** Karte in Meter um die Gebietsmitte umrechnen: nur das große Teilgebiet (Index 0). */
private fun szeneBauen(karte: SkiKarte): Szene {
    val d = karte.daten
    val haupt = d.nodes.indices.filter { d.nodeArea.getOrNull(it) == 0 }
    val lat0 = haupt.sumOf { d.nodes[it][0] } / haupt.size
    val lng0 = haupt.sumOf { d.nodes[it][1] } / haupt.size
    val hoehen = haupt.map { d.ele.getOrElse(it) { 0 } }
    val eleMin = hoehen.min().toFloat()
    val eleMax = hoehen.max().toFloat()
    val kx = 111320.0 * cos(Math.toRadians(lat0))
    fun tx(lng: Double) = ((lng - lng0) * kx).toFloat()
    fun ty(lat: Double) = (-(lat - lat0) * 111320.0).toFloat()
    fun tz(e: Float) = -(e - (eleMin + eleMax) / 2) * HOEHE_Z
    val pts = haupt.map { floatArrayOf(tx(d.nodes[it][1]), ty(d.nodes[it][0]), d.ele.getOrElse(it) { eleMin.toInt() }.toFloat()) }
    val radius = pts.maxOf { hypot(it[0], it[1]) }

    // --- Linien ---------------------------------------------------------------------------
    val gruppen = LinkedHashMap<String, MutableList<Linie>>()
    val wege = HashMap<Int, MutableList<Weg>>()
    for (e in d.edges) {
        if (d.nodeArea.getOrNull(e.a) != 0 || e.coords.isEmpty() || e.kind == "walk") continue
        val art = if (e.kind == "lift") "lift" else karte.pistenFarbe(e.ref)
        val a = d.ele.getOrElse(e.a) { eleMin.toInt() }.toFloat()
        val b = d.ele.getOrElse(e.b) { eleMin.toInt() }.toFloat()
        val letzte = max(1, e.coords.size - 1)
        val linie = FloatArray(e.coords.size * 3)
        e.coords.forEachIndexed { i, c ->
            linie[i * 3] = tx(c[1]); linie[i * 3 + 1] = ty(c[0]); linie[i * 3 + 2] = tz(a + (b - a) * i / letzte)
        }
        // Tal zuerst, Gipfel zuletzt
        gruppen.getOrPut(art) { mutableListOf() }.add(Linie(linie, (min(a, b) - eleMin) / (eleMax - eleMin + 1) * 0.92f))
        val w = Weg(e.a, e.b, linie)
        wege.getOrPut(e.a) { mutableListOf() }.add(w)
        wege.getOrPut(e.b) { mutableListOf() }.add(w)
    }

    // --- Gelände: Höhe an jedem Rasterpunkt aus den nächsten Knoten geschätzt ---------------
    val punkte = ArrayList<Float>()
    val schritt = radius / 30
    val grenze = radius * 0.2f
    var x = -radius
    while (x <= radius) {
        var y = -radius
        while (y <= radius) {
            var summe = 0.0; var gewicht = 0.0; var nah = Float.MAX_VALUE
            for (p in pts) {
                val d2 = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y) + 1f
                if (d2 < nah) nah = d2
                val g = 1.0 / (d2.toDouble() * d2)
                summe += g * p[2]; gewicht += g
            }
            if (nah <= grenze * grenze) {
                val e = (summe / gewicht).toFloat()
                val blende = 1 - sqrt(nah) / grenze
                punkte += x; punkte += y; punkte += tz(e); punkte += (0.1f + 0.42f * ((e - eleMin) / (eleMax - eleMin + 1))) * blende
            }
            y += schritt
        }
        x += schritt
    }

    // --- Chips: feste Startpunkte, damit der Film immer gleich aussieht ---------------------
    val knoten = wege.keys.toList()
    val chips = CHIP_FARBEN.indices.map { i -> Chip(knoten[((i + 1) * knoten.size) / 4], i * 7 + 3).also { naechsterWeg(it, wege) } }
    return Szene(punkte.toFloatArray(), gruppen.map { it.key to it.value }, radius, wege, chips)
}

private fun naechsterWeg(c: Chip, wege: Map<Int, List<Weg>>) {
    val moegliche = wege[c.knoten] ?: return
    c.saat = ((c.saat.toLong() * 9301 + 49297) % 233280).toInt() // kleiner, wiederholbarer Zufall (Long: sonst läuft Int über → negativ → Absturz)
    val w = moegliche[c.saat % max(1, moegliche.size)]
    c.vor = w.a == c.knoten
    c.knoten = if (c.vor) w.b else w.a
    c.weg = w
    c.i = 0f
}

/** Chip ein Stück weiterbewegen, gibt x, y, z zurück. */
private fun weiter(c: Chip, s: Szene): FloatArray {
    repeat(20) {
        val linie = c.weg?.pts ?: return floatArrayOf(0f, 0f, 0f)
        val n = linie.size / 3
        c.i += 0.35f
        if (c.i < n - 1) {
            val bei = if (c.vor) c.i else n - 1 - c.i
            val k = bei.toInt(); val f = bei - k; val nx = min(n - 1, k + 1)
            return FloatArray(3) { o -> linie[k * 3 + o] + (linie[nx * 3 + o] - linie[k * 3 + o]) * f }
        }
        naechsterWeg(c, s.wege)
    }
    return floatArrayOf(0f, 0f, 0f)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun HeldenFilm(karte: SkiKarte, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    // wie im Browser liegt der Film hinter dem ganzen Bildschirm: Maßstab nach der Bildschirmhöhe
    val bildHoehe = with(androidx.compose.ui.platform.LocalDensity.current) { androidx.compose.ui.platform.LocalConfiguration.current.screenHeightDp.dp.toPx() }
    val szene by produceState<Szene?>(null, karte) { value = withContext(Dispatchers.Default) { szeneBauen(karte) } }
    val ruhig = remember {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }
    val tastatur = WindowInsets.isImeVisible
    var zeit by remember { mutableFloatStateOf(if (ruhig) 30f else 0f) }
    val lebenszyklus = LocalLifecycleOwner.current.lifecycle

    // 24 Bilder pro Sekunde, nur wenn sichtbar und ohne Tastatur (spart Akku)
    LaunchedEffect(szene != null, tastatur, ruhig) {
        if (szene == null || tastatur || ruhig) return@LaunchedEffect
        lebenszyklus.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            var letzt = 0L
            var basis = -1L
            val schon = zeit
            while (true) {
                withFrameMillis { t ->
                    if (basis < 0) basis = t
                    if (t - letzt >= BILD_MS) { letzt = t; zeit = schon + (t - basis) / 1000f }
                }
            }
        }
    }

    Canvas(modifier) {
        val s = szene ?: return@Canvas
        zeichnen(s, zeit, ruhig, bildHoehe)
    }
}

private fun DrawScope.zeichnen(s: Szene, zeit: Float, ruhig: Boolean, bildHoehe: Float) {
    val w = size.width; val h = max(size.height, bildHoehe)
    // Hintergrund wie .hero:has(.hero-film): blauer Schein oben, nach außen fast schwarz
    drawRect(androidx.compose.ui.graphics.Brush.radialGradient(
        0f to Color(0xFF1B2547), 0.62f to Color(0xFF0C0F1A), 1f to Color(0xFF07080D),
        center = Offset(w / 2, h * 0.25f), radius = h * 0.6f))
    val hoch = h > w
    val winkel = -0.5f + sin(zeit * 0.06f) * 0.42f
    val c = cos(winkel); val sn = sin(winkel)
    val massstab = (if (hoch) min(w * 1.25f, h * 0.62f) else min(w * 0.62f, h * 1.05f)) / s.radius
    val cx = if (hoch) w * 0.5f else w * 0.34f
    val cy = if (hoch) h * 0.27f else h * 0.5f
    val tiefe = s.radius * 2.6f
    val nc = cos(NEIGUNG); val ns = sin(NEIGUNG)
    val aus = FloatArray(2)
    fun proj(x: Float, y: Float, z: Float) {
        val rx = x * c - y * sn
        val ry = x * sn + y * c
        val sy = ry * nc - z * ns
        val p = tiefe / (tiefe + ry * ns + z * nc)
        aus[0] = cx + rx * p * massstab; aus[1] = cy + sy * p * massstab
    }
    val aufbau = min(1f, zeit / AUFBAU_S)

    // Gelände: hohe Punkte heller, in vier Helligkeitsstufen gebündelt
    val stufen = Array(4) { ArrayList<Offset>() }
    var i = 0
    while (i < s.punkte.size) {
        proj(s.punkte[i], s.punkte[i + 1], s.punkte[i + 2])
        val a = s.punkte[i + 3]
        stufen[min(3, (a / 0.13f).toInt())].add(Offset(aus[0], aus[1]))
        i += 4
    }
    val dichte = density
    stufen.forEachIndexed { k, liste ->
        if (liste.isNotEmpty()) drawPoints(liste, PointMode.Points, Color(0xFFC9D6FF),
            strokeWidth = 1.3f * dichte, alpha = ((k + 0.5f) * 0.13f) * (0.35f + aufbau * 0.65f))
    }

    // Pisten und Lifte wachsen vom Tal zum Gipfel
    for ((art, linien) in s.linien) {
        val pfad = Path()
        for (l in linien) {
            if (l.wachsen > aufbau) continue
            var j = 0
            while (j < l.pts.size) {
                proj(l.pts[j], l.pts[j + 1], l.pts[j + 2])
                if (j == 0) pfad.moveTo(aus[0], aus[1]) else pfad.lineTo(aus[0], aus[1])
                j += 3
            }
        }
        drawPath(pfad, FARBEN[art] ?: FARBEN.getValue("easy"),
            style = Stroke(width = (if (art == "lift") 0.9f else 1.4f) * dichte, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }

    // Chips fahren durchs Netz und funken ihre Position
    if (aufbau >= 1f || ruhig) {
        s.chips.forEachIndexed { k, chip ->
            val pos = weiter(chip, s)
            proj(pos[0], pos[1], pos[2])
            val mitte = Offset(aus[0], aus[1])
            val welle = (zeit * 0.5f + k * 0.33f) % 1f
            val farbe = CHIP_FARBEN[k]
            drawCircle(farbe, radius = (4 + welle * 20) * dichte, center = mitte, alpha = (1 - welle) * 0.8f, style = Stroke(1.5f * dichte))
            drawCircle(farbe, radius = 4.5f * dichte, center = mitte)
        }
    }

    // dunkle Verläufe wie im CSS, damit der Text lesbar bleibt
    drawRect(androidx.compose.ui.graphics.Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.45f), Color.Transparent), endY = h * 0.12f))
    drawRect(androidx.compose.ui.graphics.Brush.horizontalGradient(0f to Color.Black.copy(alpha = 0.4f), 0.55f to Color.Transparent))
}
