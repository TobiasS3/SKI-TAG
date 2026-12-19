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

/** Kleine Punkte für alle Miet-Chips (Bergbahn) */
data class FlottenPunkt(val id: String, val lat: Double, val lng: Double, val farbe: Int)

/** Einsatz als roter (SOS) oder oranger (Suche) Punkt */
data class AlarmPunkt(val id: String, val lat: Double, val lng: Double, val farbe: Int, val neu: Boolean, val ausgewaehlt: Boolean)

/** Linie, z. B. Helfer → Einsatz (gestrichelt) oder eigene Route */
data class KartenLinie(val punkte: List<Pair<Double, Double>>, val farbe: Int, val gestrichelt: Boolean)

data class KartenExtra(
    val flotte: List<FlottenPunkt> = emptyList(),
    val alarme: List<AlarmPunkt> = emptyList(),
    val linien: List<KartenLinie> = emptyList(),
    /** Treffpunkt der Gruppe (lat, lng) */
    val treffpunkt: Pair<Double, Double>? = null,
)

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
    extra: KartenExtra = KartenExtra(),
    onAntippen: (art: String, id: String) -> Unit = { _, _ -> },
    /** Jemand schiebt oder zoomt die Karte mit dem Finger (z. B. um „Folgen“ auszuschalten) */
    onGeste: () -> Unit = {},
) {
    val context = LocalContext.current
    val dichte = LocalDensity.current.density
    val lebenszyklus = LocalLifecycleOwner.current.lifecycle
    var stil by remember { mutableStateOf<Style?>(null) }
    var kartenObjekt by remember { mutableStateOf<MapLibreMap?>(null) }
    val antippen = androidx.compose.runtime.rememberUpdatedState(onAntippen)
    val geste = androidx.compose.runtime.rememberUpdatedState(onGeste)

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
                    extraEbenen(s)
                    s.addSource(GeoJsonSource("leute"))
                    s.addLayer(
                        SymbolLayer("leute", "leute").withProperties(
                            PropertyFactory.iconImage(Expression.get("bild")),
                            PropertyFactory.iconAllowOverlap(true),
                            PropertyFactory.iconIgnorePlacement(true),
                            PropertyFactory.symbolSortKey(Expression.get("reihe")),
                        ),
                    )
                    treffpunktEbene(s)
                    alarmEbenen(s)
                    stil = s
                }
                map.addOnCameraMoveStartedListener { grund ->
                    if (grund == MapLibreMap.OnCameraMoveStartedListener.REASON_API_GESTURE) geste.value()
                }
                map.addOnMapClickListener { punkt ->
                    val p = map.projection.toScreenLocation(punkt)
                    val r = 14 * context.resources.displayMetrics.density
                    val feld = android.graphics.RectF(p.x - r, p.y - r, p.x + r, p.y + r)
                    val treffer = map.queryRenderedFeatures(feld, "alarme", "leute", "flotte").firstOrNull()
                    val id = treffer?.getStringProperty("id")
                    if (id != null) antippen.value(treffer.getStringProperty("art"), id)
                    id != null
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
            val bild = "p-${m.chip}-${m.ich}-${m.farbe}"
            if (s.getImage(bild) == null) s.addImage(bild, markerBild(m, dichte))
            Feature.fromGeometry(Point.fromLngLat(m.pos.lng, m.pos.lat)).apply {
                addStringProperty("bild", bild)
                addNumberProperty("reihe", if (m.ich) 1 else 0)
                addStringProperty("id", m.chip); addStringProperty("art", "person")
            }
        }
        (s.getSource("leute") as? GeoJsonSource)?.setGeoJson(FeatureCollection.fromFeatures(features))
    }

    LaunchedEffect(stil, extra) {
        val s = stil ?: return@LaunchedEffect
        (s.getSource("flotte") as? GeoJsonSource)?.setGeoJson(FeatureCollection.fromFeatures(extra.flotte.map { f ->
            Feature.fromGeometry(Point.fromLngLat(f.lng, f.lat)).apply {
                addStringProperty("id", f.id); addStringProperty("art", "chip"); addStringProperty("farbe", farbHex(f.farbe))
            }
        }))
        (s.getSource("alarme") as? GeoJsonSource)?.setGeoJson(FeatureCollection.fromFeatures(extra.alarme.map { a ->
            Feature.fromGeometry(Point.fromLngLat(a.lng, a.lat)).apply {
                addStringProperty("id", a.id); addStringProperty("art", "alarm"); addStringProperty("farbe", farbHex(a.farbe))
                addBooleanProperty("neu", a.neu); addBooleanProperty("gewaehlt", a.ausgewaehlt)
            }
        }))
        (s.getSource("treffpunkt") as? GeoJsonSource)?.setGeoJson(FeatureCollection.fromFeatures(listOfNotNull(extra.treffpunkt?.let { (la, ln) ->
            Feature.fromGeometry(Point.fromLngLat(ln, la))
        })))
        (s.getSource("linien") as? GeoJsonSource)?.setGeoJson(FeatureCollection.fromFeatures(extra.linien.map { l ->
            Feature.fromGeometry(LineString.fromLngLats(l.punkte.map { Point.fromLngLat(it.second, it.first) })).apply {
                addStringProperty("farbe", farbHex(l.farbe)); addBooleanProperty("strich", l.gestrichelt)
            }
        }))
    }

    LaunchedEffect(kartenObjekt, kameraZiel) {
        val ziel = kameraZiel ?: return@LaunchedEffect
        kartenObjekt?.animateCamera(CameraUpdateFactory.newLatLngZoom(LatLng(ziel.lat, ziel.lng), ziel.zoom), 700)
    }

    AndroidView({ mapView }, modifier)
}

private fun farbHex(c: Int) = String.format("#%06X", 0xFFFFFF and c)

/** Ebenen für Bergbahn & Co.: Chip-Punkte, Linien, Einsätze. Leer, solange niemand etwas hineinlegt. */
private fun extraEbenen(s: Style) {
    s.addSource(GeoJsonSource("flotte"))
    s.addSource(GeoJsonSource("linien"))
    s.addSource(GeoJsonSource("alarme"))
    s.addSource(GeoJsonSource("treffpunkt"))
    s.addLayer(
        LineLayer("linien-voll", "linien").withFilter(Expression.eq(Expression.get("strich"), false)).withProperties(
            PropertyFactory.lineColor(Expression.get("farbe")), PropertyFactory.lineWidth(5f), PropertyFactory.lineOpacity(0.85f),
            PropertyFactory.lineCap(Property.LINE_CAP_ROUND), PropertyFactory.lineJoin(Property.LINE_JOIN_ROUND),
        ),
    )
    s.addLayer(
        LineLayer("linien-strich", "linien").withFilter(Expression.eq(Expression.get("strich"), true)).withProperties(
            PropertyFactory.lineColor(Expression.get("farbe")), PropertyFactory.lineWidth(3f),
            PropertyFactory.lineDasharray(arrayOf(0.5f, 3f)), PropertyFactory.lineCap(Property.LINE_CAP_ROUND),
        ),
    )
    s.addLayer(
        org.maplibre.android.style.layers.CircleLayer("flotte", "flotte").withProperties(
            PropertyFactory.circleColor(Expression.get("farbe")),
            PropertyFactory.circleRadius(Expression.interpolate(Expression.linear(), Expression.zoom(), Expression.stop(11, 3f), Expression.stop(15, 5.5f))),
            PropertyFactory.circleStrokeColor("#ffffff"), PropertyFactory.circleStrokeWidth(1.5f),
        ),
    )
}

/** Treffpunkt: navy Punkt mit weißem Ring und hellem Hof (keine Signalfarbe, Rot bleibt für Notrufe) */
private fun treffpunktEbene(s: Style) {
    s.addLayer(org.maplibre.android.style.layers.CircleLayer("treffpunkt-hof", "treffpunkt").withProperties(
        PropertyFactory.circleColor("#0b1226"), PropertyFactory.circleOpacity(0.18f), PropertyFactory.circleRadius(22f)))
    s.addLayer(org.maplibre.android.style.layers.CircleLayer("treffpunkt", "treffpunkt").withProperties(
        PropertyFactory.circleColor("#0b1226"), PropertyFactory.circleRadius(11f),
        PropertyFactory.circleStrokeColor("#ffffff"), PropertyFactory.circleStrokeWidth(4f)))
}

/** Einsätze liegen ganz oben, auch über einem Helfer, der schon vor Ort ist */
private fun alarmEbenen(s: Style) {
    // Einsatz: heller Hof + roter Punkt. Neue (noch nicht angenommene) haben einen größeren Hof.
    s.addLayer(
        org.maplibre.android.style.layers.CircleLayer("alarme-hof", "alarme").withProperties(
            PropertyFactory.circleColor(Expression.get("farbe")), PropertyFactory.circleOpacity(0.22f),
            PropertyFactory.circleRadius(Expression.switchCase(Expression.get("neu"), Expression.literal(30f), Expression.literal(20f))),
        ),
    )
    s.addLayer(
        org.maplibre.android.style.layers.CircleLayer("alarme", "alarme").withProperties(
            PropertyFactory.circleColor(Expression.get("farbe")),
            PropertyFactory.circleRadius(Expression.switchCase(Expression.get("gewaehlt"), Expression.literal(13f), Expression.literal(10f))),
            PropertyFactory.circleStrokeColor("#ffffff"),
            PropertyFactory.circleStrokeWidth(Expression.switchCase(Expression.get("gewaehlt"), Expression.literal(4f), Expression.literal(3f))),
        ),
    )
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
