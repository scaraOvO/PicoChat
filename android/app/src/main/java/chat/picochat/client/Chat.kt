@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package chat.picochat.client

import android.content.Context
import android.text.InputType
import android.util.Base64
import android.view.Gravity
import android.widget.EditText
import androidx.activity.compose.*
import androidx.activity.result.contract.ActivityResultContracts.*
import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Forward
import androidx.compose.material.icons.automirrored.rounded.Reply
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.*
import androidx.compose.ui.text.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.graphics.toColorInt
import androidx.core.widget.doOnTextChanged
import coil.compose.AsyncImage
import kotlinx.coroutines.*
import org.json.JSONArray

private class DraftField(ctx: Context) : EditText(ctx) {
    var protect: () -> Unit = {}
    var changed: (String) -> Unit = {}
    var selection: ((Int, Int) -> Unit)? = null

    override fun onSelectionChanged(start: Int, end: Int) {
        super.onSelectionChanged(start, end)
        if (!syncing && start >= 0 && end >= 0) selection?.invoke(start, end)
    }

    var syncing = false

    init {
        inputType =
            InputType.TYPE_CLASS_TEXT or
                InputType.TYPE_TEXT_FLAG_MULTI_LINE or
                InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
        gravity = Gravity.TOP or Gravity.START
        background = null
        setPadding(0, 0, 0, 0)
        textSize = 17f
        doOnTextChanged { text, _, _, count ->
            if (!syncing) {
                // IMEs can insert clipboard text without using the context menu.
                if (count > 1) protect()
                changed(text.toString())
            }
        }
    }

    override fun onTextContextMenuItem(id: Int): Boolean {
        if (id == android.R.id.paste || id == android.R.id.pasteAsPlainText) protect()
        return super.onTextContextMenuItem(id)
    }
}

@Composable
fun Conversation(s: Session, r: Json) {
    var expanded by remember { mutableStateOf(false) }
    var draft by remember { mutableStateOf("") }
    var privateDraft by remember { mutableStateOf(false) }
    var menu by remember { mutableStateOf(false) }
    var tool by remember { mutableStateOf("") }
    var settings by remember { mutableStateOf(false) }
    var options by remember { mutableStateOf<Json?>(null) }
    var quote by remember { mutableStateOf<Json?>(null) }
    var file by remember { mutableStateOf<Json?>(null) }
    var uploading by remember { mutableStateOf(false) }
    var picked by remember { mutableStateOf(setOf<String>()) }
    var batch by remember { mutableStateOf("") }
    var gallery by remember { mutableStateOf("") }
    var retry by remember { mutableStateOf<Pair<String, String>?>(null) }
    var picking by remember { mutableStateOf(false) }
    var hit by remember { mutableIntStateOf(0) }
    var caret by remember { mutableStateOf(0 to 0) }
    var due by remember { mutableLongStateOf(0) }
    var search by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    var revealed by remember { mutableStateOf("") }
    val list = rememberLazyListState()
    val ctx = LocalContext.current
    val muted = s.muted(r)
    val rows = s.messages
    var processing by remember { mutableStateOf(false) }
    val matches =
        remember(rows, query) {
            if (query.isBlank()) emptyList()
            else
                rows.indices.filter {
                    rows[it].str("text").contains(query, true) ||
                        rows[it].obj("file").str("name").contains(query, true)
                }
        }
    val current = matches.getOrNull(hit)
    LaunchedEffect(query, current) { if (current != null) list.scrollToItem(current) }
    fun choose(m: Json) {
        if (processing) return
        val id = m.str("_id")
        if (m.optBoolean("recalled") || m.optBoolean("burn") || m.has("box")) return
        picked = if (id in picked) picked - id else if (picked.size < 50) picked + id else picked
    }
    LaunchedEffect(rows) {
        if (picked.isNotEmpty())
            picked =
                picked.intersect(
                    rows.filterNot { it.optBoolean("recalled") }.map { it.str("_id") }.toSet()
                )
        if (hit >= matches.size) hit = 0
    }
    LaunchedEffect(
        privateDraft,
        tool,
        uploading,
        picking,
        caret,
        draft,
        due,
        s.connected,
        s.live(r),
    ) {
        if (privateDraft || due > 0) {
            s.typing(r.room, "")
            return@LaunchedEffect
        }
        val activity =
            when {
                uploading -> "upload"
                picking -> "file"
                tool == "表情" -> "emoji"
                else -> ""
            }
        if (activity.isNotEmpty()) s.typing(r.room, "…", activity = activity)
        else s.typing(r.room, draft, caret.first, caret.second)
    }
    fun back() {
        if (picked.isNotEmpty()) picked = emptySet()
        else if (expanded) expanded = false
        else if (search) {
            search = false
            query = ""
        } else s.open("")
    }
    fun protect() {
        if (!privateDraft) {
            privateDraft = true
            s.typing(r.room, "")
        }
    }
    fun send() {
        if (muted || s.sending || uploading || (draft.isBlank() && file == null)) return
        val body = json("room" to r.room, "text" to draft)
        quote?.let { body.put("reply", it.str("_id")) }
        file?.let { body.put("file", it.str("key")) }

        if (due > 0) body.put("due", due)
        val payload = body.toString()
        val key =
            retry?.takeIf { it.first == payload }?.second ?: java.util.UUID.randomUUID().toString()
        retry = payload to key
        body.put("clientId", key)
        s.sending = true
        s.task {
            try {
                s.api("send", body)
                s.typing(r.room, "")
                draft = ""
                quote = null
                file = null
                expanded = false
                retry = null
                privateDraft = false
                if (due > 0) s.error = "已安排发送"
                due = 0
                s.sync()
            } finally {
                s.sending = false
            }
        }
    }
    val pick =
        rememberLauncherForActivityResult(OpenDocument()) { uri ->
            picking = false
            if (uri != null) {
                uploading = true
                s.task {
                    try {
                        file = s.upload(uri)
                    } finally {
                        uploading = false
                    }
                }
            }
        }
    BackHandler { back() }
    val feedback = LocalHapticFeedback.current
    LaunchedEffect(s.pat) {
        if (s.pat == s.me.uid) feedback.performHapticFeedback(HapticFeedbackType.LongPress)
    }
    val focus = LocalFocusManager.current
    var following by remember(r.room) { mutableStateOf(true) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(list, r.room, search) {
        if (!search)
            snapshotFlow { list.isScrollInProgress to list.canScrollForward }
                .collect { (moving, more) -> if (moving || !more) following = !more }
    }
    // Keep the newest row visible as the keyboard or multiline editor changes height.
    LaunchedEffect(list, expanded, search) {
        if (!expanded && !search)
            snapshotFlow { list.layoutInfo.viewportSize.height }
                .collect { height ->
                    if (
                        height > 0 &&
                            following &&
                            !list.isScrollInProgress &&
                            list.layoutInfo.totalItemsCount > 1
                    )
                        list.scrollToItem(list.layoutInfo.totalItemsCount - 1)
                }
    }
    LaunchedEffect(rows.lastOrNull()?.str("_id"), expanded, search, s.writing.isNotEmpty()) {
        if (following && !expanded && !search && rows.isNotEmpty()) list.scrollToItem(rows.size)
    }
    Column(Modifier.fillMaxSize()) {
        Row(
            Modifier.fillMaxWidth().background(paper).padding(horizontal = 4.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Action(Icons.AutoMirrored.Rounded.ArrowBack, "返回", ::back)
            Row(
                Modifier.weight(1f).clickable { settings = true },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Avatar(if (r.group) r else s.peer(r), s.title(r), 38)
                Column {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            s.title(r),
                            Modifier.weight(1f, false),
                            fontSize = 17.sp,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        if (!r.group) Badges(s.peer(r))
                    }
                    Text(
                        if (r.group) "${r.ids("members").size} 人"
                        else
                            listOf(s.peer(r).str("status"), mood(s.peer(r)))
                                .filter { it.isNotEmpty() }
                                .joinToString(" · "),
                        fontSize = 12.sp,
                        lineHeight = 16.sp,
                        color = mutedInk,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            if (!expanded) {
                Action(Icons.Rounded.Search, "搜索") {
                    search = !search
                    query = ""
                }
                Action(Icons.Rounded.MoreHoriz, "会话设置") { settings = true }
            }
        }
        HorizontalDivider(color = rule)
        AnimatedVisibility(search && !expanded) {
            Row(
                Modifier.padding(horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(Modifier.weight(1f)) {
                    Input("搜索消息", query) {
                        query = it
                        hit = 0
                    }
                }
                Text("${if(current==null)0 else hit+1}/${matches.size}")
                Action(Icons.Rounded.KeyboardArrowUp, "上一条") {
                    if (matches.isNotEmpty()) hit = (hit + matches.size - 1) % matches.size
                }
                Action(Icons.Rounded.KeyboardArrowDown, "下一条") {
                    if (matches.isNotEmpty()) hit = (hit + 1) % matches.size
                }
            }
        }
        if (!expanded) {
            if (r.str("announcement").isNotEmpty()) Header(r.str("announcement"))
            val tint =
                remember(r.pref.str("background")) {
                    runCatching {
                            androidx.compose.ui.graphics.Color(
                                r.pref.str("background").toColorInt()
                            )
                        }
                        .getOrDefault(androidx.compose.ui.graphics.Color.Transparent)
                }
            Box(Modifier.weight(1f).fillMaxWidth().background(wash).background(tint)) {
                Backdrop(s, r, r.str("wallpaper"), Modifier.matchParentSize())
                LazyColumn(
                    Modifier.fillMaxSize().pointerInput(focus) {
                        detectTapGestures { focus.clearFocus() }
                    },
                    state = list,
                    contentPadding = PaddingValues(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    itemsIndexed(rows, key = { _, m -> m.str("_id") }) { i, msg ->
                        val stamp = msg.optLong("time")
                        val previous = rows.getOrNull(i - 1)?.optLong("time") ?: 0L
                        Column(Modifier.animateItem()) {
                            if (
                                previous == 0L ||
                                    stamp - previous >= 300000L ||
                                    localDate(stamp) != localDate(previous)
                            ) {
                                Text(
                                    messageTime(stamp),
                                    Modifier.align(Alignment.CenterHorizontally)
                                        .padding(vertical = 6.dp),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            val selected = msg.str("_id") in picked
                            Box(
                                Modifier.fillMaxWidth()
                                    .background(
                                        when {
                                            selected -> MaterialTheme.colorScheme.secondaryContainer
                                            i == current ->
                                                MaterialTheme.colorScheme.tertiaryContainer
                                            else -> androidx.compose.ui.graphics.Color.Transparent
                                        },
                                        RoundedCornerShape(16.dp),
                                    )
                            ) {
                                Bubble(
                                    s,
                                    r,
                                    msg,
                                    { options = msg },
                                    { revealed = it },
                                    query,
                                    { gallery = it },
                                )
                                if (picked.isNotEmpty())
                                    Box(
                                        Modifier.matchParentSize().clickable { choose(msg) },
                                        contentAlignment =
                                            if (msg.optInt("from") == s.me.uid)
                                                Alignment.CenterStart
                                            else Alignment.CenterEnd,
                                    ) {
                                        Icon(
                                            if (selected) Icons.Rounded.CheckCircle
                                            else Icons.Rounded.RadioButtonUnchecked,
                                            "选择",
                                            tint = MaterialTheme.colorScheme.primary,
                                        )
                                    }
                            }
                        }
                    }
                    item { Spacer(Modifier.height(1.dp)) }
                }
            }
            if (!following && !search) {
                FilledTonalIconButton(
                    onClick = {
                        scope.launch {
                            list.scrollToItem(rows.size)
                            following = true
                        }
                    },
                    modifier = Modifier.align(Alignment.End).padding(end = 12.dp),
                ) {
                    Icon(Icons.Rounded.ArrowDownward, "回到最新消息")
                }
            }
            if (!search && s.writing.isNotEmpty())
                Row(
                    Modifier.padding(horizontal = 16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (r.group) {
                        Row(horizontalArrangement = Arrangement.spacedBy((-6).dp)) {
                            s.writing.keys.take(3).forEach { Avatar(s.user(it), size = 24) }
                        }
                        Text(" 正在输入…", style = MaterialTheme.typography.labelSmall)
                    } else if (s.live(r)) {
                        Avatar(s.peer(r), size = 24)
                        Spacer(Modifier.width(6.dp))
                        LivePreview(s.writing.values.first(), if (privateDraft) "" else draft)
                    }
                }
        }
        if (picked.isNotEmpty()) {
            Row(
                Modifier.fillMaxWidth().padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Action(Icons.Rounded.Close, "取消") { picked = emptySet() }
                Text("${picked.size}/50")
                Spacer(Modifier.weight(1f))
                Action(Icons.Rounded.Star, "收藏") { batch = "star" }
                Action(Icons.AutoMirrored.Rounded.Forward, "转发") { batch = "forward" }
                Action(Icons.Rounded.Delete, "删除") { batch = "delete" }
            }
        } else
            Surface(
                Modifier.then(if (expanded) Modifier.weight(1f) else Modifier)
                    .fillMaxWidth()
                    .animateContentSize(),
                color = paper,
            ) {
                Column(Modifier.padding(horizontal = 4.dp, vertical = 8.dp)) {
                    if (quote != null || file != null || due > 0)
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                listOfNotNull(
                                        quote?.str("text"),
                                        file?.str("name"),
                                        if (due > 0) clock(due) else null,
                                    )
                                    .joinToString(" · "),
                                Modifier.weight(1f),
                                maxLines = 1,
                            )
                            Action(Icons.Rounded.Close, "清除") {
                                quote = null
                                file = null

                                due = 0
                            }
                        }
                    Row(
                        Modifier.then(if (expanded) Modifier.weight(1f) else Modifier),
                        verticalAlignment =
                            if (expanded) Alignment.Top else Alignment.CenterVertically,
                    ) {
                        if (!expanded)
                            IconButton(
                                { menu = true },
                                enabled = !muted && !s.sending && !uploading,
                            ) {
                                Icon(Icons.Rounded.Add, "更多", tint = accent)
                            }
                        Box(Modifier.weight(1f).clip(RoundedCornerShape(17.dp)).background(wash)) {
                            val colors = MaterialTheme.colorScheme
                            AndroidView(
                                factory = { DraftField(it) },
                                modifier =
                                    Modifier.fillMaxWidth()
                                        .padding(
                                            start = 12.dp,
                                            end = 42.dp,
                                            top = 10.dp,
                                            bottom = 10.dp,
                                        )
                                        .then(
                                            if (expanded) Modifier.fillMaxHeight()
                                            else Modifier.heightIn(26.dp, 120.dp)
                                        ),
                                update = { v ->
                                    v.protect = { if (!r.group) protect() }
                                    v.changed = { text ->
                                        draft = text
                                        val pos = v.selectionStart.takeIf { it >= 0 } ?: text.length
                                        caret = pos to (v.selectionEnd.takeIf { it >= 0 } ?: pos)
                                    }
                                    v.selection = { a, b -> caret = a to b }
                                    v.isEnabled = !muted && !s.sending
                                    v.setTextColor(colors.onSurface.toArgb())
                                    v.setHintTextColor(colors.onSurfaceVariant.toArgb())
                                    v.hint =
                                        if (muted) "已禁言" else if (privateDraft) "隐私输入" else "消息"
                                    if (v.text.toString() != draft) {
                                        v.syncing = true
                                        v.setText(draft)
                                        v.setSelection(draft.length)
                                        v.syncing = false
                                    }
                                },
                            )

                            Box(Modifier.align(Alignment.TopEnd).width(40.dp)) {
                                Action(
                                    if (expanded) Icons.Rounded.FullscreenExit
                                    else Icons.Rounded.Fullscreen,
                                    if (expanded) "收起" else "全屏输入",
                                ) {
                                    expanded = !expanded
                                }
                            }
                        }
                        if (
                            !expanded &&
                                draft.isEmpty() &&
                                file == null &&
                                due == 0L &&
                                !muted &&
                                !uploading
                        )
                            Action(Icons.Rounded.EmojiEmotions, "表情") { tool = "表情" }
                        if (!expanded) {
                            if (!r.group) {
                                Icon(
                                    if (privateDraft) Icons.Rounded.VisibilityOff
                                    else Icons.Rounded.Visibility,
                                    "本次隐私输入",
                                    Modifier.combinedClickable(
                                            onClick = {
                                                if (privateDraft && due == 0L) privateDraft = false
                                                else protect()
                                            },
                                            onLongClick = ::protect,
                                        )
                                        .padding(12.dp),
                                    tint =
                                        if (privateDraft) MaterialTheme.colorScheme.primary
                                        else MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            if (draft.isNotEmpty() || file != null || uploading)
                                FilledIconButton(
                                    ::send,
                                    enabled =
                                        !s.sending &&
                                            !muted &&
                                            !uploading &&
                                            (draft.isNotBlank() || file != null),
                                ) {
                                    if (s.sending || uploading)
                                        CircularProgressIndicator(Modifier.size(20.dp))
                                    else Icon(Icons.Rounded.ArrowUpward, "发送")
                                }
                        }
                    }
                    if (expanded)
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                if (privateDraft) "隐私输入" else "全屏输入",
                                Modifier.weight(1f),
                                color = mutedInk,
                            )
                            FilledIconButton(
                                ::send,
                                enabled =
                                    !muted &&
                                        !s.sending &&
                                        !uploading &&
                                        (draft.isNotBlank() || file != null),
                            ) {
                                Icon(Icons.Rounded.ArrowUpward, "发送")
                            }
                        }
                }
            }
    }
    if (menu || tool == "聊天小组件")
        ToolTray(
            tool == "聊天小组件",
            due > 0,
            {
                menu = false
                tool = ""
            },
        ) { name ->
            menu = false
            when (name) {
                "返回" -> {
                    menu = true
                    tool = ""
                }
                "图片或文件" -> {
                    picking = true
                    pick.launch(arrayOf("*/*"))
                }
                "定时发送" -> {
                    val cal = java.util.Calendar.getInstance()
                    android.app
                        .DatePickerDialog(
                            ctx,
                            { _, y, m, d ->
                                android.app
                                    .TimePickerDialog(
                                        ctx,
                                        { _, h, min ->
                                            cal.set(y, m, d, h, min, 0)
                                            due = cal.timeInMillis
                                            protect()
                                        },
                                        cal.get(java.util.Calendar.HOUR_OF_DAY),
                                        cal.get(java.util.Calendar.MINUTE),
                                        true,
                                    )
                                    .show()
                            },
                            cal.get(java.util.Calendar.YEAR),
                            cal.get(java.util.Calendar.MONTH),
                            cal.get(java.util.Calendar.DAY_OF_MONTH),
                        )
                        .show()
                }
                else -> tool = name
            }
        }
    when (tool) {
        "好友名片",
        "共享待办",
        "倒计时" -> CardEditor(s, r, tool) { tool = "" }
        "天气",
        "位置" -> PlacePicker(s, r, if (tool == "天气") "weather" else "location") { tool = "" }
        "表情" -> StickerPicker(s, r) { tool = "" }
    }
    if (settings) RoomOptions(s, r) { settings = false }
    options?.let { msg ->
        MessageMenu(s, r, msg, { options = null }, { quote = msg }, { choose(msg) })
    }
    if (gallery.isNotEmpty()) {
        val files =
            remember(rows) {
                rows.map { it.obj("file") }.filter { it.str("mime").startsWith("image/") }
            }
        val idx = files.indexOfFirst { it.str("key") == gallery }
        if (idx >= 0) Gallery(s, r, files, idx) { gallery = "" }
        else LaunchedEffect(idx) { gallery = "" }
    }
    if (batch.isNotEmpty()) {
        fun applyBatch(dest: String = "") {
            if (processing) return
            processing = true
            val cmd = batch
            batch = ""
            val ids = rows.map { it.str("_id") }.filter { it in picked }
            s.task {
                try {
                    if (cmd == "forward") {
                        for (id in ids) {
                            s.api("send", json("room" to dest, "source" to r.room, "forward" to id))
                            picked = picked - id
                        }
                    } else {
                        s.api(
                            "batch",
                            json("room" to r.room, "cmd" to cmd, "ids" to JSONArray(ids)),
                        )
                        picked = picked - ids.toSet()
                    }
                } finally {
                    processing = false
                    s.sync()
                }
            }
        }
        if (batch == "forward")
            Panel("转发到", { batch = "" }) {
                s.rooms.forEach { dest ->
                    ListItem({ Line(s.title(dest)) }, Modifier.clickable { applyBatch(dest.room) })
                }
            }
        else if (batch == "delete")
            AlertDialog(
                { batch = "" },
                title = { Text("仅删除自己的记录？") },
                confirmButton = { TextButton({ applyBatch() }) { Text("删除") } },
                dismissButton = { TextButton({ batch = "" }) { Text("取消") } },
            )
        else LaunchedEffect(batch) { applyBatch() }
    }
    if (revealed.isNotEmpty()) {
        LaunchedEffect(revealed) {
            delay(10000)
            revealed = ""
        }
        androidx.lifecycle.compose.LifecycleEventEffect(
            androidx.lifecycle.Lifecycle.Event.ON_PAUSE
        ) {
            revealed = ""
        }
        AlertDialog(
            { revealed = "" },
            confirmButton = { TextButton({ revealed = "" }) { Text("关闭") } },
            text = { Text(revealed) },
        )
    }
}

private fun localDate(stamp: Long) =
    java.time.Instant.ofEpochMilli(stamp).atZone(java.time.ZoneId.systemDefault()).toLocalDate()

private fun messageTime(stamp: Long) =
    java.text
        .SimpleDateFormat(
            if (android.text.format.DateUtils.isToday(stamp)) "HH:mm" else "yyyy-MM-dd HH:mm",
            java.util.Locale.getDefault(),
        )
        .format(java.util.Date(stamp))

private fun Session.action(
    r: Json,
    m: Json,
    cmd: String,
    emoji: String = "",
    done: (Json) -> Unit = {},
) =
    change(
        "message",
        json("room" to r.room, "mid" to m.str("_id"), "cmd" to cmd, "emoji" to emoji),
        done,
    )

@Composable
private fun Bubble(
    s: Session,
    r: Json,
    m: Json,
    menu: () -> Unit,
    reveal: (String) -> Unit,
    query: String,
    view: (String) -> Unit,
) {
    val text = m.str("text")
    if (m.optInt("pat") != 0 || m.optBoolean("recalled")) {
        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
            Text(
                if (m.optBoolean("recalled")) "消息已撤回" else text,
                Modifier.combinedClickable(onClick = {}, onLongClick = menu).padding(6.dp),
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        return
    }
    val file = m.obj("file")
    val mime = file.str("mime")
    val visual = mime.startsWith("image/") || mime.startsWith("video/")
    val links = m.items("links")
    val widget = m.obj("widget")
    val rich = widget.str("kind") in listOf("contact", "todo", "timer")
    val place = widget.str("kind") in listOf("weather", "location")
    val emoji =
        remember(text) {
            text.isNotBlank() &&
                text.codePoints().allMatch {
                    it in 0x1F000..0x1FAFF ||
                        it in 0x2600..0x27BF ||
                        it == 0xFE0F ||
                        it == 0x200D ||
                        Character.isWhitespace(it)
                }
        }
    val bare = !m.optBoolean("burn") && (visual || links.isNotEmpty() || emoji || place || rich)
    val from = m.optInt("from")
    val mine = from == s.me.uid
    val haptic = LocalHapticFeedback.current
    val time = m.optLong("time")
    val peer = s.peer(r).uid.toString()
    val receipt =
        when {
            !mine || r.group -> ""
            r.obj("read").optLong(peer) >= time -> "已读"
            r.obj("delivered").optLong(peer) >= time -> "已送达"
            else -> "已发送"
        }
    Row(
        Modifier.fillMaxWidth(),
        horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start,
    ) {
        if (!mine) {
            val angle by
                animateFloatAsState(
                    if (s.pat == from) 14f else 0f,
                    spring(dampingRatio = .28f),
                    label = "pat",
                )
            Box(
                Modifier.rotate(angle)
                    .combinedClickable(
                        onClick = {},
                        onDoubleClick = {
                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                            s.change("send", json("room" to r.room, "pat" to from))
                        },
                    )
            ) {
                Avatar(s.user(from), size = 34)
            }
            Spacer(Modifier.width(8.dp))
        }
        Column(
            Modifier.widthIn(max = 285.dp),
            horizontalAlignment = if (mine) Alignment.End else Alignment.Start,
        ) {
            Surface(
                Modifier.widthIn(max = 285.dp)
                    .combinedClickable(
                        onLongClick = menu,
                        onDoubleClick = {
                            if (!m.optBoolean("burn") && !m.optBoolean("recalled"))
                                s.action(r, m, "react", "👍")
                        },
                        onClick = {
                            if (mime.startsWith("image/")) view(file.str("key"))
                            else if (m.optBoolean("burn") && !m.optBoolean("consumed"))
                                s.action(r, m, "open") { reveal(it.str("text")) }
                        },
                    ),
                color =
                    if (bare) androidx.compose.ui.graphics.Color.Transparent
                    else if (mine) MaterialTheme.colorScheme.primaryContainer else paper,
                shape =
                    if (bare) androidx.compose.ui.graphics.RectangleShape
                    else
                        RoundedCornerShape(
                            20.dp,
                            20.dp,
                            if (mine) 5.dp else 20.dp,
                            if (mine) 20.dp else 5.dp,
                        ),
            ) {
                Column(
                    if (bare) Modifier else Modifier.padding(horizontal = 14.dp, vertical = 9.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    if (r.group && !mine)
                        Text(
                            s.name(s.user(from)),
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.primary,
                        )
                    if (m.has("reply"))
                        Text(
                            "↪ " +
                                (s.messages.find { it.str("_id") == m.str("reply") }?.str("text")
                                    ?: "消息不可用"),
                            style = MaterialTheme.typography.bodySmall,
                            maxLines = 2,
                        )
                    if (m.has("file")) Attachment(s, r, m.obj("file"))
                    if (rich) InlineCard(s, r, m, menu)
                    else if (place) PlaceCard(s, widget)
                    else if (
                        links.firstOrNull()?.optBoolean("only") != true &&
                            !(visual && text == "📎 " + file.str("name"))
                    )
                        Text(
                            buildAnnotatedString {
                                append(text)
                                val pos = text.indexOf(query, ignoreCase = true)
                                if (query.isNotBlank() && pos >= 0)
                                    addStyle(
                                        SpanStyle(
                                            background =
                                                androidx.compose.ui.graphics.Color(0xffffdc75),
                                            color = androidx.compose.ui.graphics.Color.Black,
                                        ),
                                        pos,
                                        pos + query.length,
                                    )
                            },
                            style =
                                if (emoji) MaterialTheme.typography.headlineLarge
                                else MaterialTheme.typography.bodyLarge,
                        )
                    links.forEachIndexed { index, link ->
                        LinkCard(s, r.room, m.str("_id"), index, link)
                    }
                    val choices = m.optJSONArray("options")
                    if (choices != null)
                        for (i in 0 until choices.length()) {
                            val votes = m.obj("votes")
                            val n = votes.keys().asSequence().count { votes.optInt(it) == i }
                            TextButton({
                                s.change(
                                    "message",
                                    json(
                                        "room" to r.room,
                                        "mid" to m.str("_id"),
                                        "cmd" to "vote",
                                        "index" to i,
                                    ),
                                )
                            }) {
                                Text(choices.getString(i) + " · " + n)
                            }
                        }
                    if (receipt.isNotEmpty())
                        Text(
                            when (receipt) {
                                "已读" -> "✓✓"
                                "已送达" -> "✓✓"
                                else -> "✓"
                            },
                            Modifier.align(Alignment.End),
                            style = MaterialTheme.typography.labelSmall,
                            color =
                                if (receipt == "已读") MaterialTheme.colorScheme.primary
                                else MaterialTheme.colorScheme.outline,
                        )
                }
            }
            val reactions = m.obj("reactions")
            val counts =
                remember(m) {
                    reactions
                        .keys()
                        .asSequence()
                        .flatMap { listOf(reactions.str(it)) + m.obj("extraReactions").strings(it) }
                        .groupingBy { it }
                        .eachCount()
                }
            if (counts.isNotEmpty())
                Row(
                    Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    for ((e, n) in counts) {
                        val uid = s.me.uid.toString()
                        val active =
                            reactions.str(uid) == e || e in m.obj("extraReactions").strings(uid)
                        FilterChip(
                            active,
                            { s.action(r, m, "react", e) },
                            { Text(if (n > 1) "$e $n" else e) },
                        )
                    }
                }
        }
    }
}

@Composable
private fun Attachment(s: Session, r: Json, file: Json) {
    val resolver = LocalContext.current.contentResolver
    var bytes by remember(file.str("key")) { mutableStateOf<ByteArray?>(null) }
    suspend fun load(): ByteArray {
        val result = s.api("download", json("key" to file.str("key"), "room" to r.room))
        return Base64.decode(result.str("data"), Base64.DEFAULT)
    }
    if (file.str("mime").startsWith("image/")) {
        LaunchedEffect(file.str("key")) {
            try {
                bytes = s.picture(r.room, file.str("key"))
            } catch (e: java.util.concurrent.CancellationException) {
                throw e
            } catch (_: Exception) {}
        }
        bytes?.let {
            val size = if (file.optBoolean("sticker")) 130.dp else 230.dp
            AsyncImage(
                it,
                file.str("name"),
                Modifier.widthIn(max = size).heightIn(max = size).clip(RoundedCornerShape(16.dp)),
            )
        }
    }
    val video = file.str("mime").startsWith("video/")
    if (video) VideoTile(file.str("key")) { load() }
    val save =
        rememberLauncherForActivityResult(
            CreateDocument(file.str("mime").ifEmpty { "application/octet-stream" })
        ) { uri ->
            if (uri != null)
                s.task {
                    val data = bytes ?: load()
                    withContext(Dispatchers.IO) {
                        requireNotNull(resolver.openOutputStream(uri)).use { it.write(data) }
                    }
                    s.error = "已保存"
                }
        }
    if (video || file.str("mime").startsWith("image/"))
        IconButton({ save.launch(file.str("name")) }, Modifier.size(32.dp)) {
            Icon(Icons.Rounded.Download, "下载原件", Modifier.size(17.dp))
        }
    else
        TextButton({ save.launch(file.str("name")) }) {
            Icon(Icons.Rounded.Download, "下载原件")
            Line(file.str("name"))
        }
}

@Composable
private fun MessageMenu(
    s: Session,
    r: Json,
    m: Json,
    close: () -> Unit,
    reply: () -> Unit,
    choose: () -> Unit,
) {
    val clipboard = LocalClipboard.current
    val scope = rememberCoroutineScope()
    var forward by remember { mutableStateOf(false) }
    Panel("消息", close) {
        Text(messageTime(m.optLong("time")))
        if (forward) {
            s.rooms.forEach { dest ->
                ListItem(
                    { Line(s.title(dest)) },
                    Modifier.clickable {
                        s.change(
                            "send",
                            json("room" to dest.room, "source" to r.room, "forward" to m.str("_id")),
                        ) {
                            close()
                        }
                    },
                )
            }
        } else if (!m.optBoolean("recalled")) {
            if (!m.optBoolean("burn")) {
                Row {
                    listOf("👍", "❤️", "😂", "😮", "😢", "🎉").forEach { emoji ->
                        IconButton({
                            s.action(r, m, "react", emoji)
                            close()
                        }) {
                            Text(emoji)
                        }
                    }
                }
                Row {
                    Action(Icons.Rounded.Checklist, "多选") {
                        choose()
                        close()
                    }
                    Action(Icons.Rounded.ContentCopy, "复制") {
                        scope.launch {
                            clipboard.setClipEntry(
                                ClipEntry(
                                    android.content.ClipData.newPlainText("PicoChat", m.str("text"))
                                )
                            )
                            close()
                        }
                    }
                    Action(Icons.AutoMirrored.Rounded.Reply, "引用") {
                        reply()
                        close()
                    }
                    Action(Icons.AutoMirrored.Rounded.Forward, "转发") { forward = true }
                    Action(
                        if (m.optBoolean("star")) Icons.Rounded.Star else Icons.Rounded.StarBorder,
                        "收藏",
                    ) {
                        s.action(r, m, "star")
                        close()
                    }
                }
            }
            Row {
                if (m.optInt("from") == s.me.uid || s.boss(r))
                    TextButton({
                        s.action(r, m, "recall")
                        close()
                    }) {
                        Text("撤回")
                    }
                TextButton({
                    s.action(r, m, "delete")
                    close()
                }) {
                    Text("删除", color = MaterialTheme.colorScheme.error)
                }
            }
        } else Text("消息已撤回")
    }
}

@Composable
private fun LinkCard(s: Session, room: String, mid: String, index: Int, link: Json) {
    val url = link.str("url")
    val uri = android.net.Uri.parse(url)
    if (
        uri.scheme !in listOf("https", "http") ||
            uri.host != link.str("host") ||
            uri.userInfo != null
    ) {
        Text(url)
        return
    }
    val opener = LocalUriHandler.current
    var card by remember(mid, url) { mutableStateOf(Json()) }
    val bytes =
        remember(card) {
            card
                .str("thumbnail")
                .takeIf { it.isNotEmpty() }
                ?.let { Base64.decode(it, Base64.DEFAULT) }
        }
    LaunchedEffect(mid, url) {
        try {
            card = s.api("preview", json("room" to room, "mid" to mid, "index" to index))
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            /* Keep the original link when metadata is unavailable. */
        }
    }
    Row(
        Modifier.fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surfaceContainerHigh)
            .clickable { runCatching { opener.openUri(url) }.onFailure { s.error = "无法打开链接" } }
            .padding(10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    link.str("host"),
                    Modifier.weight(1f, false),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.primary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Icon(Icons.Rounded.OpenInNew, "打开链接", Modifier.padding(start = 4.dp).size(13.dp))
            }
            Text(
                card.str("title").ifBlank { url },
                style = MaterialTheme.typography.titleSmall,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            val desc = card.str("description")
            if (desc.isNotBlank() && desc != card.str("title"))
                Text(
                    desc,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
        }
        if (bytes != null)
            AsyncImage(
                bytes,
                null,
                Modifier.size(64.dp).clip(RoundedCornerShape(10.dp)),
                contentScale = ContentScale.Crop,
            )
    }
}

@Composable
private fun VideoTile(key: String, load: suspend () -> ByteArray) {
    val ctx = LocalContext.current
    var play by remember(key) { mutableStateOf(false) }
    var path by remember(key) { mutableStateOf<java.io.File?>(null) }
    var error by remember(key) { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    DisposableEffect(key) { onDispose { path?.delete() } }
    Box(
        Modifier.size(226.dp, 136.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(MaterialTheme.colorScheme.surfaceContainerHighest),
        contentAlignment = Alignment.Center,
    ) {
        if (!play)
            FilledIconButton({
                play = true
                error = false
                scope.launch {
                    var temporary: java.io.File? = null
                    try {
                        val bytes = load()
                        withContext(Dispatchers.IO) {
                            temporary = java.io.File.createTempFile("video-", ".mp4", ctx.cacheDir)
                            temporary!!.writeBytes(bytes)
                        }
                        path = temporary
                    } catch (e: CancellationException) {
                        throw e
                    } catch (_: Exception) {
                        error = true
                        play = false
                    } finally {
                        if (path == null) temporary?.delete()
                    }
                }
            }) {
                Icon(Icons.Rounded.PlayArrow, "播放视频")
            }
        else if (path == null) CircularProgressIndicator()
        else
            AndroidView(
                factory = { context ->
                    android.widget.VideoView(context).apply {
                        setMediaController(android.widget.MediaController(context))
                        setOnErrorListener { _, _, _ ->
                            error = true
                            play = false
                            path?.delete()
                            path = null
                            true
                        }
                        setVideoPath(path!!.absolutePath)
                        start()
                    }
                },
                modifier = Modifier.fillMaxSize(),
                onRelease = { it.stopPlayback() },
            )
        if (error)
            Text(
                "无法播放，可下载原件",
                Modifier.align(Alignment.BottomCenter),
                style = MaterialTheme.typography.labelSmall,
            )
    }
}

@Composable
private fun StickerPicker(s: Session, r: Json, close: () -> Unit) {
    var busy by remember { mutableStateOf(false) }
    val pick =
        rememberLauncherForActivityResult(OpenDocument()) { uri ->
            if (uri != null) {
                busy = true
                s.task {
                    try {
                        val data = s.upload(uri, avatar = true)
                        s.api("upload", data.put("sticker", true))
                        s.sync()
                    } finally {
                        busy = false
                    }
                }
            }
        }
    Panel("表情", close) {
        FilledTonalButton({ pick.launch(arrayOf("image/*")) }, enabled = !busy) {
            Icon(Icons.Rounded.Add, null)
            Text("添加表情")
        }
        if (busy) LinearProgressIndicator()
        for (row in s.me.items("stickers").asReversed().chunked(4)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                for (item in row) {
                    val key = item.str("key")
                    var data by remember(key) { mutableStateOf<ByteArray?>(null) }
                    LaunchedEffect(key) {
                        try {
                            data =
                                Base64.decode(
                                    s.api("download", json("key" to key)).str("data"),
                                    Base64.DEFAULT,
                                )
                        } catch (e: CancellationException) {
                            throw e
                        } catch (_: Exception) {}
                    }
                    AsyncImage(
                        data,
                        item.str("name"),
                        Modifier.weight(1f).aspectRatio(1f).clickable(
                            enabled = !busy && data != null
                        ) {
                            busy = true
                            s.task {
                                try {
                                    s.api("send", json("room" to r.room, "file" to key))
                                    s.sync()
                                    close()
                                } finally {
                                    busy = false
                                }
                            }
                        },
                    )
                }
                if (row.size < 4) Spacer(Modifier.weight((4 - row.size).toFloat()))
            }
        }
    }
}
