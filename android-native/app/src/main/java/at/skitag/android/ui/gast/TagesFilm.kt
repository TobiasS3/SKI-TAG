package at.skitag.android.ui.gast

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PathMeasure
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.core.content.FileProvider
import androidx.core.content.res.ResourcesCompat
import at.skitag.android.R
import at.skitag.android.data.TagStand
import at.skitag.android.data.meterText
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.text.NumberFormat
import java.util.Locale
import kotlin.math.cos
import kotlin.math.min

// Tagesfilm als MP4 (wie day-film.js + film-report.js): Fahrt mit Zahlen → Endkarte →
// „Ihr Tag im Detail“ scrollt durch → Ski Tag. ~20 s, 720×1280, H.264 über MediaCodec.
// Jedes Bild wird mit Canvas gemalt und als YUV mit fester Zeit in den Encoder geschoben.

private const val B = 720
private const val H = 1280
private const val FPS = 30
private const val SZENE_FAHRT = 7.0
private const val SZENE_ENDE = 2.5
private const val SZENE_DETAIL = 8.0
private const val SZENE_LOGO = 2.5
private val DAUER = SZENE_FAHRT + SZENE_ENDE + SZENE_DETAIL + SZENE_LOGO

private const val NACHT = 0xFF07080D.toInt()
private const val NAVY = 0xFF0B1226.toInt()
private const val NAVY2 = 0xFF182650.toInt()
private const val SONNE = 0xFFFF6A2B.toInt()
private const val WEISS = 0xFFFFFFFF.toInt()

private val zahl = NumberFormat.getIntegerInstance(Locale.GERMANY)
private fun km(m: Double) = String.format(Locale.GERMANY, "%.1f", m / 1000)
private fun weich(f: Double) = 1 - (1 - f) * (1 - f) * (1 - f)

/** Erstellt den Film im Cache-Ordner (teilen/), meldet den Fortschritt 0…1 */
suspend fun filmErstellen(c: Context, tag: TagStand, name: String, fortschritt: (Float) -> Unit): File = withContext(Dispatchers.Default) {
    val ordner = File(c.cacheDir, "teilen").apply { mkdirs() }
    val datei = File(ordner, filmName(tag) + ".mp4")
    val maler = FilmMaler(c, tag, name)

    val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, B, H).apply {
        setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
        setInteger(MediaFormat.KEY_BIT_RATE, 4_000_000)
        setInteger(MediaFormat.KEY_FRAME_RATE, FPS)
        setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
    }
    val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
    codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
    codec.start()
    val muxer = MediaMuxer(datei.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
    var spur = -1
    val info = MediaCodec.BufferInfo()
    val bild = Bitmap.createBitmap(B, H, Bitmap.Config.ARGB_8888)
    val leinwand = Canvas(bild)
    val pixel = IntArray(B * H)
    val bilder = (DAUER * FPS).toInt()
    var n = 0
    var eingabeFertig = false
    try {
        while (true) {
            if (!eingabeFertig) {
                val i = codec.dequeueInputBuffer(10_000)
                if (i >= 0) {
                    if (n >= bilder) {
                        codec.queueInputBuffer(i, 0, 0, n * 1_000_000L / FPS, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                        eingabeFertig = true
                    } else {
                        maler.male(leinwand, n.toDouble() / FPS)
                        bild.getPixels(pixel, 0, B, 0, 0, B, H)
                        val img = codec.getInputImage(i)!!
                        inYuv(pixel, img)
                        codec.queueInputBuffer(i, 0, B * H * 3 / 2, n * 1_000_000L / FPS, 0)
                        n++
                        if (n % 10 == 0) withContext(Dispatchers.Main) { fortschritt(n.toFloat() / bilder) }
                    }
                }
            }
            val o = codec.dequeueOutputBuffer(info, 10_000)
            when {
                o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> { spur = muxer.addTrack(codec.outputFormat); muxer.start() }
                o >= 0 -> {
                    val puffer = codec.getOutputBuffer(o)!!
                    if (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG != 0) info.size = 0
                    if (info.size > 0 && spur >= 0) muxer.writeSampleData(spur, puffer, info)
                    codec.releaseOutputBuffer(o, false)
                    if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) break
                }
            }
        }
    } finally {
        runCatching { codec.stop() }; codec.release()
        runCatching { muxer.stop() }; muxer.release()
        bild.recycle()
    }
    datei
}

/** ARGB → YUV 4:2:0 in die Ebenen des Encoders (egal ob NV12 oder I420) */
private fun inYuv(argb: IntArray, img: android.media.Image) {
    val y = img.planes[0]; val u = img.planes[1]; val v = img.planes[2]
    val yb = y.buffer; val ub = u.buffer; val vb = v.buffer
    val yr = y.rowStride; val ur = u.rowStride; val vr = v.rowStride; val up = u.pixelStride; val vp = v.pixelStride
    for (j in 0 until H) {
        val zeile = j * B
        for (i in 0 until B) {
            val p = argb[zeile + i]
            val r = (p shr 16) and 255; val g = (p shr 8) and 255; val b = p and 255
            yb.put(j * yr + i, (((66 * r + 129 * g + 25 * b + 128) shr 8) + 16).toByte())
            if (j and 1 == 0 && i and 1 == 0) {
                val uu = ((-38 * r - 74 * g + 112 * b + 128) shr 8) + 128
                val vv = ((112 * r - 94 * g - 18 * b + 128) shr 8) + 128
                ub.put((j / 2) * ur + (i / 2) * up, uu.toByte())
                vb.put((j / 2) * vr + (i / 2) * vp, vv.toByte())
            }
        }
    }
}

/** Malt ein Bild des Films zur Zeit t (Sekunden) */
private class FilmMaler(c: Context, private val tag: TagStand, private val name: String) {
    private val txt = at.skitag.android.ui.Sprache.anwenden(c)
    private val schrift: Typeface = runCatching { ResourcesCompat.getFont(c, R.font.bricolage) }.getOrNull() ?: Typeface.DEFAULT_BOLD
    private val anzeige: Typeface = Typeface.create("sans-serif-condensed", Typeface.BOLD)
    private val p = Paint(Paint.ANTI_ALIAS_FLAG)
    private val pfad: Path = spur(tag.spur, B - 120f, 620f).apply { offset(60f, 300f) }
    private val mess = PathMeasure(pfad, false)
    private val detail: Bitmap = detailBild()
    private val datum = java.time.Instant.ofEpochMilli(if (tag.startZeit > 0) tag.startZeit else System.currentTimeMillis())
        .atZone(java.time.ZoneId.systemDefault()).format(java.time.format.DateTimeFormatter.ofPattern("d. MMMM yyyy", txt.resources.configuration.locales[0]))

    fun male(cv: Canvas, t: Double) {
        when {
            t < SZENE_FAHRT -> fahrt(cv, t / SZENE_FAHRT, t)
            t < SZENE_FAHRT + SZENE_ENDE -> ende(cv, (t - SZENE_FAHRT) / SZENE_ENDE)
            t < SZENE_FAHRT + SZENE_ENDE + SZENE_DETAIL -> details(cv, (t - SZENE_FAHRT - SZENE_ENDE) / SZENE_DETAIL)
            else -> logo(cv, (t - SZENE_FAHRT - SZENE_ENDE - SZENE_DETAIL) / SZENE_LOGO)
        }
    }

    private fun hintergrund(cv: Canvas) {
        p.shader = LinearGradient(0f, 0f, 0f, H.toFloat(), intArrayOf(0xFF1B2547.toInt(), NAVY, NACHT), null, Shader.TileMode.CLAMP)
        cv.drawRect(0f, 0f, B.toFloat(), H.toFloat(), p); p.shader = null
    }

    private fun text(cv: Canvas, s: String, x: Float, y: Float, groesse: Float, farbe: Int = WEISS, font: Typeface = schrift, mitte: Boolean = false, alpha: Int = 255) {
        p.style = Paint.Style.FILL; p.typeface = font; p.textSize = groesse; p.color = farbe; p.alpha = alpha
        p.textAlign = if (mitte) Paint.Align.CENTER else Paint.Align.LEFT
        cv.drawText(s, x, y, p); p.alpha = 255
    }

    private fun linie(cv: Canvas, anteil: Float) {
        val teil = Path()
        mess.getSegment(0f, mess.length * anteil, teil, true)
        p.style = Paint.Style.STROKE; p.strokeCap = Paint.Cap.ROUND; p.strokeJoin = Paint.Join.ROUND
        p.color = 0x55000000; p.strokeWidth = 18f; cv.drawPath(teil, p)
        p.color = SONNE; p.strokeWidth = 10f; cv.drawPath(teil, p)
        val pos = FloatArray(2); mess.getPosTan(mess.length * anteil, pos, null)
        p.style = Paint.Style.FILL; p.color = WEISS; cv.drawCircle(pos[0], pos[1], 17f, p); p.color = SONNE; cv.drawCircle(pos[0], pos[1], 11f, p)
    }

    private fun zahlen(cv: Canvas, f: Double, y: Float) {
        val e = weich(f.coerceIn(0.0, 1.0))
        val werte = listOf(
            zahl.format((tag.hoehenmeter * e).toInt()) to txt.getString(R.string.day_descent),
            km(tag.pistenMeter * e) to txt.getString(R.string.day_km),
            "${(tag.abfahrten * e).toInt()}" to txt.getString(R.string.day_runs),
        )
        werte.forEachIndexed { i, (w, titel) ->
            val x = 60f + i * (B - 120f) / 3
            text(cv, w, x, y, 74f, font = anzeige)
            text(cv, titel, x, y + 40f, 26f, alpha = 160)
        }
    }

    private fun fahrt(cv: Canvas, f: Double, t: Double) {
        hintergrund(cv)
        text(cv, txt.getString(R.string.film_headline), 60f, 150f, 64f)
        text(cv, "$name · $datum", 60f, 205f, 30f, alpha = 170)
        linie(cv, weich(min(1.0, t / (SZENE_FAHRT - 1))).toFloat())
        zahlen(cv, f / 0.85, 1080f)
    }

    private fun ende(cv: Canvas, f: Double) {
        hintergrund(cv)
        text(cv, txt.getString(R.string.dayend_title), 60f, 150f, 64f)
        text(cv, "$name · $datum", 60f, 205f, 30f, alpha = 170)
        linie(cv, 1f)
        // Ziel-Fahne am Ende
        val pos = FloatArray(2); mess.getPosTan(mess.length, pos, null)
        p.style = Paint.Style.FILL; p.color = 0xFF16B46B.toInt(); cv.drawCircle(pos[0], pos[1], 22f * weich(f).toFloat(), p)
        zahlen(cv, 1.0, 1080f)
    }

    private fun details(cv: Canvas, f: Double) {
        cv.drawColor(0xFFEDF2FA.toInt())
        val weg = (detail.height - H + 120).coerceAtLeast(0)
        val y = -(weg * weich(((f - 0.08) / 0.84).coerceIn(0.0, 1.0))).toFloat()
        cv.drawBitmap(detail, 0f, y, null)
        // Kopfleiste bleibt stehen
        p.style = Paint.Style.FILL; p.color = NAVY; cv.drawRect(0f, 0f, B.toFloat(), 120f, p)
        text(cv, txt.getString(R.string.film_detail), 60f, 80f, 42f)
    }

    private fun logo(cv: Canvas, f: Double) {
        hintergrund(cv)
        val a = (weich(min(1.0, f * 2)) * 255).toInt()
        p.style = Paint.Style.FILL; p.color = 0xFF2F6DFF.toInt(); p.alpha = a
        cv.drawRoundRect(RectF(B / 2f - 70, 470f, B / 2f + 70, 610f), 40f, 40f, p); p.alpha = 255
        // Berg im Logo
        p.color = WEISS; p.alpha = a; p.style = Paint.Style.STROKE; p.strokeWidth = 10f; p.strokeJoin = Paint.Join.ROUND
        cv.drawPath(Path().apply { moveTo(B / 2f - 40, 575f); lineTo(B / 2f - 8, 515f); lineTo(B / 2f + 10, 545f); lineTo(B / 2f + 22, 528f); lineTo(B / 2f + 42, 575f); close() }, p)
        p.alpha = 255
        text(cv, "Ski Tag", B / 2f, 720f, 84f, mitte = true, alpha = a)
        text(cv, txt.getString(R.string.film_thanks), B / 2f, 780f, 32f, mitte = true, alpha = (a * 0.7f).toInt())
    }

    /** „Ihr Tag im Detail“ als langes Bild: Höhenprofil, Pisten nach Farbe, Hüttenpass, Abfahrten, Abzeichen, Lifte */
    private fun detailBild(): Bitmap {
        val bmp = Bitmap.createBitmap(B, 3200, Bitmap.Config.ARGB_8888)
        val cv = Canvas(bmp)
        var y = 160f
        fun karte(hoehe: Float, titel: String, inhalt: (oben: Float) -> Unit) {
            p.style = Paint.Style.FILL; p.color = WEISS
            cv.drawRoundRect(RectF(40f, y, B - 40f, y + hoehe), 44f, 44f, p)
            text(cv, titel, 76f, y + 64f, 38f, NAVY)
            inhalt(y + 90f)
            y += hoehe + 28f
        }
        // Höhenprofil
        karte(330f, txt.getString(R.string.day_profile)) { o ->
            val w = tag.profil
            if (w.size >= 3) {
                val lo = w.min().toFloat(); val hi = w.max().toFloat().coerceAtLeast(lo + 1)
                val pf = Path(); val breite = B - 152f
                w.forEachIndexed { i, a -> val x = 76f + i * breite / (w.size - 1); val yy = o + 190f - (a - lo) / (hi - lo) * 170f; if (i == 0) pf.moveTo(x, yy) else pf.lineTo(x, yy) }
                val flaeche = Path(pf).apply { lineTo(76f + breite, o + 200f); lineTo(76f, o + 200f); close() }
                p.style = Paint.Style.FILL; p.color = 0x332F6DFF; cv.drawPath(flaeche, p)
                p.style = Paint.Style.STROKE; p.strokeWidth = 5f; p.color = 0xFF2F6DFF.toInt(); cv.drawPath(pf, p)
                text(cv, "${zahl.format(tag.maxHoehe)} m", 76f, o + 226f, 26f, 0xFF5F6C8C.toInt())
            }
        }
        // Pisten nach Farbe
        val summe = tag.farbenMeter.values.sum()
        if (summe > 50) karte(220f, txt.getString(R.string.film_by_color)) { o ->
            var x = 76f; val breite = B - 152f
            listOf("easy", "intermediate", "advanced", "expert", "freeride").forEach { f ->
                val m = tag.farbenMeter[f] ?: 0.0
                if (m <= 0) return@forEach
                val w = (m / summe * breite).toFloat()
                p.style = Paint.Style.FILL; p.color = farbe(f); cv.drawRect(x, o + 10f, x + w, o + 46f, p)
                if (w > 110) text(cv, "${km(m)} km", x + 12f, o + 100f, 26f, NAVY)
                x += w
            }
        }
        // Hüttenpass
        karte(200f, txt.getString(R.string.pass_title)) { o ->
            if (tag.huetten.isEmpty()) text(cv, txt.getString(R.string.film_no_hut), 76f, o + 50f, 28f, 0xFF5F6C8C.toInt())
            else text(cv, tag.huetten.take(3).joinToString(" · "), 76f, o + 50f, 28f, NAVY)
        }
        // Abfahrten
        val liste = tag.laeufe.take(8)
        if (liste.isNotEmpty()) karte(120f + liste.size * 56f + if (tag.laeufe.size > 8) 50f else 0f, txt.getString(R.string.day_run_list)) { o ->
            liste.forEachIndexed { i, l ->
                val yy = o + 30f + i * 56f
                p.style = Paint.Style.FILL; p.color = farbe(l.farbe); cv.drawCircle(88f, yy - 9f, 11f, p)
                text(cv, (l.name ?: "${txt.getString(R.string.day_run)} ${l.nr}").take(26), 114f, yy, 28f, NAVY)
                p.textAlign = Paint.Align.RIGHT; p.color = 0xFF5F6C8C.toInt(); p.textSize = 26f; cv.drawText("${meterText(l.meter)} · ${l.hoehenmeter} Hm", B - 76f, yy, p)
            }
            if (tag.laeufe.size > 8) text(cv, txt.getString(R.string.film_more_runs, tag.laeufe.size - 8), 76f, o + 30f + liste.size * 56f, 26f, 0xFF5F6C8C.toInt())
        }
        // Abzeichen
        if (tag.abzeichen.isNotEmpty()) karte(120f + tag.abzeichen.size * 52f, txt.getString(R.string.film_badges)) { o ->
            tag.abzeichen.forEachIndexed { i, id ->
                val yy = o + 30f + i * 52f
                p.style = Paint.Style.FILL; p.color = SONNE; cv.drawCircle(88f, yy - 9f, 12f, p)
                text(cv, erlebnisName(txt, "badge", id) ?: id, 114f, yy, 28f, NAVY)
            }
        }
        // Lifte
        if (tag.lifteGenutzt.isNotEmpty()) karte(120f + min(6, tag.lifteGenutzt.size) * 52f, txt.getString(R.string.day_fav_lifts)) { o ->
            tag.lifteGenutzt.take(6).forEachIndexed { i, l -> text(cv, l, 76f, o + 30f + i * 52f, 28f, NAVY) }
        }
        return Bitmap.createBitmap(bmp, 0, 0, B, min(bmp.height, (y + 60f).toInt()))
    }

    private fun farbe(f: String) = when (f) {
        "easy" -> 0xFF2F6DFF.toInt(); "intermediate" -> 0xFFE5303B.toInt(); "advanced", "expert" -> 0xFF111111.toInt(); "freeride" -> 0xFFF08A24.toInt()
        else -> 0xFF8E8E97.toInt()
    }

    private fun spur(s: List<List<Double>>, b: Float, h: Float): Path {
        val pf = Path()
        if (s.size < 2) { pf.moveTo(b * 0.15f, h * 0.1f); pf.cubicTo(b * 0.7f, h * 0.25f, b * 0.2f, h * 0.55f, b * 0.75f, h * 0.65f); pf.cubicTo(b * 0.4f, h * 0.9f, b * 0.6f, h * 0.9f, b * 0.85f, h * 0.92f); return pf }
        val k0 = cos(Math.toRadians(s[0][0]))
        val xs = s.map { it[1] * k0 }; val ys = s.map { -it[0] }
        val k = min((b - 40) / (xs.max() - xs.min()).coerceAtLeast(1e-9), (h - 40) / (ys.max() - ys.min()).coerceAtLeast(1e-9))
        val ox = (b - (xs.max() - xs.min()) * k) / 2; val oy = (h - (ys.max() - ys.min()) * k) / 2
        xs.indices.forEach { i -> val x = (ox + (xs[i] - xs.min()) * k).toFloat(); val y = (oy + (ys[i] - ys.min()) * k).toFloat(); if (i == 0) pf.moveTo(x, y) else pf.lineTo(x, y) }
        return pf
    }
}

/** In die Galerie legen (Filme/SkiTag). Gibt true zurück, wenn es geklappt hat. */
fun filmSpeichern(c: Context, datei: File): Boolean = runCatching {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        val werte = ContentValues().apply {
            put(MediaStore.Video.Media.DISPLAY_NAME, datei.name)
            put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
            put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/SkiTag")
        }
        val uri = c.contentResolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, werte)!!
        c.contentResolver.openOutputStream(uri)!!.use { aus -> datei.inputStream().use { it.copyTo(aus) } }
    } else {
        val ziel = File(c.getExternalFilesDir(Environment.DIRECTORY_MOVIES), datei.name)
        datei.copyTo(ziel, overwrite = true)
        android.media.MediaScannerConnection.scanFile(c, arrayOf(ziel.absolutePath), arrayOf("video/mp4"), null)
    }
    true
}.getOrDefault(false)

/** Teilen-Menü von Android mit dem Film */
fun filmTeilen(c: Context, datei: File) {
    val uri = FileProvider.getUriForFile(c, "${c.packageName}.dateien", datei)
    val senden = Intent(Intent.ACTION_SEND).apply {
        type = "video/mp4"; putExtra(Intent.EXTRA_STREAM, uri); addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    c.startActivity(Intent.createChooser(senden, null).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
}

/** Film abspielen (Video-Player des Handys) */
fun filmAbspielen(c: Context, datei: File) {
    val uri = FileProvider.getUriForFile(c, "${c.packageName}.dateien", datei)
    c.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "video/mp4").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK))
}

