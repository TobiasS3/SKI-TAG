package at.skitag.android.data

// Abzeichen und Challenges (wie BADGES in views/guest/day-stats.js und CHALLENGES in day-challenges.js).
// Bewusst nie Tempo: belohnt wird, was man am Berg erlebt.

private const val TAL_M = 950 // Talstationen KitzSki: Kitzbühel 762 m, Kirchberg ~850 m, Jochberg ~930 m

class Abzeichen(val id: String, val test: (TagStand) -> Boolean)

val ABZEICHEN = listOf(
    Abzeichen("firstRun") { it.abfahrten >= 1 },
    Abzeichen("early") { it.ersterLift != 0L && java.time.Instant.ofEpochMilli(it.ersterLift).atZone(java.time.ZoneId.systemDefault()).hour < 9 },
    Abzeichen("black") { d -> d.laeufe.any { it.farbe in setOf("advanced", "expert") } },
    Abzeichen("streif") { d -> d.laeufe.any { it.name?.contains("Streif", ignoreCase = true) == true } },
    Abzeichen("valleyRun") { d -> d.laeufe.any { it.tiefste <= TAL_M && it.hoehenmeter >= 400 } },
    Abzeichen("longRun") { d -> d.laeufe.any { it.hoehenmeter >= 800 } },
    Abzeichen("gondola3s") { d -> d.lifteGenutzt.any { it.contains("3S") } },
    Abzeichen("summit") { it.maxHoehe >= 1900 },
    Abzeichen("runs10") { it.abfahrten >= 10 },
    Abzeichen("vert1000") { it.hoehenmeter >= 1000 },
    Abzeichen("km20") { it.pistenMeter >= 20_000 },
)

class Challenge(val id: String, val ziel: Int, val einheit: String? = null, val einzeln: Boolean = false, val wert: (TagStand) -> Int)

val CHALLENGES = listOf(
    Challenge("runs5", 5) { it.abfahrten },
    Challenge("vert2000", 2000, "m") { it.hoehenmeter },
    Challenge("colors", 3) { d -> listOf("easy", "intermediate", "advanced").count { (d.farbenMeter[it] ?: 0.0) > 50 } },
    Challenge("lifts5", 5) { it.lifteGenutzt.size },
    Challenge("huts3", 3) { it.huetten.size },
    Challenge("high", 1, einzeln = true) { if (it.maxHoehe >= 1900) 1 else 0 },
    Challenge("valley", 1, einzeln = true) { d -> if (d.laeufe.any { it.tiefste <= TAL_M && it.hoehenmeter >= 400 }) 1 else 0 },
)

/** Bekannte Höhen: so fühlen sich Höhenmeter nach etwas an */
val WAHRZEICHEN = listOf("Stephansdom" to 136, "Eiffelturm" to 330, "Burj Khalifa" to 828, "Großglockner" to 3798, "Mont Blanc" to 4806, "Mount Everest" to 8849)

/** Neu Geschafftes eintragen; gibt (neue Abzeichen, neue Challenges) zurück */
fun TagStand.erlebnissePruefen(): Triple<TagStand, List<String>, List<String>> {
    val abz = ABZEICHEN.filter { it.id !in abzeichen && it.test(this) }.map { it.id }
    val ch = CHALLENGES.filter { it.id !in challenges && it.wert(this) >= it.ziel }.map { it.id }
    if (abz.isEmpty() && ch.isEmpty()) return Triple(this, abz, ch)
    return Triple(copy(abzeichen = abzeichen + abz, challenges = challenges + ch), abz, ch)
}
