@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package chat.picochat.client

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.*
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import java.text.SimpleDateFormat
import java.util.*

class MainActivity : ComponentActivity() {
    private val session by viewModels<Session>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val dark =
                when (session.theme) {
                    1 -> false
                    2 -> true
                    else -> isSystemInDarkTheme()
                }
            SideEffect {
                androidx.core.view.WindowCompat.getInsetsController(window, window.decorView)
                    .apply {
                        isAppearanceLightStatusBars = !dark
                        isAppearanceLightNavigationBars = !dark
                    }
            }
            val colors =
                if (dark)
                    darkColorScheme(
                        primary = Color(0xff64deca),
                        onPrimary = Color(0xff073c38),
                        primaryContainer = Color(0xff15504c),
                        onPrimaryContainer = Color(0xffdbf5f1),
                        surface = Color(0xff15161a),
                        background = Color(0xff15161a),
                        secondaryContainer = Color(0xff204542),
                        onSecondaryContainer = Color(0xffa4e8d8),
                        surfaceContainer = Color(0xff1e2026),
                        surfaceContainerHigh = Color(0xff282b34),
                        onSurfaceVariant = Color(0xffaeb3c2),
                        onSurface = Color(0xfff4f5fa),
                    )
                else
                    lightColorScheme(
                        primary = Color(0xff00786c),
                        primaryContainer = Color(0xffc7f3e9),
                        onPrimaryContainer = Color(0xff073c38),
                        surface = Color(0xffffffff),
                        background = Color(0xffffffff),
                        secondaryContainer = Color(0xffdbf5f1),
                        onSecondaryContainer = Color(0xff073c38),
                        surfaceContainer = Color(0xfff2f6f6),
                        surfaceContainerHigh = Color(0xffe6edec),
                        onSurfaceVariant = Color(0xff656c7c),
                        onSurface = Color(0xff171b28),
                    )
            MaterialTheme(colorScheme = colors) { Pico(session) }
        }
    }

    override fun onStart() {
        super.onStart()
        session.start()
    }

    override fun onStop() {
        session.stop()
        super.onStop()
    }
}

@Composable
fun Action(icon: ImageVector, desc: String, click: () -> Unit) {
    IconButton(onClick = click) { Icon(icon, desc) }
}

@Composable
fun Avatar(p: Json, label: String = p.str("nick"), size: Int = 46) {
    val hue =
        remember(p.uid, label) {
            androidx.compose.ui.graphics.Color.hsv(
                ((p.uid.toLong() * 137 + label.length) % 360).toFloat(),
                .58f,
                .78f,
            )
        }
    Box(
        Modifier.size(size.dp)
            .clip(CircleShape)
            .background(ink.copy(alpha = .04f))
            .background(hue.copy(alpha = .20f)),
        contentAlignment = Alignment.Center,
    ) {
        if (p.group) Icon(Icons.Rounded.Groups, null)
        else
            Text(
                label.take(if (label.firstOrNull()?.isHighSurrogate() == true) 2 else 1),
                color = ink,
                fontWeight = FontWeight.Bold,
            )
        if (p.str("avatar").startsWith("/avatar/"))
            AsyncImage(
                SERVER + p.str("avatar"),
                null,
                Modifier.fillMaxSize(),
                contentScale = ContentScale.Crop,
            )
    }
}

@Composable fun Line(text: String) = Text(text, maxLines = 1, overflow = TextOverflow.Ellipsis)

@Composable
fun Header(text: String) =
    Text(
        text,
        Modifier.padding(16.dp, 12.dp),
        style = MaterialTheme.typography.titleSmall,
        color = MaterialTheme.colorScheme.primary,
    )

@Composable
fun Input(label: String, value: String, change: (String) -> Unit) {
    OutlinedTextField(
        value,
        change,
        Modifier.fillMaxWidth(),
        singleLine = true,
        label = { Text(label) },
        shape = RoundedCornerShape(18.dp),
    )
}

@Composable
fun Password(label: String, value: String, change: (String) -> Unit) {
    OutlinedTextField(
        value,
        change,
        Modifier.fillMaxWidth(),
        singleLine = true,
        label = { Text(label) },
        visualTransformation = PasswordVisualTransformation(),
        shape = RoundedCornerShape(18.dp),
    )
}

fun clock(time: Long): String {
    if (time <= 0) return ""
    val today = android.text.format.DateUtils.isToday(time)
    if (
        !today &&
            android.text.format.DateUtils.isToday(
                Calendar.getInstance()
                    .apply {
                        timeInMillis = time
                        add(Calendar.DATE, 1)
                    }
                    .timeInMillis
            )
    )
        return "昨天"
    return SimpleDateFormat(if (today) "HH:mm" else "MM/dd", Locale.getDefault()).format(Date(time))
}

@Composable
fun Pico(s: Session) {
    val snack = remember { SnackbarHostState() }
    LaunchedEffect(s.error) {
        if (s.error.isNotEmpty()) {
            snack.showSnackbar(s.error)
            s.error = ""
        }
    }
    Surface(Modifier.fillMaxSize()) {
        Box(Modifier.safeDrawingPadding().imePadding()) {
            val holder = rememberSaveableStateHolder()
            val room = s.current
            Crossfade(
                when {
                    !s.signedIn -> "auth"
                    s.me.uid == 0 -> "loading"
                    room == null -> "home"
                    else -> room.room
                },
                label = "page",
            ) { page ->
                when (page) {
                    "auth" -> Login(s)
                    "loading" ->
                        Column(
                            Modifier.fillMaxSize(),
                            Arrangement.Center,
                            Alignment.CenterHorizontally,
                        ) {
                            CircularProgressIndicator()
                            TextButton(onClick = s::sync) { Text("重试") }
                            TextButton(onClick = { s.logout() }) { Text("退出登录") }
                        }
                    "home" -> if (s.signedIn) holder.SaveableStateProvider(s.me.uid) { Home(s) }
                    else ->
                        if (room != null && page == room.room) key(page) { Conversation(s, room) }
                }
            }
            SnackbarHost(snack, Modifier.align(Alignment.BottomCenter))
        }
    }
}

@Composable
private fun Login(s: Session) {
    var register by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var nick by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var pass by remember { mutableStateOf("") }
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(28.dp),
        Arrangement.spacedBy(14.dp, Alignment.CenterVertically),
        Alignment.CenterHorizontally,
    ) {
        Image(
            painterResource(R.drawable.pico),
            null,
            Modifier.size(88.dp).clip(RoundedCornerShape(26.dp)),
        )
        Text(
            "PicoChat",
            style = MaterialTheme.typography.headlineLarge,
            fontWeight = FontWeight.Bold,
        )
        SwitchLine(listOf("登录", "注册"), if (register) 1 else 0) { register = it == 1 }
        Input("用户名", name) { name = it }
        AnimatedVisibility(register) {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Input("昵称", nick) { nick = it }
                Input("邮箱", email) { email = it }
            }
        }
        Password("密码", pass) { pass = it }
        Button(
            {
                s.login(
                    register,
                    json(
                        "name" to name.trim().removePrefix("@"),
                        "nick" to nick.trim(),
                        "email" to email.trim(),
                        "password" to pass,
                    ),
                )
            },
            Modifier.fillMaxWidth().height(52.dp),
            shape = RoundedCornerShape(14.dp),
            enabled = !s.busy && name.isNotBlank() && pass.isNotEmpty(),
        ) {
            if (s.busy) CircularProgressIndicator(Modifier.size(20.dp))
            else Text(if (register) "注册" else "登录")
        }
        ServiceStatus()
    }
}

@Composable
private fun Home(s: Session) {
    var tab by androidx.compose.runtime.saveable.rememberSaveable { mutableIntStateOf(0) }
    var menu by remember { mutableStateOf(false) }
    var panel by remember { mutableStateOf("") }
    var search by remember { mutableStateOf("") }
    var filter by remember { mutableIntStateOf(0) }
    var hidden by remember { mutableStateOf(false) }
    val labels = listOf("消息", "好友", "我")
    val icons = listOf(Icons.Rounded.ChatBubble, Icons.Rounded.People, Icons.Rounded.Person)
    val requests = s.state.ids("requests")
    val unread =
        s.rooms
            .filterNot { it.pref.optBoolean("quiet") || it.pref.optBoolean("hidden") }
            .sumOf { it.optInt("unread") }
    Column(Modifier.fillMaxSize()) {
        Row(
            Modifier.fillMaxWidth().padding(start = 20.dp, end = 8.dp, top = 10.dp, bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                if (tab == 0 && hidden) "隐藏会话" else labels[tab],
                fontSize = 29.sp,
                fontWeight = FontWeight.Bold,
            )
            if (!s.connected)
                CircularProgressIndicator(
                    Modifier.padding(start = 10.dp).size(14.dp),
                    strokeWidth = 2.dp,
                )
            Spacer(Modifier.weight(1f))
            if (tab != 2) {
                Action(Icons.Rounded.PersonAdd, "添加好友") { panel = "添加好友" }
                Box {
                    IconButton({ menu = true }) {
                        Icon(Icons.Rounded.Add, "更多", Modifier.size(28.dp), tint = accent)
                    }
                    DropdownMenu(menu, { menu = false }) {
                        listOf("添加好友", "创建群聊", if (hidden) "返回消息" else "隐藏会话").forEachIndexed { i, v
                            ->
                            DropdownMenuItem(
                                { Text(v) },
                                {
                                    menu = false
                                    if (i == 2) {
                                        hidden = !hidden
                                        tab = 0
                                    } else panel = v
                                },
                                leadingIcon = {
                                    Icon(
                                        listOf(
                                            Icons.Rounded.PersonAdd,
                                            Icons.Rounded.GroupAdd,
                                            Icons.Rounded.VisibilityOff,
                                        )[i],
                                        null,
                                    )
                                },
                            )
                        }
                    }
                }
            }
        }
        AnimatedContent(
            tab,
            Modifier.weight(1f).fillMaxWidth(),
            transitionSpec = {
                fadeIn(tween(160)) +
                    slideInHorizontally(tween(180)) {
                        if (targetState > initialState) it / 18 else -it / 18
                    } togetherWith fadeOut(tween(90))
            },
            label = "navigation",
        ) { index ->
            if (index == 2) Account(s)
            else {
                val list =
                    s.rooms.filter { r ->
                        (if (index == 1) !r.group
                        else
                            r.pref.optBoolean("hidden") == hidden &&
                                when (filter) {
                                    1 -> r.optInt("unread") > 0
                                    2 -> r.group
                                    else -> true
                                }) &&
                            (s.title(r).contains(search, true) ||
                                (!r.group && s.peer(r).str("name").contains(search, true)))
                    }
                Column {
                    Column(
                        Modifier.padding(horizontal = 20.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        QueryBar(search, if (index == 0) "搜索会话" else "搜索好友") { search = it }
                        if (index == 0) SwitchLine(listOf("全部", "未读", "群聊"), filter) { filter = it }
                    }
                    LazyColumn(Modifier.fillMaxSize()) {
                        if (index == 1)
                            items(requests) { id ->
                                val p = s.user(id)
                                ListItem(
                                    { Line(s.name(p)) },
                                    leadingContent = { Avatar(p) },
                                    supportingContent = { Text("好友申请") },
                                    trailingContent = {
                                        Row {
                                            for (yes in listOf(false, true)) Action(
                                                if (yes) Icons.Rounded.Check
                                                else Icons.Rounded.Close,
                                                if (yes) "同意" else "拒绝",
                                            ) {
                                                s.change(
                                                    "respond",
                                                    json("uid" to id, "accept" to yes),
                                                )
                                            }
                                        }
                                    },
                                )
                            }
                        if (list.isEmpty())
                            item {
                                Column(
                                    Modifier.fillMaxWidth().padding(top = 84.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                ) {
                                    Icon(
                                        if (index == 0) Icons.Rounded.Forum
                                        else Icons.Rounded.Group,
                                        null,
                                        Modifier.size(64.dp),
                                        tint = MaterialTheme.colorScheme.primary.copy(alpha = .45f),
                                    )
                                    TextButton({
                                        if (search.isEmpty()) panel = "添加好友" else search = ""
                                    }) {
                                        Text(if (search.isEmpty()) "添加好友" else "清除搜索")
                                    }
                                }
                            }
                        val groups =
                            if (index == 1)
                                list.groupBy { it.pref.str("category").ifEmpty { "我的好友" } }
                            else mapOf("" to list)
                        groups.forEach { (category, rows) ->
                            if (index == 1) item { Header(category) }
                            items(rows, key = { it.room }) { room ->
                                val p = if (room.group) room else s.peer(room)
                                ListItem(
                                    {
                                        Row(verticalAlignment = Alignment.CenterVertically) {
                                            Text(
                                                s.title(room),
                                                Modifier.weight(1f, false),
                                                fontWeight = FontWeight.SemiBold,
                                                fontSize = 17.sp,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                            if (!room.group) Badges(p)
                                        }
                                    },
                                    Modifier.animateItem()
                                        .clickable { s.open(room.room) }
                                        .padding(vertical = 3.dp),
                                    colors =
                                        ListItemDefaults.colors(
                                            containerColor =
                                                if (index == 0 && room.pref.optBoolean("pin"))
                                                    MaterialTheme.colorScheme.primaryContainer.copy(
                                                        alpha = .22f
                                                    )
                                                else MaterialTheme.colorScheme.surface
                                        ),
                                    leadingContent = {
                                        if (room.group && room.str("avatar").isEmpty()) {
                                            val people = room.ids("members").take(4)
                                            Column(
                                                Modifier.clip(RoundedCornerShape(14.dp))
                                                    .background(
                                                        MaterialTheme.colorScheme
                                                            .surfaceContainerHighest
                                                    )
                                                    .padding(3.dp),
                                                verticalArrangement = Arrangement.spacedBy(2.dp),
                                            ) {
                                                people.chunked(2).forEach { pair ->
                                                    Row(
                                                        Modifier.width(46.dp),
                                                        horizontalArrangement =
                                                            Arrangement.spacedBy(
                                                                2.dp,
                                                                Alignment.CenterHorizontally,
                                                            ),
                                                    ) {
                                                        pair.forEach {
                                                            Avatar(s.user(it), size = 22)
                                                        }
                                                    }
                                                }
                                            }
                                        } else Avatar(p, s.title(room))
                                    },
                                    supportingContent = {
                                        Line(
                                            if (index == 0) {
                                                val from = room.optInt("lastFrom")
                                                val prefix =
                                                    if (room.group && from > 0)
                                                        room
                                                            .obj("aliases")
                                                            .str(from.toString())
                                                            .ifBlank { s.name(s.user(from)) } + "："
                                                    else ""
                                                room
                                                    .str("last")
                                                    .takeIf { it.isNotBlank() }
                                                    ?.let { prefix + it }
                                                    ?: if (room.group)
                                                        "${room.ids("members").size} 位成员"
                                                    else p.str("status")
                                            } else p.str("status")
                                        )
                                    },
                                    trailingContent = {
                                        if (index == 0)
                                            Column(horizontalAlignment = Alignment.End) {
                                                Text(
                                                    clock(room.optLong("time")),
                                                    style = MaterialTheme.typography.labelSmall,
                                                )
                                                Spacer(Modifier.height(6.dp))
                                                Row(
                                                    horizontalArrangement =
                                                        Arrangement.spacedBy(4.dp)
                                                ) {
                                                    if (room.pref.optBoolean("pin"))
                                                        Icon(
                                                            Icons.Rounded.PushPin,
                                                            null,
                                                            Modifier.size(16.dp),
                                                        )
                                                    if (room.pref.optBoolean("quiet"))
                                                        Icon(
                                                            Icons.Rounded.NotificationsOff,
                                                            null,
                                                            Modifier.size(16.dp),
                                                        )
                                                    if (room.optInt("unread") > 0)
                                                        Badge(
                                                            containerColor =
                                                                if (room.pref.optBoolean("quiet"))
                                                                    MaterialTheme.colorScheme
                                                                        .outline
                                                                else MaterialTheme.colorScheme.error
                                                        ) {
                                                            Text(
                                                                if (room.optInt("unread") > 99)
                                                                    "99+"
                                                                else room.str("unread")
                                                            )
                                                        }
                                                }
                                            }
                                    },
                                )
                                HorizontalDivider(
                                    Modifier.padding(start = 80.dp),
                                    color =
                                        MaterialTheme.colorScheme.outlineVariant.copy(alpha = .35f),
                                )
                            }
                        }
                    }
                }
            }
        }
        HorizontalDivider(color = rule)
        Row(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
            labels.forEachIndexed { i, label ->
                val selected = tab == i
                val color by
                    animateColorAsState(
                        if (selected) accent else mutedInk,
                        tween(160),
                        label = "导航",
                    )
                val n = listOf(unread, requests.size, 0)[i]
                Column(
                    Modifier.weight(1f)
                        .clickable {
                            tab = i
                            search = ""
                        }
                        .padding(vertical = 5.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    BadgedBox({ if (n > 0) Badge { Text(if (n > 99) "99+" else n.toString()) } }) {
                        Icon(icons[i], label, tint = color, modifier = Modifier.size(24.dp))
                    }
                    Text(
                        label,
                        color = color,
                        fontSize = 11.sp,
                        lineHeight = 17.sp,
                        fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal,
                    )
                }
            }
        }
    }
    if (panel.isNotEmpty()) Contacts(s, panel) { panel = "" }
}

@Composable
fun ServiceStatus() {
    val uri = androidx.compose.ui.platform.LocalUriHandler.current
    TextButton(onClick = { uri.openUri("$SERVER/status") }) {
        Icon(Icons.Rounded.ShowChart, null)
        Text(" 服务状态")
    }
}
