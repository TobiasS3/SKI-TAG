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
private data class Mitarbeiter(val id: String, val name: String, val lat: Double, val lng: Double)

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
            launch { l.positionen.collect { _positionen.value = it } }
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
            // Test: Abstand zum nächsten Mitarbeiter aus data/fake/staff.json (der echte Server schickt distance)
            val naechster = withContext(Dispatchers.IO) {
                val text = getApplication<Application>().assets.open("fake/staff.json").bufferedReader().readText()
                at.skitag.android.data.json.decodeFromString<List<Mitarbeiter>>(text)
            }.minOfOrNull { m -> if (p == null) Double.MAX_VALUE else at.skitag.android.data.abstand(p.lat, p.lng, m.lat, m.lng) }
            _notruf.value = Notruf.Aktiv(abstandMeter = naechster?.takeIf { it < Double.MAX_VALUE })
            return
        }
        val ok = withContext(Dispatchers.IO) {
            senden("/sos", buildJsonObject { put("chip", sitzung.chip); put("lat", p?.lat); put("lng", p?.lng) }.toString())
        }
        _notruf.value = if (ok) Notruf.Aktiv(null) else Notruf.Fehler
    }

    fun notrufBeenden() { _notruf.value = Notruf.Aus }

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
