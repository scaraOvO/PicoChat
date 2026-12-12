import SwiftUI

struct Chat: View {
  @Environment(Session.self) var s
  let r: Room
  let settings: () -> Void
  @State var draft = ""
  var muted: Bool { r.muted.contains(s.me.uid) }
  var writers: [Int] {
    s.writing.keys.filter { r.members.contains($0) && !r.muted.contains($0) }.sorted()
  }
  var body: some View {
    VStack(spacing: 0) {
      ScrollViewReader { proxy in
        ScrollView {
          LazyVStack(spacing: 10) {
            ForEach(s.rows) { m in
              let mine = m.from == s.me.uid
              HStack(alignment: .bottom) {
                if mine {
                  Spacer(minLength: 44)
                } else if r.owner != nil {
                  Avatar(p: s.user(m.from), size: 28)
                }
                VStack(alignment: .leading, spacing: 4) {
                  if !mine && r.owner != nil {
                    Text(s.label(s.user(m.from))).foregroundStyle(.teal).font(.caption)
                  }
                  Text(m.text).textSelection(.enabled)
                  Text(Date(timeIntervalSince1970: m.time / 1000), style: .time).font(.caption2)
                    .foregroundStyle(.secondary)
                }.padding(11).background(
                  mine ? Color.mint.opacity(0.22) : Color.secondary.opacity(0.1),
                  in: RoundedRectangle(cornerRadius: 16))
                if !mine { Spacer(minLength: 44) }
              }
            }
            if s.typewriter, r.owner == nil, let uid = writers.first, let preview = s.writing[uid] {
              Text(preview + " ▏").foregroundStyle(.secondary).padding(10).frame(
                maxWidth: .infinity, alignment: .leading)
            }
            Color.clear.frame(height: 1).id("end")
          }.padding()
        }.onChange(of: s.rows.last?.id, initial: true) { _, _ in
          proxy.scrollTo("end", anchor: .bottom)
        }
        .onChange(of: s.writing) { _, _ in proxy.scrollTo("end", anchor: .bottom) }
      }
      if r.owner != nil && !writers.isEmpty {
        HStack {
          HStack(spacing: -7) {
            ForEach(writers.prefix(3), id: \.self) { uid in
              Avatar(p: s.user(uid), size: 23).overlay(Circle().stroke(.background, lineWidth: 1))
            }
          }
          Text("正在输入…").font(.caption2).foregroundStyle(.secondary)
          Spacer()
        }.padding(.horizontal)
      }
      HStack {
        TextField(muted ? "已禁言" : "消息", text: $draft).onSubmit(
          send
        ).textFieldStyle(.plain).disabled(muted).padding(12).background(.quaternary, in: Capsule())
        Icon("arrow.up.circle.fill", "发送", send).font(.title).disabled(muted || draft.isEmpty)
      }.padding()
    }.navigationTitle(s.title(r))
      .toolbar {
        ToolbarItem(placement: .principal) {
          VStack {
            Text(s.title(r)).font(.headline)
            Text(r.owner == nil ? s.peer(r).status : String(r.members.count) + " 人").font(.caption)
              .foregroundStyle(.secondary)
          }
        }
        ToolbarItem { Icon("ellipsis.circle", "会话设置", settings) }
      }
      .onChange(of: draft) { _, v in s.typing(v, in: r) }
      .onDisappear { s.typing("", in: r) }
  }
  func send() {
    guard !muted, !draft.isEmpty else { return }
    let value = draft
    draft = ""
    s.run {
      do { try await s.modify("send", ["room": r.id, "text": value]) } catch {
        if draft.isEmpty { draft = value }
        throw error
      }
    }
  }
}
struct RoomSettings: View {
  @Environment(Session.self) var s
  @Environment(\.dismiss) var dismiss
  let r: Room
  var owner: Bool { r.owner == s.me.uid }
  var can: Bool { owner || r.admins.contains(s.me.uid) }
  @State var note = ""
  @State var confirm = ""
  @State var target = 0
  var body: some View {
    Form {
      if r.title == nil {
        PersonRow(p: s.peer(r))
        Text(s.peer(r).bio)
        HStack {
          TextField("备注", text: $note)
          Icon("checkmark", "保存") { manage("note") }
        }
      } else {
        ForEach(r.members, id: \.self) { uid in
          HStack {
            PersonRow(p: s.user(uid))
            if uid == r.owner {
              Image(systemName: "crown.fill")
            } else if r.admins.contains(uid) {
              Image(systemName: "shield.fill")
            }
            if r.muted.contains(uid) { Image(systemName: "mic.slash") }
            if uid != s.me.uid && uid != r.owner && (owner || can && !r.admins.contains(uid)) {
              Menu {
                if owner {
                  Button(r.admins.contains(uid) ? "撤销管理员" : "设为管理员") { manage("admin", uid) }
                }
                Button(r.muted.contains(uid) ? "解除禁言" : "禁言") { manage("mute", uid) }
                Button("移出群聊", role: .destructive) {
                  target = uid
                  confirm = "kick"
                }
              } label: {
                Image(systemName: "ellipsis.circle")
              }.fixedSize()
            }
          }
        }
        if can {
          ForEach(s.friends.filter { !r.members.contains($0.uid) }) { p in
            Button {
              manage("invite", p.uid)
            } label: {
              Label(s.label(p), systemImage: "person.badge.plus")
            }
          }
        }
      }
      Button("清空我的记录", role: .destructive) { confirm = "clear" }
      Button(r.owner == nil ? "删除好友" : owner ? "解散群聊" : "退出群聊", role: .destructive) {
        confirm = r.owner == nil || owner ? "delete" : "leave"
      }
    }.onAppear { note = s.me.notes?[String(s.peer(r).uid)] ?? "" }
      .confirmationDialog(
        "确认操作？", isPresented: Binding(get: { !confirm.isEmpty }, set: { if !$0 { confirm = "" } }),
        presenting: confirm
      ) { cmd in
        Button("确认", role: .destructive) { manage(cmd, target) }
      }
  }
  func manage(_ cmd: String, _ uid: Int = 0) {
    s.run {
      try await s.modify(
        cmd == "clear" ? "clear" : "manage", ["room": r.id, "cmd": cmd, "uid": uid, "note": note])
      if ["note", "delete", "leave", "clear"].contains(cmd) { dismiss() }
    }
  }
}
