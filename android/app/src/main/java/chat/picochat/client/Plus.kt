package chat.picochat.client

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.*
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.*
import coil.compose.AsyncImage
import coil.decode.SvgDecoder
import coil.request.ImageRequest
import kotlinx.coroutines.*
import org.json.JSONArray

fun Json.strings(key: String): List<String> {
    val a = optJSONArray(key) ?: return emptyList()
    return List(a.length()) { a.getString(it) }
}

private val badgeTitles = mapOf("picodev" to "PicoDev", "tester" to "Tester", "bot" to "Bot")

@Composable
fun Badges(p: Json) {
    val badges = p.strings("wornBadges").filter { it in badgeTitles }
    if (badges.isNotEmpty())
        Row(Modifier.padding(start = 7.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            for (id in badges) BadgeImage(id, 18)
        }
}

@Composable
private fun BadgeImage(id: String, size: Int) {
    val ctx = LocalContext.current
    if (id in badgeTitles)
        AsyncImage(
            remember(id, ctx) {
                ImageRequest.Builder(ctx)
                    .data("file:///android_asset/badges/$id.svg")
                    .decoderFactory(SvgDecoder.Factory())
                    .build()
            },
            badgeTitles[id],
            Modifier.size(size.dp),
        )
}

@Composable
fun mood(p: Json): String {
    val until = p.optLong("moodUntil")
    var shown by remember(until) { mutableStateOf(until > System.currentTimeMillis()) }
    LaunchedEffect(until) {
        delay((until - System.currentTimeMillis()).coerceAtLeast(0))
        shown = false
    }
    return if (shown) p.str("mood") else ""
}

@Composable
fun Personal(s: Session) {
    val me = s.me
    var panel by remember { mutableStateOf("") }
    val current = mood(me)
    ListItem(
        { Text("临时状态") },
        Modifier.clickable { panel = "临时状态" },
        leadingContent = { Icon(Icons.Rounded.Mood, null) },
        trailingContent = {
            Text(current.ifBlank { "设置" }, maxLines = 1, modifier = Modifier.widthIn(max = 170.dp))
        },
    )
    if (me.strings("ownedBadges").filter { it in badgeTitles }.isNotEmpty())
        ListItem(
            { Text("佩戴徽章") },
            Modifier.clickable { panel = "佩戴徽章" },
            leadingContent = { Icon(Icons.Rounded.Verified, null) },
            trailingContent = { Row { Badges(me) } },
        )
    if (panel.isEmpty()) return
    Panel(panel, { panel = "" }) {
        if (panel == "临时状态") {
            var text by remember { mutableStateOf(current) }
            var minutes by remember { mutableIntStateOf(60) }
            Input("自定义状态", text) { if (it.length <= 48) text = it }
            Row(
                Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                for (x in listOf("🎧 听歌", "💻 工作", "🌙 休息", "📚 学习")) AssistChip(
                    { text = x },
                    { Text(x) },
                )
            }
            Row(
                Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                for (n in listOf(30, 60, 240, 1440)) FilterChip(
                    minutes == n,
                    { minutes = n },
                    { Text(if (n == 30) "30 分钟" else "${n/60} 小时") },
                )
            }
            fun applyMood(value: String) {
                s.change("mood", json("text" to value, "minutes" to minutes)) { panel = "" }
            }
            Row {
                TextButton({ applyMood("") }) { Text("清除") }
                Spacer(Modifier.weight(1f))
                Button({ applyMood(text) }, enabled = text.isNotBlank()) { Text("设置状态") }
            }
        } else {
            var worn by remember {
                mutableStateOf(me.strings("wornBadges").filter { it in badgeTitles })
            }
            for (id in me.strings("ownedBadges").filter { it in badgeTitles }) Row(
                verticalAlignment = Alignment.CenterVertically
            ) {
                BadgeImage(id, 36)
                Toggle(badgeTitles[id] ?: id, id in worn) {
                    worn = if (it) worn + id else worn - id
                }
            }
            Button({ s.change("wearBadges", json("badges" to JSONArray(worn))) { panel = "" } }) {
                Text("保存")
            }
        }
    }
}

@Composable
fun PairSpace(s: Session, r: Json) {
    var show by remember { mutableStateOf(false) }
    ListItem(
        { Text("好友专属空间") },
        Modifier.clickable { show = true },
        leadingContent = { Icon(Icons.Rounded.FavoriteBorder, null) },
        trailingContent = { Icon(Icons.Rounded.ChevronRight, null) },
    )
    if (!show) return
    Panel("好友专属空间", { show = false }) {
        val peer = s.peer(r)
        val notes = r.obj("memories")
        val old = notes.str(s.me.uid.toString())
        var text by remember(old) { mutableStateOf(old) }
        var stats by remember { mutableStateOf<Json?>(null) }
        var album by remember { mutableStateOf<List<Json>?>(null) }
        LaunchedEffect(r.room) {
            try {
                stats = s.api("stats", json("room" to r.room))
                album = s.api("album", json("room" to r.room)).items("rows").map { it.obj("file") }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                s.error = e.message ?: "加载失败"
            }
        }
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Avatar(peer)
            Text(s.name(peer))
            Badges(peer)
        }
        Text(notes.str(peer.uid.toString()).ifBlank { "对方还没有留言" })
        Input("给对方留句话", text) { if (it.length <= 180) text = it }
        Button(
            { s.change("space", json("room" to r.room, "text" to text)) { s.error = "已保存" } },
            enabled = old != text,
        ) {
            Text(if (text.isBlank() && old.isNotBlank()) "移除留言" else "保存留言")
        }
        stats?.let {
            Header("连续聊天 ${it.optInt("streak")} 天 · 累计 ${r.optInt("days")} 天")
            for (x in it.items("counts")) Text(
                "${if(x.optInt("_id")==s.me.uid)"我" else s.name(peer)}  ·  ${x.optInt("count")} 条消息  ·  ${x.optInt("reactions")} 个回应"
            )
        }
        album?.let { files ->
            var viewing by remember { mutableStateOf(false) }
            OutlinedButton({ viewing = true }, enabled = files.isNotEmpty()) {
                Text("最近照片  ·  ${files.size}")
            }
            if (viewing) Gallery(s, r, files, 0) { viewing = false }
        }
    }
}

@Composable
fun Gallery(s: Session, r: Json, files: List<Json>, initial: Int, close: () -> Unit) {
    if (files.isEmpty()) return
    Dialog(close, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        val pager = rememberPagerState(initialPage = initial.coerceIn(files.indices)) { files.size }
        var zoomed by remember { mutableStateOf(false) }
        Box(Modifier.fillMaxSize().background(Color.Black)) {
            HorizontalPager(pager, Modifier.fillMaxSize(), userScrollEnabled = !zoomed) { i ->
                val file = files[i]
                var bytes by remember(file) { mutableStateOf<ByteArray?>(null) }
                var error by remember(file) { mutableStateOf(false) }
                var attempt by remember { mutableIntStateOf(0) }
                LaunchedEffect(file, attempt) {
                    error = false
                    try {
                        bytes = s.picture(r.room, file.str("key"))
                    } catch (e: CancellationException) {
                        throw e
                    } catch (_: Exception) {
                        error = true
                    }
                }
                var scale by remember { mutableFloatStateOf(1f) }
                var pan by remember { mutableStateOf(Offset.Zero) }
                val transform = rememberTransformableState { z, d, _ ->
                    scale = (scale * z).coerceIn(1f, 5f)
                    zoomed = scale > 1f
                    pan = if (zoomed) pan + d else Offset.Zero
                }
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    if (error) Button({ attempt++ }) { Text("重新加载") }
                    else if (bytes == null) CircularProgressIndicator()
                    else
                        AsyncImage(
                            bytes,
                            file.str("name"),
                            Modifier.fillMaxSize()
                                .pointerInput(i) {
                                    detectTapGestures(
                                        onTap = { close() },
                                        onDoubleTap = {
                                            scale = if (scale > 1) 1f else 2.5f
                                            pan = Offset.Zero
                                            zoomed = scale > 1
                                        },
                                    )
                                }
                                .transformable(transform, canPan = { scale > 1f })
                                .graphicsLayer {
                                    scaleX = scale
                                    scaleY = scale
                                    val dx = size.width * (scale - 1) / 2
                                    val dy = size.height * (scale - 1) / 2
                                    translationX = pan.x.coerceIn(-dx, dx)
                                    translationY = pan.y.coerceIn(-dy, dy)
                                },
                        )
                }
            }
            Row(
                Modifier.fillMaxWidth().statusBarsPadding().padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(close) { Icon(Icons.Rounded.Close, "关闭", tint = Color.White) }
                Text("${pager.currentPage+1} / ${files.size}", color = Color.White)
            }
        }
    }
}

@Composable
fun LivePreview(ev: Json, draft: String) {
    val text = ev.str("text")
    val label =
        when (ev.str("activity")) {
            "voice" -> "正在录音…"
            "photo" -> "正在选图…"
            "emoji" -> "正在选表情…"
            "file" -> "正在选文件…"
            "upload" -> "正在上传…"
            "edit" -> "正在编辑…"
            else -> ""
        }
    if (label.isNotEmpty()) {
        Text(label)
        return
    }
    val blink = rememberInfiniteTransition(label = "预览")
    val alpha by
        blink.animateFloat(
            .2f,
            1f,
            infiniteRepeatable(tween(480), RepeatMode.Reverse),
            label = "光标",
        )
    val size by
        blink.animateFloat(
            .9f,
            1.15f,
            infiniteRepeatable(tween(580), RepeatMode.Reverse),
            label = "默契",
        )
    Column {
        if (draft.isNotEmpty())
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    Icons.Rounded.Favorite,
                    null,
                    Modifier.size(16.dp).graphicsLayer {
                        scaleX = size
                        scaleY = size
                    },
                    tint = Color(0xffed5688),
                )
                Text(
                    if (draft == text) " 心有灵犀" else " 默契输入",
                    style = MaterialTheme.typography.labelSmall,
                )
            }
        AnimatedContent(
            ev,
            contentKey = { it.str("text") },
            transitionSpec = {
                fadeIn(tween(140)) + slideInVertically(tween(140)) { it / 6 } togetherWith
                    fadeOut(tween(140))
            },
            label = "草稿",
        ) { v ->
            val t = v.str("text")
            val a = v.optInt("cursor", t.length).coerceIn(0, t.length)
            val b = v.optInt("selectionEnd", a).coerceIn(a, t.length)
            val colors = MaterialTheme.colorScheme
            Text(
                buildAnnotatedString {
                    append(t.take(a))
                    withStyle(
                        SpanStyle(
                            background = colors.primaryContainer,
                            color = colors.onPrimaryContainer,
                        )
                    ) {
                        append(t.substring(a, b))
                    }
                    withStyle(SpanStyle(color = colors.primary.copy(alpha = alpha))) { append("▏") }
                    append(t.drop(b))
                },
                maxLines = 3,
            )
        }
    }
}

@Composable
fun Backdrop(s: Session, r: Json, key: String, modifier: Modifier) {
    var bytes by remember(key) { mutableStateOf<ByteArray?>(null) }
    LaunchedEffect(key) {
        if (key.isNotBlank())
            try {
                bytes = s.picture(r.room, key)
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                s.error = "背景下载失败"
            }
    }
    bytes?.let {
        AsyncImage(
            it,
            "聊天背景",
            modifier,
            contentScale = androidx.compose.ui.layout.ContentScale.Crop,
            alpha = .65f,
        )
    }
}

@Composable
fun WallpaperOptions(s: Session, r: Json) {
    val key = r.str("wallpaper")
    val offer = r.obj("wallOffer")
    val incoming = offer.optInt("from") != s.me.uid
    val picker =
        androidx.activity.compose.rememberLauncherForActivityResult(
            androidx.activity.result.contract.ActivityResultContracts.OpenDocument()
        ) { uri ->
            if (uri != null)
                s.task {
                    val asset = s.upload(uri)
                    s.api(
                        "wallpaper",
                        json("room" to r.room, "cmd" to "set", "key" to asset.str("key")),
                    )
                    s.sync()
                }
        }
    fun respond(cmd: String) {
        s.change(
            "wallpaper",
            json("room" to r.room, "cmd" to cmd, "offer" to offer.str("id"), "key" to key),
        )
    }
    Header("聊天背景")
    Row(Modifier.horizontalScroll(rememberScrollState())) {
        TextButton({ picker.launch(arrayOf("image/png", "image/jpeg")) }) { Text("选择图片") }
        if (key.isNotEmpty() && !r.group && offer.length() == 0)
            TextButton({ respond("offer") }) { Text("邀请同步") }
        if (key.isNotEmpty() || r.pref.str("background").isNotEmpty())
            TextButton({ s.change("pref", json("room" to r.room, "background" to "")) }) {
                Text("恢复默认")
            }
    }
    if (offer.length() > 0) {
        if (incoming) {
            Text("好友邀请你使用同一张背景")
            Backdrop(s, r, offer.str("key"), Modifier.fillMaxWidth().height(145.dp))
            Row {
                Button({ respond("accept") }) { Text("接受") }
                TextButton({ respond("decline") }) { Text("拒绝") }
            }
        } else TextButton({ respond("cancel") }) { Text("取消同步邀请") }
    }
}
