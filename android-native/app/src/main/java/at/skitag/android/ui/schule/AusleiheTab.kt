package at.skitag.android.ui.schule

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.unit.dp
import at.skitag.android.R
import at.skitag.android.data.Eltern
import at.skitag.android.data.Skischule
import at.skitag.android.data.FakeSchule
import at.skitag.android.ui.segment
import at.skitag.android.ui.SkiFarben
import at.skitag.android.ui.Symbol
import kotlinx.coroutines.launch

/** Privatlehrer: geliehene Chips, Schüler eintragen, Rückgabe (wie loan-panel.js) */
@Composable
fun AusleiheTab(modell: SchulModell, schule: Skischule, sekunde: Long, onMelden: (String) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var eintragen by remember { mutableStateOf<String?>(null) }
    var zurueck by remember { mutableStateOf<List<String>?>(null) }
    @Suppress("UNUSED_EXPRESSION") sekunde
    val leih = FakeSchule.ausleihen(schule).lastOrNull()

    if (leih == null) {
        Column(Modifier.fillMaxWidth().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Symbol(R.drawable.ic_battery_5_bar, null, Modifier.size(40.dp), MaterialTheme.colorScheme.outline)
            Text(stringResource(R.string.loan_none), style = MaterialTheme.typography.titleMedium)
            Text(stringResource(R.string.loan_none_text), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        return
    }
    val kinder = schule.alleSchueler
    val offen = leih.chips.filter { it.returned == null }
    val beiSchuelern = offen.count { c -> kinder.any { it.chip == c.chip } }
    val rest = sekundenBis(modell.uhr.zeit(), leih.returnBy)

    LazyColumn(contentPadding = PaddingValues(bottom = 24.dp)) {
        item {
            val spaet = rest <= 0 && offen.isNotEmpty()
            val bald = rest in 1..1799
            Card(Modifier.fillMaxWidth().padding(16.dp), colors = CardDefaults.cardColors(
                containerColor = if (spaet) Color(0xFFE5322D).copy(alpha = 0.1f) else if (bald) SkiFarben.sun.copy(alpha = 0.15f) else MaterialTheme.colorScheme.surfaceContainer,
            )) {
                Column(Modifier.padding(16.dp)) {
                    Text(stringResource(R.string.loan_from, leih.place ?: "", leih.since), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(stringResource(R.string.loan_return_by, leih.returnBy), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                        if (offen.isNotEmpty()) Text(
                            if (spaet) stringResource(R.string.loan_late) else stringResource(R.string.school_plan_in, dauer(rest)),
                            fontWeight = FontWeight.Bold, color = if (spaet) Color(0xFFE5322D) else if (bald) SkiFarben.sunDeep else MaterialTheme.colorScheme.onSurface,
                        )
                    }
                    if (offen.isEmpty()) Text(stringResource(R.string.loan_all_back), color = SkiFarben.ok, fontWeight = FontWeight.Bold)
                }
            }
            Zahlen(
                Triple("${leih.chips.size}", stringResource(R.string.loan_stat_total), null),
                Triple("$beiSchuelern", stringResource(R.string.loan_stat_students), SkiFarben.sky),
                Triple("${leih.chips.size - offen.size}", stringResource(R.string.loan_stat_back), SkiFarben.ok),
            )
        }
        itemsIndexed(leih.chips, key = { _, c -> c.chip }) { i, c ->
            val kind = kinder.firstOrNull { it.chip == c.chip }
            val lehrer = c.role == "teacher"
            ListItem(
                colors = ohneGrund,
                modifier = Modifier.segment(i, leih.chips.size),
                leadingContent = {
                    if (kind != null) KindKreis(kind.name, farbe(kind.color))
                    else Symbol(if (lehrer) R.drawable.ic_person else R.drawable.ic_battery_5_bar, null,
                        farbe = if (c.returned != null) MaterialTheme.colorScheme.outline else SkiFarben.sky)
                },
                headlineContent = { Text(c.chip, fontWeight = FontWeight.SemiBold) },
                supportingContent = {
                    Text(listOf(
                        when { lehrer -> stringResource(R.string.loan_chip_mine); kind != null -> kind.name; c.name != null -> c.name; else -> stringResource(R.string.loan_chip_free) },
                        c.returned?.let { stringResource(R.string.loan_chip_back, it) } ?: stringResource(R.string.loan_chip_out),
                    ).joinToString(" · "))
                },
                trailingContent = {
                    when {
                        c.returned != null || lehrer -> Unit
                        kind == null -> FilledTonalButton(onClick = { eintragen = c.chip }) {
                            Symbol(R.drawable.ic_add, null, Modifier.size(18.dp)); Spacer(Modifier.width(4.dp)); Text(stringResource(R.string.loan_chip_assign))
                        }
                        else -> TextButton(onClick = { zurueck = listOf(c.chip) }) { Text(stringResource(R.string.loan_chip_return)) }
                    }
                },
            )
        }
        item {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (offen.isNotEmpty()) OutlinedButton(onClick = { zurueck = offen.map { it.chip } }, modifier = Modifier.fillMaxWidth()) {
                    Text(stringResource(R.string.loan_return_all, offen.size))
                }
                Text(
                    if (schule.returnAt.isNotEmpty()) stringResource(R.string.loan_where, schule.returnAt.joinToString(" · "))
                    else stringResource(R.string.loan_where_any),
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text(stringResource(R.string.loan_foot), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }

    eintragen?.let { chip ->
        SchuelerFormular(
            titel = stringResource(R.string.loan_assign_title, chip),
            text = stringResource(R.string.loan_assign_text),
            ok = stringResource(R.string.loan_assign_ok),
            elternTitel = stringResource(R.string.form_contact),
            onSpeichern = { n ->
                modell.schuelerNeu(modell.gruppeId ?: "", n.name, n.alter, n.koennen, Eltern(n.eltern.ifBlank { "–" }, n.telefon.trim()), chip, null)
            },
            onFertig = { n -> eintragen = null; if (n != null) onMelden(context.getString(R.string.loan_assign_done, n.name.trim())) },
        )
    }
    zurueck?.let { chips ->
        AlertDialog(
            onDismissRequest = { zurueck = null },
            title = { Text(if (chips.size == 1) stringResource(R.string.loan_return_title, chips[0]) else stringResource(R.string.loan_return_title_many, chips.size)) },
            text = { Text(stringResource(R.string.loan_return_text)) },
            confirmButton = {
                Button(onClick = {
                    zurueck = null
                    scope.launch {
                        val a = modell.zurueckgeben(leih.id, chips)
                        onMelden(when {
                            !a.ok -> a.fehler ?: ""
                            a.text == "alle" -> context.getString(R.string.loan_all_back)
                            else -> context.getString(R.string.loan_return_done, a.text)
                        })
                    }
                }) { Text(stringResource(R.string.loan_return_ok)) }
            },
            dismissButton = { TextButton(onClick = { zurueck = null }) { Text(stringResource(R.string.cancel)) } },
        )
    }
}
