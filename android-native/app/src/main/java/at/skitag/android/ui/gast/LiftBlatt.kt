package at.skitag.android.ui.gast

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import at.skitag.android.R
import at.skitag.android.data.LiftEintrag
import at.skitag.android.data.LiftZustand
import at.skitag.android.ui.GastFarben
import at.skitag.android.ui.SkiFarben
import at.skitag.android.ui.SkiSchrift
import at.skitag.android.ui.Symbol

// Liftstatus für Gäste (wie views/guest/lifts-panel.js): Kachel oben in der Kopfleiste,
// antippen öffnet die Liste. Sortiert nach Liftnummer im Sektor wie auf kitzski.at.

private val SEKTOREN = mapOf(
    'A' to "Hahnenkamm", 'B' to "Fleckalm · Ehrenbachhöhe", 'C' to "Steinbergkogel", 'D' to "Pengelstein · Aschau",
    'E' to "Gaisberg · Reith", 'F' to "Jochberg · Wagstätt", 'G' to "Resterhöhe · Pass Thurn", 'H' to "Kitzbüheler Horn",
)

/** Ein Lift mit seinem Zustand */
data class LiftZeile(val eintrag: LiftEintrag, val zustand: LiftZustand)

/** Kachel „Status 56/59“ in der Kopfleiste */
@Composable
fun LiftKachel(offen: Int, gesamt: Int, onClick: () -> Unit) {
    Column(
        Modifier.width(78.dp).height(64.dp).clip(RoundedCornerShape(16.dp)).background(GastFarben.navy2).clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(stringResource(R.string.top_status), color = Color.White.copy(alpha = 0.65f), fontSize = 12.sp, fontWeight = FontWeight.Bold)
        Row(verticalAlignment = Alignment.Bottom) {
            Text("$offen", color = if (offen > 0) Color.White else Color.White.copy(alpha = 0.45f), fontSize = 19.sp, fontWeight = FontWeight.ExtraBold)
            Text("/$gesamt", color = Color.White.copy(alpha = 0.65f), fontSize = 13.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 2.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LiftBlatt(zeilen: List<LiftZeile>, onZeigen: (LiftEintrag) -> Unit, onZu: () -> Unit, beispiel: Boolean = true) {
    var filter by remember { mutableStateOf(0) } // 0 alle, 1 offen, 2 zu
    val offen = zeilen.count { it.zustand.laeuft }
    val sichtbar = zeilen.filter { filter == 0 || (filter == 1) == it.zustand.laeuft }
        .sortedWith(compareBy({ it.eintrag.lift.code?.firstOrNull() ?: 'Z' }, { it.eintrag.lift.code?.drop(1)?.toIntOrNull() ?: 99 }, { it.eintrag.lift.name }))
    ModalBottomSheet(onDismissRequest = onZu, containerColor = GastFarben.snow) {
        Column(Modifier.fillMaxHeight(0.85f)) {
            Row(Modifier.padding(horizontal = 20.dp), verticalAlignment = Alignment.Bottom) {
                Column(Modifier.weight(1f)) {
                    Text(stringResource(R.string.lifts_title), fontSize = 30.sp, fontWeight = FontWeight.ExtraBold, color = GastFarben.navy)
                    if (beispiel) Text(stringResource(R.string.lifts_source), style = MaterialTheme.typography.bodySmall, color = GastFarben.ink3)
                }
                Text("$offen", fontSize = 40.sp, fontWeight = FontWeight.ExtraBold, color = GastFarben.navy, fontFamily = SkiSchrift.anzeige)
                Text(" " + stringResource(R.string.lifts_of_open, zeilen.size), color = GastFarben.ink3, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 8.dp))
            }
            // Balken: Anteil offen
            Box(Modifier.padding(horizontal = 20.dp, vertical = 10.dp).fillMaxWidth().height(8.dp).clip(CircleShape).background(GastFarben.ice)) {
                Box(Modifier.fillMaxWidth(if (zeilen.isEmpty()) 0f else offen / zeilen.size.toFloat()).height(8.dp).clip(CircleShape).background(SkiFarben.ok))
            }
            Row(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(R.string.group_filter_all, R.string.lifts_filter_open, R.string.lifts_filter_closed).forEachIndexed { i, t ->
                    Text(stringResource(t), fontWeight = FontWeight.Bold, color = if (filter == i) Color.White else GastFarben.navy,
                        modifier = Modifier.clip(CircleShape).background(if (filter == i) GastFarben.navy else Color.White).clickable { filter = i }
                            .padding(horizontal = 18.dp, vertical = 10.dp))
                }
            }
            LazyColumn(Modifier.padding(top = 8.dp)) {
                var sektor: Char? = null
                sichtbar.forEach { z ->
                    val s = z.eintrag.lift.code?.firstOrNull()
                    if (s != sektor) {
                        sektor = s
                        item(key = "s$s") {
                            Text(SEKTOREN[s] ?: stringResource(R.string.lifts_other), style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.ExtraBold,
                                color = GastFarben.ink3, modifier = Modifier.padding(start = 20.dp, top = 14.dp, bottom = 6.dp))
                        }
                    }
                    item(key = z.eintrag.lift.name + z.eintrag.gebiet) { LiftReihe(z) { onZeigen(z.eintrag) } }
                }
            }
        }
    }
}

@Composable
private fun LiftReihe(z: LiftZeile, onClick: () -> Unit) {
    val (text, farbe) = zustandText(z.zustand)
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp).clip(RoundedCornerShape(20.dp)).background(Color.White)
            .clickable(onClick = onClick).padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(42.dp).clip(RoundedCornerShape(12.dp)).background(GastFarben.ice), contentAlignment = Alignment.Center) {
            val code = z.eintrag.lift.code
            if (code != null) Text(code, fontWeight = FontWeight.ExtraBold, color = GastFarben.navy, fontSize = 14.sp)
            else Symbol(R.drawable.ic_js_gondola, null, Modifier.size(22.dp), GastFarben.navy)
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(z.eintrag.lift.name, fontWeight = FontWeight.ExtraBold, color = GastFarben.navy, maxLines = 1)
            Text("${z.zustand.open}–${z.zustand.close}" + (z.eintrag.lift.typeName?.let { " · $it" } ?: ""),
                style = MaterialTheme.typography.bodySmall, color = GastFarben.ink3, maxLines = 1)
        }
        Text(text, fontWeight = FontWeight.Bold, color = farbe, fontSize = 13.sp,
            modifier = Modifier.clip(CircleShape).background(farbe.copy(alpha = 0.12f)).padding(horizontal = 10.dp, vertical = 4.dp))
    }
}

@Composable
private fun zustandText(z: LiftZustand): Pair<String, Color> = when (z.state) {
    "open" -> stringResource(R.string.lifts_state_open) to SkiFarben.ok
    "closing" -> stringResource(R.string.lifts_state_closing, z.close) to GastFarben.sunDeep
    "later" -> stringResource(R.string.lifts_state_later, z.open) to GastFarben.ink3
    "hold" -> stringResource(if (z.reason == "wind") R.string.lifts_reason_wind else R.string.lifts_state_hold) to GastFarben.sunDeep
    "closed" -> stringResource(
        when (z.reason) { "snow" -> R.string.lifts_reason_snow; "revision" -> R.string.lifts_reason_revision; else -> R.string.lifts_state_closed },
    ) to GastFarben.ink3
    else -> stringResource(R.string.lifts_state_done) to GastFarben.ink3
}
