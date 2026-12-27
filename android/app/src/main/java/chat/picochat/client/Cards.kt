@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package chat.picochat.client

import android.app.DatePickerDialog
import android.app.TimePickerDialog
import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.*
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.*
import androidx.compose.ui.text.style.*
import androidx.compose.ui.unit.*
import java.time.*
import java.time.format.DateTimeFormatter
import java.util.UUID
import kotlinx.coroutines.*
import org.json.JSONArray

val ink
    @Composable get() = MaterialTheme.colorScheme.onSurface
val paper
    @Composable get() = MaterialTheme.colorScheme.surface
val accent
    @Composable get() = MaterialTheme.colorScheme.primary
val mutedInk
    @Composable get() = MaterialTheme.colorScheme.onSurfaceVariant
val wash
    @Composable get() = MaterialTheme.colorScheme.surfaceContainer
val rule
    @Composable get() = ink.copy(alpha = .10f)

@Composable
fun QueryBar(value: String, placeholder: String, change: (String) -> Unit) {
    Row(
        Modifier.fillMaxWidth()
            .heightIn(min = 46.dp)
            .clip(RoundedCornerShape(13.dp))
            .background(wash)
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(9.dp),
    ) {
        Icon(Icons.Rounded.Search, null, Modifier.size(20.dp), tint = mutedInk)
        BasicTextField(
            value,
            change,
            Modifier.weight(1f).padding(vertical = 12.dp),
            singleLine = true,
            textStyle = LocalTextStyle.current.copy(color = ink, fontSize = 15.sp),
            cursorBrush = SolidColor(accent),
            decorationBox = { inner ->
                Box {
                    if (value.isEmpty()) Text(placeholder, color = mutedInk, fontSize = 15.sp)
                    inner()
                }
            },
        )
        if (value.isNotEmpty()) Action(Icons.Rounded.Close, "清除") { change("") }
    }
}

@Composable
fun SwitchLine(names: List<String>, selected: Int, change: (Int) -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(26.dp)) {
        names.forEachIndexed { i, label ->
            val on = i == selected
            val width by animateDpAsState(if (on) 24.dp else 0.dp, tween(175), label = "选项")
            Column(
                Modifier.clickable { change(i) }.height(48.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                Text(
                    label,
                    color = if (on) ink else mutedInk,
                    fontSize = 15.sp,
                    fontWeight = if (on) FontWeight.Bold else FontWeight.Normal,
                )
                Spacer(Modifier.height(5.dp))
                Box(Modifier.width(width).height(3.dp).background(accent, CircleShape))
            }
        }
    }
}

@Composable
fun SolidAction(title: String, enabled: Boolean = true, click: () -> Unit) {
    Box(
        Modifier.fillMaxWidth()
            .height(50.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(if (enabled) accent else wash)
            .clickable(enabled = enabled, onClick = click),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            title,
            color = if (enabled) MaterialTheme.colorScheme.onPrimary else mutedInk,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

@Composable
fun ToolTray(widgets: Boolean, scheduled: Boolean, close: () -> Unit, choose: (String) -> Unit) {
    val entries =
        if (widgets)
            listOf(
                "位置" to Icons.Rounded.NearMe,
                "天气" to Icons.Rounded.WbSunny,
                "倒计时" to Icons.Rounded.Timer,
                "共享待办" to Icons.Rounded.Checklist,
            )
        else
            listOf(
                "图片或文件" to Icons.Rounded.PhotoLibrary,
                "好友名片" to Icons.Rounded.ContactPage,
                "聊天小组件" to Icons.Rounded.Widgets,
                "定时发送" to Icons.Rounded.Schedule,
            )
    ModalBottomSheet(onDismissRequest = close, containerColor = paper) {
        Column(
            Modifier.padding(start = 20.dp, end = 20.dp, bottom = 26.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (widgets) Action(Icons.Rounded.ChevronLeft, "返回") { choose("返回") }
                Text(
                    if (widgets) "聊天小组件" else "发送",
                    Modifier.weight(1f),
                    fontSize = 22.sp,
                    fontWeight = FontWeight.Bold,
                )
                if (!widgets && !scheduled)
                    Action(Icons.Rounded.EmojiEmotions, "表情") { choose("表情") }
            }
            entries.chunked(2).forEach { pair ->
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    for ((name, icon) in pair) {
                        val enabled = !scheduled || name in listOf("图片或文件", "定时发送")
                        Column(
                            Modifier.weight(1f)
                                .clip(RoundedCornerShape(16.dp))
                                .background(wash)
                                .clickable(enabled = enabled) { choose(name) }
                                .padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(14.dp),
                        ) {
                            if (widgets) WidgetMark(name, icon)
                            else Icon(icon, null, tint = if (enabled) accent else mutedInk)
                            Text(
                                name,
                                fontWeight = FontWeight.Medium,
                                color = if (enabled) ink else mutedInk,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun PersonStrip(p: Json, modifier: Modifier = Modifier) {
    Row(
        modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Avatar(p, size = 48)
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    p.str("nick"),
                    Modifier.weight(1f, false),
                    fontSize = 17.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Badges(p)
            }
            Text(
                p.str("name").takeIf { it.isNotBlank() }?.let { "@$it" } ?: "UID ${p.uid}",
                color = mutedInk,
                fontSize = 13.sp,
                maxLines = 1,
            )
        }
    }
}

@Composable
fun CardEditor(s: Session, r: Json, kind: String, close: () -> Unit) {
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var chosen by remember { mutableStateOf<Json?>(null) }
    var query by remember { mutableStateOf("") }
    var text by remember { mutableStateOf("") }
    val ctx = LocalContext.current
    var target by remember {
        mutableStateOf(LocalDateTime.now().plusHours(1).withSecond(0).withNano(0))
    }
    val items = remember(text) { text.lines().map { it.trim() }.filter { it.isNotBlank() } }
    val token = remember { mutableMapOf<String, String>() }
    val scope = rememberCoroutineScope()
    fun send(widget: Json) {
        if (busy) return
        busy = true
        error = ""
        val id = token.getOrPut(widget.toString()) { UUID.randomUUID().toString() }
        scope.launch {
            try {
                s.api("send", json("clientId" to id, "room" to r.room, "widget" to widget))
                s.sync()
                close()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.message ?: "发送失败，请重试"
            } finally {
                busy = false
            }
        }
    }
    ModalBottomSheet(
        onDismissRequest = { if (!busy) close() },
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = paper,
    ) {
        Column(
            Modifier.fillMaxWidth()
                .imePadding()
                .padding(start = 20.dp, end = 20.dp, bottom = 22.dp)
                .animateContentSize(),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(kind, Modifier.weight(1f), fontSize = 22.sp, fontWeight = FontWeight.Bold)
                if (busy) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                else Action(Icons.Rounded.Close, "关闭", close)
            }
            if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
            when (kind) {
                "好友名片" -> {
                    val person = chosen
                    if (person == null) {
                        QueryBar(query, "搜索昵称、备注或用户名") { query = it }
                        val people =
                            listOf(s.me) + s.rooms.filterNot { it.group }.map { s.peer(it) }
                        val filtered =
                            people.filter { p ->
                                listOf(p.str("nick"), s.name(p), p.str("name"), p.uid.toString())
                                    .any { it.contains(query.trim().removePrefix("@"), true) }
                            }
                        LazyColumn(Modifier.heightIn(max = 350.dp).weight(1f, false)) {
                            if (filtered.isEmpty()) item { Text("没有匹配的好友", color = mutedInk) }
                            items(filtered, key = { it.uid }) { p ->
                                PersonStrip(
                                    p,
                                    Modifier.clickable { chosen = p }.padding(vertical = 9.dp),
                                )
                            }
                        }
                    } else {
                        PersonStrip(
                            person,
                            Modifier.background(wash, RoundedCornerShape(16.dp)).padding(16.dp),
                        )
                        TextButton({ chosen = null }, enabled = !busy) { Text("重新选择") }
                        SolidAction("发送给 ${s.title(r)}", !busy) {
                            send(json("kind" to "contact", "uid" to person.uid))
                        }
                    }
                }
                "共享待办" -> {
                    OutlinedTextField(
                        text,
                        { text = it },
                        Modifier.fillMaxWidth(),
                        minLines = 3,
                        maxLines = 6,
                        shape = RoundedCornerShape(14.dp),
                        placeholder = { Text("每行一件事") },
                    )
                    val valid = items.size in 1..30 && items.all { it.length <= 120 }
                    Text(
                        if (items.any { it.length > 120 }) "每项最多 120 字" else "${items.size} / 30",
                        color =
                            if (!valid && items.isNotEmpty()) MaterialTheme.colorScheme.error
                            else mutedInk,
                    )
                    SolidAction("发送待办", !busy && valid) {
                        send(json("kind" to "todo", "items" to JSONArray(items)))
                    }
                }
                "倒计时" -> {
                    Input("事件名称", text) { if (it.length <= 80) text = it }
                    Row(
                        Modifier.fillMaxWidth().background(wash, RoundedCornerShape(14.dp)),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        TextButton({
                            DatePickerDialog(
                                    ctx,
                                    { _, y, m, d ->
                                        target =
                                            LocalDate.of(y, m + 1, d).atTime(target.toLocalTime())
                                    },
                                    target.year,
                                    target.monthValue - 1,
                                    target.dayOfMonth,
                                )
                                .apply { datePicker.minDate = System.currentTimeMillis() }
                                .show()
                        }) {
                            Text(target.format(DateTimeFormatter.ofPattern("yyyy 年 M 月 d 日")))
                        }
                        Spacer(Modifier.weight(1f))
                        TextButton({
                            TimePickerDialog(
                                    ctx,
                                    { _, h, m -> target = target.withHour(h).withMinute(m) },
                                    target.hour,
                                    target.minute,
                                    true,
                                )
                                .show()
                        }) {
                            Text(target.format(DateTimeFormatter.ofPattern("HH:mm")))
                        }
                    }
                    SolidAction("发送倒计时", !busy && text.isNotBlank()) {
                        val end = target.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
                        if (end <= System.currentTimeMillis()) error = "请选择未来的时间"
                        else send(json("kind" to "timer", "title" to text.trim(), "end" to end))
                    }
                }
            }
        }
    }
}

@Composable
private fun CardHeading(icon: ImageVector, name: String, detail: String = "") {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(7.dp),
    ) {
        Icon(icon, null, Modifier.size(17.dp), tint = accent)
        Text(
            name,
            Modifier.weight(1f),
            fontWeight = FontWeight.SemiBold,
            fontSize = 13.sp,
            color = mutedInk,
        )
        if (detail.isNotEmpty()) Text(detail, fontSize = 13.sp, color = mutedInk)
    }
}

@Composable
fun InlineCard(s: Session, r: Json, m: Json, menu: () -> Unit) {
    val w = m.obj("widget")
    val kind = w.str("kind")
    val uid = w.uid
    val local = if (uid == s.me.uid) s.me else s.state.items("people").find { it.uid == uid }
    var detail by remember { mutableStateOf(false) }
    Column(
        Modifier.width(265.dp)
            .clip(RoundedCornerShape(18.dp))
            .background(paper)
            .border(1.dp, rule, RoundedCornerShape(18.dp))
            .combinedClickable(
                onLongClick = menu,
                onClick = { if (kind == "contact") detail = true else menu() },
            )
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        when (kind) {
            "contact" -> {
                PersonStrip(local ?: json("nick" to w.str("title"), "uid" to uid))
                HorizontalDivider(color = rule)
                CardHeading(Icons.Rounded.ContactPage, "好友名片", "›")
            }
            "todo" -> {
                val list = w.strings("items")
                val done = w.ids("done")
                var waiting by remember { mutableStateOf(setOf<Int>()) }
                CardHeading(Icons.Rounded.Checklist, "共享待办", "${done.size} / ${list.size}")
                val progress by
                    animateFloatAsState(done.size.toFloat() / maxOf(list.size, 1), label = "完成进度")
                Box(Modifier.fillMaxWidth().height(3.dp).background(wash, CircleShape)) {
                    Box(
                        Modifier.fillMaxWidth(progress)
                            .fillMaxHeight()
                            .background(accent, CircleShape)
                    )
                }
                list.forEachIndexed { i, t ->
                    val checked = i in done
                    Row(
                        Modifier.fillMaxWidth()
                            .combinedClickable(
                                enabled = i !in waiting && !s.muted(r),
                                onLongClick = menu,
                                onClick = {
                                    waiting = waiting + i
                                    s.task {
                                        try {
                                            s.api(
                                                "widget",
                                                json(
                                                    "room" to r.room,
                                                    "mid" to m.str("_id"),
                                                    "index" to i,
                                                    "done" to !checked,
                                                ),
                                            )
                                            s.sync()
                                        } finally {
                                            waiting = waiting - i
                                        }
                                    }
                                },
                            )
                            .heightIn(min = 44.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        if (i in waiting)
                            CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
                        else
                            Icon(
                                if (checked) Icons.Rounded.CheckCircle
                                else Icons.Rounded.RadioButtonUnchecked,
                                if (checked) "取消完成" else "标为完成",
                                Modifier.size(21.dp),
                                tint = if (checked) accent else mutedInk,
                            )
                        Text(
                            t,
                            color = if (checked) mutedInk else ink,
                            textDecoration = if (checked) TextDecoration.LineThrough else null,
                        )
                    }
                }
            }
            "timer" -> {
                val end = w.optLong("end")
                var left by
                    remember(end) {
                        mutableLongStateOf(
                            ((end - System.currentTimeMillis() + 999) / 1000).coerceAtLeast(0)
                        )
                    }
                LaunchedEffect(end) {
                    do {
                        left = ((end - System.currentTimeMillis() + 999) / 1000).coerceAtLeast(0)
                        if (left > 0) delay(1000)
                    } while (left > 0)
                }
                CardHeading(Icons.Rounded.Timer, "倒计时")
                Text(w.str("title"), fontWeight = FontWeight.Bold, fontSize = 18.sp)
                Text(
                    if (left == 0L) "已到时间"
                    else
                        (if (left >= 86400) "${left/86400} 天 " else "") +
                            "%02d:%02d:%02d".format(left / 3600 % 24, left / 60 % 60, left % 60),
                    color = accent,
                    fontFamily = FontFamily.Monospace,
                    fontSize = 22.sp,
                )
                Text(
                    Instant.ofEpochMilli(end)
                        .atZone(ZoneId.systemDefault())
                        .format(DateTimeFormatter.ofPattern("yyyy.MM.dd  HH:mm")),
                    fontSize = 12.sp,
                    color = mutedInk,
                )
            }
        }
    }
    if (detail) {
        var profile by remember(uid) { mutableStateOf(local) }
        var failure by remember { mutableStateOf("") }
        val friend = s.rooms.find { !it.group && uid in it.ids("members") }
        LaunchedEffect(uid) {
            if (profile == null)
                try {
                    profile = s.api("find", json("q" to uid.toString()))
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    failure = e.message ?: "名片不可用"
                }
        }
        Panel("好友名片", { detail = false }) {
            val p = profile
            if (p != null) {
                PersonStrip(p)
                Text("UID ${p.uid}", color = mutedInk)
                if (p.str("bio").isNotBlank()) Text(p.str("bio"))
                if (uid != s.me.uid)
                    SolidAction(if (friend != null) "发消息" else "添加好友") {
                        detail = false
                        if (friend != null) {
                            if (friend.room != r.room) s.open(friend.room)
                        } else s.change("request", json("uid" to uid)) { s.error = "申请已发送" }
                    }
            } else if (failure.isNotBlank()) Text(failure) else CircularProgressIndicator()
        }
    }
}

@Composable
private fun WidgetMark(name: String, icon: ImageVector) {
    val color =
        when (name) {
            "天气" -> Color(0xffee9a27)
            "共享待办" -> Color(0xff8375e6)
            "倒计时" -> Color(0xffec7052)
            else -> accent
        }
    val faint = mutedInk.copy(alpha = .24f)
    Box(Modifier.fillMaxWidth().height(44.dp), contentAlignment = Alignment.CenterStart) {
        Canvas(Modifier.fillMaxSize()) {
            val h = size.height
            val w = size.width
            when (name) {
                "天气" -> {
                    drawCircle(
                        color,
                        h * .31f,
                        androidx.compose.ui.geometry.Offset(h * .54f, h * .5f),
                    )
                    for (i in 0..7) {
                        val angle = Math.PI * i / 4
                        val dir =
                            androidx.compose.ui.geometry.Offset(
                                kotlin.math.cos(angle).toFloat(),
                                kotlin.math.sin(angle).toFloat(),
                            )
                        val c = androidx.compose.ui.geometry.Offset(h * .54f, h * .5f)
                        drawLine(
                            color,
                            c + dir * (h * .39f),
                            c + dir * (h * .47f),
                            2.dp.toPx(),
                            StrokeCap.Round,
                        )
                    }
                }
                "位置" -> {
                    val path =
                        Path().apply {
                            moveTo(0f, h * .83f)
                            cubicTo(w * .23f, h * .09f, w * .49f, h * 1.45f, w * .89f, h * .24f)
                        }
                    drawPath(
                        path,
                        color.copy(alpha = .6f),
                        style =
                            androidx.compose.ui.graphics.drawscope.Stroke(
                                width = 2.dp.toPx(),
                                pathEffect =
                                    PathEffect.dashPathEffect(
                                        floatArrayOf(7.dp.toPx(), 4.dp.toPx())
                                    ),
                            ),
                    )
                    drawCircle(
                        color,
                        4.dp.toPx(),
                        androidx.compose.ui.geometry.Offset(w * .89f, h * .24f),
                    )
                }
                "倒计时" -> {
                    val bounds = androidx.compose.ui.geometry.Size(h * .8f, h * .8f)
                    val origin = androidx.compose.ui.geometry.Offset(h * .08f, h * .1f)
                    val pen =
                        androidx.compose.ui.graphics.drawscope.Stroke(
                            width = 4.dp.toPx(),
                            cap = StrokeCap.Round,
                        )
                    drawArc(faint, 0f, 360f, false, origin, bounds, style = pen)
                    drawArc(color, -90f, 243f, false, origin, bounds, style = pen)
                }
                else -> {
                    for (i in 0..1) {
                        val y = h * (.24f + .52f * i)
                        drawLine(
                            if (i == 0) color else faint,
                            androidx.compose.ui.geometry.Offset(h * .65f, y),
                            androidx.compose.ui.geometry.Offset(w * (.78f + i * .15f), y),
                            3.dp.toPx(),
                            StrokeCap.Round,
                        )
                    }
                    drawCircle(
                        faint,
                        h * .16f,
                        androidx.compose.ui.geometry.Offset(h * .22f, h * .76f),
                        style = androidx.compose.ui.graphics.drawscope.Stroke(width = 2.dp.toPx()),
                    )
                }
            }
        }
        when (name) {
            "共享待办" ->
                Icon(
                    Icons.Rounded.CheckCircle,
                    null,
                    Modifier.align(Alignment.TopStart).size(20.dp),
                    tint = color,
                )
            "位置" -> Icon(icon, null, Modifier.size(29.dp), tint = color)
            "天气" ->
                Icon(
                    Icons.Rounded.Cloud,
                    null,
                    Modifier.padding(start = 23.dp, top = 12.dp).size(34.dp),
                    tint = Color(0xff7daedd),
                )
        }
    }
}
