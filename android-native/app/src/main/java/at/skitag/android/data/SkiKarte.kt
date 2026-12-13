package at.skitag.android.data

import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

/** Abstand zweier Punkte in Metern (Haversine), wie js/map/geo.js. */
fun abstand(lat1: Double, lng1: Double, lat2: Double, lng2: Double): Double {
    val r = 6_371_000.0
    val dLat = Math.toRadians(lat2 - lat1)
    val dLng = Math.toRadians(lng2 - lng1)
    val a = sin(dLat / 2) * sin(dLat / 2) +
        cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) * sin(dLng / 2) * sin(dLng / 2)
    return 2 * r * atan2(sqrt(a), sqrt(1 - a))
}

fun abstand(a: List<Double>, b: List<Double>) = abstand(a[0], a[1], b[0], b[1])

/** Punkt nach m Metern entlang einer Linie. */
fun punktEntlang(linie: List<List<Double>>, meter: Double): List<Double> {
    var rest = meter
    for (i in 0 until linie.size - 1) {
        val d = abstand(linie[i], linie[i + 1])
        if (rest <= d && d > 0) {
            val t = rest / d
            return listOf(
                linie[i][0] + (linie[i + 1][0] - linie[i][0]) * t,
                linie[i][1] + (linie[i + 1][1] - linie[i][1]) * t,
            )
        }
        rest -= d
    }
    return linie.last()
}

/** Text wie „350 m“ oder „1,2 km“ */
fun meterText(m: Double): String =
    if (m < 1000) "${(m / 10).toInt() * 10} m" else String.format(java.util.Locale.GERMAN, "%.1f km", m / 1000)

/**
 * Das Skigebiet als Netz aus Knoten und Kanten (Pisten, Lifte, Fußwege).
 * Nachgebaut aus js/services/slopes.js, nur was die Simulation und die Karte brauchen.
 */
class SkiKarte(val daten: SkiKartenDatei) {
    val nodes get() = daten.nodes
    val edges get() = daten.edges
    val coreSet = daten.core.toHashSet()
    private val aus: List<List<Int>> = List(daten.nodes.size) { mutableListOf<Int>() }.also { liste ->
        daten.edges.forEachIndexed { i, e -> (liste[e.a] as MutableList).add(i) }
    }

    /** Skirouten wie auf dem KitzSki-Plan als „freeride“ (orange). In OSM stehen sie oft als schwarz/rot. */
    fun pistenFarbe(ref: Int?): String {
        val p = ref?.let { daten.pistes.getOrNull(it) } ?: return "easy"
        return if (p.name?.contains("skiroute", ignoreCase = true) == true) "freeride" else p.diff
    }

    /** Sekunden für eine Kante, wie edgeTime() in slopes.js */
    fun kantenZeit(e: Kante): Double = when (e.kind) {
        "lift" -> LIFT_WARTEN + e.len / (LIFT_TEMPO[daten.lifts.getOrNull(e.ref ?: -1)?.type] ?: 4.0)
        "walk" -> e.len / GEH_TEMPO
        else -> e.len / (SKI_TEMPO[pistenFarbe(e.ref)] ?: 7.0)
    }

    fun nameVon(e: Kante): String? = when (e.kind) {
        "lift" -> daten.lifts.getOrNull(e.ref ?: -1)?.name
        "piste" -> daten.pistes.getOrNull(e.ref ?: -1)?.let { p -> p.name ?: p.ref?.let { "Piste $it" } }
        else -> null
    }

    fun naechsterKnoten(lat: Double, lng: Double, gebiet: Int? = null): Int {
        var best = daten.core.first()
        var bestD = Double.MAX_VALUE
        for (n in daten.core) {
            if (gebiet != null && daten.nodeArea[n] != gebiet) continue
            val d = abstand(lat, lng, nodes[n][0], nodes[n][1])
            if (d < bestD) { bestD = d; best = n }
        }
        return best
    }

    /** Schnellster Weg von Knoten zu Knoten (Dijkstra ohne Heap, reicht für ~600 Knoten). */
    fun wegFinden(von: Int, nach: Int): List<Int>? {
        val n = nodes.size
        val kosten = DoubleArray(n) { Double.MAX_VALUE }
        val vorher = IntArray(n) { -1 }
        val fertig = BooleanArray(n)
        kosten[von] = 0.0
        while (true) {
            var u = -1
            for (i in 0 until n) if (!fertig[i] && kosten[i] < Double.MAX_VALUE && (u < 0 || kosten[i] < kosten[u])) u = i
            if (u < 0 || u == nach) break
            fertig[u] = true
            for (ei in aus[u]) {
                val e = edges[ei]
                val c = kosten[u] + kantenZeit(e)
                if (c < kosten[e.b]) { kosten[e.b] = c; vorher[e.b] = ei }
            }
        }
        if (von != nach && vorher[nach] < 0) return null
        val weg = ArrayDeque<Int>()
        var v = nach
        while (v != von) { weg.addFirst(vorher[v]); v = edges[vorher[v]].a }
        return weg.toList()
    }

    companion object {
        private val SKI_TEMPO = mapOf("easy" to 6.5, "intermediate" to 8.0, "advanced" to 9.0, "expert" to 9.0, "freeride" to 6.0)
        private val LIFT_TEMPO = mapOf(
            "cable_car" to 8.0, "gondola" to 6.0, "chair_lift" to 5.0, "mixed_lift" to 5.0,
            "t-bar" to 3.0, "j-bar" to 3.0, "platter" to 3.0, "rope_tow" to 2.0, "magic_carpet" to 0.6,
        )
        private const val LIFT_WARTEN = 120.0
        private const val GEH_TEMPO = 1.2
    }
}
