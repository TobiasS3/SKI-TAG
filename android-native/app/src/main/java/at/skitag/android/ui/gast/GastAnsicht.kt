package at.skitag.android.ui.gast

import android.app.Application
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.annotation.DrawableRes
import androidx.annotation.StringRes
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.MutableTransitionState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.BottomSheetScaffold
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberBottomSheetScaffoldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupProperties
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import at.skitag.android.R
import at.skitag.android.data.Sitzung
import at.skitag.android.data.meterText
import at.skitag.android.ui.GastFarben
import at.skitag.android.ui.GastSchrift
import at.skitag.android.ui.SkiFarben
import at.skitag.android.ui.SkiSchrift
import at.skitag.android.ui.Symbol
import at.skitag.android.ui.farbeAus
import at.skitag.android.ui.karte.KameraZiel
import at.skitag.android.ui.karte.Markierung
import at.skitag.android.ui.karte.WinterKarte
import at.skitag.android.ui.schatten2
import at.skitag.android.ui.schattenTinte
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.LocalTime

enum class Tab(val titel: Int, val symbol: Int) {
    TAG(R.string.tab_day, R.drawable.ic_downhill_skiing),
    GRUPPE(R.string.tab_group, R.drawable.ic_group),
    WETTER(R.string.tab_weather, R.drawable.ic_partly_cloudy_day),
    ROUTE(R.string.tab_route, R.drawable.ic_js_route),
}

/** Die drei Ansichten nach dem Login (wie views/guest/guest-mode.js) */
enum class Modus(
    @StringRes val titel: Int, @StringRes val lead: Int, @StringRes val was: Int, @StringRes val kurz: Int,
    @DrawableRes val symbol: Int, val farbe: Color, val tabs: List<Tab>,
) {
    SOLO(R.string.mode_solo, R.string.mode_solo_lead, R.string.mode_solo_what, R.string.mode_solo_short,
        R.drawable.ic_downhill_skiing, GastFarben.solo, listOf(Tab.TAG, Tab.ROUTE, Tab.WETTER)),
    GRUPPE(R.string.mode_group, R.string.mode_group_lead, R.string.mode_group_what, R.string.mode_group_short,
        R.drawable.ic_group, GastFarben.gruppe, listOf(Tab.GRUPPE, Tab.ROUTE, Tab.WETTER)),
    ALLES(R.string.mode_all, R.string.mode_all_lead, R.string.mode_all_what, R.string.mode_all_short,
        R.drawable.ic_js_layers, GastFarben.alles, listOf(Tab.TAG, Tab.ROUTE, Tab.GRUPPE, Tab.WETTER)),
}

internal val LIFTE_ZU: LocalTime = LocalTime.of(16, 30)

@Composable
fun GastAnsicht(sitzung: Sitzung, onAbmelden: () -> Unit) {
    val context = LocalContext.current
    val modell: GastModell = viewModel(
        key = sitzung.code,
        factory = viewModelFactory { initializer { GastModell(context.applicationContext as Application, sitzung) } },
    )
    val positionen by modell.positionen.collectAsState()
    val wetter by modell.wetter.collectAsState()
    val tagStand by modell.tag.collectAsState()
    // Intro nur, wenn der Tag gerade eben beendet wurde (nicht nach einem Neustart der App)
    var sahLaufen by remember { mutableStateOf(false) }
    LaunchedEffect(tagStand.laeuft) { if (tagStand.laeuft) sahLaufen = true }
    var filmText by remember { mutableStateOf<String?>(null) }
    var filmDatei by remember { mutableStateOf<java.io.File?>(null) }

    // Die gewählte Ansicht bleibt für diesen Zugang gespeichert (wie localStorage in der Browser-App)
    val ablage = remember { context.getSharedPreferences("gast", android.content.Context.MODE_PRIVATE) }
    var modus by remember { mutableStateOf(ablage.getString("modus_${sitzung.code}", null)?.let { runCatching { Modus.valueOf(it) }.getOrNull() }) }
    val setzen: (Modus) -> Unit = { m -> modus = m; ablage.edit().putString("modus_${sitzung.code}", m.name).apply() }
    // Chip verbinden: nach der Ansicht-Wahl immer, sonst einmal pro Einloggen (Tag)
    val verbundenKey = "verbunden_${sitzung.code}_${java.time.LocalDate.now()}"
    var verbinden by remember { mutableStateOf(!ablage.getBoolean(verbundenKey, false)) }

    GastSchrift {
        val m = modus
        Box(Modifier.fillMaxSize()) {
            if (m == null) ModusWahl(akku = sitzung.chip?.let { positionen[it] }?.battery, temp = wetter?.berg?.temp, onWahl = { neu -> verbinden = true; setzen(neu) })
            else if (tagStand.beendet) {
                val scope = rememberCoroutineScope()
                TagesEnde(
                    tagStand, modell.karte.value, sitzung.name, mitIntro = sahLaufen, onAbmelden = onAbmelden,
                    onFilm = { film(context, scope, tagStand, sitzung.name, { filmText = it }, { filmDatei = it }, filmDatei) { filmAbspielen(context, it) } },
                    filmText = filmText,
                    onSpeichern = {
                        film(context, scope, tagStand, sitzung.name, { filmText = it }, { filmDatei = it }, filmDatei) { d ->
                            android.widget.Toast.makeText(context, context.getString(if (filmSpeichern(context, d)) R.string.day_saved else R.string.film_failed), android.widget.Toast.LENGTH_SHORT).show()
                        }
                    },
                    onTeilen = { film(context, scope, tagStand, sitzung.name, { filmText = it }, { filmDatei = it }, filmDatei) { filmTeilen(context, it) } },
                )
            }
            else GastKarte(sitzung, modell, m, onModus = setzen, onAbmelden = onAbmelden)
            if (m != null && verbinden) ChipVerbinden(sitzung.chip, info = {
                val p = sitzung.chip?.let { modell.positionen.value[it] }
                Triple(p?.let { it.lat to it.lng }, p?.battery, modell.gruppe.value?.name)
            }) { verbinden = false; ablage.edit().putBoolean(verbundenKey, true).apply() }
        }
    }
}

/** „Wie fahren Sie heute?“: dunkelblauer Grund, drei weiße Karten */
@Composable
private fun ModusWahl(akku: Int?, temp: Int?, onWahl: (Modus) -> Unit) {
    Column(
        Modifier.fillMaxSize().background(GastFarben.navy).verticalScroll(rememberScrollState())
            .statusBarsPadding().navigationBarsPadding().padding(horizontal = 16.dp, vertical = 24.dp),
        verticalArrangement = Arrangement.Center,
    ) {
        Spacer(Modifier.height(40.dp))
        Text(stringResource(R.string.mode_title), color = Color.White, fontSize = 34.sp, lineHeight = 38.sp, fontWeight = FontWeight.ExtraBold,
            fontFamily = SkiSchrift.bricolage)
        Spacer(Modifier.height(18.dp))
        // Hinweis: oben rechts lässt sich die Ansicht jederzeit ändern
        Row(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(Color.White.copy(alpha = 0.07f))
                .border(1.dp, Color.White.copy(alpha = 0.12f), RoundedCornerShape(24.dp)).padding(start = 18.dp, end = 8.dp, top = 8.dp, bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text(stringResource(R.string.mode_hint_title), color = Color.White, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.ExtraBold)
                Text(stringResource(R.string.mode_hint), color = Color.White.copy(alpha = 0.75f), style = MaterialTheme.typography.bodyMedium)
            }
            Kachel(GastFarben.navy2, Modifier.width(58.dp)) {
                Text(stringResource(R.string.top_weather), color = Color.White.copy(alpha = 0.6f), fontSize = 11.sp)
                Text(temp?.let { "$it°" } ?: "–", color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp)
            }
            Spacer(Modifier.width(6.dp))
            Box(
                Modifier.size(62.dp).border(2.5.dp, GastFarben.sun, RoundedCornerShape(18.dp)).padding(4.dp).clip(RoundedCornerShape(14.dp))
                    .background(GastFarben.navy2),
                contentAlignment = Alignment.Center,
            ) {
                Symbol(R.drawable.ic_battery_5_bar, null, Modifier.size(26.dp), if ((akku ?: 100) > 20) SkiFarben.ok else GastFarben.sun)
            }
        }
        Spacer(Modifier.height(20.dp))
        Modus.entries.forEach { m ->
            val form = RoundedCornerShape(30.dp)
            Row(
                Modifier.padding(vertical = 8.dp).fillMaxWidth().clip(form).background(Color.White).clickable { onWahl(m) }
                    .padding(start = 18.dp, end = 14.dp, top = 22.dp, bottom = 22.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(Modifier.size(62.dp).background(m.farbe, RoundedCornerShape(18.dp)), contentAlignment = Alignment.Center) {
                    Symbol(m.symbol, null, Modifier.size(28.dp), Color.White)
                }
                Spacer(Modifier.width(16.dp))
                Column(Modifier.weight(1f)) {
                    Text(stringResource(m.titel), color = GastFarben.navy, fontSize = 24.sp, lineHeight = 28.sp, fontWeight = FontWeight.ExtraBold)
                    Text(stringResource(m.lead), color = GastFarben.navy2, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.ExtraBold)
                    Spacer(Modifier.height(4.dp))
                    Text(stringResource(m.was), color = GastFarben.ink3, style = MaterialTheme.typography.bodyLarge)
                }
                Symbol(R.drawable.ic_chevron_right, null, Modifier.size(24.dp), GastFarben.navy)
            }
        }
    }
}

@Composable
private fun Kachel(grund: Color, modifier: Modifier = Modifier, onClick: (() -> Unit)? = null, inhalt: @Composable () -> Unit) {
    val form = RoundedCornerShape(18.dp)
    Column(
        modifier.heightIn(min = 60.dp).clip(form).background(grund).let { if (onClick != null) it.clickable(onClick = onClick) else it }
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.Center,
    ) { inhalt() }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun GastKarte(sitzung: Sitzung, modell: GastModell, modus: Modus, onModus: (Modus) -> Unit, onAbmelden: () -> Unit) {
    val context = LocalContext.current
    val karte by modell.karte.collectAsState()
    val positionen by modell.positionen.collectAsState()
    val gruppe by modell.gruppe.collectAsState()
    val tag by modell.tag.collectAsState()
    val wetter by modell.wetter.collectAsState()
    val notruf by modell.notruf.collectAsState()
    val hinweis by modell.hinweis.collectAsState()

    var tab by rememberSaveable(modus) { mutableStateOf(0) }
    val tabs = modus.tabs
    val aktuell = tabs.getOrElse(tab) { tabs.first() }
    var chipMenue by remember { mutableStateOf(false) }
    var kameraZiel by remember { mutableStateOf<KameraZiel?>(null) }
    val snackbar = remember { SnackbarHostState() }
    val reichweite by modell.reichweite.collectAsState()
    val letzterLift by modell.letzterLift.collectAsState()
    val liftZeilen by modell.lifte.collectAsState()
    val sheet = rememberBottomSheetScaffoldState()
    var liftBlatt by remember { mutableStateOf(false) }
    val suchIndex by modell.suchIndex.collectAsState()
    val gruppenStand by modell.gruppenStand.collectAsState()
    val routeZiel by modell.routeZiel.collectAsState()
    val routeArt by modell.routeArt.collectAsState()
    val routeErgebnis by modell.route.collectAsState()
    val treffpunkt by modell.treffpunkt.collectAsState()
    val freundesCode by modell.freundesCode.collectAsState()
    val routeLinien = (routeErgebnis as? at.skitag.android.data.RoutenErgebnis.Ok)?.let { listOf(routenLinie(it.route)) } ?: emptyList()
    // Neue Route: Karte zeigt sie kurz (3 s), dann kommt das Blatt mit der Beschreibung zurück
    LaunchedEffect(routeErgebnis) {
        val r = (routeErgebnis as? at.skitag.android.data.RoutenErgebnis.Ok)?.route ?: return@LaunchedEffect
        val p = r.punkte
        if (p.isEmpty()) return@LaunchedEffect
        kameraZiel = KameraZiel(p.sumOf { it[0] } / p.size, p.sumOf { it[1] } / p.size, 13.2)
        sheet.bottomSheetState.partialExpand()
        kotlinx.coroutines.delay(3000)
        sheet.bottomSheetState.expand()
    }
    LaunchedEffect(Unit) { modell.meldung.collect { snackbar.showSnackbar(it) } }
    val scope = rememberCoroutineScope()

    val ich = sitzung.chip?.let { positionen[it] }
    val markierungen = remember(positionen, gruppe) {
        val mitglieder = gruppe?.members ?: emptyList()
        positionen.values.map { p ->
            val m = mitglieder.firstOrNull { it.chip == p.chip }
            val istIch = p.chip == sitzung.chip
            Markierung(
                chip = p.chip, name = if (istIch) sitzung.name else m?.name ?: "?",
                farbe = if (istIch) SkiFarben.sky.toArgb() else farbeAus(m?.color ?: "#8e8e97").toArgb(),
                ich = istIch, pos = p,
            )
        }
    }

    // Beim ersten Signal auf den eigenen Chip schauen
    var ersteKamera by remember { mutableStateOf(false) }
    LaunchedEffect(ich != null) {
        if (ich != null && !ersteKamera) { ersteKamera = true; kameraZiel = KameraZiel(ich.lat, ich.lng, 13.6) }
    }
    // Zurück-Geste: offenes Blatt erst einklappen
    BackHandler(enabled = sheet.bottomSheetState.currentValue == androidx.compose.material3.SheetValue.Expanded) {
        scope.launch { sheet.bottomSheetState.partialExpand() }
    }

    val dichte = LocalDensity.current
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val peek = 200.dp
        val hoehe = maxHeight - 190.dp
        BottomSheetScaffold(
            scaffoldState = sheet,
            sheetPeekHeight = peek,
            sheetContainerColor = GastFarben.snow,
            sheetContentColor = GastFarben.navy,
            sheetShape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
            sheetShadowElevation = 12.dp,
            snackbarHost = { SnackbarHost(snackbar) },
            sheetContent = {
                Column(Modifier.fillMaxWidth().height(hoehe)) {
                    Spacer(Modifier.height(4.dp))
                    at.skitag.android.ui.TabLeiste(
                        tabs.map { t -> at.skitag.android.ui.TabEintrag(stringResource(t.titel), t.symbol) },
                        gewaehlt = tabs.indexOf(aktuell), onWahl = { tab = it; scope.launch { sheet.bottomSheetState.expand() } }, navy = true,
                    )
                    Box(Modifier.weight(1f)) {
                        when (aktuell) {
                            Tab.GRUPPE -> GruppenTab(
                                sitzung, gruppe, positionen,
                                reichweite = reichweite, onReichweite = modell::reichweiteSetzen, eigen = tag, andereStand = gruppenStand,
                                oben = {
                                    TreffpunktKarte(treffpunkt, gruppe ?: return@GruppenTab, sitzung.chip, positionen, modell.uhr.zeit(),
                                        onRoute = { modell.treffpunktZiel()?.let { modell.routeZu(it); tabs.indexOf(Tab.ROUTE).takeIf { i -> i >= 0 }?.let { i -> tab = i } } },
                                        onWeg = { scope.launch { if (modell.treffpunktSetzen(null, null)) snackbar.showSnackbar(context.getString(R.string.meet_cleared)) } })
                                },
                                unten = {
                                    FreundKarte(gruppe ?: return@GruppenTab, freundesCode, onDazu = modell::freundDazu,
                                        onFertig = { text -> scope.launch { snackbar.showSnackbar(text) } })
                                },
                                onZeigen = { p -> kameraZiel = KameraZiel(p.lat, p.lng, 15.0); scope.launch { sheet.bottomSheetState.partialExpand() } },
                                onVibrieren = { chip, name ->
                                    scope.launch {
                                        val ok = modell.vibrieren(chip)
                                        snackbar.showSnackbar(
                                            if (!ok) context.getString(R.string.login_error_offline)
                                            else if (chip == null) context.getString(R.string.group_signal_all_sent)
                                            else context.getString(R.string.group_signal_sent, name),
                                        )
                                    }
                                },
                                onChip = { chipMenue = true },
                            )
                            Tab.TAG -> MeinTagTab(tag, karte, onStart = modell::trackingStarten, onChip = { chipMenue = true },
                                restMinuten = Duration.between(modell.uhr.zeit(), LIFTE_ZU).toMinutes(), ich = ich,
                                familie = gruppe?.let { tag.abfahrten + gruppenStand.values.sumOf { it.abfahrten } },
                                onHuette = { n, _, _ ->
                                    suchIndex.firstOrNull { it.typ == "hut" && it.name == n }?.let { z ->
                                        modell.routeZu(z); tabs.indexOf(Tab.ROUTE).takeIf { i -> i >= 0 }?.let { i -> tab = i }
                                    }
                                })
                            Tab.ROUTE -> RouteTab(
                                suchIndex, ich, routeZiel, routeArt, routeErgebnis, rechnet = routeZiel != null && routeErgebnis == null,
                                jetzt = modell.uhr.zeit(), tal = remember(ich != null, karte) { modell.talZiel() },
                                onZiel = modell::routeZu, onArt = modell::routeArtSetzen,
                                onZeigen = { z -> kameraZiel = KameraZiel(z.lat, z.lng, 15.0); scope.launch { sheet.bottomSheetState.partialExpand() } },
                                treffen = if (sitzung.gruppe == null || modus == Modus.SOLO) null else { z ->
                                    TreffenZeile(z, treffpunkt, modell.uhr.zeit(),
                                        onSetzen = { zeit -> scope.launch { if (modell.treffpunktSetzen(z, zeit)) snackbar.showSnackbar(context.getString(R.string.meet_set, z.name)) } },
                                        onWeg = { scope.launch { if (modell.treffpunktSetzen(null, null)) snackbar.showSnackbar(context.getString(R.string.meet_cleared)) } })
                                },
                            )
                            Tab.WETTER -> WetterTab(wetter, onNeu = modell::wetterNeu, onChip = { chipMenue = true })
                        }
                    }
                }
            },
        ) {
            Box(Modifier.fillMaxSize()) {
                karte?.let { k ->
                    WinterKarte(
                        karte = k, markierungen = markierungen, kameraZiel = kameraZiel,
                        modifier = Modifier.fillMaxSize(),
                        obenFrei = with(dichte) { 140.dp.roundToPx() }, untenFrei = with(dichte) { peek.roundToPx() },
                        extra = at.skitag.android.ui.karte.KartenExtra(linien = routeLinien,
                            treffpunkt = treffpunkt?.takeIf { modus != Modus.SOLO }?.let { it.lat to it.lng }),
                    )
                } ?: Box(Modifier.fillMaxSize().background(GastFarben.snow), contentAlignment = Alignment.Center) { at.skitag.android.ui.Laden() }

                // SOS links über dem Blatt wie in der Browser-App; Größe und das Halten bleiben gleich
                Box(Modifier.align(Alignment.BottomStart).padding(start = 14.dp, bottom = peek + 14.dp)) {
                    SosKnopf(
                        onGehalten = modell::notrufCountdown,
                        onZuKurz = { scope.launch { snackbar.showSnackbar(context.getString(R.string.sos_hold_hint)) } },
                    )
                }
                at.skitag.android.ui.KartenRund(
                    R.drawable.ic_my_location, stringResource(R.string.map_locate),
                    onClick = { ich?.let { kameraZiel = KameraZiel(it.lat, it.lng, 14.8) } },
                    modifier = Modifier.align(Alignment.BottomEnd).padding(end = 16.dp, bottom = peek + 16.dp),
                )

                Column(Modifier.statusBarsPadding().padding(12.dp)) {
                    StatusLeiste(
                        restMinuten = Duration.between(modell.uhr.zeit(), LIFTE_ZU).toMinutes(),
                        temp = wetter?.berg?.temp,
                        akku = ich?.battery,
                        markiert = hinweis && !tag.laeuft && !tag.beendet,
                        onWetter = { tabs.indexOf(Tab.WETTER).takeIf { it >= 0 }?.let { tab = it }; scope.launch { sheet.bottomSheetState.expand() } },
                        onChip = { chipMenue = true },
                        lifte = liftZeilen.takeIf { it.isNotEmpty() }?.let { l -> l.count { it.zustand.laeuft } to l.size },
                        onLifte = { liftBlatt = true },
                    )
                    letzterLift?.let { LetzterLiftHinweis(it, onWeg = modell::letzterLiftWeg, onRoute = {
                        modell.talZiel()?.let { z -> modell.routeZu(z); tabs.indexOf(Tab.ROUTE).takeIf { i -> i >= 0 }?.let { i -> tab = i } }
                    }) }
                    AnimatedVisibility(hinweis && !tag.laeuft && !tag.beendet && !chipMenue, enter = slideInVertically() + fadeIn(), exit = fadeOut()) {
                        TrackingHinweis(
                            onStart = { modell.trackingStarten(); scope.launch { snackbar.showSnackbar(context.getString(R.string.day_stop_where)) } },
                            onSpaeter = { modell.hinweisWeg(); scope.launch { snackbar.showSnackbar(context.getString(R.string.day_coach_later)) } },
                        )
                    }
                }
            }
        }
    }

    if (liftBlatt) LiftBlatt(liftZeilen, beispiel = sitzung.istFake, onZeigen = { e ->
        liftBlatt = false
        val k = modell.karte.value ?: return@LiftBlatt
        kameraZiel = KameraZiel(k.nodes[e.knoten][0], k.nodes[e.knoten][1], 15.0)
    }, onZu = { liftBlatt = false })
    if (chipMenue) {
        ChipMenue(
            sitzung = sitzung, akku = ich?.battery, laeuft = tag.laeuft, beendet = tag.beendet, tag = tag, modus = modus,
            onModus = { m -> chipMenue = false; if (m != modus) { onModus(m); scope.launch { snackbar.showSnackbar(context.getString(R.string.mode_switched)) } } },
            onStart = { modell.trackingStarten(); chipMenue = false },
            onBeenden = { modell.tagBeenden(); chipMenue = false; tabs.indexOf(Tab.TAG).takeIf { it >= 0 }?.let { tab = it } },
            onAbmelden = onAbmelden,
            onZu = { chipMenue = false },
        )
    }

    NotrufDialoge(
        notruf = notruf,
        onAbbrechen = {
            modell.notrufAbbrechen()
            scope.launch { snackbar.showSnackbar(context.getString(R.string.sos_cancelled)) }
        },
        onSofort = modell::notrufSofort,
        onBeenden = {
            modell.notrufBeenden()
            scope.launch { snackbar.showSnackbar(context.getString(R.string.sos_ended)) }
        },
    )
}

/** Oben (.topbar der Gast-Ansicht): dunkelblaue Karte mit Restzeit, Wetter und Chip-Knopf. */
@Composable
private fun StatusLeiste(restMinuten: Long, temp: Int?, akku: Int?, markiert: Boolean, onWetter: () -> Unit, onChip: () -> Unit, lifte: Pair<Int, Int>? = null, onLifte: () -> Unit = {}) {
    val form = RoundedCornerShape(28.dp)
    Row(
        Modifier.fillMaxWidth().schatten2(form).clip(form).background(GastFarben.navy).padding(start = 18.dp, end = 8.dp, top = 8.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(9.dp).background(if (restMinuten > 0) SkiFarben.ok else SkiFarben.ink3, CircleShape))
                Spacer(Modifier.width(6.dp))
                Text(stringResource(if (restMinuten > 0) R.string.lifts_open_left else R.string.lifts_closed),
                    style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = Color.White.copy(alpha = 0.85f))
            }
            if (restMinuten > 0) Row(verticalAlignment = Alignment.Bottom) {
                Text("%d:%02d".format(restMinuten / 60, restMinuten % 60), color = Color.White, fontSize = 42.sp, lineHeight = 44.sp,
                    fontWeight = FontWeight.ExtraBold, fontFamily = SkiSchrift.bricolage)
                Text(" h", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.padding(bottom = 4.dp))
            }
        }
        lifte?.let { (o, g) -> LiftKachel(o, g, onLifte); Spacer(Modifier.width(6.dp)) }
        Kachel(GastFarben.navy2, Modifier.width(80.dp), onClick = onWetter) {
            Text(stringResource(R.string.top_weather), color = Color.White.copy(alpha = 0.65f), fontSize = 12.sp, fontWeight = FontWeight.Bold)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Symbol(R.drawable.ic_partly_cloudy_day, null, Modifier.size(18.dp), Color.White)
                Spacer(Modifier.width(4.dp))
                Text(temp?.let { "$it°" } ?: "–", color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1)
            }
        }
        Spacer(Modifier.width(6.dp))
        // Chip-Knopf: Akku, öffnet das Chip-Menü. Orange umrandet, solange das Tracking noch nicht läuft.
        Box(
            Modifier.size(64.dp)
                .let { if (markiert) it.border(2.5.dp, GastFarben.sun, RoundedCornerShape(20.dp)).padding(4.dp) else it.padding(2.dp) }
                .clip(RoundedCornerShape(16.dp)).background(GastFarben.navy2).clickable(onClick = onChip),
            contentAlignment = Alignment.Center,
        ) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Symbol(R.drawable.ic_battery_5_bar, stringResource(R.string.chip_menu), Modifier.size(26.dp),
                    if ((akku ?: 100) > 20) SkiFarben.ok else GastFarben.sun)
                akku?.let { Text("$it%", color = Color.White.copy(alpha = 0.8f), fontSize = 11.sp, fontWeight = FontWeight.Bold) }
            }
        }
    }
}

@Composable
private fun TrackingHinweis(onStart: () -> Unit, onSpaeter: () -> Unit) {
    val form = RoundedCornerShape(28.dp)
    Column(Modifier.padding(top = 8.dp)) {
    // Pfeil oben rechts zeigt auf den Chip-Knopf (wie das Day-Coach-Popover der Browser-App)
    Box(Modifier.fillMaxWidth().padding(top = 2.dp)) {
        androidx.compose.foundation.Canvas(Modifier.align(Alignment.TopEnd).padding(end = 30.dp).size(width = 24.dp, height = 12.dp)) {
            val p = androidx.compose.ui.graphics.Path().apply { moveTo(0f, size.height); lineTo(size.width / 2, 0f); lineTo(size.width, size.height); close() }
            drawPath(p, GastFarben.navy)
        }
    }
    Column(
        Modifier.fillMaxWidth().schatten2(form).clip(form).background(Color.White)
            .border(2.dp, GastFarben.navy, form).padding(20.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(52.dp).background(GastFarben.solo, RoundedCornerShape(16.dp)), contentAlignment = Alignment.Center) {
                Symbol(R.drawable.ic_play_arrow, null, Modifier.size(26.dp), Color.White)
            }
            Spacer(Modifier.width(14.dp))
            Text(stringResource(R.string.day_start), color = GastFarben.navy, fontSize = 24.sp, fontWeight = FontWeight.ExtraBold)
        }
        Spacer(Modifier.height(12.dp))
        Text(stringResource(R.string.day_coach_text), style = MaterialTheme.typography.bodyLarge, color = GastFarben.ink3)
        Spacer(Modifier.height(16.dp))
        at.skitag.android.ui.PillenKnopf(stringResource(R.string.day_start_now), onClick = onStart, modifier = Modifier.fillMaxWidth(),
            symbol = R.drawable.ic_play_arrow, grund = GastFarben.sun, farbe = Color.White)
        Spacer(Modifier.height(8.dp))
        Box(
            Modifier.fillMaxWidth().heightIn(min = 54.dp).clip(RoundedCornerShape(18.dp)).border(1.5.dp, GastFarben.line, RoundedCornerShape(18.dp))
                .clickable(onClick = onSpaeter),
            contentAlignment = Alignment.Center,
        ) {
            Text(stringResource(R.string.day_not_now), color = GastFarben.navy, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.ExtraBold)
        }
    }
    }
}

/**
 * SOS: 3 Sekunden halten, sonst passiert nichts (keine Fehlalarme). Der Ring zeigt, wie lange noch.
 * Danach kommt noch ein Countdown, in dem man abbrechen kann.
 */
@Composable
private fun SosKnopf(onGehalten: () -> Unit, onZuKurz: () -> Unit) {
    val fortschritt = remember { Animatable(0f) }
    val scope = rememberCoroutineScope()
    Box(contentAlignment = Alignment.Center, modifier = Modifier.size(88.dp)) {
        CircularProgressIndicator(
            progress = { fortschritt.value },
            modifier = Modifier.size(88.dp),
            color = SkiFarben.sosDeep,
            strokeWidth = 5.dp,
            trackColor = Color.Transparent,
        )
        Box(
            Modifier
                .size(76.dp)
                .clip(CircleShape)
                .background(SkiFarben.sos)
                .pointerInput(Unit) {
                    detectTapGestures(onPress = {
                        val lauf = scope.launch {
                            fortschritt.snapTo(0f)
                            fortschritt.animateTo(1f, tween(3000, easing = LinearEasing))
                            onGehalten()
                        }
                        val losgelassen = tryAwaitRelease()
                        if (fortschritt.value < 1f) {
                            lauf.cancel()
                            if (losgelassen) onZuKurz()
                        }
                        scope.launch { fortschritt.animateTo(0f, tween(250)) }
                    })
                },
            contentAlignment = Alignment.Center,
        ) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text("SOS", color = Color.White, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Black)
                Text(stringResource(R.string.sos_hold).uppercase(), color = Color.White, style = MaterialTheme.typography.labelSmall)
            }
        }
    }
}

@Composable
private fun NotrufDialoge(notruf: Notruf, onAbbrechen: () -> Unit, onSofort: () -> Unit, onBeenden: () -> Unit) {
    val context = LocalContext.current
    var beendenFragen by remember { mutableStateOf(false) }
    when (notruf) {
        is Notruf.Countdown -> AlertDialog(
            onDismissRequest = {},
            icon = { Symbol(R.drawable.ic_sos, null, farbe = SkiFarben.sos) },
            title = { Text(stringResource(R.string.sos_countdown_title)) },
            text = {
                Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
                    Text("${notruf.sekunden}", style = MaterialTheme.typography.displayLarge, color = SkiFarben.sos)
                    Spacer(Modifier.height(8.dp))
                    Text(stringResource(R.string.sos_countdown_text))
                }
            },
            confirmButton = {
                Button(onClick = onSofort, colors = ButtonDefaults.buttonColors(containerColor = SkiFarben.sos)) {
                    Text(stringResource(R.string.sos_send_now))
                }
            },
            dismissButton = { FilledTonalButton(onClick = onAbbrechen) { Text(stringResource(R.string.sos_cancel)) } },
        )
        Notruf.Sendet -> AlertDialog(
            onDismissRequest = {},
            icon = { CircularProgressIndicator(color = SkiFarben.sos) },
            title = { Text(stringResource(R.string.sos_countdown_kicker)) },
            text = { Text(stringResource(R.string.sos_stay)) },
            confirmButton = {},
        )
        is Notruf.Aktiv -> AlertDialog(
            onDismissRequest = {},
            icon = { Symbol(R.drawable.ic_emergency, null, farbe = SkiFarben.sos) },
            title = { Text(stringResource(R.string.sos_on_the_way)) },
            text = {
                Column {
                    Text(stringResource(R.string.sos_active), color = SkiFarben.sos, fontWeight = FontWeight.Bold)
                    notruf.abstandMeter?.let { Text(stringResource(R.string.sos_distance, meterText(it))) }
                    Spacer(Modifier.height(8.dp))
                    Text(stringResource(R.string.sos_stay))
                    Text(stringResource(R.string.sos_group_informed), color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            },
            confirmButton = { Button(onClick = { beendenFragen = true }) { Text(stringResource(R.string.sos_im_ok)) } },
        )
        Notruf.Fehler -> AlertDialog(
            onDismissRequest = onBeenden,
            icon = { Symbol(R.drawable.ic_sos, null, farbe = SkiFarben.sos) },
            title = { Text(stringResource(R.string.sos_failed)) },
            text = { Text(stringResource(R.string.sos_failed_text)) },
            confirmButton = {
                Button(
                    onClick = { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:140"))) },
                    colors = ButtonDefaults.buttonColors(containerColor = SkiFarben.sos),
                ) { Text(stringResource(R.string.sos_call140)) }
            },
            dismissButton = { TextButton(onClick = onBeenden) { Text(stringResource(R.string.cancel)) } },
        )
        Notruf.Aus -> Unit
    }
    if (beendenFragen) {
        AlertDialog(
            onDismissRequest = { beendenFragen = false },
            title = { Text(stringResource(R.string.sos_end_title)) },
            text = { Text(stringResource(R.string.sos_end_text)) },
            confirmButton = { Button(onClick = { beendenFragen = false; onBeenden() }) { Text(stringResource(R.string.sos_end_ok)) } },
            dismissButton = { Button(onClick = { beendenFragen = false }) { Text(stringResource(R.string.sos_end_keep)) } },
        )
    }
}

/** Chip-Menü als dunkelblaue Karte oben rechts (wie .menu in der Gast-Ansicht): Ansicht wählen, Abmelden, Tracking. */
@Composable
private fun ChipMenue(
    sitzung: Sitzung,
    akku: Int?,
    laeuft: Boolean,
    beendet: Boolean,
    tag: at.skitag.android.data.TagStand,
    modus: Modus,
    onModus: (Modus) -> Unit,
    onStart: () -> Unit,
    onBeenden: () -> Unit,
    onAbmelden: () -> Unit,
    onZu: () -> Unit,
) {
    var abmeldenFragen by remember { mutableStateOf(false) }
    var beendenFragen by remember { mutableStateOf(false) }
    val dichte = LocalDensity.current
    val auf = remember { MutableTransitionState(false) }.apply { targetState = true }
    if (!abmeldenFragen && !beendenFragen) Popup(
        alignment = Alignment.TopEnd,
        offset = with(dichte) { IntOffset(-12.dp.roundToPx(), 110.dp.roundToPx()) },
        onDismissRequest = onZu,
        properties = PopupProperties(focusable = true),
    ) {
        AnimatedVisibility(auf, enter = fadeIn() + scaleIn(initialScale = 0.92f, transformOrigin = TransformOrigin(1f, 0f))) {
            GastSchrift {
                val form = RoundedCornerShape(30.dp)
                Column(
                    Modifier.padding(start = 24.dp, bottom = 24.dp).width(340.dp).schatten2(form).clip(form).background(GastFarben.navy)
                        .verticalScroll(rememberScrollState()).padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    // Kopf: Name, Chip und Akku
                    Column(Modifier.padding(start = 10.dp, end = 10.dp, top = 6.dp, bottom = 4.dp)) {
                        Text(sitzung.name, color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(listOfNotNull(sitzung.chip, akku?.let { "$it %" }, sitzung.mietstelle).joinToString(" · "),
                            color = Color.White.copy(alpha = 0.65f), style = MaterialTheme.typography.bodyMedium)
                    }
                    Text(stringResource(R.string.mode_menu_title).uppercase(), color = Color.White.copy(alpha = 0.55f), fontSize = 12.sp,
                        fontWeight = FontWeight.ExtraBold, letterSpacing = 1.6.sp, modifier = Modifier.padding(start = 10.dp, top = 4.dp))
                    Modus.entries.forEach { m ->
                        val an = m == modus
                        val f = RoundedCornerShape(22.dp)
                        Row(
                            Modifier.fillMaxWidth().clip(f).background(if (an) Color.White else GastFarben.navy2)
                                .let { if (an) it.border(2.5.dp, GastFarben.sun, f) else it }.clickable { onModus(m) }.padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(Modifier.size(48.dp).background(if (m == Modus.ALLES) SkiFarben.ink else m.farbe, RoundedCornerShape(14.dp)), contentAlignment = Alignment.Center) {
                                Symbol(m.symbol, null, Modifier.size(24.dp), Color.White)
                            }
                            Spacer(Modifier.width(14.dp))
                            Column(Modifier.weight(1f)) {
                                Text(stringResource(m.titel), color = if (an) GastFarben.navy else Color.White, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold)
                                Text(stringResource(m.kurz), color = if (an) GastFarben.ink3 else Color.White.copy(alpha = 0.65f), style = MaterialTheme.typography.bodyMedium)
                            }
                            if (an) Symbol(R.drawable.ic_check, null, Modifier.size(26.dp), GastFarben.sun)
                        }
                    }
                    // Sprache
                    val activity = androidx.compose.ui.platform.LocalContext.current as? android.app.Activity
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).clickable { activity?.let { at.skitag.android.ui.Sprache.umschalten(it) } }.padding(horizontal = 14.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Symbol(R.drawable.ic_js_globe, null, Modifier.size(22.dp), Color.White.copy(alpha = 0.8f))
                        Spacer(Modifier.width(14.dp))
                        Text(stringResource(R.string.lang_other), color = Color.White, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    }
                    // Abmelden
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).clickable { abmeldenFragen = true }.padding(horizontal = 14.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Symbol(R.drawable.ic_logout, null, Modifier.size(22.dp), Color.White.copy(alpha = 0.8f))
                        Spacer(Modifier.width(14.dp))
                        Text(stringResource(R.string.logout_ok), color = Color.White, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    }
                    // Tracking starten / Tag beenden ganz unten
                    when {
                        laeuft -> MenueGross(stringResource(R.string.day_stop), null, R.drawable.ic_stop, Color.White, GastFarben.navy, onClick = { beendenFragen = true })
                        !beendet -> DrehkreuzStart(onStart) { klick -> MenueGross(stringResource(R.string.day_start), stringResource(R.string.menu_day_start_sub), R.drawable.ic_play_arrow,
                            GastFarben.sun, Color.White, onClick = klick) }
                        else -> Text(stringResource(R.string.day_ended), color = Color.White, style = MaterialTheme.typography.titleMedium,
                            modifier = Modifier.padding(14.dp))
                    }
                }
            }
        }
    }
    if (abmeldenFragen) {
        AlertDialog(
            onDismissRequest = { abmeldenFragen = false; onZu() },
            title = { Text(stringResource(R.string.logout_title)) },
            text = { Text(stringResource(R.string.logout_text)) },
            confirmButton = { Button(onClick = { abmeldenFragen = false; onAbmelden() }) { Text(stringResource(R.string.logout_ok)) } },
            dismissButton = { TextButton(onClick = { abmeldenFragen = false; onZu() }) { Text(stringResource(R.string.cancel)) } },
        )
    }
    if (beendenFragen) TagBeendenFrage(tag, onBeenden = { beendenFragen = false; onBeenden() }, onWeiter = { beendenFragen = false; onZu() })
}

@Composable
private fun MenueGross(titel: String, unter: String?, @DrawableRes symbol: Int, grund: Color, farbe: Color, onClick: () -> Unit) {
    val f = RoundedCornerShape(24.dp)
    Row(
        Modifier.fillMaxWidth().schattenTinte(f).clip(f).background(grund).clickable(onClick = onClick).padding(14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(52.dp).background(farbe.copy(alpha = 0.18f), RoundedCornerShape(16.dp)), contentAlignment = Alignment.Center) {
            Symbol(symbol, null, Modifier.size(26.dp), farbe)
        }
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(titel, color = farbe, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold)
            unter?.let { Text(it, color = farbe.copy(alpha = 0.85f), style = MaterialTheme.typography.bodyMedium) }
        }
        Symbol(R.drawable.ic_chevron_right, null, Modifier.size(22.dp), farbe)
    }
}

/** Hinweis „Letzter Lift“ unter der Kopfleiste (wie .lastlift in der Browser-App) */
@Composable
private fun LetzterLiftHinweis(l: LetzterLift, onWeg: () -> Unit, onRoute: () -> Unit) {
    val gf = at.skitag.android.ui.GastFarben
    val form = RoundedCornerShape(24.dp)
    Row(
        Modifier.fillMaxWidth().padding(top = 10.dp).schatten2(form).clip(form).background(Color.White).clickable(onClick = onRoute)
            .border(2.dp, if (l.zuSpaet) gf.sun else gf.navy, form).padding(start = 12.dp, end = 6.dp, top = 12.dp, bottom = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(48.dp).background(if (l.zuSpaet) gf.sun else gf.navy, RoundedCornerShape(14.dp)), contentAlignment = Alignment.Center) {
            Symbol(R.drawable.ic_js_clock, null, Modifier.size(26.dp), Color.White)
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(
                when {
                    l.keinWeg -> stringResource(R.string.lastlift_none)
                    l.zuSpaet -> stringResource(R.string.lastlift_missed, l.lift, l.zu)
                    else -> stringResource(R.string.lastlift_closes, l.lift, l.zu)
                },
                fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, color = gf.navy,
            )
            Text(
                if (l.zuSpaet) stringResource(R.string.lastlift_none_hint)
                else stringResource(R.string.lastlift_leave_by, l.spaetestens?.toString()?.take(5) ?: "", l.minuten.coerceAtLeast(1).toInt()),
                style = MaterialTheme.typography.bodyMedium, color = gf.ink3,
            )
        }
        androidx.compose.material3.IconButton(onClick = onWeg) { Symbol(R.drawable.ic_close, null, Modifier.size(22.dp), gf.navy) }
    }
}

/** Film einmal erstellen (dauert ein paar Sekunden), dann merken und weitergeben */
private var filmLaeuft = false
private fun film(
    c: android.content.Context, scope: kotlinx.coroutines.CoroutineScope, tag: at.skitag.android.data.TagStand, name: String,
    text: (String?) -> Unit, merken: (java.io.File) -> Unit, fertig: java.io.File?, dann: (java.io.File) -> Unit,
) {
    if (fertig != null) { dann(fertig); return }
    if (filmLaeuft) return
    filmLaeuft = true
    val txt = at.skitag.android.ui.Sprache.anwenden(c)
    scope.launch {
        try {
            text(txt.getString(R.string.recap_making, 0))
            val d = filmErstellen(c, tag, name) { f -> text(txt.getString(R.string.recap_making, (f * 100).toInt())) }
            merken(d)
            text(null)
            dann(d)
        } catch (e: Exception) {
            text(null)
            android.widget.Toast.makeText(c, txt.getString(R.string.film_failed), android.widget.Toast.LENGTH_SHORT).show()
        } finally { filmLaeuft = false }
    }
}

/** „Tag beenden?“ wie day-stop.js: oben Navy mit den Zahlen des Tages, unten orange „Tag beenden“ und „Weiterfahren“ */
@Composable
private fun TagBeendenFrage(tag: at.skitag.android.data.TagStand, onBeenden: () -> Unit, onWeiter: () -> Unit) {
    val hell = Color(0xFFC5D0EA)
    androidx.compose.ui.window.Dialog(onDismissRequest = onWeiter) {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(28.dp)).background(Color.White)) {
            Column(
                Modifier.fillMaxWidth()
                    .background(androidx.compose.ui.graphics.Brush.linearGradient(listOf(GastFarben.navy, GastFarben.navy2)))
                    .padding(start = 22.dp, end = 22.dp, top = 22.dp, bottom = 20.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(8.dp).background(Color(0xFF4FE0A2), CircleShape))
                    Spacer(Modifier.width(8.dp))
                    Text(stringResource(R.string.day_started), color = hell, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                }
                Spacer(Modifier.height(6.dp))
                Text(stringResource(R.string.day_stop_title), color = Color.White, fontSize = 30.sp, fontWeight = FontWeight.ExtraBold,
                    fontFamily = at.skitag.android.ui.SkiSchrift.bricolage, lineHeight = 32.sp)
                Spacer(Modifier.height(18.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(
                        Triple(tag.abfahrten.toString(), null, R.string.day_runs),
                        Triple(java.text.NumberFormat.getIntegerInstance(java.util.Locale.GERMANY).format(tag.hoehenmeter), "m", R.string.day_descent),
                        Triple(String.format(java.util.Locale.GERMANY, "%.1f", tag.pistenMeter / 1000), "km", R.string.day_km),
                    ).forEach { (wert, einheit, name) ->
                        Column(Modifier.weight(1f).background(Color.White.copy(alpha = 0.09f), RoundedCornerShape(14.dp)).padding(12.dp)) {
                            Row(verticalAlignment = Alignment.Bottom) {
                                Text(wert, color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1,
                                    fontFamily = at.skitag.android.ui.SkiSchrift.bricolage)
                                einheit?.let { Text(" $it", color = hell, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(bottom = 2.dp)) }
                            }
                            Spacer(Modifier.height(4.dp))
                            Text(stringResource(name), color = hell, fontSize = 12.sp, maxLines = 1)
                        }
                    }
                }
            }
            Column(Modifier.padding(start = 20.dp, end = 20.dp, top = 18.dp, bottom = 20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(stringResource(R.string.day_stop_short), color = GastFarben.ink2, fontSize = 15.sp, lineHeight = 21.sp,
                    modifier = Modifier.padding(bottom = 6.dp))
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 58.dp).clip(RoundedCornerShape(16.dp))
                        .background(androidx.compose.ui.graphics.Brush.verticalGradient(listOf(Color(0xFFFF6A2B), GastFarben.sun)))
                        .clickable(onClick = onBeenden),
                    horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(Modifier.size(30.dp).background(Color.White.copy(alpha = 0.22f), CircleShape), contentAlignment = Alignment.Center) {
                        Symbol(R.drawable.ic_stop, null, Modifier.size(16.dp), Color.White)
                    }
                    Spacer(Modifier.width(12.dp))
                    Text(stringResource(R.string.day_stop), color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold,
                        fontFamily = at.skitag.android.ui.SkiSchrift.bricolage)
                }
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 52.dp).clip(RoundedCornerShape(16.dp)).background(GastFarben.ice).clickable(onClick = onWeiter),
                    horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically,
                ) {
                    Symbol(R.drawable.ic_js_piste, null, Modifier.size(18.dp), GastFarben.navy)
                    Spacer(Modifier.width(10.dp))
                    Text(stringResource(R.string.day_stop_keep), color = GastFarben.navy, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}
