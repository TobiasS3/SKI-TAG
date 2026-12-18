package at.skitag.android.ui.gast

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import at.skitag.android.R
import at.skitag.android.data.SkiKarte
import at.skitag.android.data.TagStand
import at.skitag.android.data.meterText
import at.skitag.android.ui.GastFarben
import at.skitag.android.ui.Papier
import at.skitag.android.ui.SkiFarben
import at.skitag.android.ui.SkiSchrift
import at.skitag.android.ui.Symbol
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.text.NumberFormat
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.cos

// Tag beendet (wie views/guest/day-end.js + day-summary.js): kurze Animation (Spur zeichnet sich,
// Zahlen zählen hoch), danach eine eigene Seite mit allen Zahlen, Chip-Rückgabe und Tagesfilm.

private val NACHT = Color(0xFF07080D)
private val zahl = NumberFormat.getIntegerInstance(Locale.GERMANY)
private fun km(m: Double) = String.format(Locale.GERMANY, "%.1f", m / 1000)

/** Spur in einen Rahmen eingepasst (flach projiziert, Norden oben) */
fun spurPfad(spur: List<List<Double>>, b: Float, h: Float, rand: Float): Path {
    val p = Path()
    if (spur.size < 2) {
        p.moveTo(b * 0.13f, h * 0.14f); p.cubicTo(b * 0.67f, h * 0.23f, b * 0.27f, h * 0.5f, b * 0.73f, h * 0.6f)
        p.cubicTo(b * 0.4f, h * 0.9f, b * 0.6f, h * 0.9f, b * 0.87f, h * 0.9f); return p
    }
    val k0 = cos(Math.toRadians(spur[0][0]))
    val xs = spur.map { it[1] * k0 }; val ys = spur.map { -it[0] }
    val (minX, maxX, minY, maxY) = listOf(xs.min(), xs.max(), ys.min(), ys.max())
    val k = minOf((b - 2 * rand) / (maxX - minX).coerceAtLeast(1e-9), (h - 2 * rand) / (maxY - minY).coerceAtLeast(1e-9))
    val ox = (b - (maxX - minX) * k) / 2; val oy = (h - (maxY - minY) * k) / 2
    xs.indices.forEach { i ->
        val x = (ox + (xs[i] - minX) * k).toFloat(); val y = (oy + (ys[i] - minY) * k).toFloat()
        if (i == 0) p.moveTo(x, y) else p.lineTo(x, y)
    }
    return p
}

@Composable
fun SpurBild(spur: List<List<Double>>, anteil: Float, modifier: Modifier, dicke: Float = 5f) {
    Canvas(modifier) {
        val pfad = spurPfad(spur, size.width, size.height, 18.dp.toPx())
        val mess = PathMeasure().apply { setPath(pfad, false) }
        val teil = Path()
        mess.getSegment(0f, mess.length * anteil, teil, true)
        drawPath(teil, Color.Black.copy(alpha = 0.25f), style = Stroke((dicke + 4).dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
        drawPath(teil, Color(0xFFFF6A2B), style = Stroke(dicke.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
        if (anteil > 0f) {
            val pos = mess.getPosition(mess.length * anteil)
            drawCircle(Color.White, 8.dp.toPx(), pos)
            drawCircle(Color(0xFFFF6A2B), 5.dp.toPx(), pos)
        }
    }
}

@Composable
fun TagesEnde(
    tag: TagStand, karte: SkiKarte?, name: String, mitIntro: Boolean, onAbmelden: () -> Unit,
    onFilm: () -> Unit, filmText: String?, onSpeichern: () -> Unit, onTeilen: () -> Unit,
) {
    var intro by remember { mutableStateOf(mitIntro) }
    Box(Modifier.fillMaxSize().background(GastFarben.snow)) {
        Seite(tag, karte, name, onAbmelden, onFilm, filmText, onSpeichern, onTeilen)
        if (intro) Intro(tag) { intro = false }
    }
}

@Composable
private fun Intro(tag: TagStand, onFertig: () -> Unit) {
    val f = remember { Animatable(0f) }
    val weg = remember { Animatable(1f) }
    LaunchedEffect(Unit) {
        f.animateTo(1f, tween(1800, easing = FastOutSlowInEasing))
        delay(950)
        weg.animateTo(0f, tween(450))
        onFertig()
    }
    val e = 1 - (1 - f.value) * (1 - f.value) * (1 - f.value)
    Column(
        Modifier.fillMaxSize().graphicsLayer { alpha = weg.value }.background(NACHT).statusBarsPadding().padding(28.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(8.dp).clip(CircleShape).background(SkiFarben.ok))
            Spacer(Modifier.width(8.dp))
            Text(stringResource(R.string.dayend_kicker).uppercase(), color = Color.White.copy(alpha = 0.7f), fontWeight = FontWeight.Bold, letterSpacing = 1.6.sp, fontSize = 13.sp)
        }
        SpurBild(tag.spur, f.value, Modifier.padding(vertical = 24.dp).fillMaxWidth().height(260.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(40.dp)) {
            Zaehler(km(tag.pistenMeter * e), stringResource(R.string.day_km))
            Zaehler(zahl.format((tag.hoehenmeter * e).toInt()), stringResource(R.string.day_descent))
        }
        Text(stringResource(R.string.dayend_title), color = Color.White, fontSize = 32.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.padding(top = 28.dp))
    }
}

@Composable
private fun Zaehler(wert: String, titel: String) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(wert, color = Color.White, fontSize = 44.sp, fontFamily = SkiSchrift.anzeige)
        Text(titel, color = Color.White.copy(alpha = 0.6f), fontSize = 13.sp, fontWeight = FontWeight.Bold)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Seite(
    tag: TagStand, karte: SkiKarte?, name: String, onAbmelden: () -> Unit,
    onFilm: () -> Unit, filmText: String?, onSpeichern: () -> Unit, onTeilen: () -> Unit,
) {
    val context = LocalContext.current
    val en = at.skitag.android.ui.Sprache.aktuell(context) == "en"
    val datum = remember(tag.startZeit, en) {
        Instant.ofEpochMilli(if (tag.startZeit > 0) tag.startZeit else System.currentTimeMillis()).atZone(ZoneId.systemDefault())
            .format(DateTimeFormatter.ofPattern("EEEE, d. MMMM", if (en) Locale.UK else Locale.GERMAN))
    }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 32.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        // Kopf: Spur auf Nacht-Grund, Datum, Abmelden
        item {
            Box(Modifier.fillMaxWidth().height(330.dp).background(NACHT)) {
                SpurBild(tag.spur, 1f, Modifier.fillMaxSize().statusBarsPadding().padding(top = 70.dp, bottom = 10.dp, start = 20.dp, end = 20.dp))
                Row(Modifier.statusBarsPadding().padding(16.dp).fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(34.dp).clip(RoundedCornerShape(10.dp)).background(SkiFarben.sky), contentAlignment = Alignment.Center) {
                        Symbol(R.drawable.ic_js_mountain, null, Modifier.size(20.dp), Color.White)
                    }
                    Spacer(Modifier.width(10.dp))
                    Column(Modifier.weight(1f)) {
                        Text(datum, color = Color.White.copy(alpha = 0.65f), fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        Text(stringResource(R.string.dayend_title), color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold)
                    }
                    Row(
                        Modifier.clip(CircleShape).background(Color.White.copy(alpha = 0.12f)).clickable(onClick = onAbmelden).padding(horizontal = 14.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Symbol(R.drawable.ic_js_logout, null, Modifier.size(16.dp), Color.White)
                        Spacer(Modifier.width(6.dp))
                        Text(stringResource(R.string.top_logout), color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    }
                }
            }
        }
        // Drei große Zahlen, darunter der Rest
        item {
            Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp).clip(RoundedCornerShape(28.dp)).background(GastFarben.navy).padding(20.dp)) {
                val kopf = when { tag.hoehenmeter >= 3000 -> R.string.recap_head_big; tag.abfahrten > 0 -> R.string.recap_head_good; else -> R.string.recap_head_short }
                Text(stringResource(kopf, name), color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.ExtraBold, lineHeight = 28.sp)
                Row(Modifier.padding(top = 16.dp).fillMaxWidth()) {
                    Gross(zahl.format(tag.hoehenmeter), "m", stringResource(R.string.day_descent), Modifier.weight(1f))
                    Gross(km(tag.pistenMeter), "km", stringResource(R.string.day_km), Modifier.weight(1f))
                    Gross("${tag.abfahrten}", "", stringResource(R.string.day_runs), Modifier.weight(1f))
                }
                Row(Modifier.padding(top = 14.dp).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Klein("${tag.liftfahrten}", stringResource(R.string.day_lifts), Modifier.weight(1f))
                    Klein("${zahl.format(tag.maxHoehe)} m", stringResource(R.string.day_max_alt), Modifier.weight(1f))
                    Klein("${tag.huetten.size}", stringResource(R.string.pass_title), Modifier.weight(1f))
                    Klein(tag.minutenUnterwegs.let { if (it >= 60) "${it / 60}:%02d h".format(it % 60) else "$it min" }, stringResource(R.string.day_time), Modifier.weight(1f))
                }
            }
        }
        // Chip zurückgeben: Orange, Rot bleibt dem Notruf
        item {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp).clip(RoundedCornerShape(24.dp)).background(GastFarben.sunSoft).padding(16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(Modifier.size(42.dp).clip(RoundedCornerShape(13.dp)).background(GastFarben.sun), contentAlignment = Alignment.Center) {
                    Symbol(R.drawable.ic_js_alert, null, Modifier.size(22.dp), Color.White)
                }
                Spacer(Modifier.width(12.dp))
                Column {
                    Text(stringResource(R.string.dayend_return_title), fontWeight = FontWeight.ExtraBold, color = GastFarben.sunDeep, fontSize = 17.sp)
                    Text(stringResource(R.string.dayend_chip_note), color = GastFarben.ink2, style = MaterialTheme.typography.bodyMedium)
                }
            }
        }
        // Tagesfilm
        item {
            Papier(Modifier.fillMaxWidth().padding(horizontal = 16.dp), form = RoundedCornerShape(28.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Row(Modifier.clickable(onClick = onFilm), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(110.dp, 80.dp).clip(RoundedCornerShape(16.dp)).background(NACHT), contentAlignment = Alignment.Center) {
                            SpurBild(tag.spur, 1f, Modifier.fillMaxSize(), dicke = 2.5f)
                            Box(Modifier.size(34.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.9f)), contentAlignment = Alignment.Center) {
                                Symbol(R.drawable.ic_js_play, null, Modifier.size(18.dp), GastFarben.navy)
                            }
                        }
                        Spacer(Modifier.width(14.dp))
                        Column(Modifier.weight(1f)) {
                            Text(stringResource(R.string.film_cta), fontWeight = FontWeight.ExtraBold, color = GastFarben.navy, fontSize = 17.sp)
                            Text(stringResource(R.string.film_cta_hint), color = GastFarben.ink3, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                    at.skitag.android.ui.PillenKnopf(filmText ?: stringResource(R.string.recap_download), onClick = onSpeichern,
                        modifier = Modifier.padding(top = 14.dp).fillMaxWidth(), symbol = R.drawable.ic_js_download, grund = GastFarben.sun, farbe = Color.White)
                    Text(stringResource(R.string.recap_as_video, "MP4") + " · " + filmName(tag) + ".mp4", style = MaterialTheme.typography.bodySmall,
                        color = GastFarben.ink3, modifier = Modifier.fillMaxWidth().padding(top = 8.dp), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
                    at.skitag.android.ui.RuhigKnopf(stringResource(R.string.day_share), onClick = onTeilen, modifier = Modifier.padding(top = 8.dp).fillMaxWidth(), symbol = R.drawable.ic_js_share)
                }
            }
        }
        item {
            Papier(Modifier.fillMaxWidth().padding(horizontal = 16.dp), form = RoundedCornerShape(28.dp)) {
                Column(Modifier.padding(18.dp)) {
                    Text(stringResource(R.string.day_profile), fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, color = GastFarben.navy)
                    if (tag.profil.size >= 3) Hoehenprofil(tag.profil, Modifier.padding(top = 12.dp).fillMaxWidth().height(110.dp))
                    else Text(stringResource(R.string.day_no_profile), color = GastFarben.ink3)
                }
            }
        }
        item { NachFarbe(tag) }
        item { AbzeichenKarte(tag) }
        item { ChallengeKarte(tag) }
        item { VergleichKarte(tag) }
        if (tag.laeufe.isNotEmpty()) item {
            Papier(Modifier.fillMaxWidth().padding(horizontal = 16.dp), form = RoundedCornerShape(28.dp)) {
                Column(Modifier.padding(18.dp)) {
                    Text(stringResource(R.string.day_run_list), fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, color = GastFarben.navy)
                    tag.laeufe.forEach { l ->
                        Row(Modifier.padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                            Box(Modifier.size(12.dp).clip(CircleShape).background(SkiFarben.piste(l.farbe)))
                            Spacer(Modifier.width(10.dp))
                            Text(l.name ?: "${stringResource(R.string.day_run)} ${l.nr}", fontWeight = FontWeight.Bold, color = GastFarben.navy, modifier = Modifier.weight(1f), maxLines = 1)
                            Text("${meterText(l.meter)} · ${l.hoehenmeter} Hm", color = GastFarben.ink3, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
        }
        item { Spacer(Modifier.navigationBarsPadding()) }
    }
}

@Composable
private fun Gross(wert: String, einheit: String, titel: String, modifier: Modifier) {
    Column(modifier) {
        Row(verticalAlignment = Alignment.Bottom) {
            Text(wert, color = Color.White, fontSize = 34.sp, fontFamily = SkiSchrift.anzeige)
            if (einheit.isNotEmpty()) Text(" $einheit", color = Color.White.copy(alpha = 0.7f), fontSize = 14.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 6.dp))
        }
        Text(titel, color = Color.White.copy(alpha = 0.6f), fontSize = 12.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun Klein(wert: String, titel: String, modifier: Modifier) {
    Column(modifier.clip(RoundedCornerShape(14.dp)).background(GastFarben.navy2).padding(horizontal = 8.dp, vertical = 8.dp)) {
        Text(wert, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp, maxLines = 1)
        Text(titel, color = Color.White.copy(alpha = 0.6f), fontSize = 11.sp, fontWeight = FontWeight.Bold, maxLines = 1)
    }
}

/** Pisten nach Farbe als ein Balken */
@Composable
private fun NachFarbe(tag: TagStand) {
    val summe = tag.farbenMeter.values.sum()
    if (summe < 50) return
    Papier(Modifier.fillMaxWidth().padding(horizontal = 16.dp), form = RoundedCornerShape(28.dp)) {
        Column(Modifier.padding(18.dp)) {
            Text(stringResource(R.string.day_by_color), fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, color = GastFarben.navy)
            Row(Modifier.padding(top = 12.dp).fillMaxWidth().height(14.dp).clip(CircleShape)) {
                listOf("easy", "intermediate", "advanced", "expert", "freeride").forEach { f ->
                    val m = tag.farbenMeter[f] ?: 0.0
                    if (m > 0) Box(Modifier.weight(m.toFloat()).height(14.dp).background(SkiFarben.piste(f)))
                }
            }
            Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                listOf("easy", "intermediate", "advanced").forEach { f ->
                    val m = tag.farbenMeter[f] ?: 0.0
                    if (m > 0) Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(10.dp).clip(CircleShape).background(SkiFarben.piste(f)))
                        Spacer(Modifier.width(5.dp))
                        Text("${km(m)} km", style = MaterialTheme.typography.bodySmall, color = GastFarben.ink2, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

/** Dateiname wie in der Browser-App: SkiTag-2026-12-18 */
fun filmName(tag: TagStand): String =
    "SkiTag-" + Instant.ofEpochMilli(if (tag.startZeit > 0) tag.startZeit else System.currentTimeMillis()).atZone(ZoneId.systemDefault()).toLocalDate()

