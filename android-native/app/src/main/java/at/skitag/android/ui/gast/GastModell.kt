package at.skitag.android.ui.gast

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import at.skitag.android.data.Daten
import at.skitag.android.data.GastLive
import at.skitag.android.data.Gruppe
import at.skitag.android.data.Position
import at.skitag.android.data.SERVER_URL
import at.skitag.android.data.Sitzung
import at.skitag.android.data.SkiKarte
import at.skitag.android.data.TagSpeicher
import at.skitag.android.data.TagStand
import at.skitag.android.data.TagZaehler
import at.skitag.android.data.Uhr
import at.skitag.android.data.Wetter
import at.skitag.android.data.http
import at.skitag.android.data.wetterLaden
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
                _meldung.tryEmit(app.getString(at.skitag.android.R.string.range_out, m.name, at.skitag.android.data.meterText(d)))
            } else if (d < r.meter * ZURUECK && draussen.remove(m.chip)) {
                _meldung.tryEmit(app.getString(at.skitag.android.R.string.range_back, m.name))
            }
        }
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
            launch { l.positionen.collect { _positionen.value = it; pruefen(it) } }
            launch { l.gruppe.collect { _gruppe.value = it } }
            l.starten()
        }
        wetterNeu()
    }

    fun wetterNeu() {
        viewModelScope.launch { _wetter.value = wetterLaden(getApplication()) }
    }

    val ich: Position? get() = sitzung.chip?.let { _positionen.value[it] }

    fun hinweisWeg() { _hinweis.value = false }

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
        val ok = withContext(Dispatchers.IO) {
            senden("/sos", buildJsonObject { put("chip", sitzung.chip); put("lat", p?.lat); put("lng", p?.lng) }.toString())
        }
        _notruf.value = if (ok) Notruf.Aktiv(null) else Notruf.Fehler
    }

    private var fakeEinsatz: String? = null

    fun notrufBeenden() {
        _notruf.value = Notruf.Aus
        // Leitstand sieht: Gast hat den Notruf selbst beendet
        fakeEinsatz?.let { id -> viewModelScope.launch { at.skitag.android.data.FakeEinsaetze.aktion(id, "done", outcome = "cancelled") } }
        fakeEinsatz = null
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
