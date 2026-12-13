package at.skitag.android.ui.gast

import android.app.Application
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SmallFloatingActionButton
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import at.skitag.android.R
import at.skitag.android.data.Sitzung
import at.skitag.android.data.meterText
import at.skitag.android.ui.SkiFarben
import at.skitag.android.ui.Symbol
import at.skitag.android.ui.farbeAus
import at.skitag.android.ui.karte.KameraZiel
import at.skitag.android.ui.karte.Markierung
import at.skitag.android.ui.karte.WinterKarte
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.LocalTime

enum class Tab(val titel: Int, val symbol: Int) {
    KARTE(R.string.tab_map, R.drawable.ic_map),
    GRUPPE(R.string.tab_group, R.drawable.ic_group),
    TAG(R.string.tab_day, R.drawable.ic_downhill_skiing),
    WETTER(R.string.tab_weather, R.drawable.ic_partly_cloudy_day),
}

private val LIFTE_ZU: LocalTime = LocalTime.of(16, 30)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun GastAnsicht(sitzung: Sitzung, onAbmelden: () -> Unit) {
    val context = LocalContext.current
    val modell: GastModell = viewModel(
        key = sitzung.code,
        factory = viewModelFactory { initializer { GastModell(context.applicationContext as Application, sitzung) } },
    )
    val karte by modell.karte.collectAsState()
    val positionen by modell.positionen.collectAsState()
    val gruppe by modell.gruppe.collectAsState()
    val tag by modell.tag.collectAsState()
    val wetter by modell.wetter.collectAsState()
    val notruf by modell.notruf.collectAsState()
    val hinweis by modell.hinweis.collectAsState()

    var tab by rememberSaveable { mutableStateOf(Tab.KARTE) }
    var chipMenue by remember { mutableStateOf(false) }
    var kameraZiel by remember { mutableStateOf<KameraZiel?>(null) }
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()

    // Zurück-Geste: von einem Tab erst zur Karte (Predictive Back zeigt das an)
    BackHandler(enabled = tab != Tab.KARTE) { tab = Tab.KARTE }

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

    Scaffold(
        snackbarHost = { SnackbarHost(snackbar) },
        contentWindowInsets = WindowInsets(0),
        bottomBar = {
            NavigationBar {
                Tab.entries.forEach { t ->
                    NavigationBarItem(
                        selected = tab == t,
                        onClick = { tab = t },
                        icon = { Symbol(t.symbol, null) },
                        label = { Text(stringResource(t.titel)) },
                    )
                }
            }
        },
    ) { innen ->
        val dichte = LocalDensity.current
        Box(Modifier.fillMaxSize().padding(bottom = innen.calculateBottomPadding())) {
            karte?.let { k ->
                WinterKarte(
                    karte = k, markierungen = markierungen, kameraZiel = kameraZiel,
                    modifier = Modifier.fillMaxSize(),
                    obenFrei = with(dichte) { 140.dp.roundToPx() },
                )
            } ?: Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background), contentAlignment = Alignment.Center) {
                CircularProgressIndicator()
            }

            // --- Über der Karte ---------------------------------------------------------------
            Column(Modifier.statusBarsPadding().padding(12.dp)) {
                StatusLeiste(
                    restMinuten = Duration.between(modell.uhr.zeit(), LIFTE_ZU).toMinutes(),
                    temp = wetter?.berg?.temp,
                    akku = ich?.battery,
                    laeuft = tag.laeuft,
                    onWetter = { tab = Tab.WETTER },
                    onChip = { chipMenue = true },
                )
                AnimatedVisibility(hinweis && !tag.laeuft && !tag.beendet && tab == Tab.KARTE, enter = slideInVertically() + fadeIn(), exit = fadeOut()) {
                    TrackingHinweis(
                        onStart = { modell.trackingStarten(); scope.launch { snackbar.showSnackbar(context.getString(R.string.day_stop_where)) } },
                        onSpaeter = { modell.hinweisWeg(); scope.launch { snackbar.showSnackbar(context.getString(R.string.day_coach_later)) } },
                    )
                }
            }

            if (tab == Tab.KARTE) {
                Column(
                    Modifier.align(Alignment.BottomEnd).padding(16.dp),
                    horizontalAlignment = Alignment.End,
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    SmallFloatingActionButton(
                        onClick = { ich?.let { kameraZiel = KameraZiel(it.lat, it.lng, 14.8) } },
                        containerColor = MaterialTheme.colorScheme.surface,
                    ) { Symbol(R.drawable.ic_my_location, stringResource(R.string.map_locate)) }
                    SosKnopf(
                        onGehalten = modell::notrufCountdown,
                        onZuKurz = { scope.launch { snackbar.showSnackbar(context.getString(R.string.sos_hold_hint)) } },
                    )
                }
            }

            // --- Andere Tabs liegen über der Karte (die Karte bleibt geladen) ---------------------
            if (tab != Tab.KARTE) {
                Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                    when (tab) {
                        Tab.GRUPPE -> GruppenTab(
                            sitzung, gruppe, positionen,
                            onZeigen = { p -> tab = Tab.KARTE; kameraZiel = KameraZiel(p.lat, p.lng, 15.0) },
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
                        Tab.TAG -> MeinTagTab(tag, karte, onStart = modell::trackingStarten, onChip = { chipMenue = true })
                        Tab.WETTER -> WetterTab(wetter, onNeu = modell::wetterNeu, onChip = { chipMenue = true })
                        Tab.KARTE -> Unit
                    }
                }
            }
        }
    }

    if (chipMenue) {
        ChipMenue(
            sitzung = sitzung, akku = ich?.battery, laeuft = tag.laeuft, beendet = tag.beendet,
            onStart = { modell.trackingStarten(); chipMenue = false },
            onBeenden = { modell.tagBeenden(); chipMenue = false; tab = Tab.TAG },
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

/** Oben: Restzeit bis Liftschluss, Wetter und der Chip-Knopf mit Akku (öffnet das Chip-Menü). */
@Composable
private fun StatusLeiste(restMinuten: Long, temp: Int?, akku: Int?, laeuft: Boolean, onWetter: () -> Unit, onChip: () -> Unit) {
    Surface(
        shape = MaterialTheme.shapes.extraLarge,
        color = SkiFarben.night.copy(alpha = 0.92f),
        contentColor = Color.White,
        shadowElevation = 6.dp,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(Modifier.padding(horizontal = 18.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(8.dp).background(if (restMinuten > 0) SkiFarben.ok else SkiFarben.ink3, CircleShape))
                    Spacer(Modifier.width(6.dp))
                    Text(
                        stringResource(if (restMinuten > 0) R.string.lifts_open_left else R.string.lifts_closed),
                        style = MaterialTheme.typography.labelLarge, color = SkiFarben.nightText,
                    )
                }
                if (restMinuten > 0) {
                    Text(
                        "%d:%02d h".format(restMinuten / 60, restMinuten % 60),
                        style = MaterialTheme.typography.headlineMedium,
                    )
                }
            }
            Surface(onClick = onWetter, shape = MaterialTheme.shapes.large, color = Color.White.copy(alpha = 0.1f)) {
                Row(Modifier.padding(horizontal = 12.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Symbol(R.drawable.ic_partly_cloudy_day, null, Modifier.size(22.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(temp?.let { "$it°" } ?: "–", style = MaterialTheme.typography.titleLarge)
                }
            }
            Spacer(Modifier.width(8.dp))
            Surface(
                onClick = onChip,
                shape = MaterialTheme.shapes.large,
                color = if (laeuft) SkiFarben.sun else Color.White.copy(alpha = 0.1f),
            ) {
                Row(Modifier.padding(horizontal = 12.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Symbol(R.drawable.ic_battery_5_bar, stringResource(R.string.chip_menu), Modifier.size(22.dp))
                    Text(akku?.let { "$it %" } ?: "", style = MaterialTheme.typography.labelLarge)
                }
            }
        }
    }
}

@Composable
private fun TrackingHinweis(onStart: () -> Unit, onSpaeter: () -> Unit) {
    Card(
        Modifier.fillMaxWidth().padding(top = 10.dp),
        shape = MaterialTheme.shapes.extraLarge,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(6.dp),
    ) {
        Column(Modifier.padding(18.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(44.dp).background(SkiFarben.sun, MaterialTheme.shapes.medium), contentAlignment = Alignment.Center) {
                    Symbol(R.drawable.ic_play_arrow, null, farbe = Color.White)
                }
                Spacer(Modifier.width(12.dp))
                Text(stringResource(R.string.day_coach), style = MaterialTheme.typography.titleLarge)
            }
            Spacer(Modifier.height(8.dp))
            Text(stringResource(R.string.day_coach_text), style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(14.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Button(onClick = onStart, colors = ButtonDefaults.buttonColors(containerColor = SkiFarben.sun, contentColor = Color.White)) {
                    Text(stringResource(R.string.day_start_now))
                }
                OutlinedButton(onClick = onSpaeter) { Text(stringResource(R.string.day_not_now)) }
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
            confirmButton = { TextButton(onClick = { beendenFragen = true }) { Text(stringResource(R.string.sos_im_ok)) } },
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
            confirmButton = { TextButton(onClick = { beendenFragen = false; onBeenden() }) { Text(stringResource(R.string.sos_end_ok)) } },
            dismissButton = { Button(onClick = { beendenFragen = false }) { Text(stringResource(R.string.sos_end_keep)) } },
        )
    }
}

/** Chip-Menü als Bottom Sheet. „Tracking starten“ und „Tag beenden“ liegen ganz unten, wie in der Browser-App. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ChipMenue(
    sitzung: Sitzung,
    akku: Int?,
    laeuft: Boolean,
    beendet: Boolean,
    onStart: () -> Unit,
    onBeenden: () -> Unit,
    onAbmelden: () -> Unit,
    onZu: () -> Unit,
) {
    var abmeldenFragen by remember { mutableStateOf(false) }
    var beendenFragen by remember { mutableStateOf(false) }
    ModalBottomSheet(onDismissRequest = onZu, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.padding(horizontal = 24.dp).navigationBarsPadding().padding(bottom = 16.dp)) {
            Text(stringResource(R.string.chip_title), style = MaterialTheme.typography.headlineSmall)
            Spacer(Modifier.height(8.dp))
            ListItem(
                colors = androidx.compose.material3.ListItemDefaults.colors(containerColor = Color.Transparent),
                headlineContent = { Text(sitzung.chip ?: "–") },
                supportingContent = { Text(stringResource(R.string.chip_connected)) },
                leadingContent = { Symbol(R.drawable.ic_vibration, null) },
            )
            ListItem(
                colors = androidx.compose.material3.ListItemDefaults.colors(containerColor = Color.Transparent),
                headlineContent = { Text(akku?.let { "$it %" } ?: "–") },
                supportingContent = { Text(stringResource(R.string.chip_battery)) },
                leadingContent = { Symbol(R.drawable.ic_battery_5_bar, null) },
            )
            ListItem(
                colors = androidx.compose.material3.ListItemDefaults.colors(containerColor = Color.Transparent),
                headlineContent = { Text(sitzung.name) },
                supportingContent = { sitzung.mietstelle?.let { Text(stringResource(R.string.chip_rental, it)) } },
                leadingContent = { Symbol(R.drawable.ic_person, null) },
            )
            HorizontalDivider(Modifier.padding(vertical = 8.dp))
            TextButton(onClick = { abmeldenFragen = true }) {
                Symbol(R.drawable.ic_logout, null)
                Spacer(Modifier.width(8.dp))
                Text(stringResource(R.string.logout_ok))
            }
            Spacer(Modifier.height(8.dp))
            when {
                laeuft -> Button(
                    onClick = { beendenFragen = true },
                    modifier = Modifier.fillMaxWidth().height(56.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = SkiFarben.ink, contentColor = Color.White),
                ) {
                    Symbol(R.drawable.ic_stop, null)
                    Spacer(Modifier.width(8.dp))
                    Text(stringResource(R.string.day_stop), style = MaterialTheme.typography.titleMedium)
                }
                !beendet -> Button(
                    onClick = onStart,
                    modifier = Modifier.fillMaxWidth().height(56.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = SkiFarben.sun, contentColor = Color.White),
                ) {
                    Symbol(R.drawable.ic_play_arrow, null)
                    Spacer(Modifier.width(8.dp))
                    Text(stringResource(R.string.day_start), style = MaterialTheme.typography.titleMedium)
                }
                else -> Text(stringResource(R.string.day_ended), style = MaterialTheme.typography.titleMedium)
            }
        }
    }
    if (abmeldenFragen) {
        AlertDialog(
            onDismissRequest = { abmeldenFragen = false },
            title = { Text(stringResource(R.string.logout_title)) },
            text = { Text(stringResource(R.string.logout_text)) },
            confirmButton = { TextButton(onClick = { abmeldenFragen = false; onAbmelden() }) { Text(stringResource(R.string.logout_ok)) } },
            dismissButton = { TextButton(onClick = { abmeldenFragen = false }) { Text(stringResource(R.string.cancel)) } },
        )
    }
    if (beendenFragen) {
        AlertDialog(
            onDismissRequest = { beendenFragen = false },
            title = { Text(stringResource(R.string.day_stop_title)) },
            text = { Text(stringResource(R.string.day_stop_text)) },
            confirmButton = { TextButton(onClick = { beendenFragen = false; onBeenden() }) { Text(stringResource(R.string.day_stop)) } },
            dismissButton = { Button(onClick = { beendenFragen = false }) { Text(stringResource(R.string.day_stop_keep)) } },
        )
    }
}
