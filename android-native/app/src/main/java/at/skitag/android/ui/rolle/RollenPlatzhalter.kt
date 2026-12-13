package at.skitag.android.ui.rolle

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.Button
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import at.skitag.android.R
import at.skitag.android.data.Rolle
import at.skitag.android.data.Sitzung
import at.skitag.android.ui.SkiFarben
import at.skitag.android.ui.Symbol

/** Stufe 1: Bergbahn, Lehrer, Büro und Privatlehrer sehen erst eine Seite mit ihrer Rolle und Abmelden. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RollenPlatzhalter(sitzung: Sitzung, onAbmelden: () -> Unit) {
    var fragen by remember { mutableStateOf(false) }
    val (titel, symbol) = when (sitzung.rolleEnum) {
        Rolle.STAFF -> R.string.role_staff to R.drawable.ic_emergency
        Rolle.TEACHER -> R.string.role_teacher to R.drawable.ic_school
        Rolle.OFFICE -> R.string.role_office to R.drawable.ic_apartment
        Rolle.PRIVATE -> R.string.role_private to R.drawable.ic_badge
        Rolle.GUEST -> R.string.role_guest to R.drawable.ic_person
    }
    val rolle = stringResource(titel)
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(rolle) },
                actions = { IconButton(onClick = { fragen = true }) { Symbol(R.drawable.ic_logout, stringResource(R.string.logout_ok)) } },
            )
        },
    ) { innen ->
        Column(
            Modifier.fillMaxSize().padding(innen).padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Box(Modifier.size(72.dp).background(SkiFarben.sky, CircleShape), contentAlignment = Alignment.Center) {
                Symbol(symbol, null, Modifier.size(40.dp), Color.White)
            }
            Text(stringResource(R.string.role_hello, sitzung.name), style = MaterialTheme.typography.headlineLarge)
            Card(Modifier.fillMaxWidth(), shape = MaterialTheme.shapes.extraLarge, colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                Column(Modifier.padding(vertical = 8.dp)) {
                    ListItem(colors = androidx.compose.material3.ListItemDefaults.colors(containerColor = Color.Transparent), headlineContent = { Text(rolle) }, supportingContent = { Text("Rolle") }, leadingContent = { Symbol(symbol, null) })
                    sitzung.schule?.let { ListItem(colors = androidx.compose.material3.ListItemDefaults.colors(containerColor = Color.Transparent), headlineContent = { Text(it) }, supportingContent = { Text(stringResource(R.string.role_school)) }, leadingContent = { Symbol(R.drawable.ic_school, null) }) }
                    sitzung.gruppe?.let { ListItem(colors = androidx.compose.material3.ListItemDefaults.colors(containerColor = Color.Transparent), headlineContent = { Text(it) }, supportingContent = { Text(stringResource(R.string.tab_group)) }, leadingContent = { Symbol(R.drawable.ic_group, null) }) }
                    sitzung.chip?.let { ListItem(colors = androidx.compose.material3.ListItemDefaults.colors(containerColor = Color.Transparent), headlineContent = { Text(it) }, supportingContent = { Text(stringResource(R.string.chip_title)) }, leadingContent = { Symbol(R.drawable.ic_vibration, null) }) }
                }
            }
            Text(stringResource(R.string.role_soon_title), style = MaterialTheme.typography.titleLarge)
            Text(stringResource(R.string.role_soon_text, rolle), color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(8.dp))
            OutlinedButton(onClick = { fragen = true }) {
                Symbol(R.drawable.ic_logout, null)
                Text("  " + stringResource(R.string.logout_ok))
            }
        }
    }
    if (fragen) {
        AlertDialog(
            onDismissRequest = { fragen = false },
            title = { Text(stringResource(R.string.logout_title)) },
            text = { Text(stringResource(R.string.logout_text)) },
            confirmButton = { Button(onClick = { fragen = false; onAbmelden() }) { Text(stringResource(R.string.logout_ok)) } },
            dismissButton = { TextButton(onClick = { fragen = false }) { Text(stringResource(R.string.cancel)) } },
        )
    }
}
