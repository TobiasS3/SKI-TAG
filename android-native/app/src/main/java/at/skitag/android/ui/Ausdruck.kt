package at.skitag.android.ui

import androidx.compose.ui.graphics.luminance
import androidx.annotation.DrawableRes
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.DropdownMenuGroup
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.DropdownMenuPopup
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialShapes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuDefaults
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Text
import androidx.compose.material3.toShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.Role

/*
 * Bausteine im Stil von Material 3 Expressive, die alle Ansichten teilen:
 * segmentierte Listen, Menü mit Gruppen, Avatar mit Keks-Form, Ladeanzeige.
 */

/**
 * Eine Zeile einer segmentierten Liste: zusammen bilden die Zeilen einen Block mit runden Außenecken
 * und schmalen Lücken. [i] ist die Stelle in der Liste, [n] die Anzahl der Zeilen.
 */
@Composable
fun SegZeile(
    i: Int,
    n: Int,
    modifier: Modifier = Modifier,
    rand: Dp = 16.dp,
    onClick: (() -> Unit)? = null,
    farbe: Color = MaterialTheme.colorScheme.surfaceContainerLowest,
    overlineContent: @Composable (() -> Unit)? = null,
    supportingContent: @Composable (() -> Unit)? = null,
    leadingContent: @Composable (() -> Unit)? = null,
    trailingContent: @Composable (() -> Unit)? = null,
    headlineContent: @Composable () -> Unit,
) {
    val formen = ListItemDefaults.segmentedShapes(i, n)
    val farben = ListItemDefaults.segmentedColors(containerColor = farbe)
    val m = modifier
        .padding(horizontal = rand)
        .padding(bottom = if (i < n - 1) ListItemDefaults.SegmentedGap else 0.dp)
    if (onClick != null) {
        SegmentedListItem(
            onClick = onClick, shapes = formen, modifier = m,
            leadingContent = leadingContent, trailingContent = trailingContent,
            overlineContent = overlineContent, supportingContent = supportingContent,
            colors = farben, content = headlineContent,
        )
    } else {
        SegmentedListItem(
            shapes = formen, modifier = m,
            leadingContent = leadingContent, trailingContent = trailingContent,
            overlineContent = overlineContent, supportingContent = supportingContent,
            colors = farben, content = headlineContent,
        )
    }
}

/** Überschrift über einem segmentierten Block */
@Composable
fun BlockTitel(text: String, modifier: Modifier = Modifier) {
    Text(
        text,
        modifier.padding(start = 28.dp, end = 16.dp, top = 20.dp, bottom = 8.dp),
        style = MaterialTheme.typography.titleSmall,
        fontWeight = FontWeight.Bold,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

/** Personen-Kreis mit Initiale. [keks] gibt die gewellte Keks-Form (Kinder, Schüler). */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun Avatar(name: String, farbe: Color, groesse: Dp = 44.dp, keks: Boolean = false, modifier: Modifier = Modifier) {
    val form = if (keks) MaterialShapes.Cookie9Sided.toShape() else MaterialShapes.Circle.toShape()
    Box(modifier.size(groesse).clip(form).background(farbe), contentAlignment = Alignment.Center) {
        Text(
            name.take(1).uppercase(),
            color = Color.White,
            fontWeight = FontWeight.Bold,
            style = if (groesse >= 44.dp) MaterialTheme.typography.titleMedium else MaterialTheme.typography.labelLarge,
        )
    }
}

/** Ladeanzeige mit wechselnden Formen statt des alten Kreisels */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun Laden(modifier: Modifier = Modifier, farbe: Color = MaterialTheme.colorScheme.secondary) {
    LoadingIndicator(modifier, color = farbe)
}

/** Ein Eintrag im Konto-Menü */
class MenuPunkt(val text: String, @param:DrawableRes val symbol: Int, val gefahr: Boolean = false, val onClick: () -> Unit)

/**
 * Menü hinter dem Avatar oben rechts: Kopf mit Name, darunter Gruppen von Einträgen
 * mit eigenen runden Flächen statt Trennlinien.
 */
@Composable
fun KontoMenue(
    offen: Boolean,
    onSchliessen: () -> Unit,
    name: String,
    unter: String,
    farbe: Color,
    gruppen: List<List<MenuPunkt>>,
) {
    val alle = gruppen.filter { it.isNotEmpty() }
    val anzahl = alle.size + 1
    DropdownMenuPopup(expanded = offen, onDismissRequest = onSchliessen, modifier = Modifier.width(IntrinsicSize.Max)) {
        DropdownMenuGroup(shapes = MenuDefaults.groupShape(0, anzahl), modifier = Modifier.fillMaxWidth(), containerColor = menuFarbe()) {
            Row(Modifier.padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Avatar(name, farbe, 40.dp)
                Spacer(Modifier.width(12.dp))
                Column {
                    Text(name, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    if (unter.isNotEmpty()) {
                        Text(
                            unter, style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
        alle.forEachIndexed { g, punkte ->
            Spacer(Modifier.height(MenuDefaults.GroupSpacing))
            DropdownMenuGroup(shapes = MenuDefaults.groupShape(g + 1, anzahl), modifier = Modifier.fillMaxWidth(), containerColor = menuFarbe()) {
                punkte.forEachIndexed { i, p ->
                    val c = if (p.gefahr) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface
                    DropdownMenuItem(
                        onClick = { onSchliessen(); p.onClick() },
                        text = { Text(p.text, color = c) },
                        shape = MenuDefaults.itemShape(i, punkte.size).shape,
                        leadingIcon = { Symbol(p.symbol, null, farbe = c) },
                    )
                }
            }
        }
    }
}

/** Eine Option in [VerbundeneWahl]: Text, Symbol und Farbe, wenn gewählt */
class Wahl(val text: String, @param:DrawableRes val symbol: Int? = null, val farbe: Color? = null)

/**
 * Verbundene Knöpfe (Button Group von Material 3 Expressive) statt der alten Segmentleiste:
 * der gewählte Knopf wird rund, die anderen bleiben eckig an den Nahtstellen.
 */
@Composable
fun VerbundeneWahl(
    optionen: List<Wahl>,
    gewaehlt: Int,
    onWahl: (Int) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    Row(modifier, horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(androidx.compose.material3.ButtonGroupDefaults.ConnectedSpaceBetween)) {
        optionen.forEachIndexed { i, o ->
            val formen = when (i) {
                0 -> androidx.compose.material3.ButtonGroupDefaults.connectedLeadingButtonShapes()
                optionen.lastIndex -> androidx.compose.material3.ButtonGroupDefaults.connectedTrailingButtonShapes()
                else -> androidx.compose.material3.ButtonGroupDefaults.connectedMiddleButtonShapes()
            }
            val farben = if (o.farbe != null) {
                androidx.compose.material3.ToggleButtonDefaults.colors(checkedContainerColor = o.farbe, checkedContentColor = Color.White)
            } else {
                androidx.compose.material3.ToggleButtonDefaults.colors()
            }
            androidx.compose.material3.ToggleButton(
                checked = i == gewaehlt,
                onCheckedChange = { onWahl(i) },
                modifier = Modifier.weight(1f).semantics { role = Role.RadioButton },
                enabled = enabled,
                shapes = formen,
                colors = farben,
            ) {
                if (o.symbol != null) {
                    Symbol(o.symbol, null, Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                }
                Text(o.text, maxLines = 1)
            }
        }
    }
}

/**
 * Hintergrund wie bei [SegZeile] für Zeilen, die mehr als eine Listenzeile enthalten
 * (z. B. eine Zeile mit aufklappbarem Detail darunter).
 */
@Composable
fun Modifier.segment(i: Int, n: Int, rand: Dp = 16.dp, farbe: Color = MaterialTheme.colorScheme.surfaceContainerLowest): Modifier {
    val form = ListItemDefaults.segmentedShapes(i, n).shape
    return this
        .padding(horizontal = rand)
        .padding(bottom = if (i < n - 1) ListItemDefaults.SegmentedGap else 0.dp)
        .clip(form)
        .background(farbe)
}

/** Menü-Gruppen: im Hellen wie vorgesehen, im Dunkeln eine Stufe heller, damit sie sich von Blatt und Karte abheben. */
@Composable
private fun menuFarbe(): Color =
    if (MaterialTheme.colorScheme.background.luminance() < 0.5f) MaterialTheme.colorScheme.surfaceContainerHighest
    else MenuDefaults.groupStandardContainerColor
