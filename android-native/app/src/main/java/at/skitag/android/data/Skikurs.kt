package at.skitag.android.data

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import java.io.File
import java.time.LocalDate
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

// Skikurs live mit Fake-Daten (wie watchCourse/runCourses in js/services/fake-ops.js):
// Jeder Lehrer fährt übers Skigebiet, seine Kinder fahren in einer Schlange auf seiner Spur hinterher.
// Ein Kind („drifter“) fällt nach 35 s zurück, bis es angepiepst wird.
// Dazu „Route nachfahren“ (wie fake-routes.js und route-score.js). Fällt weg, sobald echte Chips senden.

private const val KURS_TEMPO = 8.0

/** Eine Gruppe gerade: Lehrer und Kinder */
data class KursLive(val lehrer: Position, val kinder: List<Position>)

data class SpurPunkt(val lat: Double, val lng: Double, val alt: Int, val time: Long)

object FakeSkikurs {
    private class GruppenSim(val sim: ChipSimulation, val chip: String) {
        val verlauf = ArrayList<Position>()
        val abstand = HashMap<String, Double>()
    }

    private val sims = HashMap<String, GruppenSim>()      // "schule/gruppe" → Simulation
    private val spuren = HashMap<String, ArrayList<SpurPunkt>>() // gruppe → Spur des Lehrers (für Routen)
    private val angepiepst = HashMap<String, Long>()
    private var gestartet = 0L
    private val _live = MutableStateFlow<Map<String, KursLive>>(emptyMap())
    /** gruppe → Lehrer und Kinder, jede Sekunde neu */
    val live: StateFlow<Map<String, KursLive>> = _live.asStateFlow()

    /** Vibration am Chip. Fake: Ein Kind, das hinterherhängt, kommt danach zurück. */
    fun anpiepsen(chips: List<String>) {
        val t = System.currentTimeMillis()
        chips.forEach { angepiepst[it] = t }
    }

    fun spur(gruppe: String): List<SpurPunkt> = synchronized(spuren) { spuren[gruppe]?.toList().orEmpty() }

    /** Eine Sekunde weiter. Kinder kommen jedes Mal frisch aus der Schule, ein Gruppenwechsel wirkt sofort. */
    fun takt(karte: SkiKarte, schulId: String, schule: Skischule, startZeit: Long) {
        val jetzt = System.currentTimeMillis()
        if (gestartet == 0L) gestartet = jetzt
        val aus = HashMap<String, KursLive>()
        for ((gid, g) in schule.groups) {
            val chip = g.teacherChip ?: "LEHRER-$gid"
            val gs = sims.getOrPut("$schulId/$gid") {
                val start = g.start.takeIf { it.size >= 2 }?.let { karte.naechsterKnoten(it[0], it[1]) }
                GruppenSim(ChipSimulation(karte, textHash(chip), start, startZeit), chip)
            }
            gs.sim.schritt(KURS_TEMPO)
            val lehrer = gs.sim.position(chip, KURS_TEMPO)
            gs.verlauf.add(lehrer)
            if (gs.verlauf.size > 40) gs.verlauf.removeAt(0)
            synchronized(spuren) {
                val s = spuren.getOrPut(gid) { ArrayList() }
                s.add(SpurPunkt(lehrer.lat, lehrer.lng, lehrer.alt, jetzt))
                if (s.size > 4000) s.subList(0, 1000).clear()
            }
            val kinder = g.kids.filter { it.chip != null }.mapIndexed { i, k -> kindBei(gs, k, i, jetzt) }
            aus[gid] = KursLive(lehrer, kinder)
        }
        _live.value = aus
    }

    private fun kindBei(gs: GruppenSim, kind: Schueler, i: Int, jetzt: Long): Position {
        val chip = kind.chip!!
        val heim = 0.25 + i * 0.12
        var l = gs.abstand[chip] ?: if (kind.movedAt != null && jetzt - kind.movedAt < 3000) 12.0 else heim
        val zurueck = kind.drifter && (jetzt - gestartet) / 1000 > 35 && (angepiepst[chip] ?: 0) <= gestartet + 35_000
        val ziel = if (zurueck) 8.5 else heim
        l += (ziel - l) * (if (ziel > l) 0.06 else 0.12)
        gs.abstand[chip] = l
        val v = gs.verlauf
        val idx = max(0.0, v.size - 1 - l)
        val a = v[floor(idx).toInt()]
        val b = v[min(v.size - 1, floor(idx).toInt() + 1)]
        val f = idx - floor(idx)
        val t = jetzt / 1000.0
        // Jedes Kind hat seinen Platz in der Gruppe und wackelt etwas hin und her
        val winkel = i * 2.4
        return Position(
            chip = chip,
            lat = a.lat + (b.lat - a.lat) * f + sin(winkel) * 0.00022 + sin(t * 0.7 + i * 1.9) * 0.00006,
            lng = a.lng + (b.lng - a.lng) * f + cos(winkel) * 0.0003 + cos(t * 0.6 + i * 2.3) * 0.00008,
            alt = (a.alt + (b.alt - a.alt) * f).roundToInt(),
            speed = a.speed, kind = a.kind, ref = a.ref,
            battery = 60 + abs(textHash(chip)) % 38,
            time = gs.verlauf.last().time,
        )
    }
}

// --- Route nachfahren --------------------------------------------------------------------------

@Serializable
data class Wertung(
    val student: String,
    val name: String,
    val color: String,
    val state: String,          // finished | riding | waiting
    val progress: Double = 0.0,
    val deviation: Double? = null,
    val corridor: Int = 0,
    val seconds: Int = 0,
    val path: List<List<Double>> = emptyList(),
    val place: Int? = null,
)

@Serializable
data class Durchgang(val id: String, val startAt: Long, val endAt: Long? = null, val results: List<Wertung>? = null) {
    val offen: Boolean get() = endAt == null
}

@Serializable
data class SchulRoute(
    val id: String,
    val group: String,
    val name: String,
    val teacher: String = "",
    val status: String,         // recording | ready
    val startAt: Long,
    val endAt: Long? = null,
    val line: List<List<Double>> = emptyList(),
    val length: Int = 0,
    val drop: Int = 0,
    val seconds: Int = 0,
    val runs: List<Durchgang> = emptyList(),
    val archived: Long? = null,
)

object FakeRouten {
    private val _routen = MutableStateFlow<Map<String, SchulRoute>>(emptyMap())
    val routen: StateFlow<Map<String, SchulRoute>> = _routen.asStateFlow()
    private var datei: File? = null

    suspend fun bereit(context: Context) = withContext(Dispatchers.IO) {
        if (datei != null) return@withContext
        val f = File(context.filesDir, "routes-${LocalDate.now()}.json").also { datei = it }
        if (f.exists()) runCatching { _routen.value = json.decodeFromString(f.readText()) }
    }

    private fun speichern(neu: Map<String, SchulRoute>) {
        _routen.value = neu
        runCatching { datei?.writeText(json.encodeToString(neu)) }.onFailure { android.util.Log.w("SkiTag", "Routen nicht gespeichert", it) }
    }

    fun liste(gruppe: String) = _routen.value.values.filter { it.group == gruppe && it.archived == null }.sortedByDescending { it.startAt }

    fun starten(gruppe: String, name: String, lehrer: String): Antwort {
        val alle = _routen.value
        alle.values.firstOrNull { it.group == gruppe && it.status == "recording" && it.archived == null }
            ?.let { return Antwort(false, "Es läuft schon eine Aufnahme („${it.name}“)") }
        val n = alle.values.count { it.group == gruppe } + 1
        val r = SchulRoute(
            id = "RT-" + Integer.toHexString((Math.random() * 0xFFFFFF).toInt()).uppercase().padStart(6, '0'),
            group = gruppe, name = name.ifBlank { "Route $n" }, teacher = lehrer, status = "recording",
            startAt = System.currentTimeMillis(),
        )
        speichern(alle + (r.id to r))
        return Antwort(true, text = r.id)
    }

    /** Bisher aufgenommene Spur (während der Aufnahme) */
    fun bisher(r: SchulRoute) = FakeSkikurs.spur(r.group).filter { it.time >= r.startAt }

    fun beenden(id: String): Antwort {
        val r = _routen.value[id]?.takeIf { it.status == "recording" } ?: return Antwort(false, "Diese Route ist schon aufgenommen")
        val linie = RoutenWertung.linieAus(bisher(r))
        linie.fehler?.let { return Antwort(false, it) }
        speichern(_routen.value + (id to r.copy(
            status = "ready", endAt = System.currentTimeMillis(), line = linie.line, length = linie.length,
            drop = linie.drop, seconds = linie.seconds,
        )))
        return Antwort(true)
    }

    fun laufStarten(id: String, kinder: List<Schueler>): Antwort {
        val r = _routen.value[id]?.takeIf { it.status == "ready" } ?: return Antwort(false, "Die Route ist noch nicht fertig aufgenommen")
        val runs = r.runs.map { if (it.offen) schliessen(r, it, kinder) else it }
        speichern(_routen.value + (id to r.copy(runs = runs + Durchgang("${r.id}-${runs.size + 1}", System.currentTimeMillis()))))
        return Antwort(true)
    }

    fun laufBeenden(id: String, kinder: List<Schueler>): Antwort {
        val r = _routen.value[id] ?: return Antwort(false, "Route nicht gefunden")
        speichern(_routen.value + (id to r.copy(runs = r.runs.map { if (it.offen) schliessen(r, it, kinder) else it })))
        return Antwort(true)
    }

    fun loeschen(id: String) {
        val r = _routen.value[id] ?: return
        speichern(_routen.value + (id to r.copy(archived = System.currentTimeMillis())))
    }

    private fun schliessen(r: SchulRoute, d: Durchgang, kinder: List<Schueler>): Durchgang {
        val ende = System.currentTimeMillis()
        return d.copy(endAt = ende, results = ergebnisse(r, d.copy(endAt = ende), kinder))
    }

    /** Rangliste eines Durchgangs: fertig gespeichert oder live gerechnet */
    fun ergebnisse(r: SchulRoute, d: Durchgang, kinder: List<Schueler>): List<Wertung> {
        d.results?.let { return it }
        val mit = kinder.filter { it.chip != null }
        val bis = d.endAt ?: System.currentTimeMillis()
        return RoutenWertung.rangliste(mit.mapIndexed { i, k -> RoutenWertung.werten(r.line, fahrt(r, d, k, i, mit.size, bis), k) })
    }

    /**
     * Spur eines Fake-Kindes: startet nach und nach, fährt die Linie des Lehrers mit eigenem Fehler.
     * Manche genau, manche weit daneben, eines kürzt ab, das letzte startet spät.
     */
    private fun fahrt(r: SchulRoute, d: Durchgang, kind: Schueler, i: Int, n: Int, bis: Long): List<SpurPunkt> {
        if (r.line.size < 2) return emptyList()
        fun zufall(k: Int) = ((textHash("${kind.student}·${d.id}·$k").toLong() and 0xffffffffL) % 1000) / 1000.0
        val wackeln = listOf(1.2, 2.5, 4.0, 6.0, 9.0, 14.0)[(zufall(1) * 6).toInt()]
        val verzug = 5 + i * 7 + if (i == n - 1 && n > 3) 50 else 0
        val abkuerzen = i == 2 && n > 3
        val sek = max(20.0, (if (r.seconds > 0) r.seconds else 60) * (1.1 + zufall(2) * 0.6))
        val xy = Ebene(r.line[0][0], r.line[0][1])
        val l = r.line.map { xy.hin(it[0], it[1]) }
        val sum = DoubleArray(l.size)
        for (k in 1 until l.size) sum[k] = sum[k - 1] + hypot(l[k][0] - l[k - 1][0], l[k][1] - l[k - 1][1])
        val laenge = sum.last()
        val punkte = ArrayList<SpurPunkt>()
        var t = d.startAt + verzug * 1000L
        while (t <= bis) {
            val f = min(1.0, (t - d.startAt - verzug * 1000.0) / (sek * 1000))
            val s = f * laenge
            var k = 1
            while (k < l.size - 1 && sum[k] < s) k++
            val spanne = (sum[k] - sum[k - 1]).takeIf { it > 0 } ?: 1.0
            val u = min(1.0, (s - sum[k - 1]) / spanne)
            var x = l[k - 1][0] + u * (l[k][0] - l[k - 1][0])
            var y = l[k - 1][1] + u * (l[k][1] - l[k - 1][1])
            val dx = l[k][0] - l[k - 1][0]; val dy = l[k][1] - l[k - 1][1]
            val dl = hypot(dx, dy).takeIf { it > 0 } ?: 1.0
            val seite = wackeln * sin(s / 38 + zufall(3) * 6) + (zufall(4) - 0.5) * wackeln * 0.6
            x += (-dy / dl) * seite
            y += (dx / dl) * seite
            if (abkuerzen) {
                val gx = l[0][0] + f * (l.last()[0] - l[0][0]); val gy = l[0][1] + f * (l.last()[1] - l[0][1])
                x = x * 0.45 + gx * 0.55; y = y * 0.45 + gy * 0.55
            }
            val (lat, lng) = xy.zurueck(x, y)
            punkte.add(SpurPunkt(lat, lng, 0, t))
            if (f >= 1 && punkte.size > 2 && t - punkte[0].time > sek * 1000 + 6000) break
            t += 2000
        }
        return punkte
    }
}

/** Meter rund um einen Bezugspunkt: x nach Osten, y nach Norden */
private class Ebene(val lat0: Double, val lng0: Double) {
    val kx = cos(Math.toRadians(lat0)) * 111320
    val ky = 110540.0
    fun hin(lat: Double, lng: Double) = doubleArrayOf((lng - lng0) * kx, (lat - lat0) * ky)
    fun zurueck(x: Double, y: Double) = (lat0 + y / ky) to (lng0 + x / kx)
}

/**
 * Wertung „Route nachfahren“, dieselbe Rechnung wie am Server (route-score.js):
 * Abweichung = Mittel aus Kind → Lehrer-Linie und Lehrer-Linie (alle 5 m) → Spur des Kindes.
 * Die zweite Richtung bestraft Abkürzungen. „Im Korridor“ = Anteil der Linie mit höchstens 10 m.
 */
object RoutenWertung {
    private const val START_R = 35.0
    private const val END_R = 35.0
    private const val END_ANTEIL = 0.7
    private const val SCHRITT = 5.0
    private const val KORRIDOR = 10.0
    private const val MIN_PUNKTE = 5
    private const val MIN_LAENGE = 50.0
    private const val MAX_LINIE = 600
    private const val MAX_SPUR = 150

    private class Linie(val p: List<DoubleArray>) {
        val sum = DoubleArray(p.size).also { for (i in 1 until p.size) it[i] = it[i - 1] + d(p[i - 1], p[i]) }
        val len = sum.lastOrNull() ?: 0.0
    }

    private fun d(a: DoubleArray, b: DoubleArray) = hypot(a[0] - b[0], a[1] - b[1])

    /** Abstand Punkt → Strecke a-b und Lage auf der Strecke (0…1) */
    private fun strecke(p: DoubleArray, a: DoubleArray, b: DoubleArray): Pair<Double, Double> {
        val dx = b[0] - a[0]; val dy = b[1] - a[1]
        val l2 = dx * dx + dy * dy
        val t = if (l2 > 0) (((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2).coerceIn(0.0, 1.0) else 0.0
        val x = a[0] + t * dx - p[0]; val y = a[1] + t * dy - p[1]
        return sqrt(x * x + y * y) to t
    }

    /** Kleinster Abstand zur Linie und wie weit entlang (m) */
    private fun naechster(p: DoubleArray, l: Linie): Pair<Double, Double> {
        if (l.p.size == 1) return d(p, l.p[0]) to 0.0
        var best = Double.MAX_VALUE; var s = 0.0
        for (i in 1 until l.p.size) {
            val (dd, t) = strecke(p, l.p[i - 1], l.p[i])
            if (dd < best) { best = dd; s = l.sum[i - 1] + t * (l.sum[i] - l.sum[i - 1]) }
        }
        return best to s
    }

    private fun bei(l: Linie, s: Double): DoubleArray {
        var i = 1
        while (i < l.p.size - 1 && l.sum[i] < s) i++
        val a = l.p[i - 1]; val b = l.p.getOrElse(i) { a }
        val spanne = l.sum.getOrElse(i) { 0.0 } - l.sum[i - 1]
        val t = if (spanne > 0) ((s - l.sum[i - 1]) / spanne).coerceIn(0.0, 1.0) else 0.0
        return doubleArrayOf(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]))
    }

    private fun <T> duennen(liste: List<T>, max: Int): List<T> {
        if (liste.size <= max) return liste
        val schritt = (liste.size - 1).toDouble() / (max - 1)
        return List(max) { liste[(it * schritt).roundToInt()] }
    }

    private fun r1(x: Double) = (x * 10).roundToInt() / 10.0

    fun werten(linie: List<List<Double>>, pts: List<SpurPunkt>, kind: Schueler): Wertung {
        val leer = Wertung(kind.student, kind.name, kind.color, "waiting")
        if (linie.isEmpty() || pts.isEmpty()) return leer
        val xy = Ebene(linie[0][0], linie[0][1])
        val l = Linie(linie.map { xy.hin(it[0], it[1]) })
        val s = pts.map { xy.hin(it.lat, it.lng) }
        val start = l.p.first(); val ende = l.p.last()
        val i0 = s.indexOfFirst { d(it, start) <= START_R }
        if (i0 < 0) return leer
        var i1 = -1; var weit = 0.0
        for (j in i0 until s.size) {
            val (dd, ss) = naechster(s[j], l)
            if (dd <= 60) weit = max(weit, ss)
            if (j > i0 && d(s[j], ende) <= END_R && weit >= END_ANTEIL * l.len) { i1 = j; break }
        }
        while (i1 >= 0 && i1 + 1 < s.size && d(s[i1 + 1], ende) < d(s[i1], ende)) i1++
        val fertig = i1 >= 0
        val teil = s.subList(i0, if (fertig) i1 + 1 else s.size)
        val bis = if (fertig) l.len else weit
        val dev1 = teil.sumOf { naechster(it, l).first } / teil.size
        val p = Linie(teil)
        var sum2 = 0.0; var n2 = 0; var drin = 0
        var ss = 0.0
        while (ss <= bis + 0.01) {
            val dd = naechster(bei(l, ss), p).first
            sum2 += dd; n2++
            if (dd <= KORRIDOR) drin++
            ss += SCHRITT
        }
        val dev2 = if (n2 > 0) sum2 / n2 else dev1
        val t0 = pts[i0].time; val t1 = pts[if (fertig) i1 else pts.size - 1].time
        return Wertung(
            student = kind.student, name = kind.name, color = kind.color,
            state = if (fertig) "finished" else "riding",
            progress = if (l.len > 0) min(1.0, ((if (fertig) 1.0 else weit / l.len) * 100).roundToInt() / 100.0) else 0.0,
            deviation = r1((dev1 + dev2) / 2),
            corridor = if (n2 > 0) (drin * 100.0 / n2).roundToInt() else 0,
            seconds = ((t1 - t0) / 1000).toInt(),
            path = duennen(pts.subList(i0, if (fertig) i1 + 1 else pts.size), MAX_SPUR).map { listOf(it.lat, it.lng) },
        )
    }

    /** Im Ziel nach Abweichung, dann wer noch fährt (weiter vorn zuerst), dann wer wartet */
    fun rangliste(liste: List<Wertung>): List<Wertung> {
        val reihe = mapOf("finished" to 0, "riding" to 1, "waiting" to 2)
        val sortiert = liste.sortedWith(
            compareBy<Wertung> { reihe[it.state] }
                .thenBy { if (it.state == "finished") it.deviation ?: 0.0 else 0.0 }
                .thenByDescending { if (it.state == "riding") it.progress else 0.0 }
                .thenBy { it.name },
        )
        var platz = 0
        return sortiert.map { if (it.state == "finished") it.copy(place = ++platz) else it }
    }

    data class NeueLinie(val line: List<List<Double>> = emptyList(), val length: Int = 0, val drop: Int = 0, val seconds: Int = 0, val fehler: String? = null)

    fun linieAus(punkte: List<SpurPunkt>): NeueLinie {
        if (punkte.size < MIN_PUNKTE) return NeueLinie(fehler = "Zu wenig Punkte vom Lehrer-Chip (${punkte.size}). Mindestens $MIN_PUNKTE, also gut 10 Sekunden fahren.")
        val xy = Ebene(punkte[0].lat, punkte[0].lng)
        val l = Linie(punkte.map { xy.hin(it.lat, it.lng) })
        if (l.len < MIN_LAENGE) return NeueLinie(fehler = "Die Route ist nur ${l.len.roundToInt()} m lang. Mindestens ${MIN_LAENGE.toInt()} m.")
        var runter = 0
        for (i in 1 until punkte.size) { val dd = punkte[i - 1].alt - punkte[i].alt; if (dd > 0) runter += dd }
        return NeueLinie(
            line = duennen(punkte, MAX_LINIE).map { listOf(it.lat, it.lng, it.alt.toDouble()) },
            length = l.len.roundToInt(), drop = runter,
            seconds = ((punkte.last().time - punkte.first().time) / 1000).toInt(),
        )
    }
}
