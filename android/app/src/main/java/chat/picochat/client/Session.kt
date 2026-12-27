package chat.picochat.client

import android.app.Application
import android.net.Uri
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.compose.runtime.*
import androidx.core.content.edit
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.security.KeyStore
import java.util.concurrent.TimeUnit
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlinx.coroutines.*
import kotlinx.coroutines.channels.Channel
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject

const val SERVER = "https://pico.xym.one"

typealias Json = JSONObject

fun json(vararg pairs: Pair<String, Any>) =
    Json().apply { pairs.forEach { put(it.first, it.second) } }

fun Json.str(key: String) = if (isNull(key)) "" else optString(key)

fun Json.obj(key: String) = optJSONObject(key) ?: Json()

fun Json.items(key: String): List<Json> {
    val a = optJSONArray(key) ?: return emptyList()
    return List(a.length()) { a.getJSONObject(it) }
}

fun Json.ids(key: String): List<Int> {
    val a = optJSONArray(key) ?: return emptyList()
    return List(a.length()) { a.getInt(it) }
}

val Json.uid
    get() = optInt("uid")
val Json.group
    get() = optInt("owner") > 0
val Json.room
    get() = str("room")
val Json.pref
    get() = obj("pref")

private class Vault(app: Application) {
    private val prefs = app.getSharedPreferences("session", 0)
    private val key by lazy {
        val alias = "PicoChatSession"
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        store.getKey(alias, null) as? SecretKey
            ?: KeyGenerator.getInstance("AES", "AndroidKeyStore").run {
                init(
                    KeyGenParameterSpec.Builder(
                            alias,
                            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
                        )
                        .setBlockModes("GCM")
                        .setEncryptionPaddings("NoPadding")
                        .build()
                )
                generateKey()
            }
    }

    fun clear() = prefs.edit { clear() }

    fun save(value: String) {
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, key)
        prefs.edit {
            putString(
                SERVER,
                Base64.encodeToString(c.iv + c.doFinal(value.toByteArray()), Base64.NO_WRAP),
            )
        }
    }

    fun read(): String =
        runCatching {
                val bytes =
                    Base64.decode(prefs.getString(SERVER, null) ?: return "", Base64.NO_WRAP)
                val c = Cipher.getInstance("AES/GCM/NoPadding")
                c.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, bytes, 0, 12))
                String(c.doFinal(bytes, 12, bytes.size - 12))
            }
            .getOrDefault("")
}

class Session(app: Application) : AndroidViewModel(app) {
    private val vault = Vault(app)
    private val client =
        OkHttpClient.Builder().followRedirects(false).pingInterval(25, TimeUnit.SECONDS).build()
    private var token by mutableStateOf(vault.read())
    val signedIn
        get() = token.isNotEmpty()

    var state by mutableStateOf(Json())
        private set

    val me
        get() = state.obj("me")

    val rooms
        get() = state.items("rooms")

    var selected by mutableStateOf("")
        private set

    val current
        get() = rooms.find { it.room == selected }

    var messages by mutableStateOf(emptyList<Json>())
        private set

    val writing = mutableStateMapOf<Int, Json>()
    private var failures = 0
    private var version = ""
    private var generation = 0
    private val expiries = mutableMapOf<Int, Job>()
    private val style = getApplication<Application>().getSharedPreferences("appearance", 0)
    private var mode by mutableIntStateOf(style.getInt("mode", 0))
    var theme: Int
        get() = mode
        set(value) {
            mode = value
            style.edit { putInt("mode", value) }
        }

    var busy by mutableStateOf(false)
    var sending by mutableStateOf(false)
    var connected by mutableStateOf(false)
    var error by mutableStateOf("")
    private var active = false
    private var socket: WebSocket? = null
    private var retry: Job? = null
    var pat by mutableIntStateOf(0)
    private var shake: Job? = null
    private val updates = Channel<Unit>(Channel.CONFLATED)

    fun user(id: Int) =
        state.items("people").find { it.uid == id } ?: json("uid" to id, "nick" to "#$id")

    fun peer(r: Json) = user(r.ids("members").firstOrNull { it != me.uid } ?: 0)

    fun name(p: Json) = me.obj("notes").str(p.uid.toString()).ifBlank { p.str("nick") }

    fun title(r: Json) = r.str("title").ifBlank { name(peer(r)) }

    fun live(r: Json) =
        r.optBoolean("shared", true) &&
            me.optBoolean("typewriter", true) &&
            r.pref.optBoolean("typing", true)

    fun boss(r: Json) = r.optInt("owner") == me.uid || me.uid in r.ids("admins")

    fun muted(r: Json) = me.uid in r.ids("muted") || (r.optBoolean("silent") && !boss(r))

    init {
        viewModelScope.launch {
            for (event in updates) if (signedIn && active) {
                try {
                    refresh()
                } catch (e: CancellationException) {
                    // A replaced login token invalidates a request, not the update loop.
                    currentCoroutineContext().ensureActive()
                } catch (e: Exception) {
                    error = e.message ?: "同步失败"
                }
            }
        }
    }

    fun sync() {
        updates.trySend(Unit)
    }

    fun task(action: suspend () -> Unit) =
        viewModelScope.launch {
            try {
                action()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.message ?: "网络连接失败"
            }
        }

    suspend fun api(op: String, body: Json = Json()): Json {
        val access = token
        val (status, result) =
            withContext(Dispatchers.IO) {
                val req =
                    Request.Builder()
                        .url("$SERVER/api/$op")
                        .header("Authorization", "Bearer $access")
                        .header("User-Agent", "PicoChat Android")
                        .post(body.toString().toRequestBody("application/json".toMediaType()))
                        .build()
                client.newCall(req).execute().use { it.code to Json(it.body!!.string()) }
            }
        if (access != token) throw CancellationException()
        if (status == 401 && signedIn) reset()
        if (status != 200) error(result.str("error").ifBlank { "请求失败 ($status)" })
        return result
    }

    private val pictures =
        object : android.util.LruCache<String, ByteArray>(16 * 1024 * 1024) {
            override fun sizeOf(key: String, value: ByteArray) = value.size
        }

    suspend fun picture(room: String, key: String): ByteArray {
        val cacheKey = "$room:$key"
        pictures.get(cacheKey)?.let {
            return it
        }
        val raw = api("download", json("room" to room, "key" to key)).str("data")
        val bytes = withContext(Dispatchers.Default) { Base64.decode(raw, Base64.DEFAULT) }
        if (selected == room) pictures.put(cacheKey, bytes)
        return bytes
    }

    fun change(op: String, body: Json, done: (Json) -> Unit = {}) = task {
        val result = api(op, body)
        sync()
        done(result)
    }

    fun login(register: Boolean, data: Json) {
        if (busy) return
        busy = true
        task {
            try {
                val value = api(if (register) "register" else "login", data).getString("token")
                vault.save(value)
                token = value
                if (active) start()
            } finally {
                busy = false
            }
        }
    }

    fun logout() = task {
        try {
            api("logout")
        } finally {
            reset()
        }
    }

    private fun reset() {
        disconnect()
        pictures.evictAll()
        vault.clear()
        token = ""
        state = Json()
        open("")
    }

    fun open(id: String) {
        if (selected.isNotEmpty()) typing(selected, "")
        generation++
        version = ""
        selected = id
        messages = emptyList()
        clearWriters()
        sync()
    }

    private fun clearWriters() {
        expiries.values.forEach { it.cancel() }
        expiries.clear()
        writing.clear()
    }

    private suspend fun refresh() {
        state = api("state")
        val r = current
        if (selected.isNotEmpty() && r == null) open("")
        if (r != null) {
            if (!r.group && !live(r)) clearWriters()
            val start = generation
            val result = api("history", json("room" to r.room, "since" to version))
            if (generation != start || selected != r.room) return
            val ids = result.optJSONArray("ids")
            val rows = result.items("rows")
            // Unknown versions (including a bulk change or server restart) return a full snapshot.
            if (ids == null) messages = rows
            else if (ids.length() > 0) {
                val changed = (0 until ids.length()).map { ids.getString(it) }.toSet()
                messages =
                    (messages.filterNot { it.str("_id") in changed } + rows).sortedBy {
                        it.optLong("time")
                    }
            }
            version = result.str("version")
        }
        for (item in rooms.filter { it.optInt("unread") > 0 }) {
            val last = item.str("lastId")
            val read = active && selected == item.room && messages.lastOrNull()?.str("_id") == last
            if (
                last.isNotEmpty() &&
                    (read ||
                        item.obj("delivered").optLong(me.uid.toString()) < item.optLong("time"))
            )
                api("ack", json("room" to item.room, "mid" to last, "read" to read))
        }
    }

    fun typing(
        id: String,
        text: String,
        start: Int = text.length,
        end: Int = start,
        activity: String = "",
    ) {
        val r = current ?: return
        // The first WebSocket frame must authenticate, even on an activity restart.
        if (!connected) return
        if (id != r.room || (text.isNotEmpty() && (muted(r) || (!r.group && !live(r))))) return
        val shown = if (r.group && text.isNotEmpty()) "…" else text.take(4000)
        val body = json("room" to id, "text" to shown)
        if (!r.group && shown.isNotEmpty()) {
            body.put("cursor", minOf(start, end).coerceIn(0, shown.length))
            body.put("end", maxOf(start, end).coerceIn(0, shown.length))
            body.put("activity", activity)
        }
        socket?.send(body.toString())
    }

    private fun receive(ev: Json) {
        failures = 0
        when (ev.str("type")) {
            "widget" -> if (ev.room == selected) sync()
            "refresh" -> sync()
            "message" ->
                if (ev.room == selected && ev.optInt("pat") > 0) {
                    pat = ev.optInt("pat")
                    shake?.cancel()
                    shake =
                        viewModelScope.launch {
                            delay(350)
                            pat = 0
                        }
                }
            "typing" -> {
                val r = current ?: return
                if (ev.room != selected || (!r.group && !live(r))) return
                val id = ev.uid
                expiries.remove(id)?.cancel()
                if (ev.str("text").isEmpty()) writing.remove(id)
                else {
                    writing[id] = ev
                    expiries[id] =
                        viewModelScope.launch {
                            delay(5000)
                            writing.remove(id)
                        }
                }
            }
        }
    }

    fun start() {
        active = true
        if (!signedIn || socket != null) return
        sync()
        retry?.cancel()
        socket =
            client.newWebSocket(
                Request.Builder().url("$SERVER/live").build(),
                object : WebSocketListener() {
                    override fun onOpen(webSocket: WebSocket, response: Response) {
                        viewModelScope.launch {
                            if (socket === webSocket)
                                webSocket.send(json("token" to token).toString())
                        }
                    }

                    override fun onMessage(webSocket: WebSocket, text: String) {
                        viewModelScope.launch {
                            if (socket === webSocket) {
                                connected = true
                                receive(Json(text))
                            }
                        }
                    }

                    override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                        webSocket.close(code, null)
                    }

                    override fun onClosed(webSocket: WebSocket, code: Int, reason: String) =
                        lost(webSocket, code)

                    override fun onFailure(
                        webSocket: WebSocket,
                        t: Throwable,
                        response: Response?,
                    ) = lost(webSocket, 0)

                    private fun lost(webSocket: WebSocket, code: Int) {
                        viewModelScope.launch {
                            if (socket !== webSocket) return@launch
                            disconnect()
                            if (code == 4001) reset()
                            else
                                retry =
                                    viewModelScope.launch {
                                        delay(
                                            (1000L shl failures).coerceAtMost(30000L) +
                                                kotlin.random.Random.nextLong(400)
                                        )
                                        failures = minOf(failures + 1, 5)
                                        if (active) start()
                                    }
                        }
                    }
                },
            )
    }

    private fun disconnect() {
        retry?.cancel()
        socket?.cancel()
        socket = null
        connected = false
        clearWriters()
    }

    fun stop() {
        active = false
        typing(selected, "")
        disconnect()
    }

    override fun onCleared() {
        stop()
    }

    suspend fun upload(uri: Uri, avatar: Boolean = false): Json {
        val resolver = getApplication<Application>().contentResolver
        val data =
            withContext(Dispatchers.IO) {
                val max = if (avatar) 2097152 else 8388608
                val name =
                    resolver.query(uri, arrayOf("_display_name"), null, null, null)?.use {
                        if (it.moveToFirst()) it.getString(0) else null
                    } ?: "PicoChat"
                val out = java.io.ByteArrayOutputStream()
                resolver.openInputStream(uri)!!.use {
                    val buf = ByteArray(16384)
                    while (true) {
                        val count = it.read(buf)
                        if (count < 0) break
                        require(out.size() + count <= max) { "文件上限为 ${max/1048576} MiB" }
                        out.write(buf, 0, count)
                    }
                }
                json(
                    "name" to name,
                    "data" to Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP),
                )
            }
        return if (avatar) data else api("upload", data)
    }
}
