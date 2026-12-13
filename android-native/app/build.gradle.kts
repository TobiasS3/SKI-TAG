import org.gradle.api.file.ConfigurableFileCollection
import org.gradle.api.file.DirectoryProperty

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

android {
    namespace = "at.skitag.android"
    compileSdk {
        version = release(37) { minorApiLevel = 1 }
    }

    defaultConfig {
        // Eigene Kennung, damit die App neben der Capacitor-App (at.skitag.app) installiert bleibt
        applicationId = "at.skitag.android"
        minSdk = 26
        targetSdk = 37
        versionCode = 1
        versionName = "0.1.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
    }

    androidResources {
        // Kacheln und JSON nicht nochmal packen
        noCompress += listOf("webp", "json")
    }
}

/**
 * Daten nicht doppelt pflegen: Beim Bauen kommen Pisten, Fake-Daten und Winterkacheln
 * direkt aus dem Hauptordner des Repos (data/ und assets/terrain/) in die App.
 */
abstract class SkiDatenKopieren : DefaultTask() {
    @get:InputFiles
    abstract val quellen: ConfigurableFileCollection

    @get:Internal
    abstract val wurzel: DirectoryProperty

    @get:OutputDirectory
    abstract val ziel: DirectoryProperty

    @TaskAction
    fun kopieren() {
        val aus = wurzel.get().asFile
        val nach = ziel.get().asFile
        nach.deleteRecursively()
        listOf("data/fake", "data/skimap", "assets/terrain").forEach { teil ->
            val quelle = aus.resolve(teil)
            check(quelle.isDirectory) { "$teil fehlt im Repo-Ordner $aus" }
            quelle.copyRecursively(nach.resolve(teil.substringAfter('/')), overwrite = true)
        }
    }
}

val repo = rootProject.layout.projectDirectory.dir("..")
val skiDaten = tasks.register<SkiDatenKopieren>("skiDatenKopieren") {
    wurzel.set(repo)
    quellen.from(repo.dir("data/fake"), repo.dir("data/skimap"), repo.dir("assets/terrain"))
}

androidComponents {
    onVariants { variant ->
        variant.sources.assets?.addGeneratedSourceDirectory(skiDaten, SkiDatenKopieren::ziel)
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.navigation.compose)
    implementation(libs.androidx.datastore.preferences)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.ui.graphics)
    implementation(libs.compose.ui.tooling.preview)
    implementation(libs.compose.material3)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.okhttp)
    implementation(libs.okhttp.sse)
    implementation(libs.maplibre)
    debugImplementation(libs.compose.ui.tooling)
}
