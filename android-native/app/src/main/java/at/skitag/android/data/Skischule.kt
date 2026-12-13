package at.skitag.android.data

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import java.io.File
import java.time.LocalDate
import java.time.LocalTime
import java.time.format.DateTimeFormatter

// Fake-Server für Skischulen (wie js/services/fake-school.js): Gruppen, Schüler, Chip-Bestand,
// Ladestationen und die Ausleihe der Privatlehrer. Ein Stand pro Tag im Gerät, damit Büro und
// Lehrer dieselben Gruppen sehen, auch nach einem Neustart. Fällt weg, sobald der echte Server läuft.
//
// Zwei Arten: type "school" (normale Skischule, eigene Chips und Ladestationen, Gruppenwechsel)
// und type "private" (Privatlehrer, leiht Chips am Automaten und gibt sie am Abend zurück).

@Serializable
data class Eltern(val name: String, val phone: String)

@Serializable
data class Schueler(
    val student: String,
    val chip: String? = null,
    val name: String,
    val age: Int? = null,
    val level: String = "",
    val color: String = "#2f6dff",
    val parent: Eltern? = null,
    val note: String? = null,
    /** Fake: fällt nach einer Weile zurück, bis es angepiepst wird */
    val drifter: Boolean = false,
    val movedAt: Long? = null,
)

@Serializable
data class PlanPunkt(val time: String, val kind: String, val text: String)

@Serializable
data class Abholung(val time: String, val place: String)

@Serializable
data class SchulGruppe(
    val name: String,
    val level: String = "",
    val teacher: String,
    val teacherChip: String? = null,
    val phone: String? = null,
    val color: String = "#2f6dff",
    val start: List<Double> = emptyList(),
    val radius: Int = 150,
    val pickup: Abholung = Abholung("15:30", ""),
    val plan: List<PlanPunkt> = emptyList(),
    val kids: List<Schueler> = emptyList(),
)

@Serializable
data class BestandChip(
    val chip: String,
    val status: String = "free",   // assigned | charging | free | lost
    val battery: Int? = null,
    val station: String? = null,
    val note: String? = null,
)

@Serializable
data class Ladestation(val id: String, val name: String, val place: String? = null, val slots: Int)

@Serializable
data class LeihChip(val chip: String, val role: String? = null, val returned: String? = null, val name: String? = null)

@Serializable
data class Ausleihe(
    val id: String,
    val teacher: String = "",
    val since: String,
    val place: String? = null,
    val returnBy: String,
    val status: String = "open",   // open | partly | returned
    val chips: List<LeihChip>,
)

@Serializable
data class Skischule(
    val name: String,
    val phone: String = "",
    val office: String = "",
    val type: String = "school",
    val groups: Map<String, SchulGruppe> = emptyMap(),
    val stations: List<Ladestation> = emptyList(),
    val chips: List<BestandChip> = emptyList(),
    val loans: List<Ausleihe> = emptyList(),
    val returnAt: List<String> = emptyList(),
) {
    val privat: Boolean get() = type == "private"
    val alleSchueler: List<Schueler> get() = groups.values.flatMap { it.kids }
    fun gruppeVon(student: String): String? = groups.entries.firstOrNull { (_, g) -> g.kids.any { it.student == student } }?.key
}

@Serializable
data class Elternnachricht(val at: Long, val text: String, val by: String)

@Serializable
data class SchulStand(
    val schulen: Map<String, Skischule>,
    val nachrichten: Map<String, List<Elternnachricht>> = emptyMap(),
)

/** Ein Chip im Bestand, so wie das Büro ihn sieht (mit Träger) */
data class BestandZeile(
    val chip: String,
    val status: String,
    val battery: Int?,
    val station: String?,
    val note: String?,
    val name: String? = null,
    val teacher: String? = null,
    val group: String? = null,
)

/** Ergebnis einer Änderung: ok oder Fehlertext für den Nutzer */
data class Antwort(val ok: Boolean, val fehler: String? = null, val text: String? = null)

private val UHR = DateTimeFormatter.ofPattern("HH:mm")
private val FARBEN = listOf("#e8457a", "#f2a33a", "#16b46b", "#8a5cf6", "#00a3a3", "#d24f00", "#c03fd1", "#5a7d1a")

object FakeSchule {
    private val sperre = Mutex()
    private val _stand = MutableStateFlow<SchulStand?>(null)
    val stand: StateFlow<SchulStand?> = _stand.asStateFlow()
    private var datei: File? = null

    suspend fun bereit(context: Context): SchulStand = sperre.withLock {
        _stand.value?.let { return it }
        withContext(Dispatchers.IO) {
            val f = File(context.filesDir, "school-${LocalDate.now()}.json").also { datei = it }
            val geladen = if (f.exists()) runCatching { json.decodeFromString<SchulStand>(f.readText()) }.getOrNull() else null
            val s = geladen ?: SchulStand(
                json.decodeFromString(context.assets.open("fake/school.json").bufferedReader().readText()),
            )
            _stand.value = s
            if (geladen == null) f.writeText(json.encodeToString(SchulStand.serializer(), s))
            s
        }
    }

    fun schule(id: String?): Skischule? = id?.let { _stand.value?.schulen?.get(it) }

    private suspend fun aendern(block: (SchulStand) -> Pair<SchulStand, Antwort>): Antwort = sperre.withLock {
        val alt = _stand.value ?: return Antwort(false, "Noch nicht geladen")
        val (neu, antwort) = block(alt)
        if (antwort.ok && neu !== alt) {
            _stand.value = neu
            withContext(Dispatchers.IO) { datei?.writeText(json.encodeToString(SchulStand.serializer(), neu)) }
        }
        antwort
    }

    private fun SchulStand.mit(schulId: String, s: Skischule) = copy(schulen = schulen + (schulId to s))
    private fun Skischule.mitGruppe(id: String, g: SchulGruppe) = copy(groups = groups.mapValues { (k, v) -> if (k == id) g else v })
    private fun Skischule.chipTraeger(chip: String) = alleSchueler.firstOrNull { it.chip == chip }
    private fun Skischule.bestandSetzen(chip: String, status: String, station: String?): Skischule {
        if (chips.isEmpty() && privat) return this
        val da = chips.any { it.chip == chip }
        return copy(chips = if (da) chips.map { if (it.chip == chip) it.copy(status = status, station = station) else it }
        else chips + BestandChip(chip, status, station = station))
    }

    /** Gruppenwechsel (nur normale Skischulen). Der Chip geht mit, er gehört ja der Skischule. */
    suspend fun gruppeWechseln(schulId: String, student: String, nach: String) = aendern { st ->
        val s = st.schulen[schulId] ?: return@aendern st to Antwort(false, "Skischule nicht gefunden")
        if (s.privat) return@aendern st to Antwort(false, "Privatlehrer haben nur eine Gruppe")
        val von = s.gruppeVon(student) ?: return@aendern st to Antwort(false, "Schüler nicht gefunden")
        val ziel = s.groups[nach] ?: return@aendern st to Antwort(false, "Gruppe nicht gefunden")
        if (von == nach) return@aendern st to Antwort(true)
        val kind = s.groups.getValue(von).kids.first { it.student == student }
        val neu = s.groups.mapValues { (id, g) ->
            when (id) {
                von -> g.copy(kids = g.kids.filter { it.student != student })
                nach -> ziel.copy(kids = ziel.kids + kind.copy(movedAt = System.currentTimeMillis()))
                else -> g
            }
        }
        st.mit(schulId, s.copy(groups = neu)) to Antwort(true)
    }

    /** Neuer Schüler (Büro, oder Privatlehrer auf einen geliehenen Chip) */
    suspend fun schuelerNeu(
        schulId: String, gruppe: String, name: String, alter: Int?, koennen: String,
        eltern: Eltern, chip: String?, hinweis: String?,
    ) = aendern { st ->
        val s = st.schulen[schulId] ?: return@aendern st to Antwort(false, "Skischule nicht gefunden")
        val g = s.groups[gruppe] ?: return@aendern st to Antwort(false, "Gruppe nicht gefunden")
        if (name.isBlank()) return@aendern st to Antwort(false, "Bitte einen Vornamen eintragen")
        if (eltern.phone.isBlank()) return@aendern st to Antwort(false, "Bitte eine Telefonnummer eintragen")
        if (chip != null && s.chipTraeger(chip) != null) return@aendern st to Antwort(false, "Chip ist schon vergeben")
        val nr = (listOf(300) + s.alleSchueler.mapNotNull { it.student.drop(2).toIntOrNull() }).max() + 1
        val kind = Schueler(
            student = "S-%04d".format(nr), chip = chip, name = name.trim(), age = alter, level = koennen.trim(),
            color = FARBEN[g.kids.size % FARBEN.size], parent = eltern, note = hinweis?.trim()?.ifBlank { null },
        )
        var neu = s.mitGruppe(gruppe, g.copy(kids = g.kids + kind))
        if (chip != null) neu = neu.bestandSetzen(chip, "assigned", null)
        st.mit(schulId, neu) to Antwort(true, text = kind.name)
    }

    /** Chip tauschen oder abnehmen (chip = null). Der alte Chip geht in die Ladestation. */
    suspend fun chipSetzen(schulId: String, student: String, chip: String?) = aendern { st ->
        val s = st.schulen[schulId] ?: return@aendern st to Antwort(false, "Skischule nicht gefunden")
        val gid = s.gruppeVon(student) ?: return@aendern st to Antwort(false, "Schüler nicht gefunden")
        if (chip != null && s.chipTraeger(chip) != null) return@aendern st to Antwort(false, "Chip ist schon vergeben")
        val g = s.groups.getValue(gid)
        val alt = g.kids.first { it.student == student }.chip
        var neu = s.mitGruppe(gid, g.copy(kids = g.kids.map { if (it.student == student) it.copy(chip = chip) else it }))
        if (alt != null) neu = neu.bestandSetzen(alt, "charging", s.stations.firstOrNull()?.id)
        if (chip != null) neu = neu.bestandSetzen(chip, "assigned", null)
        st.mit(schulId, neu) to Antwort(true)
    }

    /** Bestand: Lehrer- und Schüler-Chips gelten als „am Berg“ */
    fun bestand(s: Skischule): List<BestandZeile> {
        val traeger = linkedMapOf<String, BestandZeile>()
        for ((gid, g) in s.groups) {
            g.teacherChip?.let { traeger[it] = BestandZeile(it, "assigned", null, null, null, teacher = g.teacher, group = gid) }
            for (k in g.kids) k.chip?.let { traeger[it] = BestandZeile(it, "assigned", null, null, null, name = k.name, group = gid) }
        }
        val liste = s.chips.map { c ->
            traeger.remove(c.chip)?.copy(battery = c.battery)
                ?: BestandZeile(c.chip, if (c.status == "assigned") "free" else c.status, c.battery, c.station, c.note)
        } + traeger.values
        return liste.sortedBy { it.chip }
    }

    /** Ausleihe mit Namen der Schüler, die gerade einen der Chips tragen */
    fun ausleihen(s: Skischule): List<Ausleihe> {
        val kinder = s.alleSchueler
        return s.loans.map { l -> l.copy(chips = l.chips.map { c -> kinder.firstOrNull { it.chip == c.chip }?.let { c.copy(name = it.name) } ?: c }) }
    }

    /** Chips zurückgeben. Echt bestätigt das der Automat beim Einwerfen, hier sofort. */
    suspend fun zurueckgeben(schulId: String, leihId: String, chips: List<String>, uhr: LocalTime = LocalTime.now()) = aendern { st ->
        val s = st.schulen[schulId] ?: return@aendern st to Antwort(false, "Skischule nicht gefunden")
        val l = s.loans.firstOrNull { it.id == leihId } ?: return@aendern st to Antwort(false, "Ausleihe nicht gefunden")
        val jetzt = uhr.format(UHR)
        val kinder = s.alleSchueler
        val neueChips = l.chips.map { c ->
            if (c.chip !in chips || c.returned != null) c
            else c.copy(returned = jetzt, name = kinder.firstOrNull { it.chip == c.chip }?.name ?: c.name)
        }
        val offen = neueChips.count { it.returned == null }
        val status = if (offen == 0) "returned" else if (offen < neueChips.size) "partly" else "open"
        val gruppen = s.groups.mapValues { (_, g) -> g.copy(kids = g.kids.filter { it.chip !in chips }) }
        val neu = s.copy(groups = gruppen, loans = s.loans.map { if (it.id == leihId) it.copy(chips = neueChips, status = status) else it })
        st.mit(schulId, neu) to Antwort(true, text = if (status == "returned") "alle" else offen.toString())
    }

    suspend fun nachricht(gruppe: String, text: String, von: String) = aendern { st ->
        val liste = st.nachrichten[gruppe].orEmpty() + Elternnachricht(System.currentTimeMillis(), text, von)
        st.copy(nachrichten = st.nachrichten + (gruppe to liste)) to Antwort(true)
    }

    /** Test: alles wie am Morgen */
    suspend fun zuruecksetzen(context: Context) {
        sperre.withLock {
            withContext(Dispatchers.IO) { datei?.delete() }
            _stand.value = null
        }
        bereit(context)
    }
}
