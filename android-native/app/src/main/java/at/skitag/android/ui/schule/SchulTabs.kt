package at.skitag.android.ui.schule

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.ui.draw.clip
import at.skitag.android.ui.schatten1
import androidx.compose.ui.unit.sp
import android.content.Intent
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
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.SuggestionChip
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import at.skitag.android.R
import at.skitag.android.data.Einsatz
import at.skitag.android.data.KursLive
import at.skitag.android.data.SchulGruppe
import at.skitag.android.data.Schueler
import at.skitag.android.data.Skischule
import at.skitag.android.data.abstand
import at.skitag.android.data.meterText
import at.skitag.android.ui.segment
import at.skitag.android.ui.SkiFarben
import at.skitag.android.ui.Symbol
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.io.File
import java.time.LocalTime

// --- Tab „Gruppe“ (wie kids-panel.js) ---------------------------------------------------------

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun GruppeTab(
    modell: SchulModell, schule: Skischule, sekunde: Long, alarme: Map<String, Einsatz>, gewaehlt: String?,
    onWaehlen: (String?) -> Unit, onZeigen: (Double, Double) -> Unit, onMelden: (String) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val g = modell.gruppe ?: return
    val kinder = modell.kinder
    var zaehlt by remember { mutableStateOf(-1) }
    var sucheFrage by remember { mutableStateOf<Schueler?>(null) }
    var wechseln by remember { mutableStateOf<Schueler?>(null) }
    @Suppress("UNUSED_EXPRESSION") sekunde
    val da = modell.beisammen()

    LazyColumn(contentPadding = PaddingValues(bottom = 24.dp)) {
        item {
            // schwarze Instrument-Karte wie .count-card in der Browser-App
            Card(Modifier.fillMaxWidth().padding(16.dp), shape = androidx.compose.foundation.shape.RoundedCornerShape(32.dp),
                colors = CardDefaults.cardColors(containerColor = SkiFarben.night, contentColor = Color.White)) {
                Column(Modifier.padding(20.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("$da", style = at.skitag.android.ui.anzeigeStil(64.sp),
                            color = if (da < kinder.size) FARBE_WEG else SkiFarben.ok)
                        Text("/${kinder.size}", style = at.skitag.android.ui.anzeigeStil(28.sp), color = SkiFarben.nightMuted)
                        Spacer(Modifier.width(14.dp))
                        Column(Modifier.weight(1f)) {
                            Text(
                                if (da >= kinder.size) stringResource(R.string.school_all_here, g.radius)
                                else stringResource(R.string.school_some_away, kinder.size - da, g.radius),
                                style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.ExtraBold,
                            )
                            val z = modell.zaehlungen.lastOrNull()
                            Text(
                                if (z != null) stringResource(R.string.school_last_count, uhrzeit(z.at), z.da, z.alle) else stringResource(R.string.school_never_counted),
                                style = MaterialTheme.typography.bodyMedium, color = SkiFarben.nightMuted,
                            )
                        }
                    }
                    Spacer(Modifier.height(12.dp))
                    // Gesichter: beim Durchzählen leuchtet eins nach dem anderen auf
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        kinder.forEachIndexed { i, k ->
                            val weg = modell.istWeg(k.chip)
                            val aktiv = zaehlt < 0 || i <= zaehlt
                            Box(Modifier.size(40.dp).background(
                                (if (weg) FARBE_WEG else farbe(k.color)).copy(alpha = if (aktiv) 1f else 0.25f), CircleShape,
                            ), contentAlignment = Alignment.Center) {
                                Text(k.name.take(1), color = Color.White, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                    Spacer(Modifier.height(12.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            enabled = zaehlt < 0 && kinder.isNotEmpty(),
                            colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = SkiFarben.ink),
                            contentPadding = PaddingValues(horizontal = 12.dp),
                            onClick = {
                                scope.launch {
                                    for (i in kinder.indices) { zaehlt = i; delay(120) }
                                    val z = modell.zaehlen()
                                    zaehlt = -1
                                    onMelden(if (z.fehlen.isEmpty()) context.getString(R.string.school_count_ok, z.alle)
                                    else context.getString(R.string.school_count_missing, z.fehlen.joinToString()))
                                }
                            },
                            modifier = Modifier.weight(1f).height(54.dp),
                        ) {
                            Symbol(R.drawable.ic_js_headcount, null, Modifier.size(20.dp)); Spacer(Modifier.width(8.dp))
                            Text(stringResource(R.string.school_count), fontWeight = FontWeight.Bold)
                        }
                        Button(
                            onClick = { modell.anpiepsen(kinder.map { it.chip }); onMelden(context.getString(R.string.school_gathered)) },
                            colors = ButtonDefaults.buttonColors(containerColor = SkiFarben.night3, contentColor = Color.White),
                            contentPadding = PaddingValues(horizontal = 12.dp),
                            modifier = Modifier.weight(1f).height(54.dp),
                        ) {
                            Symbol(R.drawable.ic_vibration, null, Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text(stringResource(R.string.school_gather), fontWeight = FontWeight.Bold, maxLines = 1)
                        }
                    }
                }
            }
        }
        item { Spacer(Modifier.height(4.dp)) }
        itemsIndexed(kinder, key = { _, k -> k.student }) { i, k ->
            val offen = gewaehlt != null && gewaehlt == k.chip
            val p = modell.pos(k.chip)
            val d = modell.abstandZu(k.chip)
            val weg = modell.istWeg(k.chip)
            val alarm = alarme[k.chip]
            val tun = when {
                alarm != null -> alarmText(alarm)
                weg -> stringResource(R.string.school_kid_away)
                p?.kind == "lift" -> stringResource(R.string.school_kid_lift)
                (p?.speed ?: 0.0) > 3 -> stringResource(R.string.school_kid_skiing)
                else -> stringResource(R.string.school_kid_standing)
            }
            val kartenForm = androidx.compose.foundation.shape.RoundedCornerShape(24.dp)
            Column(Modifier.padding(horizontal = 16.dp, vertical = 5.dp).schatten1(kartenForm).clip(kartenForm).background(at.skitag.android.ui.papier)) {
                ListItem(
                    colors = ohneGrund,
                    modifier = Modifier.clickable { onWaehlen(if (offen) null else k.chip) },
                    leadingContent = { KindKreis(k.name, if (weg) FARBE_WEG else farbe(k.color), 48.dp) },
                    headlineContent = {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(k.name, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.ExtraBold)
                            k.age?.let { Text("  " + stringResource(R.string.school_age, it), color = MaterialTheme.colorScheme.onSurfaceVariant) }
                            if (k.note != null) { Spacer(Modifier.width(6.dp)); Symbol(R.drawable.ic_warning, null, Modifier.size(16.dp), SkiFarben.sun) }
                        }
                    },
                    supportingContent = {
                        Text(listOfNotNull(d?.let { meterText(it) }, tun).joinToString(" · "),
                            color = if (weg || alarm != null) FARBE_WEG else MaterialTheme.colorScheme.onSurfaceVariant)
                    },
                    trailingContent = { p?.battery?.let { Text("$it%", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = at.skitag.android.ui.tinte3) } },
                )
                AnimatedVisibility(offen) {
                    Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        k.note?.let { KindHinweis(it) }
                        Fakt(stringResource(R.string.school_level), k.level.ifBlank { "–" })
                        Fakt(stringResource(R.string.ops_fact_where), p?.let { modell.karte.value?.chipOrt(it) } ?: "–")
                        Fakt(stringResource(R.string.ops_fact_chip), k.chip ?: stringResource(R.string.office_no_chip))
                        k.parent?.let { ElternZeile(it, context) }
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            AssistChip(onClick = { modell.anpiepsen(listOf(k.chip)); onMelden(context.getString(R.string.school_beeped, k.name)) },
                                label = { Text(stringResource(R.string.school_beep)) }, leadingIcon = { Symbol(R.drawable.ic_vibration, null, Modifier.size(18.dp)) })
                            AssistChip(onClick = { p?.let { onZeigen(it.lat, it.lng) } }, enabled = p != null,
                                label = { Text(stringResource(R.string.school_show)) }, leadingIcon = { Symbol(R.drawable.ic_my_location, null, Modifier.size(18.dp)) })
                            AssistChip(onClick = { sucheFrage = k }, enabled = p != null && alarm == null,
                                label = { Text(stringResource(R.string.school_search_btn)) }, leadingIcon = { Symbol(R.drawable.ic_search, null, Modifier.size(18.dp)) })
                            if (!schule.privat) AssistChip(onClick = { wechseln = k },
                                label = { Text(stringResource(R.string.school_move_btn)) }, leadingIcon = { Symbol(R.drawable.ic_group, null, Modifier.size(18.dp)) })
                        }
                        if (weg) Text(stringResource(R.string.school_search_hint), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }
    }

    sucheFrage?.let { k ->
        AlertDialog(
            onDismissRequest = { sucheFrage = null },
            title = { Text(stringResource(R.string.school_search_title, k.name)) },
            text = { Text(stringResource(R.string.school_search_text)) },
            confirmButton = {
                TextButton(onClick = { sucheFrage = null; modell.sucheAnfordern(k); onMelden(context.getString(R.string.school_search_sent)) }) {
                    Text(stringResource(R.string.school_search_ok))
                }
            },
            dismissButton = { TextButton(onClick = { sucheFrage = null }) { Text(stringResource(R.string.cancel)) } },
        )
    }
    wechseln?.let { k ->
        GruppeWaehlen(schule, k, modell.gruppeId, onWahl = { ziel ->
            wechseln = null
            scope.launch {
                val a = modell.gruppeWechseln(k, ziel)
                onMelden(if (a.ok) context.getString(R.string.school_moved, k.name, schule.groups[ziel]?.name ?: ziel) else a.fehler ?: "")
            }
        }, onAbbrechen = { wechseln = null })
    }
}

@Composable
fun alarmText(a: Einsatz): String = stringResource(
    when (a.type to a.status) {
        "sos" to "new" -> R.string.school_alarm_sos_new
        "sos" to "accepted" -> R.string.school_alarm_sos_accepted
        "sos" to "onsite" -> R.string.school_alarm_sos_onsite
        "search" to "accepted" -> R.string.school_alarm_search_accepted
        "search" to "onsite" -> R.string.school_alarm_search_onsite
        else -> R.string.school_alarm_search_new
    },
)

@Composable
fun Fakt(titel: String, wert: String) {
    Row(Modifier.fillMaxWidth()) {
        Text(titel, Modifier.width(96.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
        Text(wert, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
    }
}

// --- Tab „Kurs“ (wie course-panel.js) ---------------------------------------------------------

private fun planSymbol(kind: String) = when (kind) {
    "meet" -> R.drawable.ic_flag
    "lift" -> R.drawable.ic_gondola_lift
    "hut" -> R.drawable.ic_restaurant
    else -> R.drawable.ic_downhill_skiing
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun KursTab(modell: SchulModell, g: SchulGruppe, sekunde: Long, onMelden: (String) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var text by remember { mutableStateOf("") }
    @Suppress("UNUSED_EXPRESSION") sekunde
    val jetzt = modell.uhr.zeit()
    val eltern = g.kids.count { it.parent != null }

    LazyColumn(contentPadding = PaddingValues(bottom = 24.dp)) {
        item {
            val rest = sekundenBis(jetzt, g.pickup.time)
            Card(Modifier.fillMaxWidth().padding(16.dp), shape = androidx.compose.foundation.shape.RoundedCornerShape(28.dp),
                colors = CardDefaults.cardColors(containerColor = SkiFarben.night, contentColor = Color.White)) {
                Row(Modifier.padding(18.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(52.dp).background(SkiFarben.night3, androidx.compose.foundation.shape.RoundedCornerShape(16.dp)), contentAlignment = Alignment.Center) {
                        Symbol(R.drawable.ic_flag, null, Modifier.size(26.dp), if (rest in 1..1799) SkiFarben.sun else Color.White)
                    }
                    Spacer(Modifier.width(14.dp))
                    Column(Modifier.weight(1f)) {
                        Text(stringResource(R.string.school_pickup_title).uppercase(), style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.ExtraBold,
                            letterSpacing = 1.6.sp, color = SkiFarben.nightMuted)
                        Text("${g.pickup.time} · ${g.pickup.place}", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.ExtraBold)
                    }
                    Text(if (rest > 0) dauer(rest) else stringResource(R.string.school_pickup_now),
                        style = at.skitag.android.ui.anzeigeStil(22.sp), color = if (rest in 1..1799) SkiFarben.sun else Color.White)
                }
            }
        }
        item { Ueberschrift(stringResource(R.string.school_plan)) }
        if (g.plan.isEmpty()) item { Fussnote(stringResource(R.string.school_plan_none)) }
        val zeiten = g.plan.map { runCatching { LocalTime.parse(it.time) }.getOrNull() }
        val jetztIdx = zeiten.indexOfLast { it != null && !it.isAfter(jetzt) }
        // Tagesplan als Zeitleiste in einer weißen Karte (.plan in der Browser-App)
        if (g.plan.isNotEmpty()) item {
            at.skitag.android.ui.Papier(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
                Column(Modifier.padding(vertical = 10.dp)) {
                    g.plan.forEachIndexed { i, p ->
                        val vorbei = i < jetztIdx
                        val istJetzt = i == jetztIdx
                        val grau = at.skitag.android.ui.tinte3
                        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min).padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(p.time, Modifier.width(56.dp), style = at.skitag.android.ui.anzeigeStil(18.sp), color = if (vorbei) grau else MaterialTheme.colorScheme.onSurface)
                            Box(Modifier.width(48.dp).fillMaxHeight(), contentAlignment = Alignment.Center) {
                                // gestrichelte Linie wie im Plan
                                Box(Modifier.width(2.dp).fillMaxHeight().background(MaterialTheme.colorScheme.outlineVariant))
                                Box(
                                    Modifier.size(if (istJetzt) 44.dp else 38.dp)
                                        .then(if (istJetzt) Modifier.border(4.dp, SkiFarben.sky.copy(alpha = 0.2f), CircleShape) else Modifier)
                                        .background(if (istJetzt) SkiFarben.sky else at.skitag.android.ui.eis, CircleShape),
                                    contentAlignment = Alignment.Center,
                                ) { Symbol(planSymbol(p.kind), null, Modifier.size(20.dp), if (istJetzt) Color.White else if (vorbei) grau else MaterialTheme.colorScheme.onSurface) }
                            }
                            Spacer(Modifier.width(10.dp))
                            Column(Modifier.weight(1f).padding(vertical = 12.dp)) {
                                Text(p.text, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = if (vorbei) grau else MaterialTheme.colorScheme.onSurface)
                                when {
                                    istJetzt -> Text(stringResource(R.string.school_plan_now), color = SkiFarben.sky, fontWeight = FontWeight.Bold)
                                    i > jetztIdx && i == jetztIdx + 1 -> zeiten[i]?.let { Text(stringResource(R.string.school_plan_in, dauer(sekundenBis(jetzt, p.time))), color = grau) }
                                }
                            }
                        }
                    }
                }
            }
        }
        item {
            Ueberschrift(stringResource(R.string.school_msg_title))
            Fussnote(stringResource(R.string.school_msg_lead, eltern))
            val vorlagen = listOf(
                stringResource(R.string.school_msg_fun_short) to stringResource(R.string.school_msg_fun),
                stringResource(R.string.school_msg_on_time_short) to stringResource(R.string.school_msg_on_time, g.pickup.time, g.pickup.place),
                stringResource(R.string.school_msg_late_short) to stringResource(R.string.school_msg_late, g.pickup.place),
                stringResource(R.string.school_msg_gloves_short) to stringResource(R.string.school_msg_gloves),
            )
            FlowRow(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                vorlagen.forEach { (kurz, lang) -> SuggestionChip(onClick = { text = lang }, label = { Text(kurz) }) }
            }
            Row(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(text, { text = it }, placeholder = { Text(stringResource(R.string.school_msg_placeholder)) }, modifier = Modifier.weight(1f), maxLines = 3)
                Spacer(Modifier.width(8.dp))
                Button(enabled = text.isNotBlank(), onClick = {
                    val t = text.trim(); text = ""
                    scope.launch { modell.nachricht(t); onMelden(context.getString(R.string.school_msg_sent, eltern)) }
                }) { Text(stringResource(R.string.school_msg_send)) }
            }
            val nummern = g.kids.mapNotNull { it.parent?.phone?.filter { ch -> ch.isDigit() || ch == '+' }?.takeIf { n -> n.length > 4 } }.distinct()
            if (nummern.isNotEmpty()) TextButton(
                enabled = text.isNotBlank(),
                onClick = {
                    val sms = android.content.Intent(android.content.Intent.ACTION_SENDTO, android.net.Uri.parse("smsto:" + nummern.joinToString(";")))
                        .putExtra("sms_body", text.trim())
                    runCatching { context.startActivity(sms) }.onFailure { onMelden(context.getString(R.string.school_msg_no_sms)) }
                },
                modifier = Modifier.padding(horizontal = 8.dp),
            ) { Text(stringResource(R.string.school_msg_as_sms, nummern.size)) }
            modell.letzteNachricht()?.let { Fussnote(stringResource(R.string.school_msg_last, uhrzeit(modell.uhr.anzeige(it.at)), it.text)) }
        }
        item {
            Ueberschrift(stringResource(R.string.school_attendance))
            Fussnote(stringResource(R.string.school_attendance_hint))
            OutlinedButton(onClick = { anwesenheitTeilen(context, modell, g) }, modifier = Modifier.padding(horizontal = 16.dp)) {
                Symbol(R.drawable.ic_share, null, Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text(stringResource(R.string.school_attendance))
            }
        }
    }
}

/** Anwesenheitsliste als CSV über das Teilen-Menü (wie der Download im Browser) */
private fun anwesenheitTeilen(context: android.content.Context, modell: SchulModell, g: SchulGruppe) {
    val zeilen = buildList {
        add("Name;Alter;Können;Chip;Eltern;Telefon;Hinweis")
        g.kids.forEach { k -> add(listOf(k.name, k.age?.toString() ?: "", k.level, k.chip ?: "", k.parent?.name ?: "", k.parent?.phone ?: "", k.note ?: "").joinToString(";")) }
        add("")
        add("Durchgezählt;da;von;fehlen")
        modell.zaehlungen.forEach { z -> add("${uhrzeit(z.at)};${z.da};${z.alle};${z.fehlen.joinToString(", ")}") }
    }
    val ordner = File(context.cacheDir, "teilen").apply { mkdirs() }
    val datei = File(ordner, "Anwesenheit-${g.name.replace(" ", "-")}.csv").apply { writeText("﻿" + zeilen.joinToString("\r\n")) }
    val uri = FileProvider.getUriForFile(context, "${context.packageName}.dateien", datei)
    context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
        type = "text/csv"; putExtra(Intent.EXTRA_STREAM, uri); addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }, null))
}

// --- Tab „Skischule“ (wie school-panel.js) ----------------------------------------------------

@Composable
fun SkischuleTab(modell: SchulModell, schule: Skischule, live: Map<String, KursLive>, onZeigen: (Double, Double) -> Unit) {
    val context = LocalContext.current
    val ich = modell.mein()?.lehrer
    LazyColumn(contentPadding = PaddingValues(bottom = 24.dp)) {
        item {
            ListItem(
                colors = ohneGrund,
                leadingContent = { Symbol(R.drawable.ic_school, null, Modifier.size(32.dp), SkiFarben.sky) },
                headlineContent = { Text(schule.name, style = MaterialTheme.typography.titleMedium) },
                supportingContent = { Text(schule.office) },
                trailingContent = {
                    FilledTonalButton(onClick = { anrufen(context, schule.phone) }) { Symbol(R.drawable.ic_call, stringResource(R.string.school_call_office)) }
                },
            )
        }
        item { Ueberschrift(stringResource(R.string.school_groups)) }
        items(schule.groups.entries.toList(), key = { it.key }) { (id, g) ->
            val l = live[id]?.lehrer
            val ort = l?.let { modell.karte.value?.chipOrt(it) }
            val weit = if (l != null && ich != null && id != modell.gruppeId) meterText(abstand(ich.lat, ich.lng, l.lat, l.lng)) else null
            ListItem(
                colors = ohneGrund,
                modifier = Modifier.clickable(enabled = l != null) { l?.let { onZeigen(it.lat, it.lng) } },
                leadingContent = {
                    Box(Modifier.size(40.dp).background(farbe(g.color), CircleShape), contentAlignment = Alignment.Center) {
                        Text(g.teacher.take(1), color = Color.White, fontWeight = FontWeight.Bold)
                    }
                },
                headlineContent = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(g.name, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                        if (id == modell.gruppeId) {
                            Spacer(Modifier.width(6.dp))
                            Surface(shape = CircleShape, color = SkiFarben.sky) {
                                Text(stringResource(R.string.school_mine), color = Color.White, style = MaterialTheme.typography.labelSmall,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp))
                            }
                        }
                    }
                },
                supportingContent = {
                    Text(listOfNotNull(g.teacher, ort, weit).joinToString(" · ") + "\n" +
                        stringResource(R.string.school_kids_n, g.kids.size) + " · " + g.level, maxLines = 2)
                },
                trailingContent = {
                    g.phone?.takeIf { id != modell.gruppeId }?.let { tel ->
                        TextButton(onClick = { anrufen(context, tel) }) { Symbol(R.drawable.ic_call, null) }
                    }
                },
            )
        }
        item {
            Card(Modifier.fillMaxWidth().padding(16.dp), colors = CardDefaults.cardColors(containerColor = Color(0xFFE5322D).copy(alpha = 0.08f))) {
                Column(Modifier.padding(16.dp)) {
                    Text(stringResource(R.string.school_help_title), style = MaterialTheme.typography.titleMedium, color = Color(0xFFE5322D))
                    Text(stringResource(R.string.school_help_text), style = MaterialTheme.typography.bodyMedium)
                    Spacer(Modifier.height(8.dp))
                    Button(onClick = { anrufen(context, "140") }, colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFE5322D))) {
                        Symbol(R.drawable.ic_call, null, Modifier.size(18.dp)); Spacer(Modifier.width(8.dp)); Text("140")
                    }
                }
            }
        }
    }
}
