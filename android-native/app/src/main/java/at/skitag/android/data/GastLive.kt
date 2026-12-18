package at.skitag.android.data

import android.content.Context
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.sse.EventSource
import okhttp3.sse.EventSourceListener
import okhttp3.sse.EventSources
import java.time.LocalTime

/** So viel schneller als echt fährt der simulierte Chip (simSpeed in js/config.js). */
const val SIM_TEMPO = 8.0

/** Test-Uhr wie demoTime in js/config.js: Mit Fake-Daten tut die App so, als wäre es beim Start 11:00. */
class Uhr(fake: Boolean) {
    private val versatz: Long = if (fake) {
        val heute = java.time.LocalDate.now().atTime(11, 0).atZone(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli()
        heute - System.currentTimeMillis()
    } else 0L

    fun jetzt(): Long = System.currentTimeMillis() + versatz

    /** Echte Zeit (z. B. vom Einsatz-Server) auf die Demo-Uhr umrechnen */
    fun anzeige(echt: Long): Long = echt + versatz
    fun zeit(): LocalTime = java.time.Instant.ofEpochMilli(jetzt()).atZone(java.time.ZoneId.systemDefault()).toLocalTime()
}

/**
 * Live-Positionen für die Gast-Ansicht: der eigene Chip und die Gruppe.
 * Mit Test-Code laufen sie aus der Simulation (wie fake-chip.js), sonst kommen sie
 * vom Server (GET /groups/:id und je Chip GET /chips/:id/stream als Server-Sent Events).
 */
class GastLive(
    private val context: Context,
    private val karte: SkiKarte,
    private val sitzung: Sitzung,
    private val scope: CoroutineScope,
) {
    val uhr = Uhr(sitzung.istFake)

    private val _gruppe = MutableStateFlow<Gruppe?>(null)
    val gruppe: StateFlow<Gruppe?> = _gruppe.asStateFlow()

    private val _positionen = MutableStateFlow<Map<String, Position>>(emptyMap())
    val positionen: StateFlow<Map<String, Position>> = _positionen.asStateFlow()

    private var job: Job? = null
    private val quellen = mutableListOf<EventSource>()

    /** Wird bei jeder neuen eigenen Position aufgerufen (für „Mein Tag“). */
    var beiEigenerPosition: ((Position) -> Unit)? = null

    fun starten() {
        if (job != null) return
        job = scope.launch(Dispatchers.Default) {
            if (sitzung.istFake) simulieren() else vomServer()
        }
    }

    fun stoppen() {
        job?.cancel(); job = null
        quellen.forEach { it.cancel() }; quellen.clear()
    }

    private fun neu(p: Position) {
        _positionen.update { it + (p.chip to p) }
        if (p.chip == sitzung.chip) beiEigenerPosition?.invoke(p)
    }

    // --- Test-Codes: Simulation -----------------------------------------------------------

    private suspend fun simulieren() {
        val gruppen = json.decodeFromString<Map<String, Gruppe>>(
            context.assets.open("fake/groups.json").bufferedReader().readText(),
        )
        val g = sitzung.gruppe?.let { gruppen[it] }
        _gruppe.value = g
        val mitglieder = g?.members ?: listOfNotNull(sitzung.chip?.let { Mitglied(it, sitzung.name, "#2f6dff") })
        val start = uhr.jetzt()
        val fahrer = mitglieder.filter { it.fake?.follows == null }
            .associate { it.chip to ChipSimulation(karte, textHash(it.chip), startZeit = start) }
        val folger = mitglieder.filter { it.fake?.follows != null }
            .associate { it.chip to (it.fake!!.follows!! to FolgerSimulation(karte, textHash(it.chip))) }
        val tick = 1.0 * SIM_TEMPO
        fahrer.forEach { (chip, sim) -> neu(sim.position(chip, tick)) }
        while (scope.isActive) {
            delay(1000)
            fahrer.forEach { (chip, sim) -> sim.schritt(tick); neu(sim.position(chip, tick)) }
            folger.forEach { (chip, paar) ->
                val fuehrung = _positionen.value[paar.first] ?: return@forEach
                neu(paar.second.takt(chip, fuehrung, tick))
            }
        }
    }

    // --- Echter Server ----------------------------------------------------------------------

    private fun anfrage(pfad: String) = Request.Builder().url("$SERVER_URL$pfad")
        .header("Authorization", "Bearer ${sitzung.token}")

    private suspend fun vomServer() = withContext(Dispatchers.IO) {
        val g = sitzung.gruppe?.let { id ->
            runCatching {
                http.newCall(anfrage("/groups/$id").build()).execute().use { res ->
                    if (res.isSuccessful) json.decodeFromString<Gruppe>(res.body.string()) else null
                }
            }.getOrNull()
        }
        _gruppe.value = g
        val chips = (g?.members?.map { it.chip } ?: emptyList()) + listOfNotNull(sitzung.chip)
        chips.distinct().forEach(::strom)
    }

    /** SSE kann keinen Header schicken: erst ein Ticket holen (POST /stream-ticket), dann verbinden. */
    private fun strom(chip: String) {
        val ticket = runCatching {
            http.newCall(anfrage("/stream-ticket").post("{}".toRequestBody("application/json".toMediaType())).build())
                .execute().use { res -> json.parseToJsonElement(res.body.string()).jsonObject["ticket"]!!.jsonPrimitive.content }
        }.getOrNull() ?: return
        val req = Request.Builder().url("$SERVER_URL/chips/$chip/stream?ticket=$ticket").build()
        quellen += EventSources.createFactory(http).newEventSource(req, object : EventSourceListener() {
            override fun onEvent(eventSource: EventSource, id: String?, type: String?, data: String) {
                runCatching { json.decodeFromString<Position>(data) }.getOrNull()?.let { neu(it.copy(chip = chip)) }
            }

            override fun onFailure(eventSource: EventSource, t: Throwable?, response: Response?) {
                // Nach 5 s neu verbinden (Ticket gilt 5 min, darum jedes Mal ein neues)
                scope.launch(Dispatchers.IO) { delay(5000); if (job?.isActive == true) strom(chip) }
            }
        })
    }
}

/** Eine Abfahrt in „Mein Tag“ */
@kotlinx.serialization.Serializable
data class Lauf(val nr: Int, val name: String?, val farbe: String, var meter: Double = 0.0, var hoehenmeter: Int = 0, var tiefste: Int = 9999)

@kotlinx.serialization.Serializable
data class TagStand(
    val laeuft: Boolean = false,
    val beendet: Boolean = false,
    val startZeit: Long = 0,
    val jetztZeit: Long = 0,
    val abfahrten: Int = 0,
    val hoehenmeter: Int = 0,
    val pistenMeter: Double = 0.0,
    val liftfahrten: Int = 0,
    val maxHoehe: Int = 0,
    val profil: List<Int> = emptyList(),
    val laeufe: List<Lauf> = emptyList(),
    val gerade: Position? = null,
    /** Namen der gefahrenen Lifte */
    val lifteGenutzt: List<String> = emptyList(),
    /** Hüttenpass: besuchte Hütten */
    val huetten: List<String> = emptyList(),
    /** Pisten-Meter je Farbe (easy, intermediate, advanced …) */
    val farbenMeter: Map<String, Double> = emptyMap(),
    val ersterLift: Long = 0,
    val abzeichen: List<String> = emptyList(),
    val challenges: List<String> = emptyList(),
    /** Ihre Spur [lat, lng], ausgedünnt (für Tagesende und Tagesfilm) */
    val spur: List<List<Double>> = emptyList(),
) {
    val minutenUnterwegs: Long get() = if (startZeit == 0L) 0 else ((jetztZeit - startZeit) / 60_000).coerceAtLeast(0)
}

/**
 * „Mein Tag“: zählt Abfahrten, Höhenmeter, Pisten-km und Liftfahrten aus den eigenen Positionen,
 * sobald Tracking läuft. Vereinfacht gegenüber der Browser-App (dort zusätzlich Abzeichen und Hüttenpass).
 */
class TagZaehler(private val karte: SkiKarte) {
    private val _stand = MutableStateFlow(TagStand())
    val stand: StateFlow<TagStand> = _stand.asStateFlow()
    /** Neu geschafft: "badge:<id>" oder "ch:<id>" */
    val erfolge = kotlinx.coroutines.flow.MutableSharedFlow<String>(extraBufferCapacity = 16)
    private var vorher: Position? = null
    private var lauf: Lauf? = null
    /** Nach einem Neustart fängt die Uhr der Simulation neu an: neue Zeiten schließen an die gespeicherten an. */
    private var korrektur: Long? = 0L

    /** Gespeicherten Tag nach einem Neustart der App wieder aufnehmen */
    fun wiederherstellen(s: TagStand) {
        _stand.value = s
        vorher = null
        lauf = null
        korrektur = null
    }

    fun starten(zeit: Long) {
        _stand.value = TagStand(laeuft = true, startZeit = zeit, jetztZeit = zeit)
        vorher = null; lauf = null; korrektur = 0L
    }

    fun beenden() {
        _stand.update { it.copy(laeuft = false, beendet = true) }
    }

    fun neu(roh: Position) {
        val s = _stand.value
        if (!s.laeuft) return
        val k = korrektur ?: (s.jetztZeit - roh.time).coerceAtLeast(0).also { korrektur = it }
        val p = if (k == 0L) roh else roh.copy(time = roh.time + k)
        val v = vorher
        vorher = p
        var neu = s.copy(jetztZeit = p.time, gerade = p, maxHoehe = maxOf(s.maxHoehe, p.alt))
        val profil = (s.profil + p.alt).let { if (it.size > 400) it.filterIndexed { i, _ -> i % 2 == 0 } else it }
        neu = neu.copy(profil = profil)
        if (v != null) {
            if (p.kind == "lift" && v.kind != "lift") {
                lauf = null
                neu = neu.copy(liftfahrten = neu.liftfahrten + 1, ersterLift = if (neu.ersterLift == 0L) p.time else neu.ersterLift)
            }
            if (p.kind == "lift") karte.daten.lifts.getOrNull(p.ref ?: -1)?.name?.let { n ->
                if (n !in neu.lifteGenutzt) neu = neu.copy(lifteGenutzt = neu.lifteGenutzt + n)
            }
            if (p.kind == "piste") {
                val d = abstand(v.lat, v.lng, p.lat, p.lng)
                val runter = (v.alt - p.alt).coerceAtLeast(0)
                var l = lauf
                var laeufe = neu.laeufe
                if (l == null) {
                    val kante = karte.edges.firstOrNull { it.kind == "piste" && it.ref == p.ref }
                    l = Lauf(neu.abfahrten + 1, kante?.let(karte::nameVon), karte.pistenFarbe(p.ref))
                    lauf = l
                    laeufe = laeufe + l
                    neu = neu.copy(abfahrten = neu.abfahrten + 1)
                }
                l.meter += d
                l.hoehenmeter += runter
                l.tiefste = minOf(l.tiefste, p.alt)
                val f = karte.pistenFarbe(p.ref)
                neu = neu.copy(farbenMeter = neu.farbenMeter + (f to (neu.farbenMeter[f] ?: 0.0) + d))
                neu = neu.copy(pistenMeter = neu.pistenMeter + d, hoehenmeter = neu.hoehenmeter + runter, laeufe = laeufe.toList())
            }
        }
        // Spur: neuer Punkt ab 15 m Abstand, höchstens ~800 Punkte (dann jeden zweiten weglassen)
        val letzter = neu.spur.lastOrNull()
        if (letzter == null || abstand(letzter[0], letzter[1], p.lat, p.lng) > 15) {
            val s = neu.spur + listOf(listOf(p.lat, p.lng))
            neu = neu.copy(spur = if (s.size > 800) s.filterIndexed { i, _ -> i % 2 == 0 || i == s.lastIndex } else s)
        }
        // Hüttenpass: wer nah an einer Hütte vorbeikommt oder dort steht, bekommt den Stempel
        karte.daten.huts.forEach { h ->
            if (h.name !in neu.huetten && abstand(h.pos[0], h.pos[1], p.lat, p.lng) < 40) neu = neu.copy(huetten = neu.huetten + h.name)
        }
        val (geprueft, abz, ch) = neu.erlebnissePruefen()
        _stand.value = geprueft
        abz.forEach { erfolge.tryEmit("badge:$it") }
        ch.forEach { erfolge.tryEmit("ch:$it") }
    }
}
