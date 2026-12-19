package at.skitag.android.ui

import androidx.compose.ui.graphics.luminance
import androidx.annotation.DrawableRes
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.heightIn
import androidx.compose.runtime.remember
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
    kopf: (@Composable () -> Unit)? = null,
) {
    // wie das Menü der Browser-App (.menu): eine weiße Karte, Rundung 28, Kopf mit Name, darunter schlichte Zeilen
    @Suppress("UNUSED_EXPRESSION") farbe
    if (!offen) return
    val dichte = androidx.compose.ui.platform.LocalDensity.current
    val zu = remember { androidx.compose.animation.core.MutableTransitionState(false) }.apply { targetState = true }
    androidx.compose.ui.window.Popup(
        alignment = Alignment.TopEnd,
        offset = with(dichte) { androidx.compose.ui.unit.IntOffset(0, 62.dp.roundToPx()) },
        onDismissRequest = onSchliessen,
        properties = androidx.compose.ui.window.PopupProperties(focusable = true),
    ) {
        androidx.compose.animation.AnimatedVisibility(
            zu,
            enter = androidx.compose.animation.fadeIn() + androidx.compose.animation.scaleIn(initialScale = 0.92f, transformOrigin = androidx.compose.ui.graphics.TransformOrigin(1f, 0f)),
        ) {
            val form = androidx.compose.foundation.shape.RoundedCornerShape(28.dp)
            Column(
                Modifier.padding(start = 24.dp, bottom = 24.dp).width(312.dp).schatten2(form).clip(form).background(papier).padding(vertical = 8.dp),
            ) {
                Column(Modifier.padding(start = 22.dp, end = 22.dp, top = 14.dp, bottom = 8.dp)) {
                    Text(name, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 1, overflow = TextOverflow.Ellipsis)
                    if (unter.isNotEmpty()) {
                        Text(unter, style = MaterialTheme.typography.bodyMedium, color = tinte3, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    }
                }
                if (kopf != null) Box(Modifier.padding(horizontal = 12.dp, vertical = 4.dp)) { kopf() }
                gruppen.flatten().forEach { p ->
                    val c = if (p.gefahr) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface
                    Row(
                        Modifier.fillMaxWidth().heightIn(min = 56.dp).clickable { onSchliessen(); p.onClick() }.padding(horizontal = 22.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Symbol(p.symbol, null, Modifier.size(24.dp), c)
                        Spacer(Modifier.width(16.dp))
                        Text(p.text, color = c, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Medium)
                    }
                }
            }
        }
    }
}

/** Zwei Knöpfe in einer Eis-Schiene, der gewählte schwarz (.seg wie „Im Dienst | Pause“) */
@Composable
fun Schiene(links: Pair<String, Int>, rechts: Pair<String, Int>, linksAn: Boolean, onWahl: (Boolean) -> Unit, modifier: Modifier = Modifier, aktiv: Boolean = true) {
    val aussen = androidx.compose.foundation.shape.RoundedCornerShape(22.dp)
    val innen = androidx.compose.foundation.shape.RoundedCornerShape(18.dp)
    Row(modifier.fillMaxWidth().clip(aussen).background(eis).padding(4.dp)) {
        listOf(true to links, false to rechts).forEach { (istLinks, t) ->
            val an = istLinks == linksAn
            Row(
                Modifier.weight(1f).height(50.dp)
                    .let { if (an) it.schattenTinte(innen).clip(innen).background(MaterialTheme.colorScheme.primary) else it.clip(innen) }
                    .clickable(enabled = aktiv) { onWahl(istLinks) },
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
            ) {
                val c = if (an) MaterialTheme.colorScheme.onPrimary else tinte2
                Symbol(t.second, null, Modifier.size(20.dp), c)
                Spacer(Modifier.width(8.dp))
                Text(t.first, color = c, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, maxLines = 1)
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
