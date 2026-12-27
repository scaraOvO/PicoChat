@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package chat.picochat.client

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.automirrored.rounded.VolumeOff
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray

@Composable
fun Panel(title: String, close: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    ModalBottomSheet(onDismissRequest = close) {
        Column(
            Modifier.fillMaxWidth()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(start = 20.dp, end = 20.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(title, style = MaterialTheme.typography.titleLarge)
            content()
        }
    }
}

@Composable
fun Toggle(label: String, enabled: Boolean, set: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, Modifier.weight(1f))
        Switch(enabled, set)
    }
}

@Composable
fun Contacts(s: Session, title: String, close: () -> Unit) {
    var name by remember { mutableStateOf("") }
    var found by remember { mutableStateOf<Json?>(null) }
    val members = remember { mutableStateListOf<Int>() }
    Panel(title, close) {
        if (title == "添加好友") {
            ReadCode(s) { id ->
                name = id
                found = null
                s.task {
                    val p = s.api("find", json("q" to id))
                    if (name == id) found = p
                }
            }
            Input("用户名或 UID", name) {
                name = it
                found = null
            }
            Button({
                val q = name
                s.task {
                    val p = s.api("find", json("q" to q.trim().removePrefix("@")))
                    if (q == name) found = p
                }
            }) {
                Text("查找")
            }
            found?.let { p ->
                ListItem(
                    { Text(s.name(p)) },
                    leadingContent = { Avatar(p) },
                    supportingContent = { Text("@" + p.str("name")) },
                    trailingContent = {
                        Action(Icons.Rounded.PersonAdd, "发送申请") {
                            s.change("request", json("uid" to p.uid)) {
                                close()
                                s.error = "已发送申请"
                            }
                        }
                    },
                )
            }
        } else {
            Input("群名", name) { name = it }
            Button(
                {
                    s.change("group", json("title" to name, "members" to JSONArray(members))) {
                        close()
                    }
                },
                enabled = members.isNotEmpty() && name.isNotBlank(),
            ) {
                Text("创建群聊")
            }
            s.rooms
                .filterNot { it.group }
                .forEach { r ->
                    val p = s.peer(r)
                    ListItem(
                        { Text(s.name(p)) },
                        leadingContent = { Avatar(p) },
                        trailingContent = {
                            Checkbox(
                                p.uid in members,
                                { if (it) members.add(p.uid) else members.remove(p.uid) },
                            )
                        },
                    )
                }
        }
    }
}

@Composable
fun Account(s: Session) {
    val me = s.me
    var panel by remember { mutableStateOf("") }
    val close = { panel = "" }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        Row(
            Modifier.fillMaxWidth().clickable { panel = "个人资料" }.padding(20.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Avatar(me, size = 66)
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        me.str("nick"),
                        fontWeight = FontWeight.Bold,
                        fontSize = 21.sp,
                        modifier = Modifier.weight(1f, false),
                    )
                    Badges(me)
                }
                Text("@" + me.str("name") + "  ·  " + me.uid, color = mutedInk, fontSize = 13.sp)
                if (me.str("bio").isNotBlank()) Text(me.str("bio"), fontSize = 14.sp)
            }
            Icon(Icons.Rounded.Edit, "个人资料", tint = accent)
        }
        HorizontalDivider(color = rule)
        MyCode(s)
        Personal(s)
        HorizontalDivider(color = rule)
        Header("外观")
        Box(Modifier.padding(horizontal = 18.dp)) {
            SwitchLine(listOf("跟随系统", "浅色", "深色"), s.theme) { s.theme = it }
        }
        Header("输入与隐私")
        Toggle("打字机", me.optBoolean("typewriter", true)) {
            s.change("typewriter", json("enabled" to it))
        }
        Text(
            "开启后，好友可实时看到私聊草稿。",
            Modifier.padding(horizontal = 16.dp),
            style = MaterialTheme.typography.bodySmall,
        )
        Toggle("隐身", me.optBoolean("invisible")) {
            s.change(
                "profile",
                json("nick" to me.str("nick"), "bio" to me.str("bio"), "invisible" to it),
            )
        }
        Header("消息管理")
        for (name in listOf("收藏", "待发送")) ListItem(
            { Text(name) },
            Modifier.clickable { panel = name },
            leadingContent = {
                Icon(if (name == "收藏") Icons.Rounded.Star else Icons.Rounded.Schedule, null)
            },
        )
        HistoryFiles(s)
        ServiceStatus()
        ListItem(
            { Text("当前版本") },
            trailingContent = {
                Text(
                    "v" + BuildConfig.VERSION_NAME + "  ·  Git " + BuildConfig.GIT_REV,
                    color = mutedInk,
                    modifier = Modifier.padding(end = 4.dp),
                )
            },
        )
        Header("账号与安全")
        for (name in listOf("登录设备", "修改密码", "退出登录")) ListItem(
            { Text(name) },
            Modifier.clickable { panel = name },
            leadingContent = {
                Icon(
                    when (name) {
                        "登录设备" -> Icons.Rounded.Devices
                        "修改密码" -> Icons.Rounded.Lock
                        else -> Icons.AutoMirrored.Rounded.Logout
                    },
                    null,
                )
            },
        )
    }
    if (panel.isNotEmpty())
        key(panel) {
            Panel(panel, close) {
                when (panel) {
                    "退出登录" ->
                        Button({
                            s.logout()
                            close()
                        }) {
                            Text("确认退出")
                        }
                    "个人资料" -> {
                        var nick by remember { mutableStateOf(me.str("nick")) }
                        var bio by remember { mutableStateOf(me.str("bio")) }
                        var avatar by remember { mutableStateOf<android.net.Uri?>(null) }
                        val pick =
                            rememberLauncherForActivityResult(
                                ActivityResultContracts.GetContent()
                            ) {
                                avatar = it
                            }
                        TextButton({ pick.launch("image/*") }) {
                            Text(if (avatar == null) "更换头像" else "头像已选")
                        }
                        Input("昵称", nick) { nick = it }
                        Input("签名", bio) { bio = it }
                        Button({
                            s.task {
                                val data =
                                    json(
                                        "nick" to nick,
                                        "bio" to bio,
                                        "invisible" to me.optBoolean("invisible"),
                                    )
                                avatar?.let { data.put("avatar", s.upload(it, true).str("data")) }
                                s.api("profile", data)
                                s.sync()
                                close()
                            }
                        }) {
                            Text("保存")
                        }
                    }
                    "修改密码" -> {
                        var old by remember { mutableStateOf("") }
                        var pass by remember { mutableStateOf("") }
                        Password("当前密码", old) { old = it }
                        Password("新密码", pass) { pass = it }
                        Button({
                            s.change("password", json("old" to old, "password" to pass)) { close() }
                        }) {
                            Text("修改并退出其他设备")
                        }
                    }
                    else -> {
                        val (op, field) =
                            when (panel) {
                                "登录设备" -> "devices" to "devices"
                                "待发送" -> "scheduled" to "jobs"
                                else -> "favorites" to "rows"
                            }
                        var rows by remember { mutableStateOf<List<Json>?>(null) }
                        LaunchedEffect(op) { s.task { rows = s.api(op).items(field) } }
                        if (rows == null) CircularProgressIndicator()
                        else if (rows!!.isEmpty()) Text("暂无记录")
                        rows?.forEach { v ->
                            val text =
                                when (op) {
                                    "devices" -> v.str("name")
                                    "scheduled" ->
                                        clock(v.optLong("due")) + " " + v.obj("msg").str("text")
                                    else -> v.str("text")
                                }
                            ListItem(
                                { Text(text) },
                                trailingContent = {
                                    if (v.optBoolean("current")) Text("本机")
                                    else
                                        TextButton({
                                            val (cmd, args) =
                                                when (op) {
                                                    "devices" ->
                                                        "revoke" to json("device" to v.str("id"))
                                                    "scheduled" ->
                                                        "cancel" to json("id" to v.str("_id"))
                                                    else ->
                                                        "message" to
                                                            json(
                                                                "room" to v.room,
                                                                "mid" to v.str("_id"),
                                                                "cmd" to "star",
                                                            )
                                                }
                                            s.change(cmd, args) { rows = rows?.minus(v) }
                                        }) {
                                            Text(if (op == "devices") "退出设备" else "取消")
                                        }
                                },
                            )
                        }
                    }
                }
            }
        }
}

@Composable
fun RoomOptions(s: Session, r: Json, close: () -> Unit) {
    val mine = s.me.uid
    val owner = mine == r.optInt("owner")
    var confirm by remember { mutableStateOf("") }
    var target by remember { mutableIntStateOf(0) }
    fun manage(cmd: String, id: Int = 0) {
        s.change("manage", json("room" to r.room, "cmd" to cmd, "uid" to id)) { confirm = "" }
    }
    var invite by remember { mutableStateOf(false) }
    var expanded by remember { mutableStateOf(false) }
    if (invite && s.boss(r)) {
        InviteFriends(s, r) { invite = false }
        return
    }
    Panel(s.title(r), close) {
        if (r.group) {
            val can = s.boss(r)
            val cells =
                r.ids("members").take(if (can) 9 else 10) + if (can) listOf(0) else emptyList()
            cells.chunked(5).forEach { row ->
                Row(Modifier.fillMaxWidth()) {
                    row.forEach { id ->
                        Column(
                            Modifier.weight(1f),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            if (id == 0) {
                                FilledTonalIconButton({ invite = true }, Modifier.size(42.dp)) {
                                    Icon(Icons.Rounded.Add, "邀请成员")
                                }
                                Text("邀请", style = MaterialTheme.typography.labelSmall)
                            } else {
                                Avatar(s.user(id), size = 42)
                                Text(
                                    r.obj("aliases").str(id.toString()).ifBlank {
                                        s.name(s.user(id))
                                    },
                                    maxLines = 1,
                                    overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                                    style = MaterialTheme.typography.labelSmall,
                                )
                            }
                        }
                    }
                    if (row.size < 5) Spacer(Modifier.weight((5 - row.size).toFloat()))
                }
            }
            if (r.str("announcement").isNotBlank()) Text(r.str("announcement"))
        }
        if (!r.group) PairSpace(s, r)
        WallpaperOptions(s, r)
        Header("会话")
        for ((key, label) in
            listOf("pin" to "置顶", "quiet" to "免打扰", "hidden" to "隐藏会话", "typing" to "打字机")) {
            if (key == "typing" && r.group) continue
            Toggle(label, r.pref.optBoolean(key, key == "typing")) {
                s.change("pref", json("room" to r.room, key to it))
            }
        }
        if (!r.group) {
            var note by remember { mutableStateOf(s.me.obj("notes").str(s.peer(r).uid.toString())) }
            var category by remember { mutableStateOf(r.pref.str("category")) }
            Header("好友")
            Input("备注", note) { note = it }
            Input("分组", category) { category = it }
            if (r.optLong("created") > 0)
                Text(
                    "相识 " +
                        ((System.currentTimeMillis() - r.optLong("created")) / 86400000 + 1) +
                        " 天 · 聊天 " +
                        r.optInt("days") +
                        " 天"
                )
            Button({
                s.task {
                    s.api("manage", json("room" to r.room, "cmd" to "note", "note" to note))
                    s.api("pref", json("room" to r.room, "category" to category))
                    s.sync()
                    close()
                }
            }) {
                Text("保存")
            }
        } else {
            TextButton({ expanded = !expanded }, Modifier.fillMaxWidth()) {
                Text("全部成员 · ${r.ids("members").size}")
                Spacer(Modifier.weight(1f))
                Icon(if (expanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore, null)
            }
            if (expanded) {
                val admins = r.ids("admins")
                for (id in r.ids("members")) {
                    val role =
                        when (id) {
                            r.optInt("owner") -> "群主"
                            in admins -> "管理员"
                            else -> ""
                        }
                    ListItem(
                        { Line(s.name(s.user(id))) },
                        supportingContent = { Text(role) },
                        trailingContent = {
                            if (
                                id != mine &&
                                    id != r.optInt("owner") &&
                                    (owner || s.boss(r) && id !in admins)
                            )
                                Row {
                                    if (owner)
                                        Action(
                                            if (id in admins) Icons.Rounded.RemoveModerator
                                            else Icons.Rounded.AddModerator,
                                            if (id in admins) "取消管理员" else "设为管理员",
                                        ) {
                                            manage("admin", id)
                                        }
                                    val muted = id in r.ids("muted")
                                    Action(
                                        if (muted) Icons.AutoMirrored.Rounded.VolumeUp
                                        else Icons.AutoMirrored.Rounded.VolumeOff,
                                        if (muted) "解除禁言" else "禁言",
                                    ) {
                                        manage("mute", id)
                                    }
                                    Action(Icons.Rounded.PersonRemove, "移出") {
                                        target = id
                                        confirm = "移出 " + s.name(s.user(id))
                                    }
                                }
                        },
                    )
                }
            }
        }
        val label = if (!r.group) "删除好友" else if (owner) "解散群聊" else "退出群聊"
        TextButton({
            target = 0
            confirm = label
        }) {
            Text(label, color = MaterialTheme.colorScheme.error)
        }
        if (confirm.isNotEmpty())
            AlertDialog(
                onDismissRequest = { confirm = "" },
                title = { Text(confirm + "？") },
                confirmButton = {
                    TextButton({
                        manage(
                            if (target != 0) "kick"
                            else if (r.group && !owner) "leave" else "delete",
                            target,
                        )
                    }) {
                        Text("确认")
                    }
                },
                dismissButton = { TextButton({ confirm = "" }) { Text("取消") } },
            )
    }
}

@Composable
private fun HistoryFiles(s: Session) {
    val resolver = LocalContext.current.contentResolver
    val save =
        rememberLauncherForActivityResult(
            ActivityResultContracts.CreateDocument("application/json")
        ) { uri ->
            if (uri != null)
                s.task {
                    val data = s.api("export")
                    withContext(Dispatchers.IO) {
                        requireNotNull(resolver.openOutputStream(uri)).bufferedWriter().use {
                            it.write(data.toString())
                        }
                    }
                    s.error = "聊天记录已导出"
                }
        }
    val load =
        rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
            if (uri != null)
                s.task {
                    val data =
                        withContext(Dispatchers.IO) {
                            val out = java.io.ByteArrayOutputStream()
                            requireNotNull(resolver.openInputStream(uri)).use { input ->
                                val buf = ByteArray(16384)
                                while (true) {
                                    val n = input.read(buf)
                                    if (n < 0) break
                                    require(out.size() + n <= 12 * 1024 * 1024) { "备份超过服务器上限" }
                                    out.write(buf, 0, n)
                                }
                            }
                            Json(out.toString("UTF-8"))
                        }
                    val result = s.api("import", data)
                    s.sync()
                    s.error = "恢复 " + result.optInt("count") + " 条消息"
                }
        }
    Header("聊天记录")
    ListItem(
        { Text("导入") },
        Modifier.clickable { load.launch(arrayOf("application/json")) },
        leadingContent = { Icon(Icons.Rounded.FileOpen, null) },
    )
    ListItem(
        { Text("导出") },
        Modifier.clickable { save.launch("PicoChat.json") },
        leadingContent = { Icon(Icons.Rounded.SaveAlt, null) },
    )
}

@Composable
private fun InviteFriends(s: Session, r: Json, close: () -> Unit) {
    val selected = remember { mutableStateListOf<Int>() }
    var query by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val members = r.ids("members").toSet()
    val ids = selected.filterNot { it in members }
    val options =
        s.rooms
            .filterNot { it.group }
            .map { s.peer(it) }
            .filter {
                it.uid !in members &&
                    listOf(s.name(it), it.str("nick"), "@" + it.str("name"), it.uid.toString())
                        .any { v -> v.contains(query.trim(), true) }
            }
    ModalBottomSheet(
        onDismissRequest = close,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
    ) {
        Column(Modifier.fillMaxWidth().imePadding().padding(horizontal = 16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("邀请成员", Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
                Button(
                    {
                        busy = true
                        s.task {
                            try {
                                s.api(
                                    "manage",
                                    json(
                                        "cmd" to "invite",
                                        "room" to r.room,
                                        "members" to JSONArray(ids),
                                    ),
                                )
                                s.sync()
                                close()
                            } finally {
                                busy = false
                            }
                        }
                    },
                    enabled = !busy && ids.isNotEmpty() && ids.size + members.size <= 200,
                ) {
                    Text("邀请 · ${ids.size}")
                }
            }
            Input("搜索好友", query) { query = it }
            if (options.isEmpty()) Text("没有可邀请的好友", Modifier.padding(20.dp))
            LazyColumn(Modifier.fillMaxWidth().heightIn(max = 460.dp)) {
                items(options, key = { it.uid }) { p ->
                    val checked = p.uid in selected
                    ListItem(
                        { Line(s.name(p)) },
                        Modifier.clickable(
                            enabled = !busy && (checked || members.size + ids.size < 200)
                        ) {
                            if (checked) selected.remove(p.uid) else selected.add(p.uid)
                        },
                        leadingContent = { Avatar(p) },
                        supportingContent = { Text("@" + p.str("name")) },
                        trailingContent = { Checkbox(checked, null) },
                    )
                }
            }
            Spacer(Modifier.height(20.dp))
        }
    }
}
