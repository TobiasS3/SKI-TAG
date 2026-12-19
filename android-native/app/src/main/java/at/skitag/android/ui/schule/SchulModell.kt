package at.skitag.android.ui.schule

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import at.skitag.android.data.Antwort
import at.skitag.android.data.Daten
import at.skitag.android.data.Einsatz
import at.skitag.android.data.Eltern
import at.skitag.android.data.FakeEinsaetze
import at.skitag.android.data.FakeRouten
import at.skitag.android.data.FakeSchule
import at.skitag.android.data.FakeSkikurs
import at.skitag.android.data.KursLive
import at.skitag.android.data.Position
import at.skitag.android.data.SchulGruppe
import at.skitag.android.data.SchulRoute
import at.skitag.android.data.Schueler
import at.skitag.android.data.Sitzung
import at.skitag.android.data.SkiKarte
import at.skitag.android.data.Skischule
import at.skitag.android.data.Uhr
import at.skitag.android.data.abstand
import at.skitag.android.data.Elternnachricht
import at.skitag.android.data.Server
import at.skitag.android.data.fehler
import at.skitag.android.data.json
import at.skitag.android.data.kursLiveAus
import at.skitag.android.data.routeAus
import at.skitag.android.data.schulLiveAus
import at.skitag.android.data.schuleVomServer
import at.skitag.android.data.server
import kotlinx.coroutines.delay
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

private const val WEG_NACH_S = 6 // so lange außerhalb des Kreises, bis das Kind als „hängt hinten“ gilt

/** Durchzählen: wann, wie viele da waren, wer gefehlt hat */
data class Zaehlung(val at: Long, val da: Int, val alle: Int, val fehlen: List<String>)

/** Meldungen als Snackbar (Text baut die Oberfläche) */
sealed interface SchulMeldung {
    data class Dazu(val namen: String) : SchulMeldung
    data class Weg(val namen: String, val gruppe: String) : SchulMeldung
}

/**
 * Eine Ansicht für Skilehrer (SKUL38), Privatlehrer (PRIV55) und Büro (BURO42).
 * Lehrer: eigene Gruppe live, Durchzählen, Anpiepsen, Suche, Route nachfahren.
 * Büro: alle Gruppen, Schüler anlegen, Gruppe und Chip wechseln, Bestand.
 */
class SchulModell(app: Application, val sitzung: Sitzung, val buero: Boolean) : AndroidViewModel(app) {
    val uhr = Uhr(sitzung.istFake)
    private val geoeffnet = System.currentTimeMillis()
    val schulId: String = sitzung.schule ?: "SKS-KITZ"

    private val _karte = MutableStateFlow<SkiKarte?>(null)
    val karte: StateFlow<SkiKarte?> = _karte.asStateFlow()
    private val _schule = MutableStateFlow<Skischule?>(null)
    val schule: StateFlow<Skischule?> = _schule.asStateFlow()
    /** Testgelände: Schule, Live-Positionen und Routen kommen vom Server (wie api.js), sonst Fake */
    private val server: Server? = sitzung.server
    private val _serverLive = MutableStateFlow<Map<String, KursLive>>(emptyMap())
    private val _serverRouten = MutableStateFlow<Map<String, SchulRoute>>(emptyMap())
    private val bisherSpur = HashMap<String, List<Pair<Double, Double>>>()
    private var nachrichten: Map<String, List<Elternnachricht>> = emptyMap()
    private val stopps = mutableListOf<() -> Unit>()
    val live: StateFlow<Map<String, KursLive>> = if (server != null) _serverLive.asStateFlow() else FakeSkikurs.live
    val routen: StateFlow<Map<String, SchulRoute>> = if (server != null) _serverRouten.asStateFlow() else FakeRouten.routen

    private val _sekunde = MutableStateFlow(0L)
    val sekunde: StateFlow<Long> = _sekunde.asStateFlow()
    private val _meldungen = MutableSharedFlow<SchulMeldung>(extraBufferCapacity = 8)
    val meldungen: SharedFlow<SchulMeldung> = _meldungen

    /** chip → seit wann außerhalb des Kreises */
    private val weg = HashMap<String, Long>()
    val zaehlungen = ArrayList<Zaehlung>()
    /** Offene Einsätze (SOS, Suche) für Kinder dieser Schule */
    private val _alarme = MutableStateFlow<Map<String, Einsatz>>(emptyMap())
    val alarme: StateFlow<Map<String, Einsatz>> = _alarme.asStateFlow()

    /** Lehrer: die eigene Gruppe. Privatlehrer haben nur eine. */
    val gruppeId: String?
        get() {
            if (buero) return null
            val s = _schule.value ?: return sitzung.gruppe
            return sitzung.gruppe?.takeIf { it in s.groups } ?: s.groups.keys.lastOrNull()
        }
    val gruppe: SchulGruppe? get() = gruppeId?.let { _schule.value?.groups?.get(it) }
    val kinder: List<Schueler> get() = gruppe?.kids.orEmpty()
    val privat: Boolean get() = _schule.value?.privat == true

    init {
        viewModelScope.launch {
            val k = Daten.karte(app)
            _karte.value = k
            if (server != null) { vomServer(server); return@launch }
            FakeSchule.bereit(app)
            FakeRouten.bereit(app)
            var vorher: List<Schueler>? = null
            while (isActive) {
                val s = FakeSchule.schule(schulId)
                _schule.value = s
                if (s != null) {
                    FakeSkikurs.takt(k, schulId, s, uhr.jetzt())
                    wegPruefen()
                    vorher = rosterPruefen(vorher, s)
                    alarmePruefen(s)
                }
                _sekunde.value++
                delay(1000)
            }
        }
    }

    // --- Testgelände ------------------------------------------------------------------------------

    private suspend fun vomServer(s: Server) {
        schuleLaden(s)
        val g = gruppeId
        val pfad = if (buero || g == null) "/schools/$schulId/stream" else "/schools/groups/$g/stream"
        stopps += s.strom(pfad, viewModelScope) { text ->
            val l = schulLiveAus(text, if (buero) null else g) ?: return@strom
            _serverLive.value = l.gruppen
            l.alarme?.let { a -> alarmeSetzen(a) }
        }
        var vorher: List<Schueler>? = gruppe?.kids
        var takt = 0
        while (viewModelScope.isActive) {
            if (takt > 0 && takt % 15 == 0) {
                schuleLaden(s)
                _schule.value?.let { vorher = rosterPruefen(vorher, it) }
            }
            if (takt % 5 == 0) routenLaden(s)
            wegPruefen()
            _sekunde.value++
            takt++
            delay(1000)
        }
    }

    override fun onCleared() { stopps.forEach { it() } }

    private suspend fun schuleLaden(s: Server) {
        val o = s.holen("/schools/$schulId") as? JsonObject ?: return
        val verwaltet = sitzung.rolle == "office" || sitzung.rolle == "private"
        val chips = if (verwaltet) s.holen("/schools/$schulId/chips") else null
        val stationen = if (verwaltet && sitzung.rolle == "office") s.holen("/schools/$schulId/stations") else null
        val leihen = if (verwaltet) s.holen("/loans") else null
        val neu = schuleVomServer(o, chips, stationen, leihen, sitzung.chip) ?: return
        _schule.value = neu.schule
        nachrichten = neu.nachrichten
        alarmeSetzen(neu.alarme)
    }

    private fun alarmeSetzen(liste: List<Einsatz>) {
        val chips = _schule.value?.alleSchueler?.mapNotNull { it.chip }?.toSet().orEmpty()
        _alarme.value = liste.filter { it.offen && it.chip in chips }.associateBy { it.chip }
    }

    private suspend fun routenLaden(s: Server) {
        val gruppen = if (buero) _schule.value?.groups?.keys.orEmpty() else listOfNotNull(gruppeId)
        val neu = HashMap<String, SchulRoute>()
        for (g in gruppen) {
            val liste = s.holen("/schools/groups/$g/routes") as? JsonArray ?: continue
            for (e in liste) {
                val (r, _) = routeAus(e) ?: continue
                val alt = _serverRouten.value[r.id]
                val fertig = alt != null && alt.status == "ready" && alt.line.isNotEmpty() && alt.runs.size == r.runs.size &&
                    r.runs.lastOrNull()?.offen != true && r.status == "ready"
                neu[r.id] = if (fertig) alt!! else routeHolen(s, r.id) ?: r
            }
        }
        _serverRouten.value = neu
    }

    private suspend fun routeHolen(s: Server, id: String): SchulRoute? {
        val (r, bisher) = routeAus(s.holen("/routes/$id")) ?: return null
        bisherSpur[id] = bisher
        return r
    }

    /** Antwort vom Server → Antwort für die Oberfläche, danach neu laden */
    private suspend fun antwort(a: Server.Antwort, s: Server, text: String? = null): Antwort {
        if (a.ok) schuleLaden(s)
        return Antwort(a.ok, if (a.ok) null else a.fehler() ?: "Server nicht erreichbar", text)
    }

    // --- Lehrer: Kreis, wer hängt hinten --------------------------------------------------------

    fun mein(): KursLive? = gruppeId?.let { live.value[it] }
    fun pos(chip: String?): Position? = chip?.let { c -> live.value.values.firstNotNullOfOrNull { l -> l.kinder.firstOrNull { it.chip == c } } }
    fun abstandZu(chip: String?): Double? {
        val p = pos(chip) ?: return null
        val l = mein()?.lehrer ?: return null
        return abstand(p.lat, p.lng, l.lat, l.lng)
    }
    fun istWeg(chip: String?): Boolean = chip != null && (weg[chip]?.let { System.currentTimeMillis() - it > WEG_NACH_S * 1000 } ?: false)
    fun wegKinder(): List<Schueler> = kinder.filter { istWeg(it.chip) }
    fun beisammen(): Int = kinder.count { it.chip != null && pos(it.chip) != null && !istWeg(it.chip) }

    private fun wegPruefen() {
        val g = gruppe ?: return
        val l = mein() ?: return
        val jetzt = System.currentTimeMillis()
        for (p in l.kinder) {
            val raus = abstand(p.lat, p.lng, l.lehrer.lat, l.lehrer.lng) > g.radius
            if (raus) weg.putIfAbsent(p.chip, jetzt) else weg.remove(p.chip)
        }
    }

    /** Büro hat ein Kind umgesetzt, neuer Schüler, Chip zurückgegeben → Meldung */
    private fun rosterPruefen(vorher: List<Schueler>?, s: Skischule): List<Schueler>? {
        val jetzt = gruppe?.kids ?: return null
        if (vorher != null) {
            val alt = vorher.map { it.student }.toSet()
            val neu = jetzt.map { it.student }.toSet()
            val dazu = jetzt.filter { it.student !in alt }
            val weg = vorher.filter { it.student !in neu }
            if (dazu.isNotEmpty()) _meldungen.tryEmit(SchulMeldung.Dazu(dazu.joinToString { it.name }))
            if (weg.isNotEmpty() && !s.privat) {
                val ziel = weg.firstNotNullOfOrNull { k -> s.groups.values.firstOrNull { g -> g.kids.any { it.student == k.student } }?.name } ?: "–"
                _meldungen.tryEmit(SchulMeldung.Weg(weg.joinToString { it.name }, ziel))
            }
            weg.forEach { k -> k.chip?.let { this.weg.remove(it) } }
        }
        return jetzt
    }

    private suspend fun alarmePruefen(s: Skischule) {
        val chips = s.alleSchueler.mapNotNull { it.chip }.toSet()
        val offen = FakeEinsaetze.stand.value?.alarme.orEmpty().filter { it.offen && it.chip in chips }
        // Solange ein Kind betroffen ist, laufen die Kollegen der Bergbahn auch hier weiter
        if (offen.isNotEmpty()) FakeEinsaetze.takt(getApplication(), "", geoeffnet, beispiel = false)
        _alarme.value = offen.associateBy { it.chip }
    }

    // --- Aktionen -------------------------------------------------------------------------------

    fun anpiepsen(chips: List<String?>) {
        val s = server ?: return FakeSkikurs.anpiepsen(chips.filterNotNull())
        viewModelScope.launch { s.post("/chips/signal", buildJsonObject { putJsonArray("chips") { chips.filterNotNull().forEach { add(kotlinx.serialization.json.JsonPrimitive(it)) } } }.toString()) }
    }

    fun zaehlen(): Zaehlung {
        val g = gruppe
        val fehlen = kinder.filter { k -> (abstandZu(k.chip) ?: Double.MAX_VALUE) > (g?.radius ?: 150) }
        return Zaehlung(uhr.jetzt(), kinder.size - fehlen.size, kinder.size, fehlen.map { it.name }).also { zaehlungen.add(it) }
    }

    /** Bergbahn um Suche bitten (kein Notruf) */
    fun sucheAnfordern(kind: Schueler) = viewModelScope.launch {
        val p = pos(kind.chip) ?: return@launch
        val s = server
        if (s != null) {
            s.post("/alarms", buildJsonObject {
                put("type", "search"); put("chip", kind.chip); put("name", kind.name)
                putJsonArray("pos") { add(kotlinx.serialization.json.JsonPrimitive(p.lat)); add(kotlinx.serialization.json.JsonPrimitive(p.lng)) }
                put("by", sitzung.name); put("phone", gruppe?.phone ?: ""); put("group", gruppeId ?: "")
            }.toString())
            return@launch
        }
        FakeEinsaetze.neu(
            getApplication(), "search", "school", kind.chip!!, p.lat, p.lng, p.battery,
            name = kind.name, by = "${sitzung.name} (${gruppe?.name ?: ""})",
        )
    }

    suspend fun gruppeWechseln(kind: Schueler, nach: String): Antwort = server?.let { s ->
        antwort(s.post("/students/${kind.student}/move", buildJsonObject { put("group", nach) }.toString()), s)
    } ?: FakeSchule.gruppeWechseln(schulId, kind.student, nach).also { aktualisieren() }

    suspend fun schuelerNeu(gruppe: String, name: String, alter: Int?, koennen: String, eltern: Eltern, chip: String?, hinweis: String?): Antwort =
        server?.let { s ->
            val body = buildJsonObject {
                put("name", name); put("age", alter); put("level", koennen); put("group", gruppe); put("chip", chip); put("note", hinweis)
                putJsonObject("parent") { put("name", eltern.name); put("phone", eltern.phone) }
            }
            antwort(s.post("/schools/$schulId/students", body.toString()), s, name)
        } ?: FakeSchule.schuelerNeu(schulId, gruppe, name, alter, koennen, eltern, chip, hinweis).also { aktualisieren() }

    suspend fun chipSetzen(kind: Schueler, chip: String?): Antwort = server?.let { s ->
        antwort(s.put("/students/${kind.student}/chip", buildJsonObject { put("chip", chip) }.toString()), s)
    } ?: FakeSchule.chipSetzen(schulId, kind.student, chip).also { aktualisieren() }

    suspend fun zurueckgeben(leihId: String, chips: List<String>): Antwort = server?.let { s ->
        val a = s.post("/loans/$leihId/return", buildJsonObject { putJsonArray("chips") { chips.forEach { add(kotlinx.serialization.json.JsonPrimitive(it)) } } }.toString())
        val o = a.json as? JsonObject
        val status = (o?.get("status") as? kotlinx.serialization.json.JsonPrimitive)?.content
        val offen = (o?.get("chips") as? JsonArray)?.count { (it as? JsonObject)?.get("back").let { b -> b == null || b is kotlinx.serialization.json.JsonNull } } ?: 0
        antwort(a, s, if (status == "returned") "alle" else offen.toString())
    } ?: FakeSchule.zurueckgeben(schulId, leihId, chips, uhr.zeit()).also { aktualisieren() }

    suspend fun nachricht(text: String): Antwort = server?.let { s ->
        antwort(s.post("/schools/groups/${gruppeId ?: ""}/message", buildJsonObject { put("text", text) }.toString()), s)
    } ?: FakeSchule.nachricht(gruppeId ?: "", text, "${sitzung.name} (${gruppe?.name ?: ""})")

    fun letzteNachricht(): Elternnachricht? =
        if (server != null) nachrichten[gruppeId]?.lastOrNull() else FakeSchule.stand.value?.nachrichten?.get(gruppeId)?.lastOrNull()

    fun zuruecksetzen() = viewModelScope.launch {
        if (server != null) return@launch   // Testgelände: zurücksetzen nur am Server
        FakeSchule.zuruecksetzen(getApplication()); aktualisieren()
    }

    private fun aktualisieren() { _schule.value = FakeSchule.schule(schulId) }

    // --- Route nachfahren ------------------------------------------------------------------------

    fun routenListe(gruppe: String = gruppeId ?: ""): List<SchulRoute> =
        if (server != null) _serverRouten.value.values.filter { it.group == gruppe && it.archived == null }.sortedByDescending { it.startAt }
        else FakeRouten.liste(gruppe)

    /** Bisherige Lehrer-Spur während der Aufnahme */
    fun bisher(r: SchulRoute): List<Pair<Double, Double>> =
        if (server != null) bisherSpur[r.id].orEmpty() else FakeRouten.bisher(r).map { it.lat to it.lng }

    /** Testgelände: Anfrage schicken, Route neu holen, Ergebnis an die Oberfläche */
    private fun routeAnServer(s: Server, id: String?, anfrage: suspend () -> Server.Antwort, fertig: (Antwort) -> Unit) = viewModelScope.launch {
        val a = anfrage()
        val neueId = id ?: (a.json as? JsonObject)?.get("id")?.let { (it as? kotlinx.serialization.json.JsonPrimitive)?.content }
        if (a.ok && neueId != null) routeHolen(s, neueId)?.let { r -> _serverRouten.value = _serverRouten.value + (r.id to r) }
        fertig(Antwort(a.ok, if (a.ok) null else a.fehler() ?: "Server nicht erreichbar", neueId))
    }

    fun routeStarten(name: String, fertig: (Antwort) -> Unit) {
        val s = server ?: return fertig(FakeRouten.starten(gruppeId ?: "", name, gruppe?.teacher ?: sitzung.name))
        routeAnServer(s, null, { s.post("/schools/groups/${gruppeId ?: ""}/routes", buildJsonObject { put("name", name) }.toString()) }, fertig)
    }
    fun routeBeenden(id: String, fertig: (Antwort) -> Unit) {
        val s = server ?: return fertig(FakeRouten.beenden(id))
        routeAnServer(s, id, { s.post("/routes/$id/stop") }, fertig)
    }
    fun laufStarten(id: String, fertig: (Antwort) -> Unit) {
        val s = server ?: return fertig(FakeRouten.laufStarten(id, kinder))
        routeAnServer(s, id, { s.post("/routes/$id/runs") }, fertig)
    }
    fun laufBeenden(id: String, fertig: (Antwort) -> Unit) {
        val s = server ?: return fertig(FakeRouten.laufBeenden(id, kinder))
        val lauf = _serverRouten.value[id]?.runs?.lastOrNull()?.id ?: return fertig(Antwort(false, "–"))
        routeAnServer(s, id, { s.post("/routes/$id/runs/$lauf/stop") }, fertig)
    }
    fun routeLoeschen(id: String) {
        val s = server ?: return FakeRouten.loeschen(id)
        viewModelScope.launch { if (s.delete("/routes/$id").ok) _serverRouten.value = _serverRouten.value - id }
    }
    fun ergebnisse(r: SchulRoute, gruppe: String = r.group): List<at.skitag.android.data.Wertung> =
        if (server != null) r.runs.lastOrNull()?.results.orEmpty()
        else r.runs.lastOrNull()?.let { FakeRouten.ergebnisse(r, it, _schule.value?.groups?.get(gruppe)?.kids.orEmpty()) }.orEmpty()
}
