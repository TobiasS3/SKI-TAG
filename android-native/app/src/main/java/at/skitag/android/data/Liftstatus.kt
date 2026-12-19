package at.skitag.android.data

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import java.time.LocalTime

// Zustand der Lifte (wie js/services/lift-status.js): Öffnungszeiten aus data/fake/lift-status.json,
// dazu, was die Bergbahn heute umgeschaltet hat (Wind-Stopp, heute zu).

@Serializable
data class LiftZeiten(
    val open: String? = null,
    val close: String? = null,
    val note: String? = null,
    val status: String? = null,
    val reason: String? = null,
)

@Serializable
data class LiftStatusDatei(val default: LiftZeiten = LiftZeiten(), val lifts: Map<String, LiftZeiten> = emptyMap())

/** state: open | closing | later | done | hold | closed */
data class LiftZustand(val state: String, val open: String, val close: String, val reason: String?, val note: String?, val vonBergbahn: Boolean) {
    val laeuft: Boolean get() = state == "open" || state == "closing"
}

/** Mit Server (Testgelände): GET /lifts, dort stehen auch die Umschaltungen der Bergbahn drin. Sonst die Fake-Datei. */
suspend fun liftStatusLaden(context: Context, server: Server? = null): LiftStatusDatei = withContext(Dispatchers.IO) {
    server?.holenAls<LiftStatusDatei>("/lifts")?.let { return@withContext it }
    runCatching { json.decodeFromString<LiftStatusDatei>(context.assets.open("fake/lift-status.json").bufferedReader().readText()) }
        .getOrDefault(LiftStatusDatei())
}

fun liftZustand(datei: LiftStatusDatei, eingriffe: Map<String, LiftEingriff>, name: String, jetzt: LocalTime): LiftZustand {
    val eintrag = datei.lifts[name]
    val open = eintrag?.open ?: datei.default.open ?: "08:30"
    val close = eintrag?.close ?: datei.default.close ?: "16:30"
    val eingriff = eingriffe[name]
    val status = eingriff?.status ?: eintrag?.status
    val reason = eingriff?.reason ?: eintrag?.reason
    fun z(s: String) = LiftZustand(s, open, close, reason, eintrag?.note, eingriff != null)
    val auf = LocalTime.parse(open)
    val zu = LocalTime.parse(close)
    return when {
        status == "closed" -> z("closed")
        jetzt.isBefore(auf) -> z("later")
        !jetzt.isBefore(zu) -> z("done")
        status == "hold" -> z("hold")
        java.time.Duration.between(jetzt, zu).toMinutes() < 30 -> z("closing")
        else -> z("open")
    }
}
