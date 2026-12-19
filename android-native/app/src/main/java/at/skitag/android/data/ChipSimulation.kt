package at.skitag.android.data

/**
 * Simulierter Chip, fährt wie ein echter Gast durchs Skigebiet.
 * Nachbau von simulateChip() aus js/services/fake-chip.js, aber ohne eigenen Timer:
 * Wer die Simulation benutzt, ruft schritt(sekunden) auf und holt sich danach position().
 * Fällt weg, sobald echte Chips senden.
 */
class ChipSimulation(
    private val karte: SkiKarte,
    seed: Int,
    start: Int? = null,
    startZeit: Long,
) {
    private val zufall = Mulberry(seed)
    private var knoten: Int = start ?: karte.daten.core[(zufall() * karte.daten.core.size).toInt()]
    private var warteschlange = ArrayDeque<Int>()
    private var kante: Kante? = null
    private var entlang = 0.0
    private var kantenTempo = 0.0
    private var warten = 0.0
    private var zeit = startZeit
    private val zeit0 = startZeit
    private val akku0 = 70 + (zufall() * 30).toInt()
    private var letzte: List<Double>? = null
    private var ziel: Int? = null

    /** „Fahr jetzt dorthin“ (null = wieder frei fahren) */
    fun fahreZu(zielKnoten: Int?) {
        ziel = zielKnoten
        warteschlange.clear()
        if (warten > 0 && kante?.kind != "lift") warten = 0.0
    }

    private fun gleichesGebiet(n: Int) = karte.daten.nodeArea[n] == karte.daten.nodeArea[knoten]

    private fun naechsterWeg(): List<Int> {
        ziel?.let { z -> return if (knoten == z) emptyList() else karte.wegFinden(knoten, z) ?: emptyList() }
        // Mal ein Lift oben, mal irgendwo, wie ein echter Tag
        val lifte = karte.edges.filter { it.kind == "lift" && it.b in karte.coreSet && it.len > 400 && gleichesGebiet(it.b) }
        val kern = karte.daten.core.filter(::gleichesGebiet)
        repeat(12) {
            val zielKnoten = if (zufall() < 0.6 && lifte.isNotEmpty()) lifte[(zufall() * lifte.size).toInt()].b
            else kern[(zufall() * kern.size).toInt()]
            val weg = karte.wegFinden(knoten, zielKnoten)
            if (weg != null && weg.size > 2) return weg
        }
        return emptyList()
    }

    fun schritt(sekunden: Double) {
        zeit += (sekunden * 1000).toLong()
        var rest = sekunden
        while (rest > 0) {
            if (warten > 0) {
                val w = minOf(warten, rest)
                warten -= w; rest -= w
                continue
            }
            val k = kante
            if (k == null) {
                if (warteschlange.isEmpty()) warteschlange = ArrayDeque(naechsterWeg())
                if (warteschlange.isEmpty()) return
                val neu = karte.edges[warteschlange.removeFirst()]
                kante = neu
                entlang = 0.0
                val t = karte.kantenZeit(neu)
                if (neu.kind == "lift") {
                    warten = 30 + zufall() * 120
                    kantenTempo = neu.len / (t - 120).coerceAtLeast(1.0)
                } else {
                    // Jeder fährt etwas anders schnell
                    kantenTempo = (neu.len / t) * (0.8 + zufall() * 0.9)
                }
                continue
            }
            val bewegen = minOf(rest, (k.len - entlang) / kantenTempo)
            entlang += bewegen * kantenTempo
            rest -= bewegen
            if (entlang >= k.len - 0.01) {
                knoten = k.b
                kante = null
            }
        }
    }

    /** Aktuelle Position. tick = wie viele Sekunden seit dem letzten Aufruf vergangen sind (für das Tempo). */
    fun position(chip: String, tick: Double): Position {
        val k = kante
        val pos = if (k != null) punktEntlang(k.coords, entlang) else karte.nodes[knoten]
        val ele = karte.daten.ele
        val hoehe = if (k != null) ele[k.a] + (ele[k.b] - ele[k.a]) * minOf(1.0, entlang / maxOf(1.0, k.len)) else ele[knoten].toDouble()
        val tempo = letzte?.let { abstand(it, pos) / tick } ?: 0.0
        letzte = pos
        val akku = maxOf(5, (akku0 - (zeit - zeit0) / (1000 * 60 * 12)).toInt())
        return Position(
            chip = chip, lat = pos[0], lng = pos[1], alt = hoehe.toInt(),
            speed = if (warten > 0) 0.0 else tempo,
            kind = k?.kind ?: "walk", ref = k?.ref, battery = akku, time = zeit,
        )
    }
}

/**
 * Fake-Kind, das jemandem hinterherfährt. Im Kreis: mitfahren → reißt aus → kommt zurück.
 * Nachbau von simulateFollower() aus fake-chip.js, damit sich „Außer Reichweite“ ausprobieren lässt.
 */
class FolgerSimulation(private val karte: SkiKarte, private val seed: Int) {
    private var phase = "mit"
    private var takte = 0
    private var vorher: Position? = null
    private var meine: Position? = null
    private var frei: ChipSimulation? = null

    fun takt(chip: String, fuehrung: Position, sekunden: Double): Position {
        takte++
        if (phase == "mit") {
            val p = vorher ?: fuehrung
            vorher = fuehrung
            // ~25 m versetzt, sonst liegt das Kind genau auf der Person
            val pos = p.copy(chip = chip, lat = p.lat + 0.00018, lng = p.lng - 0.00018, time = fuehrung.time, battery = 82)
            meine = pos
            if (takte >= MITFAHREN) {
                phase = "weg"; takte = 0
                frei = ChipSimulation(karte, seed + (fuehrung.time / 1000).toInt(), karte.naechsterKnoten(pos.lat, pos.lng), fuehrung.time)
            }
            return pos
        }
        val sim = frei!!
        sim.schritt(sekunden)
        val pos = sim.position(chip, sekunden).copy(battery = 82)
        meine = pos
        val d = abstand(fuehrung.lat, fuehrung.lng, pos.lat, pos.lng)
        if (phase == "weg" && takte >= WEG) { phase = "zurueck"; takte = 0 }
        if (phase == "zurueck" && takte % 10 == 1) sim.fahreZu(karte.naechsterKnoten(fuehrung.lat, fuehrung.lng))
        if (phase == "zurueck" && (d < EINGEHOLT_M || takte > 90)) {
            frei = null; phase = "mit"; takte = 0; vorher = null
        }
        return pos
    }

    companion object {
        private const val MITFAHREN = 40
        private const val WEG = 45
        private const val EINGEHOLT_M = 80
    }
}

/** Kleiner Zufallsgenerator mit Startwert (mulberry32), gleicher Seed = gleicher Tag wie im Browser. */
class Mulberry(seed: Int) {
    private var a = seed
    operator fun invoke(): Double {
        a += 0x6d2b79f5
        var t = (a xor (a ushr 15)) * (1 or a)
        t = (t + ((t xor (t ushr 7)) * (61 or t))) xor t
        return ((t xor (t ushr 14)).toLong() and 0xffffffffL).toDouble() / 4294967296.0
    }
}

/** Gleiche Zahl aus einem Text wie hash() in der Browser-App (für Seeds). */
fun textHash(s: String): Int {
    var h = 7
    for (c in s) h = (h * 31 + c.code)
    return h
}
