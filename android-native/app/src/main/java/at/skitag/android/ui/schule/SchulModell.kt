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
import kotlinx.coroutines.delay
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
    val live: StateFlow<Map<String, KursLive>> = FakeSkikurs.live
    val routen: StateFlow<Map<String, SchulRoute>> = FakeRouten.routen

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

    fun anpiepsen(chips: List<String?>) = FakeSkikurs.anpiepsen(chips.filterNotNull())

    fun zaehlen(): Zaehlung {
        val g = gruppe
        val fehlen = kinder.filter { k -> (abstandZu(k.chip) ?: Double.MAX_VALUE) > (g?.radius ?: 150) }
        return Zaehlung(uhr.jetzt(), kinder.size - fehlen.size, kinder.size, fehlen.map { it.name }).also { zaehlungen.add(it) }
    }

    /** Bergbahn um Suche bitten (kein Notruf) */
    fun sucheAnfordern(kind: Schueler) = viewModelScope.launch {
        val p = pos(kind.chip) ?: return@launch
        FakeEinsaetze.neu(
            getApplication(), "search", "school", kind.chip!!, p.lat, p.lng, p.battery,
            name = kind.name, by = "${sitzung.name} (${gruppe?.name ?: ""})",
        )
    }

    suspend fun gruppeWechseln(kind: Schueler, nach: String): Antwort = FakeSchule.gruppeWechseln(schulId, kind.student, nach).also { aktualisieren() }

    suspend fun schuelerNeu(gruppe: String, name: String, alter: Int?, koennen: String, eltern: Eltern, chip: String?, hinweis: String?) =
        FakeSchule.schuelerNeu(schulId, gruppe, name, alter, koennen, eltern, chip, hinweis).also { aktualisieren() }

    suspend fun chipSetzen(kind: Schueler, chip: String?) = FakeSchule.chipSetzen(schulId, kind.student, chip).also { aktualisieren() }

    suspend fun zurueckgeben(leihId: String, chips: List<String>) = FakeSchule.zurueckgeben(schulId, leihId, chips, uhr.zeit()).also { aktualisieren() }

    suspend fun nachricht(text: String) = FakeSchule.nachricht(gruppeId ?: "", text, "${sitzung.name} (${gruppe?.name ?: ""})")

    fun letzteNachricht() = FakeSchule.stand.value?.nachrichten?.get(gruppeId)?.lastOrNull()

    fun zuruecksetzen() = viewModelScope.launch { FakeSchule.zuruecksetzen(getApplication()); aktualisieren() }

    private fun aktualisieren() { _schule.value = FakeSchule.schule(schulId) }

    // --- Route nachfahren ------------------------------------------------------------------------

    fun routenListe(gruppe: String = gruppeId ?: "") = FakeRouten.liste(gruppe)
    fun routeStarten(name: String) = FakeRouten.starten(gruppeId ?: "", name, gruppe?.teacher ?: sitzung.name)
    fun routeBeenden(id: String) = FakeRouten.beenden(id)
    fun laufStarten(id: String) = FakeRouten.laufStarten(id, kinder)
    fun laufBeenden(id: String) = FakeRouten.laufBeenden(id, kinder)
    fun routeLoeschen(id: String) = FakeRouten.loeschen(id)
    fun ergebnisse(r: SchulRoute, gruppe: String = r.group) =
        r.runs.lastOrNull()?.let { FakeRouten.ergebnisse(r, it, _schule.value?.groups?.get(gruppe)?.kids.orEmpty()) }.orEmpty()
}
