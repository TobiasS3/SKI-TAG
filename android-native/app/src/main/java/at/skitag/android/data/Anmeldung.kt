package at.skitag.android.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.time.LocalDate
import java.time.ZoneId
import java.util.concurrent.TimeUnit

/** Wo der echte Server läuft (wie serverUrl in js/config.js). */
const val SERVER_URL = "https://skitag.tailde7e0d.ts.net:8443"

val http: OkHttpClient by lazy {
    OkHttpClient.Builder()
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .build()
}

sealed interface LoginErgebnis {
    data class Ok(val sitzung: Sitzung) : LoginErgebnis
    data object NameFalsch : LoginErgebnis
    data object Unbekannt : LoginErgebnis
    data object Gesperrt : LoginErgebnis
    data object Offline : LoginErgebnis
}

/** Mitternacht (Ortszeit) nach heute: Bis dahin gilt der Zugang. */
fun mitternacht(): Long =
    LocalDate.now().plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()

/** Nur Buchstaben, Leerzeichen, Bindestrich, wie cleanName() in api.js */
private fun sauberName(name: String) = name.trim().replace(Regex("\\s+"), " ").take(30)

/**
 * Code + Vorname prüfen. Zuerst die Test-Codes aus data/fake/codes.json (die nehmen jeden Namen),
 * sonst der echte Server (POST /login aus server/API.md).
 */
suspend fun anmelden(context: Context, codeRoh: String, name: String): LoginErgebnis = withContext(Dispatchers.IO) {
    val code = codeRoh.uppercase().filter { it.isLetterOrDigit() }
    val codes = json.decodeFromString<List<CodeEintrag>>(context.assets.open("fake/codes.json").bufferedReader().readText())
    codes.firstOrNull { it.code == code }?.let { c ->
        return@withContext LoginErgebnis.Ok(
            Sitzung(
                rolle = c.role, name = sauberName(name), code = code, chip = c.chip, gruppe = c.group,
                schule = c.school, mietstelle = c.rental, gueltigBis = mitternacht(), mitarbeiter = c.staff,
            ),
        )
    }
    serverAnmelden(code, sauberName(name))
}

private fun serverAnmelden(code: String, name: String): LoginErgebnis {
    val body = buildJsonObject { put("code", code); put("name", name) }.toString()
        .toRequestBody("application/json".toMediaType())
    val req = Request.Builder().url("$SERVER_URL/login").post(body).build()
    return try {
        http.newCall(req).execute().use { res ->
            when {
                res.code == 403 -> LoginErgebnis.NameFalsch
                res.code == 429 -> LoginErgebnis.Gesperrt
                !res.isSuccessful -> LoginErgebnis.Unbekannt
                else -> {
                    val o = json.parseToJsonElement(res.body.string()) as JsonObject
                    fun f(k: String) = o[k]?.jsonPrimitive?.contentOrNull
                    val rolle = f("role") ?: return LoginErgebnis.Unbekannt
                    // Schüler und Eltern haben keinen App-Zugang (Entscheidung 6.12.2026)
                    if (Rolle.aus(rolle) == null) return LoginErgebnis.Unbekannt
                    LoginErgebnis.Ok(
                        Sitzung(
                            rolle = rolle, name = f("name") ?: name, code = code, chip = f("chip"),
                            gruppe = f("group"), schule = f("school"), token = f("token"), gueltigBis = mitternacht(), mitarbeiter = f("staff"),
                        ),
                    )
                }
            }
        }
    } catch (_: IOException) {
        LoginErgebnis.Offline
    }
}

private val Context.speicher by preferencesDataStore("skitag")
private val SITZUNG = stringPreferencesKey("sitzung")

/** Die Sitzung im Gerät (DataStore). Nach Mitternacht ist sie automatisch weg. */
class SitzungsSpeicher(private val context: Context) {
    val sitzung: Flow<Sitzung?> = context.speicher.data.map { p ->
        p[SITZUNG]?.let { runCatching { json.decodeFromString<Sitzung>(it) }.getOrNull() }
            ?.takeIf { it.gueltigBis > System.currentTimeMillis() }
    }

    suspend fun speichern(s: Sitzung) {
        context.speicher.edit { it[SITZUNG] = json.encodeToString(Sitzung.serializer(), s) }
    }

    suspend fun abmelden() {
        context.speicher.edit { it.remove(SITZUNG) }
    }
}

@Serializable
private data class GespeicherterTag(val code: String, val gueltigBis: Long, val stand: TagStand)

private val TAG = stringPreferencesKey("tag")

/**
 * „Mein Tag“ im Gerät. Bleibt beim Abmelden liegen (so verspricht es der Abmelde-Text)
 * und gilt nur für denselben Code bis Mitternacht.
 */
class TagSpeicher(private val context: Context) {
    suspend fun laden(code: String): TagStand? = context.speicher.data.first()[TAG]
        ?.let { runCatching { json.decodeFromString<GespeicherterTag>(it) }.getOrNull() }
        ?.takeIf { it.code == code && it.gueltigBis > System.currentTimeMillis() }
        ?.stand

    suspend fun speichern(code: String, stand: TagStand) {
        val text = json.encodeToString(GespeicherterTag.serializer(), GespeicherterTag(code, mitternacht(), stand))
        context.speicher.edit { it[TAG] = text }
    }
}
