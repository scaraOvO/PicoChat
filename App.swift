import PhotosUI
import SwiftUI
import UserNotifications

#if os(iOS)
  final class PicoDelegate: NSObject, UIApplicationDelegate {
    func application(
      _ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken token: Data
    ) {
      NotificationCenter.default.post(
        name: .init("PicoDevice"), object: token.map { String(format: "%02x", $0) }.joined())
    }
    func application(
      _ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error
    ) {
      NotificationCenter.default.post(
        name: .init("PicoPushError"), object: error.localizedDescription)
    }
  }
#endif
final class BannerDelegate: NSObject, UNUserNotificationCenterDelegate {
  static let shared = BannerDelegate()
  func userNotificationCenter(
    _ center: UNUserNotificationCenter, willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    completionHandler(
      notification.request.trigger is UNPushNotificationTrigger ? [] : [.banner, .sound])
  }
}
@main struct PicoChatApp: App {
  @State private var session = Session()
  @Environment(\.scenePhase) var phase
  @Environment(\.colorScheme) private var scheme
  #if os(iOS)
    @UIApplicationDelegateAdaptor(PicoDelegate.self) var delegate
  #endif
  var body: some Scene {
    WindowGroup {
      Group {
        #if os(iOS)
          AppGate()
        #else
          Root()
        #endif
      }.environment(session)
        #if os(iOS)
          .modifier(PicoAppearance())
        #else
          .tint(
            scheme == .dark
              ? Color(red: 0.21, green: 0.78, blue: 0.69) : Color(red: 0.03, green: 0.5, blue: 0.44)
          )
        #endif
        .textFieldStyle(.roundedBorder)
        .task {
          session.remember = true
          UNUserNotificationCenter.current().delegate = BannerDelegate.shared
          session.resume()
          #if os(iOS) && PICO_APNS
            if await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
              == .authorized
            {
              UIApplication.shared.registerForRemoteNotifications()
            }
          #endif
        }
        .onChange(of: phase) { _, value in
          session.foreground = value == .active
          if value == .active && !session.token.isEmpty {
            session.run {
              try await session.refresh()
              if !session.connected { session.listen() }
            }
          }
        }
        .onReceive(NotificationCenter.default.publisher(for: .init("PicoDevice"))) { v in
          if let token = v.object as? String {
            session.pushToken = token
            if session.snapshot != nil {
              session.run {
                let res = try await session.json("apns", ["device": token])
                if res["ready"] as? Bool != true { session.error = "服务器尚未配置 APNs" }
              }
            }
          }
        }
        .onReceive(NotificationCenter.default.publisher(for: .init("PicoPushError"))) { _ in
          session.error = "推送注册失败，请检查签名与推送权限"
        }
        #if os(macOS)
          .frame(minWidth: 780, minHeight: 560)
        #endif
    }
    #if os(macOS)
      .defaultSize(width: 1020, height: 680)
      .windowToolbarStyle(.unified(showsTitle: false))
    #endif
  }
}
struct Icon: View {
  let symbol: String, title: String
  let action: () -> Void
  init(_ symbol: String, _ title: String, _ action: @escaping () -> Void) {
    self.symbol = symbol
    self.title = title
    self.action = action
  }
  var body: some View {
    Button {
      PicoFeedback.tap()
      action()
    } label: {
      Image(systemName: symbol).frame(minWidth: 24, minHeight: 24)
    }
    .accessibilityLabel(title).help(title).buttonStyle(.borderless)
  }
}
struct Avatar: View {
  @Environment(Session.self) var s
  let p: Person
  var size: CGFloat = 40
  var body: some View {
    ZStack {
      #if os(iOS)
        let tint = [Color.teal, .indigo, .orange, .blue, .pink, .purple][Int(p.uid.magnitude % 6)]
        Circle().fill(tint.opacity(0.17).gradient)
        Text(String(p.nick.prefix(1))).font(
          .system(size: size * 0.42, weight: .semibold, design: .rounded)
        ).foregroundStyle(.primary.opacity(0.76))
      #else
        Circle().fill(.teal.opacity(0.14))
        Text(String(p.nick.prefix(1))).foregroundStyle(.teal).font(
          .system(size: size * 0.42, weight: .medium))
      #endif
      if !p.avatar.isEmpty {
        AsyncImage(url: URL(string: s.base + p.avatar)) { image in
          image.resizable().scaledToFill()
        } placeholder: {
          Color.clear
        }
      }
    }.frame(width: size, height: size).clipShape(Circle())
  }
}
struct PersonRow: View {
  @Environment(Session.self) var s
  let p: Person
  var body: some View {
    HStack {
      Avatar(p: p)
      VStack(alignment: .leading) {
        HStack {
          Text(s.label(p))
          BadgeStrip(person: p)
        }
        Text("@" + p.name + " · " + String(p.uid)).foregroundStyle(.secondary).font(.caption)
      }
      Spacer()
    }
  }
}
struct Root: View {
  @Environment(Session.self) var s
  @State private var modal = ""
  @State private var search = ""
  @State private var tab = 0
  @State private var columns = NavigationSplitViewVisibility.all
  @State private var looking = false
  @State private var category = ""
  @State private var hidden = false
  #if os(iOS)
    @State private var scope = "全部"
    @Environment(\.horizontalSizeClass) private var widthClass
    @Environment(\.picoTint) private var accent
    @AppStorage("pico.dense") private var dense = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private var shortcuts: [(String, String)] {
      let actions = [
        ("添加好友", "person.badge.plus"), ("创建群聊", "person.3"), ("外观与主题", "paintpalette"),
        ("设置", "gearshape"), ("我的名片", "qrcode"),
      ]
      return actions.filter { search.isEmpty || $0.0.localizedCaseInsensitiveContains(search) }
    }
  #endif
  private var pending: Int { s.snapshot?.requests.count ?? 0 }
  private var plusMenu: some View {
    Menu {
      if tab == 0 {
        Button(hidden ? "返回消息" : "隐藏会话", systemImage: "eye.slash") { hidden.toggle() }
      }
      Button("用链接入群", systemImage: "link") { modal = "加入群聊" }
      Button("添加好友", systemImage: "person.badge.plus") { modal = "添加好友" }
      Button("创建群聊", systemImage: "person.3") { modal = "创建群聊" }
      if s.me.admin == true {
        Button("管理后台", systemImage: "shield") { modal = "管理后台" }
      }
    } label: {
      Image(systemName: "plus").font(.title3).frame(width: 28, height: 28)
    }
    .accessibilityLabel("更多操作")
    #if os(macOS)
      .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize().help("更多操作")
    #endif
  }
  private func roomList(_ friends: Bool) -> some View {
    let filtered = s.rooms.filter { r in
      #if os(iOS)
        if !friends && !hidden && !looking {
          if scope == "未读" && (r.unread ?? 0) == 0 { return false }
          if scope == "群聊" && r.owner == nil { return false }
        }
      #endif
      return
        (friends
        ? r.owner == nil && (category.isEmpty || r.pref?.category == category)
        : (r.pref?.hidden ?? false) == hidden)
        && (!looking || category.isEmpty || r.pref?.category == category)
        && (search.isEmpty || s.title(r).localizedCaseInsensitiveContains(search)
          || (r.owner == nil && s.peer(r).name.localizedCaseInsensitiveContains(search)))
    }
    #if os(iOS)
      let showActions = looking && !hidden && !shortcuts.isEmpty
    #else
      let showActions = false
    #endif
    let items =
      friends
      ? filtered.sorted { s.title($0).localizedStandardCompare(s.title($1)) == .orderedAscending }
      : filtered
    let selection = Binding<String?>(
      get: { tab == (friends ? 1 : 0) ? s.selected : nil },
      set: { if tab == (friends ? 1 : 0) { s.selected = $0 } })
    return List(selection: selection) {
      let categories = Array(Set(s.rooms.compactMap { $0.pref?.category }.filter { !$0.isEmpty }))
        .sorted()
      #if os(iOS)
        let showCategories = !categories.isEmpty || !category.isEmpty
      #else
        let showCategories = true
      #endif
      if (friends || looking) && showCategories {
        Picker("分组", selection: $category) {
          Text("全部").tag("")
          ForEach(categories, id: \.self) { Text($0).tag($0) }
        }
      }
      #if os(iOS)
        if showActions {
          Section("快捷操作") {
            ForEach(shortcuts, id: \.0) { action in
              Button {
                looking = false
                search = ""
                if !friends { category = "" }
                modal = action.0
              } label: {
                Label(action.0, systemImage: action.1)
              }
            }
          }
        }
      #endif
      if friends && pending > 0 {
        Button {
          modal = "添加好友"
        } label: {
          Label("好友申请", systemImage: "person.badge.plus")
        }.badge(pending)
      }
      ForEach(items) { r in
        NavigationLink(value: r.id) {
          #if os(iOS)
            ThreadRow(r: r, friend: friends)
          #else
            HStack(spacing: 12) {
              if let avatar = r.avatar {
                Avatar(p: Person(uid: 0, nick: r.title ?? "", avatar: avatar))
              } else if r.owner != nil {
                LazyVGrid(
                  columns: Array(repeating: GridItem(.fixed(19), spacing: 2), count: 2), spacing: 2
                ) {
                  ForEach(r.members.prefix(4), id: \.self) { uid in Avatar(p: s.user(uid), size: 19)
                  }
                }.frame(width: 42, height: 42).background(
                  .quaternary, in: RoundedRectangle(cornerRadius: 11)
                ).accessibilityHidden(true)
              } else {
                Avatar(p: s.peer(r))
              }
              VStack(alignment: .leading, spacing: 5) {
                HStack(spacing: 5) {
                  Text(s.title(r)).font(.headline).lineLimit(1)
                  Spacer(minLength: 0)
                  if !friends && r.time > 0 {
                    let date = Date(timeIntervalSince1970: r.time / 1000)
                    Text(
                      Calendar.current.isDateInToday(date)
                        ? date.formatted(date: .omitted, time: .shortened)
                        : Calendar.current.isDateInYesterday(date)
                          ? "昨天" : date.formatted(.dateTime.month(.twoDigits).day(.twoDigits))
                    )
                    .font(.caption).foregroundStyle(.secondary).fixedSize()
                  }
                }
                HStack(spacing: 5) {
                  Text(
                    friends || r.last.isEmpty
                      ? (r.owner == nil ? s.peer(r).status : "\(r.members.count) 位成员")
                      : (r.owner != nil ? (r.lastFrom.map { s.member($0, r) + "：" } ?? "") : "")
                        + r.last
                  )
                  .font(.subheadline).lineLimit(1)
                  Spacer(minLength: 0)
                  if r.pref?.pin == true { Image(systemName: "pin.fill").font(.caption) }
                  if r.pref?.quiet == true { Image(systemName: "bell.slash").font(.caption) }
                  if !friends, let n = r.unread, n > 0 {
                    Text(n > 99 ? "99+" : String(n)).font(.caption.bold())
                      .foregroundStyle(.white).padding(.horizontal, 5).frame(
                        minWidth: 18, minHeight: 18
                      )
                      .background(r.pref?.quiet == true ? Color.gray : Color.red, in: Capsule())
                      .fixedSize().accessibilityLabel("未读 \(n) 条")
                  }
                }.foregroundStyle(.secondary)
              }
            }.padding(.vertical, 5)
          #endif
        }
        #if os(iOS)
          .listRowInsets(
            EdgeInsets(top: dense ? 7 : 13, leading: 16, bottom: dense ? 7 : 13, trailing: 14)
          )
          .alignmentGuide(.listRowSeparatorLeading) { _ in dense ? 54 : 66 }
          .listRowBackground(
            !friends && r.pref?.pin == true
              ? accent.opacity(0.09) : Color(uiColor: .secondarySystemGroupedBackground))
        #else
          .listRowBackground(!friends && r.pref?.pin == true ? Color.teal.opacity(0.08) : nil)
        #endif
        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
          if !friends {
            Button {
              s.pref(r, ["pin": r.pref?.pin != true])
            } label: {
              Label(
                r.pref?.pin == true ? "取消置顶" : "置顶",
                systemImage: r.pref?.pin == true ? "pin.slash" : "pin")
            }.tint(.teal)
            Button {
              s.pref(r, ["quiet": r.pref?.quiet != true])
            } label: {
              Label(
                r.pref?.quiet == true ? "恢复提醒" : "免打扰",
                systemImage: r.pref?.quiet == true ? "bell" : "bell.slash")
            }.tint(.indigo)
          }
        }
      }
    }
    .overlay {
      if items.isEmpty && !search.isEmpty && !showActions {
        ContentUnavailableView("无匹配结果", systemImage: "magnifyingglass").allowsHitTesting(false)
      } else if items.isEmpty && !looking && (!friends || pending == 0) {
        #if os(iOS)
          if scope != "全部" && !friends && !hidden {
            ContentUnavailableView {
              Label(scope == "未读" ? "没有未读消息" : "暂无" + scope + "会话", systemImage: "checkmark.bubble")
            } actions: {
              Button("显示全部") { scope = "全部" }
            }
          } else {
            ContentUnavailableView {
              Label(
                hidden && !friends ? "暂无隐藏会话" : friends ? "还没有好友" : "还没有消息",
                systemImage: hidden && !friends ? "eye.slash" : "bubble.left.and.bubble.right")
            } actions: {
              if hidden && !friends {
                Button("返回消息") { hidden = false }
              } else {
                Button("添加好友", systemImage: "person.badge.plus") { modal = "添加好友" }.buttonStyle(
                  .borderedProminent
                ).buttonBorderShape(.capsule)
              }
            }
          }
        #else
          Icon("person.badge.plus", "添加好友") { modal = "添加好友" }.font(.largeTitle)
        #endif
      }
    }
    #if os(iOS)
      .listStyle(.insetGrouped).scrollDismissesKeyboard(.interactively)
      .searchable(
        text: $search, isPresented: $looking,
        placement: .navigationBarDrawer(displayMode: .automatic), prompt: "搜索会话与操作"
      )
      .onChange(of: looking) { _, showing in if !showing && !friends { category = "" } }
      .animation(reduceMotion ? nil : .easeInOut(duration: 0.2), value: scope)

      .contentMargins(.top, 8, for: .scrollContent)
      .navigationTitle(friends ? "好友" : hidden ? "隐藏会话" : "消息")
      .navigationBarTitleDisplayMode(widthClass == .regular ? .inline : .large)
      .safeAreaInset(edge: .top, spacing: 0) {
        if !friends && !hidden && !looking {
          Picker("会话筛选", selection: $scope) {
            ForEach(["全部", "未读", "群聊"], id: \.self) { Text($0).tag($0) }
          }.pickerStyle(.segmented).padding(.horizontal, 20).padding(.vertical, 8)
          .sensoryFeedback(.selection, trigger: scope)
        }
      }
      .toolbar {
        if !friends && !hidden && s.total > 0 {
          ToolbarItem(placement: .topBarLeading) {
            Button {
              scope = scope == "未读" ? "全部" : "未读"
            } label: {
              Label(String(s.total), systemImage: "envelope.badge").labelStyle(.titleAndIcon)
              .monospacedDigit().contentTransition(.numericText()).animation(
                reduceMotion ? nil : .snappy, value: s.total)
            }.accessibilityLabel("未读消息 " + String(s.total))
          }
        }
        ToolbarItemGroup(placement: .topBarTrailing) {
          Button(looking ? "完成" : "搜索", systemImage: looking ? "checkmark" : "magnifyingglass") {
            looking.toggle()
            search = ""
            if !friends { category = "" }
          }.labelStyle(.iconOnly).keyboardShortcut("k", modifiers: .command)
          plusMenu
        }
      }
    #endif
  }
  @ViewBuilder private var detail: some View {
    if let r = s.room {
      Chat(r: r, settings: { modal = "会话设置" }, columns: $columns).id(r.id)
    } else {
      #if os(iOS)
        ContentUnavailableView {
          Label("选择一个会话", systemImage: "bubble.left.and.bubble.right.fill").foregroundStyle(accent)
        } actions: {
          Button("添加好友", systemImage: "person.badge.plus") { modal = "添加好友" }.buttonStyle(
            .borderedProminent
          ).buttonBorderShape(.capsule)
        }
      #else
        VStack(spacing: 12) {
          Image(systemName: "bubble.left.and.bubble.right.fill").font(.system(size: 48))
            .foregroundStyle(.teal.opacity(0.5))
          Text("PicoChat").font(.title2.bold()).foregroundStyle(.secondary)
        }
      #endif
    }
  }
  #if os(iOS)
    @ViewBuilder private func stack(_ friends: Bool) -> some View {
      let index = friends ? 1 : 0
      if widthClass == .regular {
        NavigationSplitView(columnVisibility: $columns) {
          roomList(friends).navigationSplitViewColumnWidth(min: 300, ideal: 355, max: 460)
        } detail: {
          detail
        }.navigationSplitViewStyle(.balanced)
      } else {
        NavigationStack(
          path: Binding<[String]>(
            get: { tab == index ? s.selected.map { [$0] } ?? [] : [] },
            set: { if tab == index { s.selected = $0.last } }
          )
        ) {
          roomList(friends).navigationDestination(for: String.self) { _ in
            detail.toolbar(.hidden, for: .tabBar)
          }
        }
      }
    }
    private var mePage: some View {
      NavigationStack {
        List {
          Section {
            Button {
              modal = "个人设置"
            } label: {
              HStack(spacing: 16) {
                Avatar(p: s.me, size: 72)
                VStack(alignment: .leading, spacing: 5) {
                  HStack {
                    Text(s.me.nick).font(.title2.bold()).lineLimit(1)
                    BadgeStrip(person: s.me, size: 21)
                  }
                  Text("@" + s.me.name).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
                  if !s.me.bio.isEmpty { Text(s.me.bio).font(.callout).lineLimit(2) }
                }
                Spacer(minLength: 0)
                Image(systemName: "square.and.pencil").foregroundStyle(.tint).font(.title3)
              }.padding(.vertical, 12).contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityHint("编辑个人资料")
          }.listRowBackground(
            LinearGradient(
              colors: [accent.opacity(0.18), accent.opacity(0.045)], startPoint: .topLeading,
              endPoint: .bottomTrailing))
          Section {
            NavigationLink {
              SocialHome(p: s.me).navigationTitle("我的名片").navigationBarTitleDisplayMode(.inline)
            } label: {
              Label("我的名片", systemImage: "qrcode")
            }
            NavigationLink {
              MyBadges()
            } label: {
              Label("我的徽章", systemImage: "rosette")
            }
            NavigationLink {
              MoodEditor()
            } label: {
              Label("临时状态", systemImage: "clock.badge.checkmark")
              MoodLine(person: s.me)
            }
            MessageLibrary()
          }
          Section {
            NavigationLink {
              AppearanceEditor()
            } label: {
              Label("外观与主题", systemImage: "paintpalette")
            }
            NavigationLink {
              ChatPreferences()
            } label: {
              Label("设置", systemImage: "gearshape")
            }
          }
        }.navigationTitle("我")
      }
    }
  #endif
  #if os(macOS)
    private func desktopTab(_ index: Int, _ symbol: String, _ title: String, _ count: Int)
      -> some View
    {
      Button {
        if index == 2 {
          modal = "个人设置"
        } else {
          tab = index
          search = ""
          category = ""
        }
      } label: {
        Image(systemName: symbol).font(.system(size: 17, weight: .medium))
          .foregroundStyle(tab == index ? Color.teal : .secondary)
          .frame(width: 56, height: 34)
          .background(tab == index ? Color.teal.opacity(0.14) : .clear, in: Capsule())
          .overlay(alignment: .topTrailing) {
            if count > 0 {
              Text(count > 99 ? "99+" : String(count)).font(.caption2.bold())
                .foregroundStyle(.white).padding(.horizontal, 4).frame(minWidth: 15, minHeight: 15)
                .background(.red, in: Capsule())
            }
          }.contentShape(Capsule())
      }.buttonStyle(.plain).help(title).accessibilityLabel(title)
        .accessibilityValue(count > 0 ? "\(count)" : "")
        .accessibilityAddTraits(tab == index ? .isSelected : [])
        .keyboardShortcut(KeyEquivalent(Character(String(index + 1))), modifiers: .command)
    }
  #endif
  @ViewBuilder private var home: some View {
    #if os(iOS)
      TabView(selection: $tab) {
        stack(false).tabItem {
          Image(systemName: "bubble.left.and.bubble.right").accessibilityLabel("消息")
        }.badge(s.total).tag(0)
        stack(true).tabItem { Image(systemName: "person.2").accessibilityLabel("好友") }.badge(
          pending
        ).tag(1)
        mePage.tabItem { Image(systemName: "person.crop.circle").accessibilityLabel("我") }.tag(2)
      }.sensoryFeedback(.selection, trigger: tab).onChange(of: tab) { _, _ in
        s.selected = nil
        category = ""
        looking = false
        search = ""
      }
    #else
      NavigationSplitView(columnVisibility: $columns) {
        VStack(spacing: 0) {
          HStack {
            Text(tab == 1 ? "好友" : hidden ? "隐藏会话" : "消息").font(.title2.bold())
            Spacer()
            if tab == 0 && hidden {
              Icon("eye", "返回消息") { hidden = false }
            }
            plusMenu
          }.padding(.horizontal, 18).padding(.bottom, 10)
          HStack(spacing: 4) {
            TextField("搜索", text: $search)
              #if os(iOS)
                .focused($finding).onAppear { finding = true }.textInputAutocapitalization(.never)
                .autocorrectionDisabled().textFieldStyle(.plain)
              #endif
              .textFieldStyle(.roundedBorder).controlSize(.large)
              .onExitCommand { search = "" }
            if !search.isEmpty {
              Icon("xmark.circle.fill", "清除搜索") { search = "" }
            }
          }.padding(.horizontal, 14).padding(.bottom, 8)
          roomList(tab == 1)
          HStack(spacing: 12) {
            desktopTab(0, "bubble.left.and.bubble.right.fill", "消息", s.total)
            desktopTab(1, "person.2.fill", "好友", pending)
            desktopTab(2, "person.crop.circle", "我", 0)
          }.padding(5).modifier(GlassBar()).padding(.vertical, 12)
        }
        .navigationSplitViewColumnWidth(min: 260, ideal: 300, max: 420)
      } detail: {
        detail.frame(minWidth: 460)
      }.navigationSplitViewStyle(.balanced)
    #endif
  }
  var body: some View {
    Group {
      if s.snapshot == nil {
        Login().onAppear {
          tab = 0
          #if os(iOS)
            scope = "全部"
          #endif
          looking = false
          search = ""
          modal = ""
        }
      } else {
        home
          .onChange(of: s.selected) { _, _ in
            s.rows = []
            s.loadLocal()
            s.writing = [:]
            s.run { try await s.refresh() }
          }
          .sheet(isPresented: Binding(get: { !modal.isEmpty }, set: { if !$0 { modal = "" } })) {
            NavigationStack {
              Group {
                switch modal {
                #if os(iOS)
                  case "外观与主题": AppearanceEditor()
                  case "设置": ChatPreferences()
                  case "我的名片": SocialHome(p: s.me)
                #endif
                case "个人设置": Profile()
                case "会话设置": if let r = s.room { RoomSettings(r: r) }
                case "管理后台": Admin()
                case "加入群聊": JoinGroup()
                default: Contacts(group: modal == "创建群聊")
                }
              }.navigationTitle(modal).toolbar {
                ToolbarItem(placement: .cancellationAction) { Icon("xmark", "关闭") { modal = "" } }
              }
            }.formStyle(.grouped)
              #if os(macOS)
                .frame(width: 520, height: 560)
              #endif
              .overlay(alignment: .bottom) { Feedback() }
          }
      }
    }.overlay(alignment: .bottom) { Feedback() }
  }
}
struct ChatPreferences: View {
  @Environment(Session.self) var s
  var body: some View {
    Form {
      #if os(iOS)
        Section {
          NavigationLink {
            AppearanceEditor()
          } label: {
            Label("外观与主题", systemImage: "paintpalette")
          }
        }
      #endif
      Section {
        #if os(iOS)
          LockSwitch()
        #endif
        Toggle(isOn: Binding(get: { s.typewriter }, set: { s.setTypewriter($0) })) {
          Label("打字机", systemImage: "keyboard")
        }
      } header: {
        Text("输入与隐私")
      } footer: {
        Text("开启后，你和对方可以在私聊中实时看到彼此的草稿。该设置会同步到其他设备。")
      }
      ProAccount()
      #if os(iOS)
        Section("关于 PicoChat") {
          LabeledContent("当前版本", value: "v" + BuildLabel.version)
          LabeledContent("Git Commit") {
            Text(BuildLabel.revision).monospaced().textSelection(.enabled)
          }
        }
      #endif
      Section {
        if let url = URL(string: s.base + "/status") {
          Link(destination: url) { Label("服务状态", systemImage: "waveform.path.ecg") }
        }
      }
    }.navigationTitle("设置")
  }
}
struct Feedback: View {
  @Environment(Session.self) var s
  var body: some View {
    #if os(iOS)
      ZStack {
        if !s.error.isEmpty {
          Button {
            s.error = ""
          } label: {
            HStack(spacing: 10) {
              Image(systemName: "info.circle.fill").foregroundStyle(.teal)
              Text(s.error).font(.subheadline).multilineTextAlignment(.leading)
              Image(systemName: "xmark").font(.caption).foregroundStyle(.secondary)
            }.padding(.horizontal, 18).padding(.vertical, 12).modifier(GlassBar())
          }.buttonStyle(.plain).padding().transition(.move(edge: .bottom).combined(with: .opacity))
            .task(id: s.error) {
              try? await Task.sleep(for: .seconds(4))
              if !Task.isCancelled { s.error = "" }
            }
        }
      }.animation(.spring(duration: 0.3), value: s.error)
    #else
      if !s.error.isEmpty {
        Button(s.error) { s.error = "" }.buttonStyle(.plain).padding().background(
          .regularMaterial, in: Capsule()
        ).padding().task(id: s.error) {
          try? await Task.sleep(for: .seconds(4))
          if !Task.isCancelled { s.error = "" }
        }
      }
    #endif
  }
}
#if os(iOS)
  enum BuildLabel {
    static let version =
      Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "local"
    static let revision =
      Bundle.main.url(forResource: "revision", withExtension: "txt").flatMap {
        try? String(contentsOf: $0, encoding: .utf8)
      } ?? "local"
    static var text: String { "v" + version + " · Git " + revision }
  }
#endif
struct Login: View {
  @Environment(Session.self) var s
  #if os(iOS)
    @Environment(\.picoTint) private var accent
    @Environment(\.colorScheme) private var loginScheme
  #endif
  @State private var register = false
  @State private var name = ""
  @State private var password = ""
  @State private var nick = ""
  @State private var email = ""
  @State private var code = ""
  @State private var config = false
  @State private var busy = false
  var body: some View {
    @Bindable var model = s
    #if os(iOS)
      GeometryReader { bounds in
        ScrollView {
          VStack(alignment: .leading, spacing: 24) {
            HStack(spacing: 14) {
              Image("PicoMark").resizable().frame(width: 60, height: 60).clipShape(
                RoundedRectangle(cornerRadius: 17))
              Text("PicoChat").font(.system(.largeTitle, design: .rounded, weight: .bold))
                .minimumScaleFactor(0.75)
              Spacer(minLength: 0)
              Button {
                config.toggle()
              } label: {
                Image(systemName: "gearshape").frame(width: 44, height: 44)
              }
              .foregroundStyle(config ? accent : Color.secondary).accessibilityLabel(
                "服务器")
            }.padding(.bottom, 12)
            HStack(spacing: 28) {
              ForEach([false, true], id: \.self) { mode in
                Button {
                  register = mode
                } label: {
                  VStack(spacing: 8) {
                    Text(mode ? "注册" : "登录").font(.headline).foregroundStyle(
                      register == mode ? Color.primary : Color.secondary)
                    Capsule().fill(accent).frame(
                      width: register == mode ? 26 : 0, height: 3)
                  }.frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityAddTraits(register == mode ? .isSelected : [])
              }
            }
            VStack(spacing: 0) {
              field("person") { TextField("用户名", text: $name).textContentType(.username) }
              if register {
                Divider().padding(.leading, 42)
                field("person.text.rectangle") {
                  TextField("昵称", text: $nick).textContentType(.nickname)
                }
                Divider().padding(.leading, 42)
                field("envelope") {
                  TextField("邮箱", text: $email).keyboardType(.emailAddress).textContentType(
                    .emailAddress)
                }
              }
              Divider().padding(.leading, 42)
              field("lock") {
                SecureField("密码", text: $password).textContentType(
                  register ? .newPassword : .password
                ).submitLabel(.go).onSubmit(submit)
              }
            }.padding(.horizontal, 16).background(
              Color(uiColor: .secondarySystemGroupedBackground),
              in: RoundedRectangle(cornerRadius: 22))
            if config {
              VStack(spacing: 0) {
                field("server.rack") { TextField("服务器", text: $model.base).keyboardType(.URL) }
                if register {
                  Divider()
                  field("key") { SecureField("管理员注册码（选填）", text: $code) }
                }
              }.padding(.horizontal, 16).background(
                .regularMaterial, in: RoundedRectangle(cornerRadius: 20))
            }
            Button(action: submit) {
              HStack {
                Text(register ? "注册" : "登录").font(.headline)
                Spacer()
                if busy {
                  ProgressView().tint(loginScheme == .dark ? .black : .white)
                } else {
                  Image(systemName: "arrow.right")
                }
              }.padding(.horizontal, 20).frame(minHeight: 54).background(
                accent, in: RoundedRectangle(cornerRadius: 18)
              ).foregroundStyle(loginScheme == .dark ? Color.black : Color.white)
            }.buttonStyle(.plain).disabled(busy)
            HStack {
              if let url = URL(string: s.base + "/status") {
                Link(destination: url) { Label("服务状态", systemImage: "waveform.path.ecg") }
              }
              Spacer()
              Text(BuildLabel.text).monospacedDigit()
            }.font(.caption).foregroundStyle(.secondary)
          }.textFieldStyle(.plain).autocorrectionDisabled().textInputAutocapitalization(.never)
            .animation(reduceMotion ? nil : .easeInOut(duration: 0.2), value: register)
            .animation(reduceMotion ? nil : .easeInOut(duration: 0.2), value: config)
            .padding(26).frame(maxWidth: 440).frame(
              maxWidth: .infinity, minHeight: bounds.size.height)
        }.scrollDismissesKeyboard(.interactively).scrollBounceBehavior(.basedOnSize)
      }.background(Color(uiColor: .systemGroupedBackground).ignoresSafeArea())
    #else
      ZStack {
        LinearGradient(
          colors: [.mint.opacity(0.18), .clear], startPoint: .topLeading, endPoint: .bottomTrailing
        ).ignoresSafeArea()
        GeometryReader { bounds in
          ScrollView {
            VStack(spacing: 16) {
              VStack(spacing: 10) {
                #if os(macOS)
                  Image(nsImage: NSApplication.shared.applicationIconImage).resizable().frame(
                    width: 80, height: 80)
                #else
                  Image(systemName: "message.fill").font(.largeTitle).foregroundStyle(.teal)
                #endif
                Text("PicoChat").font(.largeTitle.bold())
              }.padding(.bottom, 6)
              Picker("", selection: $register) {
                Text("登录").tag(false)
                Text("注册").tag(true)
              }.pickerStyle(.segmented).labelsHidden()
              TextField("用户名", text: $name)
              if register {
                TextField("昵称", text: $nick)
                TextField("邮箱", text: $email)
              }
              SecureField("密码", text: $password).onSubmit(submit)
              if config {
                TextField("服务器", text: $model.base)
                if register { SecureField("管理员注册码（选填）", text: $code) }
              }
              HStack {
                Icon("gearshape", "服务器") { config.toggle() }.foregroundStyle(.secondary)
                Spacer()
                Button(action: submit) {
                  HStack {
                    if busy {
                      ProgressView().controlSize(.small)
                    } else {
                      Text(register ? "注册" : "登录")
                      Image(systemName: "arrow.right")
                    }
                  }.frame(width: 92, height: 24)
                }
                .buttonStyle(.borderedProminent).accessibilityLabel(register ? "注册" : "登录")
                .disabled(
                  busy)
              }
              if let url = URL(string: s.base + "/status") {
                Link(destination: url) { Label("服务状态", systemImage: "waveform.path.ecg") }
              }
            }.controlSize(.large).padding(28).frame(maxWidth: 390)
              .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 28)).padding(
                .horizontal
              )
              .padding(.vertical, 22).frame(maxWidth: .infinity, minHeight: bounds.size.height)
          }.scrollBounceBehavior(.basedOnSize)
        }
      }
    #endif
  }
  #if os(iOS)
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    func field<F: View>(_ symbol: String, @ViewBuilder input: () -> F) -> some View {
      HStack(spacing: 14) {
        Image(systemName: symbol).frame(width: 24).foregroundStyle(.secondary)
        input()
      }.frame(minHeight: 58)
    }
  #endif
  func submit() {
    guard !busy else { return }
    busy = true
    s.run {
      defer { busy = false }
      try await s.login(
        register ? "register" : "login",
        ["name": name, "password": password, "nick": nick, "email": email, "code": code])
    }
  }
}
struct Contacts: View {
  @Environment(Session.self) var s
  @Environment(\.dismiss) var dismiss
  let group: Bool
  @State var query = ""
  @State var selected = Set<Int>()
  @State var found: Person?
  var body: some View {
    Form {
      if group {
        TextField("群聊名称", text: $query)
        ForEach(s.friends) { p in
          Button {
            if !selected.insert(p.uid).inserted { selected.remove(p.uid) }
          } label: {
            HStack {
              PersonRow(p: p)
              Image(systemName: selected.contains(p.uid) ? "checkmark.circle.fill" : "circle")
            }
          }.buttonStyle(.plain)
        }
        Button("创建群聊") {
          s.run {
            try await s.modify("group", ["title": query, "members": Array(selected)])
            dismiss()
          }
        }.disabled(selected.isEmpty)
      } else {
        HStack {
          TextField("用户名 / UID", text: $query).onSubmit(find)
          Icon("magnifyingglass", "搜索", find)
          #if os(iOS)
            FriendScan {
              query = $0
              find()
            }
          #endif
        }
        if let p = found {
          HStack {
            PersonRow(p: p)
            Icon("person.badge.plus", "发送申请") {
              s.run {
                try await s.modify("request", ["uid": p.uid])
                dismiss()
              }
            }
          }
        }
        ForEach(s.snapshot?.requests ?? [], id: \.self) { uid in
          HStack {
            PersonRow(p: s.user(uid))
            Icon("checkmark", "同意") { respond(uid, true) }
            Icon("xmark", "拒绝") { respond(uid, false) }
          }
        }
      }
    }
  }
  func find() {
    s.run {
      found = try JSONDecoder().decode(Person.self, from: await s.call("find", ["q": query]))
    }
  }
  func respond(_ uid: Int, _ yes: Bool) {
    s.run { try await s.modify("respond", ["uid": uid, "accept": yes]) }
  }
}
struct Profile: View {
  @Environment(Session.self) var s
  @Environment(\.dismiss) var dismiss
  @State var nick = ""
  @State var bio = ""
  @State var invisible = false
  @State var pic: PhotosPickerItem?
  #if os(iOS)
    @State private var preview: Data?
    @State private var updating = false
    @State private var target = ""
  #endif
  @State var backup = Backup()
  @State var saving = false
  @State var loading = false
  var body: some View {
    Form {
      #if os(macOS)
        Section("偏好设置") {
          NavigationLink {
            ChatPreferences()
          } label: {
            Label("设置", systemImage: "gearshape")
          }
        }
      #endif
      #if os(iOS)
        Section {
          let profilePerson = s.me
          VStack(spacing: 9) {
            PhotosPicker(selection: $pic, matching: .images) {
              ZStack(alignment: .bottomTrailing) {
                if let preview, let image = UIImage(data: preview) {
                  Image(uiImage: image).resizable().scaledToFill().frame(width: 92, height: 92)
                    .clipShape(Circle())
                } else {
                  Avatar(p: profilePerson, size: 92)
                }
                Image(systemName: "camera.fill").font(.caption.bold()).foregroundStyle(.white)
                  .padding(9).background(Color(red: 0.03, green: 0.49, blue: 0.44), in: Circle())
                  .overlay(
                    Circle().stroke(Color(uiColor: .systemGroupedBackground), lineWidth: 3))
              }
            }.buttonStyle(.plain).accessibilityLabel("更换头像")
            HStack(spacing: 4) {
              Text(nick.isEmpty ? s.me.nick : nick).font(.title2.bold())
              BadgeStrip(person: s.me, size: 20)
            }
            Text("@" + s.me.name + " · " + String(s.me.uid)).font(.subheadline).foregroundStyle(
              .secondary)
            if !bio.isEmpty { Text(bio).font(.callout).multilineTextAlignment(.center) }
            HStack(spacing: 26) {
              Button {
                target = "我的名片"
              } label: {
                Label("我的名片", systemImage: "qrcode")
              }
              Button {
                target = "我的徽章"
              } label: {
                Label("我的徽章", systemImage: "rosette")
              }
            }.font(.subheadline.weight(.medium)).buttonStyle(.borderless).padding(.top, 6)
          }.frame(maxWidth: .infinity).padding(.vertical, 6)
        }.listRowBackground(Color.clear).listRowSeparator(.hidden)
        Section("编辑资料") {
          LabeledContent("昵称") { TextField("昵称", text: $nick).multilineTextAlignment(.trailing) }
          LabeledContent("签名") {
            TextField("未设置", text: $bio, axis: .vertical).lineLimit(1...4).multilineTextAlignment(
              .trailing)
          }
          if let email = s.me.email { LabeledContent("邮箱", value: email).textSelection(.enabled) }
          Toggle("隐身", isOn: $invisible)
        }.textFieldStyle(.plain)
      #else
        Section("个人资料") {
          PersonRow(p: s.me)
          NavigationLink {
            MyBadges()
          } label: {
            Label("我的徽章", systemImage: "rosette")
          }
          Text(s.me.email ?? "").foregroundStyle(.secondary)
          PhotosPicker(selection: $pic, matching: .images) {
            Label(pic == nil ? "头像" : "已选择", systemImage: "photo")
          }
          TextField("昵称", text: $nick)
          TextField("签名", text: $bio)
          Toggle("隐身", isOn: $invisible)
          Button("保存") {
            s.run {
              var body: [String: Any] = ["nick": nick, "bio": bio, "invisible": invisible]
              if let pic {
                body["avatar"] = try await pic.avatarJPEG().base64EncodedString()
              }
              try await s.modify("profile", body)
              dismiss()
            }
          }
        }
      #endif
      Section("聊天记录") {
        Button {
          s.run {
            backup.data = try await s.call("export")
            saving = true
          }
        } label: {
          Label("导出", systemImage: "square.and.arrow.up")
        }
        Button {
          loading = true
        } label: {
          Label("导入", systemImage: "square.and.arrow.down")
        }
      }
      Button("退出登录", role: .destructive) {
        s.run {
          _ = try? await s.call("logout")
          dismiss()
          s.reset()
        }
      }
    }
    #if os(iOS)
      .navigationBarTitleDisplayMode(.inline)
      .scrollDismissesKeyboard(.interactively)
      .navigationDestination(
        isPresented: Binding(get: { !target.isEmpty }, set: { if !$0 { target = "" } })
      ) {
        if target == "我的名片" { SocialHome(p: s.me) } else { MyBadges() }
      }
      .task(id: pic) {
        preview = nil
        guard let pic else { return }
        do {
          let data = try await pic.avatarJPEG()
          if !Task.isCancelled { preview = data }
        } catch {
          if !Task.isCancelled {
            s.error = error.localizedDescription
            self.pic = nil
          }
        }
      }
      .toolbar {
        ToolbarItem(placement: .confirmationAction) {
          Button("保存") {
            updating = true
            s.run {
              defer { updating = false }
              var data: [String: Any] = ["nick": nick, "bio": bio, "invisible": invisible]
              if let preview { data["avatar"] = preview.base64EncodedString() }
              try await s.modify("profile", data)
              dismiss()
            }
          }.disabled(updating || nick.isEmpty || (pic != nil && preview == nil))
        }
      }
    #endif
    .onChange(of: s.me.uid, initial: true) { _, _ in
      nick = s.me.nick
      bio = s.me.bio
      invisible = s.me.invisible ?? false
    }
    .fileExporter(
      isPresented: $saving, document: backup, contentType: .json, defaultFilename: "PicoChat"
    ) { if case .failure(let e) = $0 { s.error = e.localizedDescription } }
    .fileImporter(isPresented: $loading, allowedContentTypes: [.json]) { result in
      s.run {
        let url = try result.get()
        let access = url.startAccessingSecurityScopedResource()
        defer { if access { url.stopAccessingSecurityScopedResource() } }
        guard
          let data = try JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any]
        else { throw Failure(errorDescription: "备份无效") }
        try await s.modify("import", data)
        s.error = "导入完成"
      }
    }
  }
}
struct Admin: View {
  @Environment(Session.self) var s
  @State var panel: Dashboard?
  @State var target: Person?
  var body: some View {
    List {
      if let p = panel {
        HStack {
          Label(String(p.people.count), systemImage: "person")
          Label(String(p.groups), systemImage: "person.3")
          Label(String(p.messages), systemImage: "message")
        }
        ForEach(p.people) { u in
          HStack {
            PersonRow(p: u)
            Icon("rosette", "徽章") { target = u }.buttonStyle(.borderless)
            if u.admin != true {
              Icon(u.banned == true ? "lock.open" : "lock", "停用或恢复") {
                load(["cmd": "ban", "uid": u.uid])
              }.buttonStyle(.borderless)
            }
          }
        }
      }
    }.onAppear { load([:]) }.sheet(item: $target) { p in
      NavigationStack {
        BadgeChooser(
          ids: PicoBadge.allCases.map(\.rawValue), selected: p.ownedBadges ?? [], admin: true
        ) { ids in
          let data = try await s.call("admin", ["cmd": "badges", "uid": p.uid, "badges": ids])
          panel = try JSONDecoder().decode(Dashboard.self, from: data)
          try await s.refresh()
          target = nil
        }.navigationTitle(p.nick + " · 徽章").toolbar {
          ToolbarItem(placement: .cancellationAction) { Button("取消") { target = nil } }
        }
      }.presentationDetents([.medium, .large])
    }
  }
  func load(_ body: [String: Any]) {
    s.run { panel = try JSONDecoder().decode(Dashboard.self, from: await s.call("admin", body)) }
  }
}

struct GlassBar: ViewModifier {
  func body(content: Content) -> some View {
    if #available(macOS 26, iOS 26, *) {
      content.glassEffect(.regular, in: Capsule())
    } else {
      content.background(.regularMaterial, in: Capsule())
    }
  }
}

struct MessageGlass: ViewModifier {
  var outgoing = false
  var bare = false
  var radius: CGFloat = 18
  var backdrop: String? = nil
  @Environment(\.colorScheme) private var scheme
  @Environment(\.accessibilityReduceTransparency) private var reduce
  #if os(iOS)
    @Environment(\.picoTint) private var accent
  #endif
  private var color: Color {
    #if os(iOS)
      if outgoing { return accent.opacity(scheme == .dark ? 0.29 : 0.19) }
    #endif
    guard let hex = backdrop, let n = Int(hex.dropFirst(), radix: 16) else {
      return outgoing ? Color.mint.opacity(0.24) : Color.clear
    }
    let light = ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) > 128000
    let weight = light == (scheme == .dark) ? 0.46 : 0.24
    if outgoing { return (scheme == .dark ? Color.teal : Color.mint).opacity(weight) }
    return (scheme == .dark ? Color.black : Color.white).opacity(weight)
  }
  func body(content: Content) -> some View {
    let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
    let tint = color
    if bare {
      content
    } else if reduce {
      content.background(tint, in: shape).background(
        scheme == .dark ? Color.black : Color.white, in: shape)
    } else if #available(iOS 26, macOS 26, *) {
      content.glassEffect(.regular.tint(tint), in: shape)
    } else {
      content.background(tint, in: shape).background(.regularMaterial, in: shape)
    }
  }
}

enum PicoFeedback {
  static func tap() {
    #if os(iOS)
      UIImpactFeedbackGenerator(style: .light).impactOccurred()
    #endif
  }
}
#if os(iOS)
  struct ProfileAvatar: View {
    let person: Person
    let size: CGFloat
    let pat: () -> Void
    @Namespace private var source
    @State private var show = false
    @Environment(\.accessibilityReduceMotion) var reduce
    var body: some View {
      Group {
        if #available(iOS 18, *), !reduce {
          avatar.matchedTransitionSource(id: person.uid, in: source).sheet(isPresented: $show) {
            page.navigationTransition(.zoom(sourceID: person.uid, in: source))
          }
        } else {
          avatar.sheet(isPresented: $show) { page }
        }
      }
    }
    var avatar: some View {
      Avatar(p: person, size: size).contentShape(Circle()).onTapGesture(count: 2) {
        PicoFeedback.tap()
        pat()
      }.onTapGesture {
        PicoFeedback.tap()
        show = true
      }.accessibilityLabel(person.nick + " 的主页").accessibilityAddTraits(.isButton)
        .accessibilityAction { show = true }.accessibilityAction(named: "拍一拍") { pat() }
    }
    var page: some View {
      NavigationStack {
        SocialHome(p: person).toolbar {
          ToolbarItem(placement: .confirmationAction) { Button("完成") { show = false } }
        }
      }
    }
  }
#endif

#if os(iOS)
  private struct ThreadRow: View {
    @Environment(Session.self) private var s
    let r: Room, friend: Bool
    @AppStorage("pico.dense") private var dense = false
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.picoTint) private var accent
    private var preview: String {
      if friend { return "@" + s.peer(r).name }
      if r.last.isEmpty { return r.owner == nil ? s.peer(r).status : "\(r.members.count) 位成员" }
      let sender = r.owner != nil ? r.lastFrom.map { s.member($0, r) + "：" } ?? "" : ""
      return sender + r.last.replacingOccurrences(of: "\n", with: " ")
    }
    var body: some View {
      HStack(spacing: 14) {
        RoomPortrait(room: r, size: dense ? 40 : 52)
          .overlay(alignment: .bottomTrailing) {
            if r.owner == nil && s.peer(r).status == "在线" {
              Circle().fill(.green).frame(width: 12, height: 12).overlay(
                Circle().stroke(Color(uiColor: .secondarySystemGroupedBackground), lineWidth: 2)
              ).accessibilityLabel("在线")
            }
          }
        VStack(alignment: .leading, spacing: 6) {
          HStack(spacing: 6) {
            Text(s.title(r)).font(.headline).lineLimit(typeSize.isAccessibilitySize ? 2 : 1)
            if r.owner == nil { BadgeStrip(person: s.peer(r), size: 16) }
            if !friend && r.pref?.pin == true {
              Image(systemName: "pin.fill").font(.caption2).foregroundStyle(.tint)
                .accessibilityLabel("已置顶")
            }
            Spacer(minLength: 2)
            if !friend && r.time > 0 {
              let date = Date(timeIntervalSince1970: r.time / 1000)
              Text(
                Calendar.current.isDateInToday(date)
                  ? date.formatted(date: .omitted, time: .shortened)
                  : Calendar.current.isDateInYesterday(date)
                    ? "昨天" : date.formatted(.dateTime.month(.twoDigits).day(.twoDigits))
              ).font(.caption.monospacedDigit()).foregroundStyle(.secondary).fixedSize()
            }
          }
          HStack(spacing: 6) {
            Text(preview).font(.subheadline).lineLimit(
              typeSize.isAccessibilitySize ? 3 : dense ? 1 : 2
            ).foregroundStyle(!friend && (r.unread ?? 0) > 0 ? .primary : .secondary)
            Spacer(minLength: 0)
            if !friend {
              if r.pref?.quiet == true {
                Image(systemName: "bell.slash.fill").foregroundStyle(.secondary).font(.caption)
                  .accessibilityLabel("免打扰")
              }
              if let n = r.unread, n > 0 {
                Text(n > 99 ? "99+" : String(n)).font(.caption.bold().monospacedDigit())
                  .contentTransition(.numericText()).animation(
                    reduceMotion ? nil : .snappy, value: n
                  )
                  .foregroundStyle(.white).padding(.horizontal, 5).frame(
                    minWidth: 19, minHeight: 19
                  ).background(r.pref?.quiet == true ? Color.gray : Color.red, in: Capsule())
                  .fixedSize().accessibilityLabel("未读 \(n) 条")
              }
            }
          }
        }
      }
    }
  }
  struct RoomPortrait: View {
    @Environment(Session.self) private var s
    let room: Room, size: CGFloat
    var body: some View {
      if let url = room.avatar, !url.isEmpty {
        Avatar(p: Person(uid: 0, nick: room.title ?? "", avatar: url), size: size)
      } else if room.owner == nil {
        let p = s.peer(room)
        Avatar(p: p, size: size).overlay(alignment: .bottomTrailing) {
          if p.status == "在线" {
            Circle().fill(.green).frame(width: 13, height: 13).overlay(
              Circle().stroke(.background, lineWidth: 2)
            ).accessibilityLabel("在线")
          }
        }
      } else {
        let members = Array(room.members.prefix(4))
        ZStack {
          RoundedRectangle(cornerRadius: size * 0.3).fill(Color.teal.opacity(0.09))
          if members.count < 2 {
            Image(systemName: "person.3.fill").foregroundStyle(.teal)
          } else {
            let rows =
              members.count == 3
              ? [[members[0]], Array(members.suffix(2))]
              : members.count == 2
                ? [members] : [Array(members.prefix(2)), Array(members.suffix(2))]
            VStack(spacing: 1) {
              ForEach(rows.indices, id: \.self) { i in
                HStack(spacing: 1) {
                  ForEach(rows[i], id: \.self) { id in Avatar(p: s.user(id), size: size * 0.43) }
                }
              }
            }
          }
        }.frame(width: size, height: size).accessibilityHidden(true)
      }
    }
  }
#endif

#if os(iOS)
  private struct PicoTintKey: EnvironmentKey { static let defaultValue = Color.teal }
  extension EnvironmentValues {
    var picoTint: Color {
      get { self[PicoTintKey.self] }
      set { self[PicoTintKey.self] = newValue }
    }
  }
  private enum Palette: String, CaseIterable {
    case lagoon = "青屿"
    case iris = "鸢尾"
    case blue = "深海"
    case rose = "蔷薇"
    case amber = "琥珀"
    case slate = "岩灰"
    func color(_ dark: Bool) -> Color {
      let pair: (String, String)
      switch self {
      case .lagoon: pair = ("#007266", "#64DBCA")
      case .iris: pair = ("#6543B4", "#CFB9FF")
      case .blue: pair = ("#205BB1", "#A6C8FF")
      case .rose: pair = ("#A23160", "#FFB0CC")
      case .amber: pair = ("#8D5100", "#FFBA70")
      case .slate: pair = ("#455568", "#BDCCDF")
      }
      return Color(pico: dark ? pair.1 : pair.0)
    }
  }
  private struct PicoAppearance: ViewModifier {
    @AppStorage("pico.appearance") var mode = "auto"
    @AppStorage("pico.palette") var palette = Palette.lagoon
    @Environment(\.colorScheme) var scheme
    func body(content: Content) -> some View {
      let style: ColorScheme? = mode == "auto" ? nil : mode == "dark" ? .dark : .light
      let tint = palette.color((style ?? scheme) == .dark)
      content.preferredColorScheme(style).tint(tint).environment(\.picoTint, tint)
    }
  }
  private struct AppearanceEditor: View {
    @AppStorage("pico.appearance") var mode = "auto"
    @AppStorage("pico.palette") var palette = Palette.lagoon
    @AppStorage("pico.dense") var dense = false
    @Environment(\.colorScheme) var scheme
    var body: some View {
      Form {
        Section {
          VStack(spacing: 12) {
            Text("周末一起看展吗？").padding(12).modifier(MessageGlass()).frame(
              maxWidth: .infinity, alignment: .leading)
            Text("好呀，下午见！").padding(12).modifier(MessageGlass(outgoing: true)).frame(
              maxWidth: .infinity, alignment: .trailing)
          }.padding(.vertical, 10).accessibilityElement(children: .ignore).accessibilityLabel(
            "对话预览")
        }.listRowBackground(palette.color(scheme == .dark).opacity(0.09))
        Section("显示模式") {
          Picker("显示模式", selection: $mode) {
            Text("跟随系统").tag("auto")
            Text("浅色").tag("light")
            Text("深色").tag("dark")
          }.pickerStyle(.segmented)
        }
        Section("主题色") {
          LazyVGrid(columns: [GridItem(.adaptive(minimum: 75), spacing: 12)], spacing: 18) {
            ForEach(Palette.allCases, id: \.self) { item in
              Button {
                palette = item
              } label: {
                VStack(spacing: 6) {
                  Circle().fill(item.color(scheme == .dark).gradient).frame(width: 44, height: 44)
                    .overlay {
                      if item == palette {
                        Image(systemName: "checkmark").bold().foregroundStyle(
                          scheme == .dark ? .black : .white)
                      }
                    }
                  Text(item.rawValue).font(.caption).foregroundStyle(.primary)
                }.frame(maxWidth: .infinity)
              }.buttonStyle(.plain).accessibilityAddTraits(palette == item ? .isSelected : [])
            }
          }.padding(.vertical, 10)
        }
        Section("会话列表") { Toggle("紧凑排列", isOn: $dense) }
      }.navigationTitle("外观与主题").navigationBarTitleDisplayMode(.inline).sensoryFeedback(
        .selection, trigger: palette)
    }
  }
#endif

private enum PicoBadge: String, CaseIterable {
  case picodev, tester, bot
  var label: String {
    switch self {
    case .picodev: "PicoDev"
    case .tester: "Tester"
    case .bot: "Bot"
    }
  }
  func image(_ size: CGFloat) -> some View {
    Image("badge-" + rawValue).renderingMode(.original).resizable().scaledToFit().frame(
      width: size, height: size
    ).accessibilityLabel(label)
  }
}
struct BadgeStrip: View {
  let person: Person
  var size: CGFloat = 18
  var body: some View {
    let ids =
      person.wornBadges ?? PicoBadge.allCases.filter { $0.label == person.badge }.map(\.rawValue)
    if !ids.isEmpty {
      HStack(spacing: 4) {
        ForEach(ids, id: \.self) { id in if let item = PicoBadge(rawValue: id) { item.image(size) }
        }
      }.fixedSize().padding(.leading, 3)
    }
  }
}
private struct MyBadges: View {
  @Environment(Session.self) var s
  @Environment(\.dismiss) private var dismiss
  var body: some View {
    BadgeChooser(ids: s.me.ownedBadges ?? [], selected: s.me.wornBadges ?? [], admin: false) {
      ids in
      try await s.modify("wearBadges", ["badges": ids])
      dismiss()
    }.id(s.me.ownedBadges).navigationTitle("我的徽章")
  }
}
private struct BadgeChooser: View {
  let ids: [String]
  @State var selected: [String]
  let admin: Bool
  let save: ([String]) async throws -> Void
  @State private var busy = false
  @State private var error = ""
  var body: some View {
    List {
      if ids.isEmpty {
        Label("暂未获得徽章", systemImage: "rosette").foregroundStyle(.secondary)
      } else {
        Section(admin ? "拥有的徽章" : "佩戴的徽章") {
          ForEach(ids, id: \.self) { id in
            if let entry = PicoBadge(rawValue: id) {
              Button {
                if selected.contains(id) {
                  selected.removeAll { $0 == id }
                } else {
                  selected.append(id)
                }
              } label: {
                HStack(spacing: 14) {
                  entry.image(42).accessibilityHidden(true)
                  Text(entry.label).foregroundStyle(.primary)
                  Spacer()
                  Image(systemName: selected.contains(id) ? "checkmark.circle.fill" : "circle")
                    .font(.title2).foregroundStyle(
                      selected.contains(id) ? AnyShapeStyle(.tint) : AnyShapeStyle(.secondary))
                }.contentShape(Rectangle())
              }.buttonStyle(.plain).accessibilityAddTraits(selected.contains(id) ? .isSelected : [])
            }
          }
        }.sensoryFeedback(.selection, trigger: selected)
        if !admin { Button("全部摘下") { selected = [] } }
      }
      if !error.isEmpty { Text(error).foregroundStyle(.red) }
    }.disabled(busy)
      .toolbar {
        if !ids.isEmpty {
          ToolbarItem(placement: .confirmationAction) {
            Button("保存") {
              busy = true
              Task { @MainActor in
                defer { busy = false }
                do { try await save(selected) } catch { self.error = error.localizedDescription }
              }
            }.disabled(busy)
          }
        }
      }
  }
}
