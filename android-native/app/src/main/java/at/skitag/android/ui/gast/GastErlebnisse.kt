package at.skitag.android.ui.gast

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import at.skitag.android.R
import at.skitag.android.data.ABZEICHEN
import at.skitag.android.data.CHALLENGES
import at.skitag.android.data.Position
import at.skitag.android.data.SkiKarte
import at.skitag.android.data.TagStand
import at.skitag.android.data.WAHRZEICHEN
import at.skitag.android.data.abstand
import at.skitag.android.data.meterText
import at.skitag.android.ui.GastFarben
import at.skitag.android.ui.Papier
import at.skitag.android.ui.Symbol
import java.text.NumberFormat
import java.util.Locale

// „Mein Tag“: Challenges, Höhen-Vergleich, Entdecker, Hüttenpass, Abzeichen (wie day-challenges.js).

private val zahl = NumberFormat.getIntegerInstance(Locale.GERMANY)

@Composable
private fun Karte(inhalt: @Composable () -> Unit) {
    Papier(Modifier.fillMaxWidth().padding(horizontal = 16.dp), form = RoundedCornerShape(28.dp)) {
        Column(Modifier.padding(18.dp)) { inhalt() }
    }
}

@Composable
private fun Kopf(titel: String, rechts: String?) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(titel, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, color = GastFarben.navy, modifier = Modifier.weight(1f))
        rechts?.let { Text(it, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, color = GastFarben.sun) }
    }
}

@Composable
private fun Balken(anteil: Float, modifier: Modifier = Modifier) {
    Box(modifier.fillMaxWidth().height(8.dp).clip(CircleShape).background(GastFarben.ice)) {
        Box(Modifier.fillMaxWidth(anteil.coerceIn(0f, 1f)).height(8.dp).clip(CircleShape).background(GastFarben.sun))
    }
}

@Composable
fun ChallengeKarte(tag: TagStand) {
    val c = LocalContext.current
    val liste = CHALLENGES.map { it to minOf(it.wert(tag), it.ziel) }.sortedByDescending { (ch, v) -> v.toFloat() / ch.ziel }
    Karte {
        Kopf(stringResource(R.string.ch_title), "${liste.count { (ch, v) -> v >= ch.ziel }}/${CHALLENGES.size}")
        liste.forEach { (ch, v) ->
            val fertig = v >= ch.ziel
            Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(36.dp).clip(RoundedCornerShape(11.dp)).background(if (fertig) GastFarben.sun else GastFarben.ice), contentAlignment = Alignment.Center) {
                    Symbol(if (fertig) R.drawable.ic_js_check else symbolFuer(ch.id), null, Modifier.size(20.dp), if (fertig) Color.White else GastFarben.navy)
                }
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(erlebnisName(c, "ch", ch.id) ?: ch.id, fontWeight = FontWeight.Bold, color = GastFarben.navy)
                    if (!ch.einzeln) Balken(v.toFloat() / ch.ziel, Modifier.padding(top = 6.dp))
                }
                if (!ch.einzeln) Text("${zahl.format(v)} / ${zahl.format(ch.ziel)}${ch.einheit?.let { " $it" } ?: ""}",
                    style = MaterialTheme.typography.bodySmall, color = GastFarben.ink3, modifier = Modifier.padding(start = 10.dp))
            }
        }
    }
}

private fun symbolFuer(id: String) = when (id) {
    "runs5" -> R.drawable.ic_js_piste
    "vert2000" -> R.drawable.ic_js_arrow_down
    "colors" -> R.drawable.ic_js_layers
    "lifts5" -> R.drawable.ic_js_gondola
    "huts3" -> R.drawable.ic_js_hut
    "high" -> R.drawable.ic_js_mountain
    else -> R.drawable.ic_js_flag
}

@Composable
fun VergleichKarte(tag: TagStand) {
    val m = tag.hoehenmeter
    val erreicht = WAHRZEICHEN.lastOrNull { m >= it.second }
    val naechstes = WAHRZEICHEN.firstOrNull { m < it.second }
    Karte {
        Text(
            if (erreicht != null) stringResource(R.string.cmp_done, m / erreicht.second, erreicht.first) else stringResource(R.string.cmp_start),
            fontSize = 19.sp, fontWeight = FontWeight.ExtraBold, color = GastFarben.navy, lineHeight = 24.sp,
        )
        if (naechstes != null) {
            Balken(m.toFloat() / naechstes.second, Modifier.padding(top = 10.dp))
            Text(stringResource(R.string.cmp_next, zahl.format(naechstes.second - m), naechstes.first),
                style = MaterialTheme.typography.bodySmall, color = GastFarben.ink3, modifier = Modifier.padding(top = 6.dp))
        }
    }
}

@Composable
fun EntdeckerKarte(tag: TagStand, karte: SkiKarte) {
    val alle = karte.daten.lifts.map { it.name }.distinct().size.coerceAtLeast(1)
    val n = tag.lifteGenutzt.size
    Karte {
        Kopf(stringResource(R.string.exp_title), "${n * 100 / alle} %")
        Balken(n.toFloat() / alle, Modifier.padding(top = 10.dp))
        Text(stringResource(R.string.exp_text, n, alle), style = MaterialTheme.typography.bodySmall, color = GastFarben.ink3, modifier = Modifier.padding(top = 6.dp))
    }
}

/** Hüttenpass: drei Stempel, dazu die nächste Hütte ohne Stempel (antippen = Route) */
@Composable
fun HuettenpassKarte(tag: TagStand, karte: SkiKarte, ich: Position?, onHuette: (name: String, lat: Double, lng: Double) -> Unit) {
    val besucht = tag.huetten.takeLast(3)
    val naechste = ich?.let { p -> karte.daten.huts.filter { it.name !in tag.huetten }.minByOrNull { abstand(p.lat, p.lng, it.pos[0], it.pos[1]) } }
    Karte {
        Kopf(stringResource(R.string.pass_title), "${tag.huetten.size}")
        Row(Modifier.padding(top = 12.dp).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            (0 until 3).forEach { i ->
                val h = besucht.getOrNull(i)
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Box(
                        Modifier.size(64.dp).clip(CircleShape).background(if (h != null) GastFarben.navy else GastFarben.ice),
                        contentAlignment = Alignment.Center,
                    ) { Symbol(R.drawable.ic_js_hut, null, Modifier.size(28.dp), if (h != null) Color.White else GastFarben.ink3) }
                    if (h != null) Text(h, style = MaterialTheme.typography.labelSmall, color = GastFarben.navy, maxLines = 1, overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(top = 4.dp))
                }
            }
        }
        if (naechste != null && ich != null) {
            Row(
                Modifier.padding(top = 14.dp).fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(GastFarben.ice)
                    .clickable { onHuette(naechste.name, naechste.pos[0], naechste.pos[1]) }.padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(naechste.name, fontWeight = FontWeight.ExtraBold, color = GastFarben.navy)
                    Text(stringResource(R.string.pass_next, meterText(abstand(ich.lat, ich.lng, naechste.pos[0], naechste.pos[1]))),
                        style = MaterialTheme.typography.bodySmall, color = GastFarben.ink3)
                }
                Symbol(R.drawable.ic_js_chevron, null, Modifier.size(20.dp), GastFarben.navy)
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AbzeichenKarte(tag: TagStand) {
    val c = LocalContext.current
    Karte {
        Kopf(stringResource(R.string.badge_title), "${tag.abzeichen.size}/${ABZEICHEN.size}")
        FlowRow(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            ABZEICHEN.sortedByDescending { it.id in tag.abzeichen }.forEach { b ->
                val da = b.id in tag.abzeichen
                Row(
                    Modifier.clip(CircleShape).background(if (da) GastFarben.navy else GastFarben.ice).padding(start = 8.dp, end = 12.dp, top = 6.dp, bottom = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Symbol(R.drawable.ic_js_trophy, null, Modifier.size(16.dp), if (da) GastFarben.sun else GastFarben.ink3)
                    Spacer(Modifier.width(6.dp))
                    Text(erlebnisName(c, "badge", b.id) ?: b.id, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = if (da) Color.White else GastFarben.ink3)
                }
            }
        }
    }
}
