package at.skitag.android.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

// Skischulen vom echten Server (Testgelände) in das Format der App bringen.
// Gleich wie getSchool, getSchoolChips, getLoans, watchCourse in js/services/api.js.

@Serializable
private data class ServerGruppe(
    val name: String = "",
    val level: String = "",
    val teacher: String? = null,
    val teacherChip: String? = null,
    val phone: String? = null,
    val color: String = "#2f6dff",
    val start: List<Double>? = null,
    val radius: Int = 120,
    val pickup: Abholung? = null,
    val plan: JsonElement? = null,
    val students: List<Schueler> = emptyList(),
    val messages: List<Elternnachricht> = emptyList(),
)

@Serializable
private data class ServerBestand(
    val chip: String,
    val status: String = "free",
    val battery: Int? = null,
    val station: String? = null,
)

@Serializable
private data class ServerLeihChip(val chip: String, val back: Long? = null, val student: ServerLeihKind? = null)

@Serializable
private data class ServerLeihKind(val id: String? = null, val name: String? = null)

@Serializable
private data class ServerLeihe(
    val id: String,
    val teacher: String = "",
    val outAt: Long? = null,
    val dueAt: Long? = null,
    val status: String = "open",
    val chips: List<ServerLeihChip> = emptyList(),
)

private val HHMM = DateTimeFormatter.ofPattern("HH:mm")
private fun hhmm(ms: Long?) = ms?.let { Instant.ofEpochMilli(it).atZone(ZoneId.systemDefault()).format(HHMM) } ?: ""

/** Eine Skischule vom Server samt Elternnachrichten je Gruppe */
data class SchuleVomServer(val schule: Skischule, val nachrichten: Map<String, List<Elternnachricht>>, val alarme: List<Einsatz>)

fun schuleVomServer(o: JsonObject, chips: JsonElement?, stationen: JsonElement?, leihen: JsonElement?, meinChip: String?): SchuleVomServer? = runCatching {
    fun f(k: String) = o[k]?.jsonPrimitive?.contentOrNull
    val gruppen = (o["groups"] as? JsonObject).orEmpty().mapValues { (_, e) -> json.decodeFromJsonElement<ServerGruppe>(e) }
    val schulGruppen = gruppen.mapValues { (_, g) ->
        SchulGruppe(
            name = g.name, level = g.level, teacher = g.teacher ?: "–", teacherChip = g.teacherChip, phone = g.phone,
            color = g.color, start = g.start.orEmpty(), radius = g.radius,
            pickup = g.pickup ?: Abholung("16:30", ""),   // Gruppe ohne Abholung: Liftschluss
            plan = g.plan?.let { p -> runCatching { json.decodeFromJsonElement<List<PlanPunkt>>(p) }.getOrNull() }.orEmpty(),
            kids = g.students,
        )
    }
    val bestand = (chips as? JsonArray)?.mapNotNull { e -> runCatching { json.decodeFromJsonElement<ServerBestand>(e) }.getOrNull() }
        ?.map { c -> BestandChip(c.chip, if (c.status == "loaned") "assigned" else c.status, c.battery, c.station) }.orEmpty()
    val stations = (stationen as? JsonArray)?.mapNotNull { e -> runCatching { json.decodeFromJsonElement<Ladestation>(e) }.getOrNull() }.orEmpty()
    val loans = (leihen as? JsonArray)?.mapNotNull { e -> runCatching { json.decodeFromJsonElement<ServerLeihe>(e) }.getOrNull() }
        ?.map { l ->
            Ausleihe(
                id = l.id, teacher = l.teacher, since = hhmm(l.outAt), returnBy = hhmm(l.dueAt), status = l.status,
                chips = l.chips.map { c -> LeihChip(c.chip, role = if (c.chip == meinChip) "teacher" else null, returned = c.back?.let(::hhmm), name = c.student?.name) },
            )
        }.orEmpty()
    val schule = Skischule(
        name = f("name") ?: "", phone = f("phone") ?: "", office = f("office") ?: "", type = f("type") ?: "school",
        groups = schulGruppen, stations = stations, chips = bestand, loans = loans,
    )
    SchuleVomServer(schule, gruppen.mapValues { it.value.messages }, (o["alarms"] as? JsonArray)?.let(::einsaetzeAus).orEmpty())
}.getOrNull()

private fun positionAus(e: JsonElement?): Position? {
    val o = e as? JsonObject ?: return null
    if (o["lat"]?.jsonPrimitive?.doubleOrNull == null) return null   // Chip noch ohne Empfang
    return runCatching { json.decodeFromJsonElement<Position>(o) }.getOrNull()
}

/** Eine Gruppe live (Strom /schools/groups/:gid/stream). Ohne Lehrer-Position gibt es nichts zu zeigen. */
fun kursLiveAus(e: JsonElement?): KursLive? {
    val o = e as? JsonObject ?: return null
    val lehrer = positionAus(o["teacher"]) ?: return null
    val kinder = (o["kids"] ?: o["students"])?.let { runCatching { it.jsonArray }.getOrNull() }.orEmpty().mapNotNull(::positionAus)
    return KursLive(lehrer, kinder)
}

/** Ein Stand aus einem Strom: Gruppe (Lehrer) oder ganze Schule (Büro), dazu offene Einsätze */
data class SchulLive(val gruppen: Map<String, KursLive>, val alarme: List<Einsatz>?)

fun schulLiveAus(text: String, gruppe: String?): SchulLive? = runCatching {
    val o = json.parseToJsonElement(text) as JsonObject
    val alarme = (o["alarms"] as? JsonArray)?.let(::einsaetzeAus)
    val gruppen = if (gruppe != null) listOfNotNull(kursLiveAus(o)?.let { gruppe to it }).toMap()
    else (o["groups"] as? JsonObject).orEmpty().mapNotNull { (id, g) -> kursLiveAus(g)?.let { id to it } }.toMap()
    SchulLive(gruppen, alarme)
}.getOrNull()

/** Route vom Server, dazu während der Aufnahme die bisherige Lehrer-Spur */
fun routeAus(e: JsonElement?): Pair<SchulRoute, List<Pair<Double, Double>>>? = runCatching {
    val o = e as JsonObject
    val r = json.decodeFromJsonElement<SchulRoute>(o)
    val bisher = (o["sofar"] as? JsonArray)?.mapNotNull { p ->
        val a = p.jsonArray
        val lat = a.getOrNull(0)?.jsonPrimitive?.doubleOrNull
        val lng = a.getOrNull(1)?.jsonPrimitive?.doubleOrNull
        if (lat != null && lng != null) lat to lng else null
    }.orEmpty()
    r to bisher
}.getOrNull()

/** Fehlertext aus einer Server-Antwort ({ error }) */
fun Server.Antwort.fehler(): String? = (json as? JsonObject)?.get("error")?.jsonPrimitive?.contentOrNull
