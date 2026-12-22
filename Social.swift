#if os(iOS)
  import SwiftUI
  import PhotosUI
  import AVFoundation
  import CoreImage
  import MapKit
  import Combine

  struct FriendScan: View {
    @Environment(Session.self) var s
    @State private var photo: PhotosPickerItem?
    let found: (String) -> Void
    var body: some View {
      PhotosPicker(selection: $photo, matching: .images) {
        Image(systemName: "qrcode.viewfinder").accessibilityLabel("从相册识别好友码")
      }.onChange(of: photo) { _, item in
        guard let item else { return }
        s.run {
          defer { photo = nil }
          guard let data = try await item.loadTransferable(type: Data.self),
            let image = CIImage(data: data),
            let code = CIDetector(ofType: CIDetectorTypeQRCode, context: nil, options: nil)?
              .features(in: image).first as? CIQRCodeFeature, let link = code.messageString,
            link.hasPrefix(s.base + "/?friend="),
            let uid = Int(link.dropFirst((s.base + "/?friend=").count))
          else { throw Failure(errorDescription: "未识别到本站好友码") }
          found(String(uid))
        }
      }
    }
  }
  struct SocialHome: View {
    @Environment(Session.self) var s
    let p: Person
    struct Stats: Decodable {
      struct Count: Decodable { let _id: Int, count: Int, voice: Int, reactions: Int }
      let counts: [Count]
      var streak: Int?
    }
    @State private var stats: Stats?
    @State private var qr: UIImage?
    @State private var sent = false
    var room: Room? { s.rooms.first { $0.owner == nil && $0.members.contains(p.uid) } }
    var body: some View {
      List {
        VStack(spacing: 10) {
          Avatar(p: p, size: 80)
          Text(p.nick + " " + p.badge).font(.title2.bold())
          Text("@" + p.name + " · " + String(p.uid)).foregroundStyle(.secondary)
          Text(p.bio)
        }.frame(maxWidth: .infinity).padding().listRowBackground(Color.clear)
        if p.uid == s.me.uid {
          if let qr {
            Image(uiImage: qr).resizable().scaledToFit().frame(height: 214).frame(
              maxWidth: .infinity)
          }
          if let url = URL(string: s.base + "/?friend=" + String(p.uid)) {
            ShareLink(item: url) { Label("分享好友链接", systemImage: "qrcode") }
          }
        } else if let room {
          Section("互动统计") {
            LabeledContent(
              "相识天数",
              value: String(
                1
                  + Int(
                    (Date().timeIntervalSince1970 * 1000 - (room.created ?? room.time)) / 86_400_000
                  )))
            LabeledContent("聊天天数", value: String(room.days ?? 0))
            if let stats {
              LabeledContent("🔥 连续互聊", value: "\(stats.streak ?? 0) 天")
              NavigationLink("共同相册") { SharedAlbum(room: room.id) }
              ForEach(stats.counts, id: \._id) { c in
                VStack(alignment: .leading) {
                  Text(s.label(s.user(c._id))).bold()
                  Text("\(c.count) 条消息 · \(c.voice) 语音 · \(c.reactions) 回应").font(.caption)
                    .foregroundStyle(.secondary)
                }
              }
            }
          }
        } else {
          Button(sent ? "已申请" : "申请添加") {
            s.run {
              try await s.modify("request", ["uid": p.uid])
              sent = true
            }
          }.disabled(sent)
        }
      }.navigationTitle("个人主页").task {
        do {
          if p.uid == s.me.uid {
            let obj = try await s.json("friendQR", ["base": s.base])
            if let str = obj["qr"] as? String,
              let data = Data(base64Encoded: String(str.split(separator: ",").last ?? ""))
            {
              qr = UIImage(data: data)
            }
          } else if let room {
            stats = try JSONDecoder().decode(
              Stats.self, from: await s.call("stats", ["room": room.id]))
          }
        } catch { s.error = error.localizedDescription }
      }
    }
  }
  struct CreateWidget: View {
    @Environment(Session.self) var s
    let title: String
    let send: ([String: Any]) -> Void
    @State private var value = ""
    @State private var name = ""
    @State private var end = Date().addingTimeInterval(3600)
    @State private var picking = false
    @State private var busy = false
    @State private var recording: AVAudioRecorder?
    @State private var preview: AVAudioPlayer?
    @State private var audio: URL?
    @State private var timeout: Task<Void, Never>?
    @State private var alive = true
    func post(_ kind: String, _ params: [String: Any] = [:]) {
      send(["widget": params.merging(["kind": kind]) { _, v in v }])
    }
    func attach(_ url: URL) {
      busy = true
      s.run {
        defer { busy = false }
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        guard (try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0) <= 8_388_608 else {
          throw Failure(errorDescription: "文件上限 8 MiB")
        }
        let media = try await s.upload(Data(contentsOf: url), url.lastPathComponent)
        if alive {
          send(["widget": ["kind": title == "语音" ? "voice" : "music"], "file": media.key])
        }
      }
    }
    func stop() {
      timeout?.cancel()
      if let room = s.room { s.typing("", in: room) }
      recording?.stop()
      recording = nil
      try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
    func record() {
      s.run {
        guard await AVAudioApplication.requestRecordPermission() else {
          throw Failure(errorDescription: "请允许麦克风权限")
        }
        guard alive else { return }
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playAndRecord, options: .defaultToSpeaker)
        try session.setActive(true)
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(
          UUID().uuidString + ".wav")
        let rec = try AVAudioRecorder(
          url: url,
          settings: [
            AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 16000, AVNumberOfChannelsKey: 1,
            AVLinearPCMBitDepthKey: 16,
          ])
        guard rec.record(forDuration: 120) else { throw Failure(errorDescription: "无法录音") }
        if let room = s.room { s.typing("…", in: room, activity: "voice") }
        audio = url
        recording = rec
        timeout = Task {
          try? await Task.sleep(for: .seconds(120))
          if !Task.isCancelled { stop() }
        }
      }
    }
    var body: some View {
      Form {
        switch title {
        case "好友名片":
          ForEach([s.me] + s.friends) { p in
            Button {
              post("contact", ["uid": p.uid])
            } label: {
              PersonRow(p: p)
            }
          }
        case "一起听":
          Button("选择 MP3 / M4A / WAV · 8 MiB", systemImage: "music.note") { picking = true }
            .fileImporter(isPresented: $picking, allowedContentTypes: [.mp3, .mpeg4Audio, .wav]) {
              result in if let url = try? result.get() { attach(url) }
            }
        case "语音":
          if recording != nil {
            Button("停止录音", systemImage: "stop.circle.fill") { stop() }.tint(.red)
          } else if let audio {
            Button("试听", systemImage: "play.fill") {
              s.run {
                preview = try AVAudioPlayer(contentsOf: audio)
                preview?.play()
              }
            }
            Button("重录", systemImage: "arrow.counterclockwise") {
              preview?.stop()
              try? FileManager.default.removeItem(at: audio)
              self.audio = nil
              record()
            }
            Button("发送语音", systemImage: "paperplane") { attach(audio) }
          } else {
            Button("录音 · 最长 2 分钟", systemImage: "mic.fill") { record() }
          }
        case "实时共写", "共享待办":
          TextField(title == "实时共写" ? "一起写点什么…" : "每行一项", text: $value, axis: .vertical).lineLimit(
            4...12)
          Button("发送") {
            if title == "实时共写" {
              post("note", ["value": value])
            } else {
              post("todo", ["items": value.split(separator: "\n").map(String.init)])
            }
          }.disabled(title == "共享待办" && value.isEmpty)
        case "天气", "位置":
          PlaceComposer(weather: title == "天气", post: post)
        default:
          TextField("事件名称", text: $name)
          DatePicker("目标时间", selection: $end, in: Date()...)
          Button("发送") {
            post("timer", ["title": name, "end": Int(end.timeIntervalSince1970 * 1000)])
          }.disabled(name.isEmpty)
        }
        if busy { ProgressView() }
      }.disabled(busy).onDisappear {
        alive = false
        if recording != nil { stop() }
        preview?.stop()
        if let audio { try? FileManager.default.removeItem(at: audio) }
      }
    }
  }
  struct WidgetBubble: View {
    @Environment(Session.self) var s
    let w: ChatWidget, m: Message, r: Room
    @State private var contact: Person?
    func update(_ patch: [String: Any]) {
      s.run {
        _ = try await s.call("widget", patch.merging(["room": r.id, "mid": m.id]) { _, v in v })
      }
    }
    var body: some View {
      VStack(alignment: .leading, spacing: 9) {
        switch w.kind {
        case "contact":
          Button {
            guard let id = w.uid else { return }
            s.run {
              if s.me.uid == id {
                contact = s.me
              } else {
                contact = try JSONDecoder().decode(
                  Person.self, from: await s.call("find", ["q": String(id)]))
              }
            }
          } label: {
            Label(w.title ?? "好友名片", systemImage: "person.crop.rectangle")
          }
          .sheet(item: $contact) { p in
            NavigationStack { SocialHome(p: p) }.presentationDetents([.medium, .large])
          }
        case "note": SharedNote(w: w, m: m)
        case "todo":
          Label("共享待办", systemImage: "checklist").bold()
          ForEach(Array((w.items ?? []).enumerated()), id: \.offset) { i, item in
            let done = w.done?.contains(i) == true
            Button {
              update(["index": i, "done": !done])
            } label: {
              Label(item, systemImage: done ? "checkmark.circle.fill" : "circle").strikethrough(
                done)
            }
          }
        case "timer":
          Label(w.title ?? "", systemImage: "timer")
          if let t = w.end {
            let date = Date(timeIntervalSince1970: t / 1000)
            TimelineView(.periodic(from: .now, by: 1)) { ctx in
              if ctx.date >= date {
                Text("已到时间")
              } else {
                Text(date, style: .timer).monospacedDigit()
              }
            }
          }
        case "weather":
          WeatherPanel(title: w.title ?? "天气", value: w.value ?? "", forecast: w.forecast == true)
        case "location":
          if let x = w.lat, let y = w.lon,
            let url = URL(string: "https://maps.apple.com/?ll=\(x),\(y)")
          {
            let center = CLLocationCoordinate2D(latitude: x, longitude: y)
            VStack(alignment: .leading, spacing: 0) {
              Map(
                initialPosition: .region(
                  MKCoordinateRegion(
                    center: center, latitudinalMeters: 900, longitudinalMeters: 900)),
                interactionModes: []
              ) { Marker(w.title ?? "位置", coordinate: center).tint(.teal) }.frame(height: 160)
              Link(destination: url) {
                Label(w.title ?? "位置", systemImage: "arrow.up.right.square").lineLimit(2).padding(
                  10)
              }
            }.background(.regularMaterial).clipShape(RoundedRectangle(cornerRadius: 16))
          }
        case "voice", "music": AudioCard(w: w, m: m, update: update)
        default: Text(m.text)
        }
      }.frame(maxWidth: 240, alignment: .leading)
    }
  }
  struct SharedNote: View {
    @Environment(Session.self) var s
    let w: ChatWidget, m: Message
    @State private var text = ""
    @State private var base = ""
    @State private var error = ""
    @State private var pending = false
    @State private var busy = false
    @State private var task: Task<Void, Never>?
    func save() {
      guard pending && !busy && error.isEmpty else { return }
      busy = true
      let target = text
      let original = base
      s.run {
        defer { busy = false }
        do {
          let data = try await s.call(
            "widget", ["room": m.room ?? "", "mid": m.id, "value": target, "base": original])
          struct ResultCard: Decodable { let widget: ChatWidget }
          let response = try JSONDecoder().decode(ResultCard.self, from: data).widget
          if text == target {
            pending = false
            let latest = s.rows.first { $0.id == m.id }?.widget
            base = ((latest?.rev ?? 0) > response.rev ? latest : response)?.value ?? ""
            text = base
          } else {
            base = target
            busy = false
            Task { @MainActor in save() }
          }
        } catch { self.error = error.localizedDescription }
      }
    }
    var body: some View {
      Label("实时共写", systemImage: "square.and.pencil").bold()
      TextField(
        "一起写点什么…",
        text: Binding(
          get: { text },
          set: { new in
            text = new
            pending = true
            task?.cancel()
            task = Task {
              try? await Task.sleep(for: .milliseconds(180))
              if !Task.isCancelled { save() }
            }
          }), axis: .vertical
      ).lineLimit(2...10).textFieldStyle(.roundedBorder)
        .onChange(of: w.rev, initial: true) {
          if !pending {
            base = w.value ?? ""
            text = base
          }
        }.onDisappear {
          task?.cancel()
          save()
        }
      if !error.isEmpty {
        Text(error).foregroundStyle(.red)
        Text(w.value ?? "")
        Button("使用我的版本") {
          error = ""
          base = w.value ?? ""
          save()
        }
        Button("使用共享版本") {
          error = ""
          pending = false
          base = w.value ?? ""
          text = base
        }
      } else {
        Text(pending ? "同步中…" : (w.editor.map { s.label(s.user($0)) + " · 已同步" } ?? "所有成员可编辑"))
          .font(.caption2).foregroundStyle(.secondary)
      }
    }
  }
  struct AudioCard: View {
    @Environment(Session.self) var s
    let w: ChatWidget, m: Message
    let update: ([String: Any]) -> Void
    @State private var player: AVAudioPlayer?
    @State private var busy = false
    @State private var seek: Double?
    var music: Bool { w.kind == "music" }
    func sync() {
      guard let player, music else { return }
      let t =
        (w.position ?? 0)
        + (w.playing == true ? Date().timeIntervalSince1970 - (w.stamp ?? 0) / 1000 : 0)
      player.currentTime = min(player.duration, max(0, t))
      if w.playing == true && t < player.duration { player.play() } else { player.pause() }
    }
    func load() {
      guard let file = m.file else { return }
      busy = true
      s.run {
        defer { busy = false }
        let obj = try await s.json("download", ["room": m.room ?? "", "key": file.key])
        guard let b = obj["data"] as? String, let data = Data(base64Encoded: b) else { return }
        try AVAudioSession.sharedInstance().setCategory(.playback)
        let p = try AVAudioPlayer(data: data)
        player = p
        if music { sync() } else { p.play() }
      }
    }
    var body: some View {
      if music { Label(m.file?.name ?? "一起听", systemImage: "music.note").lineLimit(1) }
      if let player {
        TimelineView(.periodic(from: .now, by: 0.4)) { _ in
          HStack {
            Button {
              if music {
                update([
                  "playing": !player.isPlaying,
                  "position": player.currentTime >= player.duration ? 0 : player.currentTime,
                ])
              } else if player.isPlaying {
                player.pause()
              } else {
                player.play()
              }
            } label: {
              Image(systemName: player.isPlaying ? "pause.fill" : "play.fill")
            }
            Slider(
              value: Binding(get: { seek ?? player.currentTime }, set: { seek = $0 }),
              in: 0...max(0.1, player.duration)
            ) { editing in
              if !editing, let pos = seek {
                player.currentTime = pos
                seek = nil
                if music { update(["playing": player.isPlaying, "position": pos]) }
              }
            }
            Text("\(Int(player.duration))″").font(.caption.monospacedDigit())
          }
        }.onChange(of: w.rev) { sync() }.onDisappear {
          player.stop()
          self.player = nil
        }
      } else if busy {
        ProgressView()
      } else {
        Button(
          music ? "加入一起听" : "播放语音", systemImage: music ? "headphones" : "waveform", action: load)
      }
    }
  }
#endif

#if os(iOS)
  import SQLite3
  import CryptoKit
  import LocalAuthentication

  enum LocalPages {
    static let queue = DispatchQueue(label: "chat.picochat.pages")
    static func access(_ key: String, _ token: String, _ value: Data? = nil) -> Data? {
      guard !token.isEmpty else { return nil }
      let secret = SymmetricKey(data: SHA256.hash(data: Data(token.utf8)))
      let k = Data(key.utf8)
      let name = Data(SHA256.hash(data: Data(token.utf8) + k)).base64EncodedString()
      let path = URL.cachesDirectory.appendingPathComponent("history.sqlite")
      var db: OpaquePointer?
      guard sqlite3_open(path.path, &db) == SQLITE_OK else { return nil }
      defer { sqlite3_close(db) }
      sqlite3_exec(
        db, "CREATE TABLE IF NOT EXISTS pages(id TEXT PRIMARY KEY, body BLOB)", nil, nil, nil)
      var q: OpaquePointer?
      let sql =
        value == nil
        ? "SELECT body FROM pages WHERE id=?" : "INSERT OR REPLACE INTO pages VALUES(?,?)"
      guard sqlite3_prepare_v2(db, sql, -1, &q, nil) == SQLITE_OK else { return nil }
      defer { sqlite3_finalize(q) }
      let copy = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
      sqlite3_bind_text(q, 1, name, -1, copy)
      if let value, let sealed = try? AES.GCM.seal(value, using: secret, authenticating: k).combined
      {
        _ = sealed.withUnsafeBytes {
          sqlite3_bind_blob(q, 2, $0.baseAddress, Int32($0.count), copy)
        }
        sqlite3_step(q)
        return nil
      }
      guard sqlite3_step(q) == SQLITE_ROW, let ptr = sqlite3_column_blob(q, 0) else { return nil }
      let data = Data(bytes: ptr, count: Int(sqlite3_column_bytes(q, 0)))
      return try? AES.GCM.open(AES.GCM.SealedBox(combined: data), using: secret, authenticating: k)
    }
    static func write(_ data: Data, _ key: String, token: String) {
      queue.async { _ = access(key, token, data) }
    }
    static func read<T: Decodable>(_ key: String, token: String) -> T? {
      guard let data = queue.sync(execute: { access(key, token) }) else { return nil }
      return try? JSONDecoder().decode(T.self, from: data)
    }
  }
  struct AppGate: View {
    @Environment(Session.self) var session
    @AppStorage("pico.lock") var enabled = false
    @Environment(\.scenePhase) var phase
    @State private var open = false
    @State private var failed = false
    var body: some View {
      if enabled && !open {
        VStack(spacing: 16) {
          Image(systemName: "lock.shield").font(.largeTitle)
          Button("解锁 PicoChat") {
            Task {
              open =
                (try? await LAContext().evaluatePolicy(
                  .deviceOwnerAuthentication, localizedReason: "打开聊天")) == true
              failed = !open
            }
          }.buttonStyle(.borderedProminent)
          if failed { Text("请重试").foregroundStyle(.secondary) }
        }.onAppear {
          session.selected = nil
          session.rows = []
          session.writing = [:]
        }
      } else {
        Root().onChange(of: phase) {
          if phase == .background && enabled {
            session.selected = nil
            session.rows = []
            session.writing = [:]
            open = false
          }
        }.privacySensitive(enabled)
      }
    }
  }
  struct LockSwitch: View {
    @AppStorage("pico.lock") var enabled = false
    @Environment(Session.self) var s
    var body: some View {
      Toggle(
        "应用锁",
        isOn: Binding(
          get: { enabled },
          set: { on in
            s.run {
              if try await LAContext().evaluatePolicy(
                .deviceOwnerAuthentication, localizedReason: "更改应用锁")
              {
                enabled = on
              }
            }
          }))
    }
  }
  struct SharedAlbum: View {
    @Environment(Session.self) var s
    let room: String
    struct Item: Decodable, Identifiable {
      let _id: String, file: Media, time: Double
      var id: String { _id }
    }
    struct Response: Decodable { let rows: [Item] }
    @State private var items = [Item]()
    @State private var more = true
    @State private var busy = false
    func load() {
      guard !busy else { return }
      busy = true
      s.run {
        defer { busy = false }
        var d: [String: Any] = ["room": room]
        if let t = items.last?.time { d["before"] = t }
        let result = try JSONDecoder().decode(Response.self, from: await s.call("album", d))
        items += result.rows
        more = result.rows.count == 30
      }
    }
    var body: some View {
      ScrollView {
        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())]) {
          ForEach(items) { item in
            MediaView(media: item.file, room: room).frame(maxWidth: .infinity)
          }
        }
        if more {
          Button("加载更多", action: load).disabled(busy)
        } else if items.isEmpty {
          Text("暂无图片")
        }
      }.padding().navigationTitle("共同相册").onAppear { if items.isEmpty { load() } }
    }
  }
  struct ReplySwipe: ViewModifier {
    let enabled: Bool, reply: () -> Void
    @GestureState var dx: CGFloat = 0
    func body(content: Content) -> some View {
      content.offset(x: dx).background(alignment: dx > 0 ? .leading : .trailing) {
        if abs(dx) > 30 { Image(systemName: "arrowshape.turn.up.left.fill").foregroundStyle(.teal) }
      }
      .simultaneousGesture(
        DragGesture(minimumDistance: 22).updating($dx) { v, d, _ in
          if enabled && abs(v.translation.height) < 32 {
            d = max(-76, min(76, v.translation.width))
          }
        }.onEnded { v in
          if enabled && abs(v.translation.height) < 32 && abs(v.translation.width) > 60 {
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
            reply()
          }
        })
    }
  }
  struct TouchPad: View {
    @Environment(Session.self) var s
    let room: Room
    @State private var mine: TouchPoint?
    @State private var last = Date.distantPast
    var hit: Bool {
      guard let mine, let p = s.contactPoint else { return false }
      return hypot(mine.x - p.x, mine.y - p.y) < 0.14
    }
    var body: some View {
      GeometryReader { g in
        ZStack {
          RoundedRectangle(cornerRadius: 28).fill(.teal.opacity(0.1))
          Text(hit ? "♥ 碰到了" : mine == nil ? "按住并移动光点" : "等待对方靠近").foregroundStyle(.secondary)
          if let mine { dot(mine, .teal, g.size) }
          if let p = s.contactPoint { dot(p, .pink, g.size) }
        }.contentShape(Rectangle()).gesture(
          DragGesture(minimumDistance: 0).onChanged { v in
            mine = TouchPoint(
              x: max(0, min(1, v.location.x / g.size.width)),
              y: max(0, min(1, v.location.y / g.size.height)))
            if Date().timeIntervalSince(last) > 0.065 {
              last = Date()
              s.touch(mine, in: room)
            }
          }.onEnded { _ in
            mine = nil
            s.touch(nil, in: room)
          })
      }.aspectRatio(1, contentMode: .fit).padding().sensoryFeedback(.impact, trigger: hit) {
        _, new in new
      }
      .task {
        while !Task.isCancelled {
          try? await Task.sleep(for: .seconds(1))
          if !Task.isCancelled, mine != nil { s.touch(mine, in: room) }
        }
      }
      .onDisappear { s.touch(nil, in: room) }
    }
    func dot(_ p: TouchPoint, _ color: Color, _ size: CGSize) -> some View {
      Circle().fill(color).frame(width: 24, height: 24).shadow(color: color, radius: 12)
        .scaleEffect(hit ? 1.7 : 1).animation(.spring, value: hit).position(
          x: size.width * p.x, y: size.height * p.y)
    }
  }
  struct SecureChat: View {
    @Environment(Session.self) var s
    let room: Room
    struct BodyData: Codable { let text: String, name: String?, fileKey: String? }
    @State private var code = ""
    @State private var key: SymmetricKey?
    @State private var text = ""
    @State private var picking = false
    @State private var busy = false
    @State private var file: URL?
    @State private var saved: URL?
    func context(_ uid: Int, _ id: String) -> Data { Data("Pico1|\(room.id)|\(uid)|\(id)".utf8) }
    func decrypt(_ m: Message, _ key: SymmetricKey) -> BodyData? {
      guard let raw = Data(base64Encoded: m.box ?? ""),
        let data = try? AES.GCM.open(
          AES.GCM.SealedBox(combined: raw), using: key,
          authenticating: context(m.from, m.file?.key ?? "-"))
      else { return nil }
      return try? JSONDecoder().decode(BodyData.self, from: data)
    }
    func send(_ key: SymmetricKey) {
      busy = true
      s.run {
        defer { busy = false }
        var d: [String: Any] = ["room": room.id]
        let uid = s.me.uid
        let fk = SymmetricKey(size: .bits256)
        if let file {
          let scoped = file.startAccessingSecurityScopedResource()
          defer { if scoped { file.stopAccessingSecurityScopedResource() } }
          guard (try file.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0) <= 8_388_580 else {
            throw Failure(errorDescription: "文件过大")
          }
          let encrypted = try AES.GCM.seal(
            Data(contentsOf: file), using: fk, authenticating: context(uid, "file"))
          guard let bytes = encrypted.combined else { return }
          d["file"] = try await s.upload(bytes, "sealed.bin").key
        }
        let data = try JSONEncoder().encode(
          BodyData(
            text: text, name: file?.lastPathComponent,
            fileKey: file == nil ? nil : fk.withUnsafeBytes { Data($0).base64EncodedString() }))
        let encrypted = try AES.GCM.seal(
          data, using: key, authenticating: context(uid, d["file"] as? String ?? "-"))
        guard let box = encrypted.combined else { return }
        d["box"] = box.base64EncodedString()
        _ = try await s.call("send", d)
        file = nil
        text = ""
        try await s.refresh()
      }
    }
    func download(_ m: Message, _ media: Media, _ name: String, _ key: SymmetricKey) {
      s.run {
        let d = try await s.json("download", ["room": room.id, "key": media.key])
        guard let raw = Data(base64Encoded: d["data"] as? String ?? "") else { return }
        let bytes = try AES.GCM.open(
          AES.GCM.SealedBox(combined: raw), using: key, authenticating: context(m.from, "file"))
        let dir = URL.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let url = dir.appendingPathComponent((name as NSString).lastPathComponent)
        guard url.standardizedFileURL.deletingLastPathComponent().path == dir.path else { return }
        try bytes.write(to: url, options: .completeFileProtection)
        cleanup()
        saved = url
      }
    }
    func cleanup() {
      if let saved { try? FileManager.default.removeItem(at: saved.deletingLastPathComponent()) }
      saved = nil
    }
    var body: some View {
      if let key {
        VStack {
          List {
            if s.hasMore { Button("更早消息") { s.run { try await s.older() } } }
            ForEach(s.rows.filter { $0.box != nil }) { m in
              VStack(alignment: .leading) {
                Text(s.label(s.user(m.from))).font(.caption).foregroundStyle(.secondary)
                if let body = decrypt(m, key) {
                  Text(body.text)
                  if let media = m.file, let name = body.name {
                    if let raw = Data(base64Encoded: body.fileKey ?? ""), raw.count == 32 {
                      Button(name) { download(m, media, name, SymmetricKey(data: raw)) }
                    }
                  }
                } else {
                  Text("密钥不匹配")
                }
              }
            }
          }
          if let saved {
            ShareLink(item: saved) { Label("保存解密文件", systemImage: "square.and.arrow.down") }
          }
          if let file { Button("移除 " + file.lastPathComponent) { self.file = nil } }
          HStack {
            Button("文件", systemImage: "paperclip") { picking = true }.labelStyle(.iconOnly)
            TextField("密聊 · 不共享草稿", text: $text, axis: .vertical).autocorrectionDisabled()
              .textFieldStyle(.roundedBorder)
              .lineLimit(1...5)
            Button("加密发送", systemImage: "paperplane.fill") { send(key) }.labelStyle(.iconOnly)
              .disabled((text.isEmpty && file == nil) || text.utf16.count > 4000)
          }.disabled(busy).padding()
        }.fileImporter(isPresented: $picking, allowedContentTypes: [.data]) { result in
          file = try? result.get()
        }.onDisappear { cleanup() }
      } else {
        Form {
          Text("通过其他可信渠道交换并保管密钥。关闭后需要重新输入。仅加密此窗口发送的文字和文件。")
          TextField("粘贴 32 字节密钥（Base64）", text: $code).textInputAutocapitalization(.never)
            .autocorrectionDisabled()
          Button("生成密钥") {
            code = SymmetricKey(size: .bits256).withUnsafeBytes { Data($0).base64EncodedString() }
          }
          Button("复制密钥") {
            UIPasteboard.general.setItems(
              [["public.utf8-plain-text": code]],
              options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(90)])
          }.disabled(code.isEmpty)
          Button("进入密聊") {
            guard
              let data = Data(base64Encoded: code.trimmingCharacters(in: .whitespacesAndNewlines)),
              data.count == 32
            else {
              s.error = "密钥无效"
              return
            }
            key = SymmetricKey(data: data)
            code = ""
          }
        }
      }
    }
  }
  @MainActor
  private final class PointLocator: NSObject, ObservableObject,
    @preconcurrency CLLocationManagerDelegate
  {
    private let manager = CLLocationManager()
    @Published var point: CLLocationCoordinate2D?
    @Published var fixID = UUID()
    @Published var error = ""
    @Published var locating = false
    func locate() {
      error = ""
      locating = true
      manager.delegate = self
      manager.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
      if manager.authorizationStatus == .notDetermined {
        manager.requestWhenInUseAuthorization()
      } else {
        request()
      }
    }
    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
      if locating && manager.authorizationStatus != .notDetermined { request() }
    }
    func request() {
      switch manager.authorizationStatus {
      case .authorizedAlways, .authorizedWhenInUse: manager.requestLocation()
      default: failed()
      }
    }
    func failed() {
      locating = false
      error = "无法定位，请在地图上选点"
    }
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
      if locating { failed() }
    }
    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
      guard locating, let position = locations.last else { return }
      locating = false
      point = position.coordinate
      fixID = UUID()
    }
  }
  private struct WeatherPanel: View {
    let title: String, value: String, forecast: Bool
    var body: some View {
      let fields = forecast ? value.components(separatedBy: " · ") : [value]
      VStack(alignment: .leading, spacing: 6) {
        Text(title).font(.headline)
        Text(fields.first ?? "")
        if fields.count > 1 { Text(fields[1]).font(.largeTitle.weight(.medium)) }
        if fields.count > 2 { Text(fields.dropFirst(2).joined(separator: " · ")).font(.caption) }
        if forecast, let url = URL(string: "https://open-meteo.com/") {
          Link("Open-Meteo ↗", destination: url).font(.caption2).tint(.white).buttonStyle(
            .borderless)
        }
      }.frame(maxWidth: .infinity, alignment: .leading).padding().foregroundStyle(.white)
        .background(
          LinearGradient(
            colors: [Color(pico: "#21508b"), Color(pico: "#247589")], startPoint: .topLeading,
            endPoint: .bottomTrailing), in: RoundedRectangle(cornerRadius: 16))
    }
  }
  private struct PlaceComposer: View {
    @Environment(Session.self) var s
    let weather: Bool
    let post: (String, [String: Any]) -> Void
    @StateObject private var locator = PointLocator()
    @State private var camera: MapCameraPosition = .region(
      MKCoordinateRegion(
        center: .init(latitude: 35, longitude: 105),
        span: .init(latitudeDelta: 32, longitudeDelta: 46)))
    @State private var name = ""
    @State private var value = ""
    @State private var manual = ""
    @State private var failed = false
    @State private var query = UUID()
    var title: String {
      let text = name.trimmingCharacters(in: .whitespacesAndNewlines)
      return text.isEmpty ? (weather ? "当地天气" : "位置") : text
    }
    func refresh() {
      value = ""
      manual = ""
      failed = false
      query = UUID()
    }
    var body: some View {
      MapReader { proxy in
        Map(position: $camera, interactionModes: [.pan, .zoom]) {
          if let point = locator.point { Marker(title, coordinate: point).tint(.teal) }
        }.onTapGesture { location in
          if let point = proxy.convert(location, from: .local) {
            locator.locating = false
            locator.error = ""
            locator.point = point
            refresh()
          }
        }
      }.frame(height: 240).clipShape(RoundedRectangle(cornerRadius: 14))
      Button {
        locator.locate()
      } label: {
        Label(locator.locating ? "定位中…" : "当前位置", systemImage: "location.fill")
      }.disabled(locator.locating)
        .onChange(of: locator.fixID) { _, _ in
          refresh()
          if let p = locator.point {
            camera = .region(
              MKCoordinateRegion(center: p, latitudinalMeters: 1400, longitudinalMeters: 1400))
          }
        }
      if !locator.error.isEmpty { Text(locator.error).foregroundStyle(.secondary) }
      if locator.point == nil { Text("轻点地图选点").font(.caption).foregroundStyle(.secondary) }
      TextField("地点名称（选填）", text: $name)
      if let point = locator.point {
        if weather {
          if failed {
            TextField("手动填写天气", text: $manual)
            Button("重新获取天气") { refresh() }
          } else if value.isEmpty {
            ProgressView("获取天气中…")
          } else {
            WeatherPanel(title: title, value: value, forecast: true)
          }
        }
        Button("发送") {
          if weather {
            post(
              "weather", ["title": title, "value": failed ? manual : value, "forecast": !failed])
          } else {
            post("location", ["title": title, "lat": point.latitude, "lon": point.longitude])
          }
        }.disabled(
          locator.locating
            || (weather && value.isEmpty
              && manual.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        )
        .task(id: query) {
          guard weather else { return }
          do {
            try await Task.sleep(for: .milliseconds(350))
            let data = try await s.json(
              "weather",
              [
                "lat": (point.latitude * 100).rounded() / 100,
                "lon": (point.longitude * 100).rounded() / 100,
              ])
            try Task.checkCancellation()
            value = data["value"] as? String ?? ""
            failed = value.isEmpty
          } catch { if !Task.isCancelled { failed = true } }
        }
      }
    }
  }

#endif
