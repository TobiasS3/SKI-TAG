package at.skitag.android.ui.login

import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import at.skitag.android.R
import at.skitag.android.data.CodeEintrag
import at.skitag.android.data.Daten
import at.skitag.android.data.LoginErgebnis
import at.skitag.android.data.Sitzung
import at.skitag.android.data.SkiKarte
import at.skitag.android.data.Wetter
import at.skitag.android.data.anmelden
import at.skitag.android.data.json
import at.skitag.android.data.wetterLaden
import at.skitag.android.ui.HelleStatusleiste
import at.skitag.android.ui.SkiFarben
import at.skitag.android.ui.Symbol
import kotlinx.coroutines.launch

private const val CODE_LAENGE = 6

@Composable
fun LoginAnsicht(onAngemeldet: (Sitzung) -> Unit) {
    HelleStatusleiste()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val tastatur = LocalSoftwareKeyboardController.current
    var name by rememberSaveable { mutableStateOf("") }
    var code by rememberSaveable { mutableStateOf("") }
    var fehler by remember { mutableStateOf<Int?>(null) }
    var prueft by remember { mutableStateOf(false) }
    val codeFokus = remember { FocusRequester() }
    var erfolg by remember { mutableStateOf<Sitzung?>(null) }
    var knopfMitte by remember { mutableStateOf(androidx.compose.ui.geometry.Offset.Zero) }

    val karte by produceState<SkiKarte?>(null) { value = Daten.karte(context) }
    val wetter by produceState<Wetter?>(null) { value = wetterLaden(context) }
    val testCodes by produceState(emptyList<CodeEintrag>()) {
        value = json.decodeFromString(context.assets.open("fake/codes.json").bufferedReader().readText())
    }

    fun einloggen() {
        if (prueft) return
        fehler = when {
            name.isBlank() -> R.string.login_error_no_name
            code.length != CODE_LAENGE -> R.string.login_error_format
            else -> null
        }
        if (fehler != null) return
        prueft = true
        tastatur?.hide()
        scope.launch {
            when (val e = anmelden(context, code, name)) {
                is LoginErgebnis.Ok -> { erfolg = e.sitzung; return@launch }
                LoginErgebnis.NameFalsch -> fehler = R.string.login_error_name
                LoginErgebnis.Unbekannt -> fehler = R.string.login_error_unknown
                LoginErgebnis.Gesperrt -> fehler = R.string.login_error_locked
                LoginErgebnis.Offline -> fehler = R.string.login_error_offline
            }
            prueft = false
        }
    }

    Box(Modifier.fillMaxSize()) {
    Column(
        Modifier
            .fillMaxSize()
            .background(SkiFarben.night)
            .imePadding()
            .verticalScroll(rememberScrollState()),
    ) {
        // --- Dunkler Kopf mit den echten Pisten -------------------------------------------
        Box(Modifier.fillMaxWidth()) {
            // Startfilm wie in der Browser-App: Flug über die echten Pisten
            karte?.let { HeldenFilm(it, Modifier.matchParentSize()) }
            Column(Modifier.statusBarsPadding().padding(horizontal = 24.dp)) {
                Row(Modifier.fillMaxWidth().padding(top = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        Modifier.size(40.dp).background(SkiFarben.sky, CircleShape),
                        contentAlignment = Alignment.Center,
                    ) { Symbol(R.drawable.ic_landscape, null, Modifier.size(24.dp), Color.White) }
                    Spacer(Modifier.width(12.dp))
                    Text(stringResource(R.string.app_name), color = Color.White, style = MaterialTheme.typography.titleLarge)
                    Spacer(Modifier.weight(1f))
                    // Sprache wie in der Browser-App: Knopf oben rechts zeigt die andere Sprache
                    val activity = context as? android.app.Activity
                    Row(
                        Modifier.clip(CircleShape).background(Color.White.copy(alpha = 0.1f)).border(1.dp, Color.White.copy(alpha = 0.25f), CircleShape)
                            .clickable { activity?.let { at.skitag.android.ui.Sprache.umschalten(it) } }
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Symbol(R.drawable.ic_js_globe, null, Modifier.size(20.dp), Color.White)
                        Spacer(Modifier.width(8.dp))
                        Text(stringResource(R.string.lang_other), color = Color.White, fontWeight = FontWeight.Bold)
                    }
                }
                Spacer(Modifier.height(170.dp))
                Surface(color = Color.White.copy(alpha = 0.08f), shape = CircleShape) {
                    Row(Modifier.padding(horizontal = 12.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(10.dp).background(SkiFarben.sun, CircleShape))
                        Spacer(Modifier.width(8.dp))
                        Text(stringResource(R.string.login_resort), color = Color.White, style = MaterialTheme.typography.labelLarge)
                    }
                }
                Spacer(Modifier.height(12.dp))
                Text(stringResource(R.string.login_title), color = Color.White, style = MaterialTheme.typography.displayMedium)
                Spacer(Modifier.height(8.dp))
                Text(stringResource(R.string.login_lead), color = SkiFarben.nightText, style = MaterialTheme.typography.titleMedium)
                Spacer(Modifier.height(12.dp))
                Text(stringResource(R.string.login_film_credit), color = SkiFarben.nightMuted, style = MaterialTheme.typography.bodySmall)
                Spacer(Modifier.height(28.dp))
            }
        }

        // --- Weiße Karte mit Name und Code -----------------------------------------------
        Surface(
            color = MaterialTheme.colorScheme.surface,
            shape = RoundedCornerShape(topStart = 32.dp, topEnd = 32.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(Modifier.navigationBarsPadding().padding(24.dp)) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it.take(30); fehler = null },
                    label = { Text(stringResource(R.string.login_name)) },
                    singleLine = true,
                    shape = MaterialTheme.shapes.medium,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Next),
                    keyboardActions = KeyboardActions(onNext = { codeFokus.requestFocus() }),
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(20.dp))
                Text(stringResource(R.string.login_label), style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(8.dp))
                CodeFelder(
                    code = code,
                    onCode = { neu ->
                        code = neu
                        fehler = null
                        if (neu.length == CODE_LAENGE && name.isNotBlank()) einloggen()
                    },
                    onFertig = ::einloggen,
                    fokus = codeFokus,
                )
                AnimatedVisibility(fehler != null) {
                    Text(
                        fehler?.let { stringResource(it) } ?: "",
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.padding(top = 12.dp),
                    )
                }
                Spacer(Modifier.height(20.dp))
                Button(
                    onClick = ::einloggen,
                    modifier = Modifier.fillMaxWidth().height(60.dp).onGloballyPositioned { k ->
                        val p = k.positionInRoot(); knopfMitte = androidx.compose.ui.geometry.Offset(p.x + k.size.width / 2f, p.y + k.size.height / 2f)
                    },
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(),
                ) {
                    if (prueft) {
                        at.skitag.android.ui.Laden(Modifier.size(28.dp), Color.White)
                        Spacer(Modifier.width(12.dp))
                        Text(stringResource(R.string.login_loading), style = MaterialTheme.typography.titleMedium)
                    } else {
                        Text(stringResource(R.string.login_button), style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                        Symbol(R.drawable.ic_chevron_right, null)
                    }
                }
                Spacer(Modifier.height(16.dp))
                Text(stringResource(R.string.login_hint), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(20.dp))
                Anzeigetafel(wetter)
                TestCodes(testCodes) { c ->
                    if (name.isBlank()) name = c.name
                    code = c.code
                    einloggen()
                }
            }
        }
    }
    // Nach dem Einloggen: Skifahrer carvt, Iris wird dunkel (Gäste: nur Iris, dann Ansicht-Auswahl)
    erfolg?.let { s ->
        Abfahrt(knopfMitte, mitSkifahrer = s.rolle != "guest") { onAngemeldet(s) }
    }
    }
}

/**
 * Sechs Kästchen wie auf dem Mietbeleg (3 - 3). Darunter liegt ein einziges Textfeld,
 * so funktionieren Einfügen, Löschen und die Tastatur wie gewohnt.
 */
@Composable
private fun CodeFelder(code: String, onCode: (String) -> Unit, onFertig: () -> Unit, fokus: FocusRequester) {
    var hatFokus by remember { mutableStateOf(false) }
    BasicTextField(
        value = code,
        onValueChange = { roh -> onCode(roh.uppercase().filter { it.isLetterOrDigit() }.take(CODE_LAENGE)) },
        singleLine = true,
        keyboardOptions = KeyboardOptions(
            capitalization = KeyboardCapitalization.Characters,
            keyboardType = KeyboardType.Ascii,
            autoCorrectEnabled = false,
            imeAction = ImeAction.Go,
        ),
        keyboardActions = KeyboardActions(onGo = { onFertig() }),
        modifier = Modifier.fillMaxWidth().focusRequester(fokus).onFocusChanged { hatFokus = it.isFocused },
        decorationBox = { _ ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                for (i in 0 until CODE_LAENGE) {
                    if (i == 3) Box(Modifier.width(14.dp).height(3.dp).background(MaterialTheme.colorScheme.outlineVariant, CircleShape))
                    val aktiv = hatFokus && (i == code.length || (i == CODE_LAENGE - 1 && code.length == CODE_LAENGE))
                    Box(
                        Modifier
                            .weight(1f)
                            .aspectRatio(0.8f)
                            .background(MaterialTheme.colorScheme.surfaceContainer, MaterialTheme.shapes.medium)
                            .border(
                                width = if (aktiv) 2.dp else 1.dp,
                                color = if (aktiv) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant,
                                shape = MaterialTheme.shapes.medium,
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            code.getOrNull(i)?.toString() ?: "",
                            style = TextStyle(fontSize = 26.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center),
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                    }
                }
            }
        },
    )
}

/** Anzeigetafel wie an der Talstation */
@Composable
private fun Anzeigetafel(wetter: Wetter?) {
    // drei Kacheln, als Gruppe verbunden (innen kleine, außen große Ecken)
    val gross = 20.dp; val klein = 6.dp
    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min).padding(vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(3.dp)) {
        TafelFeld(stringResource(R.string.login_board_lifts), "08:30–16:30", Modifier.weight(1.2f),
            RoundedCornerShape(topStart = gross, bottomStart = gross, topEnd = klein, bottomEnd = klein))
        TafelFeld(stringResource(R.string.login_board_temp), wetter?.let { "${it.berg.temp}°" } ?: "–", Modifier.weight(0.75f), RoundedCornerShape(klein))
        TafelFeld(stringResource(R.string.login_board_snow), wetter?.let { "${it.schneeBerg} cm" } ?: "–", Modifier.weight(1.25f),
            RoundedCornerShape(topStart = klein, bottomStart = klein, topEnd = gross, bottomEnd = gross))
    }
}

@Composable
private fun TafelFeld(titel: String, wert: String, modifier: Modifier, form: androidx.compose.ui.graphics.Shape) {
    Column(modifier.fillMaxHeight().background(MaterialTheme.colorScheme.surfaceContainer, form).padding(horizontal = 12.dp, vertical = 12.dp)) {
        Text(titel, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
        Text(wert, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Black, maxLines = 1)
    }
}

@Composable
private fun TestCodes(codes: List<CodeEintrag>, onWahl: (CodeEintrag) -> Unit) {
    var offen by remember { mutableStateOf(false) }
    TextButton(onClick = { offen = !offen }, modifier = Modifier.padding(top = 8.dp)) { Text(stringResource(R.string.login_demo)) }
    AnimatedVisibility(offen) {
        Column {
            codes.forEachIndexed { i, c ->
                at.skitag.android.ui.SegZeile(
                    i, codes.size, rand = 0.dp, onClick = { onWahl(c) },
                    farbe = MaterialTheme.colorScheme.surfaceContainer,
                    supportingContent = { Text(rollenText(c.role)) },
                    trailingContent = { Text(c.code, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold) },
                ) { Text(c.name) }
            }
        }
    }
}

@Composable
fun rollenText(rolle: String) = stringResource(
    when (rolle) {
        "staff" -> R.string.role_staff
        "school", "teacher" -> R.string.role_teacher
        "office" -> R.string.role_office
        "private" -> R.string.role_private
        else -> R.string.role_guest
    },
)

/** Die Pisten von KitzSki als Linien (wie der Startfilm der Browser-App, aber ruhig und ohne Animation). */
@Composable
private fun PistenBild(karte: SkiKarte, modifier: Modifier) {
    val linien = remember(karte) {
        karte.edges.filter { it.kind != "walk" }.map { e ->
            Triple(e.coords, if (e.kind == "lift") Color.White.copy(alpha = 0.35f) else SkiFarben.piste(karte.pistenFarbe(e.ref)).let {
                if (it == SkiFarben.ink) Color.White.copy(alpha = 0.85f) else it
            }, e.kind == "lift")
        }
    }
    Canvas(modifier) {
        // Ausschnitt: Kitzbühel bis Resterhöhe
        val latMin = 47.30; val latMax = 47.48; val lngMin = 12.28; val lngMax = 12.46
        fun x(lng: Double) = ((lng - lngMin) / (lngMax - lngMin) * size.width).toFloat()
        fun y(lat: Double) = ((latMax - lat) / (latMax - latMin) * size.height).toFloat()
        linien.forEach { (coords, farbe, lift) ->
            val p = Path()
            coords.forEachIndexed { i, c -> if (i == 0) p.moveTo(x(c[1]), y(c[0])) else p.lineTo(x(c[1]), y(c[0])) }
            drawPath(p, farbe.copy(alpha = farbe.alpha * 0.8f), style = Stroke(width = if (lift) 1.5f else 3f))
        }
        // dunkler Verlauf unten, damit der Text lesbar bleibt
        drawRect(
            androidx.compose.ui.graphics.Brush.verticalGradient(listOf(Color.Transparent, SkiFarben.night), startY = size.height * 0.35f),
        )
    }
}
