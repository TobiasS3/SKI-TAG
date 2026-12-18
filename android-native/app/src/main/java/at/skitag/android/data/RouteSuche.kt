package at.skitag.android.data

// Wegsuche für Gäste (wie js/services/slopes.js): schnellste Route über Pisten und Lifte,
// mit Einstellung (schwarze meiden / bevorzugen / nur blaue). Gesperrte Lifte werden umgangen.
// Dazu der Suchindex: Hütten, Lifte, Pisten.

enum class RoutenArt { SCHNELL, OHNE_SCHWARZ, SCHWARZ, NUR_BLAU }

private val SCHWARZ = setOf("advanced", "expert", "freeride")

/** Ein Schritt der Wegbeschreibung: „Hahnenkammbahn hoch“, „21 Streif runter“ */
data class RoutenSchritt(
    val kind: String, val name: String, val nummer: String?, val farbe: String,
    val meter: Double, val sekunden: Double, val punkte: List<List<Double>>,
)

data class Route(
    val schritte: List<RoutenSchritt>, val sekunden: Double, val meter: Double, val hoch: Int, val runter: Int,
) {
    val lifte get() = schritte.count { it.kind == "lift" }
    val pisten get() = schritte.count { it.kind == "piste" }
    val schwarze get() = schritte.count { it.kind == "piste" && it.farbe in SCHWARZ }
    val punkte get() = schritte.flatMap { it.punkte }
}

/** Ergebnis: Route, nicht erreichbar mit dieser Einstellung, oder anderes Teilgebiet (nur Skibus) */
sealed interface RoutenErgebnis {
    data class Ok(val route: Route) : RoutenErgebnis
    data object Keine : RoutenErgebnis
    data class AnderesGebiet(val gebiet: String?) : RoutenErgebnis
}

/** Suchtreffer */
data class Ziel(
    val typ: String, val name: String, val unter: String?, val lat: Double, val lng: Double, val knoten: Int,
    val farbe: String? = null, val nummer: String? = null, val hoehe: Int? = null,
)

private const val KURZ = 150.0 // kürzere Pistenstücke sind nur Verbindungen

fun SkiKarte.route(lat: Double, lng: Double, ziel: Int, art: RoutenArt, gesperrt: Set<Int> = emptySet()): RoutenErgebnis {
    val d = daten
    var nach = ziel
    if (nach !in coreSet) nach = naechsterKnoten(nodes[nach][0], nodes[nach][1], d.nodeArea.getOrNull(nach))
    val gebiet = d.nodeArea.getOrNull(nach)
    val start = naechsterKnoten(lat, lng, gebiet)
    if (d.nodeArea.getOrNull(naechsterKnoten(lat, lng)) != gebiet) {
        return RoutenErgebnis.AnderesGebiet(gebiet?.let { d.areas.getOrNull(it) })
    }
    val weg = wegMitArt(start, nach, art, gesperrt) ?: return RoutenErgebnis.Keine
    return RoutenErgebnis.Ok(zusammenfassen(weg))
}

/** Dijkstra mit Kosten je nach Einstellung */
private fun SkiKarte.wegMitArt(von: Int, nach: Int, art: RoutenArt, gesperrt: Set<Int>): List<Int>? {
    val n = nodes.size
    val kosten = DoubleArray(n) { Double.MAX_VALUE }
    val vorher = IntArray(n) { -1 }
    val fertig = BooleanArray(n)
    val aus = Array(n) { ArrayList<Int>(3) }
    edges.forEachIndexed { i, e -> aus[e.a].add(i) }
    kosten[von] = 0.0
    while (true) {
        var u = -1
        for (i in 0 until n) if (!fertig[i] && kosten[i] < Double.MAX_VALUE && (u < 0 || kosten[i] < kosten[u])) u = i
        if (u < 0 || u == nach) break
        fertig[u] = true
        for (ei in aus[u]) {
            val e = edges[ei]
            val c = kantenKosten(e, art, gesperrt)
            if (c == Double.MAX_VALUE) continue
            if (kosten[u] + c < kosten[e.b]) { kosten[e.b] = kosten[u] + c; vorher[e.b] = ei }
        }
    }
    if (von != nach && vorher[nach] < 0) return null
    val weg = ArrayDeque<Int>()
    var v = nach
    while (v != von) { weg.addFirst(vorher[v]); v = edges[vorher[v]].a }
    return weg.toList()
}

private fun SkiKarte.kantenKosten(e: Kante, art: RoutenArt, gesperrt: Set<Int>): Double {
    val t = kantenZeit(e)
    if (e.kind == "lift" && e.ref in gesperrt) return Double.MAX_VALUE
    if (e.kind != "piste") return t
    val farbe = pistenFarbe(e.ref)
    return when (art) {
        RoutenArt.OHNE_SCHWARZ -> if (farbe in SCHWARZ) Double.MAX_VALUE else t
        RoutenArt.NUR_BLAU -> if (farbe != "easy") Double.MAX_VALUE else t
        RoutenArt.SCHWARZ -> if (farbe in SCHWARZ) t * 0.35 else t * 1.4
        RoutenArt.SCHNELL -> t
    }
}

/** Kanten → Schritte; gleiche Piste/gleicher Lift hintereinander = ein Schritt, kurze Stücke werden zusammengelegt */
private fun SkiKarte.zusammenfassen(weg: List<Int>): Route {
    val d = daten
    val schritte = ArrayList<RoutenSchritt>()
    var zeit = 0.0; var meter = 0.0; var hoch = 0; var runter = 0
    var letzterSchluessel: String? = null
    for (ei in weg) {
        val e = edges[ei]
        val t = kantenZeit(e)
        zeit += t; meter += e.len
        val dh = d.ele[e.b] - d.ele[e.a]
        if (dh > 0) hoch += dh else runter -= dh
        if (e.kind == "walk") {
            schritte.lastOrNull()?.let { schritte[schritte.size - 1] = it.copy(punkte = it.punkte + e.coords) }
            continue
        }
        val piste = if (e.kind == "piste") d.pistes.getOrNull(e.ref ?: -1) else null
        val schluessel = if (e.kind == "piste") "p:" + (piste?.name ?: piste?.ref ?: piste?.diff) else "l:${e.ref}"
        val letzter = schritte.lastOrNull()
        if (letzter != null && schluessel == letzterSchluessel) {
            schritte[schritte.size - 1] = letzter.copy(
                meter = letzter.meter + e.len, sekunden = letzter.sekunden + t, punkte = letzter.punkte + e.coords,
                nummer = letzter.nummer ?: piste?.ref,
            )
        } else {
            val name = if (e.kind == "lift") d.lifts.getOrNull(e.ref ?: -1)?.name ?: "Lift"
            else piste?.name ?: piste?.ref?.let { "Piste $it" } ?: "Piste"
            schritte += RoutenSchritt(e.kind, name, piste?.ref ?: if (e.kind == "lift") d.lifts.getOrNull(e.ref ?: -1)?.code else null,
                if (e.kind == "piste") pistenFarbe(e.ref) else "lift", e.len, t, e.coords)
        }
        letzterSchluessel = schluessel
    }
    // Kurze Pistenstücke in die Nachbarpiste schieben
    var i = 0
    while (i < schritte.size) {
        val s = schritte[i]
        if (s.kind == "piste" && s.meter < KURZ) {
            val nachher = schritte.getOrNull(i + 1)?.takeIf { it.kind == "piste" }
            val vorher = schritte.getOrNull(i - 1)?.takeIf { it.kind == "piste" }
            if (nachher != null) { schritte[i + 1] = nachher.copy(meter = nachher.meter + s.meter, sekunden = nachher.sekunden + s.sekunden, punkte = s.punkte + nachher.punkte); schritte.removeAt(i); continue }
            if (vorher != null) { schritte[i - 1] = vorher.copy(meter = vorher.meter + s.meter, sekunden = vorher.sekunden + s.sekunden, punkte = vorher.punkte + s.punkte); schritte.removeAt(i); continue }
        }
        i++
    }
    i = 1
    while (i < schritte.size) {
        val a = schritte[i - 1]; val b = schritte[i]
        if (a.kind == b.kind && a.name == b.name) { schritte[i - 1] = a.copy(meter = a.meter + b.meter, sekunden = a.sekunden + b.sekunden, punkte = a.punkte + b.punkte); schritte.removeAt(i) } else i++
    }
    return Route(schritte, zeit, meter, hoch, runter)
}

/** Alles, was man suchen kann (wie searchIndex in slopes.js): Hütten, Lifte, Pisten */
fun SkiKarte.suchIndex(): List<Ziel> {
    val d = daten
    val liste = ArrayList<Ziel>()
    d.huts.forEach { h ->
        val k = naechsterKnoten(h.pos[0], h.pos[1])
        liste += Ziel("hut", h.name, h.kind, h.pos[0], h.pos[1], k, hoehe = h.ele)
    }
    val lifte = HashSet<Int>()
    edges.forEach { e ->
        if (e.kind != "lift" || !lifte.add(e.ref ?: -1)) return@forEach
        val l = d.lifts.getOrNull(e.ref ?: -1) ?: return@forEach
        val unten = if (d.ele[e.a] <= d.ele[e.b]) e.a else e.b
        liste += Ziel("lift", l.name, l.typeName, nodes[unten][0], nodes[unten][1], unten, nummer = l.code, hoehe = d.ele[unten])
    }
    // Pisten: Ziel ist der Start ganz oben
    val pisten = LinkedHashMap<String, Triple<Kante, Int, Int>>() // Schlüssel → (Kante, höchster Knoten, Höhe)
    edges.forEach { e ->
        if (e.kind != "piste") return@forEach
        val p = d.pistes.getOrNull(e.ref ?: -1) ?: return@forEach
        if (p.name == null && p.ref == null) return@forEach
        val key = p.name ?: p.ref!!
        val oben = if (d.ele[e.a] >= d.ele[e.b]) e.a else e.b
        val alt = pisten[key]
        if (alt == null || d.ele[oben] > alt.third) pisten[key] = Triple(e, oben, d.ele[oben])
    }
    pisten.forEach { (_, v) ->
        val (e, oben, h) = v
        val p = d.pistes[e.ref!!]
        val knoten = if (oben in coreSet) oben else naechsterKnoten(nodes[oben][0], nodes[oben][1], d.nodeArea.getOrNull(oben))
        liste += Ziel("piste", p.name ?: "Piste ${p.ref}", null, nodes[oben][0], nodes[oben][1], knoten, farbe = pistenFarbe(e.ref), nummer = p.ref, hoehe = h)
    }
    return liste
}
