package at.skitag.android.ui.gast

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import at.skitag.android.R
import at.skitag.android.data.Position
import at.skitag.android.data.Route
import at.skitag.android.data.RoutenArt
import at.skitag.android.data.RoutenErgebnis
import at.skitag.android.data.Ziel
import at.skitag.android.data.abstand
import at.skitag.android.data.meterText
import at.skitag.android.ui.GastFarben
import at.skitag.android.ui.Papier
import at.skitag.android.ui.SkiFarben
import at.skitag.android.ui.SkiSchrift
import at.skitag.android.ui.SuchFeld
import at.skitag.android.ui.Symbol
import java.time.LocalTime

// Route-Tab für Gäste (wie views/guest/slopes-panel.js und search.js): Ziel suchen, Einstellung wählen,
// Wegbeschreibung mit Liftnamen und Pistennummern – den Schildern folgen. Die Route liegt auch auf der Karte.

/** Pistenfarbe als Farbe für Punkte und Linien */
fun pistenFarbe(farbe: String): Color = when (farbe) {
    "easy" -> Color(0xFF2F6DFF)
    "intermediate" -> Color(0xFFE5303B)
    "advanced", "expert" -> Color(0xFF111111)
    "freeride" -> Color(0xFFF59E3A)
    else -> GastFarben.ink3 // Lift
}

private enum class Vorschlag { KEIN, HUETTEN, LIFTE, PISTEN }

@Composable
fun RouteTab(
    index: List<Ziel>,
    ich: Position?,
    ziel: Ziel?,
    art: RoutenArt,
    ergebnis: RoutenErgebnis?,
    rechnet: Boolean,
    jetzt: LocalTime,
    tal: Ziel?,
    onZiel: (Ziel?) -> Unit,
    onArt: (RoutenArt) -> Unit,
    onZeigen: (Ziel) -> Unit,
    treffen: (@Composable (Ziel) -> Unit)? = null,
) {
    if (ziel == null) ZielWahl(index, ich, tal, onZiel, onZeigen)
    else RoutenAnsicht(ziel, art, ergebnis, rechnet, jetzt, onZurueck = { onZiel(null) }, onArt = onArt, treffen = treffen)
}

@Composable
private fun ZielWahl(index: List<Ziel>, ich: Position?, tal: Ziel?, onZiel: (Ziel) -> Unit, onZeigen: (Ziel) -> Unit) {
    var suche by rememberSaveable { mutableStateOf("") }
    var vorschlag by rememberSaveable { mutableStateOf(Vorschlag.KEIN) }
    var naechste by rememberSaveable { mutableStateOf(true) }
    fun weg(z: Ziel) = ich?.let { abstand(it.lat, it.lng, z.lat, z.lng) }
    val treffer = remember(suche, index) {
        val q = suche.trim().lowercase()
        if (q.isEmpty()) emptyList()
        else index.filter { it.name.lowercase().contains(q) || it.nummer?.lowercase() == q }
            .sortedBy { if (it.name.lowercase().startsWith(q) || it.nummer?.lowercase() == q) 0 else 1 }.take(30)
    }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
        item {
            Column(Modifier.padding(horizontal = 20.dp)) {
                Text(stringResource(R.string.route_title), fontSize = 30.sp, fontWeight = FontWeight.ExtraBold, color = GastFarben.navy, lineHeight = 34.sp)
                Text(stringResource(R.string.route_lead), style = MaterialTheme.typography.bodyMedium, color = GastFarben.ink3, modifier = Modifier.padding(top = 4.dp))
            }
            SuchFeld(suche, { suche = it; vorschlag = Vorschlag.KEIN }, stringResource(R.string.search_placeholder),
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp))
        }
        if (suche.isNotBlank()) {
            if (treffer.isEmpty()) item {
                Text(stringResource(R.string.search_empty), color = GastFarben.ink3, modifier = Modifier.padding(horizontal = 20.dp))
            }
            items(treffer, key = { it.typ + it.name + it.knoten }) { z -> ZielZeile(z, weg(z), onClick = { onZiel(z) }) }
            return@LazyColumn
        }
        // Vorschläge wie im Browser: Weg ins Tal, alle Hütten (die 10 nächsten), Lifte, Pisten
        if (tal != null) item {
            VorschlagKarte(R.drawable.ic_js_home, stringResource(R.string.search_sg_down), stringResource(R.string.search_sg_down_via, tal.name), GastFarben.navy) { onZiel(tal) }
        }
        item {
            Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(Vorschlag.HUETTEN to R.string.search_sg_huts, Vorschlag.LIFTE to R.string.search_sg_lifts, Vorschlag.PISTEN to R.string.search_sg_pistes)
                    .forEach { (v, t) -> Chip(stringResource(t), vorschlag == v) { vorschlag = if (vorschlag == v) Vorschlag.KEIN else v } }
            }
        }
        if (vorschlag == Vorschlag.HUETTEN) item {
            Row(Modifier.padding(horizontal = 16.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Chip(stringResource(R.string.search_f_near), naechste) { naechste = true }
                Chip(stringResource(R.string.group_filter_all), !naechste) { naechste = false }
            }
        }
        val liste = when (vorschlag) {
            Vorschlag.HUETTEN -> index.filter { it.typ == "hut" }.let { h ->
                if (naechste && ich != null) h.sortedBy { weg(it) }.take(10) else h.sortedBy { it.name }
            }
            Vorschlag.LIFTE -> index.filter { it.typ == "lift" }.sortedWith(compareBy({ it.nummer?.firstOrNull() ?: 'Z' }, { it.nummer?.drop(1)?.toIntOrNull() ?: 99 }))
            Vorschlag.PISTEN -> index.filter { it.typ == "piste" }.sortedWith(compareBy({ it.nummer?.toIntOrNull() ?: 999 }, { it.name }))
            Vorschlag.KEIN -> emptyList()
        }
        items(liste, key = { "v" + it.typ + it.name + it.knoten }) { z -> ZielZeile(z, weg(z), onClick = { onZiel(z) }, onZeigen = { onZeigen(z) }) }
    }
}

@Composable
private fun Chip(text: String, an: Boolean, onClick: () -> Unit) {
    Text(text, fontWeight = FontWeight.Bold, color = if (an) Color.White else GastFarben.navy,
        modifier = Modifier.clip(CircleShape).background(if (an) GastFarben.navy else Color.White).clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 10.dp))
}

@Composable
private fun VorschlagKarte(symbol: Int, titel: String, unter: String, grund: Color, onClick: () -> Unit) {
    val form = RoundedCornerShape(24.dp)
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp).clip(form).background(grund).clickable(onClick = onClick).padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(44.dp).background(GastFarben.sun, RoundedCornerShape(14.dp)), contentAlignment = Alignment.Center) {
            Symbol(symbol, null, Modifier.size(24.dp), Color.White)
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(titel, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
            Text(unter, color = Color.White.copy(alpha = 0.7f), style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Symbol(R.drawable.ic_js_chevron, null, Modifier.size(22.dp), Color.White)
    }
}

@Composable
private fun ZielZeile(z: Ziel, weg: Double?, onClick: () -> Unit, onZeigen: (() -> Unit)? = null) {
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp).clip(RoundedCornerShape(20.dp)).background(Color.White)
            .clickable(onClick = onClick).padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(42.dp).clip(RoundedCornerShape(12.dp)).background(GastFarben.ice), contentAlignment = Alignment.Center) {
            when (z.typ) {
                "hut" -> Symbol(R.drawable.ic_js_hut, null, Modifier.size(22.dp), GastFarben.navy)
                "lift" -> if (z.nummer != null) Text(z.nummer, fontWeight = FontWeight.ExtraBold, color = GastFarben.navy, fontSize = 13.sp)
                    else Symbol(R.drawable.ic_js_gondola, null, Modifier.size(22.dp), GastFarben.navy)
                else -> Box(Modifier.size(22.dp).background(pistenFarbe(z.farbe ?: "easy"), CircleShape), contentAlignment = Alignment.Center) {
                    z.nummer?.let { Text(it, color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.Bold, maxLines = 1) }
                }
            }
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(z.name, fontWeight = FontWeight.ExtraBold, color = GastFarben.navy, maxLines = 1, overflow = TextOverflow.Ellipsis)
            val typ = stringResource(when (z.typ) { "hut" -> R.string.search_hut; "lift" -> R.string.search_lift; else -> R.string.search_piste })
            Text(listOfNotNull(typ, z.unter, z.hoehe?.let { "$it m" }, weg?.let { meterText(it) }).joinToString(" · "),
                style = MaterialTheme.typography.bodySmall, color = GastFarben.ink3, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (onZeigen != null) Symbol(R.drawable.ic_js_locate, null, Modifier.size(40.dp).clip(CircleShape).clickable(onClick = onZeigen).padding(9.dp), GastFarben.navy)
        Symbol(R.drawable.ic_js_route, null, Modifier.size(22.dp), GastFarben.sun)
    }
}

@Composable
private fun RoutenAnsicht(ziel: Ziel, art: RoutenArt, ergebnis: RoutenErgebnis?, rechnet: Boolean, jetzt: LocalTime, onZurueck: () -> Unit, onArt: (RoutenArt) -> Unit,
    treffen: (@Composable (Ziel) -> Unit)? = null) {
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
        item {
            Row(Modifier.padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Symbol(R.drawable.ic_js_back, stringResource(R.string.route_back), Modifier.size(44.dp).clip(CircleShape).clickable(onClick = onZurueck).padding(10.dp), GastFarben.navy)
                Column(Modifier.weight(1f)) {
                    Text(stringResource(R.string.route_from), style = MaterialTheme.typography.labelLarge, color = GastFarben.ink3, fontWeight = FontWeight.Bold)
                    Text(ziel.name, fontSize = 26.sp, fontWeight = FontWeight.ExtraBold, color = GastFarben.navy, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(RoutenArt.SCHNELL to R.string.route_mode_fast, RoutenArt.OHNE_SCHWARZ to R.string.route_mode_avoid_black,
                    RoutenArt.SCHWARZ to R.string.route_mode_prefer_black, RoutenArt.NUR_BLAU to R.string.route_mode_easy_only)
                    .forEach { (a, t) -> Chip(stringResource(t), art == a) { onArt(a) } }
            }
        }
        // Treffpunkt nur an Hütten und Liften, und nur mit Gruppe (wie meetRow in slopes-panel.js)
        if (treffen != null && (ziel.typ == "hut" || ziel.typ == "lift")) item { treffen(ziel) }
        when {
            rechnet || ergebnis == null -> item { at.skitag.android.ui.Laden(Modifier.padding(32.dp).size(36.dp)) }
            ergebnis is RoutenErgebnis.Keine -> item { Hinweis(stringResource(R.string.route_none)) }
            ergebnis is RoutenErgebnis.AnderesGebiet -> item {
                Hinweis(stringResource(R.string.route_other_area, ergebnis.gebiet ?: ziel.name), stringResource(R.string.route_other_area_title))
            }
            ergebnis is RoutenErgebnis.Ok -> {
                val r = ergebnis.route
                item { Zusammenfassung(r, jetzt) }
                item {
                    Text(stringResource(R.string.route_follow).uppercase(), style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.ExtraBold,
                        color = GastFarben.ink3, letterSpacing = 1.4.sp, modifier = Modifier.padding(start = 20.dp, top = 18.dp, bottom = 6.dp))
                }
                items(r.schritte.size) { i -> SchrittZeile(r.schritte[i], i == r.schritte.lastIndex) }
                item {
                    Row(Modifier.padding(start = 28.dp, top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Symbol(R.drawable.ic_js_flag, null, Modifier.size(22.dp), GastFarben.sun)
                        Spacer(Modifier.width(14.dp))
                        Text(stringResource(R.string.route_arrive, ziel.name), fontWeight = FontWeight.ExtraBold, color = GastFarben.navy)
                    }
                    Text(stringResource(R.string.route_status_included), style = MaterialTheme.typography.bodySmall, color = GastFarben.ink3,
                        modifier = Modifier.padding(horizontal = 20.dp, vertical = 14.dp))
                }
            }
        }
    }
}

@Composable
private fun Hinweis(text: String, titel: String? = null) {
    Papier(Modifier.fillMaxWidth().padding(horizontal = 16.dp), form = RoundedCornerShape(24.dp)) {
        Column(Modifier.padding(18.dp)) {
            titel?.let { Text(it, fontWeight = FontWeight.ExtraBold, color = GastFarben.navy, fontSize = 18.sp) }
            Text(text, color = GastFarben.ink3)
        }
    }
}

@Composable
private fun Zusammenfassung(r: Route, jetzt: LocalTime) {
    val minuten = (r.sekunden / 60).toLong().coerceAtLeast(1)
    val ankunft = jetzt.plusMinutes(minuten)
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp).clip(RoundedCornerShape(28.dp)).background(GastFarben.navy).padding(18.dp)) {
        Row(verticalAlignment = Alignment.Bottom) {
            Text(if (minuten >= 60) "%d:%02d".format(minuten / 60, minuten % 60) else "$minuten", color = Color.White, fontSize = 44.sp,
                fontWeight = FontWeight.ExtraBold, fontFamily = SkiSchrift.bricolage, lineHeight = 46.sp)
            Text(if (minuten >= 60) " h" else " min", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.padding(bottom = 6.dp))
            Spacer(Modifier.weight(1f))
            Text(stringResource(R.string.route_arrival, ankunft.toString().take(5)), color = Color.White.copy(alpha = 0.75f), fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(bottom = 8.dp))
        }
        Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Zahl(meterText(r.meter), stringResource(R.string.route_distance), Modifier.weight(1f))
            Zahl("${r.lifte}", stringResource(R.string.route_lifts), Modifier.weight(1f))
            Zahl("${r.pisten}", stringResource(R.string.route_pistes), Modifier.weight(1f))
            Zahl("${r.runter} m", stringResource(R.string.route_down), Modifier.weight(1f))
        }
        if (r.schwarze > 0) Text(stringResource(R.string.route_black_warn), color = GastFarben.sun, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 10.dp))
        if (ankunft.isAfter(LIFTE_ZU) && r.lifte > 0) Text(stringResource(R.string.route_after_close), color = GastFarben.sun, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 6.dp))
    }
}

@Composable
private fun Zahl(wert: String, titel: String, modifier: Modifier) {
    Column(modifier.clip(RoundedCornerShape(16.dp)).background(GastFarben.navy2).padding(horizontal = 10.dp, vertical = 8.dp)) {
        Text(wert, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, maxLines = 1)
        Text(titel, color = Color.White.copy(alpha = 0.6f), fontSize = 12.sp, fontWeight = FontWeight.Bold, maxLines = 1)
    }
}

@Composable
private fun SchrittZeile(s: at.skitag.android.data.RoutenSchritt, letzter: Boolean) {
    val lift = s.kind == "lift"
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), verticalAlignment = Alignment.Top) {
        // Linie links wie ein Pistenplan: Punkt in Pistenfarbe, Lift als Quadrat
        Column(Modifier.width(36.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(
                Modifier.padding(top = 14.dp).size(26.dp).clip(if (lift) RoundedCornerShape(7.dp) else CircleShape)
                    .background(if (lift) GastFarben.navy else pistenFarbe(s.farbe))
                    .border(2.dp, Color.White, if (lift) RoundedCornerShape(7.dp) else CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                if (lift) Symbol(R.drawable.ic_js_up, null, Modifier.size(16.dp), Color.White)
                else s.nummer?.let { Text(it, color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.Bold, maxLines = 1) }
            }
            if (!letzter) Box(Modifier.width(3.dp).height(34.dp).background(GastFarben.line))
        }
        Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f).padding(top = 12.dp)) {
            val name = if (!lift && s.nummer != null && !s.name.startsWith(s.nummer)) "${s.nummer} ${s.name}" else s.name
            Text(stringResource(if (lift) R.string.route_step_lift else R.string.route_step_piste, name), fontWeight = FontWeight.ExtraBold,
                color = GastFarben.navy, fontSize = 17.sp, maxLines = 2)
            Text("${meterText(s.meter)} · ${(s.sekunden / 60).toInt().coerceAtLeast(1)} min", style = MaterialTheme.typography.bodySmall, color = GastFarben.ink3)
        }
    }
}

/** Für die Karte: Route als Linie in Orange */
fun routenLinie(r: Route) = at.skitag.android.ui.karte.KartenLinie(r.punkte.map { it[0] to it[1] }, 0xFFE8590C.toInt(), false)

@Suppress("unused") private val dummy = SkiFarben.ok
