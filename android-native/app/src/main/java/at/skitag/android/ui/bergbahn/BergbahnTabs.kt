package at.skitag.android.ui.bergbahn

import androidx.compose.ui.draw.dropShadow
import androidx.compose.material3.LocalContentColor
import androidx.compose.runtime.CompositionLocalProvider
import at.skitag.android.ui.Streifen
import at.skitag.android.ui.schattenTinte
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.ui.unit.sp
import androidx.compose.material3.HorizontalDivider
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.border
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.ui.draw.clip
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Surface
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
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import at.skitag.android.R
import at.skitag.android.data.Einsatz
import at.skitag.android.data.FakeEinsaetze
import at.skitag.android.data.LiftEingriff
import at.skitag.android.data.OpsStand
import at.skitag.android.data.Position
import at.skitag.android.data.SkiKarte
import at.skitag.android.data.Wetter
import at.skitag.android.data.abstand
import at.skitag.android.data.liftZustand
import at.skitag.android.data.meterText
import at.skitag.android.ui.SkiFarben
import at.skitag.android.ui.Symbol
import at.skitag.android.ui.segment
import kotlinx.coroutines.delay
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin

private const val ANGEBOT_S = 60
private val ORDNUNG = mapOf("new" to 0, "accepted" to 1, "onsite" to 2)
private val AUSGAENGE = mapOf("sos" to listOf("transport", "treated", "false"), "search" to listOf("found", "handedOver", "false"))
private val UHRZEIT = DateTimeFormatter.ofPattern("HH:mm")

private fun uhrzeit(uhr: at.skitag.android.data.Uhr, ms: Long) = Instant.ofEpochMilli(uhr.anzeige(ms)).atZone(ZoneId.systemDefault()).toLocalTime().format(UHRZEIT)

/** „gerade“ / „4 min“ / „1 h 05“ */
private fun seitText(context: Context, at: Long): String {
    val s = (System.currentTimeMillis() - at) / 1000
    if (s < 60) return context.getString(R.string.ops_just_now)
    val m = s / 60
    return if (m < 60) "$m min" else "${m / 60} h %02d".format(m % 60)
}

/** Himmelsrichtung von a nach b: N, NO, O, SO, S, SW, W, NW */
private fun richtung(lat1: Double, lng1: Double, lat2: Double, lng2: Double): String {
    val p1 = Math.toRadians(lat1); val p2 = Math.toRadians(lat2); val dl = Math.toRadians(lng2 - lng1)
    val b = (Math.toDegrees(atan2(sin(dl) * cos(p2), cos(p1) * sin(p2) - sin(p1) * cos(p2) * cos(dl))) + 360) % 360
    return listOf("N", "NO", "O", "SO", "S", "SW", "W", "NW")[((b + 22.5) / 45).toInt() % 8]
}

private fun ausgangText(o: String?) = when (o) {
    "transport" -> R.string.ops_outcome_transport
    "treated" -> R.string.ops_outcome_treated
    "false" -> R.string.ops_outcome_false
    "cancelled" -> R.string.ops_outcome_cancelled
    "found" -> R.string.ops_outcome_found
    "handedOver" -> R.string.ops_outcome_handed_over
    else -> R.string.ops_outcome_treated
}

/** Protokoll des Tages als CSV-Datei, Spalten wie im Browser (alarm-list.js) */
private fun protokollTeilen(c: android.content.Context, karte: SkiKarte, modell: BergbahnModell, alarme: List<Einsatz>) {
    fun zeit(ms: Long?) = ms?.let { uhrzeit(modell.uhr, it) } ?: ""
    fun feld(s: Any?) = "\"" + (s?.toString() ?: "").replace("\"", "\"\"") + "\""
    val zeilen = mutableListOf(listOf("ID", "Typ", "Quelle", "Chip", "Ort", "Lat", "Lng", "Eingang", "Angenommen", "Vor Ort", "Erledigt", "Mitarbeiter", "Ergebnis", "Reaktion (min)"))
    alarme.sortedBy { it.at }.forEach { a ->
        val ergebnis = if (a.outcome != null) c.getString(ausgangText(a.outcome)) else when (a.status) {
            "accepted" -> c.getString(R.string.ops_state_accepted); "onsite" -> c.getString(R.string.ops_state_onsite); else -> c.getString(R.string.ops_state_new)
        }
        zeilen += listOf(
            a.id, a.type, a.source, a.chip, karte.ortsName(a.lat, a.lng) ?: c.getString(R.string.ops_off_piste),
            String.format(java.util.Locale.ROOT, "%.5f", a.lat), String.format(java.util.Locale.ROOT, "%.5f", a.lng),
            zeit(a.at), zeit(a.acceptedAt), zeit(a.onsiteAt), zeit(a.doneAt), FakeEinsaetze.name(a.staff).takeIf { it != "–" } ?: "",
            ergebnis, a.onsiteAt?.let { ((it - a.at) / 60_000).toString() } ?: "",
        )
    }
    val tag = java.time.LocalDate.now().toString()
    val ordner = java.io.File(c.cacheDir, "teilen").apply { mkdirs() }
    val datei = java.io.File(ordner, "skitag-einsaetze-$tag.csv").apply { writeText("\uFEFF" + zeilen.joinToString("\r\n") { z -> z.joinToString(";") { feld(it) } }) }
    val uri = androidx.core.content.FileProvider.getUriForFile(c, "${c.packageName}.dateien", datei)
    c.startActivity(android.content.Intent.createChooser(android.content.Intent(android.content.Intent.ACTION_SEND).apply {
        type = "text/csv"; putExtra(android.content.Intent.EXTRA_STREAM, uri); addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }, null))
}

private fun ausgangHinweis(o: String) = when (o) {
    "transport" -> R.string.ops_outcome_transport_hint
    "treated" -> R.string.ops_outcome_treated_hint
    "found" -> R.string.ops_outcome_found_hint
    "handedOver" -> R.string.ops_outcome_handed_over_hint
    else -> R.string.ops_outcome_false_hint
}

/** Von mir aus: Entfernung, Richtung, Minuten (Skidoo/Ski ~20 km/h + 2 min Start) */
private data class VonMir(val meter: Double, val richtung: String, val minuten: Int)

private fun vonMir(modell: BergbahnModell, a: Einsatz): VonMir {
    val (la, ln) = modell.meinOrt()
    val d = abstand(la, ln, a.lat, a.lng)
    return VonMir(d, richtung(la, ln, a.lat, a.lng), ceil((120 + d / 5.5) / 60).toInt())
}

@Composable
private fun ortText(karte: SkiKarte, a: Einsatz): String {
    val name = remember(a.id) { karte.ortsName(a.lat, a.lng) }
    return name ?: stringResource(R.string.ops_off_piste)
}

/** Status in einem Satz: „Wartet auf Markus“, „Sandra unterwegs · noch ~2 min“ … */
@Composable
private fun statusZeile(modell: BergbahnModell, a: Einsatz): String {
    val context = LocalContext.current
    val name = FakeEinsaetze.name(a.staff)
    return when (a.status) {
        "new" -> if (a.staff != null) stringResource(R.string.ops_status_waiting, name) else stringResource(R.string.ops_status_nobody)
        "accepted" -> {
            val f = modell.helfer(a.staff ?: "").f
            if (f >= 1 && a.staff == modell.ichId) stringResource(R.string.ops_status_arrived_me)
            else stringResource(R.string.ops_status_enroute, name, ceil((1 - f) * (a.eta ?: 0.0) / 60).toInt().coerceAtLeast(0))
        }
        "onsite" -> if (System.currentTimeMillis() - (a.onsiteAt ?: 0) < 60_000) stringResource(R.string.ops_status_onsite_now, name)
        else stringResource(R.string.ops_status_onsite, name, seitText(context, a.onsiteAt ?: a.at))
        else -> stringResource(ausgangText(a.outcome))
    }
}

/** Wer trägt den Chip? Miet-Chips haben keinen Namen (DSGVO), nur Kind/Erwachsen und Mietstelle. */
@Composable
private fun personZeile(modell: BergbahnModell, a: Einsatz): String {
    if (a.type == "search") return stringResource(R.string.ops_person_search, a.name ?: a.chip, a.by ?: "–")
    val info = modell.chips.firstOrNull { it.id == a.chip }
        ?: return stringResource(if (a.source == "app") R.string.ops_person_app else R.string.ops_person_unknown)
    return stringResource(if (info.kind == "kid") R.string.ops_person_kid else R.string.ops_person_adult, info.rental, info.point, info.since)
}

private fun anrufen(context: Context, nummer: String) =
    context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:${nummer.replace(" ", "")}")))

@Composable
private fun Kennzahlen(vararg werte: Triple<Int, String, Color?>) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        werte.forEach { (n, titel, farbe) ->
            at.skitag.android.ui.StatKachel("$n", titel, Modifier.weight(1f), farbe = farbe)
        }
    }
}

private val ohneGrund @Composable get() = ListItemDefaults.colors(containerColor = Color.Transparent)

// --- Einsätze --------------------------------------------------------------------------------

@Composable
fun EinsaetzeTab(
    modell: BergbahnModell,
    karte: SkiKarte,
    alarme: List<Einsatz>,
    gewaehlt: String?,
    sekunde: Long,
    onWaehlen: (Einsatz?) -> Unit,
    onMelden: (String) -> Unit,
    onRoute: (Einsatz) -> Unit,
) {
    val context = LocalContext.current
    var abschluss by remember { mutableStateOf<String?>(null) }
    var uebernehmen by remember { mutableStateOf<Einsatz?>(null) }
    @Suppress("UNUSED_EXPRESSION") sekunde
    val offen = alarme.filter { it.offen }.sortedWith(
        compareByDescending<Einsatz> { it.staff == modell.ichId }.thenBy { ORDNUNG[it.status] ?: 9 }.thenByDescending { it.at },
    )
    val erledigt = alarme.filter { !it.offen }.sortedByDescending { it.doneAt ?: 0 }
    fun zahl(s: String) = offen.count { it.status == s }

    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
        item {
            Kennzahlen(
                Triple(zahl("new"), stringResource(R.string.ops_stat_new), if (zahl("new") > 0) FARBE_SOS else null),
                Triple(zahl("accepted"), stringResource(R.string.ops_stat_enroute), null),
                Triple(zahl("onsite"), stringResource(R.string.ops_stat_onsite), null),
                Triple(erledigt.count { it.outcome != "cancelled" }, stringResource(R.string.ops_stat_done), null),
            )
        }
        if (offen.isEmpty()) {
            item {
                Column(Modifier.fillMaxWidth().padding(32.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Box(Modifier.size(56.dp).background(SkiFarben.ok.copy(alpha = 0.15f), CircleShape), contentAlignment = Alignment.Center) {
                        Symbol(R.drawable.ic_shield, null, farbe = SkiFarben.ok)
                    }
                    Spacer(Modifier.height(12.dp))
                    Text(stringResource(R.string.ops_calm_title), style = MaterialTheme.typography.titleMedium)
                    Text(stringResource(R.string.ops_calm_text), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
        items(offen, key = { it.id }) { a ->
            EinsatzKarte(
                modell, karte, a, ausgewaehlt = a.id == gewaehlt, abschluss = abschluss == a.id,
                onKopf = { onWaehlen(if (a.id == gewaehlt) null else a) },
                onAnnehmen = { modell.annehmen(a); onMelden(context.getString(R.string.ops_accepted_toast)) },
                onWeitergeben = { modell.weitergeben(a); onMelden(context.getString(R.string.ops_passed_toast)) },
                onUebernehmen = { uebernehmen = a },
                onVorOrt = { modell.vorOrt(a); onMelden(context.getString(R.string.ops_onsite_toast)) },
                onAbschluss = { abschluss = if (it) a.id else null },
                onAusgang = { o ->
                    abschluss = null; modell.abschliessen(a, o); onWaehlen(null)
                    onMelden(context.getString(R.string.ops_done_toast, a.id))
                },
                onRoute = { onRoute(a) },
                onMelden = onMelden,
            )
        }
        if (erledigt.isNotEmpty()) {
            item { at.skitag.android.ui.AbschnittTitel(stringResource(R.string.ops_done_today)) }
            item {
                at.skitag.android.ui.Papier(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
                    erledigt.forEachIndexed { i, a ->
                        if (i > 0) HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                        val reagiert = a.onsiteAt?.let { ((it - a.at) / 60_000).toInt() }
                        Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(uhrzeit(modell.uhr, a.at), style = at.skitag.android.ui.anzeigeStil(20.sp))
                            Spacer(Modifier.width(14.dp))
                            Column(Modifier.weight(1f)) {
                                Text((if (a.type == "search") stringResource(R.string.ops_search) else "SOS") + " · " + ortText(karte, a),
                                    style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(listOfNotNull(FakeEinsaetze.name(a.staff).takeIf { it != "–" }, reagiert?.let { stringResource(R.string.ops_react, it) }).joinToString(" · "),
                                    style = MaterialTheme.typography.bodySmall, color = at.skitag.android.ui.tinte3, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            Spacer(Modifier.width(8.dp))
                            at.skitag.android.ui.StatusPille(stringResource(ausgangText(a.outcome)),
                                when (a.outcome) { "transport" -> FARBE_SOS; "cancelled", "false" -> SkiFarben.ink3; else -> SkiFarben.ok })
                        }
                    }
                }
            }
        }
        item {
            // Tagesprotokoll als CSV (wie alarm-list.js): öffnet in Excel/Numbers, geht übers Teilen-Menü
            OutlinedButton(
                onClick = { protokollTeilen(context, karte, modell, alarme); onMelden(context.getString(R.string.ops_exported)) },
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
            ) {
                at.skitag.android.ui.Symbol(R.drawable.ic_share, null, Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text(stringResource(R.string.ops_export))
            }
        }
        // Nur bei Test-Codes: mit echtem Code kommt alles vom Server
        if (modell.sitzung.istFake) item {
            Text(stringResource(R.string.ops_sample_data), style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(horizontal = 20.dp, vertical = 12.dp))
        }
    }

    uebernehmen?.let { a ->
        AlertDialog(
            onDismissRequest = { uebernehmen = null },
            title = { Text(stringResource(R.string.ops_take_over_title)) },
            text = { Text(stringResource(R.string.ops_take_over_text, FakeEinsaetze.name(a.staff))) },
            confirmButton = {
                Button(
                    onClick = { uebernehmen = null; modell.annehmen(a); onMelden(context.getString(R.string.ops_accepted_toast)) },
                    colors = ButtonDefaults.buttonColors(containerColor = FARBE_SOS),
                ) { Text(stringResource(R.string.ops_take_over)) }
            },
            dismissButton = { TextButton(onClick = { uebernehmen = null }) { Text(stringResource(R.string.cancel)) } },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun EinsatzKarte(
    modell: BergbahnModell,
    karte: SkiKarte,
    a: Einsatz,
    ausgewaehlt: Boolean,
    abschluss: Boolean,
    onKopf: () -> Unit,
    onAnnehmen: () -> Unit,
    onWeitergeben: () -> Unit,
    onUebernehmen: () -> Unit,
    onVorOrt: () -> Unit,
    onAbschluss: (Boolean) -> Unit,
    onAusgang: (String) -> Unit,
    onRoute: () -> Unit,
    onMelden: (String) -> Unit,
) {
    val context = LocalContext.current
    val meiner = a.staff == modell.ichId
    val farbe = if (a.type == "search") FARBE_SUCHE else FARBE_SOS
    // vor Ort = grüner Streifen und schwarzes Feld, sonst Farbe des Einsatzes (.ops-card.is-onsite)
    val vorOrt = a.status == "onsite"
    val streifen = if (vorOrt) SkiFarben.ok else farbe
    val kartenForm = androidx.compose.foundation.shape.RoundedCornerShape(24.dp)
    at.skitag.android.ui.Papier(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp)
            .let { if (ausgewaehlt || (meiner && a.status == "new")) it.border(2.dp, farbe, kartenForm) else it },
        form = kartenForm,
    ) {
      Row(Modifier.height(IntrinsicSize.Min)) {
       Streifen(streifen)
       Column(Modifier.weight(1f)) {
        Row(Modifier.clickable(onClick = onKopf).padding(start = 14.dp, end = 16.dp, top = 16.dp, bottom = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            val feld = androidx.compose.foundation.shape.RoundedCornerShape(16.dp)
            Box(
                Modifier.size(52.dp).then(if (vorOrt) Modifier else Modifier.schattenTinte(feld))
                    .background(if (vorOrt) MaterialTheme.colorScheme.primary else farbe, feld),
                contentAlignment = Alignment.Center,
            ) {
                Symbol(if (a.type == "search") R.drawable.ic_search else R.drawable.ic_e911_emergency, null, Modifier.size(26.dp),
                    if (vorOrt) MaterialTheme.colorScheme.onPrimary else Color.White)
            }
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(if (a.type == "search") stringResource(R.string.ops_search).uppercase() else "SOS", fontWeight = FontWeight.Black, color = farbe,
                        style = MaterialTheme.typography.labelLarge, letterSpacing = 1.2.sp)
                    Text("  ${a.id}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    if (meiner) {
                        Spacer(Modifier.width(8.dp))
                        Text(stringResource(R.string.ops_mine), style = MaterialTheme.typography.labelSmall, color = Color.White,
                            modifier = Modifier.background(SkiFarben.sky, CircleShape).padding(horizontal = 8.dp, vertical = 2.dp))
                    }
                }
                Text(
                    if (a.type == "search") "${a.name} · ${ortText(karte, a)}" else ortText(karte, a),
                    style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.ExtraBold, maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
                Text(statusZeile(modell, a), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Text(seitText(context, a.at), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = at.skitag.android.ui.tinte2)
            Symbol(R.drawable.ic_chevron_right, null, Modifier.size(20.dp), at.skitag.android.ui.tinte3)
        }
        if (a.status == "accepted") {
            // Fortschritt wie .ops-card-bar: dünner Balken auf Eis
            val anteil = modell.helfer(a.staff ?: "").f.toFloat().coerceIn(0f, 1f)
            Box(Modifier.fillMaxWidth().padding(start = 14.dp, end = 16.dp, bottom = 14.dp).height(6.dp)
                .background(at.skitag.android.ui.eis, CircleShape)) {
                Box(Modifier.fillMaxWidth(anteil).height(6.dp).background(farbe, CircleShape))
            }
        }
        AnimatedVisibility(ausgewaehlt) {
            Column(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 16.dp)) {
                Ablauf(a, modell.uhr)
                Spacer(Modifier.height(12.dp))
                Text(personZeile(modell, a), style = MaterialTheme.typography.bodyMedium)
                Spacer(Modifier.height(12.dp))
                // Aktionen: was als Nächstes zu tun ist
                when {
                    abschluss -> {
                        Text(stringResource(R.string.ops_finish_q), style = MaterialTheme.typography.titleSmall)
                        AUSGAENGE[a.type].orEmpty().forEach { o ->
                            ListItem(
                                colors = ohneGrund,
                                modifier = Modifier.clickable { onAusgang(o) },
                                headlineContent = { Text(stringResource(ausgangText(o)), fontWeight = FontWeight.SemiBold) },
                                supportingContent = { Text(stringResource(ausgangHinweis(o))) },
                                leadingContent = { Symbol(R.drawable.ic_check, null) },
                            )
                        }
                        TextButton(onClick = { onAbschluss(false) }) { Text(stringResource(R.string.cancel)) }
                    }
                    meiner && a.status == "new" -> {
                        Button(onClick = onAnnehmen, Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = FARBE_SOS)) {
                            Symbol(R.drawable.ic_check, null); Spacer(Modifier.width(8.dp)); Text(stringResource(R.string.ops_accept))
                        }
                        OutlinedButton(onClick = onWeitergeben, Modifier.fillMaxWidth()) {
                            Symbol(R.drawable.ic_arrow_forward, null); Spacer(Modifier.width(8.dp)); Text(stringResource(R.string.ops_pass))
                        }
                    }
                    meiner && a.status == "accepted" -> Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = onVorOrt, Modifier.weight(1f), colors = ButtonDefaults.buttonColors(containerColor = FARBE_SOS)) {
                            Symbol(R.drawable.ic_flag, null); Spacer(Modifier.width(8.dp)); Text(stringResource(R.string.ops_onsite))
                        }
                        OutlinedButton(onClick = onRoute) {
                            Symbol(R.drawable.ic_route, null); Spacer(Modifier.width(6.dp)); Text(stringResource(R.string.ops_show_route))
                        }
                    }
                    meiner && a.status == "onsite" -> Button(onClick = { onAbschluss(true) }, Modifier.fillMaxWidth()) {
                        Symbol(R.drawable.ic_check, null); Spacer(Modifier.width(8.dp)); Text(stringResource(R.string.ops_finish))
                    }
                    a.status == "new" -> Button(onClick = onUebernehmen, Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = FARBE_SOS)) {
                        Symbol(R.drawable.ic_check, null); Spacer(Modifier.width(8.dp)); Text(stringResource(R.string.ops_take_over))
                    }
                }
                Spacer(Modifier.height(8.dp))
                // Fakten
                val ort = remember(a.id) { karte.ortBei(a.lat, a.lng) }
                val vm = vonMir(modell, a)
                Fakt(R.drawable.ic_my_location, stringResource(R.string.ops_fact_where), ortText(karte, a))
                Fakt(R.drawable.ic_landscape, stringResource(R.string.ops_fact_ele), ort?.let { "${it.hoehe} m" } ?: "–")
                Fakt(R.drawable.ic_route, stringResource(R.string.ops_fact_from_me),
                    if (vm.meter < 50) stringResource(R.string.ops_here) else "${meterText(vm.meter)} ${vm.richtung} · ~${vm.minuten} min")
                Fakt(R.drawable.ic_battery_5_bar, stringResource(R.string.ops_fact_battery), a.battery?.let { "$it %" } ?: "–")
                Fakt(R.drawable.ic_vibration, stringResource(R.string.ops_fact_chip),
                    listOfNotNull(a.chip, modell.chips.firstOrNull { it.id == a.chip }?.rental).joinToString(" · "))
                Fakt(R.drawable.ic_e911_emergency, stringResource(R.string.ops_fact_source), stringResource(
                    when (a.source) { "app" -> R.string.ops_source_app; "school" -> R.string.ops_source_school; else -> R.string.ops_source_chip },
                ))
                // Werkzeuge
                val koordinaten = "%.5f, %.5f".format(java.util.Locale.ROOT, a.lat, a.lng)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    AssistChip(onClick = { onMelden(context.getString(R.string.ops_signal_toast, a.chip)) },
                        label = { Text(stringResource(R.string.ops_signal)) }, leadingIcon = { Symbol(R.drawable.ic_vibration, null) })
                    AssistChip(onClick = { anrufen(context, "140") },
                        label = { Text(stringResource(R.string.ops_call140), color = FARBE_SOS) }, leadingIcon = { Symbol(R.drawable.ic_call, null, farbe = FARBE_SOS) })
                    AssistChip(
                        onClick = {
                            context.getSystemService(ClipboardManager::class.java)?.setPrimaryClip(ClipData.newPlainText("Ort", koordinaten))
                            onMelden(context.getString(R.string.ops_copied))
                        },
                        label = { Text(koordinaten) }, leadingIcon = { Symbol(R.drawable.ic_content_copy, null) },
                    )
                }
                Verlauf(a, modell.uhr)
            }
        }
       }
      }
    }
}

/** Eingang → Angenommen → Vor Ort → Erledigt */
@Composable
private fun Ablauf(a: Einsatz, uhr: at.skitag.android.data.Uhr) {
    val schritte = listOf(
        R.string.ops_step_created to a.at, R.string.ops_step_accepted to a.acceptedAt,
        R.string.ops_step_onsite to a.onsiteAt, R.string.ops_step_done to a.doneAt,
    )
    val jetzt = schritte.indexOfFirst { it.second == null }
    Row(Modifier.fillMaxWidth()) {
        schritte.forEachIndexed { i, (titel, zeit) ->
            Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                val farbe = when { zeit != null -> SkiFarben.ok; i == jetzt -> FARBE_SOS; else -> MaterialTheme.colorScheme.outlineVariant }
                Box(Modifier.size(12.dp).background(farbe, CircleShape))
                Text(stringResource(titel), style = MaterialTheme.typography.labelMedium, fontWeight = if (i == jetzt) FontWeight.Bold else null)
                Text(zeit?.let { uhrzeit(uhr, it) } ?: "–", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun Fakt(symbol: Int, titel: String, wert: String) {
    Row(Modifier.fillMaxWidth().padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
        Symbol(symbol, null, Modifier.size(18.dp), MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.width(10.dp))
        Text(titel, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.width(110.dp))
        Text(wert, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
    }
}

@Composable
private fun Verlauf(a: Einsatz, uhr: at.skitag.android.data.Uhr) {
    var offen by remember { mutableStateOf(false) }
    TextButton(onClick = { offen = !offen }) { Text(stringResource(R.string.ops_log_title)) }
    if (offen) {
        a.log.reversed().forEach { e ->
            val text = when (e.key) {
                "created" -> stringResource(R.string.ops_log_created)
                "offered" -> stringResource(R.string.ops_log_offered, e.name ?: "–")
                "accepted" -> stringResource(R.string.ops_log_accepted, e.name ?: "–")
                "passed" -> stringResource(R.string.ops_log_passed, e.name ?: "–")
                "timeout" -> stringResource(R.string.ops_log_timeout, e.name ?: "–")
                "onsite" -> stringResource(R.string.ops_log_onsite, e.name ?: "–")
                "note" -> e.text ?: ""
                else -> stringResource(R.string.ops_log_done, stringResource(ausgangText(e.outcome)))
            }
            Row(Modifier.padding(vertical = 2.dp)) {
                Text(uhrzeit(uhr, e.at), style = MaterialTheme.typography.bodySmall, modifier = Modifier.width(52.dp),
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(text, style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}

// --- Team ----------------------------------------------------------------------------------

@Composable
fun TeamTab(
    modell: BergbahnModell,
    stand: OpsStand,
    sekunde: Long,
    onZeigen: (Double, Double) -> Unit,
    onEinsatz: (String) -> Unit,
    onMelden: (String) -> Unit,
) {
    val context = LocalContext.current
    @Suppress("UNUSED_EXPRESSION") sekunde
    fun zustand(id: String): Pair<String, Einsatz?> {
        val a = stand.alarme.firstOrNull { it.staff == id && it.offen && it.status != "new" }
        return when {
            a != null -> "busy" to a
            id in stand.pause -> "break" to null
            else -> "free" to null
        }
    }
    fun farbe(k: String) = when (k) { "busy" -> FARBE_SOS; "break" -> SkiFarben.ink3; else -> SkiFarben.ok }
    fun titel(k: String) = when (k) { "busy" -> R.string.ops_team_busy; "break" -> R.string.ops_team_break; else -> R.string.ops_team_free }

    val ich = modell.ich
    val (meinZustand, _) = zustand(modell.ichId)
    val zustaende = modell.team.map { zustand(it.id).first }
    val (la, ln) = modell.meinOrt()

    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
        item {
            at.skitag.android.ui.Papier(Modifier.fillMaxWidth().padding(16.dp)) {
                Column(Modifier.padding(18.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        RingAvatar((ich?.name ?: "?").take(1), SkiFarben.sky, farbe(meinZustand), 56.dp)
                        Spacer(Modifier.width(14.dp))
                        Column(Modifier.weight(1f)) {
                            Text("${ich?.name} · ${stringResource(R.string.ops_me)}", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.ExtraBold)
                            Text("${ich?.role} · ${ich?.station}", style = MaterialTheme.typography.bodyMedium, color = at.skitag.android.ui.tinte3, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        at.skitag.android.ui.StatusPille(stringResource(titel(meinZustand)), farbe(meinZustand))
                    }
                    Spacer(Modifier.height(14.dp))
                    val pause = modell.ichId in stand.pause
                    at.skitag.android.ui.Schiene(
                        stringResource(R.string.ops_duty_free) to R.drawable.ic_shield, stringResource(R.string.ops_duty_break) to R.drawable.ic_pause,
                        linksAn = !pause,
                        onWahl = { dienst ->
                            val p = !dienst
                            if (pause != p) {
                                modell.pause(p)
                                onMelden(context.getString(if (p) R.string.ops_duty_break_toast else R.string.ops_duty_free_toast))
                            }
                        },
                        aktiv = meinZustand != "busy",
                    )
                    Spacer(Modifier.height(12.dp))
                    Text(
                        stringResource(when { meinZustand == "busy" -> R.string.ops_team_hint_busy; modell.ichId in stand.pause -> R.string.ops_team_hint_break; else -> R.string.ops_team_hint_free }),
                        style = MaterialTheme.typography.bodyMedium, color = at.skitag.android.ui.tinte3,
                    )
                }
            }
        }
        item {
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                at.skitag.android.ui.StatKachel("${zustaende.count { it == "free" }}", stringResource(R.string.ops_team_free), Modifier.weight(1f), punkt = SkiFarben.ok)
                at.skitag.android.ui.StatKachel("${zustaende.count { it == "busy" }}", stringResource(R.string.ops_team_busy), Modifier.weight(1f), punkt = FARBE_SOS)
                at.skitag.android.ui.StatKachel("${zustaende.count { it == "break" }}", stringResource(R.string.ops_team_break), Modifier.weight(1f), punkt = SkiFarben.ink3.copy(alpha = 0.5f))
            }
        }
        val andere = modell.team.filter { it.id != modell.ichId }
            .map { m -> val h = modell.helfer(m.id); Triple(m, h, abstand(la, ln, h.lat, h.lng)) }
            .sortedBy { it.third }
        item { Spacer(Modifier.height(12.dp)) }
        item {
            at.skitag.android.ui.Papier(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
                andere.forEachIndexed { i, (m, h, d) ->
                    if (i > 0) HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                    val (k, a) = zustand(m.id)
                    Row(
                        Modifier.fillMaxWidth().clickable { if (a != null) onEinsatz(a.id) else onZeigen(h.lat, h.lng) }
                            .padding(start = 14.dp, end = 10.dp, top = 12.dp, bottom = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        RingAvatar(m.name.take(1), MaterialTheme.colorScheme.primary, farbe(k), 52.dp)
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(m.name, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.ExtraBold)
                            Text(
                                if (a != null) "${a.id} · ${stringResource(if (a.status == "onsite") R.string.ops_state_onsite else R.string.ops_state_accepted)} · ${meterText(d)}"
                                else "${m.role} · ${m.station} · ${meterText(d)}",
                                style = MaterialTheme.typography.bodyMedium, color = at.skitag.android.ui.tinte3, maxLines = 1, overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Spacer(Modifier.width(8.dp))
                        at.skitag.android.ui.StatusPille(stringResource(titel(k)), farbe(k))
                        Spacer(Modifier.width(8.dp))
                        Box(
                            Modifier.size(48.dp).clip(CircleShape).background(at.skitag.android.ui.eis).clickable { anrufen(context, m.phone) },
                            contentAlignment = Alignment.Center,
                        ) { Symbol(R.drawable.ic_call, stringResource(R.string.ops_team_call, m.name), Modifier.size(22.dp)) }
                    }
                }
            }
        }
    }
}

/** Avatar mit farbigem Ring (grün frei, rot im Einsatz, grau Pause) wie .team-avatar */
@Composable
private fun RingAvatar(buchstabe: String, grund: Color, ring: Color, groesse: androidx.compose.ui.unit.Dp) {
    Box(Modifier.size(groesse).border(3.dp, ring, CircleShape).padding(5.dp).clip(CircleShape).background(grund), contentAlignment = Alignment.Center) {
        Text(buchstabe.uppercase(), color = if (grund == MaterialTheme.colorScheme.primary) MaterialTheme.colorScheme.onPrimary else Color.White,
            style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Black)
    }
}

// --- Lifte ---------------------------------------------------------------------------------

private val TYP_REIHE = listOf("cable_car", "gondola", "mixed_lift", "chair_lift", "t-bar", "j-bar", "platter", "rope_tow", "magic_carpet")

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun LifteTab(modell: BergbahnModell, karte: SkiKarte, stand: OpsStand, wetter: Wetter?, onMelden: (String) -> Unit) {
    val context = LocalContext.current
    val datei by modell.liftDatei.collectAsState()
    var suche by remember { mutableStateOf("") }
    var frage by remember { mutableStateOf<String?>(null) }
    val jetzt = modell.uhr.zeit()
    val lifte = remember(karte) {
        karte.liftListe.sortedWith(compareBy({ TYP_REIHE.indexOf(it.lift.type).let { i -> if (i < 0) 99 else i } }, { it.lift.name }))
    }
    val zustaende = lifte.map { liftZustand(datei, stand.lifte, it.lift.name, jetzt) }
    val gefiltert = lifte.zip(zustaende).filter { suche.isBlank() || it.first.lift.name.contains(suche.trim(), ignoreCase = true) }

    fun setzen(name: String, modus: String, grund: String? = null) {
        frage = null
        modell.lift(name, if (modus == "open") null else LiftEingriff(modus, grund ?: "wind"))
        onMelden(context.getString(when (modus) { "open" -> R.string.ops_lifts_toast_open; "hold" -> R.string.ops_lifts_toast_hold; else -> R.string.ops_lifts_toast_closed }, name))
    }

    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
        if (wetter != null) {
            item {
                val warn = wetter.boeen >= 50
                Surface(Modifier.fillMaxWidth().padding(16.dp), shape = MaterialTheme.shapes.large,
                    color = if (warn) SkiFarben.sun.copy(alpha = 0.15f) else MaterialTheme.colorScheme.surfaceContainer) {
                    Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Symbol(R.drawable.ic_air, null, farbe = if (warn) SkiFarben.sunDeep else MaterialTheme.colorScheme.onSurface)
                        Spacer(Modifier.width(12.dp))
                        Column {
                            Text(stringResource(R.string.ops_wind_line, wetter.wind, wetter.boeen, wetter.windRichtung), fontWeight = FontWeight.SemiBold)
                            Text(stringResource(if (warn) R.string.ops_wind_warn else R.string.ops_wind_ok), style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
        }
        item {
            Kennzahlen(
                Triple(zustaende.count { it.laeuft }, stringResource(R.string.ops_lifts_running), SkiFarben.ok),
                Triple(zustaende.count { it.state == "hold" }, stringResource(R.string.ops_lifts_hold), if (zustaende.any { it.state == "hold" }) SkiFarben.sun else null),
                Triple(zustaende.count { it.state == "closed" }, stringResource(R.string.ops_lifts_closed), null),
            )
            Text(stringResource(R.string.ops_lifts_hint), style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(horizontal = 20.dp))
            at.skitag.android.ui.SuchFeld(suche, { suche = it }, stringResource(R.string.ops_lifts_filter), Modifier.fillMaxWidth().padding(16.dp))
        }
        gefiltert.groupBy { it.first.gebiet }.toSortedMap().forEach { (gebiet, zeilen) ->
            item(key = "g$gebiet") { at.skitag.android.ui.BlockTitel(karte.daten.areas.getOrNull(gebiet) ?: "") }
            itemsIndexed(zeilen, key = { _, t -> "${t.first.gebiet}:${t.first.lift.name}" }) { i, (eintrag, z) ->
                val name = eintrag.lift.name
                val modus = when (z.state) { "hold" -> "hold"; "closed" -> "closed"; else -> "open" }
                val zeile = when (z.state) {
                    "hold" -> stringResource(grundText(z.reason))
                    "closed" -> stringResource(R.string.lifts_state_closed) + (z.reason?.let { " · " + stringResource(grundText(it)) } ?: "")
                    "later" -> "${stringResource(R.string.ops_lifts_not_yet)} · ${z.open}–${z.close}"
                    "done" -> "${stringResource(R.string.lifts_state_done)} · ${z.open}–${z.close}"
                    else -> "${stringResource(R.string.lifts_state_open)} · ${z.open}–${z.close}"
                } + if (z.vonBergbahn) " · " + stringResource(R.string.ops_lifts_by_you) else ""
                Column(Modifier.segment(i, zeilen.size).padding(horizontal = 14.dp, vertical = 12.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(44.dp).background(at.skitag.android.ui.eis, androidx.compose.foundation.shape.RoundedCornerShape(14.dp)), contentAlignment = Alignment.Center) {
                            Symbol(liftSymbol(eintrag.lift.type), null, Modifier.size(22.dp),
                                when (modus) { "hold" -> SkiFarben.sun; "closed" -> at.skitag.android.ui.tinte3; else -> if (z.laeuft) SkiFarben.ok else at.skitag.android.ui.tinte3 })
                        }
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(name, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.ExtraBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(zeile, style = MaterialTheme.typography.bodySmall, color = at.skitag.android.ui.tinte3, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        Spacer(Modifier.width(8.dp))
                        val modi = listOf("open", "hold", "closed")
                        LiftSchalter(
                            listOf(stringResource(R.string.ops_lifts_set_open), stringResource(R.string.ops_lifts_set_hold), stringResource(R.string.ops_lifts_set_closed)),
                            listOf(SkiFarben.ok, SkiFarben.sun, MaterialTheme.colorScheme.primary),
                            modi.indexOf(modus),
                        ) { i ->
                            val m = modi[i]
                            if (m == "closed" && modus != "closed") frage = name else if (m != modus) setzen(name, m)
                        }
                    }
                    if (frage == name) {
                        Text(stringResource(R.string.ops_lifts_why), style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 8.dp))
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf("wind", "snow", "revision").forEach { g ->
                                FilledTonalButton(onClick = { setzen(name, "closed", g) }) { Text(stringResource(grundText(g))) }
                            }
                        }
                        TextButton(onClick = { frage = null }) { Text(stringResource(R.string.cancel)) }
                    }
                }
            }
        }
    }
}

/** Symbol zur Lift-Art wie liftIcon() in icons.js */
private fun liftSymbol(typ: String?) = when (typ) {
    "gondola", "cable_car", "mixed_lift" -> R.drawable.ic_js_gondola
    "t-bar", "j-bar", "platter", "rope_tow" -> R.drawable.ic_js_tbar
    "magic_carpet" -> R.drawable.ic_js_carpet
    else -> R.drawable.ic_js_chair
}

/** Kleine Dreier-Schiene „Läuft | Stopp | Zu“ (.lift-seg) */
@Composable
private fun LiftSchalter(texte: List<String>, farben: List<Color>, gewaehlt: Int, onWahl: (Int) -> Unit) {
    val aussen = androidx.compose.foundation.shape.RoundedCornerShape(14.dp)
    val innen = androidx.compose.foundation.shape.RoundedCornerShape(11.dp)
    Row(Modifier.clip(aussen).background(at.skitag.android.ui.eis).padding(3.dp)) {
        texte.forEachIndexed { i, t ->
            val an = i == gewaehlt
            Box(
                Modifier.height(40.dp).clip(innen).background(if (an) farben[i] else Color.Transparent).clickable { onWahl(i) }.padding(horizontal = 10.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(t, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, maxLines = 1,
                    color = if (an) (if (farben[i] == MaterialTheme.colorScheme.primary) MaterialTheme.colorScheme.onPrimary else Color.White) else at.skitag.android.ui.tinte2)
            }
        }
    }
}

private fun grundText(g: String?) = when (g) {
    "snow" -> R.string.lifts_reason_snow
    "revision" -> R.string.lifts_reason_revision
    else -> R.string.lifts_reason_wind
}


// --- Chips ---------------------------------------------------------------------------------

@Composable
fun ChipsTab(
    modell: BergbahnModell,
    karte: SkiKarte,
    flotte: Map<String, Position>,
    gewaehlt: String?,
    onWaehlen: (String?) -> Unit,
    onZeigen: (Position) -> Unit,
    onMelden: (String) -> Unit,
) {
    val context = LocalContext.current
    var suche by remember { mutableStateOf("") }
    var sucheFragen by remember { mutableStateOf<String?>(null) }
    val q = suche.trim().lowercase().removePrefix("chip-").removePrefix("chip")
    val gezeigt = modell.chips.filter { q.isEmpty() || it.id.lowercase().contains(q) || it.rental.lowercase().contains(q) }

    fun woText(p: Position?): String {
        if (p == null) return context.getString(R.string.ops_chips_no_signal)
        val ort = karte.chipOrt(p) ?: context.getString(R.string.ops_off_piste)
        if (p.kind == "lift") return context.getString(R.string.ops_chips_on_lift, ort)
        return if (p.speed > 1) "$ort · ${(p.speed * 3.6).roundToInt()} km/h" else "$ort · ${context.getString(R.string.day_standing)}"
    }

    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
        item {
            Kennzahlen(
                Triple(flotte.size, stringResource(R.string.ops_chips_on_mountain), null),
                Triple(modell.chips.count { it.kind == "kid" }, stringResource(R.string.ops_chips_kids), Color(0xFF8A5CF6)),
                Triple(flotte.values.count { it.battery < 20 }, stringResource(R.string.ops_chips_low), FARBE_SUCHE),
            )
            at.skitag.android.ui.SuchFeld(suche, { suche = it }, stringResource(R.string.ops_chips_filter), Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp))
        }
        val c = modell.chips.firstOrNull { it.id == gewaehlt }
        if (c != null) {
            item(key = "detail") {
                val p = flotte[c.id]
                Card(Modifier.fillMaxWidth().padding(16.dp), shape = MaterialTheme.shapes.extraLarge,
                    colors = CardDefaults.cardColors(containerColor = SkiFarben.sky.copy(alpha = 0.08f))) {
                    Column(Modifier.padding(16.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(c.id, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                            IconButton(onClick = { onWaehlen(null) }) { Symbol(R.drawable.ic_close, stringResource(R.string.cancel)) }
                        }
                        Text("${stringResource(if (c.kind == "kid") R.string.ops_kind_kid else R.string.ops_kind_adult)} · ${c.rental} · ${c.point}, ${c.since}",
                            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Spacer(Modifier.height(8.dp))
                        Fakt(R.drawable.ic_my_location, stringResource(R.string.ops_fact_where), woText(p))
                        Fakt(R.drawable.ic_landscape, stringResource(R.string.ops_fact_ele), p?.let { "${it.alt} m" } ?: "–")
                        Fakt(R.drawable.ic_battery_5_bar, stringResource(R.string.ops_fact_battery), p?.let { "${it.battery} %" } ?: "–")
                        Spacer(Modifier.height(8.dp))
                        @OptIn(ExperimentalLayoutApi::class)
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilledTonalButton(onClick = { p?.let(onZeigen) }, enabled = p != null) {
                                Symbol(R.drawable.ic_map, null); Spacer(Modifier.width(6.dp)); Text(stringResource(R.string.ops_chips_show))
                            }
                            OutlinedButton(onClick = { onMelden(context.getString(R.string.ops_signal_toast, c.id)) }) {
                                Symbol(R.drawable.ic_vibration, null); Spacer(Modifier.width(6.dp)); Text(stringResource(R.string.ops_signal))
                            }
                            OutlinedButton(onClick = { sucheFragen = c.id }, enabled = p != null) {
                                Symbol(R.drawable.ic_search, null, farbe = FARBE_SUCHE); Spacer(Modifier.width(6.dp))
                                Text(stringResource(R.string.ops_chips_search), color = FARBE_SUCHE)
                            }
                        }
                        Text(stringResource(R.string.ops_chips_privacy), style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 8.dp))
                    }
                }
            }
        }
        if (gezeigt.isEmpty()) item { Text(stringResource(R.string.ops_chips_none), Modifier.padding(20.dp)) }
        itemsIndexed(gezeigt, key = { _, c -> c.id }) { i, chip ->
            val p = flotte[chip.id]
            at.skitag.android.ui.SegZeile(
                i, gezeigt.size,
                farbe = if (chip.id == gewaehlt) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surfaceContainerLowest,
                onClick = { onWaehlen(chip.id); p?.let(onZeigen) },
                headlineContent = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(chip.id, fontWeight = FontWeight.SemiBold)
                        Spacer(Modifier.width(8.dp))
                        Text(stringResource(if (chip.kind == "kid") R.string.ops_kind_kid else R.string.ops_kind_adult),
                            style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                },
                supportingContent = { Text(woText(p), maxLines = 1, overflow = TextOverflow.Ellipsis) },
                leadingContent = {
                    Box(Modifier.size(12.dp).background(if (chip.kind == "kid") Color(0xFF8A5CF6) else Color(0xFF2F6DFF), CircleShape))
                },
                trailingContent = {
                    Text(p?.let { "${it.battery} %" } ?: "–", color = if ((p?.battery ?: 100) < 20) FARBE_SUCHE else MaterialTheme.colorScheme.onSurfaceVariant)
                },
            )
        }
    }

    sucheFragen?.let { id ->
        AlertDialog(
            onDismissRequest = { sucheFragen = null },
            icon = { Symbol(R.drawable.ic_search, null, farbe = FARBE_SUCHE) },
            title = { Text(stringResource(R.string.ops_chips_search_title)) },
            text = { Text(stringResource(R.string.ops_chips_search_text)) },
            confirmButton = {
                Button(
                    onClick = { sucheFragen = null; modell.sucheStarten(id); onMelden(context.getString(R.string.ops_chips_search_toast)) },
                    colors = ButtonDefaults.buttonColors(containerColor = FARBE_SUCHE),
                ) { Text(stringResource(R.string.ops_chips_search)) }
            },
            dismissButton = { TextButton(onClick = { sucheFragen = null }) { Text(stringResource(R.string.cancel)) } },
        )
    }
}

// --- Vollbild: neuer Alarm für mich ---------------------------------------------------------

/**
 * Notruf für mich: Vollbild mit Vibration und 60-Sekunden-Countdown.
 * Ohne Antwort geht der Alarm automatisch an den nächsten freien Kollegen (macht der Server).
 */
@Composable
fun EingehenderAlarm(
    a: Einsatz,
    modell: BergbahnModell,
    karte: SkiKarte,
    sekunde: Long,
    onAnnehmen: () -> Unit,
    onWeitergeben: () -> Unit,
) {
    val context = LocalContext.current
    val suche = a.type == "search"
    val grund = if (suche) FARBE_SUCHE else FARBE_SOS
    @Suppress("UNUSED_EXPRESSION") sekunde
    val rest = (ANGEBOT_S - (System.currentTimeMillis() - a.offeredAt) / 1000.0).coerceIn(0.0, ANGEBOT_S.toDouble())

    // Vibration: zweimal kurz, alle 1,5 s, solange das Vollbild offen ist
    val vibrator = remember {
        if (Build.VERSION.SDK_INT >= 31) context.getSystemService(VibratorManager::class.java)?.defaultVibrator
        else @Suppress("DEPRECATION") context.getSystemService(Vibrator::class.java)
    }
    LaunchedEffect(a.id, a.offeredAt) {
        while (true) {
            vibrator?.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 300, 120, 300), -1))
            delay(1500)
        }
    }
    DisposableEffect(a.id) { onDispose { vibrator?.cancel() } }

    Dialog(
        onDismissRequest = {},
        properties = DialogProperties(usePlatformDefaultWidth = false, dismissOnBackPress = false, dismissOnClickOutside = false, decorFitsSystemWindows = false),
    ) {
        // wie .ops-incoming: rot getönter Grund, darauf eine schwarze Karte mit rotem Rand
        Box(Modifier.fillMaxSize().background(grund.copy(alpha = 0.62f)), contentAlignment = Alignment.Center) {
            val form = androidx.compose.foundation.shape.RoundedCornerShape(40.dp)
            Column(
                Modifier.statusBarsPadding().navigationBarsPadding().padding(14.dp).fillMaxWidth()
                    .border(4.dp, grund, form).clip(form).background(SkiFarben.night)
                    .verticalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 28.dp),
            ) {
                CompositionLocalProvider(LocalContentColor provides Color.White) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Row(Modifier.clip(CircleShape).background(grund).padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(9.dp).background(Color.White, CircleShape))
                        Spacer(Modifier.width(10.dp))
                        Text(stringResource(if (suche) R.string.ops_inc_search_kicker else R.string.ops_inc_kicker).uppercase(),
                            style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Black, letterSpacing = 1.8.sp)
                    }
                }
                Spacer(Modifier.height(18.dp))
                Text("${a.id} · ${uhrzeit(modell.uhr, a.at)}", style = at.skitag.android.ui.anzeigeStil(17.sp), color = SkiFarben.nightMuted)
                Spacer(Modifier.height(6.dp))
                Text(ortText(karte, a), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Black)
                Spacer(Modifier.height(6.dp))
                Text(personZeile(modell, a), style = MaterialTheme.typography.bodyLarge, color = SkiFarben.nightMuted)
                Spacer(Modifier.height(18.dp))
                val vm = vonMir(modell, a)
                val ort = remember(a.id) { karte.ortBei(a.lat, a.lng) }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    VollbildFakt(meterText(vm.meter), stringResource(R.string.ops_inc_away, vm.richtung), Modifier.weight(1f))
                    VollbildFakt("~${vm.minuten}", stringResource(R.string.ops_inc_minutes), Modifier.weight(1f))
                    VollbildFakt(ort?.hoehe?.toString() ?: "–", stringResource(R.string.ops_inc_ele), Modifier.weight(1f))
                    VollbildFakt(a.battery?.let { "$it%" } ?: "–", stringResource(R.string.ops_fact_battery), Modifier.weight(1f))
                }
                Spacer(Modifier.height(20.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(
                            progress = { (rest / ANGEBOT_S).toFloat() },
                            modifier = Modifier.size(64.dp), color = grund, strokeWidth = 5.dp,
                            trackColor = Color.White.copy(alpha = 0.12f),
                        )
                        Text("${ceil(rest).toInt()}", style = at.skitag.android.ui.anzeigeStil(22.sp))
                    }
                    Spacer(Modifier.width(16.dp))
                    Text(stringResource(R.string.ops_inc_timer), style = MaterialTheme.typography.bodyLarge, color = SkiFarben.nightMuted)
                }
                Spacer(Modifier.height(22.dp))
                // Knöpfe bleiben so groß wie vorher (64 / 56) – nur das Aussehen folgt der Browser-App
                Row(
                    Modifier.fillMaxWidth().height(64.dp)
                        .dropShadow(CircleShape, androidx.compose.ui.graphics.shadow.Shadow(radius = 22.dp, color = grund, alpha = 0.55f))
                        .clip(CircleShape).background(grund).clickable(onClick = onAnnehmen),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
                ) {
                    Symbol(R.drawable.ic_check, null, Modifier.size(26.dp)); Spacer(Modifier.width(10.dp))
                    Text(stringResource(R.string.ops_accept), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Black)
                }
                Spacer(Modifier.height(12.dp))
                Row(
                    Modifier.fillMaxWidth().height(60.dp).clip(CircleShape).background(SkiFarben.night3).clickable(onClick = onWeitergeben),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
                ) {
                    Symbol(R.drawable.ic_arrow_forward, null, Modifier.size(24.dp)); Spacer(Modifier.width(10.dp))
                    Text(stringResource(R.string.ops_pass), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                }
                }
            }
        }
    }
}

@Composable
private fun VollbildFakt(wert: String, titel: String, modifier: Modifier) {
    Column(modifier.border(1.dp, Color.White.copy(alpha = 0.12f), androidx.compose.foundation.shape.RoundedCornerShape(18.dp))
        .background(SkiFarben.night2, androidx.compose.foundation.shape.RoundedCornerShape(18.dp)).padding(horizontal = 10.dp, vertical = 10.dp)) {
        Text(wert, style = at.skitag.android.ui.anzeigeStil(if (wert.length > 5) 16.sp else 20.sp), maxLines = 1)
        Text(titel, style = MaterialTheme.typography.labelMedium, color = SkiFarben.nightMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}
