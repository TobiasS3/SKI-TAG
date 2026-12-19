package at.skitag.android.ui.gast

import android.content.Context
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import at.skitag.android.R
import at.skitag.android.data.Gruppe
import at.skitag.android.data.Position
import at.skitag.android.data.TagStand
import at.skitag.android.data.abstand
import at.skitag.android.data.meterText
import at.skitag.android.ui.GastFarben
import at.skitag.android.ui.Papier
import at.skitag.android.ui.SkiFarben
import at.skitag.android.ui.Symbol
import at.skitag.android.ui.farbeAus
import java.text.NumberFormat
import java.time.LocalDate
import java.util.Locale
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

// Gruppe: Radar (wer ist wo, Norden oben) und Rangliste des Tages (wie group-panel.js und group-race.js).
// Bewusst ohne Tempo.

private fun richtung(a: Position, b: Position): Double {
    val la1 = Math.toRadians(a.lat); val la2 = Math.toRadians(b.lat); val dl = Math.toRadians(b.lng - a.lng)
    val y = sin(dl) * cos(la2)
    val x = cos(la1) * sin(la2) - sin(la1) * cos(la2) * cos(dl)
    return (Math.toDegrees(atan2(y, x)) + 360) % 360
}

/** Runde Skala: 300 m, 500 m, 1 km, 2 km, 5 km … */
private fun schoeneSkala(m: Double): Double = listOf(300.0, 500.0, 1000.0, 2000.0, 3000.0, 5000.0, 10_000.0, 20_000.0).firstOrNull { it >= m } ?: m
private fun schoenRunden(m: Double): Double = when { m < 100 -> (m / 10).toInt() * 10.0; m < 1000 -> (m / 50).toInt() * 50.0; else -> (m / 500).toInt() * 500.0 }.coerceAtLeast(10.0)

@Composable
fun RadarKarte(sitzung: at.skitag.android.data.Sitzung, gruppe: Gruppe?, positionen: Map<String, Position>, reichweite: Reichweite, onZeigen: (Position) -> Unit) {
    val ich = sitzung.chip?.let { positionen[it] } ?: return
    val andere = (gruppe?.members ?: emptyList()).filter { it.chip != sitzung.chip }.mapNotNull { m ->
        positionen[m.chip]?.let { p -> Triple(m, p, abstand(ich.lat, ich.lng, p.lat, p.lng)) }
    }
    if (andere.isEmpty()) return
    val grenze = if (reichweite.an) reichweite.meter.toDouble() else 0.0
    val max = schoeneSkala(maxOf(300.0, grenze * 1.2, andere.maxOf { it.third }))
    val ringe = listOf(max / 16, max / 4, max).map(::schoenRunden)
    val en = at.skitag.android.ui.Sprache.aktuell(LocalContext.current) == "en"
    Papier(Modifier.fillMaxWidth().padding(horizontal = 16.dp), form = RoundedCornerShape(28.dp)) {
        Column(Modifier.padding(18.dp)) {
            Text(stringResource(R.string.group_radar), fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, color = GastFarben.navy)
            Box(Modifier.padding(top = 8.dp).fillMaxWidth(), contentAlignment = Alignment.Center) {
                Canvas(
                    Modifier.widthIn(max = 300.dp).fillMaxWidth().aspectRatio(1f).pointerInput(andere) {
                        detectTapGestures { t ->
                            val c = Offset(size.width / 2f, size.height / 2f); val r = size.width / 2f * 112f / 135f
                            andere.minByOrNull { (_, p, d) ->
                                val rr = sqrt(minOf(1.0, d / max)).toFloat() * r; val b = richtung(ich, p) * PI / 180
                                (c + Offset((sin(b) * rr).toFloat(), (-cos(b) * rr).toFloat()) - t).getDistance()
                            }?.let { onZeigen(it.second) }
                        }
                    },
                ) {
                    val c = center
                    val e = size.width / 270f // SVG-Einheit wie in der Browser-App (viewBox 270)
                    val r = 112f * e
                    fun rOf(d: Double) = sqrt(minOf(1.0, d / max)).toFloat() * r
                    val text = android.graphics.Paint().apply { isAntiAlias = true; textSize = 9f * e; typeface = android.graphics.Typeface.DEFAULT_BOLD }
                    drawCircle(GastFarben.ice, r, c)
                    ringe.forEachIndexed { k, d ->
                        val rr = rOf(d)
                        drawCircle(Color(if (k == 2) 0xFFC4C4CC else 0xFFD6D6DC), rr, c, style = Stroke(if (k == 2) 1.5f * e else 1f * e))
                        text.color = GastFarben.ink3.toArgb(); text.textAlign = android.graphics.Paint.Align.LEFT
                        drawContext.canvas.nativeCanvas.drawText(meterText(d), c.x + rr * 0.71f + 3 * e, c.y + rr * 0.71f + 10 * e, text)
                    }
                    if (grenze > 0) drawCircle(GastFarben.sun, rOf(grenze), c, style = Stroke(2f * e, pathEffect = PathEffect.dashPathEffect(floatArrayOf(5 * e, 4 * e))))
                    val strich = PathEffect.dashPathEffect(floatArrayOf(2 * e, 4 * e))
                    drawLine(Color(0xFFDEDEE3), Offset(c.x - r, c.y), Offset(c.x + r, c.y), e, pathEffect = strich)
                    drawLine(Color(0xFFDEDEE3), Offset(c.x, c.y - r), Offset(c.x, c.y + r), e, pathEffect = strich)
                    text.textAlign = android.graphics.Paint.Align.CENTER; text.textSize = 10f * e
                    listOf("N" to (0f to -1f), (if (en) "E" else "O") to (1f to 0f), "S" to (0f to 1f), "W" to (-1f to 0f)).forEach { (n, xy) ->
                        text.color = (if (n == "N") GastFarben.navy else GastFarben.ink3).toArgb()
                        drawContext.canvas.nativeCanvas.drawText(n, c.x + xy.first * (r + 13 * e), c.y + xy.second * (r + 13 * e) + 4 * e, text)
                    }
                    val punkte = andere.map { (m, p, d) ->
                        val rr = rOf(d); val b = richtung(ich, p) * PI / 180
                        Triple(m, d, c + Offset((sin(b) * rr).toFloat(), (-cos(b) * rr).toFloat()))
                    }
                    punkte.forEach { (m, _, o) -> drawLine(farbeAus(m.color).copy(alpha = 0.6f), c, o, 2 * e, pathEffect = PathEffect.dashPathEffect(floatArrayOf(3 * e, 4 * e))) }
                    drawCircle(SkiFarben.sky.copy(alpha = 0.14f), 16 * e, c)
                    drawCircle(Color.White, 8.5f * e, c)
                    drawCircle(SkiFarben.sky, 7 * e, c)
                    punkte.forEach { (m, d, o) ->
                        val f = farbeAus(m.color)
                        drawCircle(Color.White, 15 * e, o)
                        drawCircle(f, 12 * e, o)
                        text.color = android.graphics.Color.WHITE; text.textSize = 11f * e
                        drawContext.canvas.nativeCanvas.drawText(m.name.take(1), o.x, o.y + 4 * e, text)
                        text.color = GastFarben.navy.toArgb(); text.textSize = 9f * e
                        drawContext.canvas.nativeCanvas.drawText("${m.name} · ${meterText(d)}", o.x, o.y + 29 * e, text)
                    }
                }
            }
        }
    }
}

private class Kategorie(val id: String, val titel: Int, val einheit: String, val wert: (TagStand) -> Double, val text: (Double) -> String)

private val zahl = NumberFormat.getIntegerInstance(Locale.GERMANY)
private val KATEGORIEN = listOf(
    Kategorie("runs", R.string.race_cat_runs, "", { it.abfahrten.toDouble() }, { it.toInt().toString() }),
    Kategorie("descent", R.string.race_cat_descent, "m", { it.hoehenmeter.toDouble() }, { zahl.format(it.toInt()) }),
    Kategorie("km", R.string.race_cat_km, "km", { it.pistenMeter / 1000 }, { String.format(Locale.GERMANY, "%.1f", it) }),
)

/** Gruppen-Rekord über alle Tage, auf dem Handy gespeichert: Wert|Name|Datum */
private fun rekordLesen(c: Context, gruppe: String, kat: String) =
    c.getSharedPreferences("gast", Context.MODE_PRIVATE).getString("rekord_${gruppe}_$kat", null)?.split("|")?.takeIf { it.size == 3 }

@Composable
fun RanglisteKarte(sitzung: at.skitag.android.data.Sitzung, gruppe: Gruppe?, eigen: TagStand, andere: Map<String, TagStand>) {
    val mitglieder = gruppe?.members ?: return
    val context = LocalContext.current
    var kat by rememberSaveable { mutableStateOf("runs") }
    val k = KATEGORIEN.first { it.id == kat }
    val eigenAktiv = eigen.laeuft || eigen.beendet
    val zeilen = mitglieder.map { m ->
        val ichBins = m.chip == sitzung.chip
        val d = if (ichBins) eigen.takeIf { eigenAktiv } else andere[m.chip]
        Triple(m, ichBins, d?.let(k.wert))
    }.sortedByDescending { it.third ?: -1.0 }
    val oben = zeilen.firstOrNull()?.third
    // Rekorde prüfen und speichern
    var rekord by remember(kat) { mutableStateOf(rekordLesen(context, gruppe.name, kat)) }
    LaunchedEffect(zeilen.map { it.third }) {
        KATEGORIEN.forEach { kk ->
            val best = mitglieder.mapNotNull { m -> (if (m.chip == sitzung.chip) eigen.takeIf { eigenAktiv } else andere[m.chip])?.let { m to kk.wert(it) } }.maxByOrNull { it.second }
                ?: return@forEach
            if (best.second <= 0) return@forEach
            val alt = rekordLesen(context, gruppe.name, kk.id)
            if (alt == null || best.second > (alt[0].toDoubleOrNull() ?: 0.0)) {
                context.getSharedPreferences("gast", Context.MODE_PRIVATE).edit()
                    .putString("rekord_${gruppe.name}_${kk.id}", "${best.second}|${if (best.first.chip == sitzung.chip) sitzung.name else best.first.name}|${LocalDate.now()}").apply()
            }
        }
        rekord = rekordLesen(context, gruppe.name, kat)
    }
    Papier(Modifier.fillMaxWidth().padding(horizontal = 16.dp), form = RoundedCornerShape(28.dp)) {
        Column(Modifier.padding(18.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(stringResource(R.string.race_title), fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, color = GastFarben.navy, modifier = Modifier.weight(1f))
                Text(stringResource(R.string.race_today), style = MaterialTheme.typography.bodySmall, color = GastFarben.ink3)
            }
            Row(Modifier.padding(vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                KATEGORIEN.forEach { x ->
                    val an = x.id == kat
                    Text(stringResource(x.titel), fontWeight = FontWeight.Bold, fontSize = 14.sp, color = if (an) Color.White else GastFarben.navy,
                        modifier = Modifier.clip(CircleShape).background(if (an) GastFarben.navy else GastFarben.ice).clickable { kat = x.id }
                            .padding(horizontal = 14.dp, vertical = 8.dp))
                }
            }
            zeilen.forEachIndexed { i, (m, ichBins, v) ->
                val vorn = v != null && v == oben && v > 0
                val f = farbeAus(m.color)
                Row(Modifier.padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.width(26.dp), contentAlignment = Alignment.Center) {
                        if (vorn) Symbol(R.drawable.ic_js_trophy, null, Modifier.size(18.dp), GastFarben.sun)
                        else Text("${i + 1}", fontWeight = FontWeight.ExtraBold, color = GastFarben.ink3)
                    }
                    Box(Modifier.size(30.dp).background(f, CircleShape), contentAlignment = Alignment.Center) {
                        Text((if (ichBins) sitzung.name else m.name).take(1), color = Color.White, fontWeight = FontWeight.ExtraBold)
                    }
                    Spacer(Modifier.width(10.dp))
                    Text(if (ichBins) stringResource(R.string.group_you) else m.name, fontWeight = if (ichBins) FontWeight.ExtraBold else FontWeight.Bold,
                        color = GastFarben.navy, modifier = Modifier.width(72.dp), maxLines = 1)
                    Box(Modifier.weight(1f).height(8.dp).clip(CircleShape).background(GastFarben.ice)) {
                        val anteil = if (oben != null && oben > 0 && v != null && v > 0) maxOf(0.04, v / oben).toFloat() else 0f
                        Box(Modifier.fillMaxWidth(anteil).height(8.dp).clip(CircleShape).background(f))
                    }
                    Text(v?.let { "${k.text(it)} ${k.einheit}".trim() } ?: "–", fontWeight = FontWeight.ExtraBold, color = GastFarben.navy,
                        modifier = Modifier.width(76.dp).padding(start = 10.dp), textAlign = androidx.compose.ui.text.style.TextAlign.End)
                }
            }
            if (!eigenAktiv) Text(stringResource(R.string.race_start_day), style = MaterialTheme.typography.bodySmall, color = GastFarben.ink3, modifier = Modifier.padding(top = 8.dp))
            rekord?.let { (wert, name, datum) ->
                val tag = if (datum == LocalDate.now().toString()) stringResource(R.string.weather_today) else datum
                Row(Modifier.padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Symbol(R.drawable.ic_js_trophy, null, Modifier.size(16.dp), GastFarben.sun)
                    Spacer(Modifier.width(6.dp))
                    Text("${stringResource(R.string.race_record)} ${"${k.text(wert.toDouble())} ${k.einheit}".trim()}, $name, $tag",
                        style = MaterialTheme.typography.bodySmall, color = GastFarben.navy, fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}

/** Familien-Ziel in „Mein Tag“: 20 Abfahrten gemeinsam */
@Composable
fun FamilienKarte(n: Int) {
    Papier(Modifier.fillMaxWidth().padding(horizontal = 16.dp), form = RoundedCornerShape(28.dp)) {
        Column(Modifier.padding(18.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(stringResource(R.string.fam_title), fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, color = GastFarben.navy, modifier = Modifier.weight(1f))
                Text("${minOf(n, 20)}/20", fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, color = GastFarben.sun)
            }
            Box(Modifier.padding(top = 10.dp).fillMaxWidth().height(8.dp).clip(CircleShape).background(GastFarben.ice)) {
                Box(Modifier.fillMaxWidth(minOf(1f, n / 20f)).height(8.dp).clip(CircleShape).background(GastFarben.sun))
            }
            Text(stringResource(if (n >= 20) R.string.fam_done else R.string.fam_text), style = MaterialTheme.typography.bodySmall, color = GastFarben.ink3,
                modifier = Modifier.padding(top = 6.dp))
        }
    }
}
