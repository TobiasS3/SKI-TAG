package at.skitag.android.data

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import java.io.File
import java.time.LocalDate

// Fake-Server für den Bergbahn-Leitstand (wie js/services/fake-ops.js):
// Einsätze, wer frei ist, wer unterwegs ist, Liftsperren. Liegt im Gerät (eine Datei pro Tag),
// damit ein Gast-SOS auch beim Leitstand ankommt, wenn man danach mit BERG27 einloggt.
// Sobald der echte Server läuft, fällt diese Datei weg.

private const val ANGEBOT_S = 60          // so lange hat ein Mitarbeiter Zeit zum Annehmen
private const val KOLLEGE_NIMMT_AN_S = 7  // Kollegen nehmen nach ein paar Sekunden an
private const val KOLLEGE_FERTIG_S = 60   // … und sind nach einer Minute vor Ort fertig
private const val RETTUNG_TEMPO = 5.5     // m/s, Pistenrettung mit Skidoo oder Ski
private const val RETTUNG_START = 120.0   // s, bis der Helfer losfährt

@Serializable
data class Mitarbeiter(
    val id: String, val name: String, val role: String, val station: String,
    val lat: Double, val lng: Double, val phone: String = "",
)

@Serializable
data class MietChip(val id: String, val rental: String, val kind: String, val point: String, val since: String)

@Serializable
data class LogEintrag(val at: Long, val key: String, val name: String? = null, val outcome: String? = null, val text: String? = null)

@Serializable
data class Einsatz(
    val id: String,
    val type: String,            // sos | search
    val source: String,          // chip | app | school
    val chip: String,
    val lat: Double,
    val lng: Double,
    val battery: Int? = null,
    val at: Long,
    val status: String,          // new | accepted | onsite | done
    val staff: String? = null,
    val offered: List<String> = emptyList(),
    val offeredAt: Long = at,
    val acceptedAt: Long? = null,
    val onsiteAt: Long? = null,
    val doneAt: Long? = null,
    val outcome: String? = null,
    val eta: Double? = null,
    val log: List<LogEintrag> = emptyList(),
    val name: String? = null,    // Suche: wer gesucht wird
    val by: String? = null,      // Suche: wer gemeldet hat
) {
    val offen: Boolean get() = status != "done"
}

@Serializable
data class LiftEingriff(val status: String, val reason: String = "wind")

@Serializable
data class OpsStand(
    val alarme: List<Einsatz> = emptyList(),
    val pause: Set<String> = emptySet(),
    val beispielGeschickt: Boolean = false,
    val lifte: Map<String, LiftEingriff> = emptyMap(),
)

@Serializable
private data class BeispielAlarm(
    val id: String, val type: String, val source: String, val chip: String, val pos: List<Double>,
    val ago: Double, val status: String, val staff: String,
    val acceptedAgo: Double? = null, val onsiteAgo: Double? = null, val doneAgo: Double? = null,
    val outcome: String? = null, val battery: Int? = null,
)

@Serializable
private data class Eingehend(val type: String, val source: String, val chip: String, val pos: List<Double>, val afterSec: Int, val battery: Int? = null)

@Serializable
private data class AlarmDatei(val today: List<BeispielAlarm>, val incoming: Eingehend? = null)

/** Wo ist ein Mitarbeiter gerade? f = 0 an der Station, 1 beim Einsatz */
data class HelferOrt(val lat: Double, val lng: Double, val f: Double, val alarm: String? = null)

object FakeEinsaetze {
    private val sperre = Mutex()
    private val _stand = MutableStateFlow<OpsStand?>(null)
    val stand: StateFlow<OpsStand?> = _stand.asStateFlow()
    var team: List<Mitarbeiter> = emptyList(); private set
    var chips: List<MietChip> = emptyList(); private set
    private var eingehend: Eingehend? = null
    private var datei: File? = null

    private fun jetzt() = System.currentTimeMillis()

    suspend fun bereit(context: Context): OpsStand = sperre.withLock {
        _stand.value?.let { return it }
        withContext(Dispatchers.IO) {
            fun text(pfad: String) = context.assets.open(pfad).bufferedReader().readText()
            team = json.decodeFromString(text("fake/staff.json"))
            chips = json.decodeFromString(text("fake/chips.json"))
            val beispiel = json.decodeFromString<AlarmDatei>(text("fake/alarms.json"))
            eingehend = beispiel.incoming
            val f = File(context.filesDir, "ops-${LocalDate.now()}.json").also { datei = it }
            val geladen = if (f.exists()) runCatching { json.decodeFromString<OpsStand>(f.readText()) }.getOrNull() else null
            val s = geladen ?: OpsStand(alarme = beispiel.today.map(::ausBeispiel))
            _stand.value = s
            if (geladen == null) f.writeText(json.encodeToString(OpsStand.serializer(), s))
            s
        }
    }

    private fun ausBeispiel(b: BeispielAlarm): Einsatz {
        val t = jetzt()
        fun vor(min: Double?) = min?.let { t - (it * 60_000).toLong() }
        val m = mitarbeiter(b.staff)
        val at = vor(b.ago)!!
        val log = buildList {
            add(LogEintrag(at, "created")); add(LogEintrag(at, "offered", m?.name))
            vor(b.acceptedAgo)?.let { add(LogEintrag(it, "accepted", m?.name)) }
            vor(b.onsiteAgo)?.let { add(LogEintrag(it, "onsite", m?.name)) }
            vor(b.doneAgo)?.let { add(LogEintrag(it, "done", outcome = b.outcome)) }
        }
        return Einsatz(
            id = b.id, type = b.type, source = b.source, chip = b.chip, lat = b.pos[0], lng = b.pos[1], battery = b.battery,
            at = at, status = b.status, staff = b.staff, offered = listOf(b.staff), offeredAt = at,
            acceptedAt = vor(b.acceptedAgo), onsiteAt = vor(b.onsiteAgo), doneAt = vor(b.doneAgo), outcome = b.outcome,
            eta = m?.let { eta(it, b.pos[0], b.pos[1]) }, log = log,
        )
    }

    /** Testgelände: Team und Chips kommen vom Server (GET /staff, GET /chips) */
    fun vomServer(t: List<Mitarbeiter>, c: List<MietChip>) { team = t; chips = c }

    fun mitarbeiter(id: String?) = team.firstOrNull { it.id == id }
    fun name(id: String?) = mitarbeiter(id)?.name ?: "–"
    private fun eta(m: Mitarbeiter, lat: Double, lng: Double) = RETTUNG_START + abstand(m.lat, m.lng, lat, lng) / RETTUNG_TEMPO

    private fun beschaeftigt(s: OpsStand, id: String) =
        s.alarme.any { it.staff == id && (it.status == "accepted" || it.status == "onsite") }

    /** Nächster freier Mitarbeiter (nicht in Pause, nicht im Einsatz, noch nicht gefragt). Pistenrettung zuerst. */
    private fun naechsterFreier(s: OpsStand, lat: Double, lng: Double, ohne: List<String> = emptyList()) =
        team.filter { it.id !in ohne && !beschaeftigt(s, it.id) && it.id !in s.pause }
            .minByOrNull { abstand(lat, lng, it.lat, it.lng) * if (it.role == "Pistenrettung") 1.0 else 1.6 }

    fun helferOrt(s: OpsStand, id: String): HelferOrt {
        val m = mitarbeiter(id) ?: return HelferOrt(0.0, 0.0, 0.0)
        val a = s.alarme.firstOrNull { it.staff == id && (it.status == "accepted" || it.status == "onsite") }
            ?: return HelferOrt(m.lat, m.lng, 0.0)
        if (a.status == "onsite") return HelferOrt(a.lat, a.lng, 1.0, a.id)
        val f = (((jetzt() - (a.acceptedAt ?: jetzt())) / 1000.0) * SIM_TEMPO / (a.eta ?: 1.0)).coerceIn(0.0, 1.0)
        return HelferOrt(m.lat + (a.lat - m.lat) * f, m.lng + (a.lng - m.lng) * f, f, a.id)
    }

    private suspend fun aendern(fn: (OpsStand) -> OpsStand) = sperre.withLock {
        val alt = _stand.value ?: return@withLock
        val neu = fn(alt)
        _stand.value = neu
        withContext(Dispatchers.IO) { datei?.writeText(json.encodeToString(OpsStand.serializer(), neu)) }
    }

    /** Neuer Einsatz (SOS vom Chip oder aus der App, Suche). Geht an den nächsten freien Mitarbeiter. */
    suspend fun neu(
        context: Context, type: String, source: String, chip: String, lat: Double, lng: Double,
        battery: Int? = null, name: String? = null, by: String? = null,
    ): String {
        bereit(context)
        val id = (if (type == "search") "SUCHE-" else "SOS-") + Integer.toHexString((Math.random() * 0xFFFF).toInt()).uppercase().padStart(4, '0')
        aendern { s ->
            val t = jetzt()
            val m = naechsterFreier(s, lat, lng)
            val a = Einsatz(
                id = id, type = type, source = source, chip = chip, lat = lat, lng = lng, battery = battery,
                at = t, status = "new", staff = m?.id, offered = listOfNotNull(m?.id), offeredAt = t,
                eta = m?.let { eta(it, lat, lng) }, name = name, by = by,
                log = listOfNotNull(LogEintrag(t, "created"), m?.let { LogEintrag(t, "offered", it.name) }),
            )
            s.copy(alarme = listOf(a) + s.alarme)
        }
        return id
    }

    /** accept (staff = wer übernimmt), pass, timeout, onsite, done (outcome) */
    suspend fun aktion(id: String, aktion: String, staff: String? = null, outcome: String? = null) = aendern { s ->
        val t = jetzt()
        s.copy(alarme = s.alarme.map { a ->
            if (a.id != id) return@map a
            when (aktion) {
                "accept" -> {
                    val neuerHelfer = staff != null && staff != a.staff
                    val wer = if (neuerHelfer) staff else a.staff
                    a.copy(
                        staff = wer, status = "accepted", acceptedAt = t,
                        offered = if (neuerHelfer) a.offered + staff!! else a.offered,
                        eta = if (neuerHelfer) mitarbeiter(staff)?.let { eta(it, a.lat, a.lng) } else a.eta,
                        log = a.log + LogEintrag(t, "accepted", name(wer)),
                    )
                }
                "pass", "timeout" -> {
                    val naechster = naechsterFreier(s, a.lat, a.lng, a.offered)
                    a.copy(
                        staff = naechster?.id, status = "new", offeredAt = t,
                        offered = a.offered + listOfNotNull(naechster?.id),
                        eta = naechster?.let { eta(it, a.lat, a.lng) } ?: a.eta,
                        log = a.log + LogEintrag(t, if (aktion == "pass") "passed" else "timeout", name(a.staff)) +
                            listOfNotNull(naechster?.let { LogEintrag(t, "offered", it.name) }),
                    )
                }
                "onsite" -> a.copy(status = "onsite", onsiteAt = t, log = a.log + LogEintrag(t, "onsite", name(a.staff)))
                "done" -> a.copy(status = "done", doneAt = t, outcome = outcome, log = a.log + LogEintrag(t, "done", outcome = outcome))
                else -> a
            }
        })
    }

    suspend fun setzePause(id: String, pause: Boolean) = aendern { s -> s.copy(pause = if (pause) s.pause + id else s.pause - id) }

    suspend fun setzeLift(name: String, eingriff: LiftEingriff?) = aendern { s ->
        s.copy(lifte = if (eingriff == null) s.lifte - name else s.lifte + (name to eingriff))
    }

    /** Test: alles von heute vergessen und mit den Beispiel-Einsätzen neu anfangen */
    suspend fun zuruecksetzen(context: Context) {
        sperre.withLock { _stand.value = null; withContext(Dispatchers.IO) { datei?.delete() } }
        bereit(context)
    }

    /**
     * „Der Server“, einmal pro Sekunde: Kollegen nehmen an, Helfer kommen an, nicht angenommene Alarme
     * gehen nach 60 s weiter. ich = eigene Mitarbeiter-ID, seit = wann der Leitstand geöffnet wurde.
     */
    suspend fun takt(context: Context, ich: String, seit: Long, beispiel: Boolean = true) {
        val s = _stand.value ?: return
        val t = jetzt()
        fun gewartet(at: Long) = (t - maxOf(at, seit)) / 1000.0
        val e = eingehend
        if (beispiel && e != null && !s.beispielGeschickt && (t - seit) / 1000 > e.afterSec) {
            aendern { it.copy(beispielGeschickt = true) }
            neu(context, e.type, e.source, e.chip, e.pos[0], e.pos[1], e.battery)
            return
        }
        for (a in s.alarme) {
            when {
                a.status == "new" && a.staff == ich -> if (gewartet(a.offeredAt) > ANGEBOT_S) aktion(a.id, "timeout")
                a.status == "new" && a.staff != null -> if (gewartet(a.offeredAt) > KOLLEGE_NIMMT_AN_S) aktion(a.id, "accept")
                a.status == "new" -> if (naechsterFreier(s, a.lat, a.lng) != null) aktion(a.id, "pass")
                a.status == "accepted" && a.staff != ich && helferOrt(s, a.staff!!).f >= 1 -> aktion(a.id, "onsite")
                a.status == "onsite" && a.staff != ich && a.type == "sos" && a.source == "chip" &&
                    gewartet(a.onsiteAt ?: t) > KOLLEGE_FERTIG_S -> aktion(a.id, "done", outcome = "treated")
            }
        }
    }
}
