use super::*;
use crate::audio::Action;
use base64::{Engine, engine::general_purpose::STANDARD};

#[derive(Default)]
pub(super) struct Tools {
    pub data: V,
    pub mood: usize,
    pub badges: Option<Vec<V>>,
    pub locked: bool,
    pub recording: Option<Instant>,
    pub spoiler: bool,
    pub due: i64,
    pub mentions: Vec<i64>,
    pub revealed: HashSet<String>,
    pub playing: String,
    pub invites: HashSet<i64>,
    pub location: V,
    pub results: V,
    pub pin_enabled: bool,
    pub files: Vec<V>,
    pub more: bool,
    pub pending: Option<(&'static str, V)>,
}

impl Pico {
    pub(super) fn reset_chat(&mut self) {
        let _ = self.audio.send(Action::Cancel);
        let _ = self.audio.send(Action::Stop);
        self.tools.playing.clear();
        self.tools.recording = None;
        self.tools.due = 0;
        self.tools.mentions.clear();
        self.tools.spoiler = false;
        self.tools.revealed.clear();
        self.tools.invites.clear();
        self.tools.files.clear();
        self.tools.data = V::Null;
        self.tools.pending = None;
    }
    pub(super) fn pin(&self) -> Option<keyring::Entry> {
        keyring::Entry::new(
            "chat.picochat.desktop.lock",
            &format!("{}:{}", net::origin(), self.uid()),
        )
        .ok()
    }
    pub(super) fn live_tools(&mut self, v: &V, w: &Window) {
        if v["type"] == "message"
            && self.prefs.notifications
            && n(&v["uid"]) != self.uid()
            && !w.is_window_active()
            && list(&self.state["rooms"])
                .iter()
                .any(|r| r["room"] == v["room"] && r["pref"]["quiet"] != true)
        {
            std::thread::spawn(|| {
                let _ = notify_rust::Notification::new()
                    .summary("PicoChat")
                    .body("收到一条新消息")
                    .show();
            });
        }
        if v["type"] == "widget" && v["mid"] == self.tools.playing {
            let _ = self.audio.send(Action::Sync(
                self.tools.playing.clone(),
                v["widget"].clone(),
            ));
        }
    }
    pub(super) fn tool_event(&mut self, op: &str, b: V, v: V, w: &mut Window, c: &mut C) {
        match op{
      "devices"|"scheduled"|"groupInfo"|"inviteLink"=>{if b["room"].is_null()||b["room"]==self.room{self.tools.data=v}},
      "revoke"=>self.call("devices",json!({})),
      "cancel"=>self.call("scheduled",json!({})),
      "password"=>{self.panel.clear();self.notice("密码已修改，其他设备已退出")},
      "avatarUpload"|"import"=>{self.notice(if op=="import"{"已导入聊天记录"}else{"头像已更新"});self.version=V::Null;self.sync()},
      "recorded"=>if !self.tools.locked && self.room==b["room"]{self.call("voiceUpload",json!({"room":self.room,"body":v}))},
      "wallUpload"=>self.call("wallpaper",json!({"cmd":"set","room":b["room"],"key":v["key"]})),
      "groupAvatar"=>{let mut info=b["profile"].clone();info["avatar"]=v["key"].clone();self.call("groupEdit",info)},
      "voiceUpload"|"musicUpload"=>self.call("send",json!({"room":b["room"],"file":v["key"],"widget":{"kind":if op=="musicUpload"{"music"}else{"voice"}},"clientId":uuid::Uuid::new_v4().to_string()})),
      "play"=>if self.room==b["room"]&&b["id"]==self.tools.playing && let Ok(bytes)=STANDARD.decode(s(&v["data"])){
         let widget=self.rows.iter().find(|m|m["_id"]==b["id"]).map(|m|m["widget"].clone()).unwrap_or(V::Null);
         if widget.is_object(){let _=self.audio.send(Action::Load(self.tools.playing.clone(),bytes,widget));}
      },
      "groupFiles"=>if b["room"]==self.room{
          if b["before"].is_null(){self.tools.files.clear()}
          self.tools.more=v["more"]==true;
          self.tools.files.extend_from_slice(list(&v["rows"]));
      },
      "geocode"=>{self.tools.results=v["results"].clone();if list(&self.tools.results).is_empty(){self.notice("没有找到地点，可输入经纬度")}},
      "weather"=>if b["room"]==self.room && self.panel=="天气" && b["lat"]==self.tools.location["lat"] && b["lon"]==self.tools.location["lon"]{
          self.tools.location["value"]=v["value"].clone();
      },
      "wearBadges"=>{self.tools.badges=None;self.sync();self.notice("已保存佩戴")},
      "groupEdit"=>{if b["room"]==self.room{self.call("groupInfo",json!({"room":self.room}))}self.sync();self.notice("群设置已更新")},
      _=>{}
    }
        let _ = (w, c);
    }
    pub(super) fn pick_file(&self, op: &'static str, c: &C) {
        let future = c.prompt_for_paths(PathPromptOptions {
            files: true,
            directories: false,
            multiple: false,
            prompt: Some("选择文件".into()),
        });
        let tx = self.tx.clone();
        let mut args = json!({"room":self.room});
        if op == "avatarUpload" {
            args["profile"] = json!({"nick":self.me()["nick"],"bio":self.me()["bio"],"invisible":self.me()["invisible"]})
        }
        if op == "groupAvatar" {
            args["profile"] = self.group_form(c)
        }
        c.spawn(async move |_, _| {
            if let Ok(Ok(Some(paths))) = future.await
                && let Some(path) = paths.first()
            {
                args["path"] = json!(path);
                let _ = tx.send((op, args)).await;
            }
        })
        .detach()
    }
    fn group_form(&self, c: &App) -> V {
        json!({"room":self.room,"cmd":"profile","title":val(&self.fields[22],c),"intro":val(&self.fields[23],c),"announcement":val(&self.fields[24],c)})
    }
    pub(super) fn button(
        &self,
        label: &'static str,
        i: I,
        c: &C,
        action: impl Fn(&mut Pico, &mut Window, &mut C) + 'static,
    ) -> Stateful<Div> {
        tap(label, c, action)
            .bg(self.colors.pale)
            .rounded_xl()
            .justify_start()
            .child(icon(i).text_color(self.accent()))
            .child(label)
    }
    pub(super) fn page_button(&self, label: &'static str, i: I, c: &C) -> Stateful<Div> {
        self.button(label, i, c, move |p, w, c| p.page(label, w, c))
            .child(space())
            .child(icon(I::ChevronRight).size(px(15.)))
    }
    fn page(&mut self, label: &str, w: &mut Window, c: &mut C) {
        self.panel = label.into();
        self.tools.data = V::Null;
        match label {
            "登录设备" => self.call("devices", json!({})),
            "待发送" => self.call("scheduled", json!({})),
            "群文件" => {
                self.tools.files.clear();
                self.tools.more = false;
                self.call("groupFiles", json!({"room":self.room}))
            }
            "群资料与管理" => {
                for (i, key) in [(22, "title"), (23, "intro"), (24, "announcement")] {
                    put(&self.fields[i], s(&self.current()[key]).into(), w, c)
                }
                self.call("groupInfo", json!({"room":self.room}))
            }
            "邀请" => self.tools.invites.clear(),
            "天气" | "位置" => {
                self.tools.results = V::Null;
                self.tools.location = V::Null;
                for i in [19, 26, 27] {
                    put(&self.fields[i], String::new(), w, c)
                }
            }
            "应用锁" | "修改密码" => {
                for i in [15, 16, 17, 18] {
                    put(&self.fields[i], String::new(), w, c)
                }
            }
            _ => {}
        }
    }
    pub(super) fn extras(&self, c: &C) -> Div {
        col()
            .gap_2()
            .child(
                self.button("通知", I::Bell, c, |p, _, _| {
                    p.prefs.notifications = !p.prefs.notifications;
                    p.prefs.save()
                })
                .child(space())
                .child(self.note(if self.prefs.notifications {
                    "已开启"
                } else {
                    "已关闭"
                })),
            )
            .child(self.page_button("显示隐藏会话", I::EyeOff, c))
            .child(self.page_button("待发送", I::Clock, c))
            .child(heavy("账号与安全").text_color(self.accent()))
            .child(self.page_button("应用锁", I::Lock, c))
            .child(self.page_button("登录设备", I::Monitor, c))
            .child(self.page_button("修改密码", I::Key, c))
            .child(self.button("服务状态", I::Activity, c, |_, _, c| {
                c.open_url(&format!("{}/status", net::origin()))
            }))
    }
    pub(super) fn account_bottom(&self, c: &C) -> Div {
        col()
            .gap_2()
            .child(heavy("聊天记录").text_color(self.accent()))
            .child(
                row()
                    .child(
                        self.button("导出", I::Download, c, |p, _, c| {
                            let future = c.prompt_for_new_path(
                                &std::env::home_dir().unwrap_or_default(),
                                Some("PicoChat.json"),
                            );
                            let tx = p.tx.clone();
                            c.spawn(async move |_, _| {
                                if let Ok(Ok(Some(path))) = future.await {
                                    let _ = tx.send(("export", json!({"path":path}))).await;
                                }
                            })
                            .detach()
                        })
                        .flex_1(),
                    )
                    .child(
                        self.button("导入", I::Upload, c, |p, _, c| p.pick_file("import", c))
                            .flex_1(),
                    ),
            )
    }
    pub(super) fn account_page(&self, c: &C) -> Div {
        let mut d = col().gap_3().w_full();
        match self.panel.as_str() {
            "快捷键" => {
                for (keys, label) in [
                    ("K", "搜索会话"),
                    ("/", "聊天内搜索"),
                    ("Esc", "返回"),
                    ("Enter", "发送消息"),
                ] {
                    let prefix = if keys.len() != 1 {
                        ""
                    } else if cfg!(windows) {
                        "Ctrl + "
                    } else {
                        "⌘ "
                    };
                    d = d.child(
                        row()
                            .child(label)
                            .child(space())
                            .child(heavy(format!("{prefix}{keys}"))),
                    )
                }
            }
            "修改密码" => {
                d = d
                    .child(self.input(15))
                    .child(self.input(16))
                    .child(self.input(17))
                    .child(self.note("修改后会退出其他设备"))
                    .child(self.button("确认修改", I::Check, c, |p, w, c| {
                        let new = val(&p.fields[16], c);
                        if new != val(&p.fields[17], c) || new.chars().count() < 8 {
                            p.notice("请确认两次密码相同且不少于 8 位");
                            return;
                        }
                        p.call(
                            "password",
                            json!({"old":val(&p.fields[15],c),"password":new}),
                        );
                        for i in [15, 16, 17, 18] {
                            put(&p.fields[i], String::new(), w, c)
                        }
                    }))
            }
            "应用锁" => {
                d = d
                    .child(self.note("仅保护此设备上的应用界面，切到后台时自动锁定"))
                    .child(self.input(18))
                    .child(self.button(
                        if self.tools.pin_enabled {
                            "关闭应用锁"
                        } else {
                            "设置并锁定"
                        },
                        I::Lock,
                        c,
                        |p, w, c| {
                            let pin = val(&p.fields[18], c);
                            put(&p.fields[18], String::new(), w, c);
                            if pin.chars().count() < 6 {
                                p.notice("至少输入 6 位锁屏密码");
                                return;
                            }
                            let Some(key) = p.pin() else {
                                p.notice("无法访问系统凭据库");
                                return;
                            };
                            if p.tools.pin_enabled {
                                if key.get_password().ok() != Some(pin)
                                    || key.delete_credential().is_err()
                                {
                                    p.notice("密码不正确或无法访问凭据库");
                                    return;
                                }
                                p.tools.pin_enabled = false;
                            } else if key.set_password(&pin).is_ok() {
                                p.tools.pin_enabled = true;
                                p.tools.locked = true
                            } else {
                                p.notice("保存失败");
                                return;
                            }
                            p.panel.clear();
                        },
                    ))
            }
            "待发送" | "登录设备" => {
                let jobs = self.panel == "待发送";
                let list = list(&self.tools.data[if jobs { "jobs" } else { "devices" }]);
                if list.is_empty() {
                    d = d.child(self.note(if self.tools.data.is_null() {
                        "读取中…"
                    } else {
                        "暂无记录"
                    }))
                }
                for (i, item) in list.iter().enumerate() {
                    let id = item[if jobs { "_id" } else { "id" }].clone();
                    let label = if jobs {
                        &item["msg"]["text"]
                    } else {
                        &item["name"]
                    };
                    let at = n(&item[if jobs { "due" } else { "time" }]);
                    d = d.child(
                        row()
                            .child(
                                col()
                                    .flex_1()
                                    .child(heavy(s(label).to_string()))
                                    .child(self.note(clock(at))),
                            )
                            .when(item["current"] == true, |d| d.child(self.note("当前设备")))
                            .when(item["current"] != true, |d| {
                                d.child(
                                    tap(("remove", i), c, move |p, _, _| {
                                        if jobs {
                                            p.call("cancel", json!({"id":id}))
                                        } else {
                                            p.call("revoke", json!({"device":id}))
                                        }
                                    })
                                    .child(if jobs {
                                        "取消发送"
                                    } else {
                                        "退出"
                                    }),
                                )
                            }),
                    )
                }
            }
            "显示隐藏会话" => {
                let mut found = false;
                for (i, r) in list(&self.state["rooms"])
                    .iter()
                    .enumerate()
                    .filter(|(_, r)| r["pref"]["hidden"] == true)
                {
                    found = true;
                    let id = r["room"].clone();
                    d = d.child(
                        row()
                            .child(self.chat_avatar(r, 40.))
                            .child(self.titled(r))
                            .child(space())
                            .child(
                                tap(("restore", i), c, move |p, _, _| {
                                    p.call("pref", json!({"room":id,"hidden":false}))
                                })
                                .child("恢复"),
                            ),
                    )
                }
                if !found {
                    d = d.child(self.note("没有隐藏会话"))
                }
            }
            _ => {}
        }
        col().size_full().p_5().child(
            col()
                .id("account-tools")
                .overflow_y_scroll()
                .child(d.flex_shrink_0()),
        )
    }
    pub(super) fn lock_screen(&self, c: &C) -> Div {
        col().size_full().items_center().justify_center().child(
            col()
                .w(px(310.))
                .gap_4()
                .child(heavy("PicoChat 已锁定"))
                .child(self.input(18))
                .child(self.button("解锁", I::Lock, c, |p, w, c| {
                    let pin = val(&p.fields[18], c);
                    put(&p.fields[18], String::new(), w, c);
                    if p.pin().and_then(|k| k.get_password().ok()) == Some(pin) {
                        p.tools.locked = false
                    } else {
                        p.notice("解锁失败")
                    }
                })),
        )
    }
}
impl Pico {
    pub(super) fn wall_image(&mut self) {
        let key = s(&self.current()["wallpaper"]).to_string();
        if !key.is_empty() && self.requested.insert(key.clone()) {
            self.call("download", json!({"room":self.room,"key":key}))
        }
    }
    pub(super) fn mood_form(&self, c: &C) -> Div {
        col()
            .p_3()
            .rounded_xl()
            .bg(self.colors.pale)
            .gap_2()
            .child(heavy("临时状态"))
            .child(self.note(s(&self.me()["mood"]).to_string()))
            .child(self.input(8))
            .child(
                row().gap_0().children(
                    ["🎧 听歌", "💻 工作", "🌙 休息", "📚 学习"]
                        .into_iter()
                        .map(|x| {
                            tap(x, c, move |p, w, c| put(&p.fields[8], x.into(), w, c))
                                .flex_1()
                                .p_1()
                                .text_xs()
                                .child(x)
                        }),
                ),
            )
            .child(
                row().bg(self.colors.base).rounded_lg().gap_0().children(
                    [
                        (30, "30 分钟"),
                        (60, "1 小时"),
                        (240, "4 小时"),
                        (1440, "24 小时"),
                    ]
                    .into_iter()
                    .map(|(mins, label)| {
                        tap(label, c, move |p, _, _| p.tools.mood = mins)
                            .text_xs()
                            .px_1()
                            .flex_1()
                            .when(self.tools.mood == mins, |d| d.bg(self.tint()))
                            .child(label)
                    }),
                ),
            )
            .child(
                row()
                    .child(space())
                    .child(
                        tap("clear-mood", c, |p, w, c| {
                            put(&p.fields[8], String::new(), w, c);
                            p.mood(w, c)
                        })
                        .child("清除"),
                    )
                    .child(
                        tap("set-mood", c, |p, w, c| p.mood(w, c))
                            .bg(self.accent())
                            .text_color(self.colors.on)
                            .child("设置状态"),
                    ),
            )
    }
}

impl Pico {
    fn more_grid(&self, c: &C) -> Div {
        let mut grid = col().gap_2();
        let items = [
            ("语音", I::Mic),
            ("一起听", I::Music),
            ("好友名片", I::Contact),
            ("共享待办", I::ListChecks),
            ("倒计时", I::Timer),
            ("位置", I::MapPin),
            ("天气", I::CloudSun),
        ];
        for chunk in items.chunks(4) {
            let mut line = row();
            for &(label, i) in chunk {
                line = line.child(
                    tap(label, c, move |p, w, c| {
                        if label == "一起听" {
                            p.pick_file("musicUpload", c);
                            p.panel.clear()
                        } else {
                            p.page(label, w, c)
                        }
                    })
                    .flex_1()
                    .flex_col()
                    .rounded_xl()
                    .py_3()
                    .bg(self.colors.pale)
                    .text_color(self.accent())
                    .child(icon(i).size(px(22.)))
                    .child(label),
                );
            }
            if chunk.len() == 3 {
                line = line.child(space())
            }
            grid = grid.child(line)
        }
        grid.child(self.button("剧透", I::EyeOff, c, |p, _, _| {
            p.tools.spoiler = !p.tools.spoiler;
            p.panel.clear()
        }))
        .child(
            row()
                .flex_wrap()
                .child(
                    self.button("图片 / 视频 / 文件", I::Paperclip, c, |p, _, c| {
                        p.upload(c);
                        p.panel.clear()
                    }),
                )
                .child(self.button("定时发送", I::Clock, c, |p, w, c| {
                    p.page("定时发送", w, c)
                }))
                .child(self.button("拍一拍", I::Hand, c, |p, w, c| p.page("拍一拍", w, c)))
                .child(self.button("投票", I::Vote, c, |p, w, c| p.page("投票", w, c)))
                .when(self.current()["owner"].is_number(), |d| {
                    d.child(self.button("@ 成员", I::AtSign, c, |p, w, c| p.page("@ 成员", w, c)))
                }),
        )
    }
    pub(super) fn back_tool(&mut self) {
        if self.tools.recording.take().is_some() {
            let _ = self.audio.send(Action::Cancel);
        }
        self.panel = match self.panel.as_str() {
            "邀请" | "群文件" | "群资料与管理" | "全部成员" => "info",
            "语音" | "好友名片" | "共享待办" | "倒计时" | "位置" | "天气" | "定时发送" | "投票"
            | "拍一拍" | "@ 成员" => "plus",
            "确认操作"
                if self
                    .tools
                    .pending
                    .as_ref()
                    .is_some_and(|(_, b)| b["uid"].is_number()) =>
            {
                "全部成员"
            }
            "确认操作" => "info",
            _ => "",
        }
        .into();
        self.tools.pending = None;
    }
    fn choose_point(&mut self, lat: f64, lon: f64, name: String, w: &mut Window, c: &mut C) {
        if !(-90.0..=90.).contains(&lat) || !(-180.0..=180.).contains(&lon) {
            self.notice("请检查纬度、经度");
            return;
        }
        self.tools.location = json!({"lat":lat,"lon":lon});
        self.tools.results = V::Null;
        put(&self.fields[26], name, w, c);
        if self.panel == "天气" {
            self.call("weather", json!({"room":self.room,"lat":lat,"lon":lon}))
        }
    }
    fn place_form(&self, c: &C) -> Div {
        let weather = self.panel == "天气";
        let mut view =
            col().gap_2().child(
                row()
                    .child(space().child(self.input(19)))
                    .child(self.button("搜索", I::Search, c, |p, w, c| {
                        let q = val(&p.fields[19], c);
                        if let Some((a, b)) = q.split_once([',', '，'])
                            && let (Ok(lat), Ok(lon)) = (a.trim().parse(), b.trim().parse())
                        {
                            p.choose_point(lat, lon, q.clone(), w, c)
                        } else if !q.trim().is_empty() {
                            p.call("geocode", json!({"name":q.trim()}))
                        }
                    })),
            );
        for (i, x) in list(&self.tools.results).iter().enumerate() {
            let title = format!("{} {}", s(&x["admin1"]), s(&x["name"]))
                .trim()
                .to_string();
            let (lat, lon) = (
                x["latitude"].as_f64().unwrap_or_default(),
                x["longitude"].as_f64().unwrap_or_default(),
            );
            let line = format!("{} · {}", title, s(&x["country"]));
            view = view.child(
                tap(("place", i), c, move |p, w, c| {
                    p.choose_point(lat, lon, title.clone(), w, c)
                })
                .child(line),
            )
        }
        if self.tools.location.is_object() {
            let point = &self.tools.location;
            let url = format!(
                "https://www.openstreetmap.org/?mlat={}&mlon={}#map=15/{}/{}",
                point["lat"], point["lon"], point["lat"], point["lon"]
            );
            view = view.child(self.input(26)).child(self.button(
                "地图预览",
                I::MapPin,
                c,
                move |_, _, c| c.open_url(&url),
            ));
            if weather {
                view = view
                    .child(self.note(s(&point["value"]).to_string()))
                    .child(self.input(27))
            }
            view=view.child(self.button("发送卡片",I::Send,c,move|p,_,c|{
      let title=val(&p.fields[26],c);let point=&p.tools.location;
      let mut card=json!({"kind":"location","title":title,"lat":point["lat"],"lon":point["lon"]});
      if weather{
       let manual=val(&p.fields[27],c);
       let value=if manual.trim().is_empty(){s(&point["value"])}else{manual.as_str()};
       if value.is_empty(){p.notice("等待天气数据或手动填写");return}
       card=json!({"kind":"weather","title":title,"value":value,"forecast":manual.is_empty()})
      }
      p.post(json!({"widget":card}));p.panel.clear()
    }))
        }
        view.child(self.note("城市搜索与天气 · Open-Meteo"))
    }
    fn people_picker(&self, c: &C) -> Div {
        let mut d = col().gap_1();
        let invite = self.panel == "邀请";
        let contact = self.panel == "好友名片";
        let mut ids = if contact || invite {
            list(&self.state["rooms"])
                .iter()
                .filter(|r| !r["owner"].is_number())
                .map(|r| self.peer(r))
                .collect::<Vec<_>>()
        } else {
            list(&self.current()["members"]).iter().map(n).collect()
        };
        if contact {
            ids.insert(0, self.uid())
        }
        if invite {
            ids.retain(|x| !list(&self.current()["members"]).contains(&json!(x)))
        }
        if ids.is_empty() {
            d = d.child(self.note("暂无可选好友"))
        }
        for id in ids {
            if !contact && id == self.uid() {
                continue;
            }
            let u = self.person(id);
            d = d.child(
                tap(("choose", id as usize), c, move |p, w, c| {
                    match p.panel.as_str() {
                        "邀请" => {
                            if !p.tools.invites.remove(&id) {
                                p.tools.invites.insert(id);
                            }
                            return;
                        }
                        "好友名片" => p.post(json!({"widget":{"kind":"contact","uid":id}})),
                        "拍一拍" => p.post(json!({"pat":id})),
                        _ => {
                            let mention = format!("@{} ", s(&p.person(id)["nick"]));
                            if !p.tools.mentions.contains(&id) {
                                p.tools.mentions.push(id)
                            }
                            put(&p.fields[5], val(&p.fields[5], c) + &mention, w, c);
                            w.focus(&p.fields[5].focus_handle(c), c)
                        }
                    }
                    p.panel.clear()
                })
                .justify_start()
                .child(self.avatar(u, 33.))
                .child(self.name(u))
                .when(invite && self.tools.invites.contains(&id), |d| {
                    d.bg(self.tint()).child(icon(I::Check))
                }),
            )
        }
        if invite {
            d = d.child(self.button("邀请入群", I::UserPlus, c, |p, _, _| {
                if !p.tools.invites.is_empty() {
                    p.call(
                        "manage",
                        json!({"room":p.room,"cmd":"invite","members":p.tools.invites}),
                    );
                    p.panel = "info".into()
                }
            }))
        }
        d
    }
    pub(super) fn tool_sheet(&self, c: &C) -> Div {
        let content = match self.panel.as_str() {
            "plus" => self.more_grid(c),
            "位置" | "天气" => self.place_form(c),
            "好友名片" | "@ 成员" | "拍一拍" | "邀请" => self.people_picker(c),
            "语音" => col()
                .items_center()
                .gap_3()
                .child(self.note("最长 60 秒 · 再次点击发送"))
                .child(self.button(
                    if self.tools.recording.is_some() {
                        "结束并发送"
                    } else {
                        "开始录音"
                    },
                    I::Mic,
                    c,
                    |p, _, _| {
                        if p.tools.recording.take().is_some() {
                            let _ = p.audio.send(Action::Finish(p.room.clone()));
                            p.panel.clear()
                        } else {
                            p.tools.recording = Some(Instant::now());
                            let _ = p.audio.send(Action::Record);
                        }
                    },
                )),
            "投票" => col()
                .gap_2()
                .child(self.input(20))
                .child(self.input(21))
                .child(self.button("发起投票", I::Vote, c, |p, w, c| {
                    let title = val(&p.fields[20], c);
                    let opts = split(&val(&p.fields[21], c));
                    if title.trim().is_empty() || !(2..=10).contains(&opts.len()) {
                        p.notice("填写主题和 2 至 10 个选项");
                        return;
                    }
                    p.post(json!({"text":title,"options":opts}));
                    p.panel.clear();
                    for i in [20, 21] {
                        put(&p.fields[i], String::new(), w, c)
                    }
                })),
            "定时发送" => col().gap_3().child(self.input(25)).child(self.button(
                "应用到下一条文字",
                I::Clock,
                c,
                |p, _, c| {
                    let min = val(&p.fields[25], c)
                        .trim()
                        .parse::<i64>()
                        .unwrap_or_default();
                    if !(1..=525600).contains(&min) {
                        p.notice("请填写 1 至 525600 分钟");
                        return;
                    }
                    p.tools.due = stamp() + min * 60000;
                    p.panel.clear()
                },
            )),
            "共享待办" | "倒计时" => col()
                .gap_2()
                .child(self.input(13))
                .when(self.panel == "倒计时", |d| d.child(self.input(14)))
                .child(self.button("发送", I::Send, c, |p, w, c| {
                    let text = val(&p.fields[13], c);
                    if p.panel == "倒计时" {
                        let min = val(&p.fields[14], c).parse::<i64>().unwrap_or_default();
                        if !(1..=5256000).contains(&min) || text.trim().is_empty() {
                            p.notice("填写标题和分钟数");
                            return;
                        }
                        p.post(
                            json!({"widget":{"kind":"timer","title":text,"end":stamp()+min*60000}}),
                        );
                    } else {
                        let items = split(&text);
                        if items.is_empty() {
                            p.notice("请输入待办事项");
                            return;
                        }
                        p.post(json!({"widget":{"kind":"todo","items":items}}))
                    }
                    p.panel.clear();
                    for i in [13, 14] {
                        put(&p.fields[i], String::new(), w, c)
                    }
                })),
            _ => self.group_sheet(c),
        };
        let title = match self.panel.as_str() {
            "plus" => "更多功能",
            "info" => "会话设置",
            x => x,
        };
        col()
            .size_full()
            .p_4()
            .justify_center()
            .items_center()
            .bg(self.ground())
            .child(
                col()
                    .w_full()
                    .max_w(px(568.))
                    .max_h(px(680.))
                    .p_4()
                    .shadow_md()
                    .rounded(px(22.))
                    .gap_3()
                    .bg(self.paper())
                    .child(
                        row()
                            .flex_shrink_0()
                            .when(!matches!(self.panel.as_str(), "plus" | "info"), |d| {
                                d.child(
                                    tap("tool-back", c, |p, _, _| p.back_tool())
                                        .child(icon(I::ChevronLeft)),
                                )
                            })
                            .child(heavy(title.to_string()).text_lg())
                            .child(space())
                            .child(
                                tap("tool-close", c, |p, _, _| {
                                    p.back_tool();
                                    p.panel.clear()
                                })
                                .child(icon(I::X)),
                            ),
                    )
                    .child(
                        col()
                            .id(SharedString::from(format!("sheet-{}", self.panel)))
                            .overflow_y_scroll()
                            .child(content.flex_shrink_0()),
                    ),
            )
    }
    pub(super) fn playback(&self, m: &V, i: usize, c: &C) -> Div {
        let music = m["widget"]["kind"] == "music";
        let id = s(&m["_id"]).to_string();
        let active = self.tools.playing == id;
        let key = m["file"]["key"].clone();
        let w = m["widget"].clone();
        let mut d = col().gap_2().child(heavy(if music {
            s(&m["file"]["name"]).to_string()
        } else {
            "语音消息".into()
        }));
        if active && music {
            let running = w["playing"] == true;
            let mid = id.clone();
            d=d.child(row().child(tap(("play",i),c,move|p,_,_|{
       let pos=w["position"].as_f64().unwrap_or_default()+if running{(stamp()-n(&w["stamp"])).max(0) as f64/1000.}else{0.};
       p.call("widget",json!({"mid":mid,"room":p.room,"playing":!running,"position":pos.min(86400.)}))
      }).child(if running{"暂停"}else{"播放"})).child(tap(("restart",i),c,{let mid=id.clone();move|p,_,_|p.call("widget",json!({"mid":mid,"room":p.room,"playing":true,"position":0}))}).child("从头播放")))
        }
        d.child(
            tap(("join", i), c, move |p, _, _| {
                if active {
                    p.tools.playing.clear();
                    let _ = p.audio.send(Action::Stop);
                } else {
                    p.tools.playing = id.clone();
                    p.call("play", json!({"id":id,"room":p.room,"key":key}))
                }
            })
            .bg(self.tint())
            .child(icon(if active { I::Pause } else { I::Play }))
            .child(match (music, active) {
                (true, true) => "退出一起听",
                (false, true) => "停止",
                (true, false) => "加入一起听",
                _ => "播放语音",
            }),
        )
    }
}
fn split(s: &str) -> Vec<String> {
    s.split([',', '，'])
        .map(str::trim)
        .filter(|x| !x.is_empty())
        .map(String::from)
        .collect()
}
impl Pico {
    fn group_sheet(&self, c: &C) -> Div {
        let mut d = col().gap_2();
        let r = self.current();
        let group = r["owner"].is_number();
        let owner = n(&r["owner"]) == self.uid();
        let manage = owner || list(&r["admins"]).contains(&json!(self.uid()));
        match self.panel.as_str() {
            "info" => {
                if group {
                    let mut grid = row().flex_wrap().gap_1();
                    for uid in list(&r["members"]).iter().take(if manage { 9 } else { 10 }) {
                        let member = self.person(n(uid));
                        grid = grid.child(
                            col()
                                .w(relative(0.18))
                                .gap_1()
                                .items_center()
                                .child(self.avatar(member, 44.))
                                .child(
                                    self.note(s(&member["nick"]).to_string())
                                        .w_full()
                                        .text_center(),
                                ),
                        )
                    }
                    if manage {
                        grid = grid.child(
                            tap("invite", c, |p, w, c| p.page("邀请", w, c))
                                .flex_col()
                                .w(relative(0.18))
                                .bg(self.colors.pale)
                                .child(icon(I::Plus))
                                .child(self.note("邀请")),
                        )
                    }
                    d = d.child(grid)
                } else {
                    d = d.child(self.controls(c))
                }
                for (key, label, i) in [
                    ("pin", "置顶", I::Pin),
                    ("quiet", "免打扰", I::BellOff),
                    ("hidden", "隐藏", I::EyeOff),
                    ("typing", "打字机", I::Keyboard),
                ] {
                    if group && key == "typing" {
                        continue;
                    }
                    let on = if key == "typing" {
                        r["pref"][key] != false
                    } else {
                        r["pref"][key] == true
                    };
                    d = d.child(
                        self.button(label, i, c, move |p, _, _| {
                            p.call("pref", json!({"room":p.room,(key):!on}))
                        })
                        .child(space())
                        .child(
                            row()
                                .w(px(38.))
                                .rounded_full()
                                .p(px(3.))
                                .bg(if on { self.accent() } else { self.colors.muted })
                                .when(on, |b| b.justify_end())
                                .child(div().size(px(16.)).rounded_full().bg(self.colors.base)),
                        ),
                    )
                }
                d = d.child(self.button("上传背景图片", I::Upload, c, |p, _, c| {
                    p.pick_file("wallUpload", c)
                }));
                if r["wallpaper"].is_string() {
                    d = d.child(self.button("重置背景", I::X, c, |p, _, _| {
                        p.call("pref", json!({"room":p.room,"background":""}))
                    }));
                    if !group && r["wallOffer"].is_null() {
                        d=d.child(self.button("邀请好友同步背景",I::Users,c,|p,_,_|p.call("wallpaper",json!({"room":p.room,"cmd":"offer","key":p.current()["wallpaper"]}))))
                    }
                }
                if r["wallOffer"].is_object() {
                    let mine = n(&r["wallOffer"]["from"]) == self.uid();
                    for (cmd, label) in [
                        ("accept", "接受共享背景"),
                        ("decline", "拒绝"),
                        ("cancel", "取消背景邀请"),
                    ] {
                        if (cmd == "cancel") != mine {
                            continue;
                        }
                        d=d.child(tap(label,c,move|p,_,_|p.call("wallpaper",json!({"room":p.room,"cmd":cmd,"offer":p.current()["wallOffer"]["id"]}))).child(label))
                    }
                }
                if group {
                    d = d
                        .child(self.page_button("群资料与管理", I::Users, c))
                        .child(self.page_button("群文件", I::Folder, c))
                        .child(
                            self.page_button("全部成员", I::Users, c)
                                .child(list(&r["members"]).len().to_string()),
                        )
                }
                d = d.child(self.button("清空我的聊天记录", I::X, c, |p, _, _| {
                    p.tools.pending = Some(("clear", json!({"room":p.room})));
                    p.panel = "确认操作".into()
                }));
                d=d.child(self.button(if owner{"解散群聊"}else if group{"退出群聊"}else{"删除好友"},I::LogOut,c,move|p,_,_|{p.tools.pending=Some(("manage",json!({"room":p.room,"cmd":if group&&!owner{"leave"}else{"delete"}})));p.panel="确认操作".into()}).text_color(rgb(0xd54345)));
            }
            "确认操作" => {
                if let Some((op, b)) = &self.tools.pending {
                    let text = match s(&b["cmd"]) {
                        "kick" => "移出成员",
                        "transfer" => "转让群主",
                        "delete" if group => "解散群聊",
                        "delete" => "删除好友",
                        "leave" => "退出群聊",
                        _ => "清空我的聊天记录",
                    };
                    let op = *op;
                    let b = b.clone();
                    d = d
                        .child(heavy(format!(
                            "确认{} {}？",
                            text,
                            s(&self.person(n(&b["uid"]))["nick"])
                        )))
                        .child(
                            tap("confirm", c, move |p, _, _| {
                                p.call(op, b.clone());
                                p.tools.pending = None;
                                p.panel.clear()
                            })
                            .bg(rgb(0xc23539))
                            .text_color(rgb(0xffffff))
                            .child("确认"),
                        )
                }
            }
            "全部成员" => {
                for uid in list(&r["members"]).iter().map(n) {
                    let admin = list(&r["admins"]).contains(&json!(uid));
                    let chief = n(&r["owner"]) == uid;
                    let mut line = row()
                        .flex_wrap()
                        .child(self.avatar(self.person(uid), 32.))
                        .child(self.name(self.person(uid)))
                        .child(space());
                    if chief {
                        line = line.child(self.note("群主"))
                    } else if admin {
                        line = line.child(self.note("管理员"))
                    }
                    if !chief && uid != self.uid() && (owner || manage && !admin) {
                        let muted = list(&r["muted"]).contains(&json!(uid));
                        for (k, (cmd, label)) in [
                            ("mute", if muted { "解禁" } else { "禁言" }),
                            ("admin", if admin { "撤职" } else { "设管理" }),
                            ("kick", "移出"),
                            ("transfer", "转让"),
                        ]
                        .into_iter()
                        .enumerate()
                        {
                            if !owner && matches!(cmd, "admin" | "transfer") {
                                continue;
                            }
                            line = line.child(
                                tap(("manage", uid as usize * 4 + k), c, move |p, _, _| {
                                    let op = if cmd == "transfer" {
                                        "groupEdit"
                                    } else {
                                        "manage"
                                    };
                                    let args = json!({"room":p.room,"uid":uid,"cmd":cmd});
                                    if matches!(cmd, "kick" | "transfer") {
                                        p.tools.pending = Some((op, args));
                                        p.panel = "确认操作".into()
                                    } else {
                                        p.call(op, args)
                                    }
                                })
                                .p_1()
                                .text_sm()
                                .child(label),
                            )
                        }
                    }
                    d = d.child(line)
                }
            }
            "群资料与管理" => {
                d = d
                    .child(
                        row()
                            .child(self.chat_avatar(r, 48.))
                            .child(heavy(s(&r["title"]).to_string())),
                    )
                    .child(s(&r["intro"]).to_string())
                    .child(s(&r["announcement"]).to_string());
                if manage {
                    d = d
                        .child(self.input(22))
                        .child(self.input(23))
                        .child(self.input(24))
                        .child(
                            row()
                                .child(self.button("更新群头像", I::Camera, c, |p, _, c| {
                                    p.pick_file("groupAvatar", c)
                                }))
                                .child(self.button("保存群资料", I::Check, c, |p, _, c| {
                                    p.call("groupEdit", p.group_form(c))
                                })),
                        )
                        .child(self.button(
                            if r["silent"] == true {
                                "解除全员禁言"
                            } else {
                                "全员禁言"
                            },
                            I::BellOff,
                            c,
                            |p, _, _| p.call("groupEdit", json!({"room":p.room,"cmd":"silent"})),
                        ))
                        .child(self.button("二维码 / 邀请链接", I::QrCode, c, |p, _, _| {
                            p.call("inviteLink", json!({"room":p.room,"base":net::origin()}))
                        }));
                    if let Some(url) = self.tools.data["url"].as_str() {
                        let url = url.to_string();
                        if let Ok(qr) = qrcode::QrCode::new(url.as_bytes()) {
                            let svg = qr
                                .render::<qrcode::render::svg::Color>()
                                .min_dimensions(300, 300)
                                .build();
                            d = d.child(
                                img(Arc::new(Image::from_bytes(
                                    ImageFormat::Svg,
                                    svg.into_bytes(),
                                )))
                                .size(px(160.)),
                            )
                        }
                        d = d.child(self.button(
                            "复制邀请链接",
                            I::Copy,
                            c,
                            move |p, _, c| {
                                c.write_to_clipboard(ClipboardItem::new_string(url.clone()));
                                p.notice("已复制")
                            },
                        ))
                    }
                    for u in list(&self.tools.data["applicants"]) {
                        let uid = n(&u["uid"]);
                        d = d.child(row().child(self.name(u)).child(space()).children(
                            ["approve", "reject"].map(|cmd| {
                                tap((cmd, uid as usize), c, move |p, _, _| {
                                    p.call("groupEdit", json!({"room":p.room,"uid":uid,"cmd":cmd}))
                                })
                                .child(if cmd == "approve" {
                                    "通过"
                                } else {
                                    "拒绝"
                                })
                            }),
                        ))
                    }
                }
            }
            "群文件" => {
                if self.tools.files.is_empty() {
                    d = d.child(self.note("暂无群文件"))
                }
                for (i, m) in self.tools.files.iter().enumerate() {
                    let f = m["file"].clone();
                    d = d.child(
                        row()
                            .child(icon(I::Paperclip))
                            .child(
                                col()
                                    .flex_1()
                                    .child(heavy(s(&f["name"]).to_string()))
                                    .child(self.note(format!(
                                        "{} · {} KB · {}",
                                        s(&self.person(n(&m["from"]))["nick"]),
                                        (n(&f["size"]) + 1023) / 1024,
                                        clock(n(&m["time"]))
                                    ))),
                            )
                            .child(
                                tap(("group-download", i), c, move |p, _, c| p.save(&f, c))
                                    .child(icon(I::Download)),
                            ),
                    )
                }
                if self.tools.more {
                    d = d.child(self.button("加载更多", I::ArrowDown, c, |p, _, _| {
                        if let Some(last) = p.tools.files.last() {
                            p.call(
                                "groupFiles",
                                json!({"room":p.room,"before":last["time"],"beforeId":last["_id"]}),
                            );
                            p.tools.more = false
                        }
                    }))
                }
            }
            _ => {}
        }
        d
    }
}
