import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

struct PendingMessage: Identifiable {
  let id = UUID()
  let body: [String: Any]
  init(body: [String: Any]) { self.body = body }
  var failed = false
}
struct Chat: View {
  @Environment(Session.self) var s
  @Environment(\.scenePhase) var phase
  let r: Room
  let settings: () -> Void
  @Binding var columns: NavigationSplitViewVisibility
  @State private var previousColumns = NavigationSplitViewVisibility.all
  @State private var expanded = false
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @State var caret = 0
  @State var draft = ""
  @State var privacy = false
  #if os(iOS)
    @State private var viewportHeight: CGFloat = 0
    @State private var atBottom = true
    @State private var newBelow = false
    @State private var pasted = false
    @State private var protectionNotice = false
    private var halfPanel: Bool {
      ["表情包", "聊天小组件", "实时共写", "语音", "一起听", "好友名片", "共享待办", "倒计时", "位置", "天气"].contains(sheet)
    }
  #endif
  @State var burn = false
  @State var quote: Message?
  @State var forwarded: Message?
  @State var mentions = [Int]()
  @State var file: Media?
  @State var photos = false
  @State var committing = false
  @State var photo: PhotosPickerItem?
  @State var sticker: PhotosPickerItem?
  @State var spoiler = false
  @State var picker = false
  @State var scheduled = false
  @State var due = Date().addingTimeInterval(3600)
  @State var sheet = ""
  @State var revealed = ""
  @State var query = ""
  @State var sender = 0
  @State var day = Date()
  @State var byDay = false
  @State var filtering = false
  @State var question = ""
  @State var choices = ""
  @State var pending = [PendingMessage]()
  @Namespace private var morph
  var muted: Bool { r.muted.contains(s.me.uid) || (r.silent == true && !r.can(s.me.uid)) }
  var writers: [Int] {
    s.writing.keys.filter { r.members.contains($0) && !r.muted.contains($0) }.sorted()
  }
  var filtered: [Message] {
    guard filtering else { return s.rows }
    return s.rows.filter { m in
      (query.isEmpty || m.text.localizedCaseInsensitiveContains(query))
        && (sender == 0 || m.from == sender)
        && (!byDay
          || Calendar.current.isDate(
            day, inSameDayAs: Date(timeIntervalSince1970: (m.time ?? 0) / 1000)))
    }
  }
  var body: some View {
    VStack(spacing: 0) {
      if !expanded {
        if filtering { searchPanel }
        if let text = r.announcement, !text.isEmpty {
          Label(text, systemImage: "megaphone").font(.caption).lineLimit(3).padding(6)
        }
        timeline.transition(.opacity.combined(with: .move(edge: .top)))
        #if os(iOS)
          if !filtering && !writers.isEmpty { typingPanel }
        #else
          if r.owner != nil && !writers.isEmpty {
            HStack {
              HStack(spacing: -7) {
                ForEach(writers.prefix(3), id: \.self) { uid in
                  Avatar(p: s.user(uid), size: 23).overlay(
                    Circle().stroke(.background, lineWidth: 1))
                }
              }
              Text("正在输入…").font(.caption2).foregroundStyle(.secondary)
              Spacer()
            }.padding(.horizontal)
          }
        #endif
      }
      composer
    }.background(Color(pico: r.pref?.background).opacity(0.35))
      .navigationTitle(s.title(r))
      #if os(iOS)
        .background {
          if r.pref?.background?.isEmpty != false {
            LinearGradient(
              colors: [Color.teal.opacity(0.055), Color(uiColor: .systemGroupedBackground)],
              startPoint: .topLeading, endPoint: .bottomTrailing
            ).ignoresSafeArea()
          }
        }
        .navigationBarTitleDisplayMode(.inline)
      #endif
      .animation(.easeInOut(duration: 0.22), value: privacy)
      .toolbar {
        ToolbarItem(placement: .principal) {
          HStack(spacing: 8) {
            if r.owner == nil {
              #if os(iOS)
                ProfileAvatar(person: s.peer(r), size: 28) { sendBody(["pat": s.peer(r).uid]) }
                  .rotationEffect(.degrees(s.shaken == nil ? 0 : 18)).animation(
                    .spring(duration: 0.25), value: s.shaken)
              #else
                Avatar(p: s.peer(r), size: 23).rotationEffect(.degrees(s.shaken == nil ? 0 : 18))
                  .animation(.spring(duration: 0.25, bounce: 0.7), value: s.shaken).onTapGesture(
                    count: 2
                  ) { sendBody(["pat": s.peer(r).uid]) }
              #endif
            }
            #if os(iOS)
              if r.owner != nil {
                Button(action: settings) { RoomPortrait(room: r, size: 32) }.accessibilityLabel(
                  "群详情")
              }
            #endif
            VStack(alignment: .leading, spacing: 1) {
              Text(s.title(r)).font(.headline).lineLimit(1)
              Text(r.owner == nil ? s.peer(r).status : String(r.members.count) + " 人").font(
                .caption
              )
              .foregroundStyle(.secondary)
            }
          }.padding(.horizontal, 6)
        }
        ToolbarItemGroup {
          if !expanded { Icon("magnifyingglass", "搜索") { withAnimation { filtering.toggle() } } }
          Icon("ellipsis.circle", "会话设置", settings)
        }
      }
      .sheet(
        isPresented: Binding(
          get: { !sheet.isEmpty },
          set: {
            if !$0 {
              sheet = ""
              revealed = ""
            }
          })
      ) {
        NavigationStack {
          panel.navigationTitle(sheet)
            #if os(iOS)
              .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar {
              ToolbarItem(placement: .cancellationAction) {
                Icon("xmark", "关闭") {
                  sheet = ""
                  revealed = ""
                }
              }
            }
        }
        #if os(iOS)
          .presentationDetents(halfPanel ? [.medium, .large] : [.large])
          .presentationDragIndicator(halfPanel ? .visible : .automatic)
          .presentationBackground(halfPanel ? Material.regular : Material.thick)
          .presentationCornerRadius(halfPanel ? 32 : nil)
        #endif
        .overlay(alignment: .bottom) { Feedback() }
        #if os(macOS)
          .frame(width: 440, height: 470)
        #endif
      }
      #if os(iOS)
        .alert("草稿仍受保护", isPresented: $protectionNotice) {
          Button("好", role: .cancel) {}
        } message: {
          Text("清空粘贴或敏感内容，或取消剧透、定时和阅后即焚后，可恢复实时输入。")
        }
      #endif
      .onChange(of: phase) { _, p in
        if p != .active && sheet == "阅后即焚" {
          revealed = ""
          sheet = ""
        }
      }
      .onChange(of: photos) { if !photos { s.typing("", in: r) } }
      .onChange(of: filtering) {
        if filtering {
          s.run { while s.hasMore && !s.loadingOlder && s.selected == r.id { try await s.older() } }
        }
      }
      .onChange(of: draft) { _, v in
        #if os(iOS)
          if v.isEmpty { pasted = false }
        #endif
        if committing && v.isEmpty {
          committing = false
          return
        }
        committing = false
        if r.owner == nil && sensitive(v) {
          protect()
          return
        }
        if !privacy || r.owner != nil { s.typing(v, in: r, position: caret == 0 ? nil : caret) }
      }
      .onDisappear {
        if expanded { toggleEditor() }
        s.typing("", in: r)
      }
      .fileImporter(isPresented: $picker, allowedContentTypes: [.data]) { result in
        s.run {
          let url = try result.get()
          let access = url.startAccessingSecurityScopedResource()
          defer { if access { url.stopAccessingSecurityScopedResource() } }
          let data = try Data(contentsOf: url, options: .mappedIfSafe)
          file = try await s.upload(data, url.lastPathComponent)
        }
      }
      .photosPicker(
        isPresented: $photos, selection: $photo, matching: .any(of: [.images, .videos]),
        preferredItemEncoding: .current
      )
      .onChange(of: photo) { _, item in
        s.run {
          defer { photo = nil }
          if let item, let bytes = try await item.loadTransferable(type: Data.self) {
            file = try await s.upload(
              bytes,
              "PicoChat." + (item.supportedContentTypes.first?.preferredFilenameExtension ?? "jpg"))
          }
        }
      }
      .onChange(of: sticker) { _, item in
        s.run {
          defer { sticker = nil }
          if let bytes = try await item?.loadTransferable(type: Data.self) {
            _ = try await s.upload(bytes, "sticker.png", sticker: true)
            try await s.refresh()
          }
        }
      }
      .sensoryFeedback(.impact, trigger: s.shaken) { _, v in v == s.me.uid }
  }
  var searchPanel: some View {
    VStack {
      TextField("搜索消息", text: $query)
      HStack {
        Picker("发送者", selection: $sender) {
          Text("全部").tag(0)
          ForEach(r.members, id: \.self) { uid in Text(s.member(uid, r)).tag(uid) }
        }.labelsHidden()
        Toggle("日期", isOn: $byDay).fixedSize()
        if byDay { DatePicker("", selection: $day, displayedComponents: .date).labelsHidden() }
      }
    }.padding(.horizontal)
  }
  var timeline: some View {
    ScrollViewReader { proxy in
      VStack(spacing: 0) {
        ForEach(s.rows.filter { $0.pinned == true }) { m in
          Button {
            filtering = false
            proxy.scrollTo(m.id, anchor: .center)
          } label: {
            Label(m.text, systemImage: "pin.fill").font(.caption).lineLimit(1)
          }
        }
        ScrollView {
          VStack(spacing: 0) {
            LazyVStack(spacing: 10) {
              if s.hasMore {
                Button("更早消息") {
                  let anchor = s.rows.first?.id
                  s.run {
                    try await s.older()
                    if let anchor { proxy.scrollTo(anchor, anchor: .top) }
                  }
                }
              }
              let list = filtered
              ForEach(Array(list.enumerated()), id: \.element.id) { i, m in
                let joined =
                  i > 0 && m.pat == nil && list[i - 1].pat == nil && list[i - 1].from == m.from
                  && (m.time ?? 0) - (list[i - 1].time ?? 0) < 120000
                #if os(iOS)
                  if let stamp = m.time {
                    let day = Date(timeIntervalSince1970: stamp / 1000)
                    if i == 0
                      || !Calendar.current.isDate(
                        day,
                        inSameDayAs: Date(timeIntervalSince1970: (list[i - 1].time ?? 0) / 1000))
                    {
                      Text(
                        Calendar.current.isDateInToday(day)
                          ? "今天"
                          : Calendar.current.isDateInYesterday(day)
                            ? "昨天" : day.formatted(date: .abbreviated, time: .omitted)
                      )
                      .font(.caption.weight(.medium)).foregroundStyle(.secondary).padding(
                        .horizontal, 12
                      ).padding(.vertical, 5).background(.thinMaterial, in: Capsule()).padding(
                        .vertical, 4)
                    }
                  }
                #endif
                ChatBubble(
                  m: m, r: r, joined: joined, quote: { quote = $0 },
                  forward: {
                    forwarded = $0
                    sheet = "转发"
                  },
                  open: {
                    revealed = $0
                    sheet = "阅后即焚"
                  }, pat: { sendBody(["pat": $0]) },
                  secretChat: {
                    s.typing("", in: r)
                    sheet = "密聊"
                  }
                )
                .padding(.top, joined ? -7 : 0)
                #if os(iOS)
                  .modifier(ReplySwipe(enabled: m.burn != true && m.recalled != true) { quote = m })
                #endif
                .matchedGeometryEffect(
                  id: (m.id == s.rows.last?.id && m.from != s.me.uid && r.owner == nil
                    && writers.isEmpty) ? "live-\(m.from)-\(m.text)" : m.id, in: morph,
                  properties: .position
                )
                .id(m.id).transition(
                  .asymmetric(
                    insertion: .opacity.combined(with: .offset(y: 18)).combined(
                      with: .scale(scale: 0.94, anchor: .bottomTrailing)),
                    removal: .opacity))
              }
              ForEach(pending) { x in
                HStack {
                  Spacer()
                  Text(x.body["text"] as? String ?? "")
                  if x.failed {
                    Button("失败 · 重试") {
                      pending.removeAll { $0.id == x.id }
                      sendBody(x.body)
                    }
                  } else {
                    ProgressView().controlSize(.small)
                  }
                }.font(.caption)
              }
              #if os(macOS)
                if s.typewriter && r.pref?.typing != false && r.owner == nil,
                  let uid = writers.first,
                  let text = s.writing[uid]
                {
                  HStack(spacing: 3) {
                    let ix = String.Index(
                      utf16Offset: min(s.cursor[uid] ?? text.utf16.count, text.utf16.count),
                      in: text)
                    Text(String(text[..<ix])).contentTransition(.opacity).animation(
                      .easeOut(duration: 0.14), value: text)
                    Cursor()
                    Text(String(text[ix...])).contentTransition(.opacity).animation(
                      .easeOut(duration: 0.14), value: text)
                    #if os(iOS)
                      if !privacy && !draft.isEmpty {
                        Label(draft == text ? "心有灵犀" : "默契输入", systemImage: "heart.fill").font(
                          .caption2
                        ).foregroundStyle(.pink).symbolEffect(.pulse)
                      }
                    #endif
                  }.padding(11).modifier(MessageGlass()).frame(
                    maxWidth: .infinity, alignment: .leading
                  ).matchedGeometryEffect(
                    id: "live-\(uid)-\(text)", in: morph, properties: .position
                  )
                  .transition(.opacity).animation(.spring(duration: 0.2), value: text)
                }
              #endif
            }.padding()
              #if os(iOS)
                .background(blankChatArea)
              #else
                .animation(.spring(duration: 0.26), value: s.rows.last?.id).animation(
                  .easeInOut(duration: 0.22), value: writers)
              #endif
            Color.clear.frame(height: 1).id("end")
              #if os(iOS)
                .onGeometryChange(for: Bool.self) { geo in
                  if #available(iOS 18, *) { return false }
                  return geo.frame(in: .named("chatViewport")).maxY <= viewportHeight + 26
                } action: { near in
                  if #unavailable(iOS 18) { trackBottom(near) }
                }
              #endif
          }
        }
        #if os(iOS)
          .coordinateSpace(name: "chatViewport")
          .modifier(HistoryPosition(follow: atBottom && !filtering, update: trackBottom))
          .scrollDismissesKeyboard(.interactively)
          .contentShape(Rectangle())
          .onTapGesture { dismissKeyboard() }
          .background(blankChatArea)
          .onChange(of: s.rows.last?.id, initial: true) { old, next in
            guard !filtering, next != nil else { return }
            if old == nil || old == next || atBottom {
              proxy.scrollTo("end", anchor: .bottom)
            } else if s.rows.contains(where: { $0.id == old }) {
              newBelow = true
            }
          }
          .onGeometryChange(for: CGFloat.self) {
            $0.size.height
          } action: { height in
            viewportHeight = height
            if atBottom && !filtering { proxy.scrollTo("end", anchor: .bottom) }
          }
          .overlay(alignment: .bottomTrailing) {
            if !atBottom && !filtering {
              Button {
                proxy.scrollTo("end", anchor: .bottom)
                newBelow = false
              } label: {
                HStack(spacing: 4) {
                  if newBelow { Text("新消息").font(.caption.weight(.medium)) }
                  Image(systemName: "arrow.down").font(.body.bold())
                }.padding(.horizontal, 14).frame(height: 44).modifier(GlassBar())
              }.accessibilityLabel(newBelow ? "查看新消息" : "回到底部")
              .padding(.trailing, 14).padding(.bottom, 6)
            }
          }
        #else
          .onChange(of: s.rows.last?.id, initial: true) { _, _ in
            if !filtering { proxy.scrollTo("end", anchor: .bottom) }
          }
          .onChange(of: s.writing) { _, _ in
            if !filtering { proxy.scrollTo("end", anchor: .bottom) }
          }
        #endif
      }
    }
  }
  #if os(iOS)
    private func trackBottom(_ near: Bool) {
      guard !filtering else { return }
      atBottom = near
      if near { newBelow = false }
    }
    private func dismissKeyboard() {
      UIApplication.shared.sendAction(
        #selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
    }
    private var blankChatArea: some View {
      Color.clear.contentShape(Rectangle()).onLongPressGesture {
        if r.owner == nil { sheet = "碰一碰" }
      }
    }
    @ViewBuilder private var typingPanel: some View {
      if let id = writers.first,
        r.owner != nil || (s.typewriter && r.shared != false && r.pref?.typing != false)
      {
        HStack(spacing: 8) {
          HStack(spacing: -8) {
            ForEach(writers.prefix(3), id: \.self) { uid in
              Avatar(p: s.user(uid), size: 26).overlay(Circle().stroke(.background, lineWidth: 1.5))
            }
          }
          if r.owner != nil {
            Text("正在输入…").font(.caption).foregroundStyle(.secondary)
          } else if let text = s.writing[id] {
            VStack(alignment: .leading, spacing: 2) {
              if text == "正在录音…" || text == "正在选图…" {
                Text(text).font(.caption).foregroundStyle(.secondary)
              } else {
                HStack(spacing: 5) {
                  Text("正在输入").foregroundStyle(.secondary)
                  if !privacy && !draft.isEmpty {
                    Label(draft == text ? "心有灵犀" : "默契输入", systemImage: "heart.fill")
                      .foregroundStyle(.pink)
                  }
                }.font(.caption2)
                let offset = max(0, min(s.cursor[id] ?? text.utf16.count, text.utf16.count))
                let ix = String.Index(utf16Offset: offset, in: text)
                HStack(spacing: 2) {
                  Text(String(text[..<ix])).truncationMode(.head)
                  Cursor()
                  if ix != text.endIndex { Text(String(text[ix...])).truncationMode(.tail) }
                }.font(.subheadline).lineLimit(1)
              }
            }
            .matchedGeometryEffect(id: "live-\(id)-\(text)", in: morph, properties: .position)
          }
        }.padding(.vertical, 7).padding(.horizontal, 11)
          .modifier(MessageGlass(radius: 20))
          .padding(.horizontal, 14).frame(maxWidth: .infinity, alignment: .leading)
          .transition(.opacity)
      }
    }
  #endif
  var composer: some View {
    VStack(spacing: 6) {
      if spoiler || burn || scheduled || file != nil || quote != nil || !mentions.isEmpty {
        HStack {
          if spoiler { Label("剧透", systemImage: "eye.slash") }
          if burn { Image(systemName: "flame") }
          if scheduled { Text(due, format: .dateTime) }
          if let file { Text(file.name) }
          if let quote { Text("↪ " + quote.text) }
          if !mentions.isEmpty { Text("@" + String(mentions.count)) }
          Spacer()
          Icon("xmark", "清除选项") { clear() }
        }.font(.caption).lineLimit(1)
      }
      HStack(alignment: .top, spacing: 4) {
        SafeComposer(
          value: $draft, hint: muted ? "已禁言" : privacy ? "隐私输入" : "消息",
          protect: pastedText, submit: send, expanded: expanded,
          position: { pos in
            caret = pos
            if !privacy && !draft.isEmpty && !sensitive(draft) {
              s.typing(draft, in: r, position: pos)
            }
          }
        )
        #if os(iOS)
          .frame(minHeight: 40, maxHeight: expanded ? .infinity : nil)
          .animation(reduceMotion ? nil : .easeOut(duration: 0.16), value: draft)
        #else
          .frame(minHeight: 40, maxHeight: expanded ? .infinity : 48)
        #endif
        .overlay(alignment: .topLeading) {
          if draft.isEmpty {
            Text(muted ? "已禁言" : privacy ? "隐私输入" : "消息")
              .font(.body).foregroundStyle(.secondary).padding(.leading, 10).padding(.top, 8)
              .allowsHitTesting(false).accessibilityHidden(true)
          }
        }.disabled(muted)
        Icon(
          expanded ? "arrow.down.right.and.arrow.up.left" : "arrow.up.left.and.arrow.down.right",
          expanded ? "收起" : "全屏输入", toggleEditor
        ).foregroundStyle(.secondary)
          .padding(.top, 3)
      }
      HStack(spacing: 14) {
        Menu {
          #if os(iOS)
            Button("密聊", systemImage: "lock.shield") {
              s.typing("", in: r)
              sheet = "密聊"
            }
            if r.owner == nil { Button("碰一碰", systemImage: "hand.tap") { sheet = "碰一碰" } }
            Button("剧透", systemImage: "eye.slash") {
              clear()
              spoiler = true
              protect()
            }
            Button("语音", systemImage: "mic") { sheet = "语音" }
            Button("实时共写", systemImage: "square.and.pencil") { sheet = "实时共写" }
            Button("一起听", systemImage: "music.note") { sheet = "一起听" }
            Button("好友名片", systemImage: "person.crop.rectangle") { sheet = "好友名片" }
            Button("聊天小组件", systemImage: "square.grid.2x2") { sheet = "聊天小组件" }
          #endif
          Button("照片或视频", systemImage: "photo") {
            spoiler = false
            s.typing("…", in: r, activity: "photo")
            photos = true
          }
          Button("文件", systemImage: "paperclip") {
            spoiler = false
            picker = true
          }
          Button("表情包", systemImage: "face.smiling") { sheet = "表情包" }
          Button("定时发送", systemImage: "clock") { sheet = "定时发送" }
          Button("阅后即焚", systemImage: "flame") {
            spoiler = false
            burn = true
            protect()
          }
          if r.owner != nil {
            Button("发起投票", systemImage: "chart.bar") { sheet = "发起投票" }
            Menu("提醒成员") {
              if r.can(s.me.uid) { Button("所有人") { mention(0) } }
              ForEach(r.members, id: \.self) { uid in Button(s.member(uid, r)) { mention(uid) } }
            }
          }
        } label: {
          Image(systemName: "plus.circle").font(.title2).frame(minWidth: 32, minHeight: 36)
        }
        #if os(macOS)
          .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize()
        #endif
        .accessibilityLabel("更多操作").help("更多操作").disabled(muted)
        #if os(iOS)
          HStack(spacing: 14) {
            Icon("photo", "照片或视频") {
              spoiler = false
              s.typing("…", in: r, activity: "photo")
              photos = true
            }
            Icon("mic", "语音") { sheet = "语音" }
            Icon("face.smiling", "表情包") { sheet = "表情包" }
          }.font(.title3).foregroundStyle(.secondary).disabled(muted)
        #endif
        Spacer(minLength: 0)
        if r.owner == nil {
          #if os(iOS)
            Image(systemName: privacy ? "eye.slash.fill" : "eye")
              .foregroundStyle(privacy ? Color.orange : Color.secondary)
              .frame(width: 36, height: 40).contentShape(Rectangle())
              .gesture(
                LongPressGesture(minimumDuration: 0.35).exclusively(before: TapGesture()).onEnded {
                  gesture in
                  switch gesture {
                  case .first: protect()
                  case .second: togglePrivacy()
                  }
                }
              )
              .accessibilityLabel(privacy ? "关闭隐私输入" : "开启隐私输入")
              .accessibilityAddTraits(.isButton).accessibilityAction { togglePrivacy() }
              .sensoryFeedback(.selection, trigger: privacy)
          #else
            Image(systemName: privacy ? "eye.slash.fill" : "eye").frame(width: 28, height: 36)
              .foregroundStyle(privacy ? Color.orange : Color.secondary).contentShape(Rectangle())
              .onLongPressGesture(minimumDuration: 0.35, perform: protect).onTapGesture(
                perform: protect
              ).accessibilityLabel("本次隐私输入").accessibilityAddTraits(.isButton).accessibilityAction {
                protect()
              }
          #endif
        }
        #if os(iOS)
          Button {
            PicoFeedback.tap()
            send()
          } label: {
            Image(systemName: "arrow.up.circle.fill").font(.system(size: 34)).frame(
              width: 40, height: 40)
          }.buttonStyle(.plain).foregroundStyle(
            muted || draft.isEmpty && file == nil ? AnyShapeStyle(.tertiary) : AnyShapeStyle(.tint)
          ).accessibilityLabel("发送").disabled(muted || draft.isEmpty && file == nil)
        #else
          Icon("arrow.up.circle.fill", "发送", send).font(.title).disabled(
            muted || draft.isEmpty && file == nil)
        #endif
      }
    }.padding(.horizontal, 14).padding(.vertical, 8)
      .modifier(MessageGlass(radius: 25)).padding(12)
  }
  func toggleEditor() {
    withAnimation(reduceMotion ? nil : .spring(duration: 0.36, bounce: 0.06)) {
      expanded.toggle()
      #if os(macOS)
        if expanded {
          previousColumns = columns
          columns = .detailOnly
        } else {
          columns = previousColumns
        }
      #endif
    }
  }
  @ViewBuilder var panel: some View {
    switch sheet {
    #if os(iOS)
      case "表情包":
        StickerTray(
          room: r.id, selection: $sticker, draft: $draft, muted: muted,
          sendSticker: { key in
            sendBody(["file": key])
            sheet = ""
          },
          sendText: {
            send()
            sheet = ""
          })
      case "聊天小组件":
        WidgetTray { body in
          sendBody(body)
          sheet = ""
        }
      case "密聊": SecureChat(room: r)
      case "碰一碰": TouchPad(room: r)
      case "实时共写", "语音", "一起听", "好友名片", "共享待办", "倒计时", "位置", "天气":
        CreateWidget(title: sheet) { body in
          sendBody(body)
          sheet = ""
        }
    #endif
    case "阅后即焚":
      VStack {
        Text(revealed)
        Text("10 秒后关闭").font(.caption)
      }.padding().task {
        try? await Task.sleep(for: .seconds(10))
        if !Task.isCancelled {
          revealed = ""
          sheet = ""
        }
      }
    case "转发":
      List(s.rooms) { x in
        Button(s.title(x)) {
          if let forwarded {
            s.run {
              try await s.modify("send", ["room": x.id, "source": r.id, "forward": forwarded.id])
              sheet = ""
            }
          }
        }
      }
    case "定时发送":
      Form {
        DatePicker("时间", selection: $due, in: Date()...)
        Button("应用于下一条") {
          protect()
          scheduled = true
          sheet = ""
        }
      }
    case "发起投票":
      Form {
        TextField("问题", text: $question)
        TextField("选项，用逗号分隔", text: $choices)
        Button("发布") {
          let items = choices.split(whereSeparator: { $0 == "," || $0 == "，" }).map(String.init)
          sendBody(["options": items, "text": question])
          sheet = ""
        }
      }
    default:
      ScrollView {
        PhotosPicker(selection: $sticker, matching: .images) { Label("添加表情", systemImage: "plus") }
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 74))]) {
          ForEach(s.me.stickers ?? []) { m in
            Button {
              sendBody(["file": m.key])
              sheet = ""
            } label: {
              MediaView(media: m, room: r.id, small: true)
            }
          }
        }
      }.padding()
    }
  }
  func mention(_ uid: Int) {
    if !mentions.contains(uid) { mentions.append(uid) }
    draft += "@" + (uid == 0 ? "所有人" : s.member(uid, r)) + " "
  }
  func sensitive(_ v: String) -> Bool {
    v.range(of: #"(?i)验证码|口令|密码|password|otp|(?:\d[ -]?){4}"#, options: .regularExpression) != nil
  }
  func pastedText() {
    #if os(iOS)
      pasted = true
    #endif
    protect()
  }
  #if os(iOS)
    func togglePrivacy() {
      guard privacy else {
        protect()
        return
      }
      guard !spoiler && !burn && !scheduled && !(pasted && !draft.isEmpty) && !sensitive(draft)
      else {
        protectionNotice = true
        return
      }
      privacy = false
      if !draft.isEmpty { s.typing(draft, in: r, position: caret == 0 ? nil : caret) }
    }
  #endif
  func protect() {
    privacy = true
    s.typing("", in: r)
  }
  func clear() {
    spoiler = false
    burn = false
    scheduled = false
    file = nil
    quote = nil
    mentions = []
  }
  func send() {
    guard !muted, !draft.isEmpty || file != nil else { return }
    var body: [String: Any] = ["text": draft]
    if spoiler { body["spoiler"] = true }
    if burn { body["burn"] = true }
    if scheduled { body["due"] = Int(due.timeIntervalSince1970 * 1000) }
    if let quote { body["reply"] = quote.id }
    if let file { body["file"] = file.key }
    if !mentions.isEmpty { body["mentions"] = mentions }
    committing = !draft.isEmpty && !scheduled
    sendBody(body)
    if expanded { toggleEditor() }
    draft = ""
    privacy = false
    clear()
  }
  func sendBody(_ body: [String: Any]) {
    let x = PendingMessage(body: body)
    pending.append(x)
    s.run {
      do {
        _ = try await s.call("send", body.merging(["room": r.id]) { _, v in v })
        pending.removeAll { $0.id == x.id }
        if body["due"] != nil { s.error = "已安排发送" }
        try await s.refresh()
      } catch {
        if let i = pending.firstIndex(where: { $0.id == x.id }) { pending[i].failed = true }
        throw error
      }
    }
  }
}
struct RoomSettings: View {
  @State private var inviting = false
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
      if r.owner != nil {
        Section {
          LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 5), spacing: 14) {
            ForEach(r.members.prefix(can ? 9 : 10), id: \.self) { uid in
              VStack(spacing: 5) {
                Avatar(p: s.user(uid))
                Text(s.member(uid, r)).lineLimit(1).font(.caption)
              }
            }
            if can {
              Button {
                inviting = true
              } label: {
                VStack(spacing: 5) {
                  Image(systemName: "plus").frame(width: 40, height: 40).overlay(
                    RoundedRectangle(cornerRadius: 12).stroke(
                      style: StrokeStyle(lineWidth: 1, dash: [4])))
                  Text("邀请").font(.caption)
                }
              }.buttonStyle(.borderless).accessibilityLabel("邀请成员")
            }
          }.padding(.vertical, 6)
        }
      }
      ChatOptions(r: r)
      if r.title == nil {
        #if os(iOS)
          NavigationLink {
            SocialHome(p: s.peer(r))
          } label: {
            PersonRow(p: s.peer(r))
          }
        #else
          PersonRow(p: s.peer(r))
        #endif
        Text(s.peer(r).bio)
        HStack {
          TextField("备注", text: $note)
          Icon("checkmark", "保存") { manage("note") }
        }
      } else {
        DisclosureGroup("全部成员 · \(r.members.count)") {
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
                  Button("禁言 1 小时") { s.group(r, "timed", ["uid": uid, "minutes": 60]) }
                  if owner {
                    Button("转让群主") {
                      target = uid
                      confirm = "transfer"
                    }
                  }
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
        }
      }
      Button("清空我的记录", role: .destructive) { confirm = "clear" }
      Button(r.owner == nil ? "删除好友" : owner ? "解散群聊" : "退出群聊", role: .destructive) {
        confirm = r.owner == nil || owner ? "delete" : "leave"
      }
    }.sheet(isPresented: $inviting) { InvitePeople(r: r) }.onAppear {
      note = s.me.notes?[String(s.peer(r).uid)] ?? ""
    }
    .confirmationDialog(
      "确认操作？", isPresented: Binding(get: { !confirm.isEmpty }, set: { if !$0 { confirm = "" } }),
      presenting: confirm
    ) { cmd in
      Button(cmd == "transfer" ? "确认转让群主" : "确认", role: .destructive) {
        if cmd == "transfer" { s.group(r, cmd, ["uid": target]) } else { manage(cmd, target) }
      }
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

private struct InvitePeople: View {
  @Environment(Session.self) var s
  @Environment(\.dismiss) var dismiss
  let r: Room
  @State private var selected = Set<Int>()
  @State private var search = ""
  @State private var busy = false
  var body: some View {
    let options = s.friends.filter { p in
      !r.members.contains(p.uid)
        && (search.isEmpty
          || [s.label(p), p.name, p.nick, String(p.uid)].joined(separator: " ")
            .localizedCaseInsensitiveContains(search))
    }
    NavigationStack {
      List(options) { p in
        Button {
          if selected.contains(p.uid) { selected.remove(p.uid) } else { selected.insert(p.uid) }
        } label: {
          HStack {
            PersonRow(p: p)
            Spacer()
            Image(systemName: selected.contains(p.uid) ? "checkmark.circle.fill" : "circle")
              .foregroundStyle(Color.teal)
          }
        }
        .buttonStyle(.plain).disabled(
          !selected.contains(p.uid) && selected.count + r.members.count >= 200)
      }.searchable(text: $search, prompt: "搜索好友")
        .overlay { if options.isEmpty { Text("没有可邀请的好友").foregroundStyle(.secondary) } }
        .navigationTitle("邀请成员")
        .toolbar {
          ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() } }
          ToolbarItem(placement: .confirmationAction) {
            Button("邀请 (\(selected.count))") {
              busy = true
              s.run {
                defer { busy = false }
                try await s.modify(
                  "manage", ["cmd": "invite", "room": r.id, "members": Array(selected)])
                dismiss()
              }
            }.disabled(selected.isEmpty)
          }
        }
    }.disabled(busy)
  }
}

#if os(iOS)
  func emojiKey(_ value: Character) -> String {
    "emoji-"
      + value.unicodeScalars.filter { $0.value != 0xfe0f }.map { String($0.value, radix: 16) }
      .joined(separator: "-")
  }
  private struct StickerTray: View {
    @Environment(Session.self) private var s
    let room: String
    @Binding var selection: PhotosPickerItem?
    @Binding var draft: String
    let muted: Bool
    let sendSticker: (String) -> Void
    let sendText: () -> Void
    @State private var mode = 0
    @State private var query = ""
    @State private var category = 0
    @AppStorage("pico.recentEmoji") private var recent = ""
    private var groups: [(String, String, String)] {
      [
        ("最近", "clock", recent),
        ("笑脸", "face.smiling", "😀😃😄😁😆😅😂🤣🥲☺️😊😇🙂🙃😉😌😍🥰😘😋😛😝🤪🤨🧐🤓😎🥳🤩😏😒😞😔😭🥺😳😱😴🤔🫡🫠😶‍🌫️🤭"),
        ("手势", "hand.wave", "👋🤚🖐️🖖👌🤌✌️🤞🤟🤘🤙👍👎✊👊👏🙌🫶🙏💪"),
        ("爱心", "heart", "❤️🧡💛💚💙💜🖤🤍🩷🩵💖💗💕💞💔💘💝💓💟❣️"),
        ("自然", "leaf", "🐶🐱🐭🐹🐰🦊🐻🐼🐨🐯🦁🐮🐷🐸🐵🐥🦆🐧🦄🦋🌷🌸🌻🌈☀️🌤️🌙⭐️"),
        ("庆祝", "party.popper", "🎉🎊🎈🎁🎂🍰🍻🥂🏆🔥✨🎵🎶💯🎮🚀🧸🌹💐"),
      ]
    }
    var body: some View {
      VStack(spacing: 10) {
        HStack {
          Picker("类型", selection: $mode) {
            Text("贴纸").tag(0)
            Text("Emoji").tag(1)
          }.pickerStyle(.segmented)
          PhotosPicker(selection: $selection, matching: .images) {
            Image(systemName: "plus.circle.fill").font(.title2)
          }.accessibilityLabel("添加表情")
        }.padding(.horizontal)
        if mode == 0 {
          let stickers = (s.me.stickers ?? []).reversed().filter {
            query.isEmpty || $0.name.localizedCaseInsensitiveContains(query)
          }
          if !(s.me.stickers ?? []).isEmpty {
            HStack {
              Image(systemName: "magnifyingglass")
              TextField("搜索贴纸", text: $query).textFieldStyle(.plain)
              if !query.isEmpty {
                Button {
                  query = ""
                } label: {
                  Image(systemName: "xmark.circle.fill")
                }
              }
            }.foregroundStyle(.secondary).padding(10).background(.thinMaterial, in: Capsule())
              .padding(.horizontal)
          }
          if stickers.isEmpty {
            Spacer()
            if query.isEmpty {
              PhotosPicker(selection: $selection, matching: .images) {
                VStack(spacing: 12) {
                  Image(systemName: "face.smiling.inverse").font(.system(size: 52))
                  Text("添加贴纸").font(.headline)
                }
              }
            } else {
              Text("没有匹配的贴纸").foregroundStyle(.secondary)
            }
            Spacer()
          } else {
            ScrollView {
              LazyVGrid(columns: [GridItem(.adaptive(minimum: 68))], spacing: 10) {
                ForEach(stickers) { media in
                  Button {
                    sendSticker(media.key)
                  } label: {
                    MediaView(media: media, room: room, small: true).frame(
                      maxWidth: .infinity, minHeight: 70
                    ).contentShape(Rectangle())
                  }.buttonStyle(.plain).disabled(muted).accessibilityLabel("发送" + media.name)
                }
              }.padding(.horizontal)
            }.scrollDismissesKeyboard(.interactively)
          }
        } else {
          HStack {
            ForEach(groups.indices, id: \.self) { i in
              Button {
                category = i
              } label: {
                Image(systemName: groups[i].1).frame(maxWidth: .infinity, minHeight: 36).background(
                  category == i ? Color.teal.opacity(0.16) : .clear, in: Capsule())
              }.accessibilityLabel(groups[i].0).disabled(i == 0 && recent.isEmpty)
            }
          }.padding(.horizontal)
          ScrollView {
            let symbols = Array(groups[category].2)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 38))], spacing: 8) {
              ForEach(symbols.indices, id: \.self) { i in
                Button {
                  let value = symbols[i]
                  draft.append(value)
                  recent = String(([value] + recent.filter { $0 != value }).prefix(32))
                } label: {
                  Image(emojiKey(symbols[i])).renderingMode(.original).resizable().scaledToFit()
                    .frame(width: 31, height: 31).frame(maxWidth: .infinity, minHeight: 42)
                    .contentShape(Rectangle()).accessibilityLabel(String(symbols[i]))
                }.disabled(muted)
              }
            }.padding(.horizontal)
            if let url = URL(string: "https://github.com/twitter/twemoji#license") {
              Link("Twemoji · Twitter & contributors · CC BY 4.0", destination: url).font(.caption2)
                .padding(8)
            }
          }
          HStack {
            if !draft.isEmpty && draft.suffix(6).allSatisfy({ UIImage(named: emojiKey($0)) != nil })
            {
              HStack(spacing: 2) {
                ForEach(Array(draft.suffix(6).enumerated()), id: \.offset) { _, v in
                  Image(emojiKey(v)).resizable().scaledToFit().frame(width: 23, height: 23)
                }
              }.frame(maxWidth: .infinity, alignment: .leading)
            } else {
              Text(draft.isEmpty ? "消息" : draft).lineLimit(1).truncationMode(.head).frame(
                maxWidth: .infinity, alignment: .leading)
            }
            Button {
              if !draft.isEmpty { draft.removeLast() }
            } label: {
              Image(systemName: "delete.left")
            }.accessibilityLabel("退格")
            Button(action: sendText) { Image(systemName: "arrow.up.circle.fill").font(.largeTitle) }
              .disabled(draft.isEmpty || muted).accessibilityLabel("发送")
          }.padding(.horizontal, 16).padding(.vertical, 6).background(.thinMaterial, in: Capsule())
            .padding(.horizontal)
        }
      }.onAppear {
        category = recent.isEmpty ? 1 : 0
        if s.me.stickers?.isEmpty != false { mode = 1 }
      }
      .onChange(of: s.me.stickers?.last?.key) {
        mode = 0
        query = ""
      }
    }
  }
#endif

#if os(iOS)
  private struct HistoryPosition: ViewModifier {
    let follow: Bool
    let update: (Bool) -> Void
    func body(content: Content) -> some View {
      if #available(iOS 18, *) {
        content.defaultScrollAnchor(.bottom, for: .initialOffset)
          .defaultScrollAnchor(follow ? .bottom : nil, for: .sizeChanges)
          .onScrollGeometryChange(for: Bool.self) { g in
            g.contentSize.height - g.visibleRect.maxY < 28
          } action: { _, near in
            update(near)
          }
      } else {
        content
      }
    }
  }
#endif
