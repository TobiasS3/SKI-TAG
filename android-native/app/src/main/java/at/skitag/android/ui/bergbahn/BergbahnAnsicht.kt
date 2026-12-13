package at.skitag.android.ui.bergbahn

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
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.material3.Button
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
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import at.skitag.android.R
import at.skitag.android.data.Einsatz
import at.skitag.android.data.Position
import at.skitag.android.data.Sitzung
import at.skitag.android.ui.SkiFarben
import at.skitag.android.ui.Symbol
import at.skitag.android.ui.KontoMenue
import at.skitag.android.ui.MenuPunkt
import at.skitag.android.ui.karte.AlarmPunkt
import at.skitag.android.ui.karte.FlottenPunkt
import at.skitag.android.ui.karte.KameraZiel
import at.skitag.android.ui.karte.KartenExtra
import at.skitag.android.ui.karte.KartenLinie
import at.skitag.android.ui.karte.Markierung
import at.skitag.android.ui.karte.WinterKarte
import kotlinx.coroutines.launch
import java.time.format.DateTimeFormatter

private const val AKKU_SCHWACH = 20
val FARBE_SOS = Color(0xFFE5322D)
val FARBE_SUCHE = Color(0xFFFF8A00)

private enum class LeitTab(val titel: Int, val symbol: Int) {
    EINSAETZE(R.string.ops_tab_alarms, R.drawable.ic_e911_emergency),
    TEAM(R.string.ops_tab_team, R.drawable.ic_group),
    LIFTE(R.string.ops_tab_lifts, R.drawable.ic_gondola_lift),
    CHIPS(R.string.ops_tab_chips, R.drawable.ic_search),
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BergbahnAnsicht(sitzung: Sitzung, onAbmelden: () -> Unit) {
    val context = LocalContext.current
    val modell: BergbahnModell = viewModel(
        key = "bergbahn-${sitzung.code}",
        factory = viewModelFactory { initializer { BergbahnModell(context.applicationContext as Application, sitzung) } },
    )
    val karte by modell.karte.collectAsState()
    val stand by modell.stand.collectAsState()
    val flotte by modell.flotte.collectAsState()
    val wetter by modell.wetter.collectAsState()
    val sekunde by modell.sekunde.collectAsState()

    var tab by rememberSaveable { mutableIntStateOf(0) }
    var gewaehlt by rememberSaveable { mutableStateOf<String?>(null) }
    var gewaehlterChip by rememberSaveable { mutableStateOf<String?>(null) }
    var flotteAn by rememberSaveable { mutableStateOf(true) }
    var kameraZiel by remember { mutableStateOf<KameraZiel?>(null) }
    var abmeldenFragen by remember { mutableStateOf(false) }
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val sheet = rememberBottomSheetScaffoldState(rememberStandardBottomSheetState(initialValue = SheetValue.PartiallyExpanded))
    val peek = 300.dp
    val sheetHoehe = (LocalConfiguration.current.screenHeightDp * 0.74f).dp

    fun text(id: Int, vararg a: Any) = context.getString(id, *a)
    fun melden(t: String) { scope.launch { snackbar.currentSnackbarData?.dismiss(); snackbar.showSnackbar(t) } }

    LaunchedEffect(Unit) {
        modell.meldungen.collect { m ->
            melden(
                when (m) {
                    is Meldung.Neu -> text(R.string.ops_toast_new, m.id, m.an)
                    is Meldung.Timeout -> text(R.string.ops_toast_timeout, m.an)
                    is Meldung.VorOrt -> text(R.string.ops_toast_onsite, m.wer, m.id)
                    is Meldung.Beendet -> text(R.string.ops_toast_cancelled, m.id)
                    Meldung.Angekommen -> text(R.string.ops_arrived_toast)
                },
            )
        }
    }

    // Zurück: erst den aufgeklappten Bereich schließen
    BackHandler(enabled = sheet.bottomSheetState.currentValue == SheetValue.Expanded) {
        scope.launch { sheet.bottomSheetState.partialExpand() }
    }

    fun einsatzZeigen(a: Einsatz, fliegen: Boolean = true) {
        gewaehlt = a.id
        tab = LeitTab.EINSAETZE.ordinal
        scope.launch { sheet.bottomSheetState.partialExpand() }
        if (fliegen) kameraZiel = KameraZiel(a.lat, a.lng, 15.5)
    }

    val alarme = stand?.alarme.orEmpty()
    val offen = alarme.filter { it.offen }
    val wartend = offen.count { it.status == "new" }

    // --- Was auf der Karte liegt -----------------------------------------------------------
    val extra = remember(flotte, stand, flotteAn, gewaehlt, sekunde) {
        val imAlarm = offen.map { it.chip }.toSet()
        val chipInfo = modell.chips.associateBy { it.id }
        val punkte = if (!flotteAn) emptyList() else flotte.values.filter { it.chip !in imAlarm }.map { p ->
            val farbe = when {
                p.battery < AKKU_SCHWACH -> FARBE_SUCHE
                chipInfo[p.chip]?.kind == "kid" -> Color(0xFF8A5CF6)
                else -> Color(0xFF2F6DFF)
            }
            FlottenPunkt(p.chip, p.lat, p.lng, farbe.toArgb())
        }
        val linien = buildList {
            offen.filter { it.status == "accepted" && it.staff != null }.forEach { a ->
                val h = modell.helfer(a.staff!!)
                val farbe = if (a.type == "search") FARBE_SUCHE else FARBE_SOS
                add(KartenLinie(listOf(h.lat to h.lng, a.lat to a.lng), farbe.toArgb(), gestrichelt = true))
            }
            // Eigene Route zum Einsatz über Pisten und Lifte
            val k = karte
            offen.firstOrNull { it.staff == modell.ichId && it.status == "accepted" }?.let { a ->
                if (k != null) {
                    val (la, ln) = modell.meinOrt()
                    val weg = k.wegFinden(k.naechsterKnoten(la, ln), k.naechsterKnoten(a.lat, a.lng))
                    val punkte = weg?.flatMap { i -> k.edges[i].coords.map { it[0] to it[1] } }
                    if (!punkte.isNullOrEmpty()) add(KartenLinie(listOf(la to ln) + punkte + (a.lat to a.lng), SkiFarben.sky.toArgb(), false))
                }
            }
        }
        val ap = offen.map {
            AlarmPunkt(it.id, it.lat, it.lng, (if (it.type == "search") FARBE_SUCHE else FARBE_SOS).toArgb(), it.status == "new", it.id == gewaehlt)
        }
        KartenExtra(punkte, ap, linien)
    }
    val leute = remember(stand, sekunde) {
        modell.team.map { m ->
            val h = modell.helfer(m.id)
            val im = offen.any { it.staff == m.id && it.status != "new" }
            val farbe = when {
                m.id == modell.ichId -> SkiFarben.sky
                im -> FARBE_SOS
                m.id in stand?.pause.orEmpty() -> SkiFarben.ink3
                else -> SkiFarben.ink
            }
            Markierung(m.id, m.name, farbe.toArgb(), m.id == modell.ichId, Position(chip = m.id, lat = h.lat, lng = h.lng))
        }
    }

    BottomSheetScaffold(
        scaffoldState = sheet,
        sheetPeekHeight = peek,
        snackbarHost = { SnackbarHost(snackbar) },
        sheetContent = {
            Column(Modifier.fillMaxWidth().height(sheetHoehe)) {
                PrimaryTabRow(selectedTabIndex = tab, containerColor = Color.Transparent) {
                    LeitTab.entries.forEach { t ->
                        Tab(
                            selected = tab == t.ordinal,
                            onClick = { tab = t.ordinal },
                            text = { Text(stringResource(t.titel), maxLines = 1) },
                            icon = {
                                if (t == LeitTab.EINSAETZE && wartend > 0) {
                                    BadgedBox(badge = { Badge(containerColor = FARBE_SOS) { Text("$wartend") } }) { Symbol(t.symbol, null) }
                                } else {
                                    Symbol(t.symbol, null)
                                }
                            },
                        )
                    }
                }
                Box(Modifier.weight(1f)) {
                    val k = karte
                    if (stand == null || k == null) {
                        at.skitag.android.ui.Laden(Modifier.align(Alignment.Center))
                    } else {
                        when (LeitTab.entries[tab]) {
                            LeitTab.EINSAETZE -> EinsaetzeTab(
                                modell, k, alarme, gewaehlt, sekunde,
                                onWaehlen = { a -> if (a == null) gewaehlt = null else einsatzZeigen(a) },
                                onMelden = ::melden,
                                onRoute = { a -> val (la, ln) = modell.meinOrt(); kameraZiel = KameraZiel((la + a.lat) / 2, (ln + a.lng) / 2, 14.0) },
                            )
                            LeitTab.TEAM -> TeamTab(modell, stand!!, sekunde,
                                onZeigen = { la, ln -> kameraZiel = KameraZiel(la, ln, 15.5) },
                                onEinsatz = { id -> alarme.firstOrNull { it.id == id }?.let(::einsatzZeigen) },
                                onMelden = ::melden)
                            LeitTab.LIFTE -> LifteTab(modell, k, stand!!, wetter, onMelden = ::melden)
                            LeitTab.CHIPS -> ChipsTab(modell, k, flotte, gewaehlterChip,
                                onWaehlen = { id -> gewaehlterChip = id },
                                onZeigen = { p -> kameraZiel = KameraZiel(p.lat, p.lng, 15.5) },
                                onMelden = ::melden)
                        }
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
                    karte = k, markierungen = leute, kameraZiel = kameraZiel,
                    modifier = Modifier.fillMaxSize(),
                    obenFrei = with(dichte) { 110.dp.roundToPx() },
                    untenFrei = with(dichte) { peek.roundToPx() },
                    extra = extra,
                    onAntippen = { art, id ->
                        if (art == "alarm") alarme.firstOrNull { it.id == id }?.let { einsatzZeigen(it, fliegen = false) }
                        else if (art == "chip") { gewaehlterChip = id; tab = LeitTab.CHIPS.ordinal }
                        else if (id != modell.ichId) tab = LeitTab.TEAM.ordinal
                    },
                )
            }

            Kopfleiste(
                modell = modell,
                offen = offen.size, wartend = wartend, sekunde = sekunde,
                boeen = wetter?.boeen,
                pause = modell.ichId in stand?.pause.orEmpty(),
                onAlarme = { tab = LeitTab.EINSAETZE.ordinal; scope.launch { sheet.bottomSheetState.expand() } },
                onWind = { tab = LeitTab.LIFTE.ordinal; scope.launch { sheet.bottomSheetState.expand() } },
                onPause = { an -> modell.pause(an); melden(text(if (an) R.string.ops_duty_break_toast else R.string.ops_duty_free_toast)) },
                onTestAlarm = { modell.testAlarm() },
                onZuruecksetzen = { modell.zuruecksetzen(); gewaehlt = null },
                onAbmelden = { abmeldenFragen = true },
            )

            // Kartenwerkzeuge als schwebende Werkzeugleiste (Material 3 Expressive)
            KartenWerkzeuge(
                flotteAn = flotteAn,
                onFlotte = { flotteAn = !flotteAn },
                onIch = { val (la, ln) = modell.meinOrt(); kameraZiel = KameraZiel(la, ln, 15.0) },
                modifier = Modifier.align(Alignment.BottomEnd).padding(end = 16.dp, bottom = peek + 16.dp),
            )
        }
    }

    // --- Neuer Alarm für mich: Vollbild ---------------------------------------------------------
    modell.fuerMich(stand)?.let { a ->
        karte?.let { k ->
            EingehenderAlarm(
                a = a, modell = modell, karte = k, sekunde = sekunde,
                onAnnehmen = {
                    modell.annehmen(a); melden(text(R.string.ops_accepted_toast)); einsatzZeigen(a)
                },
                onWeitergeben = { modell.weitergeben(a); melden(text(R.string.ops_passed_toast)) },
            )
            LaunchedEffect(a.id, a.offeredAt) { kameraZiel = KameraZiel(a.lat, a.lng, 15.5) }
        }
    }

    if (abmeldenFragen) {
        AlertDialog(
            onDismissRequest = { abmeldenFragen = false },
            title = { Text(stringResource(R.string.logout_title)) },
            text = { Text(stringResource(R.string.ops_logout_text)) },
            confirmButton = { Button(onClick = { abmeldenFragen = false; onAbmelden() }) { Text(stringResource(R.string.logout_ok)) } },
            dismissButton = { TextButton(onClick = { abmeldenFragen = false }) { Text(stringResource(R.string.cancel)) } },
        )
    }
}

/** Oben: Leitstand-Uhr, offene Einsätze, Böen und das Menü (Dienst/Pause, Test, Abmelden) */
@Composable
private fun Kopfleiste(
    modell: BergbahnModell,
    offen: Int,
    wartend: Int,
    sekunde: Long,
    boeen: Int?,
    pause: Boolean,
    onAlarme: () -> Unit,
    onWind: () -> Unit,
    onPause: (Boolean) -> Unit,
    onTestAlarm: () -> Unit,
    onZuruecksetzen: () -> Unit,
    onAbmelden: () -> Unit,
) {
    var menue by remember { mutableStateOf(false) }
    Surface(
        Modifier.statusBarsPadding().padding(12.dp).fillMaxWidth(),
        shape = MaterialTheme.shapes.extraLarge,
        color = SkiFarben.night.copy(alpha = 0.92f),
        contentColor = Color.White,
        shadowElevation = 6.dp,
    ) {
        Row(Modifier.padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(8.dp).background(SkiFarben.ok, CircleShape))
                    Spacer(Modifier.width(6.dp))
                    Text(stringResource(R.string.ops_live), style = MaterialTheme.typography.labelLarge, color = SkiFarben.nightText)
                }
                @Suppress("UNUSED_EXPRESSION") sekunde
                Text(modell.uhr.zeit().format(DateTimeFormatter.ofPattern("HH:mm")), style = MaterialTheme.typography.headlineSmall)
            }
            Surface(
                onClick = onAlarme, shape = CircleShape,
                color = when { wartend > 0 -> FARBE_SOS; offen > 0 -> Color.White.copy(alpha = 0.18f); else -> Color.White.copy(alpha = 0.1f) },
            ) {
                Row(Modifier.padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Symbol(R.drawable.ic_e911_emergency, null, Modifier.size(20.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("$offen", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                }
            }
            if (boeen != null) {
                Spacer(Modifier.width(8.dp))
                Surface(onClick = onWind, shape = CircleShape, color = if (boeen >= 50) SkiFarben.sun else Color.White.copy(alpha = 0.1f)) {
                    Row(Modifier.padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Symbol(R.drawable.ic_air, null, Modifier.size(20.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("$boeen", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        Text(" km/h", style = MaterialTheme.typography.labelSmall)
                    }
                }
            }
            Spacer(Modifier.width(8.dp))
            Box {
                Surface(onClick = { menue = true }, shape = CircleShape, color = if (pause) SkiFarben.ink3 else SkiFarben.sky) {
                    Box(Modifier.size(40.dp), contentAlignment = Alignment.Center) {
                        Text(modell.sitzung.name.take(1).uppercase(), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    }
                }
                val ich = modell.ich
                KontoMenue(
                    offen = menue, onSchliessen = { menue = false },
                    name = ich?.name ?: modell.sitzung.name,
                    unter = listOfNotNull(ich?.role, ich?.station).filter { it.isNotEmpty() }.joinToString(" · "),
                    farbe = if (pause) SkiFarben.ink3 else SkiFarben.sky,
                    gruppen = listOf(
                        listOf(MenuPunkt(stringResource(if (pause) R.string.ops_duty_free else R.string.ops_duty_break), if (pause) R.drawable.ic_shield else R.drawable.ic_pause) { onPause(!pause) }),
                        if (modell.sitzung.istFake) listOf(
                            MenuPunkt(stringResource(R.string.ops_test_alarm), R.drawable.ic_e911_emergency) { onTestAlarm() },
                            MenuPunkt(stringResource(R.string.ops_test_reset), R.drawable.ic_today) { onZuruecksetzen() },
                        ) else emptyList(),
                        listOf(MenuPunkt(stringResource(R.string.logout_ok), R.drawable.ic_logout) { onAbmelden() }),
                    ),
                )
            }
        }
    }
}

@OptIn(androidx.compose.material3.ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun KartenWerkzeuge(flotteAn: Boolean, onFlotte: () -> Unit, onIch: () -> Unit, modifier: Modifier = Modifier) {
    androidx.compose.material3.VerticalFloatingToolbar(
        expanded = true,
        modifier = modifier,
        colors = androidx.compose.material3.FloatingToolbarDefaults.standardFloatingToolbarColors(
            toolbarContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
        ),
    ) {
        androidx.compose.material3.IconToggleButton(
            checked = flotteAn,
            onCheckedChange = { onFlotte() },
            shapes = androidx.compose.material3.IconButtonDefaults.toggleableShapes(),
        ) {
            Symbol(
                if (flotteAn) R.drawable.ic_visibility else R.drawable.ic_visibility_off,
                stringResource(if (flotteAn) R.string.ops_fleet_hide else R.string.ops_fleet_show),
            )
        }
        androidx.compose.material3.IconButton(onClick = onIch, shapes = androidx.compose.material3.IconButtonDefaults.shapes()) {
            Symbol(R.drawable.ic_my_location, stringResource(R.string.ops_locate_me))
        }
    }
}
