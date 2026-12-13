package at.skitag.android.ui.gast

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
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
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.IconButton
import androidx.compose.material3.LargeTopAppBar
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import at.skitag.android.R
import at.skitag.android.data.Gruppe
import at.skitag.android.data.Position
import at.skitag.android.data.Sitzung
import at.skitag.android.data.SkiKarte
import at.skitag.android.data.TagStand
import at.skitag.android.data.Wetter
import at.skitag.android.data.abstand
import at.skitag.android.data.meterText
import at.skitag.android.ui.SkiFarben
import at.skitag.android.ui.Symbol
import at.skitag.android.ui.farbeAus
import java.util.Locale

/**
 * Gerüst für die Tabs: großer flexibler Titel (Material 3 Expressive) mit Untertitel,
 * der beim Scrollen kleiner wird, rechts der Chip-Knopf als runde Tonfläche.
 */
@OptIn(ExperimentalMaterial3Api::class, androidx.compose.material3.ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun TabSeite(titel: String, onChip: () -> Unit, untertitel: String? = null, inhalt: @Composable (PaddingValues) -> Unit) {
    val verhalten = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
    Scaffold(
        modifier = Modifier.nestedScroll(verhalten.nestedScrollConnection),
        topBar = {
            androidx.compose.material3.LargeFlexibleTopAppBar(
                title = { Text(titel, fontWeight = FontWeight.ExtraBold) },
                subtitle = untertitel?.let { { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant) } },
                actions = {
                    androidx.compose.material3.FilledTonalIconButton(
                        onClick = onChip,
                        shapes = androidx.compose.material3.IconButtonDefaults.shapes(),
                        modifier = Modifier.padding(end = 8.dp),
                    ) { Symbol(R.drawable.ic_battery_5_bar, stringResource(R.string.chip_menu)) }
                },
                scrollBehavior = verhalten,
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background, scrolledContainerColor = MaterialTheme.colorScheme.background),
            )
        },
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = androidx.compose.foundation.layout.WindowInsets(0),
    ) { inhalt(it) }
}

// --- Gruppe ------------------------------------------------------------------------------------

@Composable
fun GruppenTab(
    sitzung: Sitzung,
    gruppe: Gruppe?,
    positionen: Map<String, Position>,
    onZeigen: (Position) -> Unit,
    onVibrieren: (chip: String?, name: String) -> Unit,
    onChip: () -> Unit,
) {
    var frage by remember { mutableStateOf<Pair<String?, String>?>(null) }
    var filter by remember { mutableStateOf("alle") }
    val ich = sitzung.chip?.let { positionen[it] }
    TabSeite(gruppe?.name ?: stringResource(R.string.group_title), onChip, gruppe?.let { stringResource(R.string.group_lead, it.members.size) }) { innen ->
        if (gruppe == null) {
            Text(stringResource(R.string.group_none), Modifier.padding(innen).padding(24.dp), style = MaterialTheme.typography.bodyLarge)
            return@TabSeite
        }
        val andere = gruppe.members.filter { it.chip != sitzung.chip }
        val gezeigt = andere.filter { !(filter == "kinder" && !it.kid) }
        LazyColumn(contentPadding = innen, modifier = Modifier.fillMaxSize()) {
            item {
                at.skitag.android.ui.VerbundeneWahl(
                    optionen = listOf(at.skitag.android.ui.Wahl("Alle", R.drawable.ic_group), at.skitag.android.ui.Wahl("Kinder")),
                    gewaehlt = if (filter == "kinder") 1 else 0,
                    onWahl = { filter = if (it == 1) "kinder" else "alle" },
                    modifier = Modifier.padding(horizontal = 16.dp).padding(bottom = 12.dp).fillMaxWidth(0.62f),
                )
            }
            itemsIndexed(gezeigt, key = { _, m -> m.chip }) { i, m ->
                val p = positionen[m.chip]
                val weg = if (p != null && ich != null) abstand(ich.lat, ich.lng, p.lat, p.lng) else null
                val status = when {
                    p == null -> stringResource(R.string.group_no_signal)
                    p.kind == "lift" -> stringResource(R.string.group_on_lift)
                    p.kind == "piste" -> stringResource(R.string.group_on_piste)
                    else -> stringResource(R.string.group_still)
                }
                at.skitag.android.ui.SegZeile(
                    i, gezeigt.size,
                    onClick = { p?.let(onZeigen) },
                    headlineContent = {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(m.name, fontWeight = FontWeight.SemiBold)
                            if (m.kid) {
                                Spacer(Modifier.width(8.dp))
                                Text(
                                    stringResource(R.string.group_kid),
                                    style = MaterialTheme.typography.labelSmall,
                                    modifier = Modifier.background(MaterialTheme.colorScheme.tertiaryContainer, CircleShape).padding(horizontal = 8.dp, vertical = 2.dp),
                                    color = MaterialTheme.colorScheme.onTertiaryContainer,
                                )
                            }
                        }
                    },
                    supportingContent = {
                        Text(
                            listOfNotNull(status, weg?.let { stringResource(R.string.group_away, meterText(it)) }, p?.let { "${it.battery} %" }).joinToString(" · "),
                            color = if ((weg ?: 0.0) > 1500) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    },
                    leadingContent = { at.skitag.android.ui.Avatar(m.name, farbeAus(m.color), keks = m.kid) },
                    trailingContent = {
                        androidx.compose.material3.FilledTonalIconButton(onClick = { frage = m.chip to m.name }, shapes = androidx.compose.material3.IconButtonDefaults.shapes()) {
                            Symbol(R.drawable.ic_vibration, stringResource(R.string.group_signal))
                        }
                    },
                )
            }
            item {
                Button(
                    onClick = { frage = null to "" },
                    modifier = Modifier.padding(16.dp).fillMaxWidth().height(56.dp),
                    shapes = androidx.compose.material3.ButtonDefaults.shapes(),
                    colors = androidx.compose.material3.ButtonDefaults.buttonColors(containerColor = SkiFarben.sky, contentColor = Color.White),
                ) {
                    Symbol(R.drawable.ic_vibration, null)
                    Spacer(Modifier.width(8.dp))
                    Text(stringResource(R.string.group_signal_all))
                }
            }
        }
    }
    frage?.let { (chip, name) ->
        AlertDialog(
            onDismissRequest = { frage = null },
            icon = { Symbol(R.drawable.ic_vibration, null) },
            title = { Text(if (chip == null) stringResource(R.string.group_signal_all_title) else stringResource(R.string.group_signal_title, name)) },
            text = { Text(stringResource(if (chip == null) R.string.group_signal_all_text else R.string.group_signal_text)) },
            confirmButton = { Button(onClick = { frage = null; onVibrieren(chip, name) }) { Text(stringResource(R.string.group_signal_ok)) } },
            dismissButton = { TextButton(onClick = { frage = null }) { Text(stringResource(R.string.cancel)) } },
        )
    }
}

// --- Mein Tag ------------------------------------------------------------------------------------

@Composable
fun MeinTagTab(tag: TagStand, karte: SkiKarte?, onStart: () -> Unit, onChip: () -> Unit) {
    TabSeite(stringResource(R.string.tab_day), onChip) { innen ->
        LazyColumn(contentPadding = innen, modifier = Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                Card(
                    Modifier.padding(horizontal = 16.dp).fillMaxWidth(),
                    shape = MaterialTheme.shapes.extraLarge,
                    colors = CardDefaults.cardColors(
                        containerColor = if (androidx.compose.foundation.isSystemInDarkTheme()) MaterialTheme.colorScheme.surfaceContainerHigh else SkiFarben.night,
                        contentColor = Color.White,
                    ),
                ) {
                    Column(Modifier.padding(20.dp)) {
                        if (!tag.laeuft && !tag.beendet) {
                            Text(stringResource(R.string.day_title), style = MaterialTheme.typography.headlineSmall)
                            Spacer(Modifier.height(6.dp))
                            Text(stringResource(R.string.day_lead), color = SkiFarben.nightMuted)
                            Spacer(Modifier.height(16.dp))
                            Button(onClick = onStart, colors = ButtonDefaults.buttonColors(containerColor = SkiFarben.sun, contentColor = Color.White)) {
                                Symbol(R.drawable.ic_play_arrow, null)
                                Spacer(Modifier.width(6.dp))
                                Text(stringResource(R.string.day_start))
                            }
                            return@Column
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(Modifier.size(10.dp).background(if (tag.laeuft) SkiFarben.ok else SkiFarben.ink3, CircleShape))
                            Spacer(Modifier.width(8.dp))
                            Text(stringResource(if (tag.laeuft) R.string.day_started else R.string.day_ended), style = MaterialTheme.typography.labelLarge)
                        }
                        Spacer(Modifier.height(12.dp))
                        Row {
                            GrosseZahl("${tag.abfahrten}", stringResource(R.string.day_runs), Modifier.weight(1f))
                            GrosseZahl("${tag.hoehenmeter}", stringResource(R.string.day_descent), Modifier.weight(1f), einheit = "m")
                        }
                        HorizontalDivider(Modifier.padding(vertical = 14.dp), color = Color.White.copy(alpha = 0.12f))
                        Row {
                            KleineZahl(String.format(Locale.GERMAN, "%.1f km", tag.pistenMeter / 1000), stringResource(R.string.day_km), Modifier.weight(1f))
                            KleineZahl("${tag.liftfahrten}", stringResource(R.string.day_lifts), Modifier.weight(1f))
                            KleineZahl(dauerText(tag.minutenUnterwegs), stringResource(R.string.day_time), Modifier.weight(1f))
                        }
                        tag.gerade?.takeIf { tag.laeuft }?.let { p ->
                            Spacer(Modifier.height(14.dp))
                            val name = karte?.let { k -> k.edges.firstOrNull { it.kind == p.kind && it.ref == p.ref }?.let(k::nameVon) }
                            Text(
                                when {
                                    p.kind == "lift" && name != null -> stringResource(R.string.day_on_lift, name)
                                    p.kind == "piste" && name != null -> stringResource(R.string.day_on_piste, name)
                                    p.speed < 0.5 -> stringResource(R.string.day_standing)
                                    else -> ""
                                },
                                style = MaterialTheme.typography.titleMedium,
                            )
                        }
                    }
                }
            }
            if (tag.laeuft || tag.beendet) {
                item {
                    Card(Modifier.padding(horizontal = 16.dp).fillMaxWidth(), shape = MaterialTheme.shapes.extraLarge, colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                        Column(Modifier.padding(20.dp)) {
                            Text(stringResource(R.string.day_profile), style = MaterialTheme.typography.titleLarge)
                            Spacer(Modifier.height(12.dp))
                            if (tag.profil.size < 3) {
                                Text(stringResource(R.string.day_no_profile), color = MaterialTheme.colorScheme.onSurfaceVariant)
                            } else {
                                Hoehenprofil(tag.profil, Modifier.fillMaxWidth().height(120.dp))
                                Text(
                                    "${stringResource(R.string.day_max_alt)}: ${tag.maxHoehe} m",
                                    style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(top = 8.dp),
                                )
                            }
                        }
                    }
                }
                if (tag.laeufe.isNotEmpty()) {
                    item { at.skitag.android.ui.BlockTitel(stringResource(R.string.day_run_list)) }
                    val liste = tag.laeufe.reversed()
                    itemsIndexed(liste, key = { _, l -> l.nr }) { i, l ->
                        at.skitag.android.ui.SegZeile(
                            i, liste.size,
                            headlineContent = { Text(l.name ?: "${stringResource(R.string.day_run)} ${l.nr}") },
                            supportingContent = { Text("${meterText(l.meter)} · ${l.hoehenmeter} Hm") },
                            leadingContent = { Box(Modifier.size(14.dp).background(SkiFarben.piste(l.farbe), CircleShape)) },
                            trailingContent = { if (tag.laeuft && l.nr == tag.abfahrten) Text(stringResource(R.string.day_run_now), color = MaterialTheme.colorScheme.tertiary) },
                        )
                    }
                }
            }
        }
    }
}

private fun dauerText(minuten: Long) = if (minuten < 60) "$minuten min" else "${minuten / 60}:%02d h".format(minuten % 60)

@Composable
private fun GrosseZahl(wert: String, titel: String, modifier: Modifier, einheit: String? = null) {
    Column(modifier) {
        Row(verticalAlignment = Alignment.Bottom) {
            Text(wert, style = MaterialTheme.typography.displayMedium)
            einheit?.let { Text(" $it", style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(bottom = 8.dp)) }
        }
        Text(titel, color = SkiFarben.nightMuted)
    }
}

@Composable
private fun KleineZahl(wert: String, titel: String, modifier: Modifier) {
    Column(modifier) {
        Text(wert, style = MaterialTheme.typography.titleLarge)
        Text(titel, style = MaterialTheme.typography.bodySmall, color = SkiFarben.nightMuted)
    }
}

@Composable
private fun Hoehenprofil(werte: List<Int>, modifier: Modifier) {
    val farbe = MaterialTheme.colorScheme.secondary
    Canvas(modifier) {
        val min = werte.min().toFloat()
        val max = maxOf(werte.max().toFloat(), min + 50)
        fun pt(i: Int) = Offset(i * size.width / (werte.size - 1), size.height - (werte[i] - min) / (max - min) * size.height)
        val linie = Path().apply { werte.indices.forEach { i -> val p = pt(i); if (i == 0) moveTo(p.x, p.y) else lineTo(p.x, p.y) } }
        val flaeche = Path().apply { addPath(linie); lineTo(size.width, size.height); lineTo(0f, size.height); close() }
        drawPath(flaeche, farbe.copy(alpha = 0.15f))
        drawPath(linie, farbe, style = Stroke(width = 3.dp.toPx()))
    }
}

// --- Wetter ------------------------------------------------------------------------------------

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WetterTab(wetter: Wetter?, onNeu: () -> Unit, onChip: () -> Unit) {
    TabSeite(stringResource(R.string.weather_title), onChip) { innen ->
        if (wetter == null) {
            Text(stringResource(R.string.weather_unavailable), Modifier.padding(innen).padding(24.dp))
            return@TabSeite
        }
        var laedt by remember { mutableStateOf(false) }
        PullToRefreshBox(isRefreshing = laedt, onRefresh = { onNeu() }, modifier = Modifier.padding(innen)) {
            LazyColumn(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(bottom = 24.dp)) {
                item {
                    val b = wetter.berg
                    Card(Modifier.padding(horizontal = 16.dp).fillMaxWidth(), shape = MaterialTheme.shapes.extraLarge,
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer)) {
                        Row(Modifier.padding(20.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text("${b.name} · ${b.ele} m", style = MaterialTheme.typography.labelLarge)
                                Text("${b.temp}°", style = MaterialTheme.typography.displayLarge)
                                b.gefuehlt?.let { Text(stringResource(R.string.weather_feels, "$it°")) }
                            }
                            Symbol(wetterSymbol(b.zustand), null, Modifier.size(72.dp))
                        }
                    }
                }
                item {
                    Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        wetter.stunden.forEach { s ->
                            Card(shape = MaterialTheme.shapes.large, colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                                Column(Modifier.padding(horizontal = 16.dp, vertical = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                    Text(s.zeit, style = MaterialTheme.typography.labelLarge)
                                    Symbol(wetterSymbol(s.zustand), null, Modifier.padding(vertical = 6.dp))
                                    Text("${s.temp}°", style = MaterialTheme.typography.titleMedium)
                                }
                            }
                        }
                    }
                }
                item {
                    Row(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        WetterKachel(R.drawable.ic_air, stringResource(R.string.weather_wind), "${wetter.wind} km/h",
                            "${stringResource(R.string.weather_wind_from, wetter.windRichtung)} · ${stringResource(R.string.weather_gusts, wetter.boeen)}", Modifier.weight(1f))
                        WetterKachel(R.drawable.ic_ac_unit, stringResource(R.string.weather_snow), "${wetter.schneeBerg} cm",
                            stringResource(R.string.weather_valley, wetter.schneeTal), Modifier.weight(1f))
                    }
                }
                item {
                    Row(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        WetterKachel(R.drawable.ic_weather_snowy, stringResource(R.string.weather_fresh), "${wetter.neuschnee ?: 0} cm",
                            stringResource(R.string.weather_last24h), Modifier.weight(1f))
                        WetterKachel(R.drawable.ic_mountain_flag, stringResource(R.string.weather_freezing), wetter.nullgrad?.let { "$it m" } ?: "–",
                            stringResource(R.string.weather_freezing_hint), Modifier.weight(1f))
                    }
                }
                item {
                    Card(Modifier.padding(horizontal = 16.dp).fillMaxWidth(), shape = MaterialTheme.shapes.extraLarge, colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                        Column(Modifier.padding(vertical = 8.dp)) {
                            Text(stringResource(R.string.weather_by_altitude), style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp))
                            wetter.stationen.sortedByDescending { it.ele }.forEach { s ->
                                ListItem(
                                    colors = androidx.compose.material3.ListItemDefaults.colors(containerColor = Color.Transparent),
                                    headlineContent = { Text(s.name) },
                                    supportingContent = { Text("${s.ele} m") },
                                    leadingContent = { Symbol(wetterSymbol(s.zustand), null) },
                                    trailingContent = { Text("${s.temp}°", style = MaterialTheme.typography.titleLarge) },
                                )
                            }
                        }
                    }
                }
                item {
                    val sonne = if (wetter.sonnenaufgang != null) "${stringResource(R.string.weather_sun)} ${wetter.sonnenaufgang} – ${wetter.sonnenuntergang}" else null
                    val uv = wetter.uv?.let { stringResource(R.string.weather_uv, String.format(Locale.GERMAN, "%.0f", it)) }
                    Text(
                        listOfNotNull(sonne, uv).joinToString(" · "),
                        Modifier.padding(horizontal = 20.dp), color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Text(
                        if (wetter.beispiel) stringResource(R.string.weather_fallback) else stringResource(R.string.weather_source, wetter.quelle, wetter.stand),
                        Modifier.padding(horizontal = 20.dp, vertical = 4.dp),
                        style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

@Composable
private fun WetterKachel(symbol: Int, titel: String, wert: String, zusatz: String, modifier: Modifier) {
    Card(modifier, shape = MaterialTheme.shapes.extraLarge, colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Symbol(symbol, null, Modifier.size(20.dp), MaterialTheme.colorScheme.secondary)
                Spacer(Modifier.width(6.dp))
                Text(titel, style = MaterialTheme.typography.labelLarge)
            }
            Spacer(Modifier.height(6.dp))
            Text(wert, style = MaterialTheme.typography.headlineMedium)
            Text(zusatz, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

fun wetterSymbol(zustand: String) = when (zustand) {
    "sun" -> R.drawable.ic_sunny
    "partly" -> R.drawable.ic_partly_cloudy_day
    "fog" -> R.drawable.ic_foggy
    "snow" -> R.drawable.ic_weather_snowy
    "rain" -> R.drawable.ic_rainy
    "storm" -> R.drawable.ic_thunderstorm
    else -> R.drawable.ic_cloud
}
