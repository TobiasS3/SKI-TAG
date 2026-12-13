package at.skitag.android.data

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/** Lädt die Skikarte einmal aus den App-Assets (kopiert aus data/skimap beim Bauen) und merkt sie sich. */
object Daten {
    private val sperre = Mutex()
    private var karte: SkiKarte? = null

    suspend fun karte(context: Context): SkiKarte = sperre.withLock {
        karte ?: withContext(Dispatchers.IO) {
            val text = context.assets.open("skimap/kitzski.json").bufferedReader().readText()
            SkiKarte(json.decodeFromString<SkiKartenDatei>(text))
        }.also { karte = it }
    }
}
