package at.skitag.android.ui.gast

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import at.skitag.android.R
import at.skitag.android.data.FreundErgebnis
import at.skitag.android.data.Gruppe
import at.skitag.android.data.Position
import at.skitag.android.data.Treffpunkt
import at.skitag.android.data.Ziel
import at.skitag.android.data.abstand
import at.skitag.android.ui.GastFarben
import at.skitag.android.ui.Papier
import at.skitag.android.ui.Symbol
import at.skitag.android.ui.farbeAus
import kotlinx.coroutines.launch
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import kotlin.math.ceil

// Freund dazuholen (group-panel.js friend-card) und Treffpunkt der Gruppe (meet-card, meetRow in slopes-panel.js).

/** „Freund dazuholen“: zu = Gesichter der Gruppe + freier Platz; offen = eigener Code und Eingabe für den Code des Freundes */
@Composable
fun FreundKarte(gruppe: Gruppe, meinCode: String?, onDazu: suspend (String) -> FreundErgebnis, onFertig: (String) -> Unit) {
    var offen by remember { mutableStateOf(false) }
    var code by remember { mutableStateOf("") }
    var fehler by remember { mutableStateOf<String?>(null) }
    var sendet by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    Papier(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp), form = RoundedCornerShape(28.dp)) {
        if (!offen) {
            Row(Modifier.clickable { offen = true }.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                Row(horizontalArrangement = Arrangement.spacedBy((-10).dp)) {
                    gruppe.members.take(4).forEach { m ->
                        Box(Modifier.size(36.dp).background(Color.White, CircleShape).padding(2.dp).background(farbeAus(m.color), CircleShape), contentAlignment = Alignment.Center) {
                            Text(m.name.take(1), color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp)
                        }
                    }
                    Box(Modifier.size(36.dp).background(Color.White, CircleShape).padding(2.dp).background(GastFarben.ice, CircleShape), contentAlignment = Alignment.Center) {
                        Symbol(R.drawable.ic_js_plus, null, Modifier.size(16.dp), GastFarben.navy)
                    }
                }
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f)) {
                    Text(stringResource(R.string.friend_add), fontSize = 18.sp, fontWeight = FontWeight.ExtraBold, color = GastFarben.navy)
                    Text(stringResource(R.string.friend_lead), style = MaterialTheme.typography.bodyMedium, color = GastFarben.ink3)
                }
            }
            return@Papier
        }
        Column(Modifier.padding(18.dp)) {
            Text(stringResource(R.string.friend_mine), style = MaterialTheme.typography.labelLarge, color = GastFarben.ink3, fontWeight = FontWeight.Bold)
            Row(Modifier.padding(vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                (meinCode ?: "····").forEach { z ->
                    Box(Modifier.size(width = 46.dp, height = 56.dp).background(GastFarben.navy, RoundedCornerShape(14.dp)), contentAlignment = Alignment.Center) {
                        Text(z.toString(), color = Color.White, fontSize = 28.sp, fontFamily = at.skitag.android.ui.SkiSchrift.anzeige)
                    }
                }
            }
            Text(stringResource(R.string.friend_mine_hint), style = MaterialTheme.typography.bodyMedium, color = GastFarben.ink3)
            Spacer(Modifier.height(16.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(
                    code, { code = it.filter(Char::isDigit).take(4); fehler = null },
                    label = { Text(stringResource(R.string.friend_code)) }, placeholder = { Text("0000") }, singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword), modifier = Modifier.weight(1f),
                )
                Spacer(Modifier.width(10.dp))
                at.skitag.android.ui.PillenKnopf(
                    stringResource(if (sendet) R.string.friend_sending else R.string.friend_send),
                    onClick = {
                        if (sendet) return@PillenKnopf
                        if (code.length != 4) { fehler = context.getString(R.string.friend_error_format); return@PillenKnopf }
                        sendet = true
                        scope.launch {
                            when (val r = onDazu(code)) {
                                is FreundErgebnis.Ok -> { offen = false; code = ""; onFertig(context.getString(R.string.friend_added, r.mitglied.name)) }
                                FreundErgebnis.Schon -> fehler = context.getString(R.string.friend_error_already)
                                FreundErgebnis.Unbekannt -> fehler = context.getString(R.string.friend_error_unknown)
                                FreundErgebnis.Offline -> fehler = context.getString(R.string.login_error_offline)
                            }
                            sendet = false
                        }
                    },
                    grund = GastFarben.navy, farbe = Color.White, schatten = false,
                )
            }
            fehler?.let { Text(it, color = GastFarben.sunDeep, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 6.dp)) }
            Text(stringResource(R.string.cancel), color = GastFarben.ink3, fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(top = 10.dp).clip(CircleShape).clickable { offen = false; fehler = null }.padding(8.dp))
        }
    }
}

private val HHMM = DateTimeFormatter.ofPattern("HH:mm")

/** Minuten bis zum Treffpunkt: grob 4 m/s (Piste und Lift gemischt) + 2 min */
private fun brauchtSek(von: Position, t: Treffpunkt): Long {
    val d = abstand(von.lat, von.lng, t.lat, t.lng)
    return if (d < 60) 0 else (120 + d / 4).toLong()
}

private fun dauer(sek: Long): String = if (sek < 3600) "${ceil(sek / 60.0).toInt()} min" else "${sek / 3600}:${"%02d".format((sek % 3600) / 60)} h"

/** Treffpunkt der Gruppe: Ort, Uhrzeit, wer pünktlich ist; Route dorthin oder aufheben */
@Composable
fun TreffpunktKarte(t: Treffpunkt?, gruppe: Gruppe, ichChip: String?, positionen: Map<String, Position>, jetzt: LocalTime,
    onRoute: () -> Unit, onWeg: () -> Unit) {
    Papier(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp), form = RoundedCornerShape(28.dp)) {
        Column(Modifier.padding(18.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(42.dp).background(GastFarben.navy, RoundedCornerShape(14.dp)), contentAlignment = Alignment.Center) {
                    Symbol(R.drawable.ic_js_flag, null, Modifier.size(20.dp), Color.White)
                }
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(stringResource(if (t == null) R.string.meet_empty_title else R.string.meet_title), style = MaterialTheme.typography.labelLarge,
                        color = GastFarben.ink3, fontWeight = FontWeight.Bold)
                    Text(t?.name ?: stringResource(R.string.meet_hint), fontSize = if (t == null) 15.sp else 20.sp,
                        fontWeight = if (t == null) FontWeight.Normal else FontWeight.ExtraBold, color = GastFarben.navy)
                }
                t?.time?.let { zeit ->
                    val rest = runCatching { java.time.Duration.between(jetzt, LocalTime.parse(zeit)).seconds }.getOrNull()
                    Column(horizontalAlignment = Alignment.End) {
                        Text(zeit, fontSize = 24.sp, fontFamily = at.skitag.android.ui.SkiSchrift.anzeige, color = GastFarben.navy)
                        Text(if (rest != null && rest > 0) stringResource(R.string.meet_in, dauer(rest)) else stringResource(R.string.meet_now),
                            style = MaterialTheme.typography.bodySmall, color = GastFarben.ink3)
                    }
                }
            }
            if (t == null) return@Column
            val rest = t.time?.let { runCatching { java.time.Duration.between(jetzt, LocalTime.parse(it)).seconds }.getOrNull() }
            Spacer(Modifier.height(10.dp))
            gruppe.members.forEach { m ->
                val p = positionen[m.chip]
                val eta = p?.let { brauchtSek(it, t) }
                val (zustand, farbe) = when {
                    eta == 0L -> R.string.meet_there to at.skitag.android.ui.SkiFarben.ok
                    eta == null || rest == null -> null to GastFarben.ink3
                    eta <= rest -> R.string.meet_state_ok to at.skitag.android.ui.SkiFarben.ok
                    eta <= rest + 300 -> R.string.meet_state_tight to GastFarben.sun
                    else -> R.string.meet_state_late to GastFarben.sunDeep
                }
                Row(Modifier.padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                    at.skitag.android.ui.Avatar(m.name, farbeAus(m.color), 30.dp)
                    Spacer(Modifier.width(10.dp))
                    Text(if (m.chip == ichChip) stringResource(R.string.group_you) else m.name, Modifier.weight(1f), fontWeight = FontWeight.Bold, color = GastFarben.navy)
                    Text(
                        when { eta == 0L -> stringResource(R.string.meet_there); eta == null -> "–"; else -> stringResource(R.string.meet_eta, dauer(eta)) },
                        style = MaterialTheme.typography.bodyMedium, color = GastFarben.ink3,
                    )
                    if (zustand != null && eta != 0L) {
                        Spacer(Modifier.width(8.dp))
                        Text(stringResource(zustand), style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold, color = farbe)
                    }
                }
            }
            Spacer(Modifier.height(12.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                at.skitag.android.ui.PillenKnopf(stringResource(R.string.meet_route), onClick = onRoute, symbol = R.drawable.ic_js_route,
                    grund = GastFarben.navy, farbe = Color.White, schatten = false)
                at.skitag.android.ui.RuhigKnopf(stringResource(R.string.meet_clear), onClick = onWeg, symbol = R.drawable.ic_js_close)
            }
        }
    }
}

/** Im Routen-Blatt einer Hütte oder eines Lifts: „Hier treffen“ mit Uhrzeit-Vorschlägen */
@Composable
fun TreffenZeile(ziel: Ziel, t: Treffpunkt?, jetzt: LocalTime, onSetzen: (String?) -> Unit, onWeg: () -> Unit) {
    var waehlen by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp)) {
        if (t != null && t.name == ziel.name && !waehlen) {
            Row(Modifier.fillMaxWidth().background(GastFarben.ice, RoundedCornerShape(18.dp)).padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                Symbol(R.drawable.ic_js_flag, null, Modifier.size(20.dp), GastFarben.navy)
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text(stringResource(R.string.meet_is_here), fontWeight = FontWeight.ExtraBold, color = GastFarben.navy)
                    Text(t.time?.let { stringResource(R.string.meet_at, it) } ?: stringResource(R.string.meet_no_time), style = MaterialTheme.typography.bodySmall, color = GastFarben.ink3)
                }
                Text(stringResource(R.string.meet_change), fontWeight = FontWeight.Bold, color = GastFarben.navy,
                    modifier = Modifier.clip(CircleShape).clickable { waehlen = true }.padding(8.dp))
                Symbol(R.drawable.ic_js_close, stringResource(R.string.meet_delete), Modifier.size(36.dp).clip(CircleShape).clickable(onClick = onWeg).padding(8.dp), GastFarben.ink3)
            }
            return@Column
        }
        if (!waehlen) {
            at.skitag.android.ui.RuhigKnopf(stringResource(R.string.meet_set_here), onClick = { waehlen = true }, modifier = Modifier.fillMaxWidth(), symbol = R.drawable.ic_js_flag)
            return@Column
        }
        // Vorschläge: die nächsten vier halben Stunden, frühestens in 15 min
        val erste = jetzt.plusMinutes(15).let { z -> val m = if (z.minute == 0 || z.minute == 30) z.minute else if (z.minute < 30) 30 else 60; z.withMinute(0).withSecond(0).withNano(0).plusMinutes(m.toLong()) }
        val zeiten = (0..3).map { erste.plusMinutes(30L * it).format(HHMM) }
        Text(stringResource(R.string.meet_when), style = MaterialTheme.typography.bodyMedium, color = GastFarben.ink3, modifier = Modifier.padding(bottom = 8.dp))
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            zeiten.forEach { z -> Wahl(z) { waehlen = false; onSetzen(z) } }
            Wahl(stringResource(R.string.meet_no_time)) { waehlen = false; onSetzen(null) }
        }
        Text(stringResource(R.string.cancel), color = GastFarben.ink3, fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(top = 8.dp).clip(CircleShape).clickable { waehlen = false }.padding(8.dp))
    }
}

@Composable
private fun Wahl(text: String, onClick: () -> Unit) {
    Text(text, color = GastFarben.navy, fontWeight = FontWeight.Bold,
        modifier = Modifier.clip(CircleShape).background(GastFarben.ice).clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 10.dp))
}
