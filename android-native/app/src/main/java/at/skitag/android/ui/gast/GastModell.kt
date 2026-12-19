package at.skitag.android.ui.gast

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import at.skitag.android.data.Daten
import at.skitag.android.data.GastLive
import at.skitag.android.data.Gruppe
import at.skitag.android.data.Position
import at.skitag.android.data.SERVER_URL
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import at.skitag.android.data.server
import at.skitag.android.data.Sitzung
import at.skitag.android.data.SkiKarte
import at.skitag.android.data.TagSpeicher
import at.skitag.android.data.TagStand
import at.skitag.android.data.TagZaehler
import at.skitag.android.data.Uhr
import at.skitag.android.data.Wetter
import at.skitag.android.data.http
import at.skitag.android.data.wetterLaden
import at.skitag.android.data.route
import at.skitag.android.data.suchIndex
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

@kotlinx.serialization.Serializable

/** Reichweiten-Alarm (wie range-alarm.js): gilt nur heute, am Anfang ist niemand angehakt. */
data class Reichweite(val an: Boolean = true, val meter: Int = 500, val chips: Set<String> = emptySet())

/** Regler-Stufen in Metern: unten fein, oben grob */
val REICHWEITE_STUFEN = listOf(100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000)
private const val ZURUECK = 0.85 // erst unter 85 % wieder „in Reichweite“, kein Dauer-Brummen an der Grenze

/**
 * Letzter Lift (wie last-lift.js): Weg zur Talstation, an der der Tag begonnen hat. Für jeden Lift auf dem Weg
 * Schließzeit minus Fahrzeit bis dorthin = späteste Abfahrt; die früheste zählt. keinWeg = gar kein Rückweg.
 */
data class LetzterLift(val lift: String, val zu: String, val spaetestens: java.time.LocalTime?, val minuten: Long, val keinWeg: Boolean = false) {
    val zuSpaet: Boolean get() = keinWeg || minuten <= 0
}

private const val LETZTER_LIFT_AB = 45L        // ab so vielen Minuten vorher zeigen
private val LETZTER_LIFT_MELDUNG = listOf(30L, 15L, 5L)
private const val TAL_HOEHE = 1000             // Talstationen liegen tiefer

/** Notruf: aus → Countdown (noch abbrechbar) → aktiv. Fehler = Server nicht erreichbar. */
sealed interface Notruf {
    data object Aus : Notruf
    data class Countdown(val sekunden: Int) : Notruf
    data object Sendet : Notruf
    data class Aktiv(val abstandMeter: Double?) : Notruf
    data object Fehler : Notruf
}

class GastModell(app: Application, val sitzung: Sitzung) : AndroidViewModel(app) {
    val uhr = Uhr(sitzung.istFake)

    private val _karte = MutableStateFlow<SkiKarte?>(null)
    val karte: StateFlow<SkiKarte?> = _karte.asStateFlow()

    private val _positionen = MutableStateFlow<Map<String, Position>>(emptyMap())
    val positionen: StateFlow<Map<String, Position>> = _positionen.asStateFlow()

    private val _gruppe = MutableStateFlow<Gruppe?>(null)
    val gruppe: StateFlow<Gruppe?> = _gruppe.asStateFlow()

    private val _tag = MutableStateFlow(TagStand())
    val tag: StateFlow<TagStand> = _tag.asStateFlow()

    private val _wetter = MutableStateFlow<Wetter?>(null)
    val wetter: StateFlow<Wetter?> = _wetter.asStateFlow()

    private val _notruf = MutableStateFlow<Notruf>(Notruf.Aus)
    val notruf: StateFlow<Notruf> = _notruf.asStateFlow()

    /** Hinweis „Tracking starten nicht vergessen“ gleich nach dem Einloggen */
    private val _hinweis = MutableStateFlow(true)
    val hinweis: StateFlow<Boolean> = _hinweis.asStateFlow()

    private val prefs = app.getSharedPreferences("gast", android.content.Context.MODE_PRIVATE)
    private val reichweiteKey = "reichweite_${sitzung.gruppe}_${java.time.LocalDate.now()}"
    private val _reichweite = MutableStateFlow(prefs.getString(reichweiteKey, null)?.split("|")?.let { t ->
        Reichweite(t[0] == "1", t[1].toInt(), t.getOrElse(2) { "" }.split(",").filter { it.isNotBlank() }.toSet())
    } ?: Reichweite())
    val reichweite: StateFlow<Reichweite> = _reichweite.asStateFlow()
    private val draussen = mutableSetOf<String>()

    /** Kurze Meldungen für die Leiste unten (Reichweite) */
    /** Texte in der gewählten Sprache (die App selbst kennt die Wahl aus dem Chip-Menü nicht) */
    private fun txt() = at.skitag.android.ui.Sprache.anwenden(getApplication())
    private val _meldung = kotlinx.coroutines.flow.MutableSharedFlow<String>(extraBufferCapacity = 4)
    val meldung: kotlinx.coroutines.flow.SharedFlow<String> = _meldung

    fun reichweiteSetzen(neu: Reichweite) {
        if (!neu.an) draussen.clear()
        draussen.retainAll(neu.chips)
        _reichweite.value = neu
        prefs.edit().putString(reichweiteKey, "${if (neu.an) 1 else 0}|${neu.meter}|${neu.chips.joinToString(",")}").apply()
        pruefen(_positionen.value)
    }

    private fun pruefen(pos: Map<String, Position>) {
        val r = _reichweite.value
        val ich = sitzung.chip?.let { pos[it] } ?: return
        val app = getApplication<Application>()
        _gruppe.value?.members?.forEach { m ->
            if (!r.an || m.chip !in r.chips) { draussen.remove(m.chip); return@forEach }
            val p = pos[m.chip] ?: return@forEach
            val d = at.skitag.android.data.abstand(ich.lat, ich.lng, p.lat, p.lng)
            if (d > r.meter && draussen.add(m.chip)) {
                // eigener Chip vibriert (der vom Kind bleibt ruhig), dazu das Handy
                viewModelScope.launch { vibrieren(sitzung.chip) }
                runCatching {
                    val v = app.getSystemService(android.os.Vibrator::class.java)
                    v?.vibrate(android.os.VibrationEffect.createWaveform(longArrayOf(0, 300, 120, 300, 120, 600), -1))
                }
                _meldung.tryEmit(txt().getString(at.skitag.android.R.string.range_out, m.name, at.skitag.android.data.meterText(d)))
            } else if (d < r.meter * ZURUECK && draussen.remove(m.chip)) {
                _meldung.tryEmit(txt().getString(at.skitag.android.R.string.range_back, m.name))
            }
        }
    }

    /** Liftstatus für die Kachel oben und die Liste (jede Minute neu, und wenn die Bergbahn umschaltet) */
    private val _lifte = MutableStateFlow<List<LiftZeile>>(emptyList())
    val lifte: StateFlow<List<LiftZeile>> = _lifte.asStateFlow()
    private fun lifteRechnen() {
        val k = _karte.value ?: return
        val datei = liftDatei ?: return
        val eingriffe = at.skitag.android.data.FakeEinsaetze.stand.value?.lifte.orEmpty()
        val jetzt = uhr.zeit()
        _lifte.value = k.liftListe.distinctBy { it.lift.code ?: (it.lift.name + it.gebiet) }
            .map { LiftZeile(it, at.skitag.android.data.liftZustand(datei, eingriffe, it.lift.name, jetzt)) }
    }

    private val _letzterLift = MutableStateFlow<LetzterLift?>(null)
    val letzterLift: StateFlow<LetzterLift?> = _letzterLift.asStateFlow()
    private var letzterLiftWeg = false
    private var letzterLiftZeit = 0L
    private val letzterLiftGemeldet = mutableSetOf<Long>()
    private var liftDatei: at.skitag.android.data.LiftStatusDatei? = null
    private val heimKey = "heim_${java.time.LocalDate.now()}"
    // --- Route (wie slopes-panel.js): Ziel, Einstellung, Ergebnis ---------------------------------
    private val _suchIndex = MutableStateFlow<List<at.skitag.android.data.Ziel>>(emptyList())
    val suchIndex: StateFlow<List<at.skitag.android.data.Ziel>> = _suchIndex.asStateFlow()
    private val _routeZiel = MutableStateFlow<at.skitag.android.data.Ziel?>(null)
    val routeZiel: StateFlow<at.skitag.android.data.Ziel?> = _routeZiel.asStateFlow()
    private val _routeArt = MutableStateFlow(at.skitag.android.data.RoutenArt.SCHNELL)
    val routeArt: StateFlow<at.skitag.android.data.RoutenArt> = _routeArt.asStateFlow()
    private val _route = MutableStateFlow<at.skitag.android.data.RoutenErgebnis?>(null)
    val route: StateFlow<at.skitag.android.data.RoutenErgebnis?> = _route.asStateFlow()
    private var routeJob: Job? = null

    fun routeZu(z: at.skitag.android.data.Ziel?) { _routeZiel.value = z; routeRechnen() }
    fun routeArtSetzen(a: at.skitag.android.data.RoutenArt) { _routeArt.value = a; routeRechnen() }

    /** Ziel „Talstation“ für den Vorschlag „Schnellster Weg ins Tal“ und den Knopf beim letzten Lift */
    fun talZiel(): at.skitag.android.data.Ziel? {
        val k = _karte.value ?: return null
        val d = k.daten
        val ich = ich ?: return null
        val h = heim ?: d.edges.filter { it.kind == "lift" && d.ele[it.a] <= TAL_HOEHE && it.a in k.coreSet }
            .minByOrNull { at.skitag.android.data.abstand(ich.lat, ich.lng, k.nodes[it.a][0], k.nodes[it.a][1]) }?.a ?: return null
        val lift = d.edges.firstOrNull { it.kind == "lift" && it.a == h }?.ref?.let { d.lifts.getOrNull(it)?.name }
        return at.skitag.android.data.Ziel("lift", lift ?: "Tal", null, k.nodes[h][0], k.nodes[h][1], h, hoehe = d.ele[h])
    }

    private fun routeRechnen() {
        routeJob?.cancel()
        val z = _routeZiel.value
        val k = _karte.value
        val ich = ich
        if (z == null || k == null || ich == null) { _route.value = null; return }
        _route.value = null
        val zu = _lifte.value.filter { !it.zustand.laeuft }.map { it.eintrag.lift.name }.toSet()
        val gesperrt = k.daten.lifts.withIndex().filter { it.value.name in zu }.map { it.index }.toSet()
        routeJob = viewModelScope.launch {
            _route.value = withContext(Dispatchers.Default) { with(k) { route(ich.lat, ich.lng, z.knoten, _routeArt.value, gesperrt) } }
        }
    }

    // --- Tageswerte der anderen (für Rangliste und Familien-Ziel), aus ihren Chip-Signalen ---------
    private val andereZaehler = HashMap<String, TagZaehler>()
    private val _gruppenStand = MutableStateFlow<Map<String, TagStand>>(emptyMap())
    val gruppenStand: StateFlow<Map<String, TagStand>> = _gruppenStand.asStateFlow()

    private fun andereZaehlen(m: Map<String, Position>) {
        val k = _karte.value ?: return
        var neu = false
        m.forEach { (chip, p) ->
            if (chip == sitzung.chip || chip.isEmpty()) return@forEach
            val z = andereZaehler.getOrPut(chip) { TagZaehler(k).also { it.starten(p.time) } }
            if (z.stand.value.jetztZeit != p.time) { z.neu(p); neu = true }
        }
        if (neu) _gruppenStand.value = andereZaehler.mapValues { it.value.stand.value }
    }

    /** Talstation, an der der Tag begonnen hat (Knoten) */
    var heim: Int? = prefs.getInt(heimKey, -1).takeIf { it >= 0 }; private set

    fun letzterLiftWeg() { letzterLiftWeg = true; _letzterLift.value = null }

    private fun letzterLiftRechnen(erzwingen: Boolean = false) {
        val jetzt = System.currentTimeMillis()
        if (!erzwingen && jetzt - letzterLiftZeit < 15_000) return
        letzterLiftZeit = jetzt
        val k = _karte.value ?: return
        val datei = liftDatei ?: return
        val ich = ich ?: return
        val d = k.daten
        val taeler = d.edges.filter { it.kind == "lift" && d.ele[it.a] <= TAL_HOEHE && it.a in k.coreSet }.distinctBy { it.ref }
        if (taeler.isEmpty()) return
        val h = heim ?: taeler.minBy { at.skitag.android.data.abstand(ich.lat, ich.lng, k.nodes[it.a][0], k.nodes[it.a][1]) }.a
            .also { heim = it; prefs.edit().putInt(heimKey, it).apply() }
        if (at.skitag.android.data.abstand(ich.lat, ich.lng, k.nodes[h][0], k.nodes[h][1]) < 300) { _letzterLift.value = null; return }
        val uhrzeit = uhr.zeit()
        val eingriffe = at.skitag.android.data.FakeEinsaetze.stand.value?.lifte.orEmpty()
        val weg = k.wegFinden(k.naechsterKnoten(ich.lat, ich.lng), h)
        val app = getApplication<Application>()
        val bisLiftsZu = java.time.Duration.between(uhrzeit, LIFTE_ZU).toMinutes()
        val ergebnis: LetzterLift? = if (weg == null) {
            if (bisLiftsZu <= LETZTER_LIFT_AB) LetzterLift("", "", null, 0, keinWeg = true) else null
        } else {
            var t0 = 0.0
            var best: LetzterLift? = null
            for (ei in weg) {
                val e = k.edges[ei]
                if (e.kind == "lift") {
                    val name = k.nameVon(e) ?: continue
                    val z = at.skitag.android.data.liftZustand(datei, eingriffe, name, uhrzeit)
                    val spaet = java.time.LocalTime.parse(z.close).minusSeconds(t0.toLong())
                    val min = java.time.Duration.between(uhrzeit, spaet).toMinutes()
                    if (best == null || min < best.minuten) best = LetzterLift(name, z.close, spaet, min)
                }
                t0 += k.kantenZeit(e)
            }
            best
        }
        if (ergebnis != null && !ergebnis.keinWeg) {
            for (m in LETZTER_LIFT_MELDUNG) if (ergebnis.minuten in (m - 4)..m && letzterLiftGemeldet.add(m)) {
                letzterLiftWeg = false
                _meldung.tryEmit(txt().getString(at.skitag.android.R.string.lastlift_toast, m.toInt(), ergebnis.lift))
                runCatching { app.getSystemService(android.os.Vibrator::class.java)?.vibrate(android.os.VibrationEffect.createWaveform(longArrayOf(0, 80, 60, 80), -1)) }
            }
        }
        val zeigen = ergebnis != null && !letzterLiftWeg && (ergebnis.keinWeg || (ergebnis.minuten <= LETZTER_LIFT_AB && ergebnis.minuten > -10))
        _letzterLift.value = if (zeigen) ergebnis else null
    }

    private var live: GastLive? = null
    private var zaehler: TagZaehler? = null
    private var countdown: Job? = null

    init {
        viewModelScope.launch {
            val k = Daten.karte(app)
            _karte.value = k
            val z = TagZaehler(k).also { zaehler = it }
            val speicher = TagSpeicher(app)
            speicher.laden(sitzung.code)?.let { gespeichert ->
                z.wiederherstellen(gespeichert)
                if (gespeichert.laeuft || gespeichert.beendet) _hinweis.value = false
            }
            launch { z.stand.collect { _tag.value = it } }
            launch {
                z.erfolge.collect { e ->
                    val (art, id) = e.split(":")
                    val name = erlebnisName(txt(), art, id) ?: return@collect
                    _meldung.tryEmit(txt().getString(if (art == "badge") at.skitag.android.R.string.badge_unlocked else at.skitag.android.R.string.ch_done, name))
                    runCatching { app.getSystemService(android.os.Vibrator::class.java)?.vibrate(android.os.VibrationEffect.createWaveform(longArrayOf(0, 30, 40, 30), -1)) }
                }
            }
            // Speichern: sofort bei Start/Ende, sonst höchstens alle 10 s (schont den Speicher)
            launch {
                var zuletzt = 0L
                var vorher: Pair<Boolean, Boolean>? = null
                z.stand.collect { st ->
                    val zustand = st.laeuft to st.beendet
                    val jetzt = System.currentTimeMillis()
                    if (zustand != vorher || jetzt - zuletzt > 10_000) {
                        if (st.laeuft || st.beendet) speicher.speichern(sitzung.code, st)
                        zuletzt = jetzt; vorher = zustand
                    }
                }
            }
            val l = GastLive(app, k, sitzung, viewModelScope).also { live = it }
            l.beiEigenerPosition = z::neu
            launch { l.positionen.collect { _positionen.value = it; pruefen(it); letzterLiftRechnen(); andereZaehlen(it) } }
            liftDatei = at.skitag.android.data.liftStatusLaden(app, sitzung.server)
            launch(Dispatchers.Default) { _suchIndex.value = with(k) { suchIndex() } }
            lifteRechnen()
            launch {
                while (true) {
                    delay(60_000)
                    // Testgelände: Lifte, die die Bergbahn umschaltet, kommen vom Server
                    sitzung.server?.let { s -> at.skitag.android.data.liftStatusLaden(app, s).let { liftDatei = it } }
                    letzterLiftRechnen(erzwingen = true); lifteRechnen()
                }
            }
            if (sitzung.istFake) launch {
                at.skitag.android.data.FakeEinsaetze.bereit(app)
                at.skitag.android.data.FakeEinsaetze.stand.collect { lifteRechnen() }
            }
            launch { l.gruppe.collect { _gruppe.value = it } }
            launch { l.treffpunkt.collect { _treffpunkt.value = it } }
            launch { _freundesCode.value = l.freundesCode() }
            launch {
                // Den Treffpunkt kann jeder in der Gruppe ändern: beim Server alle 30 s nachsehen
                while (true) { l.treffpunktLaden(); if (sitzung.istFake) break; delay(30_000) }
            }
            l.starten()
        }
        wetterNeu()
    }

    fun wetterNeu() {
        viewModelScope.launch { _wetter.value = wetterLaden(getApplication()) }
    }

    val ich: Position? get() = sitzung.chip?.let { _positionen.value[it] }

    fun hinweisWeg() { _hinweis.value = false }

    // --- Freund dazuholen, Treffpunkt -------------------------------------------------------

    private val _treffpunkt = MutableStateFlow<at.skitag.android.data.Treffpunkt?>(null)
    val treffpunkt: StateFlow<at.skitag.android.data.Treffpunkt?> = _treffpunkt.asStateFlow()
    private val _freundesCode = MutableStateFlow<String?>(null)
    val freundesCode: StateFlow<String?> = _freundesCode.asStateFlow()

    suspend fun freundDazu(code: String): at.skitag.android.data.FreundErgebnis =
        live?.freundDazu(code) ?: at.skitag.android.data.FreundErgebnis.Offline

    /** Treffpunkt an einer Hütte oder einem Lift, Uhrzeit "12:30" oder null. null = aufheben */
    suspend fun treffpunktSetzen(ziel: at.skitag.android.data.Ziel?, zeit: String?): Boolean {
        val t = ziel?.let { at.skitag.android.data.Treffpunkt(it.typ, it.name, listOf(it.lat, it.lng), it.knoten, it.unter, zeit, sitzung.name) }
        return live?.treffpunktSetzen(t) ?: false
    }

    /** Den gespeicherten Treffpunkt wieder als Routen-Ziel */
    fun treffpunktZiel(): at.skitag.android.data.Ziel? {
        val t = _treffpunkt.value ?: return null
        return _suchIndex.value.firstOrNull { it.typ == t.type && it.name == t.name }
            ?: at.skitag.android.data.Ziel(t.type, t.name, t.sub, t.lat, t.lng, t.node ?: return null)
    }

    fun trackingStarten() {
        _hinweis.value = false
        zaehler?.starten(ich?.time ?: uhr.jetzt())
    }

    fun tagBeenden() { zaehler?.beenden() }

    // --- Gruppe vibrieren lassen (kein Notruf) ----------------------------------------------

    /** chip = null: ganze Gruppe. Mit Test-Code passiert nur die Rückmeldung. */
    suspend fun vibrieren(chip: String?): Boolean = withContext(Dispatchers.IO) {
        if (sitzung.istFake) return@withContext true
        val gruppe = sitzung.gruppe ?: return@withContext false
        val chips = if (chip != null) listOf(chip) else _gruppe.value?.members?.map { it.chip }.orEmpty()
        chips.all { c -> senden("/groups/$gruppe/signal", buildJsonObject { put("chip", c) }.toString()) }
    }

    // --- Notruf ------------------------------------------------------------------------------

    /** Nach 3 s Halten: Countdown, in dem man noch abbrechen kann (keine Fehlalarme). */
    fun notrufCountdown() {
        if (_notruf.value != Notruf.Aus) return
        countdown = viewModelScope.launch {
            for (s in 5 downTo 1) { _notruf.value = Notruf.Countdown(s); delay(1000) }
            notrufSenden()
        }
    }

    fun notrufAbbrechen() {
        countdown?.cancel()
        _notruf.value = Notruf.Aus
    }

    fun notrufSofort() {
        countdown?.cancel()
        viewModelScope.launch { notrufSenden() }
    }

    private suspend fun notrufSenden() {
        _notruf.value = Notruf.Sendet
        val p = ich
        if (sitzung.istFake) {
            delay(800)
            // Test: wie fake-ops.js landet der Notruf im Leitstand (gemeinsame Datei im Gerät, Code BERG27)
            val app = getApplication<Application>()
            val lat = p?.lat ?: 47.4239; val lng = p?.lng ?: 12.3693
            val id = at.skitag.android.data.FakeEinsaetze.neu(app, "sos", "app", sitzung.chip ?: sitzung.code, lat, lng, name = sitzung.name)
            fakeEinsatz = id
            val s = at.skitag.android.data.FakeEinsaetze.stand.value
            val helfer = s?.alarme?.firstOrNull { it.id == id }?.staff?.let { at.skitag.android.data.FakeEinsaetze.mitarbeiter(it) }
            _notruf.value = Notruf.Aktiv(abstandMeter = helfer?.let { at.skitag.android.data.abstand(lat, lng, it.lat, it.lng) })
            return
        }
        val antwort = sitzung.server!!.post("/sos", buildJsonObject { put("chip", sitzung.chip); put("lat", p?.lat); put("lng", p?.lng) }.toString())
        val o = antwort.json as? kotlinx.serialization.json.JsonObject
        serverNotruf = o?.get("id")?.jsonPrimitive?.contentOrNull
        val meter = o?.get("distance")?.jsonPrimitive?.doubleOrNull
        android.util.Log.i("SkiTag", "Notruf gesendet: ${antwort.status} $serverNotruf")
        _notruf.value = if (antwort.ok) Notruf.Aktiv(abstandMeter = meter) else Notruf.Fehler
    }

    private var fakeEinsatz: String? = null
    /** ID des Notrufs beim Server (POST /sos), damit „Mir geht's gut“ ihn dort zurücknimmt */
    private var serverNotruf: String? = null

    fun notrufBeenden() {
        _notruf.value = Notruf.Aus
        // Leitstand sieht: Gast hat den Notruf selbst beendet
        fakeEinsatz?.let { id -> viewModelScope.launch { at.skitag.android.data.FakeEinsaetze.aktion(id, "done", outcome = "cancelled") } }
        fakeEinsatz = null
        // Testgelände: Notruf beim Server zurücknehmen (DELETE /sos/:id wie cancelSOS in api.js),
        // sonst bleibt er im Leitstand offen
        serverNotruf?.let { id ->
            viewModelScope.launch { android.util.Log.i("SkiTag", "Notruf zurückgenommen: ${sitzung.server?.delete("/sos/$id")?.status} $id") }
        }
        serverNotruf = null
    }

    private fun senden(pfad: String, body: String): Boolean = runCatching {
        http.newCall(
            Request.Builder().url("$SERVER_URL$pfad")
                .header("Authorization", "Bearer ${sitzung.token}")
                .post(body.toRequestBody("application/json".toMediaType())).build(),
        ).execute().use { it.isSuccessful }
    }.getOrDefault(false)

    override fun onCleared() {
        live?.stoppen()
    }
}

/** Name eines Abzeichens oder einer Challenge aus den Texten (badge_<id> / ch_<id>) */
fun erlebnisName(c: android.content.Context, art: String, id: String): String? {
    val key = (if (art == "badge") "badge_" else "ch_") + id.replace(Regex("([A-Z])")) { "_" + it.value.lowercase() }
    val res = c.resources.getIdentifier(key, "string", c.packageName)
    return if (res == 0) null else c.getString(res)
}
