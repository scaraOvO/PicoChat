use async_channel::{Receiver, Sender};
use base64::{Engine, engine::general_purpose::STANDARD};
use futures_util::{SinkExt, StreamExt};
use serde_json::{Value as V, json};
use std::{path::PathBuf, time::Duration};
use tokio_tungstenite::{connect_async, tungstenite::Message};

pub type Job = (&'static str, V);
pub enum Event {
    Data(&'static str, V, V),
    Fail(&'static str, V, String),
    Image(String, Vec<u8>),
    Live(V),
    Offline,
    Reset,
}
pub fn origin() -> String {
    std::env::var("PICO_SERVER")
        .ok()
        .filter(|s| s.starts_with("https://") || s.starts_with("http://127.0.0.1:"))
        .unwrap_or_else(|| "https://pico.xym.one".into())
        .trim_end_matches('/')
        .into()
}
pub struct Network {
    jobs: Sender<Job>,
    drafts: tokio::sync::watch::Sender<V>,
}
impl Network {
    pub fn send(&self, job: Job) {
        if job.0 == "typing" {
            let _ = self.drafts.send(job.1);
        } else {
            let _ = self.jobs.try_send(job);
        }
    }
}
impl std::ops::Deref for Network {
    type Target = Sender<Job>;
    fn deref(&self) -> &Self::Target {
        &self.jobs
    }
}
pub fn start() -> (
    Network,
    Receiver<Event>,
    std::sync::mpsc::Sender<crate::audio::Action>,
) {
    let (drafts, typing) = tokio::sync::watch::channel(V::Null);
    let (tx, rx) = async_channel::unbounded();
    let (out, events) = async_channel::unbounded();
    let audio = crate::audio::start(out.clone());
    std::thread::spawn(move || {
        tokio::runtime::Builder::new_multi_thread()
            .worker_threads(2)
            .enable_all()
            .build()
            .unwrap()
            .block_on(run(rx, out, typing))
    });
    (Network { jobs: tx, drafts }, events, audio)
}
async fn socket(
    base: String,
    token: String,
    out: Sender<Event>,
    mut typing: tokio::sync::watch::Receiver<V>,
) {
    let url = format!("{}/live", base.replacen("http", "ws", 1));
    let mut backoff = 1;
    loop {
        if let Ok((mut ws, _)) = connect_async(&url).await {
            typing.mark_unchanged();
            let auth = json!({"token":token});
            if ws
                .send(Message::Text(auth.to_string().into()))
                .await
                .is_ok()
            {
                loop {
                    tokio::select! {
                    frame=tokio::time::timeout(Duration::from_secs(90),ws.next())=>match frame{
                    Ok(Some(Ok(Message::Text(s))))=>if let Ok(data)=serde_json::from_str(&s){backoff=1;if out.send(Event::Live(data)).await.is_err(){return}},
                    Ok(Some(Ok(Message::Ping(_))))=>{if ws.flush().await.is_err(){break}},
                    Ok(Some(Ok(Message::Pong(_))))=>{},
                    _=>break
                    },
                    res=typing.changed()=>{
                    if res.is_err(){return}
                    let v=typing.borrow_and_update().to_string();
                    if ws.send(Message::Text(v.into())).await.is_err(){break}
                    }
                    }
                }
            }
        }
        if out.send(Event::Offline).await.is_err() {
            return;
        }
        tokio::time::sleep(Duration::from_secs(backoff)).await;
        backoff = (backoff * 2).min(20);
    }
}
async fn run(rx: Receiver<Job>, out: Sender<Event>, typing: tokio::sync::watch::Receiver<V>) {
    let client = reqwest::Client::builder()
        .user_agent(concat!("PicoChat Desktop/0.11 ", env!("PICO_REV")))
        .timeout(Duration::from_secs(25))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .unwrap();
    let base = origin();
    let key = keyring::Entry::new("chat.picochat.desktop", &base).ok();
    let mut token = key
        .as_ref()
        .and_then(|k| k.get_password().ok())
        .unwrap_or_default();

    let connect = |token: String| {
        tokio::spawn(socket(base.clone(), token, out.clone(), {
            let mut rx = typing.clone();
            rx.mark_unchanged();
            rx
        }))
    };
    let mut live = (!token.is_empty()).then(|| connect(token.clone()));
    if live.is_some() {
        let _ = out.try_send(Event::Data("resume", V::Null, V::Null));
    }
    while let Ok((op, b)) = rx.recv().await {
        if op == "avatar" {
            if let Some(path) = b.as_str().filter(|s| s.starts_with("/avatar/")) {
                let client = client.clone();
                let out = out.clone();
                let url = format!("{base}{path}");
                let id = path.to_string();
                tokio::spawn(async move {
                    if let Ok(r) = client.get(url).send().await
                        && r.status().is_success()
                        && let Ok(bytes) = r.bytes().await
                    {
                        let _ = out.try_send(Event::Image(id, bytes.to_vec()));
                    }
                });
            }
            continue;
        }
        let login = matches!(op, "login" | "register");
        if login && !token.is_empty() {
            continue;
        }
        if !login && token.is_empty() {
            continue;
        }
        if op == "geocode" {
            let out = out.clone();
            let client = client.clone();
            tokio::spawn(async move {
                let result = async {
                    client
                        .get("https://geocoding-api.open-meteo.com/v1/search")
                        .query(&[
                            ("name", b["name"].as_str().unwrap_or("")),
                            ("language", "zh"),
                            ("count", "8"),
                        ])
                        .send()
                        .await?
                        .error_for_status()?
                        .json::<V>()
                        .await
                }
                .await;
                let _ = out.try_send(match result {
                    Ok(v) => Event::Data(op, b, v),
                    Err(_) => Event::Fail(op, b, "地点查询失败，可直接输入经纬度".into()),
                });
            });
            continue;
        }
        let result = async {
            let mut body = b.clone();

            let mut api = op;

            if op=="import" {
                let path=PathBuf::from(b["path"].as_str().unwrap_or_default());
                if !path.metadata().is_ok_and(|m|m.len()<=12*1024*1024){return Err("导入文件上限 12 MiB".to_string())}
                body=serde_json::from_slice(&std::fs::read(path).map_err(|_|"读取失败")?).map_err(|_|"备份格式错误")?;
            }
            if matches!(op,"upload"|"avatarUpload"|"musicUpload"|"wallUpload"|"groupAvatar") {
                api="upload";
                let path = PathBuf::from(b["path"].as_str().unwrap_or_default());

                if !path.metadata().is_ok_and(|m| m.is_file() && m.len() <= 8388608) {
                    return Err("文件上限 8 MiB".to_string());
                }
                let bytes = std::fs::read(&path).map_err(|_| "无法读取文件")?;

                if op=="avatarUpload" {
                    if bytes.len()>2097152{return Err("头像上限 2 MiB".into())}
                    api="profile";
                    body=b["profile"].clone();
                    body["avatar"]=json!(STANDARD.encode(bytes));
                }else{
                body = json!({"name":path.file_name().unwrap_or_default().to_string_lossy(),"data":STANDARD.encode(bytes)});
            }
            }
            if op=="voiceUpload"{api="upload";body=b["body"].clone()}
            if op=="export"{body=json!({})}
            if matches!(op,"save"|"play") {
                api = "download";
                body = json!({"room":b["room"],"key":b["key"]})
            }
            let req = client.post(format!("{base}/api/{api}")).json(&body);

            let req = if login { req } else { req.bearer_auth(&token) };

            let r = req.send().await.map_err(|_| "网络连接失败，请重试")?;

            if r.status() == 401 && !login {
                return Err("401".to_string());
            }
            let ok = r.status().is_success();

            let v = r.json::<V>().await.map_err(|_| "服务响应异常")?;

            if !ok {
                return Err(v["error"].as_str().unwrap_or("请求失败").into());
            }
            Ok(v)
        }
        .await;

        if op == "logout" || result.as_ref().err().map(String::as_str) == Some("401") {
            if let Some(task) = live.take() {
                task.abort()
            }
            token.clear();
            let _ = out.try_send(Event::Reset);
            if let Some(k) = &key {
                let _ = k.delete_credential();
            }
            continue;
        }
        match result {
            Ok(v) if login => {
                token = v["token"].as_str().unwrap_or_default().into();
                if let Some(k) = &key {
                    let _ = k.set_password(&token);
                }
                if let Some(task) = live.take() {
                    task.abort()
                }
                live = Some(connect(token.clone()));
                let _ = out.try_send(Event::Data("resume", V::Null, V::Null));
            }
            Ok(v) if op == "export" => {
                let ok = serde_json::to_vec(&v).is_ok_and(|data| {
                    std::fs::write(b["path"].as_str().unwrap_or_default(), data).is_ok()
                });
                let _ = out.try_send(Event::Data(
                    "notice",
                    V::Null,
                    json!(if ok {
                        "聊天记录已导出"
                    } else {
                        "导出失败"
                    }),
                ));
            }
            Ok(v) if matches!(op, "download" | "save") => {
                if let Ok(bytes) = STANDARD.decode(v["data"].as_str().unwrap_or_default()) {
                    if op == "save" {
                        let msg = if std::fs::write(b["path"].as_str().unwrap_or_default(), bytes)
                            .is_ok()
                        {
                            "文件已保存"
                        } else {
                            "保存失败"
                        };
                        let _ = out.try_send(Event::Data("notice", V::Null, json!(msg)));
                    } else {
                        let _ = out.try_send(Event::Image(
                            b["key"].as_str().unwrap_or_default().into(),
                            bytes,
                        ));
                    }
                }
            }
            Ok(v) => {
                let _ = out.try_send(Event::Data(
                    op,
                    if op == "password" { V::Null } else { b },
                    v,
                ));
            }
            Err(err) => {
                let _ = out.try_send(Event::Fail(
                    op,
                    if login || op == "password" {
                        V::Null
                    } else {
                        b
                    },
                    err,
                ));
            }
        }
    }
}
