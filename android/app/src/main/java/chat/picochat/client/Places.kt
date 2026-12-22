@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package chat.picochat.client

import android.Manifest.permission.*
import android.content.pm.PackageManager
import android.location.LocationManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.*
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import java.io.File
import kotlin.math.round
import kotlinx.coroutines.*
import org.osmdroid.config.Configuration
import org.osmdroid.events.MapEventsReceiver
import org.osmdroid.tileprovider.tilesource.TileSourceFactory
import org.osmdroid.util.GeoPoint
import org.osmdroid.views.MapView
import org.osmdroid.views.overlay.MapEventsOverlay
import org.osmdroid.views.overlay.Marker

private data class Point(val lat: Double, val lon: Double) {
    fun geo() = GeoPoint(lat, lon)
}

@Composable
private fun MapPanel(s: Session, point: Point?, pick: ((Point) -> Unit)? = null) {
    val open = LocalUriHandler.current
    val latest by rememberUpdatedState(pick)
    val interactive = pick != null
    Box(
        Modifier.fillMaxWidth()
            .height(if (interactive) 270.dp else 154.dp)
            .clip(RoundedCornerShape(16.dp))
    ) {
        AndroidView(
            factory = { ctx ->
                Configuration.getInstance().apply {
                    userAgentValue = "PicoChat/0.4 (Android; https://pico.xym.one)"
                    osmdroidBasePath = File(ctx.cacheDir, "osm").apply { mkdirs() }
                    osmdroidTileCache = File(osmdroidBasePath, "tiles").apply { mkdirs() }
                }
                MapView(ctx).apply {
                    setTileSource(TileSourceFactory.MAPNIK)
                    setMultiTouchControls(interactive)
                    zoomController.setVisibility(
                        org.osmdroid.views.CustomZoomButtonsController.Visibility.NEVER
                    )
                    minZoomLevel = 2.0
                    controller.setZoom(if (interactive) 3.0 else 15.0)
                    controller.setCenter(point?.geo() ?: GeoPoint(35.0, 105.0))
                    if (interactive) {
                        overlays.add(
                            MapEventsOverlay(
                                object : MapEventsReceiver {
                                    override fun singleTapConfirmedHelper(p: GeoPoint): Boolean {
                                        latest?.invoke(
                                            Point(p.latitude, ((p.longitude + 540) % 360) - 180)
                                        )
                                        return true
                                    }

                                    override fun longPressHelper(p: GeoPoint) = false
                                }
                            )
                        )
                        setOnTouchListener { v, e ->
                            v.parent.requestDisallowInterceptTouchEvent(
                                e.actionMasked != android.view.MotionEvent.ACTION_UP &&
                                    e.actionMasked != android.view.MotionEvent.ACTION_CANCEL
                            )
                            false
                        }
                    }
                }
            },
            modifier = Modifier.fillMaxSize(),
            onRelease = { it.onDetach() },
            update = { map ->
                if (point != null && map.tag != point) {
                    map.tag = point
                    map.overlays.removeAll { it is Marker }
                    map.overlays.add(
                        Marker(map).apply {
                            icon = ContextCompat.getDrawable(map.context, R.drawable.map_pin)
                            position = point.geo()
                            setAnchor(Marker.ANCHOR_CENTER, Marker.ANCHOR_BOTTOM)
                            setOnMarkerClickListener { _, _ -> true }
                        }
                    )
                    if (interactive && map.zoomLevelDouble < 12) map.controller.setZoom(14.0)
                    map.controller.setCenter(point.geo())
                    map.invalidate()
                }
            },
        )
        if (!interactive && point != null)
            Box(
                Modifier.matchParentSize().clickable {
                    runCatching {
                            open.openUri(
                                "geo:${point.lat},${point.lon}?q=${point.lat},${point.lon}"
                            )
                        }
                        .recoverCatching {
                            open.openUri(
                                "https://www.openstreetmap.org/?mlat=${point.lat}&mlon=${point.lon}"
                            )
                        }
                        .onFailure { s.error = "无法打开地图" }
                }
            )
        Text(
            "© OpenStreetMap",
            Modifier.align(Alignment.BottomEnd)
                .background(MaterialTheme.colorScheme.surface)
                .clickable {
                    runCatching { open.openUri("https://www.openstreetmap.org/copyright") }
                }
                .padding(4.dp),
            style = MaterialTheme.typography.labelSmall,
        )
    }
}

@Composable
fun PlaceCard(s: Session, w: Json) {
    val open = LocalUriHandler.current
    if (w.str("kind") == "location") {
        Column(
            Modifier.width(260.dp)
                .clip(RoundedCornerShape(16.dp))
                .background(MaterialTheme.colorScheme.surfaceContainer)
        ) {
            MapPanel(s, Point(w.getDouble("lat"), w.getDouble("lon")))
            Text(
                w.str("title"),
                Modifier.padding(12.dp),
                style = MaterialTheme.typography.titleMedium,
            )
        }
    } else {
        val parts =
            if (w.optBoolean("forecast")) w.str("value").split(" · ") else listOf(w.str("value"))
        Column(
            Modifier.width(260.dp)
                .clip(RoundedCornerShape(18.dp))
                .background(Brush.linearGradient(listOf(Color(0xff22518c), Color(0xff246f80))))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(w.str("title"), color = Color.White, style = MaterialTheme.typography.titleMedium)
            Text(parts.first(), color = Color.White)
            if (parts.size >= 2)
                Text(parts[1], color = Color.White, style = MaterialTheme.typography.headlineLarge)
            if (parts.size > 2)
                Text(
                    parts.drop(2).joinToString(" · "),
                    color = Color.White,
                    style = MaterialTheme.typography.bodySmall,
                )
            if (w.optBoolean("forecast"))
                Text(
                    "Open-Meteo ↗",
                    Modifier.align(Alignment.End).clickable {
                        runCatching { open.openUri("https://open-meteo.com/") }
                    },
                    color = Color.White,
                    style = MaterialTheme.typography.labelSmall,
                )
        }
    }
}

@Composable
fun PlacePicker(s: Session, r: Json, kind: String, close: () -> Unit) {
    val weather = kind == "weather"
    val ctx = LocalContext.current
    var name by remember { mutableStateOf("") }
    var point by remember { mutableStateOf<Point?>(null) }
    var forecast by remember { mutableStateOf("") }
    var failed by remember { mutableStateOf(false) }
    var manual by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    var locating by remember { mutableStateOf(false) }
    var sending by remember { mutableStateOf(false) }
    var revision by remember { mutableIntStateOf(0) }
    fun select(p: Point) {
        locating = false
        point = p
        revision++
        error = ""
        forecast = ""
        manual = ""
        failed = false
    }
    val access =
        rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
            result ->
            if (result.values.any { it }) locating = true else error = "定位未授权，请在地图上选点"
        }
    if (locating) {
        DisposableEffect(Unit) {
            val manager = ctx.getSystemService(LocationManager::class.java)
            val signal = android.os.CancellationSignal()
            val providers = listOf(LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER)
            try {
                if (ContextCompat.checkSelfPermission(ctx, ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) throw SecurityException()
                val provider = providers.first { manager.isProviderEnabled(it) }
                LocationManagerCompat.getCurrentLocation(
                    manager,
                    provider,
                    signal,
                    ContextCompat.getMainExecutor(ctx),
                ) { loc ->
                    if (locating && !signal.isCanceled) {
                        if (loc != null) select(Point(loc.latitude, loc.longitude))
                        else {
                            locating = false
                            error = "无法定位，请在地图上选点"
                        }
                    }
                }
            } catch (_: Exception) {
                locating = false
                error = "无法定位，请在地图上选点"
            }
            onDispose { signal.cancel() }
        }
        LaunchedEffect(Unit) {
            delay(15000)
            locating = false
            error = "定位超时，请在地图上选点"
        }
    }
    val current = point
    LaunchedEffect(revision) {
        if (current != null && weather) {
            delay(350)
            try {
                forecast =
                    s.api(
                            "weather",
                            json(
                                "lat" to round(current.lat * 100) / 100,
                                "lon" to round(current.lon * 100) / 100,
                            ),
                        )
                        .getString("value")
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                failed = true
            }
        }
    }
    val card =
        json("kind" to kind, "title" to name.trim().ifEmpty { if (weather) "当地天气" else "位置" })
    if (weather) {
        card.put("value", forecast.ifEmpty { manual.trim() })
        card.put("forecast", forecast.isNotEmpty())
    } else if (current != null) {
        card.put("lat", current.lat)
        card.put("lon", current.lon)
    }
    ModalBottomSheet(
        onDismissRequest = close,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
    ) {
        Column(
            Modifier.fillMaxWidth()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    if (weather) "天气" else "位置",
                    Modifier.weight(1f),
                    style = MaterialTheme.typography.titleLarge,
                )
                Button(
                    {
                        sending = true
                        s.task {
                            try {
                                s.api("send", json("room" to r.room, "widget" to card))
                                s.sync()
                                close()
                            } finally {
                                sending = false
                            }
                        }
                    },
                    enabled =
                        !sending &&
                            !locating &&
                            current != null &&
                            (!weather || card.str("value").isNotBlank()) &&
                            !s.muted(r),
                ) {
                    Text("发送")
                }
            }
            MapPanel(s, current) { select(it) }
            Row(verticalAlignment = Alignment.CenterVertically) {
                TextButton(
                    {
                        error = ""
                        if (
                            ContextCompat.checkSelfPermission(ctx, ACCESS_COARSE_LOCATION) ==
                                PackageManager.PERMISSION_GRANTED
                        )
                            locating = true
                        else access.launch(arrayOf(ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION))
                    },
                    enabled = !locating,
                ) {
                    Icon(Icons.Rounded.MyLocation, null)
                    Text(if (locating) "定位中…" else "当前位置")
                }
                Text(
                    error.ifEmpty {
                        if (current == null) "轻点地图选点"
                        else "%.5f, %.5f".format(current.lat, current.lon)
                    },
                    style = MaterialTheme.typography.labelSmall,
                )
            }
            Input("地点名称（选填）", name) { name = it.take(80) }
            if (weather && current != null) {
                if (failed) {
                    TextButton({ select(current) }) { Text("重新获取天气") }
                    Input("手动填写天气", manual) { manual = it.take(80) }
                } else if (forecast.isEmpty()) LinearProgressIndicator() else PlaceCard(s, card)
            }
        }
    }
}
