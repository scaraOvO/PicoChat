import React, { useState as state, useRef, useEffect as effect } from "react";
import { createRoot } from "react-dom/client";
import {
  MessageCircle,
  Users,
  UserPlus,
  Plus,
  Settings,
  Send,
  ChevronLeft,
  Ellipsis,
  Search,
  X,
  LogOut,
  ShieldCheck,
  UserRound,
  LockKeyhole,
  ArrowRight,
  Eye,
  EyeOff,
  Mail,
  AtSign,
  Download,
  Upload,
  Smile,
  Check,
} from "lucide-react";
import "./style.css";
if (new URLSearchParams(location.search).has("windows"))
  document.body.className = "win";
function Logo() {
  return (
    <strong className="logo">
      <svg width="39" height="39" viewBox="0 0 40 40">
        <rect width="40" height="40" rx="13" fill="currentColor" />
        <path fill="white" d="M9 31l1-7a12 12 0 1 1 6 6z" />
        <path
          d="M16 17v3m8-3v3"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
      PicoChat
    </strong>
  );
}
function Scene() {
  return (
    <svg
      viewBox="0 85 500 310"
      width="100%"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="lake" x2="0" y2="1">
          <stop stopColor="#81d7c5" />
          <stop offset="1" stopColor="#199b8d" />
        </linearGradient>
        <g id="pine">
          <path d="M0 0l-9 22h4l-10 20h6l-12 24H21L9 42h6L5 22h4Z" />
        </g>
      </defs>
      <circle
        cx="330"
        cy="170"
        r="61"
        transform="translate(94 0) scale(.715 1)"
        fill="#ffca77"
      />
      <path
        fill="#fffdf2"
        d="M0 150h178q-6-16-35-13a32 32 0 0 0-58-5q-22-10-32 11H0M370 105h130V82q-15-4-24 5-35-45-62 6-37-3-44 12"
      />
      <path
        fill="#a8dfce"
        d="M0 210Q60 115 160 200T340 187Q408 117 500 174V320H0"
      />
      <path fill="#68bcae" d="M0 186Q80 170 178 239T385 222L500 170V320H0" />
      <path
        fill="#318f83"
        d="M0 200Q70 200 134 253L235 286H0M500 195Q420 232 389 252T272 288H500"
      />
      <path fill="url(#lake)" d="M0 280H500V460H0Z" />
      <path
        stroke="#fff3cb"
        strokeWidth="4"
        strokeLinecap="round"
        d="M297 286h65m-40 9h54m-75 9h37m-24 15h16m-226-8h89m-47 25h43m198 12h71m-407 8h74m93 40h113"
        opacity=".68"
      />
      <path fill="#fff9e6" d="M264 255v90h-55z" />
      <path fill="#ffad62" d="M271 279v66h38Z" />
      <path fill="#175452" d="M203 351h116l-17 13h-85Z" />
      <g fill="#176b62">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <use
            key={i}
            href="#pine"
            transform={
              "translate(" +
              i * 19 +
              " " +
              (184 + i * 11) +
              ") scale(" +
              (1.8 - i * 0.19) +
              ")"
            }
          />
        ))}
      </g>
      <path
        fill="#10524f"
        d="M0 332Q76 359 128 413L236 460H0M500 314Q459 375 393 398L284 460H500"
      />
      <g fill="#10524f">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <use
            key={i}
            href="#pine"
            transform={
              "translate(" +
              (496 - i * 19) +
              " " +
              (172 + i * 34) +
              ") scale(" +
              (3 - i * 0.39) +
              ")"
            }
          />
        ))}
      </g>
      <path
        fill="none"
        stroke="#237f74"
        strokeLinecap="round"
        strokeWidth="3"
        d="M204 118q8 0 12 7 3-9 12-10m22-24q8 0 12 7 3-9 12-10m-6 58q6 0 9 5 3-7 9-8"
      />
    </svg>
  );
}
const tok = "pico.token";
async function api(op, data = {}) {
  const res = await fetch("/api/" + op, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + localStorage[tok],
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  if (res.status === 401) {
    localStorage.removeItem(tok);
    location.reload();
  }
  const result = await res.json();
  if (!res.ok) throw Error(result.error);
  return result;
}
function Login() {
  const [reg, set] = state(false),
    [show, eye] = state(false),
    [error, err] = state(""),
    [busy, wait] = state(false);
  async function enter(e) {
    e.preventDefault();
    wait(true);
    try {
      localStorage[tok] = (
        await api(
          reg ? "register" : "login",
          Object.fromEntries(new FormData(e.target)),
        )
      ).token;
      location.reload();
    } catch (e) {
      err(e.message);
      wait(false);
    }
  }
  function field(name, Icon, label, type = "text") {
    return (
      <label>
        <div className="field">
          <Icon size={18} />
          <input
            aria-label={label}
            required
            name={name}
            type={type}
            autoComplete={
              name === "password"
                ? reg
                  ? "new-password"
                  : "current-password"
                : name === "name"
                  ? "username"
                  : "off"
            }
            placeholder={
              {
                name: "用户名",
                password: reg ? "密码 · 至少 8 位" : "密码",
                nick: "昵称",
                email: "邮箱",
              }[name]
            }
          />
          {name === "password" && (
            <button
              type="button"
              aria-label="显示或隐藏密码"
              onClick={() => eye(!show)}
            >
              {show ? <EyeOff /> : <Eye />}
            </button>
          )}
        </div>
      </label>
    );
  }
  return (
    <main>
      <section className="auth">
        <article>
          <Logo />
          <Scene />
        </article>
        <form onSubmit={enter}>
          <div className="tabs">
            {["登录", "注册"].map((v, i) => (
              <button
                key={v}
                type="button"
                className={reg === !!i ? "current" : ""}
                onClick={() => {
                  set(!!i);
                  err("");
                }}
              >
                {v}
              </button>
            ))}
          </div>
          {field("name", UserRound, "用户名")}
          {reg && field("nick", AtSign, "昵称")}
          {reg && field("email", Mail, "邮箱", "email")}
          {field("password", LockKeyhole, "密码", show ? "text" : "password")}
          {reg && (
            <details>
              <summary>管理员</summary>
              <input
                type="password"
                name="code"
                placeholder="管理员码（选填）"
              />
            </details>
          )}
          {error && <small className="danger">{error}</small>}
          <button className="primary" disabled={busy}>
            {busy ? "请稍候…" : reg ? "注册" : "登录"}
            <ArrowRight size={19} />
          </button>
        </form>
      </section>
    </main>
  );
}
function App() {
  const [s, set] = state(null),
    [rid, select] = state(""),
    [rows, hist] = state([]),
    [modal, open] = state(""),
    [found, find] = state(null),
    [tab, contacts] = state(false),
    [q, query] = state(""),
    [text, draft] = state(""),
    [writers, write] = state({}),
    [notice, tell] = state(""),
    [live, online] = state(false),
    [admin, panel] = state(null),
    [editing, edit] = state(null),
    [emoji, pick] = state(false);
  const ws = useRef(),
    timers = useRef({}),
    end = useRef(),
    seq = useRef(0);
  function toast(m) {
    tell(m);
    clearTimeout(timers.current.toast);
    timers.current.toast = setTimeout(() => tell(""), 3500);
  }
  const run = async (fn) => {
    try {
      await fn();
    } catch (e) {
      toast(e.message);
    }
  };
  async function sync() {
    const n = ++seq.current;
    const v = await api("state");
    if (seq.current === n) set(v);
  }
  effect(() => {
    let stop = false,
      retry;
    function connect() {
      const w = (ws.current = new WebSocket(
        location.origin.replace("http", "ws") + "/live",
      ));
      w.onopen = () => {
        online(true);
        w.send(JSON.stringify({ token: localStorage[tok] }));
        run(sync);
      };
      w.onclose = () => {
        write({});
        online(false);
        if (!stop) retry = setTimeout(connect, 2000);
      };
      w.onmessage = (e) => {
        let v = JSON.parse(e.data);
        if (v.type === "refresh") return run(sync);
        let key = v.room + ":" + v.uid;
        clearTimeout(timers.current[key]);
        const update = (text) =>
          write((old) => ({ ...old, [key]: { ...v, text } }));
        update(v.text);
        timers.current[key] = setTimeout(() => update(""), 5500);
      };
    }
    connect();
    run(sync);
    return () => {
      stop = true;
      clearTimeout(retry);
      ws.current.close();
    };
  }, []);
  const r = s?.rooms.find((x) => x.room === rid);
  effect(() => {
    let cancelled = false;
    if (r)
      run(async () => {
        const h = await api("history", { room: rid });
        if (!cancelled) hist(h.rows);
      });
    else if (s && rid) go("");
    return () => {
      cancelled = true;
    };
  }, [s, rid]);
  effect(() => {
    end.current?.scrollIntoView();
  }, [rows.length, rid, writers]);
  if (!s)
    return (
      <main>
        <Logo />
        {notice}
      </main>
    );
  const { me, people, rooms, requests } = s;
  const user = (id) =>
    people.find((u) => u.uid === id) || { nick: "用户 " + id, uid: id };
  const name = (u) => me.notes[u.uid] || u.nick,
    peer = (x) => user(x.members.find((v) => v !== me.uid)),
    title = (x) => x.title || name(peer(x));
  const friends = rooms.filter((x) => !x.title).map(peer),
    owner = r?.owner === me.uid,
    can = owner || r?.admins.includes(me.uid);
  const active = Object.values(writers).filter(
    (v) =>
      v.room === rid &&
      v.text &&
      r?.members.includes(v.uid) &&
      !r.muted.includes(v.uid),
  );
  function avatar(u, group = false) {
    return (
      <span
        className={"avatar " + (group ? "group" : "")}
        style={
          group
            ? {}
            : {
                background: ["#cff0e4", "#dfe9fe", "#ffe7ce", "#ebe2ff"][
                  u.uid % 4
                ],
              }
        }
      >
        {group ? (
          <Users />
        ) : u.avatar ? (
          <img alt="" src={u.avatar} />
        ) : (
          u.nick[0]
        )}
      </span>
    );
  }
  function who(u) {
    return (
      <>
        {avatar(u)}
        <div className="grow">
          <b>
            {name(u)} <em>{u.badge}</em>
          </b>
          <small>
            @{u.name} · {u.uid} {u.status}
          </small>
        </div>
      </>
    );
  }
  function typing(value) {
    if (ws.current?.readyState === 1 && r)
      ws.current.send(
        JSON.stringify({ room: rid, text: r.title && value ? "…" : value }),
      );
  }
  function go(id) {
    typing("");
    hist([]);
    draft("");
    pick(false);
    select(id);
    open("");
  }
  function change(v) {
    draft(v);
    typing(v);
  }
  function act(op, data, msg = "", close = true) {
    return run(async () => {
      const v = await api(op, data);
      if (msg) toast(msg);
      if (close) open("");
      if (op === "admin") panel(v);
      if (op === "group") {
        const next = await api("state");
        ++seq.current;
        set(next);
        go(v.room);
      } else await sync();
    });
  }
  function manage(cmd, uid) {
    if (
      ["delete", "kick", "leave", "clear"].includes(cmd) &&
      !confirm("确认执行该操作？")
    )
      return;
    return act(
      cmd === "clear" ? "clear" : "manage",
      { cmd, room: rid, uid },
      "操作成功",
      ["delete", "leave"].includes(cmd),
    );
  }
  const form = (fn) => (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    run(() => fn(data, e.target));
  };
  const btn = (Icon, label, fn, on = false) => (
    <button
      title={label}
      aria-label={label}
      className={on ? "chosen" : ""}
      onClick={fn}
    >
      <Icon />
    </button>
  );
  function adminCall(cmd, uid, badge) {
    act("admin", { cmd, uid, badge }, "", false);
    open("管理后台");
  }
  const time = (t) =>
    new Date(t).toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
    });
  async function send(e) {
    e.preventDefault();
    if (!text.trim()) return;
    const value = text;
    change("");
    pick(false);
    try {
      await api("send", { room: rid, text: value });
      await sync();
    } catch (e) {
      toast(e.message);
      draft((x) => x || value);
    }
  }
  return (
    <div className={"layout " + (r ? "selected" : "")}>
      <nav>
        {btn(
          MessageCircle,
          "聊天",
          () => {
            contacts(false);
            go("");
          },
          !tab,
        )}
        {btn(
          Users,
          "通讯录",
          () => {
            contacts(true);
            go("");
          },
          tab,
        )}
        <div className="grow" />
        {me.admin && btn(ShieldCheck, "管理后台", () => adminCall())}
        {btn(Settings, "个人设置", () => open("个人设置"))}
        <button onClick={() => open("个人设置")}>{avatar(me)}</button>
      </nav>
      <aside>
        <header>
          <h2>{tab ? "通讯录" : "聊天"}</h2>
          <div className="grow" />
          {btn(UserPlus, "添加好友", () => {
            find(null);
            open("添加好友");
          })}
          {btn(Plus, "创建群聊", () => open("创建群聊"))}
        </header>
        <div className="field search">
          <Search size={18} />
          <input
            placeholder="搜索"
            value={q}
            onChange={(e) => query(e.target.value)}
          />
        </div>
        {!live && <center>正在重新连接…</center>}
        {requests.length > 0 && (
          <button className="row link" onClick={() => open("好友申请")}>
            好友申请 · {requests.length}
          </button>
        )}
        {rooms
          .filter(
            (x) =>
              (!tab || !x.title) &&
              title(x).toLowerCase().includes(q.toLowerCase()),
          )
          .map((x) => (
            <button
              key={x.room}
              className={"row " + (x === r ? "chosen" : "")}
              onClick={() => go(x.room)}
            >
              {avatar(peer(x), x.title)}
              <div className="grow">
                <b>{title(x)}</b>
                <small>
                  {tab
                    ? peer(x).status
                    : x.last ||
                      (x.title ? x.members.length + " 位成员" : peer(x).status)}
                </small>
              </div>
              <small>{time(x.time)}</small>
            </button>
          ))}
        {!rooms.length && (
          <center className="empty">
            <button
              style={{ margin: "auto" }}
              aria-label="查找好友"
              onClick={() => open("添加好友")}
            >
              <UserPlus size={36} strokeWidth={1.25} />
            </button>
          </center>
        )}
      </aside>
      <section className="chat" key={rid}>
        {!r ? (
          <div className="empty">
            <Logo />
          </div>
        ) : (
          <>
            <header>
              {btn(ChevronLeft, "返回", () => go(""))}
              {avatar(peer(r), r.title)}
              <div className="grow">
                <b>
                  {title(r)} <em>{!r.title && peer(r).badge}</em>
                </b>
                <small>
                  {r.title ? r.members.length + " 位成员" : peer(r).status}
                </small>
              </div>
              {btn(Ellipsis, "会话设置", () => open("会话设置"))}
            </header>
            <div className="stream">
              {rows.map((m, i) => (
                <React.Fragment key={m._id}>
                  {(!i ||
                    new Date(rows[i - 1].time).toDateString() !==
                      new Date(m.time).toDateString()) && (
                    <center>
                      <span>
                        {new Date(m.time).toLocaleDateString("zh-CN")}
                      </span>
                    </center>
                  )}
                  <div
                    className={"bubble " + (m.from === me.uid ? "mine" : "")}
                  >
                    {r.title && m.from !== me.uid && (
                      <strong>{name(user(m.from))}</strong>
                    )}
                    {m.text}
                    <time>{time(m.time)}</time>
                  </div>
                </React.Fragment>
              ))}
              {!r.title &&
                active.map((v) => (
                  <div key={v.uid} className="bubble preview">
                    {v.text} ▏
                  </div>
                ))}
              <div ref={end} />
            </div>
            <footer>
              {r.title && active.length > 0 && (
                <small className="typing">
                  {active.slice(0, 3).map((v) => (
                    <React.Fragment key={v.uid}>
                      {avatar(user(v.uid))}
                    </React.Fragment>
                  ))}{" "}
                  正在输入…
                </small>
              )}
              {emoji && (
                <div>
                  {[..."😀😂🥰😎🥹😮👍❤️🎉✨🌿"].map((e, i) => (
                    <button key={i} onClick={() => change(text + e)}>
                      {e}
                    </button>
                  ))}
                </div>
              )}
              <form onSubmit={send}>
                {btnSmile()}
                <input
                  disabled={r.muted.includes(me.uid)}
                  value={text}
                  maxLength={4000}
                  onChange={(e) => change(e.target.value)}
                  placeholder={
                    r.muted.includes(me.uid)
                      ? "你已被禁言"
                      : r.title
                        ? "输入消息"
                        : "实时输入 · 对方可见"
                  }
                />
                <button
                  title="发送"
                  className="primary"
                  disabled={!text.trim() || r.muted.includes(me.uid)}
                >
                  <Send />
                </button>
              </form>
            </footer>
          </>
        )}
      </section>
      {modal && (
        <div
          className="veil"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) open("");
          }}
        >
          <div className="modal">
            <header>
              <h2>{modal}</h2>
              {btn(X, "关闭", () => open(""))}
            </header>
            {modal === "添加好友" && (
              <>
                <form
                  className="line"
                  onSubmit={form(async (d) => find(await api("find", d)))}
                >
                  <input name="q" required placeholder="输入用户名或 UID" />
                  <button className="primary" aria-label="搜索">
                    <Search />
                  </button>
                </form>
                {found && (
                  <div className="line">
                    {who(found)}
                    <button
                      className="link"
                      onClick={() =>
                        act("request", { uid: found.uid }, "申请已发送")
                      }
                      title="申请添加"
                    >
                      <UserPlus />
                    </button>
                  </div>
                )}
              </>
            )}
            {modal === "好友申请" &&
              requests.map((uid) => (
                <div className="line" key={uid}>
                  {who(user(uid))}
                  <button
                    onClick={() => act("respond", { uid, accept: true })}
                    title="同意"
                  >
                    <Check />
                  </button>
                  <button onClick={() => act("respond", { uid })} title="拒绝">
                    <X />
                  </button>
                </div>
              ))}
            {modal === "创建群聊" && (
              <form
                onSubmit={form((d, f) =>
                  act("group", {
                    title: d.title,
                    members: new FormData(f).getAll("friend").map(Number),
                  }),
                )}
              >
                <input name="title" required placeholder="群聊名称" />
                {friends.map((u) => (
                  <label className="line" key={u.uid}>
                    {who(u)}
                    <input type="checkbox" name="friend" value={u.uid} />
                  </label>
                ))}
                {!friends.length ? (
                  <p>请先添加好友</p>
                ) : (
                  <button className="primary">创建群聊</button>
                )}
              </form>
            )}
            {modal === "会话设置" && r && (
              <>
                {r.title ? (
                  <>
                    {r.members.map((uid) => (
                      <div key={uid} className="line">
                        {who(user(uid))}
                        <small>
                          {r.owner === uid
                            ? "群主"
                            : r.admins.includes(uid)
                              ? "管理员"
                              : ""}
                          {r.muted.includes(uid) && " · 禁言"}
                        </small>
                        {uid !== me.uid &&
                          uid !== r.owner &&
                          (owner || (can && !r.admins.includes(uid))) && (
                            <>
                              {owner && (
                                <button onClick={() => manage("admin", uid)}>
                                  {r.admins.includes(uid) ? "撤职" : "设管理"}
                                </button>
                              )}
                              <button onClick={() => manage("mute", uid)}>
                                {r.muted.includes(uid) ? "解禁" : "禁言"}
                              </button>
                              <button
                                className="danger"
                                onClick={() => manage("kick", uid)}
                              >
                                移出
                              </button>
                            </>
                          )}
                      </div>
                    ))}
                    {can &&
                      friends
                        .filter((u) => !r.members.includes(u.uid))
                        .map((u) => (
                          <button
                            key={u.uid}
                            onClick={() => manage("invite", u.uid)}
                          >
                            邀请 {name(u)}
                          </button>
                        ))}
                  </>
                ) : (
                  <>
                    <div className="line">{who(peer(r))}</div>
                    <p>
                      {peer(r).nick} · {peer(r).bio}
                    </p>
                    <form
                      className="line"
                      onSubmit={form((d) =>
                        act(
                          "manage",
                          { room: rid, cmd: "note", ...d },
                          "备注已保存",
                        ),
                      )}
                    >
                      <input
                        name="note"
                        defaultValue={me.notes[peer(r).uid]}
                        placeholder="好友备注"
                      />
                      <button>保存</button>
                    </form>
                  </>
                )}
                <button className="danger" onClick={() => manage("clear")}>
                  清空我的聊天记录
                </button>
                <button
                  className="danger"
                  onClick={() => manage(!r.title || owner ? "delete" : "leave")}
                >
                  {!r.title ? "删除好友" : owner ? "解散群聊" : "退出群聊"}
                </button>
              </>
            )}
            {modal === "个人设置" && (
              <>
                <div className="line">{who(me)}</div>
                <p>{me.email}</p>
                <form
                  onSubmit={form(async (d) => {
                    const f = d.avatar;
                    if (f.size > 2097152) throw Error("头像不能超过 2 MB");
                    const avatar = f.size
                      ? await new Promise((ok, fail) => {
                          const reader = new FileReader();
                          reader.onload = () => ok(reader.result.split(",")[1]);
                          reader.onerror = fail;
                          reader.readAsDataURL(f);
                        })
                      : "";
                    await act(
                      "profile",
                      { ...d, avatar, invisible: !!d.invisible },
                      "资料已更新",
                    );
                  })}
                >
                  <label>
                    头像
                    <input
                      type="file"
                      name="avatar"
                      accept="image/jpeg,image/png"
                    />
                  </label>
                  <label>
                    昵称
                    <input name="nick" required defaultValue={me.nick} />
                  </label>
                  <label>
                    签名
                    <input name="bio" defaultValue={me.bio} />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      name="invisible"
                      defaultChecked={me.invisible}
                    />{" "}
                    隐身
                  </label>
                  <button className="primary" aria-label="保存资料">
                    <Check />
                  </button>
                </form>
                <div className="line">
                  <button
                    onClick={() =>
                      run(async () => {
                        const a = document.createElement("a");
                        a.href = URL.createObjectURL(
                          new Blob([JSON.stringify(await api("export"))], {
                            type: "application/json",
                          }),
                        );
                        a.download = "PicoChat-" + me.uid + ".json";
                        a.click();
                        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
                      })
                    }
                  >
                    <Download />
                    导出
                  </button>
                  <label className="link">
                    <Upload size={17} /> 导入
                    <input
                      hidden
                      type="file"
                      accept=".json"
                      onChange={(e) =>
                        run(async () => {
                          const v = await api(
                            "import",
                            JSON.parse(await e.target.files[0].text()),
                          );
                          toast("已恢复 " + v.count + " 条消息");
                          await sync();
                        })
                      }
                    />
                  </label>
                </div>
                <button
                  className="danger"
                  onClick={() =>
                    run(async () => {
                      await api("logout");
                      localStorage.removeItem(tok);
                      location.reload();
                    })
                  }
                >
                  <LogOut />
                  退出登录
                </button>
              </>
            )}
            {modal === "管理后台" && admin && (
              <>
                <p>
                  {admin.people.length} 位用户 · {admin.groups} 个群聊 ·{" "}
                  {admin.messages} 条消息
                </p>
                {admin.people.map((u) => (
                  <div className="line" key={u.uid}>
                    {who(u)}
                    {!u.admin && (
                      <>
                        {" "}
                        {editing === u.uid ? (
                          <form
                            className="line"
                            onSubmit={form((d) => {
                              adminCall("badge", u.uid, d.badge);
                              edit(null);
                            })}
                          >
                            <input
                              name="badge"
                              aria-label="徽章"
                              defaultValue={u.badge}
                              maxLength={12}
                            />
                            <button>
                              <Check />
                            </button>
                          </form>
                        ) : (
                          <button onClick={() => edit(u.uid)}>徽章</button>
                        )}
                        <button onClick={() => adminCall("ban", u.uid)}>
                          {u.banned ? "解封" : "停用"}
                        </button>
                      </>
                    )}
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      )}
      {notice && <div className="toast">{notice}</div>}
    </div>
  );
  function btnSmile() {
    return (
      <button type="button" aria-label="表情" onClick={() => pick(!emoji)}>
        <Smile />
      </button>
    );
  }
}
createRoot(document.querySelector("#root")).render(
  localStorage[tok] ? <App /> : <Login />,
);
