package at.skitag.android.ui.schule

import android.app.Application
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.BottomSheetScaffold
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.PrimaryTabRow
import androidx.compose.material3.SheetValue
import androidx.compose.material3.SmallFloatingActionButton
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberBottomSheetScaffoldState
import androidx.compose.material3.rememberStandardBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import at.skitag.android.R
import at.skitag.android.data.Sitzung
import at.skitag.android.data.abstand
import at.skitag.android.data.meterText
import at.skitag.android.ui.SkiFarben
import at.skitag.android.ui.Symbol
import at.skitag.android.ui.karte.AlarmPunkt
import at.skitag.android.ui.karte.FlottenPunkt
import at.skitag.android.ui.karte.KameraZiel
import at.skitag.android.ui.karte.KartenExtra
import at.skitag.android.ui.karte.KartenLinie
import at.skitag.android.ui.karte.Markierung
import at.skitag.android.ui.karte.WinterKarte
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.LocalTime
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin

val FARBE_WEG = Color(0xFFFF8A00)
val FARBE_ROUTE = Color(0xFFFF6A13)
private val FARBE_SOS = Color(0xFFE5322D)

/** Was der Tab „Route“ auf der Karte zeigen will */
data class RouteAnzeige(val linie: List<Pair<Double, Double>>, val aufnahme: Boolean, val spur: List<Pair<Double, Double>>? = null, val spurFarbe: Color? = null)

private enum class SchulTab(val titel: Int, val symbol: Int) {
    GRUPPE(R.string.school_tab_kids, R.drawable.ic_group),
    KURS(R.string.school_tab_course, R.drawable.ic_timer),
    ROUTE(R.string.school_tab_route, R.drawable.ic_route),
    SCHULE(R.string.school_tab_school, R.drawable.ic_school),
}

/** Kreis um den Lehrer („Gruppe beisammen“) als Linie */
fun kreis(lat: Double, lng: Double, meter: Int): List<Pair<Double, Double>> = (0..48).map { i ->
    val w = 2 * Math.PI * i / 48
    (lat + meter / 110540.0 * sin(w)) to (lng + meter / (111320.0 * cos(Math.toRadians(lat))) * cos(w))
}

/** N, NO, O … von a nach b */
fun richtung(lat1: Double, lng1: Double, lat2: Double, lng2: Double): String {
    val p1 = Math.toRadians(lat1); val p2 = Math.toRadians(lat2); val dl = Math.toRadians(lng2 - lng1)
    val b = (Math.toDegrees(atan2(sin(dl) * cos(p2), cos(p1) * sin(p2) - sin(p1) * cos(p2) * cos(dl))) + 360) % 360
    return listOf("N", "NO", "O", "SO", "S", "SW", "W", "NW")[((b + 22.5) / 45).toInt() % 8]
}

/** Sekunden bis zu einer Uhrzeit „15:30“ auf der Demo-Uhr */
fun sekundenBis(jetzt: LocalTime, zeit: String): Long =
    runCatching { Duration.between(jetzt, LocalTime.parse(zeit)).seconds }.getOrDefault(0)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SchulAnsicht(sitzung: Sitzung, onAbmelden: () -> Unit) {
    val context = LocalContext.current
    val modell: SchulModell = viewModel(
        key = "schule-${sitzung.code}",
        factory = viewModelFactory { initializer { SchulModell(context.applicationContext as Application, sitzung, buero = false) } },
    )
    val karte by modell.karte.collectAsState()
    val schule by modell.schule.collectAsState()
    val live by modell.live.collectAsState()
    val sekunde by modell.sekunde.collectAsState()
    val alarme by modell.alarme.collectAsState()

    var tab by rememberSaveable { mutableIntStateOf(0) }
    var gewaehlt by rememberSaveable { mutableStateOf<String?>(null) }
    var kameraZiel by remember { mutableStateOf<KameraZiel?>(null) }
    var routeAnzeige by remember { mutableStateOf<RouteAnzeige?>(null) }
    var abmeldenFragen by remember { mutableStateOf(false) }
    var ersterBlick by remember { mutableStateOf(false) }
    /** Karte bleibt beim Lehrer, bis jemand selbst schiebt oder ein Kind zeigt */
    var folgen by remember { mutableStateOf(true) }
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val sheet = rememberBottomSheetScaffoldState(rememberStandardBottomSheetState(initialValue = SheetValue.PartiallyExpanded))
    val peek = 300.dp
    val sheetHoehe = (LocalConfiguration.current.screenHeightDp * 0.72f).dp
    val privat = schule?.privat == true

    fun melden(t: String) { scope.launch { snackbar.currentSnackbarData?.dismiss(); snackbar.showSnackbar(t) } }

    LaunchedEffect(Unit) {
        modell.meldungen.collect { m ->
            when (m) {
                is SchulMeldung.Dazu -> melden(context.getString(R.string.school_joined, m.namen))
                is SchulMeldung.Weg -> melden(context.getString(R.string.school_left, m.namen, m.gruppe))
            }
        }
    }
    BackHandler(enabled = sheet.bottomSheetState.currentValue == SheetValue.Expanded) {
        scope.launch { sheet.bottomSheetState.partialExpand() }
    }

    val mein = modell.gruppeId?.let { live[it] }
    // Beim ersten Mal zur Gruppe fliegen
    LaunchedEffect(mein != null) {
        if (mein != null && !ersterBlick) { ersterBlick = true; kameraZiel = KameraZiel(mein.lehrer.lat, mein.lehrer.lng, 15.5) }
    }

    /** Kind auswählen. Von der Karte aus geht das Blatt auf, damit man die Details sieht. */
    fun kindZeigen(chip: String, fliegen: Boolean = true, blatt: Boolean? = null) {
        gewaehlt = chip
        tab = SchulTab.GRUPPE.ordinal
        when (blatt) {
            true -> scope.launch { sheet.bottomSheetState.expand() }
            false -> scope.launch { sheet.bottomSheetState.partialExpand() }
            null -> Unit
        }
        if (fliegen) modell.pos(chip)?.let { folgen = false; kameraZiel = KameraZiel(it.lat, it.lng, 16.0) }
    }
    // Alle 3 s mitziehen, solange „Folgen“ an ist
    LaunchedEffect(folgen, sekunde / 3) {
        val m = mein ?: return@LaunchedEffect
        if (folgen && ersterBlick) kameraZiel = KameraZiel(m.lehrer.lat, m.lehrer.lng, kameraZiel?.zoom ?: 15.5)
    }

    // --- Karte ------------------------------------------------------------------------------
    val g = modell.gruppe
    val weg = remember(sekunde) { modell.wegKinder() }
    val leute = remember(live, sekunde, schule) {
        buildList {
            val s = schule ?: return@buildList
            // Andere Gruppen: Lehrer in der Gruppenfarbe
            for ((id, l) in live) if (id != modell.gruppeId) {
                s.groups[id]?.let { og -> add(Markierung("lehrer-$id", og.teacher, farbe(og.color).toArgb(), false, l.lehrer)) }
            }
            mein?.let { m ->
                val farben = modell.kinder.associate { it.chip to farbe(it.color) }
                m.kinder.forEach { p -> add(Markierung(p.chip, modell.kinder.firstOrNull { it.chip == p.chip }?.name ?: "?", (farben[p.chip] ?: SkiFarben.sky).toArgb(), false, p)) }
                add(Markierung("ich", sitzung.name, SkiFarben.sky.toArgb(), true, m.lehrer))
            }
        }
    }
    val extra = remember(live, sekunde, routeAnzeige, alarme, gewaehlt) {
        val linien = buildList {
            mein?.let { m ->
                add(KartenLinie(kreis(m.lehrer.lat, m.lehrer.lng, g?.radius ?: 150), (if (weg.isEmpty()) SkiFarben.sky else FARBE_WEG).toArgb(), true))
                weg.forEach { k -> modell.pos(k.chip)?.let { p -> add(KartenLinie(listOf(m.lehrer.lat to m.lehrer.lng, p.lat to p.lng), FARBE_WEG.toArgb(), true)) } }
            }
            routeAnzeige?.let { r ->
                if (r.linie.size > 1) add(KartenLinie(r.linie, FARBE_ROUTE.toArgb(), r.aufnahme))
                r.spur?.takeIf { it.size > 1 }?.let { add(KartenLinie(it, (r.spurFarbe ?: SkiFarben.sky).toArgb(), false)) }
            }
        }
        val punkte = routeAnzeige?.linie?.takeIf { it.size > 1 }?.let { l ->
            listOf(FlottenPunkt("route-start", l.first().first, l.first().second, FARBE_ROUTE.toArgb()),
                FlottenPunkt("route-ziel", l.last().first, l.last().second, SkiFarben.ink.toArgb()))
        }.orEmpty()
        val ap = alarme.values.map { a ->
            AlarmPunkt(a.id, a.lat, a.lng, (if (a.type == "search") FARBE_WEG else FARBE_SOS).toArgb(), a.status == "new", modell.kinder.any { it.chip == a.chip && it.chip == gewaehlt })
        }
        KartenExtra(punkte, ap, linien)
    }

    BottomSheetScaffold(
        scaffoldState = sheet,
        sheetPeekHeight = peek,
        snackbarHost = { SnackbarHost(snackbar) },
        sheetContent = {
            Column(Modifier.fillMaxWidth().height(sheetHoehe)) {
                PrimaryTabRow(selectedTabIndex = tab, containerColor = Color.Transparent) {
                    SchulTab.entries.forEach { t ->
                        val titel = if (t == SchulTab.SCHULE && privat) R.string.school_tab_loan else t.titel
                        val symbol = if (t == SchulTab.SCHULE && privat) R.drawable.ic_battery_5_bar else t.symbol
                        Tab(
                            selected = tab == t.ordinal, onClick = { tab = t.ordinal },
                            text = { Text(stringResource(titel), maxLines = 1) },
                            icon = {
                                if (t == SchulTab.GRUPPE && weg.isNotEmpty()) {
                                    BadgedBox(badge = { Badge(containerColor = FARBE_WEG) { Text("${weg.size}") } }) { Symbol(symbol, null) }
                                } else Symbol(symbol, null)
                            },
                        )
                    }
                }
                Box(Modifier.weight(1f)) {
                    val s = schule
                    if (s == null || g == null) {
                        CircularProgressIndicator(Modifier.align(Alignment.Center))
                    } else when (SchulTab.entries[tab]) {
                        SchulTab.GRUPPE -> GruppeTab(modell, s, sekunde, alarme, gewaehlt,
                            onWaehlen = { c -> if (c == null) gewaehlt = null else kindZeigen(c) },
                            onZeigen = { la, ln -> folgen = false; kameraZiel = KameraZiel(la, ln, 16.5) },
                            onMelden = ::melden)
                        SchulTab.KURS -> KursTab(modell, g, sekunde, onMelden = ::melden)
                        SchulTab.ROUTE -> RouteTab(modell, sekunde, onAnzeige = { routeAnzeige = it },
                            onZeigen = { la, ln, z -> folgen = false; kameraZiel = KameraZiel(la, ln, z) },
                            onEinklappen = { scope.launch { sheet.bottomSheetState.partialExpand() } },
                            onMelden = ::melden)
                        SchulTab.SCHULE -> if (privat) AusleiheTab(modell, s, sekunde, onMelden = ::melden)
                        else SkischuleTab(modell, s, live, onZeigen = { la, ln -> folgen = false; kameraZiel = KameraZiel(la, ln, 15.0) })
                    }
                }
            }
        },
    ) {
        val dichte = LocalDensity.current
        Box(Modifier.fillMaxSize()) {
            val k = karte
            if (k == null) {
                Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background))
            } else {
                WinterKarte(
                    karte = k, markierungen = leute, kameraZiel = kameraZiel, modifier = Modifier.fillMaxSize(),
                    obenFrei = with(dichte) { 150.dp.roundToPx() }, untenFrei = with(dichte) { peek.roundToPx() },
                    extra = extra,
                    onGeste = { folgen = false },
                    onAntippen = { art, id ->
                        when {
                            art == "person" && id.startsWith("lehrer-") -> if (!privat) tab = SchulTab.SCHULE.ordinal
                            art == "person" && id != "ich" -> kindZeigen(id, fliegen = false, blatt = true)
                            art == "alarm" -> alarme.values.firstOrNull { it.id == id }?.let { kindZeigen(it.chip, fliegen = false, blatt = true) }
                        }
                    },
                )
            }

            Column(Modifier.statusBarsPadding().padding(12.dp)) {
                SchulKopf(modell, g?.name ?: "", modell.beisammen(), modell.kinder.size, g?.pickup?.time, sekunde, privat,
                    onZaehlen = { tab = SchulTab.GRUPPE.ordinal; scope.launch { sheet.bottomSheetState.expand() } },
                    onAbholung = { tab = SchulTab.KURS.ordinal; scope.launch { sheet.bottomSheetState.expand() } },
                    onSammeln = { modell.anpiepsen(modell.kinder.map { it.chip }); melden(context.getString(R.string.school_gathered)) },
                    onAnrufen = { schule?.phone?.let { anrufen(context, it) } },
                    onZuruecksetzen = { modell.zuruecksetzen() },
                    onAbmelden = { abmeldenFragen = true })
                // SOS geht vor, dann wer hinten hängt
                val sos = alarme.values.firstOrNull { it.type == "sos" && modell.kinder.any { k -> k.chip == it.chip } }
                if (sos != null) {
                    val kind = modell.kinder.first { it.chip == sos.chip }
                    Banner(FARBE_SOS, "SOS · ${kind.name}",
                        stringResource(if (sos.status == "new") R.string.school_sos_new else R.string.school_sos_coming),
                        knopf = stringResource(R.string.school_show), onKnopf = { kindZeigen(kind.chip!!, blatt = false) })
                } else if (weg.isNotEmpty() && mein != null) {
                    val weit = weg.maxBy { modell.abstandZu(it.chip) ?: 0.0 }
                    val p = modell.pos(weit.chip)
                    val wo = p?.let { k?.chipOrt(it) } ?: stringResource(R.string.ops_off_piste)
                    Banner(
                        FARBE_WEG,
                        if (weg.size > 1) stringResource(R.string.school_away_many, weit.name, weg.size - 1) else stringResource(R.string.school_away_one, weit.name),
                        if (p != null) stringResource(R.string.school_away_where, meterText(modell.abstandZu(weit.chip) ?: 0.0),
                            richtung(mein.lehrer.lat, mein.lehrer.lng, p.lat, p.lng), wo) else "",
                        knopf = stringResource(R.string.school_beep),
                        onKnopf = {
                            modell.anpiepsen(weg.map { it.chip })
                            melden(if (weg.size > 1) context.getString(R.string.school_beeped_many, weg.size) else context.getString(R.string.school_beeped, weg[0].name))
                        },
                        onZeigen = { kindZeigen(weit.chip!!, blatt = false) },
                    )
                }
            }

            Column(Modifier.align(Alignment.BottomEnd).padding(end = 16.dp, bottom = peek + 16.dp)) {
                SmallFloatingActionButton(
                    onClick = { folgen = true; mein?.let { kameraZiel = KameraZiel(it.lehrer.lat, it.lehrer.lng, 15.5) } },
                    containerColor = if (folgen) SkiFarben.sky else MaterialTheme.colorScheme.surface,
                    contentColor = if (folgen) Color.White else MaterialTheme.colorScheme.onSurface,
                ) { Symbol(R.drawable.ic_my_location, stringResource(R.string.school_show_group)) }
            }
        }
    }

    if (abmeldenFragen) {
        AlertDialog(
            onDismissRequest = { abmeldenFragen = false },
            title = { Text(stringResource(R.string.logout_title)) },
            text = { Text(stringResource(R.string.school_logout_text)) },
            confirmButton = { TextButton(onClick = { abmeldenFragen = false; onAbmelden() }) { Text(stringResource(R.string.logout_ok)) } },
            dismissButton = { TextButton(onClick = { abmeldenFragen = false }) { Text(stringResource(R.string.cancel)) } },
        )
    }
}

/** Oben: Gruppe „7/8“, Abholung in …, alle anpiepsen, Menü */
@Composable
private fun SchulKopf(
    modell: SchulModell, gruppe: String, da: Int, alle: Int, abholung: String?, sekunde: Long, privat: Boolean,
    onZaehlen: () -> Unit, onAbholung: () -> Unit, onSammeln: () -> Unit, onAnrufen: () -> Unit,
    onZuruecksetzen: () -> Unit, onAbmelden: () -> Unit,
) {
    var menue by remember { mutableStateOf(false) }
    @Suppress("UNUSED_EXPRESSION") sekunde
    Surface(Modifier.fillMaxWidth(), shape = MaterialTheme.shapes.extraLarge, color = SkiFarben.night.copy(alpha = 0.92f),
        contentColor = Color.White, shadowElevation = 6.dp) {
        Row(Modifier.padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f).padding(end = 8.dp)) {
                Text(gruppe, style = MaterialTheme.typography.labelLarge, color = SkiFarben.nightText, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Row(verticalAlignment = Alignment.Bottom) {
                    Text("$da", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold,
                        color = if (da < alle) FARBE_WEG else Color.White)
                    Text("/$alle", style = MaterialTheme.typography.titleMedium, color = SkiFarben.nightText, modifier = Modifier.padding(bottom = 2.dp))
                }
            }
            if (abholung != null) {
                val rest = sekundenBis(modell.uhr.zeit(), abholung)
                Surface(onClick = onAbholung, shape = CircleShape, color = if (rest in 1..1799) SkiFarben.sun else Color.White.copy(alpha = 0.12f)) {
                    Row(Modifier.padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Symbol(R.drawable.ic_timer, null, Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(if (rest > 0) dauer(rest) else stringResource(R.string.school_pickup_now), fontWeight = FontWeight.Bold)
                    }
                }
                Spacer(Modifier.width(8.dp))
            }
            Surface(onClick = onSammeln, shape = CircleShape, color = Color.White.copy(alpha = 0.12f)) {
                Box(Modifier.size(40.dp), contentAlignment = Alignment.Center) { Symbol(R.drawable.ic_vibration, stringResource(R.string.school_gather)) }
            }
            Spacer(Modifier.width(8.dp))
            Box {
                Surface(onClick = { menue = true }, shape = CircleShape, color = SkiFarben.sky) {
                    Box(Modifier.size(40.dp), contentAlignment = Alignment.Center) {
                        Text(modell.sitzung.name.take(1).uppercase(), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    }
                }
                DropdownMenu(expanded = menue, onDismissRequest = { menue = false }) {
                    Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
                        Text("${modell.sitzung.name} · $gruppe", fontWeight = FontWeight.Bold)
                        Text(modell.schule.value?.name ?: "", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    HorizontalDivider()
                    DropdownMenuItem(text = { Text(stringResource(R.string.school_count)) }, leadingIcon = { Symbol(R.drawable.ic_group, null) },
                        onClick = { menue = false; onZaehlen() })
                    if (!privat) DropdownMenuItem(text = { Text(stringResource(R.string.school_call_office)) }, leadingIcon = { Symbol(R.drawable.ic_call, null) },
                        onClick = { menue = false; onAnrufen() })
                    if (modell.sitzung.istFake) DropdownMenuItem(text = { Text(stringResource(R.string.office_test_reset)) },
                        leadingIcon = { Symbol(R.drawable.ic_today, null) }, onClick = { menue = false; onZuruecksetzen() })
                    HorizontalDivider()
                    DropdownMenuItem(text = { Text(stringResource(R.string.logout_ok)) }, leadingIcon = { Symbol(R.drawable.ic_logout, null) },
                        onClick = { menue = false; onAbmelden() })
                }
            }
        }
    }
}

/** Farbiger Hinweis unter der Kopfleiste (wer hängt hinten, SOS) */
@Composable
fun Banner(farbe: Color, titel: String, text: String, knopf: String, onKnopf: () -> Unit, onZeigen: (() -> Unit)? = null) {
    Spacer(Modifier.height(8.dp))
    Surface(Modifier.fillMaxWidth(), shape = MaterialTheme.shapes.large, color = farbe, contentColor = Color.White, shadowElevation = 4.dp) {
        Row(Modifier.padding(start = 16.dp, end = 8.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Symbol(R.drawable.ic_warning, null, Modifier.size(22.dp))
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text(titel, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (text.isNotEmpty()) Text(text, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            FilledTonalButton(onClick = onKnopf, contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 12.dp)) {
                Text(knopf, color = farbe, fontWeight = FontWeight.Bold)
            }
            if (onZeigen != null) IconButton(onClick = onZeigen) { Symbol(R.drawable.ic_my_location, stringResource(R.string.school_show)) }
        }
    }
}

/** Entfernung Lehrer → Punkt */
fun SchulModell.vomLehrer(lat: Double, lng: Double): Double? = mein()?.lehrer?.let { abstand(it.lat, it.lng, lat, lng) }

@Suppress("unused")
private val platzhalter = Arrangement.Center
