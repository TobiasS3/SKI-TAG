package at.skitag.android.data

import kotlinx.serialization.Serializable

/** Treffpunkt der Gruppe wie in api.js getMeeting/setMeeting: Hütte oder Lift, Uhrzeit "12:30" oder null */
@Serializable
data class Treffpunkt(
    /** Der Server speichert die Art nicht mit, darum mit Vorgabe */
    val type: String = "hut",
    val name: String,
    val pos: List<Double>,
    val node: Int? = null,
    val sub: String? = null,
    val time: String? = null,
    val by: String? = null,
) {
    val lat: Double get() = pos[0]
    val lng: Double get() = pos[1]
}

/** Antwort auf „Freund dazuholen“ (addFriend in api.js) */
sealed interface FreundErgebnis {
    data class Ok(val mitglied: Mitglied) : FreundErgebnis
    data object Unbekannt : FreundErgebnis
    data object Schon : FreundErgebnis
    data object Offline : FreundErgebnis
}
