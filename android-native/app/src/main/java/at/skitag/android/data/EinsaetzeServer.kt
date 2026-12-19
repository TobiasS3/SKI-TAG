package at.skitag.android.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.decodeFromJsonElement

// Einsätze vom Server (GET /alarms/stream, siehe server/API.md „Bergbahn“) in das Format der App bringen.

@Serializable
private data class ServerLog(val at: Long, val key: String, val vars: Map<String, JsonElement> = emptyMap())

@Serializable
private data class ServerAlarm(
    val id: String, val type: String = "sos", val source: String = "chip", val chip: String = "",
    val pos: List<Double> = listOf(0.0, 0.0), val at: Long, val status: String, val staff: String? = null,
    val offered: List<String> = emptyList(), val offeredAt: Long? = null, val acceptedAt: Long? = null,
    val onsiteAt: Long? = null, val doneAt: Long? = null, val eta: Double? = null, val outcome: String? = null,
    val log: List<ServerLog> = emptyList(), val name: String? = null, val by: String? = null, val battery: Int? = null,
)

@Serializable
private data class ServerHelfer(val pos: List<Double> = emptyList(), val f: Double = 0.0, val alarm: String? = null)

@Serializable
private data class ServerOps(
    val alarms: List<ServerAlarm> = emptyList(),
    val staffState: Map<String, String> = emptyMap(),
    val staffPos: Map<String, ServerHelfer> = emptyMap(),
)

/** Ein Stand vom Server: Einsätze (wie OpsStand) und wo die Helfer sind */
data class ServerOpsStand(val stand: OpsStand, val helfer: Map<String, HelferOrt>)

fun opsVomServer(text: String): ServerOpsStand? = runCatching {
    val o = json.decodeFromString<ServerOps>(text)
    val alarme = o.alarms.map { it.alsEinsatz() }
    val helfer = o.staffPos.mapValues { (_, h) -> HelferOrt(h.pos.getOrElse(0) { 0.0 }, h.pos.getOrElse(1) { 0.0 }, h.f, h.alarm) }
    ServerOpsStand(OpsStand(alarme = alarme, pause = o.staffState.filterValues { it == "break" }.keys), helfer)
}.getOrNull()

/** Einsätze aus einer Liste vom Server (auch bei den Skischulen: GET /schools/:id, Gruppen-Strom) */
fun einsaetzeAus(liste: JsonArray): List<Einsatz> =
    liste.mapNotNull { e -> runCatching { json.decodeFromJsonElement<ServerAlarm>(e).alsEinsatz() }.getOrNull() }

private fun Map<String, JsonElement>.text(k: String) = (this[k] as? JsonPrimitive)?.contentOrNull

private fun ServerAlarm.alsEinsatz(): Einsatz { val a = this
    return Einsatz(
            id = a.id, type = a.type, source = a.source, chip = a.chip, lat = a.pos.getOrElse(0) { 0.0 }, lng = a.pos.getOrElse(1) { 0.0 },
            battery = a.battery, at = a.at, status = a.status, staff = a.staff, offered = a.offered, offeredAt = a.offeredAt ?: a.at,
            acceptedAt = a.acceptedAt, onsiteAt = a.onsiteAt, doneAt = a.doneAt, outcome = a.outcome, eta = a.eta,
            log = a.log.map { l -> LogEintrag(l.at, l.key, l.vars.text("name"), l.vars.text("outcome"), l.vars.text("text")) },
            name = a.name, by = a.by,
        )
}
