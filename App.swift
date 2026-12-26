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
      }.environment(session).tint(
        scheme == .dark
          ? Color(red: 0.21, green: 0.78, blue: 0.69) : Color(red: 0.03, green: 0.5, blue: 0.44)
      ).textFieldStyle(.roundedBorder)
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
          Text(p.badge).foregroundStyle(.teal).font(.caption)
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
    @State private var unreadOnly = false
    @FocusState private var finding: Bool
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
        if !friends && !hidden && unreadOnly && (r.unread ?? 0) == 0 { return false }
      #endif
      return
        (friends
        ? r.owner == nil && (category.isEmpty || r.pref?.category == category)
        : (r.pref?.hidden ?? false) == hidden)
        && (!looking || category.isEmpty || r.pref?.category == category)
        && (search.isEmpty || s.title(r).localizedCaseInsensitiveContains(search)
          || (r.owner == nil && s.peer(r).name.localizedCaseInsensitiveContains(search)))
    }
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
      if looking {
        HStack {
          Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
          TextField("搜索", text: $search)
            #if os(iOS)
              .focused($finding).onAppear { finding = true }.textInputAutocapitalization(.never)
              .autocorrectionDisabled().textFieldStyle(.plain)
            #endif
          Icon("xmark.circle.fill", "关闭搜索") {
            search = ""
            looking = false
            if !friends { category = "" }
          }
        }
      }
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
          .listRowInsets(EdgeInsets(top: 12, leading: 18, bottom: 12, trailing: 14))
          .alignmentGuide(.listRowSeparatorLeading) { _ in 66 }
        #endif
        .listRowBackground(!friends && r.pref?.pin == true ? Color.teal.opacity(0.08) : nil)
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
      if items.isEmpty && !search.isEmpty {
        ContentUnavailableView("无匹配结果", systemImage: "magnifyingglass").allowsHitTesting(false)
      } else if items.isEmpty && !looking && (!friends || pending == 0) {
        #if os(iOS)
          if unreadOnly && !friends && !hidden {
            ContentUnavailableView {
              Label("没有未读消息", systemImage: "checkmark.bubble")
            } actions: {
              Button("显示全部") { unreadOnly = false }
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
      .listStyle(.plain).scrollDismissesKeyboard(.interactively)
      .navigationTitle(friends ? "好友" : (hidden ? "隐藏会话" : ""))
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        if !friends && !hidden {
          ToolbarItem(placement: .topBarLeading) {
            Button {
              unreadOnly.toggle()
            } label: {
              Image(
                systemName: unreadOnly
                  ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle"
              ).contentTransition(.symbolEffect(.replace))
            }
            .accessibilityLabel(unreadOnly ? "显示全部会话" : "只看未读")
            .sensoryFeedback(.selection, trigger: unreadOnly)
          }
        }
        ToolbarItemGroup(placement: .topBarTrailing) {
          Button(looking ? "完成" : "搜索", systemImage: looking ? "checkmark" : "magnifyingglass") {
            looking.toggle()
            search = ""
            if !friends { category = "" }
          }.labelStyle(.iconOnly)
          plusMenu
        }
      }
    #endif
  }
  @ViewBuilder private var detail: some View {
    if let r = s.room {
      Chat(r: r, settings: { modal = "会话设置" }, columns: $columns).id(r.id)
    } else {
      VStack(spacing: 12) {
        Image(systemName: "bubble.left.and.bubble.right.fill").font(.system(size: 48))
          .foregroundStyle(.teal.opacity(0.5))
        Text("PicoChat").font(.title2.bold()).foregroundStyle(.secondary)
      }
    }
  }
  #if os(iOS)
    private func stack(_ friends: Bool) -> some View {
      let index = friends ? 1 : 0
      return NavigationStack(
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
                    if !s.me.badge.isEmpty {
                      Text(s.me.badge).font(.caption).foregroundStyle(.tint)
                    }
                  }
                  Text("@" + s.me.name).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
                  if !s.me.bio.isEmpty { Text(s.me.bio).font(.callout).lineLimit(2) }
                }
                Spacer(minLength: 0)
                Image(systemName: "square.and.pencil").foregroundStyle(.tint).font(.title3)
              }.padding(.vertical, 12).contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityHint("编辑个人资料")
          }.listRowBackground(Color.clear)
          Section {
            NavigationLink {
              SocialHome(p: s.me).navigationTitle("我的名片").navigationBarTitleDisplayMode(.inline)
            } label: {
              Label("我的名片", systemImage: "qrcode")
            }
            MessageLibrary()
          }
          Section {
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
            unreadOnly = false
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
struct Login: View {
  @Environment(Session.self) var s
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
              .buttonStyle(.borderedProminent).accessibilityLabel(register ? "注册" : "登录").disabled(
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
  }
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
      Section("个人资料") {
        #if os(iOS)
          NavigationLink("个人主页 · 好友码") { SocialHome(p: s.me) }
        #endif
        PersonRow(p: s.me)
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
    }.onAppear {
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
  @State var badge = ""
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
            if u.admin != true {
              Icon("rosette", "徽章") {
                target = u
                badge = u.badge
              }
              Icon(u.banned == true ? "lock.open" : "lock", "停用或恢复") {
                load(["cmd": "ban", "uid": u.uid])
              }
            }
          }
        }
      }
    }.onAppear { load([:]) }.sheet(item: $target) { p in
      VStack(spacing: 18) {
        TextField("徽章", text: $badge)
        HStack {
          Button("取消") { target = nil }
          Button("保存") {
            load(["cmd": "badge", "uid": p.uid, "badge": badge])
            target = nil
          }.buttonStyle(.borderedProminent)
        }
      }.padding(24).presentationDetents([.medium])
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
  private var color: Color {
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
    private var preview: String {
      if friend { return "@" + s.peer(r).name }
      if r.last.isEmpty { return r.owner == nil ? s.peer(r).status : "\(r.members.count) 位成员" }
      let sender = r.owner != nil ? r.lastFrom.map { s.member($0, r) + "：" } ?? "" : ""
      return sender + r.last.replacingOccurrences(of: "\n", with: " ")
    }
    var body: some View {
      HStack(spacing: 14) {
        RoomPortrait(room: r, size: 52)
        VStack(alignment: .leading, spacing: 6) {
          HStack(spacing: 6) {
            Text(s.title(r)).font(.headline).lineLimit(1)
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
            Text(preview).font(.subheadline).lineLimit(1).foregroundStyle(.secondary)
            Spacer(minLength: 0)
            if !friend {
              if r.pref?.quiet == true {
                Image(systemName: "bell.slash.fill").foregroundStyle(.secondary).font(.caption)
                  .accessibilityLabel("免打扰")
              }
              if let n = r.unread, n > 0 {
                Text(n > 99 ? "99+" : String(n)).font(.caption.bold().monospacedDigit())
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
