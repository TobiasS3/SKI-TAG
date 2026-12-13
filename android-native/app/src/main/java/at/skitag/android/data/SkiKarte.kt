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

    /** Nächste Piste oder nächster Lift zu einem Punkt, mit Höhe (wie placeAt in slopes.js) */
    fun ortBei(lat: Double, lng: Double): Ort? {
        var best: Kante? = null
        var bestD = Double.MAX_VALUE
        var bestF = 0.0
        for (e in daten.edges) {
            if (e.kind == "walk") continue
            var i = 0
            while (i < e.coords.size) {
                val c = e.coords[i]
                val d = abstand(lat, lng, c[0], c[1])
                if (d < bestD) { bestD = d; best = e; bestF = if (e.coords.size > 1) i.toDouble() / (e.coords.size - 1) else 0.0 }
                i += 2
            }
        }
        val e = best ?: return null
        val ele = (daten.ele[e.a] + (daten.ele[e.b] - daten.ele[e.a]) * bestF).toInt()
        return Ort(e.kind, kurzName(e), bestD, ele)
    }

    private fun pistenName(p: Piste) = if (p.name != null && p.ref != null) "${p.ref} ${p.name}" else p.name ?: p.ref?.let { "Piste $it" }

    /** „21 Streif Familienabfahrt“ oder „Hahnenkammbahn“ */
    fun kurzName(e: Kante): String? = when (e.kind) {
        "lift" -> daten.lifts.getOrNull(e.ref ?: -1)?.name
        "piste" -> daten.pistes.getOrNull(e.ref ?: -1)?.let(::pistenName)
        else -> null
    }

    /** Ortsname, wenn in 400 m etwas ist (wie placeLabel) */
    fun ortsName(lat: Double, lng: Double): String? = ortBei(lat, lng)?.takeIf { it.abstand <= 400 }?.name

    /** Ort eines Chips: Der Chip meldet selbst Lift oder Piste (kind + ref) */
    fun chipOrt(p: Position): String? = when {
        p.kind == "lift" && p.ref != null -> daten.lifts.getOrNull(p.ref)?.name
        p.kind == "piste" && p.ref != null -> daten.pistes.getOrNull(p.ref)?.let(::pistenName) ?: ortsName(p.lat, p.lng)
        else -> ortsName(p.lat, p.lng)
    }

    /** Eindeutige Lifte (gleicher Name im gleichen Gebiet = ein Eintrag) */
    val liftListe: List<LiftEintrag> by lazy {
        val gesehen = LinkedHashMap<String, LiftEintrag>()
        for (e in daten.edges) {
            if (e.kind != "lift") continue
            val l = daten.lifts.getOrNull(e.ref ?: -1) ?: continue
            val gebiet = daten.nodeArea.getOrNull(e.a) ?: 0
            gesehen.getOrPut("$gebiet:${l.name}") { LiftEintrag(l, gebiet, e.a) }
        }
        gesehen.values.toList()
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

data class Ort(val kind: String, val name: String?, val abstand: Double, val hoehe: Int)

data class LiftEintrag(val lift: Lift, val gebiet: Int, val knoten: Int)
