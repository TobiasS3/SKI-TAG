package at.skitag.android.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** Ein JSON-Leser für alles: unbekannte Felder ignorieren, damit neue Server-Felder nichts kaputt machen. */
val json = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    coerceInputValues = true
}

/** Rollen wie beim Server (POST /login). Die Browser-App nennt den Lehrer in den Fake-Daten „school“. */
enum class Rolle { GUEST, STAFF, TEACHER, OFFICE, PRIVATE;

    companion object {
        fun aus(text: String): Rolle? = when (text) {
            "guest" -> GUEST
            "staff" -> STAFF
            "school", "teacher" -> TEACHER
            "office" -> OFFICE
            "private" -> PRIVATE
            else -> null
        }
    }
}

/** Eine Anmeldung, wie sie in der App gespeichert wird. Gilt bis Mitternacht. */
@Serializable
data class Sitzung(
    val rolle: String,
    val name: String,
    val code: String,
    val chip: String? = null,
    val gruppe: String? = null,
    val schule: String? = null,
    val mietstelle: String? = null,
    /** Nur beim echten Server */
    val token: String? = null,
    /** Millisekunden, ab wann die Sitzung abgelaufen ist (Mitternacht) */
    val gueltigBis: Long,
    /** Bergbahn: eigene Mitarbeiter-ID (staff.json), bestimmt, welche Alarme an einen selbst gehen */
    val mitarbeiter: String? = null,
) {
    val rolleEnum: Rolle get() = Rolle.aus(rolle) ?: Rolle.GUEST
    val istFake: Boolean get() = token == null
}

// --- data/fake ------------------------------------------------------------------------

@Serializable
data class CodeEintrag(
    val code: String,
    val role: String,
    val name: String,
    val chip: String? = null,
    val group: String? = null,
    val staff: String? = null,
    val school: String? = null,
    val rental: String? = null,
)

@Serializable
data class Gruppe(val name: String, val members: List<Mitglied>)

@Serializable
data class Mitglied(
    val chip: String,
    val name: String,
    val color: String,
    val kid: Boolean = false,
    val fake: FakeInfo? = null,
)

@Serializable
data class FakeInfo(val follows: String? = null)

// --- data/skimap/kitzski.json ----------------------------------------------------------

@Serializable
data class SkiKartenDatei(
    val nodes: List<List<Double>>,
    val ele: List<Int>,
    val nodeArea: List<Int?>,
    val core: List<Int>,
    val pistes: List<Piste>,
    val lifts: List<Lift>,
    val huts: List<Huette> = emptyList(),
    val areas: List<String> = emptyList(),
    val edges: List<Kante>,
)

@Serializable
data class Piste(val name: String? = null, val ref: String? = null, val diff: String = "easy")

@Serializable
data class Lift(
    val name: String,
    val code: String? = null,
    val type: String = "chair_lift",
    val typeName: String? = null,
    val coords: List<List<Double>> = emptyList(),
)

@Serializable
data class Huette(val name: String, val pos: List<Double>, val kind: String? = null, val ele: Int? = null)

@Serializable
data class Kante(
    val a: Int,
    val b: Int,
    val kind: String,
    val ref: Int? = null,
    val len: Double,
    val coords: List<List<Double>>,
)

/** Eine Position vom Chip (Fake oder Server-Stream), wie in server/API.md: GET /chips/:id/stream */
@Serializable
data class Position(
    val chip: String = "",
    val lat: Double,
    val lng: Double,
    val alt: Int = 0,
    /** m/s */
    val speed: Double = 0.0,
    /** piste, lift oder walk */
    val kind: String = "walk",
    val ref: Int? = null,
    val battery: Int = 100,
    val time: Long = 0,
)
