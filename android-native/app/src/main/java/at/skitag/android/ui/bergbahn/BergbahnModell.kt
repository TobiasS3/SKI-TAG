package at.skitag.android.ui.bergbahn

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import at.skitag.android.data.ChipSimulation
import at.skitag.android.data.Daten
import at.skitag.android.data.Einsatz
import at.skitag.android.data.FakeEinsaetze
import at.skitag.android.data.HelferOrt
import at.skitag.android.data.LiftEingriff
import at.skitag.android.data.LiftStatusDatei
import at.skitag.android.data.MietChip
import at.skitag.android.data.Mitarbeiter
import at.skitag.android.data.OpsStand
import at.skitag.android.data.Position
import at.skitag.android.data.SIM_TEMPO
import at.skitag.android.data.Sitzung
import at.skitag.android.data.SkiKarte
import at.skitag.android.data.Uhr
import at.skitag.android.data.Wetter
import at.skitag.android.data.liftStatusLaden
import at.skitag.android.data.json
import at.skitag.android.data.server
import at.skitag.android.data.textHash
import at.skitag.android.data.wetterLaden
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/** Meldungen, die als Snackbar erscheinen (Text wird in der Oberfläche gebaut) */
sealed interface Meldung {
    data class Neu(val id: String, val an: String) : Meldung
    data class Timeout(val an: String) : Meldung
    data class VorOrt(val wer: String, val id: String) : Meldung
    data class Beendet(val id: String) : Meldung
    data object Angekommen : Meldung
    /** Server hat die Aktion nicht angenommen oder ist nicht erreichbar */
    data object Fehler : Meldung
}

class BergbahnModell(app: Application, val sitzung: Sitzung) : AndroidViewModel(app) {
    /** Liftzeiten laufen mit der Test-Uhr (11:00), sonst wären am Abend alle Lifte zu */
    val uhr = Uhr(sitzung.istFake)
    private val geoeffnet = System.currentTimeMillis()

    private val _karte = MutableStateFlow<SkiKarte?>(null)
    val karte: StateFlow<SkiKarte?> = _karte.asStateFlow()
    /** Testgelände: Einsätze, Team und Chips kommen vom Server, sonst aus FakeEinsaetze */
    private val server = sitzung.server
    private val _serverStand = MutableStateFlow<OpsStand?>(null)
    val stand: StateFlow<OpsStand?> = if (server != null) _serverStand.asStateFlow() else FakeEinsaetze.stand
    private var serverHelfer: Map<String, at.skitag.android.data.HelferOrt> = emptyMap()
    private val stopps = mutableListOf<() -> Unit>()

    private val _flotte = MutableStateFlow<Map<String, Position>>(emptyMap())
    val flotte: StateFlow<Map<String, Position>> = _flotte.asStateFlow()

    private val _liftDatei = MutableStateFlow(LiftStatusDatei())
    val liftDatei: StateFlow<LiftStatusDatei> = _liftDatei.asStateFlow()

    private val _wetter = MutableStateFlow<Wetter?>(null)
    val wetter: StateFlow<Wetter?> = _wetter.asStateFlow()

    /** Zählt jede Sekunde hoch, damit Zeiten und Countdown nachziehen */
    private val _sekunde = MutableStateFlow(0L)
    val sekunde: StateFlow<Long> = _sekunde.asStateFlow()

    private val _meldungen = MutableSharedFlow<Meldung>(extraBufferCapacity = 8)
    val meldungen: SharedFlow<Meldung> = _meldungen

    var team: List<Mitarbeiter> = emptyList(); private set
    var chips: List<MietChip> = emptyList(); private set
    val ichId: String get() = sitzung.mitarbeiter ?: team.firstOrNull()?.id ?: "ST-01"
    val ich: Mitarbeiter? get() = FakeEinsaetze.mitarbeiter(ichId)

    private val angekommen = mutableSetOf<String>()

    init {
        viewModelScope.launch {
            val k = Daten.karte(app)
            _karte.value = k
            if (server != null) { vomServer(app, server); return@launch }
            FakeEinsaetze.bereit(app)
            team = FakeEinsaetze.team
            chips = FakeEinsaetze.chips
            _liftDatei.value = liftStatusLaden(app)
            launch { flotteFahren(k) }
            var vorher = FakeEinsaetze.stand.value
            while (isActive) {
                FakeEinsaetze.takt(app, ichId, geoeffnet)
                val jetzt = FakeEinsaetze.stand.value
                if (vorher != null && jetzt != null) aenderungenMelden(vorher, jetzt)
                vorher = jetzt
                _sekunde.value++
                delay(1000)
            }
        }
        viewModelScope.launch { _wetter.value = wetterLaden(app) }
    }

    /** Testgelände: alles vom Server (watchAlarms, watchFleet, getStaff, getChips in api.js) */
    private suspend fun vomServer(app: Application, s: at.skitag.android.data.Server) {
        team = s.holenAls<List<at.skitag.android.data.Mitarbeiter>>("/staff").orEmpty()
        chips = s.holenAls<List<at.skitag.android.data.MietChip>>("/chips").orEmpty()
        FakeEinsaetze.vomServer(team, chips)
        _liftDatei.value = liftStatusLaden(app, s)
        stopps += s.strom("/alarms/stream", viewModelScope) { text ->
            val neu = at.skitag.android.data.opsVomServer(text) ?: return@strom
            val vorher = _serverStand.value
            serverHelfer = neu.helfer
            _serverStand.value = neu.stand
            if (vorher != null) aenderungenMelden(vorher, neu.stand)
        }
        stopps += s.strom("/chips/stream", viewModelScope) { text ->
            runCatching { json.decodeFromString<List<at.skitag.android.data.Position>>(text) }.getOrNull()
                ?.let { liste -> _flotte.value = liste.associateBy { it.chip } }
        }
        var takt = 0
        while (viewModelScope.isActive) {
            _sekunde.value++
            if (++takt % 60 == 0) {
                // Neu ausgegebene Chips und umgeschaltete Lifte nachladen
                s.holenAls<List<at.skitag.android.data.MietChip>>("/chips")?.let { chips = it; FakeEinsaetze.vomServer(team, it) }
                _liftDatei.value = liftStatusLaden(app, s)
            }
            delay(1000)
        }
    }

    override fun onCleared() { stopps.forEach { it() } }

    /** Aktion an den Server schicken (POST /alarms/:id/:action) */
    private fun aktion(a: Einsatz, was: String, body: String = "{}") = viewModelScope.launch {
        val s = server ?: return@launch
        if (!s.post("/alarms/${a.id}/$was", body).ok) _meldungen.tryEmit(Meldung.Fehler)
    }

    /** Alle Miet-Chips fahren über die Pisten (wie watchFleet in fake-ops.js) */
    private suspend fun flotteFahren(k: SkiKarte) {
        val start = uhr.jetzt()
        val sims = chips.associate { it.id to ChipSimulation(k, textHash(it.id), startZeit = start) }
        val tick = SIM_TEMPO
        while (viewModelScope.isActive) {
            _flotte.value = sims.mapValues { (id, sim) -> sim.schritt(tick); sim.position(id, tick) }
            delay(1000)
        }
    }

    private fun aenderungenMelden(alt: OpsStand, neu: OpsStand) {
        val vorher = alt.alarme.associateBy { it.id }
        for (a in neu.alarme) {
            val o = vorher[a.id]
            if (o == null) {
                if (a.staff != ichId) _meldungen.tryEmit(Meldung.Neu(a.id, FakeEinsaetze.name(a.staff)))
                continue
            }
            if (o.status == a.status && o.staff == a.staff) continue
            when {
                a.status == "new" && o.staff == ichId && a.staff != ichId -> _meldungen.tryEmit(Meldung.Timeout(FakeEinsaetze.name(a.staff)))
                a.staff != ichId && a.status == "onsite" -> _meldungen.tryEmit(Meldung.VorOrt(FakeEinsaetze.name(a.staff), a.id))
                a.status == "done" && a.outcome == "cancelled" -> _meldungen.tryEmit(Meldung.Beendet(a.id))
            }
        }
        // Selbst angekommen → an „Bin vor Ort“ erinnern
        val meiner = neu.alarme.firstOrNull { it.staff == ichId && it.status == "accepted" }
        if (meiner != null && helfer(ichId).f >= 1 && angekommen.add(meiner.id)) _meldungen.tryEmit(Meldung.Angekommen)
    }

    fun helfer(id: String): HelferOrt = if (server != null) {
        serverHelfer[id] ?: FakeEinsaetze.mitarbeiter(id)?.let { HelferOrt(it.lat, it.lng, 0.0) } ?: HelferOrt(0.0, 0.0, 0.0)
    } else FakeEinsaetze.stand.value?.let { FakeEinsaetze.helferOrt(it, id) } ?: HelferOrt(0.0, 0.0, 0.0)
    fun meinOrt(): Pair<Double, Double> = helfer(ichId).let { if (it.lat == 0.0) (ich?.lat ?: 47.42) to (ich?.lng ?: 12.37) else it.lat to it.lng }

    /** Ein neuer Alarm wartet auf mich (für das Vollbild) */
    fun fuerMich(s: OpsStand?): Einsatz? = s?.alarme?.firstOrNull { it.status == "new" && it.staff == ichId }

    fun annehmen(a: Einsatz) = if (server != null) aktion(a, "accept") else viewModelScope.launch { FakeEinsaetze.aktion(a.id, "accept", staff = ichId) }
    fun weitergeben(a: Einsatz) = if (server != null) aktion(a, "pass") else viewModelScope.launch { FakeEinsaetze.aktion(a.id, "pass") }
    fun vorOrt(a: Einsatz) = if (server != null) aktion(a, "onsite") else viewModelScope.launch { FakeEinsaetze.aktion(a.id, "onsite") }
    fun abschliessen(a: Einsatz, ausgang: String) =
        if (server != null) aktion(a, "done", "{\"outcome\":\"$ausgang\"}") else viewModelScope.launch { FakeEinsaetze.aktion(a.id, "done", outcome = ausgang) }

    fun pause(an: Boolean) = viewModelScope.launch {
        val s = server ?: return@launch FakeEinsaetze.setzePause(ichId, an).let { }
        // Wie setStaffState in api.js: der Wert als reiner Text
        if (s.put("/staff/$ichId/state", if (an) "break" else "free").ok) {
            _serverStand.value = _serverStand.value?.let { st -> st.copy(pause = if (an) st.pause + ichId else st.pause - ichId) }
        } else _meldungen.tryEmit(Meldung.Fehler)
    }

    fun lift(name: String, eingriff: LiftEingriff?) = viewModelScope.launch {
        val s = server ?: return@launch FakeEinsaetze.setzeLift(name, eingriff).let { }
        val body = eingriff?.let { "{\"status\":\"${it.status}\",\"reason\":\"${it.reason}\"}" } ?: "null"
        if (s.put("/lifts/" + java.net.URLEncoder.encode(name, "UTF-8").replace("+", "%20"), body).ok) _liftDatei.value = liftStatusLaden(getApplication(), s)
        else _meldungen.tryEmit(Meldung.Fehler)
    }

    fun sucheStarten(chip: String) = viewModelScope.launch {
        val p = _flotte.value[chip] ?: return@launch
        val s = server
        if (s != null) {
            val body = "{\"type\":\"search\",\"chip\":\"$chip\",\"pos\":[${p.lat},${p.lng}],\"name\":\"$chip\"}"
            if (!s.post("/alarms", body).ok) _meldungen.tryEmit(Meldung.Fehler)
            return@launch
        }
        FakeEinsaetze.neu(getApplication(), "search", "chip", chip, p.lat, p.lng, p.battery, name = chip, by = ich?.name)
    }

    /** Test: irgendwo auf einer längeren Piste im großen Gebiet löst ein Chip SOS aus */
    fun testAlarm() = viewModelScope.launch {
        val k = _karte.value ?: return@launch
        val kanten = k.edges.filter { it.kind == "piste" && k.daten.nodeArea.getOrNull(it.a) == 0 && it.len > 300 }
        val e = kanten.randomOrNull() ?: return@launch
        val c = e.coords[e.coords.size / 2]
        val chip = chips.randomOrNull()?.id ?: "CHIP-0101"
        FakeEinsaetze.neu(getApplication(), "sos", "chip", chip, c[0], c[1], _flotte.value[chip]?.battery)
    }

    fun zuruecksetzen() = viewModelScope.launch { FakeEinsaetze.zuruecksetzen(getApplication()) }
}
