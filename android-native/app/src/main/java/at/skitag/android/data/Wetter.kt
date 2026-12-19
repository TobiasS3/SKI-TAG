package at.skitag.android.data

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.double
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.Request
import kotlin.math.roundToInt

data class Station(val name: String, val ele: Int, val temp: Int, val gefuehlt: Int?, val zustand: String)
data class Stunde(val zeit: String, val temp: Int, val zustand: String)

data class Wetter(
    val stationen: List<Station>,
    val wind: Int,
    val boeen: Int,
    val windRichtung: String,
    val schneeBerg: Int,
    val schneeTal: Int,
    val neuschnee: Int?,
    val nullgrad: Int?,
    val sonnenaufgang: String?,
    val sonnenuntergang: String?,
    val uv: Double?,
    val stunden: List<Stunde>,
    val quelle: String,
    val stand: String,
    /** true = keine Verbindung, Beispieldaten aus data/fake/weather.json */
    val beispiel: Boolean,
    val lawine: Lawine? = null,
) {
    /** Bergstation (Hahnenkamm) wie im Browser: Referenz für Wind, Schnee und Stunden */
    val berg: Station get() = stationen.getOrElse(1) { stationen.first() }
}

/**
 * Lawinenbericht Tirol (wie loadAvalanche in weather.js). aktuell = false: kein gültiger Bericht
 * (Sommer, Herbst) – dann zeigt die App keinen alten Wert als aktuell an.
 */
@Serializable
data class Lawine(
    val level: Int = 0,
    val levelAbove: Int = 0,
    val treeline: Int? = null,
    val problems: List<String> = emptyList(),
    val aktuell: Boolean = true,
    val region: String? = null,
    val veroeffentlicht: String? = null,
)

private val LAWINEN_REGIONEN = listOf("AT-07-17-02", "AT-07-18")
private val STUFEN = mapOf("low" to 1, "moderate" to 2, "considerable" to 3, "high" to 4, "very_high" to 5)

/** Bericht vom Lawinenwarndienst Tirol holen; null = nicht erreichbar */
fun lawineLaden(sprache: String): Lawine? = runCatching {
    val text = http.newCall(Request.Builder().url("https://static.avalanche.report/bulletins/latest/AT-07_${sprache}_CAAMLv6.json").build())
        .execute().use { check(it.isSuccessful); it.body.string() }
    val unsere = json.parseToJsonElement(text).jsonObject.arr("bulletins").map { it.jsonObject }
        .filter { b -> b.arr("regions").any { it.jsonObject["regionID"]?.jsonPrimitive?.content in LAWINEN_REGIONEN } }
    if (unsere.isEmpty()) return@runCatching null
    var unten = 0; var oben = 0; var grenze: String? = null
    val probleme = linkedSetOf<String>()
    for (b in unsere) {
        for (d in b.arr("dangerRatings")) {
            val o = d.jsonObject
            val v = STUFEN[o["mainValue"]?.jsonPrimitive?.content] ?: 0
            val hoehe = o["elevation"]?.jsonObject
            val lower = hoehe?.get("lowerBound")?.jsonPrimitive?.content
            val upper = hoehe?.get("upperBound")?.jsonPrimitive?.content
            when {
                lower != null -> { oben = maxOf(oben, v); grenze = lower }
                upper != null -> { unten = maxOf(unten, v); grenze = upper }
                else -> { unten = maxOf(unten, v); oben = maxOf(oben, v) }
            }
        }
        (b["avalancheProblems"] as? JsonArray)?.forEach { p -> p.jsonObject["problemType"]?.jsonPrimitive?.content?.let(probleme::add) }
    }
    val erster = unsere.first()
    val ende = erster.obj("validTime")["endTime"]!!.jsonPrimitive.content
    Lawine(
        level = unten, levelAbove = if (oben > 0) oben else unten, treeline = grenze?.toIntOrNull(), problems = probleme.toList(),
        aktuell = java.time.OffsetDateTime.parse(ende).toInstant().isAfter(java.time.Instant.now()),
        region = erster.arr("regions").map { it.jsonObject }.firstOrNull { it["regionID"]?.jsonPrimitive?.content in LAWINEN_REGIONEN }?.get("name")?.jsonPrimitive?.content,
        veroeffentlicht = erster["publicationTime"]?.jsonPrimitive?.content?.take(10),
    )
}.getOrNull()

/** Messpunkte vom Tal bis zum Gipfel, wie STATIONS in js/services/weather.js */
private data class Messpunkt(val name: String, val lat: Double, val lng: Double, val ele: Int)

private val MESSPUNKTE = listOf(
    Messpunkt("Kitzbühel", 47.4467, 12.3925, 762),
    Messpunkt("Hahnenkamm", 47.4268, 12.3725, 1712),
    Messpunkt("Resterhöhe", 47.3130, 12.3862, 1894),
    Messpunkt("Pengelstein", 47.3906, 12.3480, 1938),
    Messpunkt("Kitzbüheler Horn", 47.4752, 12.4293, 1996),
)
private val RICHTUNGEN = listOf("N", "NO", "O", "SO", "S", "SW", "W", "NW")

/** WMO-Wettercode → unsere Symbole (condition() in weather.js) */
fun zustand(code: Int): String = when {
    code <= 1 -> "sun"
    code == 2 -> "partly"
    code == 3 -> "cloud"
    code == 45 || code == 48 -> "fog"
    code in 71..77 || code == 85 || code == 86 -> "snow"
    code >= 95 -> "storm"
    code >= 51 -> "rain"
    else -> "cloud"
}

/** Live von Open-Meteo (frei, ohne Schlüssel, ohne Cookies). Ohne Internet: Beispieldaten. */
suspend fun wetterLaden(context: Context): Wetter = withContext(Dispatchers.IO) {
    val w = runCatching { liveWetter() }.getOrElse { beispielWetter(context) }
    if (w.beispiel) w else w.copy(lawine = lawineLaden(if (java.util.Locale.getDefault().language == "en") "en" else "de"))
}

private fun liveWetter(): Wetter {
    val url = "https://api.open-meteo.com/v1/forecast".toHttpUrl().newBuilder()
        .addQueryParameter("latitude", MESSPUNKTE.joinToString(",") { it.lat.toString() })
        .addQueryParameter("longitude", MESSPUNKTE.joinToString(",") { it.lng.toString() })
        .addQueryParameter("elevation", MESSPUNKTE.joinToString(",") { it.ele.toString() })
        .addQueryParameter("current", "temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,snow_depth")
        .addQueryParameter("hourly", "temperature_2m,weather_code,snowfall,freezing_level_height")
        .addQueryParameter("daily", "sunrise,sunset,uv_index_max")
        .addQueryParameter("timezone", "Europe/Vienna")
        .addQueryParameter("past_days", "1")
        .addQueryParameter("forecast_days", "2")
        .build()
    val text = http.newCall(Request.Builder().url(url).build()).execute().use { res ->
        check(res.isSuccessful) { "Wetter: ${res.code}" }
        res.body.string()
    }
    val alle = json.parseToJsonElement(text).let { if (it is JsonArray) it.map { e -> e.jsonObject } else listOf(it.jsonObject) }
    val berg = alle[1]
    val jetzt = berg.obj("current")
    val stunden = berg.obj("hourly")
    val zeiten = stunden.arr("time").map { it.jsonPrimitive.content }
    val jetztZeit = jetzt["time"]!!.jsonPrimitive.content
    val idx = zeiten.indexOfFirst { it.take(13) == jetztZeit.take(13) }.coerceAtLeast(0)
    val schneefall = stunden.arr("snowfall").map { it.jsonPrimitive.doubleOrNull ?: 0.0 }
    val neu = schneefall.subList(maxOf(0, idx - 24), minOf(schneefall.size, idx + 1)).sum()
    val tage = berg.obj("daily")
    val heute = tage.arr("time").indexOfFirst { it.jsonPrimitive.content == jetztZeit.take(10) }.coerceAtLeast(0)

    return Wetter(
        stationen = MESSPUNKTE.mapIndexed { i, m ->
            val c = alle[i].obj("current")
            Station(
                m.name, m.ele, c.num("temperature_2m").roundToInt(), c.num("apparent_temperature").roundToInt(),
                zustand(c["weather_code"]!!.jsonPrimitive.int),
            )
        },
        wind = jetzt.num("wind_speed_10m").roundToInt(),
        boeen = jetzt.num("wind_gusts_10m").roundToInt(),
        windRichtung = RICHTUNGEN[((jetzt.num("wind_direction_10m") / 45).roundToInt()) % 8],
        schneeBerg = (jetzt.num("snow_depth") * 100).roundToInt(),
        schneeTal = (alle[0].obj("current").num("snow_depth") * 100).roundToInt(),
        neuschnee = neu.roundToInt(),
        nullgrad = stunden.arr("freezing_level_height").getOrNull(idx)?.jsonPrimitive?.doubleOrNull?.let { (it / 50).roundToInt() * 50 },
        sonnenaufgang = tage.arr("sunrise").getOrNull(heute)?.jsonPrimitive?.content?.substring(11, 16),
        sonnenuntergang = tage.arr("sunset").getOrNull(heute)?.jsonPrimitive?.content?.substring(11, 16),
        uv = tage.arr("uv_index_max").getOrNull(heute)?.jsonPrimitive?.doubleOrNull,
        stunden = (0 until 6).map { idx + 1 + it * 2 }.filter { it < zeiten.size }.map { i ->
            Stunde(
                zeiten[i].substring(11, 16),
                stunden.arr("temperature_2m")[i].jsonPrimitive.double.roundToInt(),
                zustand(stunden.arr("weather_code")[i].jsonPrimitive.int),
            )
        },
        quelle = "Open-Meteo",
        stand = jetztZeit.substring(11, 16),
        beispiel = false,
    )
}

private fun JsonObject.obj(k: String) = this[k]!!.jsonObject
private fun JsonObject.arr(k: String) = this[k]!!.jsonArray
private fun JsonObject.num(k: String) = (this[k] as JsonElement).jsonPrimitive.doubleOrNull ?: 0.0

@Serializable
private data class FakeWetter(
    val stations: List<FakeStation>,
    val wind: FakeWind,
    val snow: FakeSchnee,
    val freezingLevel: Int? = null,
    val sunrise: String? = null,
    val sunset: String? = null,
    val hourly: List<FakeStunde> = emptyList(),
    val avalanche: Lawine? = null,
)

@Serializable private data class FakeStation(val name: String, val ele: Int, val temp: Int, val condition: String)
@Serializable private data class FakeWind(val speed: Int, val gusts: Int, val dir: String)
@Serializable private data class FakeSchnee(val mountain: Int, val valley: Int, val fresh: Int? = null)
@Serializable private data class FakeStunde(val time: String, val temp: Int, val condition: String)

private fun beispielWetter(context: Context): Wetter {
    val f = json.decodeFromString<FakeWetter>(context.assets.open("fake/weather.json").bufferedReader().readText())
    return Wetter(
        stationen = f.stations.map { Station(it.name, it.ele, it.temp, null, it.condition) },
        wind = f.wind.speed, boeen = f.wind.gusts, windRichtung = f.wind.dir,
        schneeBerg = f.snow.mountain, schneeTal = f.snow.valley, neuschnee = f.snow.fresh,
        nullgrad = f.freezingLevel, sonnenaufgang = f.sunrise, sonnenuntergang = f.sunset, uv = null,
        stunden = f.hourly.map { Stunde(it.time, it.temp, it.condition) },
        quelle = "Beispieldaten", stand = "", beispiel = true, lawine = f.avalanche,
    )
}
