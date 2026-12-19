package at.skitag.android.ui.gast

import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.foundation.clickable
import androidx.compose.ui.unit.sp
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
import at.skitag.android.data.Lawine
import at.skitag.android.ui.SkiFarben
import at.skitag.android.ui.Symbol
import at.skitag.android.ui.farbeAus
import java.util.Locale

/** Gerüst für die Tabs im Blatt: großer Titel und grauer Untertitel wie .panel-head der Browser-App. */
@Composable
private fun TabSeite(titel: String?, onChip: () -> Unit, untertitel: String? = null, inhalt: @Composable (PaddingValues) -> Unit) {
    @Suppress("UNUSED_EXPRESSION") onChip
    Column(Modifier.fillMaxSize()) {
        if (titel != null) Column(Modifier.padding(start = 20.dp, end = 20.dp, top = 16.dp, bottom = 10.dp)) {
            Text(titel, fontSize = 32.sp, lineHeight = 36.sp, fontWeight = FontWeight.ExtraBold, color = at.skitag.android.ui.GastFarben.navy)
            untertitel?.let { Text(it, style = MaterialTheme.typography.bodyLarge, color = at.skitag.android.ui.GastFarben.ink3) }
        }
        Box(Modifier.weight(1f)) { inhalt(PaddingValues(top = if (titel == null) 12.dp else 0.dp, bottom = 24.dp)) }
    }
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
    reichweite: Reichweite = Reichweite(),
    onReichweite: (Reichweite) -> Unit = {},
    eigen: TagStand = TagStand(),
    andereStand: Map<String, TagStand> = emptyMap(),
    oben: (@Composable () -> Unit)? = null,
    unten: (@Composable () -> Unit)? = null,
) {
    var frage by remember { mutableStateOf<Pair<String?, String>?>(null) }
    var filter by remember { mutableStateOf("alle") }
    val ich = sitzung.chip?.let { positionen[it] }
    TabSeite(stringResource(R.string.group_title), onChip, gruppe?.let { if (it.members.size == 1) stringResource(R.string.group_lead_one) else stringResource(R.string.group_lead, it.members.size) }) { innen ->
        if (gruppe == null) {
            Text(stringResource(R.string.group_none), Modifier.padding(innen).padding(24.dp), style = MaterialTheme.typography.bodyLarge)
            return@TabSeite
        }
        val andere = gruppe.members.filter { it.chip != sitzung.chip }
        val gezeigt = andere.filter { !(filter == "kinder" && !it.kid) }
        LazyColumn(contentPadding = innen, modifier = Modifier.fillMaxSize()) {
            item {
                at.skitag.android.ui.VerbundeneWahl(
                    optionen = listOf(at.skitag.android.ui.Wahl(stringResource(R.string.group_filter_all), R.drawable.ic_group), at.skitag.android.ui.Wahl(stringResource(R.string.group_filter_kids))),
                    gewaehlt = if (filter == "kinder") 1 else 0,
                    onWahl = { filter = if (it == 1) "kinder" else "alle" },
                    modifier = Modifier.padding(horizontal = 16.dp).padding(bottom = 6.dp).fillMaxWidth(0.62f),
                )
            }
            oben?.let { item { it() } }
            itemsIndexed(gezeigt, key = { _, m -> m.chip }) { i, m ->
                val p = positionen[m.chip]
                val weg = if (p != null && ich != null) abstand(ich.lat, ich.lng, p.lat, p.lng) else null
                val status = when {
                    p == null -> stringResource(R.string.group_no_signal)
                    p.kind == "lift" -> stringResource(R.string.group_on_lift)
                    p.kind == "piste" -> stringResource(R.string.group_on_piste)
                    else -> stringResource(R.string.group_still)
                }
                val gf = at.skitag.android.ui.GastFarben
                val farbe = farbeAus(m.color)
                at.skitag.android.ui.Papier(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp), form = androidx.compose.foundation.shape.RoundedCornerShape(28.dp)) {
                    Row(Modifier.padding(start = 14.dp, end = 12.dp, top = 14.dp, bottom = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                        // Kinder bekommen einen gestrichelten Ring wie in der Browser-App
                        Box(contentAlignment = Alignment.Center, modifier = Modifier.size(60.dp)) {
                            if (m.kid) androidx.compose.foundation.Canvas(Modifier.size(60.dp)) {
                                drawCircle(farbe, style = androidx.compose.ui.graphics.drawscope.Stroke(width = 2.5.dp.toPx(),
                                    pathEffect = androidx.compose.ui.graphics.PathEffect.dashPathEffect(floatArrayOf(7.dp.toPx(), 5.dp.toPx()))))
                            }
                            at.skitag.android.ui.Avatar(m.name, farbe, if (m.kid) 48.dp else 56.dp)
                            Box(Modifier.align(Alignment.BottomEnd).size(14.dp).background(Color.White, CircleShape).padding(2.5.dp)
                                .background(if (p != null) SkiFarben.ok else SkiFarben.ink3, CircleShape))
                        }
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(m.name, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, color = gf.navy, maxLines = 1)
                                if (m.kid) {
                                    Spacer(Modifier.width(8.dp))
                                    Text(stringResource(R.string.group_kid), style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = gf.navy,
                                        modifier = Modifier.background(farbe.copy(alpha = 0.18f), CircleShape).padding(horizontal = 10.dp, vertical = 2.dp))
                                }
                            }
                            Text(status, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = gf.navy, maxLines = 1,
                                overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                            Text(listOfNotNull(weg?.let { meterText(it) }, p?.let { "${it.battery} %" }).joinToString(" · "),
                                style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold,
                                color = if ((weg ?: 0.0) > 1500) gf.sun else gf.ink3)
                        }
                        GastKnopf(R.drawable.ic_vibration, stringResource(R.string.group_signal)) { frage = m.chip to m.name }
                        Spacer(Modifier.width(8.dp))
                        GastKnopf(R.drawable.ic_my_location, stringResource(R.string.group_show), aktiv = p != null) { p?.let(onZeigen) }
                    }
                }
            }
            item {
                at.skitag.android.ui.PillenKnopf(stringResource(R.string.group_signal_all), onClick = { frage = null to "" },
                    modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 10.dp).fillMaxWidth(), symbol = R.drawable.ic_vibration,
                    grund = at.skitag.android.ui.GastFarben.sun, farbe = Color.White)
                Text(stringResource(R.string.group_signal_explain), style = MaterialTheme.typography.bodyMedium, color = at.skitag.android.ui.GastFarben.ink3,
                    textAlign = androidx.compose.ui.text.style.TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 10.dp))
            }
            unten?.let { item { it() } }
            item { RadarKarte(sitzung, gruppe, positionen, reichweite, onZeigen) }
            item { ReichweitenKarte(reichweite, andere, onReichweite) }
            item { RanglisteKarte(sitzung, gruppe, eigen, andereStand) }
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
fun MeinTagTab(tag: TagStand, karte: SkiKarte?, onStart: () -> Unit, onChip: () -> Unit, restMinuten: Long = 0,
    ich: at.skitag.android.data.Position? = null, onHuette: (String, Double, Double) -> Unit = { _, _, _ -> }, familie: Int? = null) {
    TabSeite(null, onChip) { innen ->
        LazyColumn(contentPadding = innen, modifier = Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                Card(
                    Modifier.padding(horizontal = 16.dp).fillMaxWidth(),
                    shape = androidx.compose.foundation.shape.RoundedCornerShape(32.dp),
                    colors = CardDefaults.cardColors(containerColor = at.skitag.android.ui.GastFarben.navy, contentColor = Color.White),
                ) {
                    Column(Modifier.padding(22.dp)) {
                        if (!tag.laeuft && !tag.beendet) {
                            Text(stringResource(R.string.day_title), fontSize = 34.sp, lineHeight = 38.sp, fontWeight = FontWeight.ExtraBold)
                            Spacer(Modifier.height(10.dp))
                            Text(stringResource(R.string.day_lead), style = MaterialTheme.typography.bodyLarge, color = Color.White.copy(alpha = 0.8f))
                            Spacer(Modifier.height(20.dp))
                            DrehkreuzStart(onStart, Modifier.fillMaxWidth()) { klick -> at.skitag.android.ui.PillenKnopf(stringResource(R.string.day_start), onClick = klick, modifier = Modifier.fillMaxWidth(),
                                symbol = R.drawable.ic_play_arrow, grund = at.skitag.android.ui.GastFarben.sun, farbe = Color.White) }
                            if (restMinuten > 0) Text(stringResource(R.string.day_lifts_left, dauerText(restMinuten)),
                                style = MaterialTheme.typography.bodyLarge, color = Color.White.copy(alpha = 0.75f),
                                textAlign = androidx.compose.ui.text.style.TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(top = 14.dp))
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
                    Card(Modifier.padding(horizontal = 16.dp).fillMaxWidth(), shape = androidx.compose.foundation.shape.RoundedCornerShape(28.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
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
                item { ChallengeKarte(tag) }
                item { VergleichKarte(tag) }
                if (karte != null) {
                    item { HuettenpassKarte(tag, karte, ich, onHuette) }
                    item { EntdeckerKarte(tag, karte) }
                }
                item { AbzeichenKarte(tag) }
                familie?.let { n -> item { FamilienKarte(n) } }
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
internal fun Hoehenprofil(werte: List<Int>, modifier: Modifier) {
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
                item { LawinenKarte(wetter.lawine) }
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

@Composable
private fun GastKnopf(symbol: Int, text: String, aktiv: Boolean = true, onClick: () -> Unit) {
    val gf = at.skitag.android.ui.GastFarben
    Column(
        Modifier.size(width = 66.dp, height = 64.dp).clip(androidx.compose.foundation.shape.RoundedCornerShape(18.dp)).background(gf.ice)
            .clickable(enabled = aktiv, onClick = onClick),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
    ) {
        Symbol(symbol, null, Modifier.size(24.dp), if (aktiv) gf.navy else gf.ink3)
        Text(text, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold, color = if (aktiv) gf.navy else gf.ink3, maxLines = 1)
    }
}

// --- Reichweiten-Alarm (wie views/guest/range-alarm.js) -----------------------------------------

@Composable
private fun ReichweitenKarte(r: Reichweite, leute: List<at.skitag.android.data.Mitglied>, onNeu: (Reichweite) -> Unit) {
    val gf = at.skitag.android.ui.GastFarben
    var stufe by remember(r.meter) { mutableStateOf(REICHWEITE_STUFEN.indexOf(r.meter).coerceAtLeast(0).toFloat()) }
    at.skitag.android.ui.Papier(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp), form = androidx.compose.foundation.shape.RoundedCornerShape(28.dp)) {
        Column(Modifier.padding(18.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(44.dp).background(if (r.an) gf.sun else gf.ice, androidx.compose.foundation.shape.RoundedCornerShape(14.dp)), contentAlignment = Alignment.Center) {
                    Symbol(R.drawable.ic_vibration, null, Modifier.size(24.dp), if (r.an) Color.White else gf.ink3)
                }
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(stringResource(R.string.range_title), fontSize = 19.sp, fontWeight = FontWeight.ExtraBold, color = gf.navy)
                    Text(stringResource(if (r.an) R.string.range_lead else R.string.range_off_lead), style = MaterialTheme.typography.bodyMedium, color = gf.ink3)
                }
                androidx.compose.material3.Switch(checked = r.an, onCheckedChange = { onNeu(r.copy(an = it)) },
                    colors = androidx.compose.material3.SwitchDefaults.colors(checkedTrackColor = gf.navy))
            }
            if (!r.an) return@Column
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 8.dp)) {
                androidx.compose.material3.Slider(
                    value = stufe, onValueChange = { stufe = it }, valueRange = 0f..(REICHWEITE_STUFEN.size - 1).toFloat(),
                    steps = REICHWEITE_STUFEN.size - 2,
                    onValueChangeFinished = { onNeu(r.copy(meter = REICHWEITE_STUFEN[stufe.toInt()])) },
                    colors = androidx.compose.material3.SliderDefaults.colors(thumbColor = gf.sun, activeTrackColor = gf.sun, inactiveTrackColor = gf.ice),
                    modifier = Modifier.weight(1f),
                )
                Spacer(Modifier.width(12.dp))
                Text(meterText(REICHWEITE_STUFEN[stufe.toInt()].toDouble()), fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, color = gf.navy,
                    fontFamily = at.skitag.android.ui.SkiSchrift.anzeige)
            }
            Text(stringResource(R.string.range_for), style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = gf.ink3, modifier = Modifier.padding(top = 6.dp, bottom = 8.dp))
            @OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
            androidx.compose.foundation.layout.FlowRow(horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(8.dp), verticalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(8.dp)) {
                leute.forEach { m ->
                    val drin = m.chip in r.chips
                    val farbe = farbeAus(m.color)
                    Row(
                        Modifier.clip(CircleShape).background(if (drin) gf.navy else gf.ice)
                            .clickable { onNeu(r.copy(chips = if (drin) r.chips - m.chip else r.chips + m.chip)) }
                            .padding(start = 6.dp, end = 14.dp, top = 6.dp, bottom = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        at.skitag.android.ui.Avatar(m.name, farbe, 28.dp)
                        Spacer(Modifier.width(8.dp))
                        Text(m.name, fontWeight = FontWeight.Bold, color = if (drin) Color.White else gf.navy)
                        if (drin) { Spacer(Modifier.width(6.dp)); Symbol(R.drawable.ic_check, null, Modifier.size(18.dp), Color.White) }
                    }
                }
            }
            if (r.chips.isEmpty()) Text(stringResource(R.string.range_nobody), style = MaterialTheme.typography.bodyMedium, color = gf.ink3, modifier = Modifier.padding(top = 10.dp))
        }
    }
}

// --- Lawinengefahr (wie avalancheCard in weather-panel.js) ----------------------------------------

private val LAWINEN_FARBEN = listOf(Color(0xFFB8C2D6), Color(0xFFCCFF66), Color(0xFFFFFF00), Color(0xFFFF9900), Color(0xFFFF0000), Color(0xFF8B0000))

@Composable
private fun LawinenKarte(a: Lawine?) {
    val gf = at.skitag.android.ui.GastFarben
    val context = androidx.compose.ui.platform.LocalContext.current
    at.skitag.android.ui.Papier(Modifier.fillMaxWidth().padding(horizontal = 16.dp), form = androidx.compose.foundation.shape.RoundedCornerShape(28.dp)) {
        Column(Modifier.padding(18.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(stringResource(R.string.aval_title), fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, color = gf.navy, modifier = Modifier.weight(1f))
                Text(stringResource(R.string.aval_link), fontWeight = FontWeight.Bold, color = gf.navy, fontSize = 13.sp,
                    modifier = Modifier.clip(CircleShape).background(gf.ice).clickable {
                        context.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse("https://lawinen.report")))
                    }.padding(horizontal = 12.dp, vertical = 6.dp))
            }
            Spacer(Modifier.height(12.dp))
            if (a == null || !a.aktuell) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    StufenZeichen(null)
                    Spacer(Modifier.width(12.dp))
                    Column {
                        Text(stringResource(R.string.aval_no_report), fontWeight = FontWeight.ExtraBold, color = gf.navy)
                        Text(if (a != null) stringResource(R.string.aval_last_report, a.veroeffentlicht ?: "") else stringResource(R.string.aval_unreachable),
                            style = MaterialTheme.typography.bodySmall, color = gf.ink3)
                    }
                }
            } else {
                LawinenStufe(a.levelAbove, a.treeline?.let { stringResource(R.string.aval_above, it) } ?: stringResource(R.string.aval_all))
                if (a.treeline != null) { Spacer(Modifier.height(8.dp)); LawinenStufe(a.level, stringResource(R.string.aval_below, a.treeline)) }
                // Skala 1–5, die aktuelle Stufe hervorgehoben
                Row(Modifier.padding(top = 12.dp).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    (1..5).forEach { n ->
                        Box(Modifier.weight(1f).height(if (n == a.levelAbove) 10.dp else 6.dp).clip(CircleShape).background(LAWINEN_FARBEN[n]))
                    }
                }
                if (a.problems.isNotEmpty()) Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    a.problems.forEach { p -> lawinenProblem(p)?.let { id ->
                        Text(stringResource(id), fontWeight = FontWeight.Bold, color = gf.navy, fontSize = 13.sp,
                            modifier = Modifier.clip(CircleShape).background(gf.ice).padding(horizontal = 10.dp, vertical = 4.dp))
                    } }
                }
            }
            Text(listOfNotNull(a?.region?.let { "$it." }, stringResource(R.string.aval_note)).joinToString(" "),
                style = MaterialTheme.typography.bodySmall, color = gf.ink3, modifier = Modifier.padding(top = 10.dp))
        }
    }
}

@Composable
private fun LawinenStufe(stufe: Int, wo: String) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        StufenZeichen(stufe)
        Spacer(Modifier.width(12.dp))
        Column {
            Text(wo, style = MaterialTheme.typography.labelLarge, color = at.skitag.android.ui.GastFarben.ink3, fontWeight = FontWeight.Bold)
            Text(stringResource(when (stufe) { 1 -> R.string.aval_level_1; 2 -> R.string.aval_level_2; 3 -> R.string.aval_level_3; 4 -> R.string.aval_level_4; else -> R.string.aval_level_5 }),
                fontWeight = FontWeight.ExtraBold, fontSize = 18.sp, color = at.skitag.android.ui.GastFarben.navy)
        }
    }
}

/** Raute in der Farbe der Gefahrenstufe (europäische Skala), Zahl darin */
@Composable
private fun StufenZeichen(stufe: Int?) {
    Box(Modifier.size(46.dp), contentAlignment = Alignment.Center) {
        Box(Modifier.size(34.dp).graphicsLayer { rotationZ = 45f }.clip(androidx.compose.foundation.shape.RoundedCornerShape(6.dp))
            .background(LAWINEN_FARBEN[stufe ?: 0]))
        Text(stufe?.toString() ?: "–", fontWeight = FontWeight.ExtraBold, fontSize = 18.sp, color = if ((stufe ?: 0) >= 4) Color.White else at.skitag.android.ui.GastFarben.navy)
    }
}

private fun lawinenProblem(p: String): Int? = when (p) {
    "wind_slab" -> R.string.aval_problem_wind_slab
    "new_snow" -> R.string.aval_problem_new_snow
    "persistent_weak_layers" -> R.string.aval_problem_persistent_weak_layers
    "wet_snow" -> R.string.aval_problem_wet_snow
    "gliding_snow" -> R.string.aval_problem_gliding_snow
    "favourable_situation" -> R.string.aval_problem_favourable_situation
    else -> null
}
