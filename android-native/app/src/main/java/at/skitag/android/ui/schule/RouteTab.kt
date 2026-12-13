package at.skitag.android.ui.schule

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import at.skitag.android.R
import at.skitag.android.data.FakeRouten
import at.skitag.android.data.SchulRoute
import at.skitag.android.data.Wertung
import at.skitag.android.data.abstand
import at.skitag.android.data.meterText
import at.skitag.android.ui.segment
import at.skitag.android.ui.SkiFarben
import at.skitag.android.ui.Symbol
import java.util.Locale

private val GOLD = Color(0xFFE6B422)
private val SILBER = Color(0xFFA7B0BA)
private val BRONZE = Color(0xFFC98A4B)

/** „4,2 m“ */
fun abweichung(m: Double?) = m?.let { String.format(Locale.GERMAN, "%.1f m", it) } ?: "–"

private fun sek(s: Int) = if (s >= 60) "%d:%02d min".format(s / 60, s % 60) else "$s s"

/**
 * Route vorfahren, Kinder fahren nach, Rangliste nach Genauigkeit (wie route-panel.js).
 * Zeigt die Route auf der Karte über onAnzeige (orange Linie, Start und Ziel, Spur des gewählten Kindes).
 */
@Composable
fun RouteTab(
    modell: SchulModell, sekunde: Long,
    onAnzeige: (RouteAnzeige?) -> Unit,
    onZeigen: (Double, Double, Double) -> Unit,
    onEinklappen: () -> Unit,
    onMelden: (String) -> Unit,
) {
    val context = LocalContext.current
    val alle by modell.routen.collectAsState()
    var gewaehlteId by remember { mutableStateOf<String?>(null) }
    var name by remember { mutableStateOf("") }
    var spurVon by remember { mutableStateOf<String?>(null) }
    var loeschenFrage by remember { mutableStateOf<SchulRoute?>(null) }
    var neu by remember { mutableStateOf(false) }

    @Suppress("UNUSED_EXPRESSION") alle
    val liste = modell.routenListe()
    val route = (if (neu) null else liste.firstOrNull { it.id == gewaehlteId } ?: liste.firstOrNull())
    val lauf = route?.runs?.lastOrNull()
    // Rangliste live rechnen, solange ein Durchgang läuft
    val rang = remember(route, lauf, sekunde) { route?.let { modell.ergebnisse(it) }.orEmpty() }

    // Karte: Linie der Route (während der Aufnahme die bisherige Spur)
    LaunchedEffect(route?.id, route?.status, sekunde, spurVon) {
        if (route == null) { onAnzeige(null); return@LaunchedEffect }
        val linie = if (route.status == "recording") FakeRouten.bisher(route).map { it.lat to it.lng } else route.line.map { it[0] to it[1] }
        val w = rang.firstOrNull { it.student == spurVon }
        onAnzeige(RouteAnzeige(linie, route.status == "recording", w?.path?.map { it[0] to it[1] }, w?.let { farbe(it.color) }))
    }
    DisposableEffect(Unit) { onDispose { onAnzeige(null) } }

    LazyColumn(contentPadding = PaddingValues(bottom = 24.dp)) {
        if (route == null) {
            item {
                Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(stringResource(R.string.route_intro_title), style = MaterialTheme.typography.headlineSmall)
                    Text(stringResource(R.string.route_intro_text), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    listOf(R.string.route_step_1, R.string.route_step_2, R.string.route_step_3).forEachIndexed { i, s ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(Modifier.size(28.dp).background(FARBE_ROUTE, CircleShape), contentAlignment = Alignment.Center) {
                                Text("${i + 1}", color = Color.White, fontWeight = FontWeight.Bold)
                            }
                            Spacer(Modifier.width(12.dp))
                            Text(stringResource(s), style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                    OutlinedTextField(name, { name = it }, label = { Text(stringResource(R.string.route_name)) },
                        placeholder = { Text(stringResource(R.string.route_name_placeholder)) }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    Button(
                        onClick = {
                            val a = modell.routeStarten(name)
                            if (a.ok) { gewaehlteId = a.text; neu = false; name = ""; onEinklappen(); onMelden(context.getString(R.string.route_recording_started)) }
                            else onMelden(a.fehler ?: "")
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = FARBE_ROUTE), modifier = Modifier.fillMaxWidth(),
                    ) {
                        Symbol(R.drawable.ic_play_arrow, null, Modifier.size(18.dp)); Spacer(Modifier.width(8.dp))
                        Text(stringResource(R.string.route_recording_start))
                    }
                    if (liste.isNotEmpty()) TextButton(onClick = { neu = false }) { Text(stringResource(R.string.cancel)) }
                }
            }
        } else {
            item { RouteKopf(modell, route, rang, sekunde, onMelden) }
            if (route.status == "ready" && lauf != null) {
                item {
                    Ueberschrift(if (lauf.offen) stringResource(R.string.route_rank_live) else stringResource(R.string.route_rank_title, route.runs.size))
                    Fussnote(stringResource(R.string.route_track_hint))
                }
                if (rang.isEmpty()) item { Fussnote(stringResource(R.string.route_rank_empty)) }
                itemsIndexed(rang, key = { _, w -> w.student }) { i, w ->
                    RangZeile(w, spurVon == w.student, i, rang.size) {
                        spurVon = if (spurVon == w.student) null else w.student
                        w.path.getOrNull(w.path.size / 2)?.let { onZeigen(it[0], it[1], 16.0); onEinklappen() }
                    }
                }
                item { Fussnote(stringResource(R.string.route_rank_note)) }
            }
            if (route.status == "ready") item {
                Row(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = { neu = true; spurVon = null }) {
                        Symbol(R.drawable.ic_add, null, Modifier.size(18.dp)); Spacer(Modifier.width(6.dp)); Text(stringResource(R.string.route_new))
                    }
                    OutlinedButton(onClick = { loeschenFrage = route }) { Text(stringResource(R.string.route_delete)) }
                }
            }
            val andere = liste.filter { it.id != route.id }
            if (andere.isNotEmpty()) {
                item { Ueberschrift(stringResource(R.string.route_history)) }
                itemsIndexed(andere, key = { _, r -> r.id }) { i, r ->
                    val sieger = modell.ergebnisse(r).firstOrNull { it.place == 1 }
                    ListItem(
                        colors = ohneGrund,
                        modifier = Modifier.segment(i, andere.size).clickable { gewaehlteId = r.id; spurVon = null; r.line.firstOrNull()?.let { onZeigen(it[0], it[1], 15.5) } },
                        leadingContent = { Symbol(R.drawable.ic_route, null, farbe = FARBE_ROUTE) },
                        headlineContent = { Text(r.name, fontWeight = FontWeight.SemiBold) },
                        supportingContent = {
                            Text(if (sieger != null) stringResource(R.string.route_history_winner, sieger.name, abweichung(sieger.deviation))
                            else stringResource(R.string.route_history_none))
                        },
                        trailingContent = { Text(meterText(r.length.toDouble()), style = MaterialTheme.typography.labelMedium) },
                    )
                }
            }
        }
    }

    loeschenFrage?.let { r ->
        AlertDialog(
            onDismissRequest = { loeschenFrage = null },
            title = { Text(stringResource(R.string.route_delete_title, r.name)) },
            text = { Text(stringResource(R.string.route_delete_text)) },
            confirmButton = { Button(onClick = { modell.routeLoeschen(r.id); loeschenFrage = null; gewaehlteId = null; spurVon = null }) { Text(stringResource(R.string.route_delete)) } },
            dismissButton = { TextButton(onClick = { loeschenFrage = null }) { Text(stringResource(R.string.cancel)) } },
        )
    }
}

/** Kopf je nach Zustand: Aufnahme läuft, Nachfahren läuft, bereit */
@Composable
private fun RouteKopf(modell: SchulModell, r: SchulRoute, rang: List<Wertung>, sekunde: Long, onMelden: (String) -> Unit) {
    @Suppress("UNUSED_EXPRESSION") sekunde // liest die Sekunde, damit Zeit und Meter der Aufnahme mitlaufen
    val context = LocalContext.current
    val lauf = r.runs.lastOrNull()
    Card(Modifier.fillMaxWidth().padding(16.dp), colors = CardDefaults.cardColors(containerColor = FARBE_ROUTE.copy(alpha = 0.1f))) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Symbol(R.drawable.ic_route, null, Modifier.size(24.dp), FARBE_ROUTE)
                Spacer(Modifier.width(10.dp))
                Text(r.name, style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
            }
            when {
                r.status == "recording" -> {
                    val spur = FakeRouten.bisher(r)
                    var m = 0.0
                    for (i in 1 until spur.size) m += abstand(spur[i - 1].lat, spur[i - 1].lng, spur[i].lat, spur[i].lng)
                    val s = ((System.currentTimeMillis() - r.startAt) / 1000).toInt()
                    Text(stringResource(R.string.route_recording_live, sek(s), meterText(m)), fontWeight = FontWeight.Bold, color = FARBE_ROUTE)
                    Text(stringResource(R.string.route_recording_hint), style = MaterialTheme.typography.bodyMedium)
                    Button(onClick = {
                        val a = modell.routeBeenden(r.id)
                        onMelden(if (a.ok) context.getString(R.string.route_recording_done) else a.fehler ?: "")
                    }, colors = ButtonDefaults.buttonColors(containerColor = FARBE_ROUTE), modifier = Modifier.fillMaxWidth()) {
                        Symbol(R.drawable.ic_stop, null, Modifier.size(18.dp)); Spacer(Modifier.width(8.dp))
                        Text(stringResource(R.string.route_recording_stop))
                    }
                }
                lauf != null && lauf.offen -> {
                    val fertig = rang.count { it.state == "finished" }
                    Text(stringResource(R.string.route_run_live, fertig, rang.size), fontWeight = FontWeight.Bold, color = FARBE_ROUTE)
                    androidx.compose.material3.LinearWavyProgressIndicator(progress = { if (rang.isEmpty()) 0f else fertig.toFloat() / rang.size }, modifier = Modifier.fillMaxWidth(), color = FARBE_ROUTE)
                    OutlinedButton(onClick = {
                        val a = modell.laufBeenden(r.id)
                        onMelden(if (a.ok) context.getString(R.string.route_run_done) else a.fehler ?: "")
                    }, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.route_run_stop)) }
                }
                else -> {
                    Text(listOf(meterText(r.length.toDouble()), stringResource(R.string.route_drop, r.drop), sek(r.seconds), r.teacher).joinToString(" · "),
                        style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    if (lauf == null) Text(stringResource(R.string.route_run_hint), style = MaterialTheme.typography.bodyMedium)
                    Button(onClick = {
                        val a = modell.laufStarten(r.id)
                        onMelden(if (a.ok) context.getString(R.string.route_run_started) else a.fehler ?: "")
                    }, colors = ButtonDefaults.buttonColors(containerColor = FARBE_ROUTE), modifier = Modifier.fillMaxWidth()) {
                        Symbol(R.drawable.ic_play_arrow, null, Modifier.size(18.dp)); Spacer(Modifier.width(8.dp))
                        Text(stringResource(if (lauf == null) R.string.route_run_start else R.string.route_run_again))
                    }
                }
            }
        }
    }
}

@Composable
fun RangZeile(w: Wertung, gewaehlt: Boolean, i: Int, n: Int, onClick: () -> Unit) {
    val platzFarbe = when (w.place) { 1 -> GOLD; 2 -> SILBER; 3 -> BRONZE; else -> null }
    ListItem(
        colors = ohneGrund,
        modifier = Modifier
            .segment(i, n, farbe = if (gewaehlt) farbe(w.color).copy(alpha = 0.14f) else MaterialTheme.colorScheme.surfaceContainerLowest)
            .clickable(enabled = w.path.size > 1, onClick = onClick),
        leadingContent = {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.width(28.dp), contentAlignment = Alignment.Center) {
                    if (platzFarbe != null) Box(Modifier.size(26.dp).background(platzFarbe, CircleShape), contentAlignment = Alignment.Center) {
                        Text("${w.place}", color = Color.White, fontWeight = FontWeight.Bold)
                    } else Text(w.place?.toString() ?: "–", color = MaterialTheme.colorScheme.onSurfaceVariant, fontWeight = FontWeight.Bold)
                }
                Spacer(Modifier.width(8.dp))
                KindKreis(w.name, farbe(w.color), 34.dp)
            }
        },
        headlineContent = { Text(w.name, fontWeight = FontWeight.SemiBold) },
        supportingContent = {
            when (w.state) {
                "finished" -> Text(stringResource(R.string.route_rank_sub, w.corridor, sek(w.seconds)))
                "riding" -> Column {
                    Text(stringResource(R.string.route_rank_riding, (w.progress * 100).toInt()))
                    Spacer(Modifier.height(4.dp))
                    androidx.compose.material3.LinearWavyProgressIndicator(progress = { w.progress.toFloat() }, modifier = Modifier.fillMaxWidth(), color = farbe(w.color))
                }
                else -> Text(stringResource(R.string.route_rank_waiting))
            }
        },
        trailingContent = {
            if (w.state == "finished") Text(abweichung(w.deviation), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold,
                color = if (w.place == 1) SkiFarben.ok else MaterialTheme.colorScheme.onSurface)
        },
    )
}
