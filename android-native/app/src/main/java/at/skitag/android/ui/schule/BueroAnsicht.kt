package at.skitag.android.ui.schule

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
import at.skitag.android.ui.SkiFarben
import at.skitag.android.ui.Symbol
import at.skitag.android.ui.karte.AlarmPunkt
import at.skitag.android.ui.karte.FlottenPunkt
import at.skitag.android.ui.karte.KameraZiel
import at.skitag.android.ui.karte.KartenExtra
import at.skitag.android.ui.karte.Markierung
import at.skitag.android.ui.karte.WinterKarte
import kotlinx.coroutines.launch

private enum class BueroTab(val titel: Int, val symbol: Int) {
    GRUPPEN(R.string.office_tab_groups, R.drawable.ic_group),
    SCHUELER(R.string.office_tab_students, R.drawable.ic_person),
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
        snackbarHost = { SnackbarHost(snackbar) },
        sheetContent = {
            Column(Modifier.fillMaxWidth().height(sheetHoehe)) {
                PrimaryTabRow(selectedTabIndex = tab, containerColor = Color.Transparent) {
                    BueroTab.entries.forEach { t ->
                        Tab(selected = tab == t.ordinal, onClick = { tab = t.ordinal }, text = { Text(stringResource(t.titel)) }, icon = { Symbol(t.symbol, null) })
                    }
                }
                Box(Modifier.weight(1f)) {
                    val s = schule
                    if (s == null) CircularProgressIndicator(Modifier.align(Alignment.Center))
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

            Column(Modifier.statusBarsPadding().padding(12.dp)) {
                Surface(Modifier.fillMaxWidth(), shape = MaterialTheme.shapes.extraLarge, color = SkiFarben.night.copy(alpha = 0.92f), contentColor = Color.White, shadowElevation = 6.dp) {
                    Row(Modifier.padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(stringResource(R.string.office_title), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                            Text("$amBerg " + stringResource(R.string.office_on_hill, schule?.groups?.size ?: 0), style = MaterialTheme.typography.bodySmall, color = SkiFarben.nightText)
                        }
                        Surface(onClick = { alleZeigen() }, shape = CircleShape, color = Color.White.copy(alpha = 0.12f)) {
                            Box(Modifier.size(40.dp), contentAlignment = Alignment.Center) { Symbol(R.drawable.ic_map, stringResource(R.string.school_show_group)) }
                        }
                        Spacer(Modifier.width(8.dp))
                        Box {
                            Surface(onClick = { menue = true }, shape = CircleShape, color = SkiFarben.sky) {
                                Box(Modifier.size(40.dp), contentAlignment = Alignment.Center) { Text(sitzung.name.take(1), fontWeight = FontWeight.Bold) }
                            }
                            DropdownMenu(expanded = menue, onDismissRequest = { menue = false }) {
                                Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
                                    Text(sitzung.name, fontWeight = FontWeight.Bold)
                                    Text(schule?.name ?: "", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                HorizontalDivider()
                                if (sitzung.istFake) DropdownMenuItem(text = { Text(stringResource(R.string.office_test_reset)) },
                                    leadingIcon = { Symbol(R.drawable.ic_today, null) }, onClick = { menue = false; modell.zuruecksetzen() })
                                DropdownMenuItem(text = { Text(stringResource(R.string.logout_ok)) }, leadingIcon = { Symbol(R.drawable.ic_logout, null) },
                                    onClick = { menue = false; abmeldenFragen = true })
                            }
                        }
                    }
                }
                alarme.values.firstOrNull { it.type == "sos" }?.let { a ->
                    val kind = schule?.alleSchueler?.firstOrNull { it.chip == a.chip }
                    Banner(Color(0xFFE5322D), "SOS · ${kind?.name ?: a.chip}",
                        stringResource(if (a.status == "new") R.string.school_sos_new else R.string.school_sos_coming),
                        knopf = stringResource(R.string.school_show), onKnopf = { kameraZiel = KameraZiel(a.lat, a.lng, 16.0) })
                }
            }
            SmallFloatingActionButton(
                onClick = { alleZeigen() }, containerColor = MaterialTheme.colorScheme.surface,
                modifier = Modifier.align(Alignment.BottomEnd).padding(end = 16.dp, bottom = peek + 16.dp),
            ) { Symbol(R.drawable.ic_my_location, null) }
        }
    }
    // Beim Öffnen alle Gruppen zeigen
    androidx.compose.runtime.LaunchedEffect(live.isNotEmpty()) { if (live.isNotEmpty() && kameraZiel == null) alleZeigen() }

    if (abmeldenFragen) {
        AlertDialog(
            onDismissRequest = { abmeldenFragen = false },
            title = { Text(stringResource(R.string.logout_title)) },
            text = { Text(stringResource(R.string.office_logout_text)) },
            confirmButton = { TextButton(onClick = { abmeldenFragen = false; onAbmelden() }) { Text(stringResource(R.string.logout_ok)) } },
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
            Card(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 4.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer)) {
                ListItem(
                    colors = ohneGrund,
                    modifier = Modifier.clickable { onOeffnen(id) },
                    leadingContent = { KindKreis(g.teacher, farbe(g.color)) },
                    headlineContent = { Text(g.name, fontWeight = FontWeight.SemiBold) },
                    supportingContent = { Text(listOfNotNull(g.teacher, ort, "${stringResource(R.string.school_pickup_title)} ${g.pickup.time}").joinToString(" · ")) },
                    trailingContent = {
                        Text("$n/${g.kids.size}", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold,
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
            }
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
                OutlinedTextField(suche, { suche = it }, placeholder = { Text(stringResource(R.string.office_search)) }, singleLine = true,
                    leadingIcon = { Symbol(R.drawable.ic_search, null) }, modifier = Modifier.weight(1f))
                Spacer(Modifier.width(8.dp))
                FilledTonalButton(onClick = { neu = true }) {
                    Symbol(R.drawable.ic_add, null, Modifier.size(18.dp)); Spacer(Modifier.width(4.dp)); Text(stringResource(R.string.office_new).substringBefore(' '))
                }
            }
        }
        if (treffer.isEmpty()) item { Fussnote(stringResource(R.string.office_search_none)) }
        items(treffer, key = { it.second.student }) { (gid, k) ->
            val g = s.groups.getValue(gid)
            val p = k.chip?.let { c -> live[gid]?.kinder?.firstOrNull { it.chip == c } }
            val ort = p?.let { modell.karte.value?.chipOrt(it) }
            Column {
                ListItem(
                    colors = ohneGrund,
                    modifier = Modifier.clickable { onOeffnen(k.student) },
                    leadingContent = { KindKreis(k.name, farbe(k.color)) },
                    headlineContent = {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(k.name, fontWeight = FontWeight.SemiBold)
                            k.age?.let { Text("  " + stringResource(R.string.school_age, it), color = MaterialTheme.colorScheme.onSurfaceVariant) }
                            if (k.note != null) { Spacer(Modifier.width(6.dp)); Symbol(R.drawable.ic_warning, null, Modifier.size(16.dp), SkiFarben.sun) }
                        }
                    },
                    supportingContent = { Text(listOfNotNull(g.name, ort ?: if (k.chip == null) stringResource(R.string.office_no_chip) else null).joinToString(" · ")) },
                    trailingContent = { Box(Modifier.size(12.dp).background(farbe(g.color), CircleShape)) },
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
                HorizontalDivider(Modifier.padding(start = 72.dp))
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
    "charging" -> SkiFarben.sun
    "lost" -> Color(0xFFE5322D)
    else -> SkiFarben.ok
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
            Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("assigned", "charging", "free", "lost").forEach { st ->
                    val aktiv = filter == st
                    Surface(
                        onClick = { filter = if (aktiv) null else st }, modifier = Modifier.weight(1f), shape = MaterialTheme.shapes.large,
                        color = if (aktiv) statusFarbe(st) else statusFarbe(st).copy(alpha = 0.12f),
                    ) {
                        Column(Modifier.padding(horizontal = 10.dp, vertical = 10.dp)) {
                            Text("${zahl[st] ?: 0}", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold,
                                color = if (aktiv) Color.White else statusFarbe(st))
                            Text(chipStatus(st), style = MaterialTheme.typography.labelMedium, color = if (aktiv) Color.White else MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
            val verloren = zahl["lost"] ?: 0
            if (verloren > 0) Fussnote(stringResource(R.string.office_stock_lost_hint, verloren))
        }
        if (filter == null && s.stations.isNotEmpty()) {
            item { Ueberschrift(stringResource(R.string.office_stations)) }
            items(s.stations, key = { it.id }) { st ->
                val drin = s.chips.filter { it.station == st.id && it.status == "charging" }
                val voll = drin.count { (it.battery ?: 0) >= 95 }
                ListItem(
                    colors = ohneGrund,
                    leadingContent = { Symbol(R.drawable.ic_battery_5_bar, null, farbe = SkiFarben.sun) },
                    headlineContent = { Text(st.name, fontWeight = FontWeight.SemiBold) },
                    supportingContent = {
                        Column {
                            Text(stringResource(R.string.office_station_fill, drin.size, st.slots, voll))
                            Spacer(Modifier.height(6.dp))
                            LinearProgressIndicator(progress = { drin.size.toFloat() / st.slots }, modifier = Modifier.fillMaxWidth(), color = SkiFarben.sun)
                        }
                    },
                )
            }
            item { Ueberschrift(stringResource(R.string.office_stock_all, bestand.size)) }
        }
        items(liste, key = { it.chip }) { c -> ChipZeile(c, s) }
    }
}

@Composable
private fun ChipZeile(c: BestandZeile, s: Skischule) {
    val wer = c.name ?: c.teacher?.let { "${stringResource(R.string.office_teacher)} $it" }
    val wo = c.station?.let { id -> s.stations.firstOrNull { it.id == id }?.name }
    ListItem(
        colors = ohneGrund,
        leadingContent = { Box(Modifier.size(12.dp).background(statusFarbe(c.status), CircleShape)) },
        headlineContent = { Text(c.chip, fontWeight = FontWeight.SemiBold) },
        supportingContent = { Text(listOfNotNull(chipStatus(c.status), wer, c.group?.let { s.groups[it]?.name }, wo, c.note).joinToString(" · ")) },
        trailingContent = { c.battery?.let { Text("$it %", style = MaterialTheme.typography.labelMedium) } },
    )
}
