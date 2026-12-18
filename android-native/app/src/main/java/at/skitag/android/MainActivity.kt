package at.skitag.android

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.foundation.background
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import at.skitag.android.data.Rolle
import at.skitag.android.data.Sitzung
import at.skitag.android.data.SitzungsSpeicher
import at.skitag.android.ui.SkiTagTheme
import at.skitag.android.ui.gast.GastAnsicht
import at.skitag.android.ui.login.LoginAnsicht
import at.skitag.android.ui.bergbahn.BergbahnAnsicht
import at.skitag.android.ui.rolle.RollenPlatzhalter
import at.skitag.android.ui.schule.BueroAnsicht
import at.skitag.android.ui.schule.SchulAnsicht
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import org.maplibre.android.MapLibre

class MainActivity : ComponentActivity() {
    override fun attachBaseContext(newBase: android.content.Context) {
        super.attachBaseContext(at.skitag.android.ui.Sprache.anwenden(newBase))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        MapLibre.getInstance(this)
        val speicher = SitzungsSpeicher(applicationContext)
        setContent {
            SkiTagTheme {
                SkiTagApp(speicher)
            }
        }
    }
}

private object Ziel {
    const val LOGIN = "login"
    const val GAST = "gast"
    const val ROLLE = "rolle"
    const val BERGBAHN = "bergbahn"
    const val SCHULE = "schule"
    const val BUERO = "buero"
}

private fun zielFuer(s: Sitzung?) = when (s?.rolleEnum) {
    null -> Ziel.LOGIN
    Rolle.GUEST -> Ziel.GAST
    Rolle.STAFF -> Ziel.BERGBAHN
    Rolle.TEACHER, Rolle.PRIVATE -> Ziel.SCHULE
    Rolle.OFFICE -> Ziel.BUERO
    else -> Ziel.ROLLE
}

/** Eine App für alle: Der Code beim Login bestimmt die Ansicht. */
@Composable
fun SkiTagApp(speicher: SitzungsSpeicher) {
    val sitzung by speicher.sitzung.collectAsState(initial = null)
    var start by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) {
        // Erst nachsehen, ob schon jemand angemeldet ist, dann die erste Seite wählen
        start = zielFuer(speicher.sitzung.first())
    }
    val ziel = start ?: run {
        Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background))
        return
    }
    val nav = rememberNavController()
    val scope = rememberCoroutineScope()
    val abmelden: () -> Unit = {
        scope.launch {
            speicher.abmelden()
            nav.navigate(Ziel.LOGIN) { popUpTo(0) { inclusive = true } }
        }
    }

    NavHost(nav, startDestination = ziel) {
        composable(Ziel.LOGIN) {
            LoginAnsicht(onAngemeldet = { s ->
                scope.launch {
                    speicher.speichern(s)
                    nav.navigate(zielFuer(s)) { popUpTo(0) { inclusive = true } }
                }
            })
        }
        composable(Ziel.GAST) {
            sitzung?.let { GastAnsicht(it, onAbmelden = abmelden) }
        }
        composable(Ziel.BERGBAHN) {
            sitzung?.let { BergbahnAnsicht(it, onAbmelden = abmelden) }
        }
        composable(Ziel.SCHULE) {
            sitzung?.let { SchulAnsicht(it, onAbmelden = abmelden) }
        }
        composable(Ziel.BUERO) {
            sitzung?.let { BueroAnsicht(it, onAbmelden = abmelden) }
        }
        composable(Ziel.ROLLE) {
            sitzung?.let { RollenPlatzhalter(it, onAbmelden = abmelden) }
        }
    }
}
