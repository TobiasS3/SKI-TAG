package at.skitag.android.ui

import android.app.Activity
import android.content.Context
import android.content.res.Configuration
import java.util.Locale

/**
 * Deutsch oder Englisch (wie toggleLang in js/core/i18n.js). Die Wahl bleibt gespeichert;
 * ohne Wahl gilt die Sprache des Handys. Englische Texte: res/values-en/strings.xml.
 */
object Sprache {
    private const val KEY = "sprache"
    private fun prefs(c: Context) = c.getSharedPreferences("app", Context.MODE_PRIVATE)

    fun aktuell(c: Context): String =
        prefs(c).getString(KEY, null) ?: if (Locale.getDefault().language == "en") "en" else "de"

    /** Kontext mit der gewählten Sprache (in attachBaseContext) */
    fun anwenden(basis: Context): Context {
        val wahl = prefs(basis).getString(KEY, null) ?: return basis
        val locale = Locale.forLanguageTag(wahl)
        Locale.setDefault(locale)
        val conf = Configuration(basis.resources.configuration).apply { setLocale(locale) }
        return basis.createConfigurationContext(conf)
    }

    /** Umschalten und die Seite neu aufbauen (Anmeldung und Daten bleiben) */
    fun umschalten(activity: Activity) {
        val neu = if (aktuell(activity) == "de") "en" else "de"
        prefs(activity).edit().putString(KEY, neu).commit()
        activity.recreate()
    }
}
