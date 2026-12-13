package at.skitag.android.ui.karte

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import at.skitag.android.data.Position
import at.skitag.android.data.SkiKarte
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.geometry.LatLngBounds
import org.maplibre.android.geometry.LatLngQuad
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapLibreMapOptions
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.expressions.Expression
import org.maplibre.android.style.layers.LineLayer
import org.maplibre.android.style.layers.Property
import org.maplibre.android.style.layers.PropertyFactory
import org.maplibre.android.style.layers.SymbolLayer
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.android.style.sources.ImageSource
import org.maplibre.geojson.Feature
import org.maplibre.geojson.FeatureCollection
import org.maplibre.geojson.LineString
import org.maplibre.geojson.Point
import kotlin.math.roundToInt

/** Wer auf der Karte steht: Chip, Anfangsbuchstabe, Farbe, ob es „Sie“ sind. */
data class Markierung(val chip: String, val name: String, val farbe: Int, val ich: Boolean, val pos: Position)

/** Ein Wunsch an die Kamera: „Zeig mir diesen Punkt“. nr ändert sich bei jedem neuen Wunsch. */
data class KameraZiel(val lat: Double, val lng: Double, val zoom: Double = 14.5, val nr: Long = System.nanoTime())

private const val MITTE_LAT = 47.428
private const val MITTE_LNG = 12.372

/** Tobis Winterkarte (assets/terrain, vorgemalt) als lokale Kacheln, Pisten und Lifte aus der Skikarte. */
private fun stilJson(): String = """
{
  "version": 8,
  "sources": {
    "winter": {
      "type": "raster",
      "tiles": ["asset://terrain/{z}/{x}/{y}.webp"],
      "tileSize": 256,
      "minzoom": 11,
      "maxzoom": 15,
      "bounds": [12.27017, 47.25093, 12.49549, 47.50728]
    }
  },
  "layers": [
    { "id": "hintergrund", "type": "background", "paint": { "background-color": "#eef1f6" } },
    { "id": "winter", "type": "raster", "source": "winter", "paint": { "raster-fade-duration": 0 } }
  ]
}
""".trimIndent()

private fun hex(c: androidx.compose.ui.graphics.Color) =
    String.format("#%06X", 0xFFFFFF and android.graphics.Color.argb((c.alpha * 255).roundToInt(), (c.red * 255).roundToInt(), (c.green * 255).roundToInt(), (c.blue * 255).roundToInt()))

@Composable
fun WinterKarte(
    karte: SkiKarte,
    markierungen: List<Markierung>,
    kameraZiel: KameraZiel?,
    modifier: Modifier = Modifier,
    obenFrei: Int = 0,
    untenFrei: Int = 0,
) {
    val context = LocalContext.current
    val dichte = LocalDensity.current.density
    val lebenszyklus = LocalLifecycleOwner.current.lifecycle
    var stil by remember { mutableStateOf<Style?>(null) }
    var kartenObjekt by remember { mutableStateOf<MapLibreMap?>(null) }

    val mapView = remember {
        MapView(
            context,
            MapLibreMapOptions.createFromAttributes(context)
                .camera(CameraPosition.Builder().target(LatLng(MITTE_LAT, MITTE_LNG)).zoom(13.0).build())
                .minZoomPreference(11.0)
                .maxZoomPreference(16.0)
                .attributionEnabled(false)
                .logoEnabled(false)
                .compassEnabled(false)
                .rotateGesturesEnabled(false)
                .tiltGesturesEnabled(false),
        ).apply {
            onCreate(null)
            getMapAsync { map ->
                kartenObjekt = map
                // Nicht aus dem Skigebiet rausschieben (großzügiger Rand)
                map.setLatLngBoundsForCameraTarget(LatLngBounds.from(47.52, 12.52, 47.24, 12.24))
                map.setStyle(Style.Builder().fromJson(stilJson())) { s ->
                    umlandDazu(s)
                    pistenDazu(s, karte)
                    s.addSource(GeoJsonSource("leute"))
                    s.addLayer(
                        SymbolLayer("leute", "leute").withProperties(
                            PropertyFactory.iconImage(Expression.get("bild")),
                            PropertyFactory.iconAllowOverlap(true),
                            PropertyFactory.iconIgnorePlacement(true),
                            PropertyFactory.symbolSortKey(Expression.get("reihe")),
                        ),
                    )
                    stil = s
                }
            }
        }
    }

    // MapView braucht die Lebenszyklus-Aufrufe der Activity
    DisposableEffect(lebenszyklus) {
        val beobachter = LifecycleEventObserver { _, e ->
            when (e) {
                Lifecycle.Event.ON_START -> mapView.onStart()
                Lifecycle.Event.ON_RESUME -> mapView.onResume()
                Lifecycle.Event.ON_PAUSE -> mapView.onPause()
                Lifecycle.Event.ON_STOP -> mapView.onStop()
                else -> Unit
            }
        }
        lebenszyklus.addObserver(beobachter)
        onDispose {
            lebenszyklus.removeObserver(beobachter)
            mapView.onPause(); mapView.onStop(); mapView.onDestroy()
        }
    }

    // Abstand oben/unten (Leiste und Tabs liegen über der Karte)
    LaunchedEffect(kartenObjekt, obenFrei, untenFrei) {
        kartenObjekt?.moveCamera(CameraUpdateFactory.paddingTo(0.0, obenFrei.toDouble(), 0.0, untenFrei.toDouble()))
    }

    LaunchedEffect(stil, markierungen) {
        val s = stil ?: return@LaunchedEffect
        val features = markierungen.map { m ->
            val bild = "p-${m.chip}-${m.ich}"
            if (s.getImage(bild) == null) s.addImage(bild, markerBild(m, dichte))
            Feature.fromGeometry(Point.fromLngLat(m.pos.lng, m.pos.lat)).apply {
                addStringProperty("bild", bild)
                addNumberProperty("reihe", if (m.ich) 1 else 0)
            }
        }
        (s.getSource("leute") as? GeoJsonSource)?.setGeoJson(FeatureCollection.fromFeatures(features))
    }

    LaunchedEffect(kartenObjekt, kameraZiel) {
        val ziel = kameraZiel ?: return@LaunchedEffect
        kartenObjekt?.animateCamera(CameraUpdateFactory.newLatLngZoom(LatLng(ziel.lat, ziel.lng), ziel.zoom), 700)
    }

    AndroidView({ mapView }, modifier)
}

/** Umland außerhalb der Winterkarte: weich und blass, damit beim Rauszoomen kein leerer Rand bleibt */
private fun umlandDazu(s: Style) {
    // surround.json: [[46.80006, 11.95312], [47.98992, 13.00781]]
    val quad = LatLngQuad(
        LatLng(47.98992, 11.95312), LatLng(47.98992, 13.00781),
        LatLng(46.80006, 13.00781), LatLng(46.80006, 11.95312),
    )
    runCatching {
        s.addSource(ImageSource("umland", quad, java.net.URI("asset://terrain/surround.webp")))
        s.addLayerBelow(
            org.maplibre.android.style.layers.RasterLayer("umland", "umland").withProperties(PropertyFactory.rasterOpacity(0.55f)),
            "winter",
        )
    }
}

/** Pisten nach Farbe und Lifte als Linien (wie js/map/layers.js, ohne Beschriftung) */
private fun pistenDazu(s: Style, karte: SkiKarte) {
    val pisten = karte.edges.filter { it.kind == "piste" }.map { e ->
        Feature.fromGeometry(LineString.fromLngLats(e.coords.map { Point.fromLngLat(it[1], it[0]) })).apply {
            addStringProperty("farbe", hex(at.skitag.android.ui.SkiFarben.piste(karte.pistenFarbe(e.ref))))
            addBooleanProperty("route", karte.pistenFarbe(e.ref) == "freeride")
        }
    }
    val lifte = karte.daten.lifts.filter { it.coords.size > 1 }.map { l ->
        Feature.fromGeometry(LineString.fromLngLats(l.coords.map { Point.fromLngLat(it[1], it[0]) }))
    }
    s.addSource(GeoJsonSource("pisten", FeatureCollection.fromFeatures(pisten)))
    s.addSource(GeoJsonSource("lifte", FeatureCollection.fromFeatures(lifte)))
    val breite = Expression.interpolate(Expression.linear(), Expression.zoom(), Expression.stop(11, 1.2f), Expression.stop(13, 2.5f), Expression.stop(16, 5f))
    s.addLayer(
        LineLayer("pisten-rand", "pisten").withProperties(
            PropertyFactory.lineColor("#ffffff"),
            PropertyFactory.lineWidth(Expression.interpolate(Expression.linear(), Expression.zoom(), Expression.stop(11, 2f), Expression.stop(13, 4.5f), Expression.stop(16, 8f))),
            PropertyFactory.lineOpacity(0.8f),
            PropertyFactory.lineCap(Property.LINE_CAP_ROUND),
            PropertyFactory.lineJoin(Property.LINE_JOIN_ROUND),
        ),
    )
    s.addLayer(
        LineLayer("pisten", "pisten").withProperties(
            PropertyFactory.lineColor(Expression.get("farbe")),
            PropertyFactory.lineWidth(breite),
            PropertyFactory.lineCap(Property.LINE_CAP_ROUND),
            PropertyFactory.lineJoin(Property.LINE_JOIN_ROUND),
        ),
    )
    s.addLayer(
        LineLayer("lifte", "lifte").withProperties(
            PropertyFactory.lineColor("#0e0e10"),
            PropertyFactory.lineWidth(Expression.interpolate(Expression.linear(), Expression.zoom(), Expression.stop(11, 0.8f), Expression.stop(16, 2.2f))),
            PropertyFactory.lineDasharray(arrayOf(4f, 2f)),
        ),
    )
}

/** Runder Marker mit Anfangsbuchstabe. Wird einmal je Person gemalt, danach nur noch verschoben. */
private fun markerBild(m: Markierung, dichte: Float): Bitmap {
    val dp = if (m.ich) 40 else 34
    val px = (dp * dichte).roundToInt()
    val bild = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
    val c = Canvas(bild)
    val r = px / 2f
    val p = Paint(Paint.ANTI_ALIAS_FLAG)
    p.color = 0x33000000
    c.drawCircle(r, r + dichte, r - dichte, p)
    p.color = android.graphics.Color.WHITE
    c.drawCircle(r, r, r - 1.5f * dichte, p)
    p.color = m.farbe
    c.drawCircle(r, r, r - 4 * dichte, p)
    p.color = android.graphics.Color.WHITE
    p.textAlign = Paint.Align.CENTER
    p.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    p.textSize = (if (m.ich) 17 else 15) * dichte
    val text = m.name.take(1).uppercase()
    c.drawText(text, r, r - (p.descent() + p.ascent()) / 2, p)
    return bild
}
