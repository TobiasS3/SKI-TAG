// Gemeinsame Einstellungen. Die App selbst steht in app/build.gradle.kts.
plugins {
    alias(libs.plugins.android.application) apply false
    // Legt Kotlin 2.5 auf den Klassenpfad. AGP 9 baut Kotlin selbst ein und nimmt dann diese Version.
    alias(libs.plugins.kotlin.android) apply false
    alias(libs.plugins.kotlin.compose) apply false
    alias(libs.plugins.kotlin.serialization) apply false
}
