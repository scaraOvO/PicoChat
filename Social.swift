#if os(iOS)
  import SwiftUI
  import PhotosUI
  import AVFoundation
  import CoreImage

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
    @State private var lat = ""
    @State private var lon = ""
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
        default:
          TextField(title == "倒计时" ? "事件名称" : "地点", text: $name)
          if title == "倒计时" {
            DatePicker("目标时间", selection: $end, in: Date()...)
          } else if title == "天气" {
            TextField("此刻天气，如 晴 · 24°C", text: $value)
          } else {
            TextField("纬度", text: $lat).keyboardType(.numbersAndPunctuation)
            TextField("经度", text: $lon).keyboardType(.numbersAndPunctuation)
          }
          Button("发送") {
            if title == "倒计时" {
              post("timer", ["title": name, "end": Int(end.timeIntervalSince1970 * 1000)])
            } else if title == "天气" {
              post("weather", ["title": name, "value": value])
            } else if let x = Double(lat), let y = Double(lon) {
              post("location", ["title": name, "lat": x, "lon": y])
            }
          }.disabled(
            name.isEmpty || (title == "位置" && (Double(lat) == nil || Double(lon) == nil))
              || (title == "天气" && value.isEmpty))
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
          Label(w.title ?? "", systemImage: "cloud.sun")
          Text(w.value ?? "").font(.headline)
        case "location":
          if let x = w.lat, let y = w.lon,
            let url = URL(string: "https://maps.apple.com/?ll=\(x),\(y)")
          {
            Link(destination: url) { Label(w.title ?? "位置", systemImage: "mappin.and.ellipse") }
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
