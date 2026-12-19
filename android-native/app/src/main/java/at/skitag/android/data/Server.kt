package at.skitag.android.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.sse.EventSource
import okhttp3.sse.EventSourceListener
import okhttp3.sse.EventSources

/**
 * Anfragen an den echten Server (Testgelände oder später die Bergbahn), wie fetch() mit authHeaders() in api.js.
 * Alles läuft im IO-Thread; Fehler geben null bzw. false zurück, die Oberfläche zeigt dann ihre eigene Meldung.
 */
class Server(private val token: String?) {
    private fun anfrage(pfad: String) = Request.Builder().url("$SERVER_URL$pfad").apply {
        token?.let { header("Authorization", "Bearer $it") }
    }

    private suspend fun <T> los(req: Request, lesen: (Response) -> T): T? = withContext(Dispatchers.IO) {
        runCatching { http.newCall(req).execute().use(lesen) }.getOrNull()
    }

    /** GET → JSON oder null */
    suspend fun holen(pfad: String): JsonElement? = los(anfrage(pfad).build()) { r ->
        if (r.isSuccessful) json.parseToJsonElement(r.body.string()) else null
    }

    /** GET → in eine Klasse lesen */
    suspend inline fun <reified T> holenAls(pfad: String): T? =
        holen(pfad)?.let { runCatching { json.decodeFromJsonElement<T>(it) }.getOrNull() }

    /** POST/PUT/DELETE mit JSON. Antwort: Status und JSON (falls vorhanden) */
    suspend fun senden(methode: String, pfad: String, body: String? = null): Antwort = los(
        anfrage(pfad).method(methode, body?.toRequestBody("application/json".toMediaType())
            ?: if (methode == "DELETE") null else "{}".toRequestBody("application/json".toMediaType())).build(),
    ) { r ->
        val text = r.body.string()
        Antwort(r.code, if (text.isBlank()) null else runCatching { json.parseToJsonElement(text) }.getOrNull())
    } ?: Antwort(0, null)

    suspend fun post(pfad: String, body: String = "{}") = senden("POST", pfad, body)
    suspend fun put(pfad: String, body: String) = senden("PUT", pfad, body)
    suspend fun delete(pfad: String) = senden("DELETE", pfad)

    /**
     * Live-Strom (Server-Sent Events). SSE kann keinen Header schicken: erst ein Ticket holen
     * (POST /stream-ticket, 5 min gültig), dann verbinden. Bricht die Leitung ab, nach 5 s mit neuem Ticket wieder.
     * Gibt eine Funktion zum Beenden zurück.
     */
    fun strom(pfad: String, scope: kotlinx.coroutines.CoroutineScope, bei: (String) -> Unit): () -> Unit {
        var aus = false
        var quelle: EventSource? = null
        fun verbinden() {
            scope.launch2 {
                val ticket = post("/stream-ticket").json?.jsonObject?.get("ticket")?.jsonPrimitive?.content
                if (aus) return@launch2
                if (ticket == null) { kotlinx.coroutines.delay(5000); if (!aus) verbinden(); return@launch2 }
                val trenner = if (pfad.contains('?')) '&' else '?'
                quelle = EventSources.createFactory(http).newEventSource(
                    Request.Builder().url("$SERVER_URL$pfad${trenner}ticket=$ticket").build(),
                    object : EventSourceListener() {
                        override fun onEvent(eventSource: EventSource, id: String?, type: String?, data: String) { if (!aus) bei(data) }
                        override fun onFailure(eventSource: EventSource, t: Throwable?, response: Response?) {
                            if (!aus) scope.launch2 { kotlinx.coroutines.delay(5000); if (!aus) verbinden() }
                        }
                    },
                )
            }
        }
        verbinden()
        return { aus = true; quelle?.cancel() }
    }

    data class Antwort(val status: Int, val json: JsonElement?) {
        val ok: Boolean get() = status in 200..299
    }
}

private fun kotlinx.coroutines.CoroutineScope.launch2(block: suspend kotlinx.coroutines.CoroutineScope.() -> Unit) =
    launch(Dispatchers.IO, block = block)

/** Server für diese Sitzung, null bei Test-Codes (dann Fake-Daten) */
val Sitzung.server: Server? get() = token?.let { Server(it) }
