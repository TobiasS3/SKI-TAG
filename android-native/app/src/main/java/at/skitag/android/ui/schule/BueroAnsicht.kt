package at.skitag.android.ui.schule

import androidx.compose.ui.draw.clip
import at.skitag.android.ui.schatten1
import androidx.compose.ui.unit.sp
import android.app.Application
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.BottomSheetScaffold
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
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
import at.skitag.android.data.BestandZeile
import at.skitag.android.data.Eltern
import at.skitag.android.data.FakeSchule
import at.skitag.android.data.KursLive
import at.skitag.android.data.Schueler
import at.skitag.android.data.Sitzung
import at.skitag.android.data.Skischule
import at.skitag.android.data.abstand
import at.skitag.android.data.meterText
import at.skitag.android.ui.segment
import at.skitag.android.ui.SkiFarben
import at.skitag.android.ui.Symbol
import at.skitag.android.ui.KontoMenue
import at.skitag.android.ui.MenuPunkt
import at.skitag.android.ui.karte.AlarmPunkt
import at.skitag.android.ui.karte.FlottenPunkt
import at.skitag.android.ui.karte.KameraZiel
import at.skitag.android.ui.karte.KartenExtra
import at.skitag.android.ui.karte.Markierung
import at.skitag.android.ui.karte.WinterKarte
import kotlinx.coroutines.launch

private enum class BueroTab(val titel: Int, val symbol: Int) {
    GRUPPEN(R.string.office_tab_groups, R.drawable.ic_school),
    SCHUELER(R.string.office_tab_students, R.drawable.ic_group),
    CHIPS(R.string.office_tab_chips, R.drawable.ic_battery_5_bar),
}

/** Skischul-Büro BURO42: alle Gruppen live, Schüler anlegen und umsetzen, Chip-Bestand (wie views/office) */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BueroAnsicht(sitzung: Sitzung, onAbmelden: () -> Unit) {
    val context = LocalContext.current
    val modell: SchulModell = viewModel(
        key = "buero-${sitzung.code}",
        factory = viewModelFactory { initializer { SchulModell(context.applicationContext as Application, sitzung, buero = true) } },
    )
    val karte by modell.karte.collectAsState()
    val schule by modell.schule.collectAsState()
    val live by modell.live.collectAsState()
    val alarme by modell.alarme.collectAsState()
    val sekunde by modell.sekunde.collectAsState()

    var tab by rememberSaveable { mutableIntStateOf(0) }
    var offeneGruppe by rememberSaveable { mutableStateOf<String?>(null) }
    var offenerSchueler by rememberSaveable { mutableStateOf<String?>(null) }
    var kameraZiel by remember { mutableStateOf<KameraZiel?>(null) }
    var abmeldenFragen by remember { mutableStateOf(false) }
    var menue by remember { mutableStateOf(false) }
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val sheet = rememberBottomSheetScaffoldState(rememberStandardBottomSheetState(initialValue = SheetValue.PartiallyExpanded))
    val peek = 300.dp
    val sheetHoehe = (LocalConfiguration.current.screenHeightDp * 0.72f).dp
    fun melden(t: String) { scope.launch { snackbar.currentSnackbarData?.dismiss(); snackbar.showSnackbar(t) } }
    BackHandler(enabled = sheet.bottomSheetState.currentValue == SheetValue.Expanded) { scope.launch { sheet.bottomSheetState.partialExpand() } }

    fun alleZeigen() {
        val p = live.values.map { it.lehrer }
        if (p.isEmpty()) return
        kameraZiel = KameraZiel(p.map { it.lat }.average(), p.map { it.lng }.average(), 13.6)
    }

    // Lehrer als große Punkte in der Gruppenfarbe, Kinder als kleine Punkte
    val leute = remember(live, schule) {
        val s = schule ?: return@remember emptyList()
        live.mapNotNull { (id, l) -> s.groups[id]?.let { g -> Markierung("lehrer-$id", g.teacher, farbe(g.color).toArgb(), false, l.lehrer) } }
    }
    val extra = remember(live, schule, alarme) {
        val s = schule ?: return@remember KartenExtra()
        val punkte = live.flatMap { (id, l) ->
            val f = farbe(s.groups[id]?.color).toArgb()
            l.kinder.map { FlottenPunkt(it.chip, it.lat, it.lng, f) }
        }
        KartenExtra(punkte, alarme.values.map { AlarmPunkt(it.id, it.lat, it.lng, Color(0xFFE5322D).toArgb(), it.status == "new", false) }, emptyList())
    }
    val amBerg = live.values.sumOf { it.kinder.size }

    BottomSheetScaffold(
        scaffoldState = sheet,
        sheetPeekHeight = peek,
        sheetContainerColor = MaterialTheme.colorScheme.background,
        sheetShape = androidx.compose.foundation.shape.RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
        sheetShadowElevation = 12.dp,
        snackbarHost = { SnackbarHost(snackbar) },
        sheetContent = {
            Column(Modifier.fillMaxWidth().height(sheetHoehe)) {
                Spacer(Modifier.height(4.dp))
                // vermisste Chips bekommen den orangen Punkt wie in der Browser-App
                val leer = schule?.let { sch -> FakeSchule.bestand(sch).any { it.status == "lost" } } ?: false
                at.skitag.android.ui.TabLeiste(
                    BueroTab.entries.map { t -> at.skitag.android.ui.TabEintrag(stringResource(t.titel), t.symbol, punkt = t == BueroTab.CHIPS && leer) },
                    gewaehlt = tab, onWahl = { tab = it },
                )
                Box(Modifier.weight(1f)) {
                    val s = schule
                    if (s == null) at.skitag.android.ui.Laden(Modifier.align(Alignment.Center))
                    else when (BueroTab.entries[tab]) {
                        BueroTab.GRUPPEN -> GruppenListe(modell, s, live, sekunde, offeneGruppe,
                            onOeffnen = { id ->
                                offeneGruppe = if (offeneGruppe == id) null else id
                                live[id]?.lehrer?.let { kameraZiel = KameraZiel(it.lat, it.lng, 15.0) }
                            }, onMelden = ::melden)
                        BueroTab.SCHUELER -> SchuelerListe(modell, s, live, offenerSchueler,
                            onOeffnen = { offenerSchueler = if (offenerSchueler == it) null else it },
                            onZeigen = { la, ln -> kameraZiel = KameraZiel(la, ln, 16.0); scope.launch { sheet.bottomSheetState.partialExpand() } },
                            onMelden = ::melden)
                        BueroTab.CHIPS -> ChipsListe(s)
                    }
                }
            }
        },
    ) {
        val dichte = LocalDensity.current
        Box(Modifier.fillMaxSize()) {
            val k = karte
            if (k != null) WinterKarte(
                karte = k, markierungen = leute, kameraZiel = kameraZiel, modifier = Modifier.fillMaxSize(),
                obenFrei = with(dichte) { 120.dp.roundToPx() }, untenFrei = with(dichte) { peek.roundToPx() }, extra = extra,
                onAntippen = { art, id ->
                    when (art) {
                        "person" -> { offeneGruppe = id.removePrefix("lehrer-"); tab = BueroTab.GRUPPEN.ordinal; scope.launch { sheet.bottomSheetState.expand() } }
                        "chip" -> schule?.alleSchueler?.firstOrNull { it.chip == id }?.let { kind ->
                            offenerSchueler = kind.student; tab = BueroTab.SCHUELER.ordinal; scope.launch { sheet.bottomSheetState.expand() }
                        }
                    }
                },
            ) else Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background))

            Column(Modifier.statusBarsPadding().padding(top = 4.dp)) {
                at.skitag.android.ui.Kopfkarte(
                    kicker = stringResource(R.string.office_title),
                    punkt = if (alarme.isNotEmpty()) Color(0xFFE5322D) else at.skitag.android.ui.tinte3,
                    links = {
                        Row(verticalAlignment = Alignment.Bottom) {
                            Text("$amBerg", style = at.skitag.android.ui.anzeigeStil(46.sp))
                            Text(" " + stringResource(R.string.office_on_hill, schule?.groups?.size ?: 0), style = at.skitag.android.ui.anzeigeStil(20.sp),
                                color = at.skitag.android.ui.tinte2, modifier = Modifier.padding(bottom = 4.dp), maxLines = 1)
                        }
                    },
                ) {
                    Box {
                        at.skitag.android.ui.NamensQuadrat(sitzung.name.take(1).uppercase(), onClick = { menue = true })
                        KontoMenue(
                            offen = menue, onSchliessen = { menue = false },
                            name = sitzung.name, unter = schule?.name ?: "", farbe = SkiFarben.sky,
                            gruppen = listOf(
                                if (sitzung.istFake) listOf(MenuPunkt(stringResource(R.string.office_test_reset), R.drawable.ic_today) { modell.zuruecksetzen() }) else emptyList(),
                                listOf(MenuPunkt(stringResource(R.string.logout_ok), R.drawable.ic_logout) { abmeldenFragen = true }),
                            ),
                        )
                    }
                }
                alarme.values.firstOrNull { it.type == "sos" }?.let { a ->
                    val kind = schule?.alleSchueler?.firstOrNull { it.chip == a.chip }
                    Banner(Color(0xFFE5322D), "SOS · ${kind?.name ?: a.chip}",
                        stringResource(if (a.status == "new") R.string.school_sos_new else R.string.school_sos_coming),
                        knopf = stringResource(R.string.school_show), onKnopf = { kameraZiel = KameraZiel(a.lat, a.lng, 16.0) })
                }
            }
            at.skitag.android.ui.KartenPille(stringResource(R.string.office_all), R.drawable.ic_js_headcount, onClick = { alleZeigen() },
                modifier = Modifier.align(Alignment.BottomEnd).padding(end = 16.dp, bottom = peek + 16.dp))
        }
    }
    // Beim Öffnen alle Gruppen zeigen
    androidx.compose.runtime.LaunchedEffect(live.isNotEmpty()) { if (live.isNotEmpty() && kameraZiel == null) alleZeigen() }

    if (abmeldenFragen) {
        AlertDialog(
            onDismissRequest = { abmeldenFragen = false },
            title = { Text(stringResource(R.string.logout_title)) },
            text = { Text(stringResource(R.string.office_logout_text)) },
            confirmButton = { Button(onClick = { abmeldenFragen = false; onAbmelden() }) { Text(stringResource(R.string.logout_ok)) } },
            dismissButton = { TextButton(onClick = { abmeldenFragen = false }) { Text(stringResource(R.string.cancel)) } },
        )
    }
}

/** Wie viele Kinder im Kreis um den Lehrer sind */
private fun nahe(l: KursLive?, radius: Int) = l?.kinder?.count { abstand(it.lat, it.lng, l.lehrer.lat, l.lehrer.lng) <= radius } ?: 0

// --- Gruppen ------------------------------------------------------------------------------------

@Composable
private fun GruppenListe(
    modell: SchulModell, s: Skischule, live: Map<String, KursLive>, sekunde: Long, offen: String?,
    onOeffnen: (String) -> Unit, onMelden: (String) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var wechseln by remember { mutableStateOf<Schueler?>(null) }
    @Suppress("UNUSED_EXPRESSION") sekunde
    LazyColumn(contentPadding = PaddingValues(vertical = 8.dp)) {
        items(s.groups.entries.toList(), key = { it.key }) { (id, g) ->
            val l = live[id]
            val n = nahe(l, g.radius)
            val ort = l?.lehrer?.let { modell.karte.value?.chipOrt(it) }
            at.skitag.android.ui.Papier(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 5.dp)) { Column {
                ListItem(
                    colors = ohneGrund,
                    modifier = Modifier.clickable { onOeffnen(id) },
                    leadingContent = { at.skitag.android.ui.Avatar(g.teacher, farbe(g.color), 48.dp) },
                    headlineContent = { Text(g.name, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.ExtraBold) },
                    supportingContent = { Text(listOfNotNull(g.teacher, ort, "${stringResource(R.string.school_pickup_title)} ${g.pickup.time}").joinToString(" · ")) },
                    trailingContent = {
                        Text("$n/${g.kids.size}", style = at.skitag.android.ui.anzeigeStil(24.sp),
                            color = if (n < g.kids.size) FARBE_WEG else SkiFarben.ok)
                    },
                )
                AnimatedVisibility(offen == id) {
                    Column(Modifier.padding(start = 8.dp, end = 8.dp, bottom = 12.dp)) {
                        g.phone?.let { tel ->
                            ListItem(colors = ohneGrund, modifier = Modifier.clickable { anrufen(context, tel) },
                                leadingContent = { Symbol(R.drawable.ic_call, null, farbe = SkiFarben.ok) },
                                headlineContent = { Text(g.teacher) }, supportingContent = { Text("${stringResource(R.string.office_teacher)} · $tel") })
                        }
                        if (g.kids.isEmpty()) Fussnote(stringResource(R.string.office_group_empty))
                        g.kids.forEach { k ->
                            val p = l?.kinder?.firstOrNull { it.chip == k.chip }
                            val d = p?.let { abstand(it.lat, it.lng, l.lehrer.lat, l.lehrer.lng) }
                            ListItem(
                                colors = ohneGrund,
                                leadingContent = { KindKreis(k.name, farbe(k.color), 32.dp) },
                                headlineContent = { Text(k.name) },
                                supportingContent = {
                                    Text(if (p == null) stringResource(R.string.office_no_chip)
                                    else "${meterText(d ?: 0.0)} ${stringResource(R.string.office_from_teacher)} · ${p.battery} %",
                                        color = if ((d ?: 0.0) > g.radius) FARBE_WEG else MaterialTheme.colorScheme.onSurfaceVariant)
                                },
                                trailingContent = {
                                    androidx.compose.material3.IconButton(onClick = { wechseln = k }) {
                                        Symbol(R.drawable.ic_group, stringResource(R.string.school_move_btn))
                                    }
                                },
                            )
                        }
                        RouteBox(modell, id)
                    }
                }
            } }
        }
    }
    wechseln?.let { k ->
        GruppeWaehlen(s, k, s.gruppeVon(k.student), onWahl = { ziel ->
            wechseln = null
            scope.launch {
                val a = modell.gruppeWechseln(k, ziel)
                onMelden(if (a.ok) context.getString(R.string.school_moved, k.name, s.groups[ziel]?.name ?: ziel) else a.fehler ?: "")
            }
        }, onAbbrechen = { wechseln = null })
    }
}

/** Letzte Rangliste „Route nachfahren“ der Gruppe */
@Composable
private fun RouteBox(modell: SchulModell, gruppe: String) {
    val routen by modell.routen.collectAsState()
    @Suppress("UNUSED_EXPRESSION") routen
    val r = modell.routenListe(gruppe).firstOrNull { it.runs.isNotEmpty() }
    Surface(Modifier.fillMaxWidth().padding(8.dp), shape = MaterialTheme.shapes.medium, color = FARBE_ROUTE.copy(alpha = 0.08f)) {
        Column(Modifier.padding(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Symbol(R.drawable.ic_route, null, Modifier.size(20.dp), FARBE_ROUTE)
                Spacer(Modifier.width(8.dp))
                Text(r?.name ?: stringResource(R.string.office_route_title), fontWeight = FontWeight.SemiBold)
            }
            if (r == null) Text(stringResource(R.string.office_route_none), style = MaterialTheme.typography.bodySmall)
            else modell.ergebnisse(r, gruppe).take(5).forEach { w ->
                Row(Modifier.fillMaxWidth().padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(w.place?.let { "$it." } ?: "–", Modifier.width(28.dp), fontWeight = FontWeight.Bold)
                    Text(w.name, Modifier.weight(1f))
                    Text(if (w.state == "finished") abweichung(w.deviation) else stringResource(R.string.route_rank_riding, (w.progress * 100).toInt()),
                        style = MaterialTheme.typography.labelLarge)
                }
            }
        }
    }
}

// --- Schüler ------------------------------------------------------------------------------------

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SchuelerListe(
    modell: SchulModell, s: Skischule, live: Map<String, KursLive>, offen: String?,
    onOeffnen: (String) -> Unit, onZeigen: (Double, Double) -> Unit, onMelden: (String) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var suche by rememberSaveable { mutableStateOf("") }
    var neu by remember { mutableStateOf(false) }
    var wechseln by remember { mutableStateOf<Schueler?>(null) }
    var chipFuer by remember { mutableStateOf<Schueler?>(null) }
    val bestand = remember(s) { FakeSchule.bestand(s) }
    val freie = bestand.filter { it.status == "free" || it.status == "charging" }.sortedByDescending { it.battery ?: 0 }

    val alle = s.groups.flatMap { (gid, g) -> g.kids.map { gid to it } }
    val q = suche.trim().lowercase()
    val treffer = if (q.isEmpty()) alle else alle.filter { (_, k) ->
        listOfNotNull(k.name, k.parent?.name, k.parent?.phone, k.chip).any { it.lowercase().contains(q) }
    }

    LazyColumn(contentPadding = PaddingValues(bottom = 24.dp)) {
        item {
            Row(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                at.skitag.android.ui.SuchFeld(suche, { suche = it }, stringResource(R.string.office_search), Modifier.weight(1f))
                Spacer(Modifier.width(8.dp))
                at.skitag.android.ui.PillenKnopf(stringResource(R.string.office_new_short), onClick = { neu = true }, symbol = R.drawable.ic_add)
            }
        }
        if (treffer.isEmpty()) item { Fussnote(stringResource(R.string.office_search_none)) }
        itemsIndexed(treffer, key = { _, t -> t.second.student }) { i, (gid, k) ->
            val g = s.groups.getValue(gid)
            val p = k.chip?.let { c -> live[gid]?.kinder?.firstOrNull { it.chip == c } }
            val ort = p?.let { modell.karte.value?.chipOrt(it) }
            val kartenForm = androidx.compose.foundation.shape.RoundedCornerShape(24.dp)
            Column(Modifier.padding(horizontal = 16.dp, vertical = 5.dp).schatten1(kartenForm).clip(kartenForm).background(at.skitag.android.ui.papier)) {
                ListItem(
                    colors = ohneGrund,
                    modifier = Modifier.clickable { onOeffnen(k.student) },
                    leadingContent = { KindKreis(k.name, farbe(k.color), 48.dp) },
                    headlineContent = {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(k.name, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.ExtraBold)
                            k.age?.let { Text("  " + stringResource(R.string.school_age, it), color = MaterialTheme.colorScheme.onSurfaceVariant) }
                            if (k.note != null) { Spacer(Modifier.width(6.dp)); Symbol(R.drawable.ic_warning, null, Modifier.size(16.dp), SkiFarben.sun) }
                        }
                    },
                    supportingContent = { Text(listOfNotNull(g.name, ort ?: if (k.chip == null) stringResource(R.string.office_no_chip) else null).joinToString(" · "), maxLines = 1,
                        overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis) },
                    trailingContent = { at.skitag.android.ui.StatusPille(g.name, farbe(g.color)) },
                )
                AnimatedVisibility(offen == k.student) {
                    Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        k.note?.let { KindHinweis(it) }
                        Fakt(stringResource(R.string.school_level), k.level.ifBlank { "–" })
                        Fakt(stringResource(R.string.office_teacher), g.teacher)
                        Fakt(stringResource(R.string.ops_fact_chip), k.chip ?: stringResource(R.string.office_no_chip))
                        k.parent?.let { ElternZeile(it, context) }
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            AssistChip(onClick = { wechseln = k }, label = { Text(stringResource(R.string.school_move_btn)) },
                                leadingIcon = { Symbol(R.drawable.ic_group, null, Modifier.size(18.dp)) })
                            AssistChip(onClick = { chipFuer = k }, label = { Text(stringResource(if (k.chip != null) R.string.office_chip_swap else R.string.office_chip_give)) },
                                leadingIcon = { Symbol(R.drawable.ic_battery_5_bar, null, Modifier.size(18.dp)) })
                            AssistChip(onClick = { p?.let { onZeigen(it.lat, it.lng) } }, enabled = p != null, label = { Text(stringResource(R.string.school_show)) },
                                leadingIcon = { Symbol(R.drawable.ic_my_location, null, Modifier.size(18.dp)) })
                        }
                    }
                }
            }
        }
    }

    if (neu) {
        SchuelerFormular(
            titel = stringResource(R.string.office_new),
            text = stringResource(R.string.office_new_text),
            ok = stringResource(R.string.office_new_ok),
            gruppen = s.groups.map { (id, g) -> id to g.name },
            chips = freie.filter { it.status == "free" }.map { it.chip to "${it.chip.removePrefix("CHIP-")} · ${it.battery ?: "?"} %" },
            mitHinweis = true,
            onSpeichern = { n ->
                modell.schuelerNeu(n.gruppe ?: s.groups.keys.first(), n.name, n.alter, n.koennen,
                    Eltern(n.eltern.ifBlank { "–" }, n.telefon.trim()), n.chip, n.hinweis)
            },
            onFertig = { n ->
                neu = false
                if (n != null) onMelden(context.getString(R.string.office_new_done, n.name.trim(), s.groups[n.gruppe]?.name ?: ""))
            },
        )
    }
    wechseln?.let { k ->
        GruppeWaehlen(s, k, s.gruppeVon(k.student), onWahl = { ziel ->
            wechseln = null
            scope.launch {
                val a = modell.gruppeWechseln(k, ziel)
                onMelden(if (a.ok) context.getString(R.string.school_moved, k.name, s.groups[ziel]?.name ?: ziel) else a.fehler ?: "")
            }
        }, onAbbrechen = { wechseln = null })
    }
    chipFuer?.let { k ->
        val optionen = freie.map { Wahl(it.chip, it.chip, "${chipStatus(it.status)} · ${it.battery ?: "?"} %") } +
            (if (k.chip != null) listOf(Wahl("", context.getString(R.string.office_chip_remove), context.getString(R.string.office_chip_remove_sub))) else emptyList())
        AuswahlDialog(
            titel = stringResource(R.string.office_chip_title, k.name), text = stringResource(R.string.office_chip_text), optionen = optionen,
            onWahl = { c ->
                chipFuer = null
                scope.launch {
                    val a = modell.chipSetzen(k, c.ifEmpty { null })
                    onMelden(if (a.ok) context.getString(R.string.office_chip_done, k.name) else a.fehler ?: "")
                }
            },
            onAbbrechen = { chipFuer = null },
        )
    }
}

@Composable
private fun chipStatus(status: String) = stringResource(when (status) {
    "assigned" -> R.string.office_stock_assigned
    "charging" -> R.string.office_stock_charging
    "lost" -> R.string.office_stock_lost
    else -> R.string.office_stock_free
})

private fun statusFarbe(status: String) = when (status) {
    "assigned" -> SkiFarben.sky
    "charging" -> SkiFarben.ok
    "lost" -> FARBE_WEG
    else -> SkiFarben.ink
}

// --- Chips --------------------------------------------------------------------------------------

@Composable
private fun ChipsListe(s: Skischule) {
    var filter by rememberSaveable { mutableStateOf<String?>(null) }
    val bestand = remember(s) { FakeSchule.bestand(s) }
    val zahl = bestand.groupingBy { it.status }.eachCount()
    val liste = if (filter == null) bestand else bestand.filter { it.status == filter }

    LazyColumn(contentPadding = PaddingValues(bottom = 24.dp)) {
        item {
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("assigned", "charging", "free", "lost").forEach { st ->
                    val aktiv = filter == st
                    at.skitag.android.ui.Papier(Modifier.weight(1f), farbe = if (aktiv) MaterialTheme.colorScheme.primary else at.skitag.android.ui.papier,
                        onClick = { filter = if (aktiv) null else st }) {
                        Column(Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
                            Text("${zahl[st] ?: 0}", style = at.skitag.android.ui.anzeigeStil(30.sp),
                                color = if (aktiv) MaterialTheme.colorScheme.onPrimary else statusFarbe(st).let { if (it == SkiFarben.ink) MaterialTheme.colorScheme.onSurface else it })
                            Text(chipStatus(st), style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold,
                                color = if (aktiv) MaterialTheme.colorScheme.onPrimary else at.skitag.android.ui.tinte3, maxLines = 1)
                        }
                    }
                }
            }
            val verloren = zahl["lost"] ?: 0
            if (verloren > 0) Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp).clip(androidx.compose.foundation.shape.RoundedCornerShape(20.dp))
                    .background(SkiFarben.sunSoft).padding(16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Symbol(R.drawable.ic_warning, null, Modifier.size(22.dp), SkiFarben.sunDeep); Spacer(Modifier.width(12.dp))
                Text(stringResource(R.string.office_stock_lost_hint, verloren), color = SkiFarben.sunDeep, fontWeight = FontWeight.Bold)
            }
        }
        if (filter == null && s.stations.isNotEmpty()) {
            item { Ueberschrift(stringResource(R.string.office_stations)) }
            itemsIndexed(s.stations, key = { _, st -> st.id }) { i, st ->
                val drin = s.chips.filter { it.station == st.id && it.status == "charging" }
                val voll = drin.count { (it.battery ?: 0) >= 95 }
                at.skitag.android.ui.Papier(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 5.dp)) {
                    Column(Modifier.padding(16.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(Modifier.size(52.dp).background(SkiFarben.ok.copy(alpha = 0.14f), androidx.compose.foundation.shape.RoundedCornerShape(16.dp)), contentAlignment = Alignment.Center) {
                                Symbol(R.drawable.ic_battery_5_bar, null, Modifier.size(24.dp), SkiFarben.ok)
                            }
                            Spacer(Modifier.width(14.dp))
                            Column(Modifier.weight(1f)) {
                                Text(st.name, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.ExtraBold)
                                Text(stringResource(R.string.office_station_fill, drin.size, st.slots, voll), color = at.skitag.android.ui.tinte3, maxLines = 1,
                                    overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                            }
                        }
                        Spacer(Modifier.height(12.dp))
                        // Fächer der Ladestation wie in der Browser-App: grün belegt, sonst leer
                        (0 until st.slots).chunked(12).forEach { reihe ->
                            Row(Modifier.fillMaxWidth().padding(vertical = 3.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                reihe.forEach { n ->
                                    val belegt = n < drin.size
                                    Box(Modifier.weight(1f).height(18.dp).clip(androidx.compose.foundation.shape.RoundedCornerShape(6.dp))
                                        .background(if (belegt) SkiFarben.ok.copy(alpha = 0.5f) else at.skitag.android.ui.eis))
                                }
                                repeat(12 - reihe.size) { Spacer(Modifier.weight(1f)) }
                            }
                        }
                    }
                }
            }
            item { Ueberschrift(stringResource(R.string.office_stock_all, bestand.size)) }
        }
        itemsIndexed(liste, key = { _, c -> c.chip }) { i, c -> ChipZeile(c, s, i, liste.size) }
    }
}

@Composable
private fun ChipZeile(c: BestandZeile, s: Skischule, i: Int = 0, n: Int = 1) {
    val wer = c.name ?: c.teacher?.let { "${stringResource(R.string.office_teacher)} $it" }
    val wo = c.station?.let { id -> s.stations.firstOrNull { it.id == id }?.name }
    val f = statusFarbe(c.status).let { if (it == SkiFarben.ink) MaterialTheme.colorScheme.onSurface else it }
    ListItem(
        colors = ohneGrund,
        modifier = Modifier.segment(i, n, farbe = at.skitag.android.ui.papier),
        leadingContent = {
            Box(Modifier.width(64.dp).height(42.dp).background(f.copy(alpha = 0.12f), androidx.compose.foundation.shape.RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) {
                Text(c.chip.takeLast(4), style = at.skitag.android.ui.anzeigeStil(20.sp), color = f)
            }
        },
        headlineContent = { Text(listOfNotNull(wer, c.group?.let { s.groups[it]?.name }).joinToString(" · ").ifBlank { c.chip }, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.ExtraBold) },
        supportingContent = { Text(listOfNotNull(chipStatus(c.status), wo, c.note).joinToString(" · "), color = at.skitag.android.ui.tinte3) },
        trailingContent = { c.battery?.let { Text("$it %", style = MaterialTheme.typography.labelMedium) } },
    )
}
