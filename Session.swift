import Observation
import Security
import SwiftUI
import UniformTypeIdentifiers
import UserNotifications

enum Vault {
  static func query(_ server: String) -> [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: "chat.picochat.session", kSecAttrAccount as String: server,
    ]
  }
  static func read(_ server: String) -> String? {
    var q = query(server)
    q[kSecReturnData as String] = true
    var value: CFTypeRef?
    guard SecItemCopyMatching(q as CFDictionary, &value) == errSecSuccess, let data = value as? Data
    else { return nil }
    return String(data: data, encoding: .utf8)
  }
  static func save(_ value: String, _ server: String) {
    var q = query(server)
    SecItemDelete(q as CFDictionary)
    guard !value.isEmpty else { return }
    q[kSecValueData as String] = Data(value.utf8)
    q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
    SecItemAdd(q as CFDictionary, nil)
  }
}

struct Person: Codable, Identifiable {
  let uid: Int
  var id: Int { uid }
  var name = "", nick = "", avatar = "", badge = "", bio = "", status = ""
  var mood: String?, moodUntil: Double?
  var ownedBadges: [String]?, wornBadges: [String]?
  var notes: [String: String]?
  var email: String?
  var admin: Bool?
  var invisible: Bool?
  var typewriter: Bool?, stickers: [Media]?
  var banned: Bool?
}
struct Media: Codable, Identifiable {
  let key: String, name: String, mime: String, size: Int
  var sticker: Bool?
  var id: String { key }
}
struct Pref: Codable, Hashable {
  var pin: Bool?, hidden: Bool?, quiet: Bool?, typing: Bool?, background: String?, category: String?
}
struct WallOffer: Codable, Hashable { let id: String, key: String, from: Int }
struct Room: Codable, Identifiable, Hashable {
  let room: String, members: [Int], admins: [Int], muted: [Int], owner: Int?, title: String?,
    last: String, time: Double
  var id: String { room }
  var memories: [String: String]?
  var lastFrom: Int?
  var wallpaper: String?, wallOffer: WallOffer?
  var shared: Bool?
  var unread: Int?, pref: Pref?, created: Double?, days: Int?, lastId: String?,
    read: [String: Double]?, delivered: [String: Double]?, silent: Bool?, avatar: String?,
    aliases: [String: String]?, intro: String?, announcement: String?, waiting: [Int]?,
    until: [String: Double]?
  func can(_ uid: Int) -> Bool { owner == uid || admins.contains(uid) }
}
struct Snapshot: Codable { let me: Person, people: [Person], requests: [Int], rooms: [Room] }
struct MessageLink: Codable {
  let url: String, host: String, only: Bool
}
struct ChatWidget: Codable {
  let kind: String, rev: Int
  var forecast: Bool?
  var value: String?, title: String?, items: [String]?, done: [Int]?, uid: Int?, editor: Int?,
    lat: Double?, lon: Double?, end: Double?, position: Double?, stamp: Double?, playing: Bool?
}
struct Message: Codable, Identifiable {
  var box: String?
  var widget: ChatWidget?, spoiler: String?, edited: Double?
  var links: [MessageLink]?
  let _id: String, from: Int, text: String
  var time: Double?, room: String?, file: Media?, reply: String?, burn: Bool?, consumed: Bool?,
    star: Bool?, mentions: [Int]?, reactions: [String: String]?,
    extraReactions: [String: [String]]?, pinned: Bool?, recalled: Bool?,
    recalledBy: Int?,
    options: [String]?, votes: [String: Int]?, pat: Int?
  var id: String { _id }
}
struct History: Decodable {
  let rows: [Message]
  var version: String?, ids: [String]?, more: Bool?
}
struct TouchPoint: Codable, Equatable { let x: Double, y: Double }
struct Event: Decodable {
  var touch: TouchPoint?, cursor: Int?, selectionEnd: Int?, activity: String?
  var mid: String?, widget: ChatWidget?
  let type: String, room: String?, uid: Int?, text: String?, pat: Int?, committed: String?
}
struct Dashboard: Decodable { let people: [Person], groups: Int, messages: Int }
struct Backup: FileDocument {
  static var readableContentTypes: [UTType] { [.json] }
  var data = Data()
  init() {}
  init(configuration: ReadConfiguration) throws {
    data = configuration.file.regularFileContents ?? Data()
  }
  func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
    FileWrapper(regularFileWithContents: data)
  }
}
struct Failure: LocalizedError { var errorDescription: String? }
@MainActor @Observable final class Session {
  var remember = false
  var foreground = true
  var shaken: Int?
  var pushToken = ""
  var total: Int {
    rooms.reduce(0) {
      $0 + (($1.pref?.quiet == true || $1.pref?.hidden == true) ? 0 : ($1.unread ?? 0))
    }
  }
  private var committed = [Int: String]()
  private var delivered = [String: String]()
  func resume() {
    guard remember, token.isEmpty, let saved = Vault.read(base) else { return }
    token = saved
    #if os(iOS)
      snapshot = LocalPages.read("state", token: token)
    #endif
    run {
      defer { if !self.token.isEmpty { self.listen() } }
      try await self.refresh()
    }
  }
  func ack(_ r: Room, read: Bool) {
    guard let last = r.lastId, (r.unread ?? 0) > 0 else { return }
    if !read && delivered[r.id] == last { return }
    delivered[r.id] = last
    Task {
      do { _ = try await call("ack", ["room": r.id, "mid": last, "read": read]) } catch {
        delivered[r.id] = nil
      }
    }
  }
  func notify(_ ev: Event) {
    if let pat = ev.pat, selected == ev.room {
      shaken = pat
      Task {
        try? await Task.sleep(for: .milliseconds(600))
        shaken = nil
      }
    }
    guard remember, ev.room != selected || !foreground else { return }
    #if os(iOS)
      if !foreground && !pushToken.isEmpty { return }
    #endif
    let content = UNMutableNotificationContent()
    content.title = rooms.first { $0.id == ev.room }.map(title) ?? "PicoChat"
    content.body = ev.text ?? "新消息"
    content.sound = .default
    UNUserNotificationCenter.current().add(
      UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil))
  }
  func json(_ op: String, _ body: [String: Any] = [:]) async throws -> [String: Any] {
    try JSONSerialization.jsonObject(with: try await call(op, body)) as? [String: Any] ?? [:]
  }

  func upload(_ data: Data, _ name: String, sticker: Bool = false) async throws -> Media {
    guard data.count <= 8_388_608 else { throw Failure(errorDescription: "文件上限为 8 MiB") }
    return try JSONDecoder().decode(
      Media.self,
      from: await call(
        "upload", ["name": name, "data": data.base64EncodedString(), "sticker": sticker]))
  }
  func pref(_ r: Room, _ fields: [String: Any]) {
    run { try await self.modify("pref", fields.merging(["room": r.id]) { _, new in new }) }
  }
  func group(_ r: Room, _ cmd: String, _ data: [String: Any] = [:]) {
    run {
      try await self.modify(
        "groupEdit", data.merging(["room": r.id, "cmd": cmd]) { _, new in new })
    }
  }
  func member(_ uid: Int, _ r: Room) -> String {
    let alias = r.aliases?[String(uid)] ?? ""
    return alias.isEmpty ? label(user(uid)) : alias
  }
  var base = UserDefaults.standard.string(forKey: "server") ?? "https://pico.xym.one"
  var token = ""
  var error = ""
  var connected = false
  private(set) var typewriter = true
  private var preferenceKey: String { "PicoChat.typewriter.\(base).\(me.uid)" }
  func setTypewriter(_ enabled: Bool) {
    guard snapshot != nil else { return }
    if !enabled, let r = room, r.owner == nil {
      typing("", in: r)
      writing.removeAll()
    }
    typewriter = enabled
    run { try await self.modify("typewriter", ["enabled": enabled]) }
    UserDefaults.standard.set(enabled, forKey: preferenceKey)
  }
  var snapshot: Snapshot?
  private var historyToken: String?
  #if os(iOS)
    private let pagesEnabled = true
  #else
    private let pagesEnabled = false
  #endif
  var hasMore = false
  var loadingOlder = false
  var ends = [Int: Int]()
  var cursor = [Int: Int]()
  var contactPoint: TouchPoint?
  private var touchExpiry: Task<Void, Never>?
  var selected: String? {
    didSet {
      if selected != oldValue {
        historyToken = nil
        hasMore = false
        contactPoint = nil
        cursor = [:]
        ends = [:]
      }
    }
  }
  func loadLocal() {
    #if os(iOS)
      if let id = selected, let page: [Message] = LocalPages.read("r" + id, token: token) {
        rows = page
      }
    #endif
  }
  func older() async throws {
    guard let r = room, hasMore, !loadingOlder, let before = rows.first?.time else { return }
    loadingOlder = true
    defer { loadingOlder = false }
    let h = try await call("history", ["room": r.id, "page": true, "before": before])
    guard selected == r.id else { return }
    let batch = try JSONDecoder().decode(History.self, from: h)
    let ids = Set(rows.map(\.id))
    rows = batch.rows.filter { !ids.contains($0.id) } + rows
    hasMore = batch.more == true
  }
  func signal(_ body: [String: Any]) {
    if let data = try? JSONSerialization.data(withJSONObject: body) {
      socket?.send(.data(data)) { _ in }
    }
  }
  func touch(_ point: TouchPoint?, in r: Room) {
    let d: [String: Any] = ["x": point?.x ?? 0, "y": point?.y ?? 0, "active": point != nil]
    signal(["room": r.id, "text": "", "touch": d])
  }

  var rows = [Message]()
  var writing = [Int: String]()
  var me: Person { snapshot?.me ?? Person(uid: 0) }
  var rooms: [Room] { snapshot?.rooms ?? [] }
  var room: Room? { rooms.first { $0.id == selected } }
  var friends: [Person] { rooms.filter { $0.owner == nil }.map(peer) }
  private var socket: URLSessionWebSocketTask?
  private var listener: Task<Void, Never>?
  private var expiry = [Int: Task<Void, Never>]()
  private var version = 0
  func user(_ uid: Int) -> Person {
    snapshot?.people.first { $0.uid == uid } ?? Person(uid: uid, nick: "#" + String(uid))
  }
  func peer(_ r: Room) -> Person { user(r.members.first { $0 != me.uid } ?? 0) }
  func label(_ p: Person) -> String {
    let n = me.notes?[String(p.uid)] ?? ""
    return n.isEmpty ? p.nick : n
  }
  func title(_ r: Room) -> String { r.title ?? label(peer(r)) }
  func run(_ task: @escaping @MainActor () async throws -> Void) {
    Task {
      do { try await task() } catch is CancellationError {} catch {
        self.error = error.localizedDescription
      }
    }
  }
  func call(_ op: String, _ body: [String: Any] = [:]) async throws -> Data {
    guard let url = URL(string: base + "/api/" + op),
      url.scheme == "https"
        || (url.scheme == "http" && ["localhost", "127.0.0.1"].contains(url.host ?? ""))
    else { throw Failure(errorDescription: "请使用 HTTPS 或本机地址") }
    var req = URLRequest(url: url, timeoutInterval: 20)
    req.httpMethod = "POST"
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    req.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
    req.httpBody = try JSONSerialization.data(withJSONObject: body)
    let (data, response) = try await URLSession.shared.data(for: req)
    guard let http = response as? HTTPURLResponse, http.statusCode == 200 else {
      if (response as? HTTPURLResponse)?.statusCode == 401 { reset() }
      let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
      throw Failure(errorDescription: json?["error"] as? String ?? "连接失败")
    }
    return data
  }
  func login(_ op: String, _ body: [String: Any]) async throws {
    base = base.trimmingCharacters(in: CharacterSet(charactersIn: " /\n"))
    let res = try await call(op, body)
    guard let value = (try JSONSerialization.jsonObject(with: res) as? [String: String])?["token"]
    else { return }
    UserDefaults.standard.set(base, forKey: "server")
    token = value
    if remember { Vault.save(token, base) }
    try await refresh()
    listen()
  }
  func reset() {
    listener?.cancel()
    socket?.cancel(with: .goingAway, reason: nil)
    socket = nil
    delivered.removeAll()
    committed.removeAll()
    if remember { Vault.save("", base) }
    token = ""
    snapshot = nil
    selected = nil
    rows = []
    writing = [:]
    version += 1
    connected = false
  }
  func refresh() async throws {
    guard !token.isEmpty else { return }
    version += 1
    let v = version
    let data = try await call("state")
    guard version == v else { return }
    let firstLoad = snapshot == nil
    snapshot = try JSONDecoder().decode(Snapshot.self, from: data)
    #if os(iOS)
      if remember { LocalPages.write(data, "state", token: token) }
    #endif
    if firstLoad || me.typewriter != nil {
      typewriter =
        me.typewriter ?? (UserDefaults.standard.object(forKey: preferenceKey) as? Bool ?? true)
    }
    if firstLoad && !pushToken.isEmpty { _ = try? await call("apns", ["device": pushToken]) }
    if remember {
      UNUserNotificationCenter.current().setBadgeCount(total, withCompletionHandler: nil)
      for item in rooms where item.id != selected || !foreground { ack(item, read: false) }
    }
    if !typewriter || room?.shared == false || room?.pref?.typing == false {
      if room?.owner == nil { writing = [:] }
    }
    if let r = room {
      let h = try await call(
        "history",
        ["room": r.id, "page": pagesEnabled, "since": rows.isEmpty ? "" : historyToken ?? ""])
      if version == v && selected == r.id {
        let batch = try JSONDecoder().decode(History.self, from: h)
        historyToken = batch.version
        if batch.ids == nil { hasMore = batch.more == true }
        if batch.ids?.isEmpty != true {
          if batch.ids?.count == 1, batch.rows.count == 1, let next = batch.rows.first,
            (next.time ?? 0) > (rows.last?.time ?? 0)
          {
            rows.append(next)
          } else {
            let changed = Set(batch.ids ?? [])
            let cards = Dictionary(
              uniqueKeysWithValues: rows.compactMap { m in m.widget.map { (m.id, $0) } })
            let incoming = batch.rows.map { item in
              var m = item
              if let card = m.widget, let latest = cards[m.id],
                latest.rev > card.rev
              {
                m.widget = latest
              }
              return m
            }
            rows =
              batch.ids == nil
              ? incoming
              : (rows.filter { !changed.contains($0.id) } + incoming).sorted {
                ($0.time ?? 0) < ($1.time ?? 0)
              }
          }
        }
        #if os(iOS)
          if remember && batch.ids?.isEmpty != true,
            let cached = try? JSONEncoder().encode(rows.suffix(40))
          {
            LocalPages.write(cached, "r" + r.id, token: token)
          }
        #endif
        for (uid, mid) in committed where rows.contains(where: { $0.id == mid }) {
          writing[uid] = nil
          committed[uid] = nil
        }
        if foreground && rows.last?.id == r.lastId { ack(r, read: true) }
      }
    } else {
      selected = nil
      rows = []
    }
  }
  func listen() {
    listener?.cancel()
    socket?.cancel(with: .goingAway, reason: nil)
    listener = Task {
      var delay = 1
      while !Task.isCancelled && !token.isEmpty {
        guard let url = URL(string: "ws" + base.dropFirst(4) + "/live") else { return }
        let ws = URLSession.shared.webSocketTask(with: url)
        socket = ws
        ws.resume()
        do {
          try await ws.send(.data(JSONEncoder().encode(["token": token])))
          while !Task.isCancelled {
            let msg = try await ws.receive()
            guard case .string(let text) = msg, !Task.isCancelled else { continue }
            delay = 1
            connected = true
            let ev = try JSONDecoder().decode(Event.self, from: Data(text.utf8))
            if ev.type == "touch", ev.room == selected {
              contactPoint = ev.touch
              touchExpiry?.cancel()
              touchExpiry = Task {
                try? await Task.sleep(for: .milliseconds(2400))
                if !Task.isCancelled { contactPoint = nil }
              }
            } else if ev.type == "widget", ev.room == selected, let widget = ev.widget,
              let i = rows.firstIndex(where: { $0.id == ev.mid }), let old = rows[i].widget,
              widget.rev > old.rev
            {
              rows[i].widget = widget
            } else if ev.type == "message" {
              notify(ev)
            } else if ev.type == "refresh" {
              try await refresh()
            } else if let current = room, ev.room == current.id,
              current.owner != nil || (typewriter && current.pref?.typing != false),
              let uid = ev.uid, let value = ev.text
            {
              committed[uid] = ev.committed
              if ev.committed != nil && current.owner == nil && writing[uid] != nil { continue }
              expiry[uid]?.cancel()
              cursor[uid] = ev.cursor
              ends[uid] = ev.selectionEnd
              writing[uid] =
                value.isEmpty
                ? nil
                : [
                  "voice": "正在录音…", "photo": "正在选图…", "emoji": "正在选表情…", "file": "正在选文件…",
                  "upload": "正在上传…", "edit": "正在编辑…",
                ][ev.activity ?? ""] ?? value
              expiry[uid] = Task {
                try? await Task.sleep(for: .seconds(5))
                if !Task.isCancelled { writing[uid] = nil }
              }
            }
          }
        } catch {
          ws.cancel(with: .goingAway, reason: nil)
          if Task.isCancelled { return }
          connected = false
          if ws.closeCode.rawValue == 4001 {
            reset()
            return
          }
          try? await Task.sleep(for: .milliseconds(delay * 1000 + Int.random(in: 0...400)))
          delay = min(30, delay * 2)
        }
      }
    }
  }
  func typing(
    _ text: String, in r: Room, position: Int? = nil, end: Int? = nil, activity: String = ""
  ) {
    guard
      text.isEmpty || r.owner != nil || (typewriter && r.shared != false && r.pref?.typing != false)
    else { return }
    let value = r.owner != nil && !text.isEmpty ? "…" : text
    signal([
      "room": r.id, "text": value, "cursor": r.owner == nil ? position ?? value.utf16.count : 0,
      "end": r.owner == nil ? end ?? position ?? value.utf16.count : 0, "activity": activity,
    ])
  }
  func modify(_ op: String, _ data: [String: Any]) async throws {
    _ = try await call(op, data)
    try await refresh()
  }
}
