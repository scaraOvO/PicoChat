import Observation
import SwiftUI
import UniformTypeIdentifiers

struct Person: Codable, Identifiable {
  let uid: Int
  var id: Int { uid }
  var name = "", nick = "", avatar = "", badge = "", bio = "", status = ""
  var notes: [String: String]?
  var email: String?
  var admin: Bool?
  var invisible: Bool?
  var banned: Bool?
}
struct Room: Codable, Identifiable, Hashable {
  let room: String, members: [Int], admins: [Int], muted: [Int], owner: Int?, title: String?,
    last: String, time: Double
  var id: String { room }
}
struct Snapshot: Decodable { let me: Person, people: [Person], requests: [Int], rooms: [Room] }
struct Message: Decodable, Identifiable {
  let _id: String, from: Int, text: String, time: Double
  var id: String { _id }
}
struct History: Decodable { let rows: [Message] }
struct Event: Decodable { let type: String, room: String?, uid: Int?, text: String? }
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
    UserDefaults.standard.set(enabled, forKey: preferenceKey)
  }
  var snapshot: Snapshot?
  var selected: String?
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
    try await refresh()
    listen()
  }
  func reset() {
    listener?.cancel()
    socket?.cancel(with: .goingAway, reason: nil)
    socket = nil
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
    if firstLoad {
      typewriter = UserDefaults.standard.object(forKey: preferenceKey) as? Bool ?? true
    }
    if let r = room {
      let h = try await call("history", ["room": r.id])
      if version == v && selected == r.id {
        rows = try JSONDecoder().decode(History.self, from: h).rows
      }
    } else {
      selected = nil
      rows = []
    }
  }
  func listen() {
    listener?.cancel()
    listener = Task {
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
            connected = true
            let ev = try JSONDecoder().decode(Event.self, from: Data(text.utf8))
            if ev.type == "refresh" {
              try await refresh()
            } else if let current = room, ev.room == current.id, current.owner != nil || typewriter,
              let uid = ev.uid, let value = ev.text
            {
              expiry[uid]?.cancel()
              writing[uid] = value.isEmpty ? nil : value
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
          try? await Task.sleep(for: .seconds(2))
        }
      }
    }
  }
  func typing(_ text: String, in r: Room) {
    guard r.owner != nil || typewriter else { return }
    let value = r.owner != nil && !text.isEmpty ? "…" : text
    guard let data = try? JSONEncoder().encode(["room": r.id, "text": value]) else { return }
    socket?.send(.data(data)) { _ in }
  }
  func modify(_ op: String, _ data: [String: Any]) async throws {
    _ = try await call(op, data)
    try await refresh()
  }
}
