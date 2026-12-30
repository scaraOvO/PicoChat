mod tools;
use crate::audio::Action;
use crate::design::{Palette, Preferences, TONES};
use crate::net::{self, Event};
use gpui::{prelude::*, *};
use gpui_component::{
    Theme, ThemeMode,
    input::{Input, InputEvent, InputState},
};
use gpui_kit_assets::IconName as I;
use serde_json::{Value as V, json};
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    sync::Arc,
    time::{Duration, Instant},
};
fn s(v: &V) -> &str {
    v.as_str().unwrap_or("")
}
fn n(v: &V) -> i64 {
    v.as_i64().unwrap_or(0)
}
fn list(v: &V) -> &[V] {
    v.as_array().map(Vec::as_slice).unwrap_or_default()
}
fn stamp() -> i64 {
    chrono::Utc::now().timestamp_millis()
}
fn clock(ms: i64) -> String {
    chrono::DateTime::from_timestamp_millis(ms)
        .map(|d| {
            let d = d.with_timezone(&chrono::Local);
            d.format(if d.date_naive() == chrono::Local::now().date_naive() {
                "%H:%M"
            } else {
                "%m/%d %H:%M"
            })
            .to_string()
        })
        .unwrap_or_default()
}
fn spring(t: f32) -> f32 {
    if t >= 1. {
        1.
    } else {
        1. - (-7. * t).exp() * ((9. * t).cos() + 7. / 9. * (9. * t).sin())
    }
}
fn merge(rows: &mut Vec<V>, v: &V) {
    if v["ids"].is_array() {
        rows.retain(|m| !list(&v["ids"]).contains(&m["_id"]))
    } else {
        rows.clear()
    }
    rows.extend_from_slice(list(&v["rows"]));
    rows.sort_by_key(|m| n(&m["time"]));
}
fn utf16_byte(text: &str, index: i64) -> usize {
    let mut units = 0;
    for (i, c) in text.char_indices() {
        units += c.len_utf16() as i64;
        if units > index {
            return i;
        }
    }
    text.len()
}
fn preview_text(v: &V) -> StyledText {
    let mut text = s(&v["text"]).to_string();
    let a = utf16_byte(&text, n(&v["cursor"]));
    let b = v["selectionEnd"]
        .as_i64()
        .map(|idx| utf16_byte(&text, idx))
        .unwrap_or(a);
    if a == b {
        text.insert(a, '▏');
        StyledText::new(text)
    } else {
        StyledText::new(text).with_highlights([(
            a.min(b)..a.max(b),
            HighlightStyle {
                background_color: Some(rgba(0x24ba9a60).into()),
                ..Default::default()
            },
        )])
    }
}
fn reactions(m: &V, uid: i64) -> BTreeMap<String, (usize, bool)> {
    let mut map = BTreeMap::new();
    for field in ["reactions", "extraReactions"] {
        if let Some(obj) = m[field].as_object() {
            for (id, v) in obj {
                for e in std::iter::once(v).chain(list(v)).filter_map(V::as_str) {
                    let entry = map.entry(e.to_string()).or_insert((0, false));
                    entry.0 += 1;
                    entry.1 |= *id == uid.to_string();
                }
            }
        }
    }
    map
}
type C<'a> = Context<'a, Pico>;
type Field = Entity<InputState>;
fn put(f: &Field, value: String, w: &mut Window, cx: &mut C) {
    f.update(cx, |a, c| a.set_value(value, w, c))
}
fn val(f: &Field, cx: &App) -> String {
    f.read(cx).value().to_string()
}
pub struct Pico {
    tx: net::Network,
    tools: tools::Tools,
    audio: std::sync::mpsc::Sender<Action>,
    fields: Vec<Field>,
    state: V,
    room: String,
    rows: Vec<V>,
    version: V,
    more: bool,
    scroll: ScrollHandle,
    login: bool,
    register: bool,
    online: bool,
    busy: bool,
    dirty: bool,
    dark: bool,
    prefs: Preferences,
    colors: Palette,
    scene: Arc<Image>,
    group_mode: bool,
    group_members: HashSet<i64>,
    private: bool,
    tab: usize,
    filter: usize,
    panel: String,
    toast: String,
    until: Instant,
    menu: String,
    reply: V,
    edit: V,
    selected: HashSet<String>,
    found: V,
    saved: V,
    drafts: HashMap<String, String>,
    last: String,
    typing: HashMap<i64, (V, Instant)>,
    images: HashMap<String, Arc<Image>>,
    requested: HashSet<String>,
    badges: HashMap<String, Arc<Image>>,

    qr: Option<Arc<Image>>,
    viewer: String,
    failed: Option<V>,
    ack: String,
    sequence: usize,
}
impl Pico {
    pub fn new(w: &mut Window, cx: &mut C) -> Self {
        let (tx, events, audio) = net::start();
        let fields: Vec<Field> = [
            "用户名",
            "密码 · 至少 8 位",
            "昵称",
            "邮箱",
            "搜索会话",
            "输入消息",
            "用户名或 UID",
            "搜索聊天记录",
            "自定义状态",
            "群名称",
            "搜索好友",
            "签名",
            "写下共同回忆",
            "待办用逗号分隔，倒计时填写标题",
            "分钟",
            "当前密码",
            "新密码 · 至少 8 位",
            "确认新密码",
            "应用锁密码 · 至少 6 位",
            "城市或纬度,经度",
            "投票主题",
            "选项，用逗号分隔",
            "群名称",
            "简介",
            "群公告",
            "延迟分钟数",
            "地点名称",
            "天气描述（可手填）",
        ]
        .iter()
        .enumerate()
        .map(|(i, p)| {
            cx.new(|cx| {
                InputState::new(w, cx)
                    .placeholder(*p)
                    .masked(i == 1 || (15..=18).contains(&i))
            })
        })
        .collect();
        let mut prev = 0..0;
        cx.observe(&fields[5], move |this: &mut Self, field, c| {
            let selection = field.read(c).selected_range();
            if prev != selection {
                prev = selection;
                if !this.private && this.last == val(&field, c) {
                    this.preview(c)
                }
            }
        })
        .detach();
        for i in [0, 1, 3, 4, 5, 6, 7, 8, 10] {
            cx.subscribe_in(
                &fields[i],
                w,
                move |this: &mut Self, _, event: &InputEvent, w, cx| {
                    match event {
                        InputEvent::PressEnter { .. } => match i {
                            0 | 1 | 3 => this.auth(cx),
                            5 => this.send(w, cx),
                            6 => this.find(cx),
                            8 => this.mood(w, cx),
                            _ => {}
                        },
                        InputEvent::Change if i == 5 => this.preview(cx),
                        _ => {}
                    }
                    cx.notify();
                },
            )
            .detach();
        }
        cx.spawn_in(w, async move |this, cx| {
            while let Ok(e) = events.recv().await {
                if this
                    .update_in(cx, |p, w, cx| {
                        p.event(e, w, cx);
                        cx.notify()
                    })
                    .is_err()
                {
                    break;
                }
            }
        })
        .detach();
        cx.spawn_in(w, async move |this, cx| {
            let mut tick = 0;
            loop {
                cx.background_executor().timer(Duration::from_secs(1)).await;
                tick += 1;
                if this
                    .update_in(cx, |p, w, cx| {
                        let old = p.typing.len();
                        p.typing.retain(|_, (_, at)| at.elapsed().as_secs() < 6);
                        if tick % 45 == 0 && p.login {
                            p.sync()
                        }
                        if p.login
                            && p.tools.pin_enabled
                            && !w.is_window_active()
                            && !p.tools.locked
                        {
                            p.tools.locked = true;
                            let _ = p.audio.send(Action::Cancel);
                            let _ = p.audio.send(Action::Stop);
                            p.tools.playing.clear();
                            p.tools.recording = None;
                            put(&p.fields[18], String::new(), w, cx);
                            cx.notify()
                        }
                        if p.tools.recording.is_some_and(|at| {
                            at.elapsed().as_secs() >= 60
                                || p.panel != "语音"
                                || p.tab != 0
                                || !w.is_window_active()
                        }) {
                            p.tools.recording = None;
                            let _ = p.audio.send(Action::Cancel);
                            p.notice("录音已取消");
                            cx.notify()
                        }
                        if p.login && !p.tools.locked && w.is_window_active() {
                            p.read()
                        }
                        if !p.toast.is_empty() && Instant::now() > p.until {
                            p.toast.clear();
                            cx.notify()
                        }
                        if old != p.typing.len()
                            || p.rows.iter().rev().take(100).any(|m| {
                                m["widget"]["kind"] == "timer"
                                    && n(&m["widget"]["end"]) > stamp() - 1500
                            })
                        {
                            cx.notify()
                        }
                    })
                    .is_err()
                {
                    break;
                }
            }
        })
        .detach();
        let dark = matches!(
            w.appearance(),
            WindowAppearance::Dark | WindowAppearance::VibrantDark
        );
        let prefs = Preferences::load();
        let dark = prefs.dark(dark);
        let colors = Palette::new(prefs.tone, dark);
        Theme::change(
            if dark {
                ThemeMode::Dark
            } else {
                ThemeMode::Light
            },
            Some(w),
            cx,
        );
        let weak = cx.weak_entity();
        w.observe_window_appearance(move |w, cx| {
            let _ = weak.update(cx, |p, c| {
                if p.prefs.mode == 0 {
                    p.apply_theme(w, c)
                }
            });
        })
        .detach();
        Self {
            prefs,
            colors,
            scene: Arc::new(Image::from_bytes(
                ImageFormat::Svg,
                include_bytes!("../art/Scene.svg").to_vec(),
            )),
            group_mode: false,
            group_members: HashSet::new(),
            tx,
            audio,
            tools: tools::Tools {
                mood: 60,
                ..Default::default()
            },
            fields,
            state: V::Null,
            room: String::new(),
            rows: vec![],
            version: V::Null,
            more: false,
            scroll: ScrollHandle::new(),
            login: false,
            register: false,
            online: false,
            busy: false,
            dirty: false,
            dark,
            private: true,
            tab: 0,
            filter: 0,
            panel: String::new(),
            toast: String::new(),
            until: Instant::now(),
            menu: String::new(),
            reply: V::Null,
            edit: V::Null,
            selected: HashSet::new(),
            found: V::Null,
            saved: V::Null,
            drafts: HashMap::new(),
            last: String::new(),
            typing: HashMap::new(),
            images: HashMap::new(),
            requested: HashSet::new(),
            badges: ["picodev", "tester", "bot"]
                .into_iter()
                .zip([
                    include_bytes!(
                        "../../Assets.xcassets/Badges/badge-picodev.imageset/picodev.svg"
                    )
                    .as_slice(),
                    include_bytes!("../../Assets.xcassets/Badges/badge-tester.imageset/tester.svg")
                        .as_slice(),
                    include_bytes!("../../Assets.xcassets/Badges/badge-bot.imageset/bot.svg")
                        .as_slice(),
                ])
                .map(|(key, data)| {
                    (
                        key.into(),
                        Arc::new(Image::from_bytes(ImageFormat::Svg, data.to_vec())),
                    )
                })
                .collect(),

            qr: None,
            viewer: String::new(),
            failed: None,
            ack: String::new(),
            sequence: 0,
        }
    }
    fn call(&self, op: &'static str, v: V) {
        self.tx.send((op, v));
    }
    fn notice(&mut self, text: &str) {
        self.toast = text.into();
        self.until = Instant::now() + Duration::from_secs(4)
    }
    fn auth(&mut self, cx: &App) {
        if self.login || self.busy {
            return;
        }
        self.busy = true;
        self.call(
            if self.register { "register" } else { "login" },
            json!({"name":val(&self.fields[0],cx).trim().trim_start_matches('@'),"password":val(&self.fields[1],cx),"nick":val(&self.fields[2],cx),"email":val(&self.fields[3],cx)}),
        )
    }
    fn find(&self, cx: &App) {
        self.call(
            "find",
            json!({"q":val(&self.fields[6],cx).trim().trim_start_matches('@')}),
        )
    }
    fn mood(&self, w: &mut Window, cx: &mut C) {
        self.call(
            "mood",
            json!({"text":val(&self.fields[8],cx),"minutes":self.tools.mood}),
        );
        put(&self.fields[8], String::new(), w, cx)
    }
    fn sync(&mut self) {
        if self.busy {
            self.dirty = true;
            return;
        }
        self.busy = true;
        self.call("state", json!({}));
        if !self.room.is_empty() {
            self.history()
        }
    }
    fn history(&self) {
        self.call(
            "history",
            json!({"room":self.room,"since":self.version,"page":true}),
        )
    }
    fn read(&mut self) {
        if self.tab != 0 || self.panel == "search" || !self.viewer.is_empty() {
            return;
        }
        if let Some(m) = self.rows.last()
            && self.ack != s(&m["_id"])
            && self.scroll.max_offset().y + self.scroll.offset().y < px(64.)
        {
            self.ack = s(&m["_id"]).into();
            self.call("ack", json!({"room":self.room,"mid":self.ack,"read":true}))
        }
    }
    fn me(&self) -> &V {
        &self.state["me"]
    }
    fn uid(&self) -> i64 {
        n(&self.me()["uid"])
    }
    fn person(&self, id: i64) -> &V {
        list(&self.state["people"])
            .iter()
            .find(|p| n(&p["uid"]) == id)
            .unwrap_or(&V::Null)
    }
    fn peer(&self, r: &V) -> i64 {
        list(&r["members"])
            .iter()
            .map(n)
            .find(|id| *id != self.uid())
            .unwrap_or_default()
    }
    fn current(&self) -> &V {
        list(&self.state["rooms"])
            .iter()
            .find(|r| s(&r["room"]) == self.room)
            .unwrap_or(&V::Null)
    }
    fn title(&self, r: &V) -> String {
        if r["owner"].is_number() {
            s(&r["title"]).into()
        } else {
            let id = self.peer(r);
            self.me()["notes"][id.to_string()]
                .as_str()
                .filter(|x| !x.is_empty())
                .unwrap_or(s(&self.person(id)["nick"]))
                .into()
        }
    }
    fn choose(&mut self, id: String, w: &mut Window, cx: &mut C) {
        if !id.is_empty() && id == self.room {
            self.tab = 0;
            self.panel.clear();
            return;
        }
        if !self.room.is_empty() {
            self.call("typing", json!({"room":self.room,"text":""}));
            self.drafts
                .insert(self.room.clone(), val(&self.fields[5], cx));
        }
        self.viewer.clear();
        self.room = id;
        self.reset_chat();
        self.rows.clear();
        self.images.retain(|k, _| k.starts_with("/avatar/"));
        self.requested.retain(|k| k.starts_with("/avatar/"));
        self.scroll = ScrollHandle::new();
        put(&self.fields[12], String::new(), w, cx);
        self.version = V::Null;
        self.more = false;
        self.menu.clear();
        self.panel.clear();
        self.reply = V::Null;
        self.edit = V::Null;
        self.selected.clear();
        self.private = true;
        self.typing.clear();
        self.ack.clear();
        self.sequence += 1;
        self.tab = 0;
        self.last = self.drafts.remove(&self.room).unwrap_or_default();
        put(&self.fields[5], self.last.clone(), w, cx);
        put(&self.fields[7], String::new(), w, cx);
        if !self.room.is_empty() {
            self.history();
            self.wall_image();
            w.focus(&self.fields[5].focus_handle(cx), cx)
        }
    }
    fn preview(&mut self, cx: &App) {
        if self.room.is_empty() {
            return;
        }
        let text = val(&self.fields[5], cx);
        if text.chars().count() > self.last.chars().count() + 1 {
            self.private = true
        }
        self.last = text.clone();
        let r = self.current();
        let group = r["owner"].is_number();
        let draft = if group && !text.is_empty() {
            "…"
        } else if self.private
            || r["shared"] == false
            || self.me()["typewriter"] == false
            || r["pref"]["typing"] == false
            || !self.edit.is_null()
        {
            ""
        } else {
            &text
        };
        let range = self.fields[5].read(cx).selected_range();
        let utf16 = |offset| draft.get(..offset).unwrap_or(draft).encode_utf16().count();
        let (cursor, end) = (utf16(range.start), utf16(range.end));
        self.call(
            "typing",
            json!({"room":self.room,"text":draft,"cursor":cursor,"end":end}),
        );
    }
    fn post(&self, mut b: V) {
        b["room"] = json!(self.room);
        b["clientId"] = json!(uuid::Uuid::new_v4().to_string());
        self.call("send", b)
    }
    fn send(&mut self, w: &mut Window, cx: &mut C) {
        let text = val(&self.fields[5], cx);
        if text.trim().is_empty() || self.room.is_empty() {
            return;
        }
        if self.edit.is_string() {
            self.call(
                "message",
                json!({"room":self.room,"mid":self.edit,"cmd":"edit","text":text}),
            );
            self.edit = V::Null
        } else {
            let mut body = json!({"text":text});
            if self.tools.spoiler {
                body["spoiler"] = json!(true);
                self.tools.spoiler = false
            }
            if self.tools.due > 0 {
                if stamp() >= self.tools.due {
                    self.notice("定时时间已过，请重新选择");
                    return;
                }
                body["due"] = json!(self.tools.due);
                self.tools.due = 0;
            }
            if !self.tools.mentions.is_empty() {
                body["mentions"] = json!(
                    self.tools
                        .mentions
                        .iter()
                        .filter(|&&id| text.contains(&format!("@{}", s(&self.person(id)["nick"]))))
                        .collect::<Vec<_>>()
                );
                self.tools.mentions.clear()
            }
            if !self.reply.is_null() {
                body["reply"] = self.reply["_id"].clone()
            }
            self.post(body)
        }
        self.reply = V::Null;
        self.private = true;
        self.last.clear();
        put(&self.fields[5], String::new(), w, cx);
        self.call("typing", json!({"room":self.room,"text":""}));
        self.panel.clear();
        self.menu.clear();
    }
    fn event(&mut self, e: Event, w: &mut Window, cx: &mut C) {
        match e {
            Event::Reset => {
                super::UNREAD.store(0, std::sync::atomic::Ordering::Relaxed);
                w.set_window_title("PicoChat");

                self.choose(String::new(), w, cx);
                self.tools=tools::Tools{mood:60,..Default::default()};
                self.login = false;
                self.busy = false;
                self.online = false;
                self.state = V::Null;
                self.images.clear();
                self.requested.clear();
                self.toast.clear();
                self.found = V::Null;
                self.saved = V::Null;
                self.failed = None;
                self.qr = None;
                self.drafts.clear();
                self.viewer.clear();
                self.dirty = false;
                self.filter = 0;
                self.group_members.clear();
                self.group_mode = false;

                for field in &self.fields {
                    put(field, String::new(), w, cx)
                }
            }
            Event::Offline => {
                self.online = false;
                if self.login {
                    self.sync()
                }
            }
            Event::Live(v) => {
                self.live_tools(&v,w);
                self.online = true;
                if v["type"] == "typing" {
                    if v["room"] == self.room {
                        let id = n(&v["uid"]);
                        let text = s(&v["text"]);
                        if text.is_empty() {
                            self.typing.remove(&id);
                        } else {
                            self.typing.insert(id, (v, Instant::now()));
                        }
                    }
                } else if self.login {
                    self.sync()
                }
            }
            Event::Fail(op, b, error) => {
                if matches!(op,"audio"|"play"){self.tools.playing.clear();self.tools.recording=None;}
                if matches!(op, "state" | "login" | "register") {
                    self.busy = false
                }
                if op == "send" {
                    self.failed = Some(b)
                }
                if op == "ack" {
                    self.ack.clear()
                }
                self.notice(&error)
            }
            Event::Image(id, bytes) => {
                let format = match image::guess_format(&bytes) {
                    Ok(image::ImageFormat::Jpeg) => ImageFormat::Jpeg,
                    Ok(image::ImageFormat::Gif) => ImageFormat::Gif,
                    Ok(image::ImageFormat::WebP) => ImageFormat::Webp,
                    Ok(image::ImageFormat::Png) => ImageFormat::Png,
                    _ => return,
                };
                if self.login && (id.starts_with("/avatar/") || self.current()["wallpaper"]==id || self.rows.iter().any(|m| m["file"]["key"] == id)) {
                    self.images.insert(id, Arc::new(Image::from_bytes(format, bytes)));
                }
            }
            Event::Data(op, b, v) => match op {
                "resume" => {
                    self.login = true;
                    self.busy = false;
                    put(&self.fields[1], String::new(), w, cx);
                    self.sync()
                }
                "state" => {
                    self.busy = false;
                    let first=self.uid()==0;
                    self.state = v;
                    if first{
                        self.tools.pin_enabled=self.pin().is_some_and(|k|!matches!(k.get_password(),Err(keyring::Error::NoEntry)));
                        self.tools.locked=self.tools.pin_enabled;
                    }
                    self.wall_image();

                    let unread = list(&self.state["rooms"])
                        .iter()
                        .filter(|r| r["pref"]["quiet"] != true)
                        .map(|r| n(&r["unread"]) as usize)
                        .sum::<usize>();

                    super::UNREAD.store(unread, std::sync::atomic::Ordering::Relaxed);

                    w.set_window_title(&if unread > 0 { format!("PicoChat  ({unread})") } else { "PicoChat".into() });

                    if self.qr.is_none() {
                        let url = format!("{}/?friend={}", net::origin(), self.uid());

                        if let Ok(code) = qrcode::QrCode::new(url.as_bytes()) {
                            let svg = code.render::<qrcode::render::svg::Color>().min_dimensions(320, 320).build();
                            self.qr = Some(Arc::new(Image::from_bytes(ImageFormat::Svg, svg.into_bytes())))
                        }
                        put(&self.fields[2], s(&self.me()["nick"]).into(), w, cx);
                        put(&self.fields[11], s(&self.me()["bio"]).into(), w, cx);
                    }
                    for p in list(&self.state["people"]).iter().chain(list(&self.state["rooms"])) {
                        let path = s(&p["avatar"]);
                        if !path.is_empty() && self.requested.insert(path.into()) {
                            self.call("avatar", json!(path))
                        }
                    }
                    if !self.room.is_empty() && self.current().is_null() {
                        self.choose(String::new(), w, cx)
                    }
                    if self.dirty {
                        self.dirty = false;
                        self.sync()
                    }
                }
                "history" if b["room"] == self.room => {
                    let bottom = self.rows.is_empty() || self.scroll.max_offset().y + self.scroll.offset().y < px(64.);

                    if b["before"].is_number() {
                        if self.rows.first().map(|m| &m["time"]) != Some(&b["before"]) {
                            return;
                        }
                        self.more = v["more"] == true;
                        let mut prev = list(&v["rows"]).to_vec();
                        prev.append(&mut self.rows);
                        self.rows = prev;
                    } else {
                        if b["since"] != self.version {
                            if v["version"] != self.version {
                                self.history()
                            }
                            return;
                        }
                        if !v["ids"].is_array() {
                            self.more = v["more"] == true
                        }
                        merge(&mut self.rows, &v);
                        self.version = v["version"].clone();

                        if bottom {
                            self.scroll.scroll_to_bottom()
                        }
                    }
                    for m in self.rows.iter().rev().take(20) {
                        let f = &m["file"];
                        let id = s(&f["key"]);
                        if n(&f["size"]) <= 2097152 && s(&f["mime"]).starts_with("image/") && self.requested.insert(id.into()) {
                            self.call("download", json!({"room":self.room,"key":id}))
                        }
                    }
                }
                "upload" => self.call("send", json!({"room":b["room"],"file":v["key"],"clientId":uuid::Uuid::new_v4().to_string()})),
                "group" => {
                    self.group_members.clear();
                    self.group_mode = false;
                    for i in [9, 10] {
                        put(&self.fields[i], String::new(), w, cx)
                    }
                    self.choose(s(&v["room"]).into(), w, cx);
                    self.sync()
                }
                "find" => self.found = v,
                "favorites" => self.saved = v,
                "audioFinished"=>if b==self.tools.playing {self.tools.playing.clear()},
                "devices"|"scheduled"|"revoke"|"cancel"|"groupInfo"|"password"|"wearBadges"|"groupEdit"|"inviteLink"|"groupFiles"|"import"|"avatarUpload"|"wallUpload"|"weather"|"geocode"|"recorded"|"musicUpload"|"voiceUpload"|"play"|"groupAvatar"=>self.tool_event(op,b,v,w,cx),
                "notice" => self.notice(s(&v)),
                "request" => {
                    self.found = V::Null;
                    self.notice("好友申请已发送")
                }
                "clear"=>{self.rows.clear();self.version=V::Null;self.sync()},
                "history" | "ack" => {}
                _ => {
                    if op == "send" && b["due"].is_number() { self.notice("已加入待发送") } else if op == "send" && b["room"] == self.room {
                        self.scroll.scroll_to_bottom()
                    }
                    self.sync()
                }
            },
        }
    }
}
fn row() -> Div {
    div().flex().flex_row().items_center().gap_2()
}
fn col() -> Div {
    div().flex().flex_col().min_h_0().min_w_0()
}
fn space() -> Div {
    div().flex_1()
}
fn heavy(text: impl Into<SharedString>) -> Div {
    div()
        .font_weight(FontWeight::SEMIBOLD)
        .truncate()
        .child(text.into())
}
#[derive(IntoElement)]
struct Glyph {
    name: I,
    side: Pixels,
    color: Option<Hsla>,
}
impl Glyph {
    fn size(mut self, v: Pixels) -> Self {
        self.side = v;
        self
    }
    fn text_color(mut self, color: Rgba) -> Self {
        self.color = Some(color.into());
        self
    }
}
impl RenderOnce for Glyph {
    fn render(self, w: &mut Window, _: &mut App) -> impl IntoElement {
        // GPUI Svg skips painting when its own text color is unset.
        svg()
            .path(self.name.path())
            .size(self.side)
            .flex_shrink_0()
            .text_color(self.color.unwrap_or(w.text_style().color))
    }
}
fn icon(i: I) -> Glyph {
    Glyph {
        name: i,
        side: px(19.),
        color: None,
    }
}
fn tap(
    id: impl Into<ElementId>,
    cx: &C,
    f: impl Fn(&mut Pico, &mut Window, &mut C) + 'static,
) -> Stateful<Div> {
    row()
        .id(id)
        .cursor_pointer()
        .rounded_lg()
        .p_2()
        .justify_center()
        .hover(|d| d.opacity(0.76))
        .active(|d| d.bg(rgba(0x36b39e42)))
        .on_click(cx.listener(move |p, _, w, c| {
            f(p, w, c);
            c.notify()
        }))
}
impl Pico {
    fn apply_theme(&mut self, w: &mut Window, cx: &mut C) {
        self.dark = self.prefs.dark(matches!(
            w.appearance(),
            WindowAppearance::Dark | WindowAppearance::VibrantDark
        ));
        self.colors = Palette::new(self.prefs.tone, self.dark);
        self.prefs.save();
        Theme::change(
            if self.dark {
                ThemeMode::Dark
            } else {
                ThemeMode::Light
            },
            Some(w),
            cx,
        );
        cx.notify();
    }
    fn paper(&self) -> Rgba {
        self.colors.paper
    }
    fn ground(&self) -> Rgba {
        self.colors.ground
    }
    fn ink(&self) -> Rgba {
        self.colors.ink
    }
    fn accent(&self) -> Rgba {
        self.colors.accent
    }
    fn tint(&self) -> Rgba {
        self.colors.tint
    }
    fn note(&self, text: impl Into<SharedString>) -> Div {
        div()
            .text_size(px(12.))
            .text_color(self.colors.muted)
            .truncate()
            .child(text.into())
    }
    fn avatar(&self, p: &V, size: f32) -> Div {
        let d = row()
            .size(px(size))
            .flex_shrink_0()
            .rounded_full()
            .overflow_hidden()
            .bg(if n(&p["uid"]) % 2 == 0 {
                self.colors.pale
            } else {
                self.tint()
            })
            .text_color(self.accent())
            .justify_center()
            .text_size(px(size * 0.41));
        if let Some(img_data) = self.images.get(s(&p["avatar"])) {
            d.child(
                img(img_data.clone())
                    .size_full()
                    .rounded_full()
                    .object_fit(ObjectFit::Cover),
            )
        } else {
            d.child(s(&p["nick"]).chars().take(1).collect::<String>())
        }
    }
    fn name(&self, p: &V) -> Div {
        row()
            .min_w_0()
            .child(heavy(s(&p["nick"]).to_string()))
            .children(list(&p["wornBadges"]).iter().filter_map(|b| {
                self.badges
                    .get(s(b))
                    .map(|image| img(image.clone()).size(px(17.)))
            }))
    }
    fn input(&self, i: usize) -> Div {
        let mut field = row()
            .w_full()
            .rounded_xl()
            .px_3()
            .h(px(44.))
            .bg(self.colors.pale);
        if let Some(g) = match i {
            0 => Some(I::User),
            1 => Some(I::Lock),
            2 => Some(I::AtSign),
            3 => Some(I::Mail),
            4 | 6 | 7 => Some(I::Search),
            _ => None,
        } {
            field = field.child(icon(g).size(px(17.)).text_color(self.colors.muted));
        }
        if i == 4 || i == 6 {
            field = field.rounded_full().h(px(48.))
        }
        field
            .child(
                space().min_w_0().child(
                    Input::new(&self.fields[i])
                        .appearance(false)
                        .bordered(false)
                        .when(i == 1, |el| el.mask_toggle()),
                ),
            )
            .when(i == 4, |d| {
                d.child(
                    self.note(if cfg!(target_os = "macos") {
                        "⌘ K"
                    } else {
                        "Ctrl K"
                    })
                    .rounded_lg()
                    .border_1()
                    .border_color(self.colors.border)
                    .px_2()
                    .py_1(),
                )
            })
    }
    fn login_page(&self, cx: &C, short: bool) -> Div {
        let reg = self.register;
        let banner = div()
            .relative()
            .w_full()
            .h(px(if short { 104. } else { 182. }))
            .rounded_t(px(26.))
            .overflow_hidden()
            .bg(rgb(0xbef0e2))
            .child(
                img(self.scene.clone())
                    .rounded_t(px(26.))
                    .size_full()
                    .rounded_full()
                    .object_fit(ObjectFit::Cover),
            )
            .child(
                row()
                    .absolute()
                    .top_5()
                    .left_6()
                    .text_color(rgb(0x12534e))
                    .child(img(self.colors.logo.clone()).size(px(33.)))
                    .child(heavy("PicoChat").text_size(px(22.))),
            );
        let tabs = row()
            .bg(self.colors.pale)
            .rounded_xl()
            .p_1()
            .child(
                tap("login-tab", cx, |p, _, _| p.register = false)
                    .flex_1()
                    .when(!reg, |b| {
                        b.bg(self.colors.base).text_color(self.accent()).shadow_sm()
                    })
                    .child("登录"),
            )
            .child(
                tap("register-tab", cx, |p, _, _| p.register = true)
                    .flex_1()
                    .when(reg, |b| {
                        b.bg(self.colors.base).text_color(self.accent()).shadow_sm()
                    })
                    .child("注册"),
            );
        let form = col()
            .px(px(36.))
            .py_5()
            .gap_3()
            .child(tabs)
            .child(self.input(0))
            .when(reg, |d| d.child(self.input(2)).child(self.input(3)))
            .child(self.input(1))
            .child(
                tap("auth", cx, |p, _, c| {
                    if !p.busy {
                        p.auth(c)
                    }
                })
                .rounded_xl()
                .h(px(45.))
                .bg(self.accent())
                .text_color(self.colors.on)
                .child(if self.busy {
                    "连接中…"
                } else if reg {
                    "注册"
                } else {
                    "登录"
                })
                .child(icon(I::ArrowRight)),
            )
            .child(
                tap("status", cx, |_, _, c| {
                    c.open_url(&format!("{}/status", net::origin()))
                })
                .p_0()
                .child(self.note("服务状态")),
            );
        col().size_full().items_center().justify_center().child(
            col()
                .w(px(410.))
                .rounded(px(26.))
                .shadow_lg()
                .bg(self.paper())
                .overflow_hidden()
                .child(banner)
                .child(form),
        )
    }
    fn rail(&self, cx: &C) -> Div {
        let mut d = col()
            .w(px(72.))
            .flex_shrink_0()
            .h_full()
            .items_center()
            .pt(px(22.))
            .pb_4()
            .gap(px(14.))
            .child(img(self.colors.logo.clone()).size(px(38.)).mb_4());
        for (i, ic) in [I::MessageCircle, I::Users, I::Settings]
            .into_iter()
            .enumerate()
        {
            if i == 2 {
                d = d.child(space())
            }
            d = d.child(
                tap(("rail", i), cx, move |p, w, c| {
                    if i == 1 {
                        p.choose(String::new(), w, c)
                    }
                    p.tab = i;
                    p.group_mode = false;
                    p.panel.clear();
                    p.sequence += 1;
                })
                .w(px(52.))
                .h(px(44.))
                .rounded_full()
                .text_color(self.colors.muted)
                .when(self.tab == i, |b| {
                    b.bg(self.tint()).text_color(self.accent())
                })
                .child(icon(ic).size(px(21.))),
            );
        }
        d.child(
            tap("account", cx, |p, _, _| {
                p.panel.clear();
                p.group_mode = false;
                p.tab = 2;
            })
            .child(self.avatar(self.me(), 36.)),
        )
    }
    fn open_group(&mut self, w: &mut Window, c: &mut C) {
        self.choose(String::new(), w, c);
        self.tab = 1;
        self.group_mode = true;
        w.focus(&self.fields[9].focus_handle(c), c)
    }
    fn chat_avatar(&self, r: &V, size: f32) -> Div {
        if !r["owner"].is_number() {
            let peer = self.person(self.peer(r));
            return div()
                .relative()
                .flex_shrink_0()
                .child(self.avatar(peer, size))
                .when(s(&peer["status"]) == "在线", |b| {
                    b.child(
                        div()
                            .absolute()
                            .bottom_0()
                            .right_0()
                            .size(px(13.))
                            .rounded_full()
                            .border_2()
                            .border_color(self.paper())
                            .bg(rgb(0x1bb979)),
                    )
                });
        }
        if self.images.contains_key(s(&r["avatar"])) {
            return self.avatar(r, size);
        }
        let mut d = row()
            .flex_wrap()
            .gap(px(2.))
            .size(px(size))
            .flex_shrink_0()
            .rounded_xl()
            .overflow_hidden();
        for uid in list(&r["members"]).iter().take(4) {
            d = d.child(
                self.avatar(self.person(n(uid)), size / 2. - 1.)
                    .rounded_md(),
            );
        }
        d
    }
    fn titled(&self, r: &V) -> Div {
        let mut d = row().min_w_0().gap_1().child(heavy(self.title(r)));
        if !r["owner"].is_number() {
            for id in list(&self.person(self.peer(r))["wornBadges"]) {
                if let Some(b) = self.badges.get(s(id)) {
                    d = d.child(img(b.clone()).size(px(16.)).flex_shrink_0())
                }
            }
        }
        d
    }
    fn sidebar(&self, cx: &C, width: f32) -> Div {
        let mut d = col()
            .w(px(width))
            .flex_shrink_0()
            .h_full()
            .pl_1()
            .pr_3()
            .pb_3()
            .gap_3()
            .child(
                row()
                    .h(px(68.))
                    .pl_3()
                    .pr_1()
                    .child(heavy(["聊天", "通讯录", "个人设置"][self.tab]).text_size(px(25.)))
                    .child(space())
                    .when(!self.online, |b| b.child(self.note("重连中")))
                    .when(self.tab != 2, |b| {
                        b.child(
                            tap("add", cx, |p, w, c| {
                                p.choose(String::new(), w, c);
                                p.tab = 1;
                                p.group_mode = false;
                                w.focus(&p.fields[6].focus_handle(c), c)
                            })
                            .child(icon(I::UserPlus)),
                        )
                        .child(
                            tap("new-group", cx, |p, w, c| p.open_group(w, c))
                                .size(px(43.))
                                .bg(self.tint())
                                .text_color(self.accent())
                                .rounded(px(15.))
                                .child(icon(I::Plus)),
                        )
                    }),
            );
        if self.tab == 1 {
            d = d.child(
                row()
                    .child(space().min_w_0().child(self.input(6)))
                    .child(tap("find", cx, |p, _, c| p.find(c)).child(icon(I::Search))),
            );
            if let Some(uid) = self.found["uid"].as_i64() {
                d = d.child(
                    row().child(self.name(&self.found)).child(space()).child(
                        tap("request", cx, move |p, _, _| {
                            p.call("request", json!({"uid":uid}))
                        })
                        .child("申请添加"),
                    ),
                )
            }
            for a in list(&self.state["requests"]) {
                let uid = n(a);
                d = d.child(
                    row()
                        .child(self.name(self.person(uid)))
                        .child(space())
                        .children([true, false].map(|accept| {
                            tap(
                                ("respond", uid as usize * 2 + accept as usize),
                                cx,
                                move |p, _, _| {
                                    p.call("respond", json!({"uid":uid,"accept":accept}))
                                },
                            )
                            .child(icon(if accept {
                                I::Check
                            } else {
                                I::X
                            }))
                        })),
                );
            }
        } else {
            d =
                d.child(self.input(4)).child(
                    row()
                        .rounded(px(15.))
                        .p_1()
                        .bg(self.colors.pale)
                        .gap_1()
                        .children(["全部", "未读", "群聊"].into_iter().enumerate().map(
                            |(idx, t)| {
                                tap(("filter", idx), cx, move |p, _, _| p.filter = idx)
                                    .flex_1()
                                    .text_size(px(13.))
                                    .h(px(32.))
                                    .rounded(px(11.))
                                    .when(self.filter == idx, |d| {
                                        d.bg(self.colors.base).shadow_sm().text_color(self.accent())
                                    })
                                    .child(t)
                            },
                        )),
                );
        }
        let mut rooms = col().id("rooms").flex_1().overflow_y_scroll().gap_1();
        let q = val(&self.fields[4], cx).to_lowercase();
        for (i, r) in list(&self.state["rooms"]).iter().enumerate() {
            let group = r["owner"].is_number();
            let unread = n(&r["unread"]);
            let title = self.title(r);
            let id = s(&r["room"]).to_string();
            let active = self.room == id;
            if self.tab == 1 && group
                || self.tab == 0
                    && (r["pref"]["hidden"] == true
                        || self.filter == 1 && unread == 0 && !active
                        || self.filter == 2 && !group
                        || !format!("{} {}", title, s(&r["last"]))
                            .to_lowercase()
                            .contains(&q))
            {
                continue;
            }
            let person = self.person(self.peer(r));
            let avatar = self.chat_avatar(r, if self.prefs.dense { 36. } else { 45. });
            let sub = if self.tab == 1 {
                format!("@{} · {}", s(&person["name"]), self.peer(r))
            } else {
                s(&r["last"]).lines().next().unwrap_or_default().into()
            };
            let item = tap(("room", i), cx, move |p, w, c| p.choose(id.clone(), w, c))
                .flex_shrink_0()
                .gap_3()
                .rounded(px(21.))
                .px_3()
                .h(px(if self.prefs.dense { 58. } else { 78. }))
                .when(!active && r["pref"]["pin"] == true, |d| {
                    d.bg(self.colors.pale)
                })
                .hover(|b| {
                    b.bg(if active {
                        self.tint()
                    } else {
                        self.colors.pale
                    })
                })
                .when(active, |d| d.bg(self.tint()))
                .child(avatar)
                .child(
                    col()
                        .flex_1()
                        .gap_1()
                        .child(
                            row()
                                .child(self.titled(r).text_size(px(16.)))
                                .child(space())
                                .when(r["pref"]["pin"] == true, |d| {
                                    d.child(icon(I::Pin).size(px(12.)))
                                })
                                .child(self.note(clock(n(&r["time"])))),
                        )
                        .child(
                            row()
                                .child(self.note(sub).text_size(px(13.)).flex_1())
                                .when(unread > 0, |d| {
                                    d.child(
                                        div()
                                            .bg(self.accent())
                                            .text_color(self.colors.on)
                                            .px_1()
                                            .rounded_full()
                                            .text_xs()
                                            .child(unread.to_string()),
                                    )
                                }),
                        ),
                );
            rooms = rooms.child(item);
        }
        d.child(rooms)
    }
}
impl Render for Pico {
    fn render(&mut self, w: &mut Window, cx: &mut C) -> impl IntoElement {
        let size = w.viewport_size();
        let base = col()
            .size_full()
            .bg(self.ground())
            .text_color(self.ink())
            .text_size(px(15.))
            .relative()
            .capture_key_down(cx.listener(|p, event: &KeyDownEvent, w, c| {
                if !p.login
                    || p.tools.locked
                    || (p.tools.recording.is_some() && event.keystroke.key != "escape")
                {
                    return;
                }
                let k = &event.keystroke;
                let command = if cfg!(target_os = "macos") {
                    k.modifiers.platform
                } else {
                    k.modifiers.control
                };
                match k.key.as_str() {
                    "k" if command => {
                        p.tab = 0;
                        p.panel.clear();
                        p.group_mode = false;
                        w.focus(&p.fields[4].focus_handle(c), c)
                    }
                    "/" if command && !p.room.is_empty() => {
                        p.panel = "search".into();
                        w.focus(&p.fields[7].focus_handle(c), c)
                    }
                    "escape" => {
                        if !p.viewer.is_empty() {
                            p.viewer.clear()
                        } else if !p.menu.is_empty() {
                            p.menu.clear()
                        } else if !p.panel.is_empty() {
                            p.back_tool()
                        } else if p.tab == 2 {
                            p.tab = 0;
                        } else if !p.selected.is_empty() {
                            p.selected.clear()
                        } else if p.group_mode {
                            p.group_mode = false
                        } else {
                            p.choose(String::new(), w, c)
                        }
                    }
                    _ => return,
                }
                c.stop_propagation();
                c.notify()
            }));
        let body = if self.tools.locked {
            self.lock_screen(cx)
        } else if !self.login {
            self.login_page(cx, size.height < px(640.))
        } else if self.tab == 2 {
            let saved = !matches!(self.panel.as_str(), "" | "qr");
            let title = if !saved {
                "个人设置"
            } else if self.panel == "favorites" {
                "我的收藏"
            } else {
                self.panel.as_str()
            };
            col()
                .size_full()
                .justify_center()
                .items_center()
                .bg(self.colors.pale)
                .p_5()
                .child(
                    col()
                        .w_full()
                        .max_w(px(790.))
                        .h_full()
                        .max_h(px(655.))
                        .rounded(px(24.))
                        .overflow_hidden()
                        .bg(self.paper())
                        .shadow_lg()
                        .child(
                            row()
                                .px_5()
                                .py_3()
                                .border_b_1()
                                .border_color(self.colors.border)
                                .when(saved, |d| {
                                    d.child(
                                        tap("back-profile", cx, |p, _, _| p.panel.clear())
                                            .child(icon(I::ChevronLeft)),
                                    )
                                })
                                .child(heavy(title.to_string()).text_lg())
                                .child(space())
                                .child(
                                    tap("settings-close", cx, |p, _, _| {
                                        p.tab = 0;
                                        p.panel.clear()
                                    })
                                    .bg(self.colors.pale)
                                    .rounded_full()
                                    .child(icon(I::X)),
                                ),
                        )
                        .child(self.main_view(cx)),
                )
        } else {
            row()
                .gap_0()
                .size_full()
                .child(self.rail(cx))
                .child(self.sidebar(cx, (f32::from(size.width) * 0.30).clamp(270., 380.)))
                .child(self.main_view(cx))
        };
        base.child(body).when(!self.toast.is_empty(), |d| {
            d.child(
                div()
                    .absolute()
                    .top_3()
                    .right_3()
                    .rounded_lg()
                    .bg(self.accent())
                    .text_color(self.colors.on)
                    .p_3()
                    .child(self.toast.clone()),
            )
        })
    }
}
fn motion() -> Animation {
    Animation::new(Duration::from_millis(360)).with_easing(spring)
}
impl Pico {
    fn message(&self, cmd: &str, id: &str, e: &str) {
        self.call(
            "message",
            json!({"room":self.room,"mid":id,"cmd":cmd,"emoji":e}),
        )
    }
    fn toggle(&mut self, panel: &str) {
        self.panel = if self.panel == panel {
            String::new()
        } else {
            panel.into()
        };
        self.menu.clear()
    }
    fn upload(&self, cx: &C) {
        let future = cx.prompt_for_paths(PathPromptOptions {
            files: true,
            directories: false,
            multiple: false,
            prompt: Some("发送文件".into()),
        });
        let room = self.room.clone();
        let tx = self.tx.clone();
        cx.spawn(async move |_, _| {
            if let Ok(Ok(Some(paths))) = future.await
                && let Some(path) = paths.first()
            {
                let _ = tx.send(("upload", json!({"room":room,"path":path}))).await;
            }
        })
        .detach();
    }
    fn save(&self, f: &V, cx: &C) {
        let future = cx.prompt_for_new_path(
            &std::env::home_dir().unwrap_or_default(),
            Some(s(&f["name"])),
        );
        let room = self.room.clone();
        let key = f["key"].clone();
        let tx = self.tx.clone();
        cx.spawn(async move |_, _| {
            if let Ok(Ok(Some(path))) = future.await {
                let _ = tx
                    .send(("save", json!({"room":room,"key":key,"path":path})))
                    .await;
            }
        })
        .detach();
    }
    fn card(&self, m: &V, i: usize, cx: &C) -> Div {
        let a = &m["widget"];
        let id = s(&m["_id"]).to_string();
        let title = s(&a["title"]).to_string();
        let d = col()
            .gap_2()
            .w(px(250.))
            .p_3()
            .rounded_xl()
            .bg(self.paper())
            .border_1()
            .border_color(self.tint());
        match s(&a["kind"]) {
            "voice" | "music" => d.child(self.playback(m, i, cx)),
            "location" => {
                let url = format!("https://maps.apple.com/?ll={},{}", a["lat"], a["lon"]);
                d.child(
                    tap(("map", i), cx, move |_, _, c| c.open_url(&url))
                        .child(icon(I::MapPin))
                        .child(heavy(title)),
                )
                .child(self.note(format!("{}, {}", a["lat"], a["lon"])))
            }
            "weather" => d
                .bg(self.colors.pale)
                .child(row().child(icon(I::CloudSun)).child(heavy(title)))
                .child(s(&a["value"]).to_string())
                .when(a["forecast"] == true, |d| d.child(self.note("Open-Meteo"))),
            "todo" => {
                let done = list(&a["done"]);
                let items = list(&a["items"]);
                d.child(
                    row()
                        .child(icon(I::ListChecks))
                        .child(heavy("共享待办"))
                        .child(space())
                        .child(self.note(format!("{} / {}", done.len(), items.len()))),
                )
                .child(
                    div()
                        .w_full()
                        .h(px(4.))
                        .rounded_full()
                        .bg(self.ground())
                        .child(
                            div()
                                .h_full()
                                .rounded_full()
                                .bg(self.accent())
                                .w(relative(done.len() as f32 / items.len().max(1) as f32)),
                        ),
                )
                .children(items.iter().enumerate().map(|(k, item)| {
                    let mid = id.clone();
                    let checked = done.contains(&json!(k));
                    tap(("todo", i * 32 + k), cx, move |p, _, _| {
                        p.call(
                            "widget",
                            json!({"room":p.room,"mid":mid,"index":k,"done":!checked}),
                        )
                    })
                    .justify_start()
                    .p_1()
                    .child(
                        row()
                            .size(px(16.))
                            .flex_shrink_0()
                            .rounded_full()
                            .border_1()
                            .border_color(self.accent())
                            .when(checked, |d| {
                                d.bg(self.accent())
                                    .child(icon(I::Check).size(px(13.)).text_color(self.colors.on))
                            }),
                    )
                    .child(
                        div()
                            .when(checked, |d| d.line_through().opacity(0.55))
                            .child(s(item).to_string()),
                    )
                }))
            }
            "timer" => {
                let seconds = ((n(&a["end"]) - stamp() + 999) / 1000).max(0);
                d.child(row().child(icon(I::Timer)).child(heavy(title)))
                    .child(
                        heavy(if seconds > 0 {
                            format!(
                                "{:02}:{:02}:{:02}",
                                seconds / 3600,
                                seconds / 60 % 60,
                                seconds % 60
                            )
                        } else {
                            "已结束".into()
                        })
                        .text_2xl()
                        .text_color(self.accent()),
                    )
                    .child(self.note(clock(n(&a["end"]))))
            }
            "contact" => {
                let uid = n(&a["uid"]);
                d.child(self.note("好友名片")).child(
                    tap(("contact", i), cx, move |p, w, c| {
                        p.choose(String::new(), w, c);
                        p.tab = 1;
                        put(&p.fields[6], uid.to_string(), w, c);
                        p.call("find", json!({"q":uid.to_string()}))
                    })
                    .justify_start()
                    .child(self.avatar(self.person(uid), 38.))
                    .child(col().child(heavy(title)).child(self.note(uid.to_string()))),
                )
            }
            _ => d
                .child(heavy(s(&m["text"]).to_string()))
                .child(self.note(s(&a["value"]).to_string())),
        }
    }
    fn actions(&self, m: &V, i: usize, cx: &C) -> Div {
        let mut d = col()
            .gap_1()
            .p_1()
            .rounded_xl()
            .bg(self.paper())
            .shadow_sm();
        let mid = s(&m["_id"]).to_string();
        d = d.child(
            row().gap_0().children(
                ["👍", "❤️", "😂", "🥺", "🎉", "😮"]
                    .into_iter()
                    .enumerate()
                    .map(|(k, e)| {
                        let id = mid.clone();
                        tap(("emoji", i * 8 + k), cx, move |p, _, _| {
                            p.message("react", &id, e);
                            p.menu.clear()
                        })
                        .child(e)
                    }),
            ),
        );
        let mut ops = row().gap_0().text_xs();
        for (k, (label, cmd)) in [
            ("复制", "copy"),
            ("引用", "reply"),
            ("收藏", "star"),
            ("多选", "select"),
            ("编辑", "edit"),
            ("撤回", "recall"),
            ("删除", "delete"),
        ]
        .into_iter()
        .enumerate()
        {
            if (cmd == "edit" || cmd == "recall") && n(&m["from"]) != self.uid()
                || cmd == "edit" && (!m["widget"].is_null() || !m["file"].is_null())
            {
                continue;
            }
            let msg = m.clone();
            let id = mid.clone();
            ops = ops.child(
                tap(("action", i * 10 + k), cx, move |p, w, c| {
                    match cmd {
                        "copy" => {
                            c.write_to_clipboard(ClipboardItem::new_string(s(&msg["text"]).into()))
                        }
                        "select" => {
                            p.selected.insert(id.clone());
                        }
                        "reply" => {
                            p.reply = msg.clone();
                            p.edit = V::Null;
                            w.focus(&p.fields[5].focus_handle(c), c)
                        }
                        "edit" => {
                            p.private = true;
                            p.edit = json!(id);
                            p.reply = V::Null;
                            put(&p.fields[5], s(&msg["text"]).into(), w, c);
                            w.focus(&p.fields[5].focus_handle(c), c)
                        }
                        _ => p.message(cmd, &id, ""),
                    }
                    p.menu.clear()
                })
                .px_1()
                .child(if cmd == "star" && m["star"] == true {
                    "取消收藏"
                } else {
                    label
                }),
            );
        }
        d.child(ops)
    }
    fn bubble(&self, m: &V, i: usize, cx: &C) -> Div {
        let id = s(&m["_id"]).to_string();
        let from = n(&m["from"]);
        let mine = from == self.uid();
        let f = &m["file"];
        if m["recalled"] == true || m["pat"].is_number() {
            return row()
                .w_full()
                .justify_center()
                .child(self.note(if m["recalled"] == true {
                    format!("{} 撤回了一条消息", s(&self.person(from)["nick"]))
                } else {
                    s(&m["text"]).into()
                }));
        }
        let mut d = col()
            .gap_1()
            .when(mine, |d| d.items_end())
            .when(!mine, |d| d.items_start());
        if !mine && self.current()["owner"].is_number() {
            d = d.child(self.name(self.person(from)).text_xs())
        }
        if m["reply"].is_string() {
            let reply = self
                .rows
                .iter()
                .find(|r| r["_id"] == m["reply"])
                .map(|r| s(&r["text"]))
                .unwrap_or("引用消息");
            d = d.child(self.note(format!("↳ {}", reply.chars().take(34).collect::<String>())))
        }
        let plain = !m["widget"].is_object() && !f.is_object();
        let receipt = || {
            let r = self.current();
            let seen = list(&r["members"])
                .iter()
                .map(n)
                .any(|u| u != self.uid() && n(&r["read"][u.to_string()]) >= n(&m["time"]));
            self.note(if seen { "✓✓" } else { "✓" })
                .text_color(self.accent())
        };
        let content = if m["spoiler"].is_string() {
            let mid = id.clone();
            let hidden = !self.tools.revealed.contains(&id);
            col().rounded_xl().bg(self.tint()).child(
                tap(("spoiler", i), cx, move |p, _, _| {
                    if !p.tools.revealed.remove(&mid) {
                        p.tools.revealed.insert(mid.clone());
                    }
                })
                .child(icon(I::EyeOff))
                .child(if hidden {
                    "点击查看剧透".to_string()
                } else {
                    s(&m["spoiler"]).to_string()
                }),
            )
        } else if m["options"].is_array() {
            let mut poll = col()
                .gap_2()
                .w(px(252.))
                .p_3()
                .rounded_xl()
                .bg(self.colors.pale)
                .child(heavy(s(&m["text"]).to_string()));
            for (k, opt) in list(&m["options"]).iter().enumerate() {
                let mid = id.clone();
                let votes = m["votes"]
                    .as_object()
                    .map(|v| v.values().filter(|v| v.as_u64() == Some(k as u64)).count())
                    .unwrap_or_default();
                poll = poll.child(
                    tap(("vote", i * 12 + k), cx, move |p, _, _| {
                        p.call(
                            "message",
                            json!({"room":p.room,"mid":mid,"cmd":"vote","index":k}),
                        )
                    })
                    .bg(if m["votes"][self.uid().to_string()] == k {
                        self.tint()
                    } else {
                        self.paper()
                    })
                    .child(s(opt).to_string())
                    .child(space())
                    .child(votes.to_string()),
                );
            }
            poll
        } else if m["widget"].is_object() {
            self.card(m, i, cx)
        } else if f.is_object() {
            let key = s(&f["key"]).to_string();
            let file = f.clone();
            let mut media = col().max_w(px(270.));
            if let Some(pic) = self.images.get(&key) {
                media = media.child(
                    tap(("photo", i), cx, move |p, _, _| p.viewer = key.clone())
                        .p_0()
                        .child(
                            img(pic.clone())
                                .w(px(224.))
                                .h(px(170.))
                                .rounded_lg()
                                .object_fit(ObjectFit::Contain),
                        ),
                )
            } else if s(&f["mime"]).starts_with("image/") {
                media = media.child(
                    tap(("fetch", i), cx, move |p, _, _| {
                        p.call("download", json!({"room":p.room,"key":key}))
                    })
                    .child(icon(I::Eye))
                    .child("查看图片"),
                );
            }
            media.child(
                tap(("download", i), cx, move |p, _, c| p.save(&file, c))
                    .child(icon(I::Download))
                    .child(self.note(s(&f["name"]).to_string())),
            )
        } else {
            let key = id.clone();
            let text = s(&m["text"]).to_string();
            let mut b = col()
                .rounded(px(20.))
                .when(mine, |b| b.rounded_br(px(6.)))
                .when(!mine, |b| b.rounded_bl(px(6.)))
                .bg(if mine { self.tint() } else { self.colors.pale })
                .px(px(14.))
                .py(px(10.))
                .max_w(px(395.))
                .child(
                    div()
                        .id(("text", i))
                        .on_click(cx.listener(move |p, ev: &ClickEvent, _, c| {
                            if ev.click_count() == 2 {
                                p.message("react", &key, "👍");
                                c.notify()
                            }
                        }))
                        .child(text),
                );
            for (j, l) in list(&m["links"]).iter().enumerate() {
                let url = s(&l["url"]).to_string();
                if url.starts_with("https://") || url.starts_with("http://") {
                    b = b.child(
                        tap(("link", i * 10 + j), cx, move |_, _, c| c.open_url(&url))
                            .text_color(self.accent())
                            .child(icon(I::Link))
                            .child(s(&l["host"]).to_string()),
                    )
                }
            }
            b.when(mine, |b| {
                b.relative()
                    .pr(px(38.))
                    .child(receipt().absolute().right_2().bottom_1())
            })
        };
        let key = id.clone();
        let mut line = row()
            .gap_1()
            .when(mine, |a| a.flex_row_reverse())
            .child(content)
            .child(
                tap(("more", i), cx, move |p, _, _| {
                    p.menu = if p.menu == key {
                        String::new()
                    } else {
                        key.clone()
                    };
                    p.panel.clear()
                })
                .p_1()
                .opacity(0.55)
                .child(icon(I::Ellipsis).size(px(15.))),
            );
        if !self.selected.is_empty() {
            let key = id.clone();
            line = line.child(
                tap(("select", i), cx, move |p, _, _| {
                    if !p.selected.remove(&key) && p.selected.len() < 50 {
                        p.selected.insert(key.clone());
                    }
                })
                .child(if self.selected.contains(&id) {
                    "◉"
                } else {
                    "○"
                }),
            )
        }
        d = d.child(line);
        let mut meta = row().gap_1().flex_wrap().max_w(px(320.));
        if m["star"] == true {
            meta = meta.child(icon(I::Star).size(px(13.)).text_color(self.accent()))
        }
        let replies = reactions(m, self.uid());
        let has_reactions = !replies.is_empty();
        for (k, (emoji, (total, own))) in replies.into_iter().enumerate() {
            let mid = id.clone();
            let label = format!("{emoji} {total}");
            meta = meta.child(
                tap(("reaction", i * 128 + k), cx, move |p, _, _| {
                    p.message("react", &mid, &emoji)
                })
                .px_2()
                .py_1()
                .rounded_full()
                .text_xs()
                .bg(if own { self.tint() } else { self.colors.pale })
                .child(label),
            )
        }
        if (mine && !plain) || m["star"] == true || has_reactions {
            if mine && !plain {
                meta = meta.child(receipt())
            }
            d = d.child(meta)
        }
        if self.menu == id {
            d = d.child(
                self.actions(m, i, cx)
                    .with_animation(("actions", i), motion(), |a, t| {
                        a.relative().top(px((1. - t) * 7.)).opacity(t.min(1.))
                    }),
            )
        }
        row()
            .w_full()
            .items_start()
            .when(mine, |r| r.justify_end())
            .when(!mine, |r| {
                r.child(
                    row()
                        .id(("pat", i))
                        .cursor_pointer()
                        .on_click(cx.listener(move |p, ev: &ClickEvent, _, c| {
                            if ev.click_count() == 2 {
                                p.post(json!({"pat":from}))
                            } else {
                                p.notice("双击头像拍一拍")
                            }
                            c.notify()
                        }))
                        .child(self.avatar(self.person(from), 32.)),
                )
            })
            .child(d)
    }
}
impl Pico {
    fn appearance(&self, cx: &C) -> Div {
        let modes =
            row()
                .w_full()
                .rounded_xl()
                .bg(self.colors.pale)
                .p_1()
                .gap_1()
                .children(["跟随系统", "浅色", "深色"].into_iter().enumerate().map(
                    |(i, label)| {
                        tap(("mode", i), cx, move |p, w, c| {
                            p.prefs.mode = i;
                            p.apply_theme(w, c)
                        })
                        .flex_1()
                        .gap_1()
                        .text_size(px(13.))
                        .when(i == self.prefs.mode, |b| {
                            b.bg(self.colors.base).text_color(self.accent()).shadow_sm()
                        })
                        .child(icon([I::Monitor, I::Sun, I::Moon][i]).size(px(15.)))
                        .child(label)
                    },
                ));
        let tones = row()
            .w_full()
            .gap_1()
            .children(
                TONES
                    .into_iter()
                    .enumerate()
                    .map(|(i, (name, day, night))| {
                        tap(("palette", i), cx, move |p, w, c| {
                            p.prefs.tone = i;
                            p.apply_theme(w, c)
                        })
                        .flex_1()
                        .flex_col()
                        .p_0()
                        .child(
                            row()
                                .justify_center()
                                .rounded_full()
                                .size(px(31.))
                                .bg(rgb(if self.dark { night } else { day }))
                                .when(i == self.prefs.tone, |b| {
                                    b.child(icon(I::Check).text_color(self.colors.on))
                                }),
                        )
                        .child(self.note(name))
                    }),
            );
        col()
            .w_full()
            .gap_3()
            .child(heavy("外观与操作").text_color(self.accent()))
            .child(modes)
            .child(tones)
            .child(
                tap("dense", cx, |p, _, _| {
                    p.prefs.dense = !p.prefs.dense;
                    p.prefs.save()
                })
                .child("紧凑排列")
                .child(space())
                .child(
                    row()
                        .rounded_full()
                        .w(px(38.))
                        .p(px(3.))
                        .bg(if self.prefs.dense {
                            self.accent()
                        } else {
                            self.colors.muted
                        })
                        .when(self.prefs.dense, |b| b.justify_end())
                        .child(div().size(px(15.)).bg(self.colors.base).rounded_full()),
                ),
            )
    }
    fn profile(&self, cx: &C) -> Div {
        let me = self.me();
        let uid = self.uid();
        let mut badges = row();
        for (i, b) in list(&me["ownedBadges"]).iter().enumerate() {
            let mut worn = self
                .tools
                .badges
                .clone()
                .unwrap_or_else(|| list(&me["wornBadges"]).to_vec());
            let active = worn.contains(b);
            if active {
                worn.retain(|v| v != b)
            } else {
                worn.push(b.clone())
            }
            badges = badges.child(
                tap(("badge", i), cx, move |p, _, _| {
                    p.tools.badges = Some(worn.clone())
                })
                .flex_col()
                .flex_1()
                .bg(self.colors.pale)
                .when(active, |d| {
                    d.bg(self.tint())
                        .text_color(self.accent())
                        .border_1()
                        .border_color(self.accent())
                })
                .when_some(self.badges.get(s(b)), |d, b| {
                    d.child(img(b.clone()).size(px(42.)))
                })
                .child(match s(b) {
                    "picodev" => "PicoDev",
                    "tester" => "Tester",
                    _ => "Bot",
                }),
            );
        }
        let info=col().w(px(319.)).gap_3()
           .child(row().gap_3().child(tap("avatar-edit",cx,|p,_,c|p.pick_file("avatarUpload",c)).relative().p_0().child(self.avatar(me,62.)).child(row().absolute().bottom_0().right_0().p_1().bg(self.accent()).text_color(self.colors.on).rounded_full().child(icon(I::Camera).size(px(15.))))).child(col().flex_1().child(self.name(me).text_lg()).child(self.note(format!("@{} · {uid}",s(&me["name"])))).child(self.note(s(&me["email"]).to_string()))))
           .child(tap("show-qr",cx,|p,_,_|p.toggle("qr")).bg(self.tint()).text_color(self.accent()).rounded_xl().child(icon(I::QrCode)).child("主页 · 好友码").child(space()).child(icon(I::ChevronRight)))
           .when(self.panel=="qr",|d|d.child(col().items_center().gap_2()
              .when_some(self.qr.clone(),|d,pic|d.child(img(pic).size(px(177.)).rounded_lg()))
              .child(tap("copy-qr",cx,move|p,_,c|{c.write_to_clipboard(ClipboardItem::new_string(format!("{}/?friend={uid}",net::origin())));p.notice("好友链接已复制")}).text_color(self.accent()).child(icon(I::Link)).child("复制好友链接"))))
           .child(heavy("昵称").text_sm())
           .child(self.input(2))
            .child(heavy("签名").text_sm()).child(self.input(11))
            .child(
                row()
                    .child(
                        tap("save", cx, |p, _, c| {
                            p.call("profile", json!({"nick":val(&p.fields[2],c),"bio":val(&p.fields[11],c),"invisible":p.me()["invisible"]}))
                        })
                        .bg(self.accent()).text_color(self.colors.on).flex_1()
                        .child("保存资料"),
                    )
                    .child(
                        tap("invisible", cx, |p, _, _| {
                            p.call("profile", json!({"nick":p.me()["nick"],"bio":p.me()["bio"],"invisible":p.me()["invisible"]!=true}))
                        })
                        .child(if me["invisible"] == true { "取消隐身" } else { "隐身" }),
                    ),
            )
            .child(self.mood_form(cx))
            .when(!list(&me["ownedBadges"]).is_empty(),|d|d.child(heavy("我的徽章")).child(badges)
            .child(row().child(tap("clear-badges",cx,|p,_,_|p.tools.badges=Some(vec![])).child("全部摘下")).child(space()).child(tap("save-badges",cx,|p,_,_|p.call("wearBadges",json!({"badges":p.tools.badges.clone().unwrap_or_else(||list(&p.me()["wornBadges"]).to_vec())}))).bg(self.accent()).text_color(self.colors.on).child("保存佩戴"))))
            .child(self.account_bottom(cx));
        let settings = col()
            .flex_1()
            .gap_3()
            .child(self.appearance(cx))
            .child(
                row()
                    .child(self.page_button("快捷键", I::Keyboard, cx).flex_1())
                    .child(
                        self.button("打开安装目录", I::Folder, cx, |_, _, _| {
                            if let Ok(path) = std::env::current_exe()
                                && let Some(parent) = path.parent()
                            {
                                let _ = std::process::Command::new(if cfg!(windows) {
                                    "explorer.exe"
                                } else {
                                    "open"
                                })
                                .arg(if cfg!(windows) {
                                    parent
                                } else {
                                    parent.ancestors().nth(3).unwrap_or(parent)
                                })
                                .spawn();
                            }
                        })
                        .flex_1(),
                    ),
            )
            .child(heavy("聊天与通知").text_color(self.accent()))
            .child(
                col()
                    .bg(self.colors.pale)
                    .p_2()
                    .rounded_xl()
                    .child(
                        tap("global-type", cx, |p, _, _| {
                            p.call("typewriter", json!({"enabled":p.me()["typewriter"]==false}))
                        })
                        .child(icon(I::Keyboard).text_color(self.accent()))
                        .child("打字机")
                        .child(space())
                        .child(self.note(if me["typewriter"] == false {
                            "已关闭"
                        } else {
                            "已开启"
                        })),
                    )
                    .child(
                        tap("favorites", cx, |p, _, _| {
                            p.panel = "favorites".into();
                            p.call("favorites", json!({}))
                        })
                        .child(icon(I::Star).text_color(self.accent()))
                        .child("收藏")
                        .child(space())
                        .child(icon(I::ChevronRight)),
                    ),
            )
            .child(self.extras(cx))
            .child(
                tap("logout", cx, |p, _, _| p.call("logout", json!({})))
                    .text_color(rgb(0xcf4148))
                    .child(icon(I::LogOut))
                    .child("退出登录"),
            )
            .child(
                self.note(format!("PicoChat  v0.11   /   {}", env!("PICO_REV")))
                    .text_center(),
            );
        row()
            .w_full()
            .items_start()
            .gap_6()
            .child(info)
            .child(settings)
    }
    fn controls(&self, cx: &C) -> Div {
        let mut d = col().bg(self.paper()).rounded_xl().mx_3().p_3().gap_2();
        let r = self.current();
        match self.panel.as_str() {
            "announcement" => {
                d = d.child(
                    col()
                        .id("announcement-detail")
                        .overflow_y_scroll()
                        .max_h(px(166.))
                        .child(s(&r["announcement"]).to_string()),
                )
            }
            "search" => {
                d = d
                    .child(self.input(7))
                    .child(self.note("搜索已加载消息 · 可上滑载入更早记录"))
            }
            "info" => {
                if !r["owner"].is_number() {
                    let peer = self.peer(r);
                    let person = self.person(peer);
                    d = d.child(
                        row()
                            .child(self.avatar(person, 36.))
                            .child(self.name(person))
                            .child(self.note(format!(
                                "@{} · {} · 联系 {} 天",
                                s(&person["name"]),
                                peer,
                                n(&r["days"])
                            )))
                            .child(space())
                            .child(
                                tap("pat", cx, move |p, _, _| p.post(json!({"pat":peer})))
                                    .child("拍一拍"),
                            ),
                    );
                    for uid in [peer, self.uid()] {
                        if let Some(t) = r["memories"][uid.to_string()].as_str() {
                            d = d
                                .child(self.note(format!("{} · {t}", s(&self.person(uid)["nick"]))))
                        }
                    }
                    d = d.child(
                        row().child(space().child(self.input(12))).child(
                            tap("space", cx, |p, w, c| {
                                p.call("space", json!({"room":p.room,"text":val(&p.fields[12],c)}));
                                put(&p.fields[12], String::new(), w, c)
                            })
                            .child("更新空间"),
                        ),
                    )
                }
            }
            "emoji" => {
                d = d.child(
                    row().flex_wrap().gap_1().children(
                        [
                            "😀", "😂", "🥺", "🥰", "😎", "😭", "😮", "👍", "❤️", "🎉", "✨", "🤝",
                            "👋", "🤔", "🐋", "🌿",
                        ]
                        .iter()
                        .enumerate()
                        .map(|(i, e)| {
                            tap(("insert", i), cx, move |p, w, c| {
                                let mut text = val(&p.fields[5], c);
                                let range = p.fields[5].read(c).selected_range();
                                if text.get(range.clone()).is_some() {
                                    text.replace_range(range, e);
                                    put(&p.fields[5], text, w, c);
                                    w.focus(&p.fields[5].focus_handle(c), c)
                                }
                            })
                            .child(*e)
                        }),
                    ),
                );
            }
            _ => {}
        }
        d
    }
    fn group_picker(&self, cx: &C) -> Div {
        let mut items = col().id("group-list").overflow_y_scroll().flex_1().gap_1();
        let q = val(&self.fields[10], cx).to_lowercase();
        for r in list(&self.state["rooms"])
            .iter()
            .filter(|r| !r["owner"].is_number())
        {
            let uid = self.peer(r);
            let person = self.person(uid);
            if !format!("{} {} {}", self.title(r), s(&person["name"]), uid)
                .to_lowercase()
                .contains(&q)
            {
                continue;
            }
            let checked = self.group_members.contains(&uid);
            items = items.child(
                tap(("friend", uid as usize), cx, move |p, _, _| {
                    if !p.group_members.remove(&uid) {
                        p.group_members.insert(uid);
                    }
                })
                .flex_shrink_0()
                .rounded_xl()
                .when(checked, |b| b.bg(self.colors.pale))
                .child(self.avatar(person, 38.))
                .child(
                    col()
                        .flex_1()
                        .child(self.titled(r))
                        .child(self.note(format!("@{}", s(&person["name"])))),
                )
                .child(
                    row()
                        .size(px(22.))
                        .rounded_full()
                        .justify_center()
                        .border_1()
                        .border_color(self.colors.muted)
                        .when(checked, |b| {
                            b.bg(self.accent())
                                .border_color(self.accent())
                                .child(icon(I::Check).size(px(15.)).text_color(self.colors.on))
                        }),
                ),
            );
        }
        col()
            .w(px(396.))
            .h_full()
            .max_h(px(590.))
            .p_5()
            .bg(self.colors.base)
            .rounded(px(24.))
            .shadow_md()
            .gap_3()
            .child(
                row()
                    .child(heavy("创建群聊").text_lg())
                    .child(space())
                    .child(
                        tap("cancel-group", cx, |p, _, _| p.group_mode = false).child(icon(I::X)),
                    ),
            )
            .child(self.input(9))
            .child(self.input(10))
            .child(items)
            .child(
                tap("group", cx, |p, _, c| {
                    if p.group_members.is_empty() || val(&p.fields[9], c).trim().is_empty() {
                        p.notice("填写群名并勾选好友");
                        return;
                    }
                    p.call(
                        "group",
                        json!({"title":val(&p.fields[9],c),"members":p.group_members}),
                    );
                })
                .bg(self.accent())
                .text_color(self.colors.on)
                .rounded_xl()
                .child(format!("创建群聊 · 已选 {}", self.group_members.len())),
            )
    }
    fn main_view(&self, cx: &C) -> Div {
        let d = col()
            .flex_1()
            .h_full()
            .bg(self.paper())
            .when(self.tab == 2, |d| d.rounded_b(px(24.)))
            .overflow_hidden();
        if !self.viewer.is_empty()
            && let Some(pic) = self.images.get(&self.viewer)
        {
            return d.child(
                tap("viewer", cx, |p, _, _| p.viewer.clear())
                    .size_full()
                    .bg(rgb(0x101818))
                    .child(img(pic.clone()).size_full().object_fit(ObjectFit::Contain)),
            );
        }
        if self.tab == 2 && self.panel == "favorites" {
            let mut items = col().id("saved").overflow_y_scroll().gap_2().p_4();
            for (i, m) in list(&self.saved["rows"]).iter().enumerate() {
                let room = s(&m["room"]).to_string();
                items = items.child(
                    tap(("saved", i), cx, move |p, w, c| {
                        p.choose(room.clone(), w, c)
                    })
                    .bg(self.paper())
                    .p_3()
                    .justify_start()
                    .child(
                        col()
                            .child(self.note(clock(n(&m["time"]))))
                            .child(s(&m["text"]).to_string()),
                    ),
                )
            }
            return d.child(items);
        }
        if self.tab == 2 && !matches!(self.panel.as_str(), "" | "qr") {
            return self.account_page(cx);
        }
        if self.tab == 2 {
            return d.items_center().child(
                col()
                    .id("profile")
                    .overflow_y_scroll()
                    .h_full()
                    .w_full()
                    .p_5()
                    .child(self.profile(cx).flex_shrink_0()),
            );
        }
        if self.tab == 1 && self.group_mode {
            return d
                .p_4()
                .items_center()
                .justify_center()
                .child(self.group_picker(cx));
        }
        if self.room.is_empty() {
            return d
                .items_center()
                .justify_center()
                .gap_4()
                .child(img(self.colors.welcome.clone()).w(px(270.)).h(px(180.)))
                .child(heavy("从一条消息开始").text_size(px(23.)))
                .child(
                    row()
                        .child(
                            tap("start-chat", cx, |p, w, c| {
                                p.group_mode = false;
                                p.tab = 1;
                                w.focus(&p.fields[6].focus_handle(c), c)
                            })
                            .bg(self.accent())
                            .text_color(self.colors.on)
                            .rounded_full()
                            .px_4()
                            .py_3()
                            .child(icon(I::MessageCirclePlus))
                            .child("发起聊天"),
                        )
                        .child(
                            tap("create-group", cx, |p, w, c| p.open_group(w, c))
                                .bg(self.tint())
                                .text_color(self.accent())
                                .rounded_full()
                                .px_4()
                                .py_3()
                                .child(icon(I::Users))
                                .child("建群"),
                        ),
                );
        }
        if !matches!(
            self.panel.as_str(),
            "" | "announcement" | "search" | "emoji"
        ) {
            return self.tool_sheet(cx);
        }
        let r = self.current();
        let peer = self.person(self.peer(r));
        let status = if r["owner"].is_number() {
            format!("{} 人", list(&r["members"]).len())
        } else {
            format!("{}  {}", s(&peer["status"]), s(&peer["mood"]))
        };
        let head = row()
            .bg(self.paper())
            .px_4()
            .h(px(72.))
            .border_b_1()
            .border_color(self.colors.border)
            .flex_shrink_0()
            .child(
                tap("back", cx, |p, w, c| p.choose(String::new(), w, c))
                    .child(icon(I::ChevronLeft)),
            )
            .child(self.chat_avatar(r, 45.))
            .child(
                col()
                    .child(self.titled(r).text_size(px(16.)))
                    .child(self.note(status)),
            )
            .child(space())
            .child(
                tap("search", cx, |p, w, c| {
                    p.toggle("search");
                    w.focus(&p.fields[7].focus_handle(c), c)
                })
                .child(icon(I::Search)),
            )
            .child(tap("info", cx, |p, _, _| p.toggle("info")).child(icon(I::Ellipsis)));
        let q = if self.panel == "search" {
            val(&self.fields[7], cx).to_lowercase()
        } else {
            String::new()
        };
        let mut log = col()
            .id(("history", self.sequence))
            .track_scroll(&self.scroll)
            .overflow_y_scroll()
            .flex_1()
            .px_4()
            .py_3()
            .gap_2();
        if self.more {
            log = log.child(
                tap("earlier", cx, |p, _, _| {
                    p.call(
                        "history",
                        json!({"room":p.room,"page":true,"before":p.rows[0]["time"]}),
                    )
                })
                .child(self.note("更早消息")),
            )
        }
        let mut time = 0;
        for (i, m) in self.rows.iter().enumerate() {
            if !s(&m["text"]).to_lowercase().contains(&q) {
                continue;
            }
            if n(&m["time"]) - time > 300000 {
                log = log.child(
                    self.note(clock(n(&m["time"])))
                        .text_center()
                        .flex_shrink_0(),
                )
            }
            time = n(&m["time"]);
            log = log.child(self.bubble(m, i, cx).flex_shrink_0())
        }
        let mut footer = col().gap_2().flex_shrink_0().px_4().pt_2().pb_4();
        if self.tools.spoiler || self.tools.due > 0 || !self.tools.mentions.is_empty() {
            let mut text = String::new();
            if self.tools.spoiler {
                text.push_str("剧透  ")
            }
            if self.tools.due > 0 {
                text += &format!("定时 {}  ", clock(self.tools.due))
            }
            if !self.tools.mentions.is_empty() {
                text += &format!("@ {} 人", self.tools.mentions.len())
            }
            footer = footer.child(
                row().child(self.note(text)).child(
                    tap("clear-options", cx, |p, _, _| {
                        p.tools.spoiler = false;
                        p.tools.due = 0;
                        p.tools.mentions.clear()
                    })
                    .child(icon(I::X)),
                ),
            )
        }
        if !self.typing.is_empty() {
            let mut live = row().w_full();
            for (uid, (draft, _)) in self.typing.iter().take(3) {
                live = live
                    .child(self.avatar(self.person(*uid), 23.))
                    .child(div().flex_1().truncate().child(preview_text(draft)))
            }
            footer = footer.child(live)
        }
        if !self.selected.is_empty() {
            let mut a = row().child(heavy(format!("已选 {}", self.selected.len())));
            for (cmd, label) in [("star", "收藏"), ("delete", "删除"), ("cancel", "取消")] {
                a = a.child(
                    tap(cmd, cx, move |p, _, _| {
                        if cmd != "cancel" {
                            p.call("batch", json!({"room":p.room,"cmd":cmd,"ids":p.selected}))
                        }
                        p.selected.clear()
                    })
                    .child(label),
                )
            }
            footer = footer.child(a)
        }
        if self.failed.as_ref().is_some_and(|b| b["room"] == self.room) {
            footer = footer.child(
                tap("retry", cx, |p, _, _| {
                    if let Some(b) = p.failed.take() {
                        p.call("send", b)
                    }
                })
                .child("发送失败 · 重试"),
            )
        }
        if self.reply.is_object() || self.edit.is_string() {
            footer = footer.child(
                row()
                    .child(self.note(if self.edit.is_string() {
                        "编辑消息".into()
                    } else {
                        format!("引用 · {}", s(&self.reply["text"]))
                    }))
                    .child(
                        tap("cancel-edit", cx, |p, _, _| {
                            p.reply = V::Null;
                            p.edit = V::Null
                        })
                        .child(icon(I::X)),
                    ),
            )
        }
        footer = footer.child(
            row()
                .bg(self.colors.pale)
                .rounded_full()
                .gap(px(2.))
                .min_h(px(56.))
                .p(px(6.))
                .child(
                    tap("plus", cx, |p, _, _| p.toggle("plus"))
                        .child(icon(if self.panel == "plus" { I::X } else { I::Plus })),
                )
                .child(
                    tap("emojis", cx, |p, _, _| p.toggle("emoji"))
                        .child(img(self.colors.smile.clone()).size(px(20.))),
                )
                .child(
                    space().min_w_0().child(
                        Input::new(&self.fields[5])
                            .on_paste({
                                let this = cx.weak_entity();
                                move |_, _, cx| {
                                    let _ = this.update(cx, |p, c| {
                                        p.private = true;
                                        p.preview(c);
                                        c.notify()
                                    });
                                    false
                                }
                            })
                            .appearance(false)
                            .bordered(false),
                    ),
                )
                .when(r["owner"].is_null() && r["shared"] != false, |d| {
                    d.child(
                        tap("privacy", cx, |p, _, c| {
                            p.private = !p.private;
                            p.preview(c);
                            p.notice(if p.private {
                                "隐私输入"
                            } else {
                                "实时输入已开启，对方可见"
                            })
                        })
                        .text_color(self.accent())
                        .child(icon(if self.private {
                            I::EyeOff
                        } else {
                            I::Eye
                        })),
                    )
                })
                .child(
                    tap("send", cx, |p, w, c| p.send(w, c))
                        .bg(self.accent())
                        .text_color(self.colors.on)
                        .rounded_full()
                        .size(px(44.))
                        .child(icon(I::Send)),
                ),
        );
        let notice = s(&r["announcement"]).to_string();
        d.relative()
            .when_some(self.images.get(s(&r["wallpaper"])), |d, photo| {
                d.child(
                    img(photo.clone())
                        .absolute()
                        .inset_0()
                        .size_full()
                        .object_fit(ObjectFit::Cover),
                )
            })
            .child(head)
            .when(!notice.is_empty(), |d| {
                d.child(
                    tap("notice", cx, |p, _, _| p.toggle("announcement"))
                        .mx_4()
                        .mt_2()
                        .flex_shrink_0()
                        .rounded_xl()
                        .bg(self.colors.pale)
                        .text_color(self.accent())
                        .child(icon(I::Megaphone).size(px(17.)))
                        .child(heavy("群公告").text_sm())
                        .child(self.note(notice).flex_1())
                        .child(icon(I::ChevronRight)),
                )
            })
            .child(
                log.with_animation(("switch", self.sequence), motion(), |d, t| {
                    d.relative()
                        .left(px((1. - t) * 13.))
                        .opacity((0.5 + t * 0.5).min(1.))
                }),
            )
            .when(!self.panel.is_empty(), |d| {
                d.child(self.controls(cx).with_animation(
                    ("panel", self.sequence),
                    motion(),
                    |d, t| d.relative().top(px((1. - t) * 12.)),
                ))
            })
            .child(footer)
    }
}
#[cfg(test)]
mod tests {
    use super::{I, json, merge, reactions, spring, utf16_byte};
    #[test]
    fn icon_bundle() {
        let assets = gpui_kit_assets::AllAssets;
        for i in [
            I::MessageCircle,
            I::Settings,
            I::Users,
            I::Search,
            I::PanelRight,
            I::ArrowUp,
            I::UserPlus,
            I::EyeOff,
            I::Ellipsis,
            I::Heart,
            I::Check,
            I::Timer,
            I::ListChecks,
            I::Keyboard,
            I::QrCode,
            I::Megaphone,
            I::ChevronLeft,
            I::Monitor,
            I::Mail,
            I::Send,
            I::Lock,
            I::AtSign,
            I::MessageCirclePlus,
        ] {
            let path = i.path();
            let bytes = gpui::AssetSource::load(&assets, &path).unwrap().unwrap();
            assert!(bytes.windows(4).any(|x| x == b"<svg"), "{path}");
        }
    }
    #[test]
    fn incremental_history() {
        let mut rows = vec![json!({"_id":"1","time":1}), json!({"_id":"2","time":2})];
        let patch = json!({"ids":["1","2","3"],"rows":[{"_id":"3","time":3},{"_id":"1","time":1,"text":"edited"}]});
        merge(&mut rows, &patch);
        merge(&mut rows, &patch);
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0]["text"], "edited");
        assert_eq!(rows[1]["_id"], "3");
    }
    #[test]
    fn multiple_reactions() {
        let counts = reactions(
            &json!({"reactions":{"1":"🥺","2":"🥺"},"extraReactions":{"2":["❤️"]}}),
            1,
        );
        assert_eq!(counts["🥺"], (2, true));
        assert_eq!(counts["❤️"], (1, false));
    }
    #[test]
    fn cursor_is_utf16() {
        assert_eq!(utf16_byte("中🐋文", 3), 7);
        assert_eq!(utf16_byte("中🐋文", 2), 3);
        assert_eq!(utf16_byte("中🐋文", 200), 10);
    }
    #[test]
    fn transition_settles() {
        assert_eq!(spring(0.), 0.);
        assert_eq!(spring(1.), 1.);
        assert!(spring(0.35) > 1.);
    }
}
