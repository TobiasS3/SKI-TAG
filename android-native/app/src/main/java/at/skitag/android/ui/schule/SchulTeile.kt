package at.skitag.android.ui.schule

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import at.skitag.android.R
import at.skitag.android.data.Antwort
import at.skitag.android.data.Eltern
import at.skitag.android.data.Schueler
import at.skitag.android.data.Skischule
import at.skitag.android.ui.segment
import at.skitag.android.ui.SkiFarben
import at.skitag.android.ui.Symbol
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/** "#e8457a" → Compose-Farbe */
fun farbe(hex: String?): Color = runCatching { Color(android.graphics.Color.parseColor(hex ?: "")) }.getOrDefault(SkiFarben.sky)

val ohneGrund @Composable get() = ListItemDefaults.colors(containerColor = Color.Transparent)

private val UHRZEIT = DateTimeFormatter.ofPattern("HH:mm")
fun uhrzeit(ms: Long): String = Instant.ofEpochMilli(ms).atZone(ZoneId.systemDefault()).toLocalTime().format(UHRZEIT)

/** "1:05 h" oder "25 min" */
fun dauer(sekunden: Long): String {
    val m = (sekunden + 59) / 60
    return if (m >= 60) "${m / 60}:%02d h".format(m % 60) else "$m min"
}

fun anrufen(context: Context, nummer: String) =
    context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:${nummer.replace(" ", "")}")))

/** Runder Kreis mit Anfangsbuchstaben in der Farbe des Kindes */
@Composable
fun KindKreis(name: String, farbe: Color, groesse: Dp = 40.dp) {
    // Kinder bekommen die gewellte Keks-Form aus Material 3 Expressive, Erwachsene bleiben rund
    at.skitag.android.ui.Avatar(name, farbe, groesse, keks = true)
}

/** Kleine Kacheln mit Zahl und Titel */
@Composable
fun Zahlen(vararg werte: Triple<String, String, Color?>) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        werte.forEach { (n, titel, f) ->
            Surface(Modifier.weight(1f), shape = MaterialTheme.shapes.large, color = f?.copy(alpha = 0.12f) ?: MaterialTheme.colorScheme.surfaceContainer) {
                Column(Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
                    Text(n, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, color = f ?: MaterialTheme.colorScheme.onSurface)
                    Text(titel, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
                }
            }
        }
    }
}

@Composable
fun Ueberschrift(text: String) {
    Text(text, style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(start = 20.dp, end = 20.dp, top = 16.dp, bottom = 4.dp))
}

@Composable
fun Fussnote(text: String) {
    Text(text, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp))
}

/** Hinweis zum Kind (Allergie rot, sonst orange) */
@Composable
fun KindHinweis(text: String) {
    val medizin = text.contains("allerg", ignoreCase = true)
    val f = if (medizin) Color(0xFFE5322D) else SkiFarben.sun
    Row(
        Modifier.fillMaxWidth().background(f.copy(alpha = 0.1f), MaterialTheme.shapes.medium).padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Symbol(R.drawable.ic_warning, null, Modifier.size(20.dp), f)
        Spacer(Modifier.width(10.dp))
        Text(text, style = MaterialTheme.typography.bodyMedium)
    }
}

/** Eltern antippen = anrufen */
@Composable
fun ElternZeile(eltern: Eltern, context: Context) {
    ListItem(
        colors = ohneGrund,
        modifier = Modifier.clickable { anrufen(context, eltern.phone) },
        headlineContent = { Text(eltern.name, fontWeight = FontWeight.SemiBold) },
        supportingContent = { Text("${stringResource(R.string.school_parent)} · ${eltern.phone}") },
        leadingContent = {
            Box(Modifier.size(40.dp).background(SkiFarben.ok.copy(alpha = 0.15f), CircleShape), contentAlignment = Alignment.Center) {
                Symbol(R.drawable.ic_call, null, farbe = SkiFarben.ok)
            }
        },
    )
}

/**
 * Auswahl als Bottom Sheet mit Ziehgriff statt als Dialog: Titel, kurzer Text,
 * darunter die Optionen als segmentierte Liste.
 */
@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
private fun WahlBlatt(titel: String, text: String?, onAbbrechen: () -> Unit, inhalt: androidx.compose.foundation.lazy.LazyListScope.() -> Unit) {
    androidx.compose.material3.ModalBottomSheet(
        onDismissRequest = onAbbrechen,
        sheetState = androidx.compose.material3.rememberModalBottomSheetState(skipPartiallyExpanded = true),
    ) {
        androidx.compose.foundation.lazy.LazyColumn(contentPadding = androidx.compose.foundation.layout.PaddingValues(bottom = 24.dp)) {
            item {
                Text(titel, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 24.dp))
                text?.let {
                    Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(start = 24.dp, end = 24.dp, top = 4.dp))
                }
                Spacer(Modifier.height(16.dp))
            }
            inhalt()
        }
    }
}

/** In welche Gruppe soll das Kind? (wie pick-group.js) */
@Composable
fun GruppeWaehlen(schule: Skischule, kind: Schueler, jetzt: String?, onWahl: (String) -> Unit, onAbbrechen: () -> Unit) {
    val gruppen = schule.groups.entries.toList()
    WahlBlatt(stringResource(R.string.school_move_title, kind.name), stringResource(R.string.school_move_text), onAbbrechen) {
        items(gruppen.size) { i ->
            val (id, g) = gruppen[i]
            val hier = id == jetzt
            at.skitag.android.ui.SegZeile(
                i, gruppen.size,
                onClick = if (hier) null else ({ onWahl(id) }),
                farbe = if (hier) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surfaceContainerLowest,
                headlineContent = { Text(g.name, fontWeight = FontWeight.SemiBold) },
                supportingContent = { Text("${g.teacher} · ${g.level} · ${stringResource(R.string.school_kids_n, g.kids.size)}") },
                leadingContent = { at.skitag.android.ui.Avatar(g.teacher, farbe(g.color), 40.dp) },
                trailingContent = { if (hier) Text(stringResource(R.string.school_move_now), color = MaterialTheme.colorScheme.onSecondaryContainer) },
            )
        }
    }
}

/** Auswahl in einer Liste (z. B. freier Chip) */
data class Wahl(val wert: String, val titel: String, val text: String? = null)

@Composable
fun AuswahlDialog(titel: String, text: String?, optionen: List<Wahl>, onWahl: (String) -> Unit, onAbbrechen: () -> Unit) {
    WahlBlatt(titel, text, onAbbrechen) {
        items(optionen.size) { i ->
            val o = optionen[i]
            at.skitag.android.ui.SegZeile(
                i, optionen.size,
                onClick = { onWahl(o.wert) },
                headlineContent = { Text(o.titel, fontWeight = FontWeight.SemiBold) },
                supportingContent = o.text?.let { { Text(it) } },
                leadingContent = { Symbol(R.drawable.ic_battery_5_bar, null) },
            )
        }
    }
}

/** Was im Formular steht */
data class NeuerSchueler(
    val name: String, val alter: Int?, val koennen: String, val gruppe: String?,
    val chip: String?, val eltern: String, val telefon: String, val hinweis: String,
)

/**
 * Neuer Schüler als Bottom Sheet. Büro: mit Gruppe, Chip und Hinweis.
 * Privatlehrer: nur Name, Alter, Können, Kontakt und Telefon für den geliehenen Chip.
 * onSpeichern gibt einen Fehlertext zurück oder null, wenn es geklappt hat.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun SchuelerFormular(
    titel: String,
    text: String,
    ok: String,
    gruppen: List<Pair<String, String>> = emptyList(),
    chips: List<Pair<String, String>>? = null,
    mitHinweis: Boolean = false,
    elternTitel: String = stringResource(R.string.school_parent),
    onSpeichern: suspend (NeuerSchueler) -> Antwort,
    onFertig: (NeuerSchueler?) -> Unit,
) {
    val zustand = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf("") }
    var alter by remember { mutableStateOf("") }
    var koennen by remember { mutableStateOf("") }
    var gruppe by remember { mutableStateOf(gruppen.firstOrNull()?.first) }
    var chip by remember { mutableStateOf(chips?.firstOrNull()?.first) }
    var eltern by remember { mutableStateOf("") }
    var telefon by remember { mutableStateOf("") }
    var hinweis by remember { mutableStateOf("") }
    var fehler by remember { mutableStateOf<String?>(null) }
    var laeuft by remember { mutableStateOf(false) }

    ModalBottomSheet(onDismissRequest = { onFertig(null) }, sheetState = zustand) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).imePadding().navigationBarsPadding()
                .padding(horizontal = 24.dp).padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(titel, style = MaterialTheme.typography.headlineSmall)
            Text(text, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            OutlinedTextField(name, { name = it }, label = { Text(stringResource(R.string.form_first_name)) }, singleLine = true, modifier = Modifier.fillMaxWidth())
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedTextField(
                    alter, { alter = it.filter(Char::isDigit).take(2) }, label = { Text(stringResource(R.string.form_age)) }, singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), modifier = Modifier.weight(1f),
                )
                OutlinedTextField(koennen, { koennen = it }, label = { Text(stringResource(R.string.school_level)) }, singleLine = true, modifier = Modifier.weight(2f))
            }
            if (gruppen.isNotEmpty()) {
                Text(stringResource(R.string.office_group), style = MaterialTheme.typography.labelLarge)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    gruppen.forEach { (id, t) -> FilterChip(selected = gruppe == id, onClick = { gruppe = id }, label = { Text(t) }) }
                }
            }
            if (chips != null) {
                Text(stringResource(R.string.ops_fact_chip), style = MaterialTheme.typography.labelLarge)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    chips.forEach { (id, t) -> FilterChip(selected = chip == id, onClick = { chip = id }, label = { Text(t) }) }
                    FilterChip(selected = chip == null, onClick = { chip = null }, label = { Text(stringResource(R.string.office_chip_later)) })
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedTextField(eltern, { eltern = it }, label = { Text(elternTitel) }, singleLine = true, modifier = Modifier.weight(1f))
                OutlinedTextField(
                    telefon, { telefon = it }, label = { Text(stringResource(R.string.form_phone)) }, singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone), modifier = Modifier.weight(1f),
                )
            }
            if (mitHinweis) {
                OutlinedTextField(
                    hinweis, { hinweis = it }, label = { Text(stringResource(R.string.office_note)) },
                    placeholder = { Text(stringResource(R.string.office_note_ph)) }, modifier = Modifier.fillMaxWidth(),
                )
            }
            fehler?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = { scope.launch { zustand.hide(); onFertig(null) } }) { Text(stringResource(R.string.cancel)) }
                Spacer(Modifier.width(8.dp))
                Button(
                    enabled = !laeuft,
                    onClick = {
                        val daten = NeuerSchueler(name, alter.toIntOrNull(), koennen, gruppe, chip, eltern, telefon, hinweis)
                        laeuft = true
                        scope.launch {
                            val a = onSpeichern(daten)
                            laeuft = false
                            if (a.ok) { zustand.hide(); onFertig(daten) } else fehler = a.fehler
                        }
                    },
                ) { Text(ok) }
            }
        }
    }
}
