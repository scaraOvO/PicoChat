import PhotosUI
import SwiftUI

@main struct PicoChatApp: App {
  @State private var session = Session()
  var body: some Scene {
    WindowGroup {
      Root().environment(session).tint(Color(red: 0.03, green: 0.5, blue: 0.44))
        #if os(macOS)
          .frame(minWidth: 780, minHeight: 560)
        #endif
    }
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
    Button(action: action) { Image(systemName: symbol).frame(minWidth: 24, minHeight: 24) }
      .accessibilityLabel(title).help(title).buttonStyle(.borderless)
  }
}
struct Avatar: View {
  @Environment(Session.self) var s
  let p: Person
  var size: CGFloat = 40
  var body: some View {
    ZStack {
      Circle().fill(.teal.opacity(0.14))
      Text(String(p.nick.prefix(1))).foregroundStyle(.teal).font(
        .system(size: size * 0.42, weight: .medium))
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
  @State private var looking = false
  private var pending: Int { s.snapshot?.requests.count ?? 0 }
  private var plusMenu: some View {
    Menu {
      Button("搜索", systemImage: "magnifyingglass") {
        looking.toggle()
        search = ""
      }
      Button("添加好友", systemImage: "person.badge.plus") { modal = "添加好友" }
      Button("创建群聊", systemImage: "person.3") { modal = "创建群聊" }
      if s.me.admin == true {
        Button("管理后台", systemImage: "shield") { modal = "管理后台" }
      }
    } label: {
      Image(systemName: "plus").font(.title3).frame(width: 28, height: 28)
    }
    .accessibilityLabel("更多操作")
  }
  private func roomList(_ friends: Bool) -> some View {
    let filtered = s.rooms.filter { r in
      (!friends || r.owner == nil)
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
      if looking {
        HStack {
          Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
          TextField("搜索", text: $search).textFieldStyle(.plain)
          Icon("xmark.circle.fill", "关闭搜索") {
            search = ""
            looking = false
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
          HStack(spacing: 12) {
            if r.owner != nil {
              Image(systemName: "person.3.fill").frame(width: 40, height: 40).background(
                .teal.opacity(0.18), in: Circle())
            } else {
              Avatar(p: s.peer(r))
            }
            VStack(alignment: .leading, spacing: 5) {
              Text(s.title(r)).font(.headline).lineLimit(1)
              Text(
                friends
                  ? s.peer(r).status
                  : (r.last.isEmpty ? (r.title == nil ? s.peer(r).status : "群聊") : r.last)
              )
              .font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
            }
            Spacer()
            if !friends {
              Text(Date(timeIntervalSince1970: r.time / 1000), style: .time).font(.caption2)
                .foregroundStyle(.secondary)
            }
          }.padding(.vertical, 5)
        }
      }
    }
    .overlay {
      if items.isEmpty && !looking && (!friends || pending == 0) {
        Icon("person.badge.plus", "添加好友") { modal = "添加好友" }.font(.largeTitle)
      }
    }
    .navigationTitle(friends ? "好友" : "PicoChat")
    .toolbar {
      ToolbarItem(placement: .primaryAction) { plusMenu }
      #if os(macOS)
        ToolbarItem { Icon("person.crop.circle", "我") { modal = "个人设置" } }
      #endif
    }
  }
  @ViewBuilder private var detail: some View {
    if let r = s.room {
      Chat(r: r, settings: { modal = "会话设置" }).id(r.id)
    } else {
      Image(systemName: "bubble.left.and.bubble.right.fill").font(.system(size: 64))
        .foregroundStyle(.teal.opacity(0.25))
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
              HStack {
                PersonRow(p: s.me)
                Image(systemName: "chevron.right").font(.caption).foregroundStyle(.secondary)
              }.padding(.vertical, 8)
            }.buttonStyle(.plain)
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
  @ViewBuilder private var home: some View {
    #if os(iOS)
      TabView(selection: $tab) {
        stack(false).tabItem {
          Image(systemName: "bubble.left.and.bubble.right").accessibilityLabel("消息")
        }.tag(0)
        stack(true).tabItem { Image(systemName: "person.2").accessibilityLabel("好友") }.badge(
          pending
        ).tag(1)
        mePage.tabItem { Image(systemName: "person.crop.circle").accessibilityLabel("我") }.tag(2)
      }.onChange(of: tab) { _, _ in
        s.selected = nil
        looking = false
        search = ""
      }
    #else
      NavigationSplitView {
        roomList(false)
      } detail: {
        detail
      }
    #endif
  }
  var body: some View {
    Group {
      if s.snapshot == nil {
        Login().onAppear {
          tab = 0
          looking = false
          search = ""
          modal = ""
        }
      } else {
        home
          .onChange(of: s.selected) { _, _ in
            s.rows = []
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
        Toggle(isOn: Binding(get: { s.typewriter }, set: { s.setTypewriter($0) })) {
          Label("打字机", systemImage: "keyboard")
        }
      } footer: {
        Text("开启后，你和对方可以在私聊中实时看到彼此的草稿。仅对本设备上的当前账号生效。")
      }
    }.navigationTitle("设置")
  }
}
struct Feedback: View {
  @Environment(Session.self) var s
  var body: some View {
    if !s.error.isEmpty {
      Button(s.error) { s.error = "" }.buttonStyle(.plain).padding().background(
        .regularMaterial, in: Capsule()
      ).padding().task(id: s.error) {
        try? await Task.sleep(for: .seconds(4))
        if !Task.isCancelled { s.error = "" }
      }
    }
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
      ScrollView {
        VStack(spacing: 17) {
          HStack {
            Image(systemName: "message.fill").foregroundStyle(.teal)
            Text("PicoChat")
          }.font(.largeTitle.bold()).padding()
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
            Icon("gearshape", "服务器") { config.toggle() }
            Spacer()
            Button(action: submit) { Image(systemName: "arrow.right").frame(width: 88, height: 28) }
              .buttonStyle(.borderedProminent).accessibilityLabel(register ? "注册" : "登录").disabled(
                busy)
          }
        }.textFieldStyle(PicoField()).controlSize(.large).padding(28).frame(maxWidth: 390)
          .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 28)).padding(.horizontal)
          .padding(.vertical, 60).frame(maxWidth: .infinity)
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
      Section {
        #if os(macOS)
          NavigationLink("设置") { ChatPreferences() }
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
            if let data = try await pic?.loadTransferable(type: Data.self) {
              #if os(iOS)
                guard let image = UIImage(data: data),
                  let jpg = image.jpegData(compressionQuality: 0.55)
                else { throw Failure(errorDescription: "图片无效") }
              #else
                guard let bitmap = NSBitmapImageRep(data: data),
                  let jpg = bitmap.representation(
                    using: .jpeg, properties: [.compressionFactor: 0.55])
                else { throw Failure(errorDescription: "图片无效") }
              #endif
              body["avatar"] = jpg.base64EncodedString()
            }
            try await s.modify("profile", body)
            dismiss()
          }
        }
      }
      Section {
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
    }.onAppear { load([:]) }.alert(
      "徽章", isPresented: Binding(get: { target != nil }, set: { if !$0 { target = nil } }),
      presenting: target
    ) { p in
      TextField("徽章", text: $badge)
      Button("保存") { load(["cmd": "badge", "uid": p.uid, "badge": badge]) }
      Button("取消", role: .cancel) {}
    }
  }
  func load(_ body: [String: Any]) {
    s.run { panel = try JSONDecoder().decode(Dashboard.self, from: await s.call("admin", body)) }
  }
}
struct PicoField: TextFieldStyle {
  func _body(configuration: TextField<Self._Label>) -> some View {
    configuration.textFieldStyle(.plain).padding(.horizontal, 14).padding(.vertical, 12).background(
      .background, in: RoundedRectangle(cornerRadius: 12))
  }
}
