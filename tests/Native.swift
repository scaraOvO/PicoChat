import Foundation

@main struct NativeTest {
  @MainActor static func main() async throws {
    let a = Session()
    let b = Session()
    for x in [a, b] {
      x.base = "http://127.0.0.1:18787"
      let name = "s" + String(Int.random(in: 1...999_999_999))
      try await x.login(
        "register",
        ["name": name, "password": "testpass123", "email": name + "@example.net", "nick": "小树"])
    }
    try await a.modify("request", ["uid": b.me.uid])
    try await b.modify("respond", ["uid": a.me.uid, "accept": true])
    try await Task.sleep(for: .seconds(1))
    guard let r = a.rooms.first, a.connected, b.connected else {
      throw Failure(errorDescription: "好友同步失败")
    }
    a.selected = r.id
    b.selected = r.id
    a.typing("好", in: r)
    try await Task.sleep(for: .milliseconds(500))
    precondition(b.writing[a.me.uid] == "好")
    a.setTypewriter(false)
    try await Task.sleep(for: .milliseconds(350))
    precondition(b.writing.isEmpty)
    a.typing("不应传出", in: r)
    b.typing("不应显示", in: r)
    try await Task.sleep(for: .milliseconds(500))
    precondition(a.writing.isEmpty && b.writing.isEmpty)
    try await a.modify("send", ["text": "SwiftUI", "room": r.id])
    try await Task.sleep(for: .milliseconds(500))
    precondition(b.rows.last?.text == "SwiftUI")
    let data = try await a.call("export")
    try await a.modify("clear", ["room": r.id])
    try await a.modify("import", JSONSerialization.jsonObject(with: data) as! [String: Any])
    try await Task.sleep(for: .milliseconds(500))
    precondition(a.rows.last?.text == "SwiftUI")
    try await a.modify("send", ["room": r.id, "widget": ["kind": "note", "value": "共同"]])
    try await Task.sleep(for: .milliseconds(600))
    guard let note = b.rows.last, note.widget?.value == "共同" else {
      throw Failure(errorDescription: "未收到共写卡片")
    }
    _ = try await b.call("widget", ["room": r.id, "mid": note.id, "base": "共同", "value": "共同编辑"])
    try await Task.sleep(for: .milliseconds(600))
    precondition(a.rows.last?.widget?.value == "共同编辑")
    try await a.modify("send", ["room": r.id, "text": "保密", "spoiler": true])
    try await Task.sleep(for: .milliseconds(600))
    precondition(b.rows.last?.spoiler == "保密" && b.rows.last?.text == "[剧透]")
    try await a.modify("group", ["title": "私聊设置验证", "members": [b.me.uid]])
    try await Task.sleep(for: .seconds(1))
    let group = a.rooms.first { $0.owner != nil }!
    a.selected = group.id
    b.selected = group.id
    a.typing("私密群草稿", in: group)
    b.typing("群消息", in: group)
    try await Task.sleep(for: .milliseconds(500))
    precondition(a.writing[b.me.uid] == "…" && b.writing[a.me.uid] == "…")
    let name = a.me.name
    _ = try await a.call("logout")
    a.reset()
    try await a.login("login", ["name": name, "password": "testpass123"])
    precondition(!a.typewriter && b.typewriter)
    a.setTypewriter(true)
    for x in [a, b] {
      _ = try await x.call("logout")
      x.reset()
    }
    print("Swift integration OK")
  }
}
