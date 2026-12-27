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
          let data = try await item.pickedMedia().jpeg(maxPixel: 2048)
          guard let image = CIImage(data: data),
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
    private var myCard: some View {
      ScrollView {
        VStack(spacing: 20) {
          VStack(spacing: 12) {
            Avatar(p: s.me, size: 88)
            HStack(spacing: 4) {
              Text(s.me.nick).font(.title2.bold())
              BadgeStrip(person: s.me, size: 21)
            }
            Text("@" + s.me.name + " · " + String(s.me.uid)).font(.subheadline).foregroundStyle(
              .secondary
            ).textSelection(.enabled)
            if !s.me.bio.isEmpty { Text(s.me.bio).font(.callout).multilineTextAlignment(.center) }
            MoodLine(person: s.me)
            if let qr {
              Image(uiImage: qr).resizable().interpolation(.none).scaledToFit()
                .padding(24).background(
                  .white, in: RoundedRectangle(cornerRadius: 24, style: .continuous)
                )
                .overlay(RoundedRectangle(cornerRadius: 24).stroke(.secondary.opacity(0.12)))
                .frame(maxWidth: 246).padding(.top, 8).accessibilityLabel("我的好友二维码")
            }
          }.frame(maxWidth: .infinity).padding(.horizontal, 22).padding(.vertical, 28)
            .background(
              Color(uiColor: .secondarySystemGroupedBackground),
              in: RoundedRectangle(cornerRadius: 32, style: .continuous))
          if let url = URL(string: s.base + "/?friend=" + String(s.me.uid)) {
            ShareLink(item: url) {
              Label("分享好友链接", systemImage: "square.and.arrow.up").frame(minHeight: 32)
            }.buttonStyle(.bordered).buttonBorderShape(.capsule)
          }
        }.padding(20).frame(maxWidth: 440).frame(maxWidth: .infinity)
      }.scrollBounceBehavior(.basedOnSize).background(Color(uiColor: .systemGroupedBackground))
        .navigationTitle("我的名片").navigationBarTitleDisplayMode(.inline)
        .task(id: s.base + String(s.me.uid)) {
          let filter = CIFilter(name: "CIQRCodeGenerator")
          filter?.setValue(
            Data((s.base + "/?friend=" + String(s.me.uid)).utf8), forKey: "inputMessage")
          filter?.setValue("H", forKey: "inputCorrectionLevel")
          if let output = filter?.outputImage?.transformed(
            by: CGAffineTransform(scaleX: 16, y: 16)),
            let image = CIContext().createCGImage(output, from: output.extent)
          {
            qr = UIImage(cgImage: image)
          }
        }
    }
    @State private var sent = false
    var room: Room? { s.rooms.first { $0.owner == nil && $0.members.contains(p.uid) } }
    var body: some View {
      if p.uid == s.me.uid { myCard } else { friendPage }
    }
    private var friendPage: some View {
      List {
        VStack(spacing: 10) {
          Avatar(p: p, size: 80)
          HStack {
            Text(p.nick).font(.title2.bold())
            BadgeStrip(person: p, size: 24)
          }
          Text("@" + p.name + " · " + String(p.uid)).foregroundStyle(.secondary)
          Text(p.bio)
          MoodLine(person: s.user(p.uid))
        }.frame(maxWidth: .infinity).padding().listRowBackground(Color.clear)
        if let room {
          PairSpace(room: room, peer: p)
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
          if let room {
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
    @State private var contactSearch = ""
    @State private var selectedContact: Person?
    private var tasks: [String] {
      value.components(separatedBy: .newlines).map { $0.trimmingCharacters(in: .whitespaces) }
        .filter { !$0.isEmpty }
    }
    private var validTasks: Bool {
      (1...30).contains(tasks.count) && tasks.allSatisfy { $0.utf16.count <= 120 }
    }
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
      if title == "天气" || title == "位置" {
        PlaceComposer(weather: title == "天气", post: post)
      } else {
        widgetForm
      }
    }
    private var widgetForm: some View {
      Form {
        switch title {
        case "好友名片":
          TextField("搜索好友", text: $contactSearch).textInputAutocapitalization(.never)
            .autocorrectionDisabled()
          let results = ([s.me] + s.friends).filter { p in
            contactSearch.isEmpty
              || [s.label(p), p.nick, p.name, String(p.uid)].joined(separator: " ")
                .localizedCaseInsensitiveContains(contactSearch)
          }
          if results.isEmpty { Text("没有匹配的好友").foregroundStyle(.secondary) }
          ForEach(results) { p in
            Button {
              selectedContact = p
            } label: {
              HStack {
                PersonRow(p: p)
                Image(systemName: "paperplane").foregroundStyle(.tint)
              }
            }.buttonStyle(.plain)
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
        case "实时共写": TextField("一起写点什么…", text: $value, axis: .vertical).lineLimit(4...12)
        case "共享待办":
          Section {
            TextField("每行一项", text: $value, axis: .vertical).lineLimit(4...10).textFieldStyle(
              .plain)
          } header: {
            Label("待办事项", systemImage: "checklist")
          } footer: {
            HStack {
              Text(tasks.contains { $0.utf16.count > 120 } ? "每项最多 120 字" : "")
              Spacer()
              Text("\(tasks.count) / 30").monospacedDigit()
            }.foregroundStyle(validTasks || tasks.isEmpty ? Color.secondary : Color.red)
          }
        default:
          Section {
            TextField("事件名称", text: $name).textFieldStyle(.plain)
            DatePicker("目标时间", selection: $end, in: Date()...)
          } footer: {
            HStack {
              ForEach([15, 30, 60, 1440], id: \.self) { min in
                Button(min == 1440 ? "明天" : min == 60 ? "1 小时" : "\(min) 分钟") {
                  end = Date().addingTimeInterval(Double(min * 60))
                }.buttonStyle(.bordered)
              }
            }.padding(.top, 8)
          }
        }
        if busy { ProgressView() }
      }.scrollContentBackground(.hidden).scrollDismissesKeyboard(.interactively)
        .toolbar {
          ToolbarItem(placement: .confirmationAction) {
            if title == "实时共写" || title == "共享待办" {
              Button("发送", systemImage: "paperplane.fill") {
                if title == "实时共写" {
                  post("note", ["value": value])
                } else {
                  post("todo", ["items": tasks])
                }
              }.disabled(
                title == "共享待办" && !validTasks)

            } else if title == "倒计时" {
              Button("发送", systemImage: "paperplane.fill") {
                post("timer", ["title": name, "end": Int(end.timeIntervalSince1970 * 1000)])
              }.disabled(
                name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                  || name.utf16.count > 80 || end <= Date())

            }
          }
        }
        .confirmationDialog(
          "发送好友名片",
          isPresented: Binding(
            get: { selectedContact != nil }, set: { if !$0 { selectedContact = nil } }),
          presenting: selectedContact
        ) { p in
          Button("发送「" + p.nick + "」的名片") { post("contact", ["uid": p.uid]) }
          Button("取消", role: .cancel) {}
        }
        .disabled(busy).onAppear { alive = true }.onDisappear {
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
            SharedContactCard(w: w)
          }
          .buttonStyle(.plain).sheet(item: $contact) { p in
            NavigationStack { SocialHome(p: p) }.presentationDetents([.medium, .large])
          }
        case "note": Text(w.value ?? "历史笔记")
        case "todo", "timer": FocusCard(w: w, update: update)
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
  private struct FocusCard: View {
    let w: ChatWidget
    let update: ([String: Any]) -> Void
    @Environment(\.picoTint) private var accent
    @Environment(\.accessibilityReduceMotion) private var reduced
    var body: some View {
      VStack(alignment: .leading, spacing: 12) {
        if w.kind == "todo" {
          let items = w.items ?? []
          let count = w.done?.count ?? 0
          HStack {
            Label("共享待办", systemImage: "checklist").font(.subheadline.bold())
            Spacer()
            Text("\(count) / \(items.count)").font(.caption.monospacedDigit()).foregroundStyle(
              .secondary)
          }
          ProgressView(value: Double(count), total: Double(max(items.count, 1))).tint(accent)
            .animation(reduced ? nil : .easeOut(duration: 0.2), value: count)
          VStack(spacing: 0) {
            ForEach(items.indices, id: \.self) { index in
              let done = w.done?.contains(index) == true
              Button {
                PicoFeedback.tap()
                update(["index": index, "done": !done])
              } label: {
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                  Image(systemName: done ? "checkmark.circle.fill" : "circle").foregroundStyle(
                    done ? accent : Color.secondary
                  ).contentTransition(.symbolEffect(.replace))
                  Text(items[index]).strikethrough(done).foregroundStyle(
                    done ? Color.secondary : Color.primary
                  ).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                }.frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(
                  Rectangle())
              }.buttonStyle(.plain).accessibilityValue(done ? "已完成" : "未完成")
            }
          }
        } else if let end = w.end {
          let date = Date(timeIntervalSince1970: end / 1000)
          Label("倒计时", systemImage: "timer").font(.subheadline.bold()).foregroundStyle(.secondary)
          Text(w.title ?? "").font(.headline).fixedSize(horizontal: false, vertical: true)
          TimelineView(.periodic(from: .now, by: 1)) { context in
            let seconds = max(0, Int(ceil(date.timeIntervalSince(context.date))))
            let days = seconds / 86400
            let clock = String(
              format: "%02d:%02d:%02d", seconds / 3600 % 24, seconds / 60 % 60, seconds % 60)
            Text(seconds == 0 ? "已到时间" : (days > 0 ? "\(days) 天 " : "") + clock)
              .font(.system(.title2, design: .rounded, weight: .bold).monospacedDigit()).lineLimit(
                1
              ).minimumScaleFactor(0.62)
              .contentTransition(.numericText(countsDown: true)).animation(
                reduced ? nil : .easeOut(duration: 0.2), value: seconds)
          }
          Text(date, format: .dateTime.year().month().day().hour().minute()).font(.caption)
            .foregroundStyle(.secondary)
        }
      }.frame(maxWidth: .infinity, alignment: .leading).padding(16)
        .background(
          Color(uiColor: .secondarySystemGroupedBackground).opacity(0.96),
          in: RoundedRectangle(cornerRadius: 22, style: .continuous)
        )
        .overlay(RoundedRectangle(cornerRadius: 22).stroke(.secondary.opacity(0.16)))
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
    @State private var search = ""
    @State private var results: [MKMapItem] = []
    @State private var searchMessage = ""
    @State private var searching = false
    @FocusState private var focused: Bool
    @State private var name = ""
    @State private var editingName = false
    @State private var resolving = false
    @State private var value = ""
    @State private var manual = ""
    @State private var failed = false
    @State private var query = UUID()
    @State private var retry = UUID()
    private var title: String {
      let text = name.trimmingCharacters(in: .whitespacesAndNewlines)
      return text.isEmpty ? (weather ? "当地天气" : "位置") : text
    }
    private var keyword: String { search.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var canSend: Bool {
      locator.point != nil && !locator.locating && !resolving && keyword.isEmpty
        && (!weather || !value.isEmpty
          || !manual.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
    }
    private func sendPoint() {
      guard canSend, let p = locator.point else { return }
      if weather {
        post("weather", ["title": title, "value": failed ? manual : value, "forecast": !failed])
      } else {
        post("location", ["title": title, "lat": p.latitude, "lon": p.longitude])
      }
    }
    private func areaName(_ place: CLPlacemark) -> String {
      let city = place.locality ?? place.administrativeArea ?? ""
      let candidates = [place.subLocality, place.subAdministrativeArea, place.locality].compactMap {
        $0
      }.filter { !$0.isEmpty && $0 != city }
      let district =
        candidates.first { district in ["区", "县", "旗", "市"].contains { district.hasSuffix($0) } }
        ?? candidates.first(where: {
          !$0.hasSuffix("街道") && !$0.hasSuffix("镇") && !$0.hasSuffix("乡")
        }) ?? ""
      return [city, district].filter { !$0.isEmpty }.joined(separator: " · ")
    }
    private func select(
      _ point: CLLocationCoordinate2D, item: MKMapItem? = nil, recenter: Bool = true
    ) {
      focused = false
      search = ""
      results = []
      locator.locating = false
      locator.error = ""
      locator.point = point
      let area = item.map { areaName($0.placemark) } ?? ""
      name = weather ? area : (item?.name ?? area)
      editingName = false
      value = ""
      failed = false
      manual = ""
      resolving = name.isEmpty || (weather && !area.contains(" · "))
      query = UUID()
      if recenter {
        camera = .region(
          MKCoordinateRegion(
            center: point, latitudinalMeters: weather ? 18000 : 1400,
            longitudinalMeters: weather ? 18000 : 1400))
      }
    }
    private func resolveName() async {
      guard resolving, let point = locator.point else { return }
      let id = query
      defer { if id == query && !Task.isCancelled { resolving = false } }
      let geocoder = CLGeocoder()
      do {
        try await Task.sleep(for: .milliseconds(240))
        let location = CLLocation(latitude: point.latitude, longitude: point.longitude)
        let places = try await geocoder.reverseGeocodeLocation(
          location, preferredLocale: Locale(identifier: "zh_CN"))
        guard !Task.isCancelled, id == query, !editingName, let place = places.first else { return }
        let area = areaName(place)
        let suggestion = weather ? area : (place.name ?? area)
        if !suggestion.isEmpty { name = suggestion }
      } catch {}
    }
    private func fetchWeather() async {
      guard weather, let p = locator.point else { return }
      do {
        try await Task.sleep(for: .milliseconds(350))
        let data = try await s.json(
          "weather",
          ["lat": (p.latitude * 100).rounded() / 100, "lon": (p.longitude * 100).rounded() / 100])
        try Task.checkCancellation()
        value = data["value"] as? String ?? ""
        failed = value.isEmpty
      } catch { if !Task.isCancelled { failed = true } }
    }
    private func findPlaces() async {
      results = []
      searchMessage = ""
      let term = keyword
      searching = !term.isEmpty
      guard !term.isEmpty else { return }
      defer { if !Task.isCancelled && keyword == term { searching = false } }
      do {
        try await Task.sleep(for: .milliseconds(350))
        let request = MKLocalSearch.Request()
        request.naturalLanguageQuery = term
        request.resultTypes = [.address, .pointOfInterest]
        let response = try await MKLocalSearch(request: request).start()
        guard !Task.isCancelled, keyword == term else { return }
        results = Array(response.mapItems.prefix(12))
        if results.isEmpty { searchMessage = "没有找到地点" }
      } catch {
        if !Task.isCancelled && keyword == term { searchMessage = "未找到地点，请换个关键词或在地图选点" }
      }
    }
    private var searchBar: some View {
      HStack(spacing: 10) {
        HStack(spacing: 8) {
          Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
          TextField(weather ? "搜索城市、区县" : "搜索地点或地址", text: $search)
            .focused($focused).textFieldStyle(.plain).submitLabel(.search)
            .autocorrectionDisabled().onSubmit { focused = false }
          if searching {
            ProgressView().controlSize(.small)
          } else if !search.isEmpty {
            Button {
              search = ""
              focused = false
            } label: {
              Image(systemName: "xmark.circle.fill").foregroundStyle(.secondary)
            }.accessibilityLabel("清空搜索")
          }
        }.padding(.horizontal, 14).frame(height: 46).modifier(GlassBar())
        Button {
          focused = false
          search = ""
          locator.locate()
        } label: {
          Group {
            if locator.locating {
              ProgressView()
            } else {
              Image(systemName: "location.fill").font(.headline)
            }
          }.frame(width: 46, height: 46).modifier(GlassBar())
        }.buttonStyle(.plain).foregroundStyle(.tint).accessibilityLabel("当前位置").disabled(
          locator.locating)
      }
    }
    private var matches: some View {
      ScrollView {
        LazyVStack(spacing: 0) {
          if !searchMessage.isEmpty {
            Text(searchMessage).font(.callout).foregroundStyle(.secondary).padding()
          }
          ForEach(results.indices, id: \.self) { i in
            let item = results[i]
            Button {
              select(item.placemark.coordinate, item: item)
            } label: {
              HStack {
                Image(systemName: "mappin.circle.fill").foregroundStyle(.teal).font(.title2)
                VStack(alignment: .leading, spacing: 3) {
                  Text(item.name ?? areaName(item.placemark)).lineLimit(1)
                  Text(item.placemark.title ?? "").font(.caption).foregroundStyle(.secondary)
                    .lineLimit(1)
                }
                Spacer()
                Image(systemName: "arrow.up.left").font(.caption).foregroundStyle(.secondary)
              }.padding(12).contentShape(Rectangle())
            }.buttonStyle(.plain)
            if i + 1 < results.count { Divider().padding(.leading, 48) }
          }
        }
      }.scrollDismissesKeyboard(.immediately).background(
        .regularMaterial, in: RoundedRectangle(cornerRadius: 20)
      ).clipShape(RoundedRectangle(cornerRadius: 20))
    }
    private var selectionPanel: some View {
      VStack(alignment: .leading, spacing: 8) {
        if !locator.error.isEmpty { Text(locator.error).font(.caption) }
        if locator.point != nil {
          HStack {
            Image(systemName: weather ? "building.2" : "mappin.and.ellipse").foregroundStyle(.tint)
            TextField(
              resolving ? "正在识别地点…" : weather ? "城市、区县" : "地点名称",
              text: Binding(
                get: { name },
                set: {
                  editingName = true
                  resolving = false
                  name = String($0.prefix(80))
                })
            ).textFieldStyle(.plain).font(.headline)
            if resolving { ProgressView().controlSize(.small) }
          }
          if weather {
            if failed {
              HStack {
                TextField("手动填写天气", text: $manual).textFieldStyle(.plain)
                Button("重试") {
                  failed = false
                  manual = ""
                  retry = UUID()
                }
              }
            } else if value.isEmpty {
              ProgressView("获取天气中…").font(.caption)
            } else {
              Text(value).font(.subheadline.weight(.medium)).fixedSize(
                horizontal: false, vertical: true)
              if let url = URL(string: "https://open-meteo.com/") {
                Link("Open-Meteo ↗", destination: url).font(.caption2)
              }
            }
          }
        }
      }.padding(14).frame(maxWidth: .infinity, alignment: .leading).background(
        .regularMaterial, in: RoundedRectangle(cornerRadius: 20))
    }
    var body: some View {
      MapReader { proxy in
        Map(position: $camera, interactionModes: [.pan, .zoom]) {
          if let p = locator.point { Marker(title, coordinate: p).tint(.teal) }
        }.onTapGesture { position in
          if let p = proxy.convert(position, from: .local) {
            select(p, recenter: false)
          }
        }
      }.frame(maxWidth: .infinity, maxHeight: .infinity)
        .overlay {
          VStack(spacing: 8) {
            searchBar
            if !keyword.isEmpty && (!results.isEmpty || !searchMessage.isEmpty) {
              matches
            } else {
              Spacer(minLength: 0)
              if keyword.isEmpty && (locator.point != nil || !locator.error.isEmpty) {
                selectionPanel.padding(.bottom, 24)
              }
            }
          }.padding(.horizontal, 12).padding(.top, 8)
        }
        .toolbar {
          ToolbarItem(placement: .confirmationAction) {
            Button("发送", systemImage: "paperplane.fill", action: sendPoint).disabled(!canSend)
          }
        }
        .onChange(of: locator.fixID) { _, _ in if let p = locator.point { select(p) } }
        .task(id: keyword) { await findPlaces() }
        .task(id: query) { await resolveName() }
        .task(id: [query, retry]) { await fetchWeather() }
    }
  }

#endif

#if os(iOS)
  struct WidgetTray: View {
    let send: ([String: Any]) -> Void
    private let tools: [(String, String, Color)] = [
      ("位置", "map.fill", .green), ("天气", "cloud.sun.fill", .blue), ("倒计时", "timer", .orange),
      ("共享待办", "checklist", .indigo),
    ]
    var body: some View {
      ScrollView {
        LazyVGrid(
          columns: Array(repeating: GridItem(.flexible(), spacing: 12), count: 2), spacing: 12
        ) {
          ForEach(tools.indices, id: \.self) { i in
            let item = tools[i]
            NavigationLink {
              CreateWidget(title: item.0, send: send).navigationTitle(item.0)
                .navigationBarTitleDisplayMode(.inline)
            } label: {
              VStack(spacing: 10) {
                Image(systemName: item.1).font(.title2).foregroundStyle(item.2).frame(
                  width: 46, height: 46
                ).background(item.2.opacity(0.13), in: Circle())
                Text(item.0).font(.subheadline.weight(.medium)).foregroundStyle(.primary)
              }.frame(maxWidth: .infinity, minHeight: 100).background(
                .thinMaterial, in: RoundedRectangle(cornerRadius: 22))
            }.buttonStyle(.plain)
          }
        }.padding()
      }
    }
  }
  private struct SharedContactCard: View {
    @Environment(Session.self) var s
    let w: ChatWidget
    var body: some View {
      let id = w.uid ?? 0
      let p =
        id == s.me.uid
        ? s.me : s.snapshot?.people.first { $0.uid == id } ?? Person(uid: id, nick: w.title ?? "好友")
      VStack(alignment: .leading, spacing: 12) {
        HStack(spacing: 12) {
          Avatar(p: p, size: 52)
          VStack(alignment: .leading, spacing: 4) {
            Text(p.nick).font(.headline).lineLimit(1)
            Text(p.name.isEmpty ? "UID " + String(id) : "@" + p.name).font(.subheadline)
              .foregroundStyle(.secondary).lineLimit(1)
          }
          Spacer(minLength: 0)
        }
        if !p.bio.isEmpty { Text(p.bio).font(.caption).foregroundStyle(.secondary).lineLimit(2) }
        Divider()
        HStack {
          Label("好友名片", systemImage: "person.crop.rectangle").foregroundStyle(.tint)
          Spacer()
          Image(systemName: "chevron.right").foregroundStyle(.secondary)
        }.font(.caption.weight(.medium))
      }.padding(14).frame(maxWidth: 260, alignment: .leading).background(
        LinearGradient(
          colors: [Color.teal.opacity(0.16), .clear], startPoint: .topLeading,
          endPoint: .bottomTrailing)
      ).background(.regularMaterial, in: RoundedRectangle(cornerRadius: 21)).clipShape(
        RoundedRectangle(cornerRadius: 21)
      ).contentShape(Rectangle())
    }
  }
#endif

#if os(iOS)
  struct MoodLine: View {
    let person: Person
    var body: some View {
      if let mood = person.mood, let until = person.moodUntil {
        TimelineView(.periodic(from: .now, by: 15)) { ctx in
          if until > ctx.date.timeIntervalSince1970 * 1000 {
            Text(mood).font(.caption).lineLimit(1).foregroundStyle(.secondary)
          }
        }
      }
    }
  }
  struct MoodEditor: View {
    @Environment(Session.self) var s
    @Environment(\.dismiss) var dismiss
    @State var text = ""
    @State var duration = 60
    func save(_ v: String) {
      s.run {
        try await s.modify("mood", ["text": v, "minutes": duration])
        dismiss()
      }
    }
    var body: some View {
      Form {
        TextField("自定义状态", text: $text)
        ForEach(["🎧 听歌", "💻 工作", "🌙 休息", "📚 学习"], id: \.self) { v in Button(v) { text = v } }
        Picker("持续时间", selection: $duration) {
          Text("30 分钟").tag(30)
          Text("1 小时").tag(60)
          Text("4 小时").tag(240)
          Text("24 小时").tag(1440)
        }
        Button("保存") { save(text) }.disabled(text.isEmpty || text.utf16.count > 48)
        Button("清除状态", role: .destructive) { save("") }
      }.navigationTitle("临时状态").onAppear {
        if (s.me.moodUntil ?? 0) > Date().timeIntervalSince1970 * 1000 { text = s.me.mood ?? "" }
      }
    }
  }
  struct PairSpace: View {
    @Environment(Session.self) var s
    let room: Room, peer: Person
    @State var text = ""
    var body: some View {
      let notes = s.rooms.first { $0.id == room.id }?.memories ?? [:]
      Section("好友专属空间") {
        Text(notes[String(peer.uid)] ?? "对方还没有留言").foregroundStyle(.secondary)
        TextField("给对方留句话", text: $text, axis: .vertical)
        Button(text.isEmpty ? "移除留言" : "保存留言") {
          s.run { try await s.modify("space", ["room": room.id, "text": text]) }
        }.disabled(text.utf16.count > 180 || text == (notes[String(s.me.uid)] ?? ""))
      }.onAppear { text = notes[String(s.me.uid)] ?? "" }
    }
  }
  struct GalleryView: View {
    @Environment(Session.self) var s
    @Environment(\.dismiss) var dismiss
    let first: Media, room: String, url: URL?
    @State var index = 0
    @State var photos = [Media]()
    var body: some View {
      ZStack {
        Color.black.ignoresSafeArea()
        TabView(selection: $index) {
          ForEach(photos.indices, id: \.self) { i in
            PhotoZoom(file: photos[i], room: room, local: photos[i].key == first.key ? url : nil)
              .tag(i)
          }
        }.tabViewStyle(.page(indexDisplayMode: .never))
        VStack {
          HStack {
            Button {
              dismiss()
            } label: {
              Image(systemName: "xmark.circle.fill").font(.title)
            }
            Spacer()
            Text("\(index+1) / \(photos.count)").monospacedDigit()
          }.padding()
          Spacer()
        }.foregroundStyle(.white)
      }.onAppear {
        photos = s.rows.compactMap { $0.room == room ? $0.file : nil }.filter {
          $0.mime.hasPrefix("image/")
        }
        if let i = photos.firstIndex(where: { $0.key == first.key }) {
          index = i
        } else {
          photos = [first]
        }
      }
    }
  }
  private struct PhotoZoom: View {
    @Environment(Session.self) var s
    @Environment(\.dismiss) var dismiss
    let file: Media, room: String, local: URL?
    @State var image: UIImage?
    @State var failed = false
    @State var scale: CGFloat = 1
    @State var start: CGFloat = 1
    @State var offset = CGSize.zero
    @State var prior = CGSize.zero
    var body: some View {
      ZStack {
        if let image {
          Image(uiImage: image).resizable().scaledToFit().scaleEffect(scale).offset(offset)
            .onTapGesture(count: 2) {
              withAnimation {
                scale = scale > 1 ? 1 : 2.5
                start = scale
                offset = .zero
                prior = .zero
              }
            }
            .gesture(
              MagnificationGesture().onChanged { scale = max(1, min(6, start * $0)) }.onEnded { _ in
                start = scale
                if scale == 1 {
                  offset = .zero
                  prior = .zero
                }
              }
            )
            .simultaneousGesture(
              DragGesture().onChanged { v in
                if scale > 1 {
                  offset = CGSize(
                    width: prior.width + v.translation.width,
                    height: prior.height + v.translation.height)
                }
              }.onEnded { v in
                prior = offset
                if scale == 1 && v.translation.height > 110
                  && v.translation.height > abs(v.translation.width)
                {
                  dismiss()
                }
              })
        } else if failed {
          Text("图片不可用").foregroundStyle(.white)
        } else {
          ProgressView().tint(.white)
        }
      }.task(id: file.key) {
        if let local, let img = UIImage(contentsOfFile: local.path) {
          image = img
          return
        }
        do {
          let v = try await s.json("download", ["room": room, "key": file.key])
          if let raw = v["data"] as? String, let bytes = Data(base64Encoded: raw) {
            image = UIImage(data: bytes)
          }
          failed = image == nil
        } catch { failed = true }
      }
    }
  }
#endif
