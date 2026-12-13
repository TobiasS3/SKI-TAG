package at.skitag.android.ui

import androidx.annotation.DrawableRes
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/*
 * Bausteine im Aussehen der Browser-App (Ordner css/components und views):
 * weiße Karten mit weichen, mehrlagigen Schatten, Tab-Leiste mit gleitender schwarzer Fläche,
 * Kopfkarte oben mit großer schmaler Zahl, Pillen-Knöpfe auf der Karte.
 * Material 3 bleibt das Gerüst (Blatt, Zurück-Geste, Dialoge), das Aussehen kommt von hier.
 */

/** Hell oder dunkel? (Die Browser-App kennt nur hell; im Dunkeln nehmen wir die Nacht-Töne.) */
@Composable
fun istDunkel() = MaterialTheme.colorScheme.background.luminance() < 0.5f

/** --paper: Karten */
val papier @Composable get() = MaterialTheme.colorScheme.surfaceContainerLowest
/** --ice: ruhige Füllflächen */
val eis @Composable get() = MaterialTheme.colorScheme.surfaceContainer
/** --ink-2 / --ink-3 */
val tinte2 @Composable get() = MaterialTheme.colorScheme.onSurfaceVariant
val tinte3 @Composable get() = if (istDunkel()) SkiFarben.nightMuted else SkiFarben.ink3

/** --shadow-1: 0 1px 1px .04, 0 2px 6px .06 */
fun Modifier.schatten1(form: Shape) = this
    .dropShadow(form, Shadow(radius = 1.dp, color = Color.Black, offset = DpOffset(0.dp, 1.dp), alpha = 0.04f))
    .dropShadow(form, Shadow(radius = 6.dp, color = Color.Black, offset = DpOffset(0.dp, 2.dp), alpha = 0.06f))

/** --shadow-2: 0 1px 2px .05, 0 8px 24px .1 */
fun Modifier.schatten2(form: Shape) = this
    .dropShadow(form, Shadow(radius = 2.dp, color = Color.Black, offset = DpOffset(0.dp, 1.dp), alpha = 0.05f))
    .dropShadow(form, Shadow(radius = 24.dp, color = Color.Black, offset = DpOffset(0.dp, 8.dp), alpha = 0.10f))

/** Schatten unter schwarzen Flächen (aktiver Tab, Knöpfe): 0 4px 12px .25 */
fun Modifier.schattenTinte(form: Shape) =
    dropShadow(form, Shadow(radius = 12.dp, color = Color.Black, offset = DpOffset(0.dp, 4.dp), alpha = 0.25f))

/** Weiße Karte (.ops-card, .card): Rundung 24, --shadow-1 */
@Composable
fun Papier(
    modifier: Modifier = Modifier,
    form: Shape = RoundedCornerShape(24.dp),
    farbe: Color = papier,
    schatten: Int = 1,
    onClick: (() -> Unit)? = null,
    inhalt: @Composable ColumnScope.() -> Unit,
) {
    val m = when (schatten) { 0 -> modifier; 2 -> modifier.schatten2(form); else -> modifier.schatten1(form) }
    Column(
        m.clip(form).background(farbe).let { if (onClick != null) it.clickable(onClick = onClick) else it },
        content = { CompositionLocalProvider(LocalContentColor provides MaterialTheme.colorScheme.onSurface) { inhalt() } },
    )
}

/** Große, schmale Zahl (--font-display) */
fun anzeigeStil(groesse: TextUnit) = TextStyle(fontFamily = SkiSchrift.anzeige, fontWeight = FontWeight.Bold, fontSize = groesse, lineHeight = groesse * 1.0f)

/** Überschrift über einer Liste: „HEUTE ERLEDIGT“ (.ops-h) */
@Composable
fun AbschnittTitel(text: String, modifier: Modifier = Modifier) {
    Text(
        text.uppercase(), modifier.padding(start = 20.dp, end = 20.dp, top = 20.dp, bottom = 8.dp),
        style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.6.sp, color = tinte3,
    )
}

/** Kleine farbige Pille: „Frei“, „Im Einsatz“, „Abtransport“ */
@Composable
fun StatusPille(text: String, farbe: Color, modifier: Modifier = Modifier) {
    Text(
        text, modifier.clip(CircleShape).background(farbe.copy(alpha = if (istDunkel()) 0.22f else 0.12f)).padding(horizontal = 11.dp, vertical = 4.dp),
        color = if (farbe == SkiFarben.ink3 || farbe == SkiFarben.ink2) tinte2 else farbe,
        style = MaterialTheme.typography.labelMedium, fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 1,
    )
}

/** Kennzahl-Kachel (.ops-stat): große Zahl, darunter grau */
@Composable
fun StatKachel(zahl: String, text: String, modifier: Modifier = Modifier, farbe: Color? = null, punkt: Color? = null) {
    Papier(modifier, form = RoundedCornerShape(20.dp)) {
        if (punkt == null) {
            Column(Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
                Text(zahl, style = anzeigeStil(30.sp), color = farbe ?: MaterialTheme.colorScheme.onSurface)
                Text(text, style = MaterialTheme.typography.labelLarge, fontSize = 13.sp, color = tinte3, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        } else {
            Row(Modifier.padding(horizontal = 10.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(9.dp).background(punkt, CircleShape))
                Spacer(Modifier.width(6.dp))
                Text(zahl, style = anzeigeStil(24.sp))
                Spacer(Modifier.width(6.dp))
                Text(text, style = MaterialTheme.typography.bodyMedium, fontSize = 13.sp, color = tinte3, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

data class TabEintrag(val titel: String, @param:DrawableRes val symbol: Int, val punkt: Boolean = false)

/**
 * Tab-Leiste aus panel.css (.sheet-tabs): weiße Leiste, Rundung 18, darin gleitet eine schwarze Fläche
 * (Rundung 12) unter den gewählten Tab. Symbol oben, Wort darunter.
 * [navy] = Gast-Ausführung aus guest.css: dunkelblaue Leiste, orange Fläche.
 */
@Composable
fun TabLeiste(eintraege: List<TabEintrag>, gewaehlt: Int, onWahl: (Int) -> Unit, modifier: Modifier = Modifier, navy: Boolean = false) {
    val leiste = RoundedCornerShape(18.dp)
    val tinte = RoundedCornerShape(12.dp)
    val grund = if (navy) GastFarben.navy else papier
    val aktivGrund = if (navy) GastFarben.sun else MaterialTheme.colorScheme.primary
    val aktivText = if (navy) Color.White else MaterialTheme.colorScheme.onPrimary
    val ruhig = if (navy) Color.White.copy(alpha = 0.72f) else tinte2
    BoxWithConstraints(modifier.fillMaxWidth().padding(horizontal = 12.dp).schatten1(leiste).clip(leiste).background(grund).padding(4.dp)) {
        val breite = maxWidth / eintraege.size.coerceAtLeast(1)
        val x by animateDpAsState(breite * gewaehlt, spring(dampingRatio = 0.72f, stiffness = 500f), label = "tab")
        Box(Modifier.offset(x = x).width(breite).height(54.dp).schattenTinte(tinte).clip(tinte).background(aktivGrund))
        Row(Modifier.fillMaxWidth()) {
            eintraege.forEachIndexed { i, t ->
                val an = i == gewaehlt
                Column(
                    Modifier.weight(1f).height(54.dp).clip(tinte).clickable { onWahl(i) },
                    horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
                ) {
                    Box {
                        Symbol(t.symbol, null, Modifier.size(22.dp), if (an) aktivText else ruhig)
                        if (t.punkt) Box(Modifier.align(Alignment.TopEnd).offset(x = 5.dp, y = (-2).dp).size(9.dp).background(SkiFarben.sun, CircleShape))
                    }
                    Spacer(Modifier.height(2.dp))
                    Text(
                        t.titel, color = if (an) aktivText else ruhig, maxLines = 1, overflow = TextOverflow.Ellipsis,
                        style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold,
                    )
                }
            }
        }
    }
}

/**
 * Kopfkarte oben (.topbar der Mitarbeiter-Ansichten): weiße Karte, Rundung 28, links ein grüner Punkt mit
 * „Leitstand · live“ und eine große schmale Zahl, rechts Kacheln und das schwarze Namens-Quadrat.
 */
@Composable
fun Kopfkarte(
    kicker: String,
    punkt: Color,
    modifier: Modifier = Modifier,
    links: @Composable () -> Unit,
    rechts: @Composable RowScope.() -> Unit,
) {
    val form = RoundedCornerShape(28.dp)
    Row(
        modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp).schatten2(form).clip(form).background(papier)
            .padding(start = 20.dp, end = 8.dp, top = 8.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(9.dp).background(punkt, CircleShape))
                Spacer(Modifier.width(6.dp))
                Text(kicker, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = tinte2, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            CompositionLocalProvider(LocalContentColor provides MaterialTheme.colorScheme.onSurface) { links() }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically, content = rechts)
    }
}

/** Kachel in der Kopfkarte (.pill-alarms, .pill-wind): Rundung 18, Symbol über Zahl */
@Composable
fun KopfKachel(onClick: () -> Unit, grund: Color, farbe: Color, modifier: Modifier = Modifier, inhalt: @Composable ColumnScope.() -> Unit) {
    val form = RoundedCornerShape(18.dp)
    Column(
        modifier.heightIn(min = 64.dp).width(56.dp).clip(form).background(grund).clickable(onClick = onClick).padding(vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
    ) { CompositionLocalProvider(LocalContentColor provides farbe) { inhalt() } }
}

/** Schwarzes Namens-Quadrat (öffnet das Menü) */
@Composable
fun NamensQuadrat(buchstabe: String, onClick: () -> Unit, grund: Color = MaterialTheme.colorScheme.primary) {
    val form = RoundedCornerShape(16.dp)
    Box(
        Modifier.size(54.dp).schattenTinte(form).clip(form).background(grund).clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(buchstabe, color = if (grund == MaterialTheme.colorScheme.primary) MaterialTheme.colorScheme.onPrimary else Color.White,
            style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Black)
    }
}

/** Pille auf der Karte (.map-pill): „Chips aus“, „Gruppe“, „Alle“ */
@Composable
fun KartenPille(text: String, @DrawableRes symbol: Int, onClick: () -> Unit, modifier: Modifier = Modifier, an: Boolean = false) {
    val form = CircleShape
    Row(
        modifier.height(54.dp).schatten2(form).clip(form).background(if (an) MaterialTheme.colorScheme.primary else papier)
            .clickable(onClick = onClick).padding(horizontal = 18.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        val f = if (an) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface
        Symbol(symbol, null, Modifier.size(22.dp), f)
        Spacer(Modifier.width(8.dp))
        Text(text, color = f, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, maxLines = 1)
    }
}

/** Runder Knopf auf der Karte (.icon-btn): 54, weiß mit Schatten */
@Composable
fun KartenRund(@DrawableRes symbol: Int, beschreibung: String?, onClick: () -> Unit, modifier: Modifier = Modifier, grund: Color = papier, farbe: Color = MaterialTheme.colorScheme.onSurface) {
    Box(
        modifier.size(54.dp).schatten2(CircleShape).clip(CircleShape).background(grund).clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Symbol(symbol, beschreibung, Modifier.size(24.dp), farbe) }
}

/** Großer Pillen-Knopf (.btn): Rundung pill, mind. 52 hoch */
@Composable
fun PillenKnopf(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    @DrawableRes symbol: Int? = null,
    grund: Color = MaterialTheme.colorScheme.primary,
    farbe: Color = MaterialTheme.colorScheme.onPrimary,
    schatten: Boolean = true,
) {
    val form = CircleShape
    Row(
        modifier.heightIn(min = 54.dp).let { if (schatten) it.schattenTinte(form) else it }.clip(form).background(grund)
            .clickable(onClick = onClick).padding(horizontal = 20.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
    ) {
        if (symbol != null) { Symbol(symbol, null, Modifier.size(22.dp), farbe); Spacer(Modifier.width(10.dp)) }
        Text(text, color = farbe, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** Ruhiger Knopf (.btn-quiet): Eis-Fläche mit feiner Linie */
@Composable
fun RuhigKnopf(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, @DrawableRes symbol: Int? = null) {
    val form = CircleShape
    Row(
        modifier.heightIn(min = 54.dp).clip(form)
            .border(1.5.dp, MaterialTheme.colorScheme.outlineVariant, form)
            .clickable(onClick = onClick).padding(horizontal = 20.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
    ) {
        if (symbol != null) { Symbol(symbol, null, Modifier.size(22.dp)); Spacer(Modifier.width(10.dp)) }
        Text(text, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, maxLines = 1)
    }
}

/** Senkrechter Farbstreifen links an einer Karte (.ops-card::before) */
@Composable
fun RowScope.Streifen(farbe: Color) {
    Box(Modifier.width(6.dp).fillMaxHeight().background(farbe))
}

/** Suchfeld (.search): weiße Pille mit Schatten, Lupe links, keine Umrandung */
@Composable
fun SuchFeld(wert: String, onWert: (String) -> Unit, platzhalter: String, modifier: Modifier = Modifier) {
    val form = CircleShape
    Row(
        modifier.height(54.dp).schatten1(form).clip(form).background(papier).padding(horizontal = 18.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Symbol(at.skitag.android.R.drawable.ic_search, null, Modifier.size(22.dp), tinte2)
        Spacer(Modifier.width(12.dp))
        Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
            if (wert.isEmpty()) Text(platzhalter, color = tinte3, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            androidx.compose.foundation.text.BasicTextField(
                wert, onWert, singleLine = true,
                textStyle = MaterialTheme.typography.bodyLarge.copy(color = MaterialTheme.colorScheme.onSurface),
                cursorBrush = androidx.compose.ui.graphics.SolidColor(MaterialTheme.colorScheme.onSurface),
                keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(imeAction = androidx.compose.ui.text.input.ImeAction.Search),
                modifier = Modifier.fillMaxWidth(),
            )
        }
        if (wert.isNotEmpty()) {
            Box(Modifier.size(32.dp).clip(CircleShape).clickable { onWert("") }, contentAlignment = Alignment.Center) {
                Symbol(at.skitag.android.R.drawable.ic_close, null, Modifier.size(18.dp), tinte2)
            }
        }
    }
}
