import AVKit
import ImageIO
import PhotosUI
import SwiftUI
import UserNotifications

struct JoinGroup: View {
  @Environment(Session.self) var s
  @Environment(\.dismiss) var dismiss
  @State var link = ""
  var body: some View {
    Form {
      TextField("群邀请链接", text: $link)
      Button("申请加入") {
        s.run {
          guard
            let code = URLComponents(string: link)?.queryItems?.first(where: { $0.name == "join" })?
              .value
          else { throw Failure(errorDescription: "请粘贴完整邀请链接") }
          try await s.modify("join", ["code": code])
          dismiss()
          s.error = "已发送申请"
        }
      }
    }
  }
}
struct DeviceList: Decodable {
  struct Device: Decodable, Identifiable {
    let id: String, name: String, current: Bool, time: Double
  }
  let devices: [Device]
}
struct JobList: Decodable {
  struct Job: Decodable, Identifiable {
    let _id: String, msg: Message, due: Double?, failed: Bool?
    var id: String { _id }
  }
  let jobs: [Job]
}
struct ProAccount: View {
  @Environment(Session.self) var s
  @State var old = ""
  @State var newPass = ""
  @State var list: [DeviceList.Device] = []
  var body: some View {
    Section("通知") {
      Button {
        s.run {
          let allowed = try await UNUserNotificationCenter.current().requestAuthorization(options: [
            .sound, .alert, .badge,
          ])
          if allowed {
            #if os(iOS) && PICO_APNS
              UIApplication.shared.registerForRemoteNotifications()
            #endif
            s.error = "已允许通知"
          } else {
            s.error = "请在系统设置中允许通知"
          }
        }
      } label: {
        Label("开启通知", systemImage: "bell")
      }
    }
    Section("消息管理") { MessageLibrary() }
    Section("账号与安全") {
      NavigationLink {
        List(list) { d in
          VStack(alignment: .leading) {
            Text(d.name).font(.caption)
            Text(Date(timeIntervalSince1970: d.time / 1000), format: .dateTime)
            if d.current {
              Text("本机").foregroundStyle(.secondary)
            } else {
              Button("退出设备", role: .destructive) {
                s.run {
                  try await s.modify("revoke", ["device": d.id])
                  list.removeAll { $0.id == d.id }
                }
              }
            }
          }
        }.navigationTitle("登录设备").task {
          s.run {
            list = try JSONDecoder().decode(DeviceList.self, from: await s.call("devices")).devices
          }
        }
      } label: {
        Label("登录设备", systemImage: "desktopcomputer")
      }
      NavigationLink {
        Form {
          SecureField("当前密码", text: $old)
          SecureField("新密码 · 至少 8 位", text: $newPass)
          Button("修改并退出其他设备") {
            s.run {
              try await s.modify("password", ["old": old, "password": newPass])
              old = ""
              newPass = ""
              s.error = "密码已修改"
            }
          }
        }.navigationTitle("修改密码")
      } label: {
        Label("修改密码", systemImage: "lock")
      }
    }
  }
}

struct GroupData: Decodable {
  struct Entry: Decodable { let uid: Int, cmd: String, time: Double, target: Int? }
  struct Applicant: Decodable, Identifiable {
    let uid: Int, nick: String, name: String
    var id: Int { uid }
  }
  let applicants: [Applicant], log: [Entry]
}
struct GroupPanel: View {
  @Environment(Session.self) var s
  let r: Room
  @State var title = ""
  @State var intro = ""
  @State var announcement = ""
  @State var alias = ""
  @State var photo: PhotosPickerItem?
  @State var info: GroupData?
  @State var link = ""
  @State var qr: Data?
  var body: some View {
    Form {
      Section("群资料") {
        if let avatar = r.avatar {
          Avatar(p: Person(uid: 0, nick: title, avatar: avatar), size: 64)
        }
        if r.can(s.me.uid) {
          PhotosPicker(selection: $photo, matching: .images) {
            Label(photo == nil ? "群头像" : "已选照片", systemImage: "photo")
          }
          TextField("群名称", text: $title)
          TextField("群介绍", text: $intro, axis: .vertical)
          TextField("群公告", text: $announcement, axis: .vertical)
          Button("保存群资料") {
            s.run {
              var body: [String: Any] = [
                "title": title, "intro": intro, "announcement": announcement, "cmd": "profile",
                "room": r.id,
              ]
              if let photo {
                let data = try await photo.avatarJPEG()
                body["avatar"] = try await s.upload(data, "avatar.jpg").key
              }
              try await s.modify("groupEdit", body)
              s.error = "已更新"
            }
          }
        } else {
          Text(r.intro ?? "")
          Text(r.announcement ?? "")
        }
        HStack {
          TextField("我的群昵称", text: $alias)
          Icon("checkmark", "保存") { s.group(r, "alias", ["alias": alias]) }
        }
      }
      if r.can(s.me.uid) {
        Section {
          Toggle(
            "全员禁言", isOn: Binding(get: { r.silent == true }, set: { _ in s.group(r, "silent") }))
          Button("生成邀请链接和二维码") { makeLink(false) }
          if let qr {
            nativeImage(qr).resizable().interpolation(.none).scaledToFit().frame(maxWidth: 220)
            Text(link).font(.caption).textSelection(.enabled)
            ShareLink(item: link)
            Button("重置邀请链接", role: .destructive) { makeLink(true) }
          }
        }
        Section("入群申请") {
          ForEach(info?.applicants ?? []) { x in
            HStack {
              Text(x.nick + " @" + x.name)
              Spacer()
              Icon("checkmark", "同意") { s.group(r, "approve", ["uid": x.uid]) }
              Icon("xmark", "拒绝") { s.group(r, "reject", ["uid": x.uid]) }
            }
          }
        }
        DisclosureGroup("管理日志") {
          ForEach(Array((info?.log ?? []).reversed().enumerated()), id: \.offset) { _, x in
            VStack(alignment: .leading) {
              Text(
                s.member(x.uid, r) + " · " + x.cmd + " " + (x.target.map { s.member($0, r) } ?? ""))
              Text(Date(timeIntervalSince1970: x.time / 1000), format: .dateTime).font(.caption)
            }
          }
        }
      }
    }.navigationTitle("群管理").onAppear {
      title = r.title ?? ""
      intro = r.intro ?? ""
      announcement = r.announcement ?? ""
      alias = r.aliases?[String(s.me.uid)] ?? ""
    }
    .task(id: r) {
      s.run {
        info = try JSONDecoder().decode(
          GroupData.self, from: await s.call("groupInfo", ["room": r.id]))
      }
    }
  }
  func makeLink(_ rotate: Bool) {
    s.run {
      let result = try await s.json("inviteLink", ["base": s.base, "room": r.id, "rotate": rotate])
      link = result["url"] as? String ?? ""
      if let encoded = (result["qr"] as? String)?.split(separator: ",").last {
        qr = Data(base64Encoded: String(encoded))
      }
    }
  }
}
func nativeImage(_ data: Data) -> Image {
  guard let source = CGImageSourceCreateWithData(data as CFData, nil),
    let thumbnail = PickedMedia.thumbnail(source, maxPixel: 960)
  else { return Image(systemName: "photo") }
  return Image(decorative: thumbnail, scale: 1)
}
func copyText(_ text: String) {
  #if os(iOS)
    UIPasteboard.general.string = text
  #else
    NSPasteboard.general.clearContents()
    NSPasteboard.general.setString(text, forType: .string)
  #endif
}
struct MediaView: View {
  @Environment(Session.self) var s
  let media: Media, room: String
  var small = false
  @State private var viewing = false
  @State private var preview: Image?
  @State private var url: URL?
  @State private var player: AVPlayer?
  @State private var failed = false
  var body: some View {
    VStack {
      if let preview {
        preview.resizable().scaledToFit().frame(
          maxWidth: small ? 64 : media.sticker == true ? 130 : 240,
          maxHeight: small ? 64 : media.sticker == true ? 130 : 240
        ).clipShape(RoundedRectangle(cornerRadius: 14))
          #if os(iOS)
            .onTapGesture { if !small { viewing = true } }
            .fullScreenCover(isPresented: $viewing) {
              GalleryView(first: media, room: room, url: url).environment(s)
            }
          #endif
      }
      if let player {
        VideoPlayer(player: player).frame(width: 230, height: 160).clipShape(
          RoundedRectangle(cornerRadius: 14))
      }
      if !small, let url {
        ShareLink(item: url) {
          Label("保存原件", systemImage: "square.and.arrow.down").labelStyle(.iconOnly).font(.caption)
        }
      }
      if url == nil { if failed { Text("文件不可用").font(.caption) } else { ProgressView() } }
    }.task(id: media.key) {
      do {
        let v = try await s.json("download", ["key": media.key, "room": room])
        guard let base64 = v["data"] as? String, let bytes = Data(base64Encoded: base64) else {
          return
        }
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let file = dir.appendingPathComponent(
          media.name == ".." || media.name == "." ? "PicoChat" : media.name)
        try bytes.write(to: file)
        url = file
        if media.mime.hasPrefix("video/") {
          player = AVPlayer(url: file)
        } else if media.mime.hasPrefix("image/") {
          preview = nativeImage(bytes)
        }
      } catch { failed = true }
    }.onDisappear {
      player?.pause()
      if let url { try? FileManager.default.removeItem(at: url.deletingLastPathComponent()) }
      url = nil
      preview = nil
      player = nil
    }
  }
}
extension Color {
  init(pico hex: String?) {
    guard let hex, let value = Int(hex.dropFirst(), radix: 16) else {
      self = .clear
      return
    }
    self.init(
      red: Double(value >> 16) / 255, green: Double((value >> 8) & 255) / 255,
      blue: Double(value & 255) / 255)
  }
}
struct ChatOptions: View {
  @Environment(Session.self) var s
  let r: Room
  @State var category = ""
  func toggle(_ name: String, _ key: String, _ value: Bool) -> some View {
    Toggle(name, isOn: Binding(get: { value }, set: { s.pref(r, [key: $0]) }))
  }
  var body: some View {
    Section {
      toggle("置顶", "pin", r.pref?.pin == true)
      toggle("免打扰", "quiet", r.pref?.quiet == true)
      toggle("隐藏会话", "hidden", r.pref?.hidden == true)
      if r.owner == nil {
        toggle("打字机", "typing", r.pref?.typing != false)
        HStack {
          TextField("好友分组", text: $category)
          Icon("checkmark", "保存") { s.pref(r, ["category": category]) }
        }
        let days = max(1, 1 + Int((Date().timeIntervalSince1970 - (r.created ?? 0) / 1000) / 86400))
        Text("相识 \(days) 天 · 聊天 \(r.days ?? 0) 天").font(.caption)
      } else {
        NavigationLink {
          GroupPanel(r: r)
        } label: {
          Label("群资料与管理", systemImage: "person.3")
        }
        NavigationLink {
          List(s.rows.filter { $0.file != nil }) { m in
            if let f = m.file {
              Text(f.name)
              MediaView(media: f, room: r.id)
            }
          }.navigationTitle("群文件")
        } label: {
          Label("群文件", systemImage: "folder")
        }
      }
      HStack {
        Text("背景")
        Spacer()
        ForEach(["", "#8ad7ba", "#a0c7ff", "#ecc8f8", "#ffce89", "#ed98b0"], id: \.self) { hex in
          Button {
            s.pref(r, ["background": hex])
          } label: {
            Circle().fill(Color(pico: hex)).overlay {
              if hex.isEmpty { Image(systemName: "nosign") }
            }.frame(width: 25, height: 25)
          }.buttonStyle(.plain)
        }
      }
      #if os(iOS)
        WallOptions(room: r)
      #endif
    }.onAppear { category = r.pref?.category ?? "" }
  }
}

#if os(iOS)
  struct SafeComposer: UIViewRepresentable {
    @Binding var value: String
    let hint: String
    let protect: () -> Void
    let submit: () -> Void
    let expanded: Bool
    let position: (Int, Int) -> Void
    final class Field: UITextView, UITextViewDelegate {
      var parent: SafeComposer?
      override func paste(_ sender: Any?) {
        parent?.protect()
        super.paste(sender)
      }
      func textViewDidChangeSelection(_ view: UITextView) {
        guard view.markedTextRange == nil else { return }
        let selection = view.selectedRange
        let pos = selection.location
        DispatchQueue.main.async { [weak self] in self?.parent?.position(pos, NSMaxRange(selection))
        }
      }
      func textViewDidChange(_ view: UITextView) { parent?.value = text ?? "" }
    }
    func makeUIView(context: Context) -> Field {
      let v = Field()
      v.delegate = v
      v.font = .preferredFont(forTextStyle: .body)
      v.adjustsFontForContentSizeCategory = true
      v.backgroundColor = .clear
      v.textContainerInset = .init(top: 7, left: 5, bottom: 7, right: 5)
      return v
    }
    func sizeThatFits(_ proposal: ProposedViewSize, uiView v: Field, context: Context) -> CGSize? {
      guard !expanded, let w = proposal.width, w > 0 else { return nil }
      let h = v.sizeThatFits(CGSize(width: w, height: .greatestFiniteMagnitude)).height
      return CGSize(width: w, height: min(148, max(40, ceil(h))))
    }
    func updateUIView(_ v: Field, context: Context) {
      let focus = expanded && v.parent?.expanded != true
      v.parent = self
      v.isEditable = context.environment.isEnabled
      v.accessibilityLabel = hint
      if v.text != value && v.markedTextRange == nil { v.text = value }
      if focus && v.isEditable { DispatchQueue.main.async { v.becomeFirstResponder() } }
    }
  }
#else
  struct SafeComposer: NSViewRepresentable {
    @Binding var value: String
    let hint: String
    let protect: () -> Void
    let submit: () -> Void
    let expanded: Bool
    let position: (Int, Int) -> Void
    final class Editor: NSTextView, NSTextViewDelegate {
      var parent: SafeComposer?
      override func paste(_ sender: Any?) {
        parent?.protect()
        super.paste(sender)
      }
      override func readSelection(from pboard: NSPasteboard, type: NSPasteboard.PasteboardType)
        -> Bool
      {
        parent?.protect()
        return super.readSelection(from: pboard, type: type)
      }
      override func insertNewline(_ sender: Any?) {
        if parent?.expanded == true || NSApp.currentEvent?.modifierFlags.contains(.shift) == true {
          super.insertNewline(sender)
        } else {
          parent?.submit()
        }
      }
      func textDidChange(_ notification: Notification) { parent?.value = string }
    }
    func makeNSView(context: Context) -> NSScrollView {
      let scroll = NSScrollView()
      scroll.borderType = .noBorder
      scroll.hasVerticalScroller = true
      scroll.autohidesScrollers = true
      let v = Editor(frame: scroll.contentView.bounds)
      v.autoresizingMask = [.width]
      v.textContainerInset = NSSize(width: 5, height: 7)
      v.parent = self
      v.delegate = v
      v.isRichText = false
      scroll.drawsBackground = false
      v.drawsBackground = false
      v.font = .systemFont(ofSize: 15)
      v.textColor = .labelColor
      v.isVerticallyResizable = true
      v.maxSize = NSSize(
        width: CGFloat.greatestFiniteMagnitude, height: CGFloat.greatestFiniteMagnitude)
      v.textContainer?.widthTracksTextView = true
      scroll.documentView = v
      return scroll
    }
    func updateNSView(_ scroll: NSScrollView, context: Context) {
      guard let v = scroll.documentView as? Editor else { return }
      v.isEditable = context.environment.isEnabled
      if expanded && v.parent?.expanded != true && v.isEditable { v.window?.makeFirstResponder(v) }
      v.parent = self
      if v.string != value && !v.hasMarkedText() { v.string = value }
      v.setAccessibilityLabel(hint)
    }
  }
#endif
struct Cursor: View {
  @State var blink = false
  var body: some View {
    Capsule().fill(.teal).frame(width: 2, height: 18).opacity(blink ? 0.15 : 1).onAppear {
      withAnimation(.easeInOut(duration: 0.45).repeatForever()) { blink = true }
    }
  }
}
#if os(iOS)
  extension View {
    // A separate preview host does not reliably inherit the chat's Session.
    // Lift the displayed image directly, including its current loading or failure state.
    @ViewBuilder fileprivate func messageMenu<Items: View, Preview: View>(
      useSnapshot: Bool, @ViewBuilder items: () -> Items, @ViewBuilder preview: () -> Preview
    ) -> some View {
      if useSnapshot {
        contextMenu(menuItems: items)
      } else {
        contextMenu(menuItems: items, preview: preview)
      }
    }
  }
#endif

struct ChatBubble: View {
  @State private var showing = false
  @State private var editing = false
  @State private var replacement = ""
  @State private var originalEdit = 0.0
  @Environment(Session.self) var s
  let multi: () -> Void, keyword: String
  let m: Message, r: Room, joined: Bool
  let quote: (Message) -> Void
  let forward: (Message) -> Void
  let open: (String) -> Void
  let pat: (Int) -> Void
  let secretChat: () -> Void
  private func highlighted(_ value: String) -> AttributedString {
    var text = AttributedString(value)
    if !keyword.isEmpty, let range = text.range(of: keyword, options: .caseInsensitive) {
      text[range].backgroundColor = Color.yellow.opacity(0.55)
    }
    return text
  }
  var mine: Bool { m.from == s.me.uid }
  var emojiOnly: Bool {
    let scalars = m.text.unicodeScalars
    return scalars.contains { $0.properties.isEmoji && $0.value > 127 }
      && scalars.allSatisfy {
        $0.properties.isWhitespace || $0.properties.isEmojiPresentation
          || ($0.properties.isEmoji && $0.value > 127) || $0.value == 0xfe0f || $0.value == 0x200d
      }
  }
  var bare: Bool {
    guard m.box == nil, m.burn != true else { return false }
    let mime = m.file?.mime ?? ""
    return mime.hasPrefix("image/") || mime.hasPrefix("video/") || m.links?.isEmpty == false
      || emojiOnly || m.widget?.kind == "contact" || m.widget?.kind == "weather"
      || m.widget?.kind == "location" || m.widget?.kind == "todo" || m.widget?.kind == "timer"
  }
  var receipt: String {
    let others = r.members.filter { $0 != s.me.uid }
    let t = m.time ?? 0
    if !others.isEmpty && others.allSatisfy({ r.read?[String($0)] ?? 0 >= t }) { return "已读" }
    if others.contains(where: { r.delivered?[String($0)] ?? 0 >= t }) { return "已送达" }
    return "已发送"
  }
  func action(_ cmd: String, _ extra: [String: Any] = [:]) {
    PicoFeedback.tap()
    s.run {
      try await s.modify(
        "message", extra.merging(["room": r.id, "mid": m.id, "cmd": cmd]) { _, new in new })
    }
  }
  var body: some View {
    #if os(iOS)
      if m.recalled == true {
        let label =
          m.recalledBy.map { ($0 == s.me.uid ? "我" : s.member($0, r)) + "撤回了一条消息" } ?? "消息已撤回"
        Label(label, systemImage: "arrow.uturn.backward").font(.caption).foregroundStyle(.secondary)
          .padding(.horizontal, 12).padding(.vertical, 6).background(.thinMaterial, in: Capsule())
          .frame(maxWidth: .infinity)
      } else {
        messageBody
      }
    #else
      messageBody
    #endif
  }
  @ViewBuilder private var messageBody: some View {
    if let target = m.pat, m.recalled != true {
      let sender = mine ? "我" : s.member(m.from, r)
      let recipient = target == m.from ? "自己" : target == s.me.uid ? "我" : s.member(target, r)
      VStack(spacing: 4) {
        HStack(spacing: 5) {
          Image(systemName: "hand.tap.fill")
          Text("\(sender) 拍了拍 \(recipient)").multilineTextAlignment(.center)
          #if os(macOS)
            if let reactions = m.reactions, !reactions.isEmpty {
              Text(reactions.values.sorted().joined())
            }
          #endif
        }.font(.caption).foregroundStyle(.secondary)
          .padding(.horizontal, 12).padding(.vertical, 6)
          .background(.thinMaterial, in: RoundedRectangle(cornerRadius: 15))
          .contextMenu { menu }
          .frame(maxWidth: .infinity, alignment: .center)
          .accessibilityElement(children: .combine)
        #if os(iOS)
          reactionBar
        #endif
      }
    } else {
      ordinaryMessage
    }

  }
  #if os(iOS)
    private func hasReacted(_ emoji: String) -> Bool {
      let uid = String(s.me.uid)
      return m.reactions?[uid] == emoji || m.extraReactions?[uid]?.contains(emoji) == true
    }
    @ViewBuilder private var reactionBar: some View {
      if let items = m.reactions, !items.isEmpty {
        let all = Array(items.values) + (m.extraReactions ?? [:]).values.flatMap { $0 }
        let counts = Dictionary(grouping: all, by: { $0 })
        ReactionFlow {
          ForEach(counts.keys.sorted(), id: \.self) { emoji in
            Button {
              action("react", ["emoji": emoji])
            } label: {
              HStack(spacing: 3) {
                Text(emoji)
                if let count = counts[emoji]?.count, count > 1 {
                  Text(String(count)).font(.caption.bold()).contentTransition(.numericText())
                }
              }.padding(.horizontal, 10).padding(.vertical, 6)
                .background(
                  hasReacted(emoji)
                    ? AnyShapeStyle(.tint.opacity(0.22)) : AnyShapeStyle(.thinMaterial),
                  in: Capsule()
                )
                .overlay(
                  Capsule().stroke(
                    hasReacted(emoji) ? AnyShapeStyle(.tint) : AnyShapeStyle(.quaternary)))
            }.buttonStyle(.plain).accessibilityHint(hasReacted(emoji) ? "取消回应" : "回应加一")
          }
        }
      }
    }
  #endif
  private var ordinaryMessage: some View {
    HStack(alignment: .bottom) {
      if mine {
        Spacer(minLength: 45)
      } else {
        #if os(iOS)
          ProfileAvatar(person: s.user(m.from), size: 31) { pat(m.from) }.opacity(joined ? 0 : 1)
            .allowsHitTesting(!joined).scaleEffect(s.shaken == m.from ? 1.16 : 1).animation(
              .spring(duration: 0.25), value: s.shaken)
        #else
          Avatar(p: s.user(m.from), size: 31).opacity(joined ? 0 : 1).rotationEffect(
            .degrees(s.shaken == m.from ? 16 : 0)
          )
          .scaleEffect(s.shaken == m.from ? 1.16 : 1).animation(
            .spring(duration: 0.3, bounce: 0.65), value: s.shaken
          ).onTapGesture(count: 2) { pat(m.from) }.accessibilityLabel("双击拍一拍")
        #endif
      }
      #if os(iOS)
        VStack(alignment: mine ? .trailing : .leading, spacing: 4) {
          content
          reactionBar
        }.animation(.spring(duration: 0.26), value: m.reactions)
      #else
        content
      #endif
      if !mine { Spacer(minLength: 45) }
    }
  }
  private var stamp: some View {
    HStack(spacing: 5) {
      if m.pinned == true { Image(systemName: "pin.fill") }
      if m.star == true { Image(systemName: "star.fill") }
      if m.mentions?.contains(where: { $0 == 0 || $0 == s.me.uid }) == true {
        Text("@你").foregroundStyle(.orange)
      }
      #if os(macOS)
        Text(Date(timeIntervalSince1970: (m.time ?? 0) / 1000), style: .time)
      #endif
      if mine {
        #if os(iOS)
          Image(
            systemName: receipt == "已读"
              ? "checkmark.circle.fill" : receipt == "已送达" ? "checkmark.circle" : "checkmark"
          )
          .foregroundStyle(receipt == "已读" ? Color.accentColor : Color.secondary)
          .accessibilityLabel(receipt)
        #else
          Text(receipt)
        #endif
      }
    }.font(.caption2).foregroundStyle(.secondary)
  }
  private var content: some View {
    HStack(alignment: .bottom, spacing: 6) {
      VStack(alignment: .leading, spacing: 5) {
        if r.owner != nil && !mine && !joined {
          HStack(spacing: 3) {
            Text(s.member(m.from, r)).font(.caption.bold()).foregroundStyle(.tint)
            BadgeStrip(person: s.user(m.from), size: 15)
          }
        }
        if let id = m.reply {
          Text(s.rows.first { $0.id == id }?.text ?? "原消息不可用").lineLimit(2).font(.caption).padding(
            6
          ).background(.quaternary, in: RoundedRectangle(cornerRadius: 8))
        }
        #if os(iOS)
          if let w = m.widget {
            WidgetBubble(w: w, m: m, r: r)
          } else if m.box == nil, let file = m.file {
            MediaView(media: file, room: r.id)
          }
          if let secret = m.spoiler {
            Button {
              withAnimation { showing.toggle() }
            } label: {
              if showing { Text(secret) } else { Label("点击查看剧透", systemImage: "eye.slash") }
            }.onChange(of: m.edited) { showing = false }
          }
          if m.edited != nil { Text("已编辑").font(.caption2).foregroundStyle(.secondary) }
        #else
          if let file = m.file { MediaView(media: file, room: r.id) }
        #endif
        #if os(iOS)
          let allowBurn = false
        #else
          let allowBurn = true
        #endif
        if allowBurn && m.burn == true && m.consumed != true {
          Button("🔥 点击查看") {
            s.run {
              let v = try await s.json("message", ["room": r.id, "mid": m.id, "cmd": "open"])
              if let text = v["text"] as? String { open(text) }
            }
          }
        } else {
          #if os(iOS)
            if m.box != nil || m.burn == true {
              Text("此类消息暂不可用")
            } else if m.links?.first?.only != true && m.spoiler == nil && m.widget == nil
              && !(bare && m.file != nil && m.text == "📎 " + (m.file?.name ?? ""))
            {
              if emojiOnly && m.text.count <= 4
                && m.text.allSatisfy({ UIImage(named: emojiKey($0)) != nil })
              {
                HStack(spacing: 3) {
                  ForEach(Array(m.text.enumerated()), id: \.offset) { _, symbol in
                    Image(emojiKey(symbol)).resizable().scaledToFit().frame(width: 42, height: 42)
                  }
                }.accessibilityElement(children: .ignore).accessibilityLabel(m.text)
              } else {
                Text(highlighted(m.text)).font(emojiOnly ? .largeTitle : .body)
              }
            }
          #else
            if m.links?.first?.only != true { Text(m.text) }
          #endif
          ForEach(Array((m.links ?? []).enumerated()), id: \.element.url) { i, item in
            MessageCard(item: item, room: r.id, mid: m.id, index: i)
          }
        }
        if let items = m.options {
          ForEach(items.indices, id: \.self) { i in
            Button {
              action("vote", ["index": i])
            } label: {
              HStack {
                Image(
                  systemName: m.votes?[String(s.me.uid)] == i ? "checkmark.circle.fill" : "circle")
                Text(items[i])
                Text(String(m.votes?.values.filter { $0 == i }.count ?? 0))
              }
            }.buttonStyle(.bordered)
          }
        }
        #if os(macOS)
          if let reactions = m.reactions, !reactions.isEmpty {
            Text(reactions.values.sorted().joined()).font(.callout)
          }
          stamp
        #endif
      }
      #if os(iOS)
        if mine || m.pinned == true || m.star == true
          || m.mentions?.contains(where: { $0 == 0 || $0 == s.me.uid }) == true
        {
          stamp.fixedSize().padding(bare ? 3 : 0).background {
            if bare { Capsule().fill(.regularMaterial) }
          }
        }
      #endif
    }
    .padding(bare ? 0 : 11).modifier(
      MessageGlass(outgoing: mine, bare: bare, backdrop: r.pref?.background)
    )
    .contentShape(Rectangle()).onTapGesture(count: 2) {
      if m.burn != true && m.recalled != true { action("react", ["emoji": "👍"]) }
    }
    #if os(iOS)
      .messageMenu(useSnapshot: m.box == nil && m.file?.mime.hasPrefix("image/") == true) {
        menu
      } preview: {
        VStack(alignment: .leading, spacing: 8) {
          Text(s.label(s.user(m.from))).font(.caption.bold()).foregroundStyle(.secondary)
          Text(m.text).lineLimit(10)
        }.padding(18).frame(maxWidth: 320, alignment: .leading).modifier(
          MessageGlass(outgoing: mine, backdrop: r.pref?.background)
        ).onAppear { PicoFeedback.tap() }
      }
    #else
      .contextMenu { menu }
    #endif
    #if os(iOS)
      .sheet(isPresented: $editing) {
        NavigationStack {
          TextEditor(text: $replacement).padding().navigationTitle("编辑消息").toolbar {
            Button("保存") {
              action("edit", ["text": replacement, "edited": originalEdit])
              editing = false
            }.disabled(replacement.isEmpty)
          }
        }.presentationDetents([.medium, .large])
      }
    #endif
  }
  @ViewBuilder var menu: some View {
    #if os(iOS)
      if let time = m.time {
        Text(
          Date(timeIntervalSince1970: time / 1000).formatted(date: .abbreviated, time: .standard))
      }
    #endif
    if m.recalled != true {
      if m.burn != true {
        ControlGroup {
          ForEach(["👍", "❤️", "😂", "🎉", "😮"], id: \.self) { emoji in
            Button(emoji) { action("react", ["emoji": emoji]) }
          }
        }.controlGroupStyle(.compactMenu)
        #if os(iOS)
          if m.box == nil { Button("多选", systemImage: "checkmark.circle", action: multi) }
          Menu("更多回应", systemImage: "face.smiling") {
            ForEach(["👍", "❤️", "😂", "🎉", "😮", "😢", "🥺", "🤣", "🔥", "🙏", "👏", "🤔"], id: \.self) {
              emoji in
              Button {
                action("react", ["emoji": emoji])
              } label: {
                if hasReacted(emoji) { Label(emoji, systemImage: "checkmark") } else { Text(emoji) }
              }
            }
          }
          if mine && m.box == nil && m.file == nil && m.widget == nil && m.pat == nil
            && m.options == nil
          {
            Button("编辑", systemImage: "pencil") {
              replacement = m.spoiler ?? m.text
              originalEdit = m.edited ?? 0
              editing = true
            }
          }
        #endif
        Button("复制", systemImage: "doc.on.doc") { copyText(m.spoiler ?? m.text) }
        Button("引用", systemImage: "quote.bubble") { quote(m) }
        Button("转发", systemImage: "arrowshape.turn.up.right") { forward(m) }
        Button(m.star == true ? "取消收藏" : "收藏", systemImage: "star") { action("star") }
        if r.can(s.me.uid) {
          Button(m.pinned == true ? "取消置顶" : "置顶", systemImage: "pin") { action("pin") }
        }
      }
      if mine || r.can(s.me.uid) {
        Button("撤回", systemImage: "arrow.uturn.backward") { action("recall") }
      }
      Button("删除", systemImage: "trash", role: .destructive) { action("delete") }
    }
  }
}

private struct MessageCard: View {
  @Environment(Session.self) private var s
  let item: MessageLink
  let room: String, mid: String, index: Int
  private struct Preview: Decodable {
    let title: String?, description: String?, thumbnail: Data?
  }
  @State private var card: Preview?
  var body: some View {
    if let url = URL(string: item.url), ["http", "https"].contains(url.scheme),
      url.host == item.host, url.user == nil, url.password == nil
    {
      Link(destination: url) {
        #if os(iOS)
          VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 6) {
              Image(systemName: "link").font(.caption.bold())
              Text(item.host).font(.caption.weight(.semibold)).lineLimit(1).truncationMode(.middle)
              Spacer(minLength: 4)
              Image(systemName: "arrow.up.right").font(.caption.bold())
            }.foregroundStyle(.tint)
            HStack(spacing: 12) {
              VStack(alignment: .leading, spacing: 5) {
                Text(card?.title?.isEmpty == false ? card?.title ?? item.url : item.url).font(
                  .subheadline.weight(.semibold)
                ).lineLimit(3).truncationMode(.middle)
                if let detail = card?.description, !detail.isEmpty, detail != card?.title {
                  Text(detail).font(.caption).foregroundStyle(.secondary).lineLimit(2)
                }
              }.frame(maxWidth: .infinity, alignment: .leading)
              if let bytes = card?.thumbnail {
                nativeImage(bytes).resizable().scaledToFill().frame(width: 76, height: 76)
                  .clipShape(RoundedRectangle(cornerRadius: 14))
              } else {
                Image(systemName: "globe").font(.title2).foregroundStyle(.tint).frame(
                  width: 50, height: 50
                ).background(Color.teal.opacity(0.10), in: RoundedRectangle(cornerRadius: 14))
              }
            }
          }.padding(14).frame(maxWidth: 300, alignment: .leading).background(
            .regularMaterial, in: RoundedRectangle(cornerRadius: 20)
          ).overlay(RoundedRectangle(cornerRadius: 20).stroke(.quaternary, lineWidth: 0.6))
            .contentShape(Rectangle()).contextMenu {
              Button("复制链接", systemImage: "doc.on.doc") { copyText(item.url) }
              ShareLink(item: url)
            }
        #else
          HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 5) {
              HStack(spacing: 4) {
                Image(systemName: "globe")
                Text(item.host).lineLimit(1).truncationMode(.middle)
                Image(systemName: "arrow.up.right")
              }.font(.caption.weight(.medium)).foregroundStyle(.secondary)
              Text(card?.title?.isEmpty == false ? card?.title ?? item.url : item.url)
                .font(.subheadline.weight(.semibold)).lineLimit(2)
              if let detail = card?.description, !detail.isEmpty, detail != card?.title {
                Text(detail).font(.caption).foregroundStyle(.secondary).lineLimit(2)
              }
            }.frame(maxWidth: .infinity, alignment: .leading)
            if let bytes = card?.thumbnail {
              nativeImage(bytes).resizable().scaledToFill().frame(width: 66, height: 66)
                .clipShape(RoundedRectangle(cornerRadius: 9))
            }
          }.padding(10).frame(maxWidth: 300, alignment: .leading)
            .background(.primary.opacity(0.065), in: RoundedRectangle(cornerRadius: 12))
            .contentShape(Rectangle())
        #endif
      }.buttonStyle(.plain).help(item.url)
        .task(id: mid) {
          guard card == nil else { return }
          card = try? await JSONDecoder().decode(
            Preview.self,
            from: s.call(
              "preview",
              ["room": room, "mid": mid, "index": index]))
        }
    } else {
      Text(item.url)
    }
  }
}

struct MessageLibrary: View {
  @Environment(Session.self) var s
  @State var stars: [Message] = []
  @State var jobs: [JobList.Job] = []
  var body: some View {
    NavigationLink {
      List(stars) { m in
        VStack(alignment: .leading) {
          Text(m.text)
          if let media = m.file, let room = m.room { MediaView(media: media, room: room) }
          Button("取消收藏") {
            s.run {
              try await s.modify("message", ["cmd": "star", "mid": m.id, "room": m.room ?? ""])
              stars.removeAll { $0.id == m.id }
            }
          }
        }
      }.overlay { if stars.isEmpty { ContentUnavailableView("暂无收藏", systemImage: "star") } }
        .navigationTitle("收藏").task {
          s.run {
            stars = try JSONDecoder().decode(History.self, from: await s.call("favorites")).rows
          }
        }
    } label: {
      Label("收藏", systemImage: "star")
    }
    NavigationLink {
      List(jobs) { j in
        VStack(alignment: .leading) {
          Text(j.msg.text)
          if let due = j.due {
            Text(Date(timeIntervalSince1970: due / 1000), format: .dateTime).font(.caption)
          } else {
            Text("发送失败")
          }
          Button("取消") {
            s.run {
              try await s.modify("cancel", ["id": j.id])
              jobs.removeAll { $0.id == j.id }
            }
          }
        }
      }.overlay { if jobs.isEmpty { ContentUnavailableView("暂无待发送消息", systemImage: "clock") } }
        .navigationTitle("待发送").task {
          s.run {
            jobs = try JSONDecoder().decode(JobList.self, from: await s.call("scheduled")).jobs
          }
        }
    } label: {
      Label("待发送", systemImage: "clock")
    }

  }
}

#if os(iOS)
  private func loadWall(_ session: Session, _ room: String, _ key: String) async throws -> UIImage {
    let result = try await session.json("download", ["room": room, "key": key])
    guard let data = result["data"] as? String, let bytes = Data(base64Encoded: data),
      let image = UIImage(data: bytes)
    else { throw Failure(errorDescription: "背景图片不可用") }
    return image
  }
  struct WallPhoto: View {
    @Environment(Session.self) var s
    let room: String, key: String
    @State private var image: UIImage?
    var body: some View {
      GeometryReader { geo in
        if let image {
          Image(uiImage: image).resizable().scaledToFill().frame(
            width: geo.size.width, height: geo.size.height
          ).clipped().transition(.opacity)
        }
      }.task(id: key) {
        let value = try? await loadWall(s, room, key)
        if !Task.isCancelled { withAnimation { image = value } }
      }
    }
  }
  struct WallPrompt: View {
    @Environment(Session.self) var s
    let room: String, offer: WallOffer
    @State private var photo: UIImage?
    @State private var preview = false
    @State private var retries = 0
    @State private var failed = false
    func reply(_ cmd: String) {
      s.run { try await s.modify("wallpaper", ["room": room, "offer": offer.id, "cmd": cmd]) }
    }
    var body: some View {
      HStack(spacing: 10) {
        if let photo {
          Button {
            preview = true
          } label: {
            Image(uiImage: photo).resizable().scaledToFill().frame(width: 44, height: 44).clipShape(
              RoundedRectangle(cornerRadius: 12))
          }.accessibilityLabel("预览背景")
        } else if failed {
          Button("重试") { retries += 1 }
        } else {
          ProgressView()
        }
        Text("好友邀请你使用同款背景").font(.subheadline)
        Spacer()
        Button("拒绝") { reply("decline") }.foregroundStyle(.secondary)
        Button("接受") { reply("accept") }.buttonStyle(.borderedProminent).disabled(photo == nil)
      }.padding(10).background(.regularMaterial, in: RoundedRectangle(cornerRadius: 22)).padding(
        .horizontal, 10
      )
      .task(id: retries) {
        failed = false
        photo = try? await loadWall(s, room, offer.key)
        failed = photo == nil
      }
      .sheet(isPresented: $preview) {
        if let photo {
          Image(uiImage: photo).resizable().scaledToFit().presentationDragIndicator(.visible)
        }
      }
    }
  }
  private struct WallOptions: View {
    @Environment(Session.self) var s
    let room: Room
    @State private var selection: PhotosPickerItem?
    @State private var busy = false
    var current: Room { s.rooms.first { $0.id == room.id } ?? room }
    var body: some View {
      PhotosPicker(selection: $selection, matching: .images) {
        HStack {
          Label("上传聊天背景", systemImage: "photo.badge.plus")
          Spacer()
          if busy {
            ProgressView()
          } else if let key = current.wallpaper {
            WallPhoto(room: room.id, key: key).id(key).frame(width: 52, height: 38).clipShape(
              RoundedRectangle(cornerRadius: 9))
          }
        }
      }.disabled(busy).onChange(of: selection) {
        guard let selection else { return }
        busy = true
        s.run {
          defer {
            busy = false
            self.selection = nil
          }
          let media = try await selection.pickedMedia()
          let file = try await s.upload(media.jpeg(maxPixel: 2048), "background.jpg")
          try await s.modify("wallpaper", ["room": room.id, "key": file.key, "cmd": "set"])
        }
      }
      if let key = current.wallpaper {
        if current.owner == nil {
          if let offer = current.wallOffer {
            if offer.from == s.me.uid {
              Button("取消共享邀请") {
                s.run {
                  try await s.modify(
                    "wallpaper", ["room": room.id, "offer": offer.id, "cmd": "cancel"])
                }
              }
            }
          } else {
            Button {
              s.run {
                try await s.modify("wallpaper", ["room": room.id, "key": key, "cmd": "offer"])
              }
            } label: {
              Label("邀请好友使用此背景", systemImage: "person.2")
            }
          }
        }
        Button("恢复默认背景") { s.pref(current, ["background": ""]) }
      }
    }
  }
#endif

#if os(iOS)
  private struct ReactionFlow: Layout {
    private func positions(_ width: CGFloat, _ children: Subviews) -> ([CGPoint], CGSize) {
      var x: CGFloat = 0
      var y: CGFloat = 0
      var h: CGFloat = 0
      var w: CGFloat = 0
      var points = [CGPoint]()
      for child in children {
        let size = child.sizeThatFits(.unspecified)
        if x > 0 && x + size.width > width {
          x = 0
          y += h + 4
          h = 0
        }
        points.append(CGPoint(x: x, y: y))
        w = max(w, x + size.width)
        x += size.width + 4
        h = max(h, size.height)
      }
      return (points, CGSize(width: w, height: y + h))
    }
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
      positions(proposal.width ?? .infinity, subviews).1
    }
    func placeSubviews(
      in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()
    ) {
      for (view, p) in zip(subviews, positions(bounds.width, subviews).0) {
        view.place(at: CGPoint(x: bounds.minX + p.x, y: bounds.minY + p.y), proposal: .unspecified)
      }
    }
  }
#endif
