import { Viewer, Mood, MoodEditor, Highlight, LiveText } from "./plus.jsx";
import { Badges, BadgePicker } from "./badges.jsx";
import { Commands, positionMenu } from "./commands.jsx";
import NumberFlow from "@number-flow/react";
import { Toaster, toast as notify } from "sonner";
import {
  useWall,
  WallEditor,
  WallInvite,
  Picker,
  Stamp,
  Reactions,
  reacted,
} from "./chat-tools.jsx";
import { Preferences } from "./preferences.jsx";
import {
  Pin as PinMark,
  BellOff as SilentMark,
  Plus as InviteMark,
} from "lucide-react";
import { Appearance, Divider, Keys, Files } from "./desktop.jsx";
import { cache, Gate, LockSettings, Secret, Touch, swipe } from "./next.jsx";
import { tok, api, upload } from "./api.js";
import { Card, Cards, Home, Scan, Spoiler } from "./social.jsx";
import React, { useState as state, useRef, useEffect as effect } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  Reply,
  ThumbsUp,
  Star,
  MessageCircle,
  ArrowUpRight,
  Globe2,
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
import "./chat-tools.css";
import { Welcome, Scopes, EmptyList } from "./material.jsx";
import "./material.css";
import { GroupFiles, GroupProfile, GroupPicker, DeviceList } from "./sheets.jsx";
import { Megaphone, ChevronRight, FolderClosed, Keyboard } from "lucide-react";
import "./sheets.css";
const windowsClient = new URLSearchParams(location.search).has("windows");
if (windowsClient) document.body.className = "win";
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
function LinkCard({ link, room, mid, index }) {
  const ref = useRef(null);
  const [card, show] = state({});
  const target = new URL(link.url);
  effect(() => {
    let active = true;
    const start = () =>
      api("preview", { room, mid, index })
        .then((v) => {
          if (active) show(v);
        })
        .catch(() => {});
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((x) => x.isIntersecting)) {
          observer.disconnect();
          start();
        }
      },
      { rootMargin: "240px" },
    );
    observer.observe(ref.current);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [room, mid, index]);
  if (!["http:", "https:"].includes(target.protocol)) return null;
  const img = card.thumbnail;
  const mime = img?.startsWith("/9j")
    ? "jpeg"
    : img?.startsWith("UklG")
      ? "webp"
      : "png";
  return (
    <a
      className="link-card"
      ref={ref}
      href={target.href}
      title={target.href}
      target="_blank"
      rel="noopener noreferrer"
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <span className="link-copy">
        <span className="link-host">
          <Globe2 size={13} />
          <b>{target.hostname}</b>
          <ArrowUpRight size={14} />
        </span>
        <b className="link-title">{card.title || target.href}</b>
        {card.description && card.description !== card.title && (
          <span className="link-desc">{card.description}</span>
        )}
      </span>
      {img && (
        <img
          loading="lazy"
          src={"data:image/" + mime + ";base64," + img}
          alt=""
        />
      )}
    </a>
  );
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
          <a href="/status" target="_blank" rel="noreferrer">
            服务状态
          </a>
        </form>
      </section>
    </main>
  );
}
function AvatarPhoto({ src, fallback }) {
  const [failed, setFailed] = state(null);
  return src && src !== failed ? (
    <img alt="" src={src} onError={() => setFailed(src)} />
  ) : (
    fallback
  );
}
function Attachment({ file, room, sticker = false, view }) {
  const [url, set] = state("");
  const box = useRef(null),
    [shown, show] = state(false);
  effect(() => {
    const obs = new IntersectionObserver((entries) => {
      if (entries.some((x) => x.isIntersecting)) {
        show(true);
        obs.disconnect();
      }
    });
    obs.observe(box.current);
    return () => obs.disconnect();
  }, []);
  effect(() => {
    if (!shown) return;
    let stop = false,
      object;
    api("download", { key: file.key, room })
      .then((v) => {
        if (stop) return;
        object = URL.createObjectURL(
          new Blob([Uint8Array.from(atob(v.data), (x) => x.charCodeAt(0))], {
            type: file.mime,
          }),
        );
        set(object);
      })
      .catch(() => {});
    return () => {
      stop = true;
      if (object) URL.revokeObjectURL(object);
    };
  }, [file.key, room, shown]);
  return (
    <div
      ref={box}
      className={
        sticker ? "sticker" : file.sticker ? "attachment decal" : "attachment"
      }
    >
      {url && file.mime.startsWith("image/") && (
        <img
          src={url}
          alt={file.name}
          onClick={
            view
              ? (e) => {
                  e.stopPropagation();
                  view(file, url);
                }
              : undefined
          }
        />
      )}
      {url && file.mime.startsWith("video/") && (
        <video preload="metadata" controls src={url} />
      )}
      {!sticker && (
        <a
          href={url || undefined}
          download={file.name}
          aria-label={"下载原件 " + file.name}
          title={file.name}
        >
          <Download size={14} /> {url ? "下载原件" : "加载中…"}
        </a>
      )}
    </div>
  );
}
function Once({ text, close }) {
  effect(() => {
    const timer = setTimeout(close, 10000);
    window.addEventListener("blur", close);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("blur", close);
    };
  }, []);
  return (
    <div className="once">
      {text}
      <small>10 秒后关闭</small>
    </div>
  );
}
function App() {
  const [slide, showSlide] = state(null),
    [picked, pickIDs] = state([]),
    [hit, locate] = state(-1);
  function view(files, room) {
    return (file, url) => {
      const photos = files
        .map((x) => x.file)
        .filter((x) => x?.mime.startsWith("image/"));
      showSlide({
        files: photos,
        i: photos.findIndex((x) => x.key === file.key),
        key: file.key,
        room,
        url,
      });
    };
  }

  const [files, stage] = state([]),
    [dragging, drag] = state(false);
  const photoTimer = useRef(),
    composerInput = useRef(),
    held = useRef(false);
  function cancelAvatarVisit() {
    clearTimeout(photoTimer.current);
    photoTimer.current = undefined;
  }
  effect(() => cancelAvatarVisit, []);
  function chooseFiles(list) {
    const files = Array.from(list);
    if (!files.length) return;
    if (files.some((f) => !f.size || f.size > 8388608))
      return toast("每个附件需大于 0 且不超过 8 MiB");
    if (text) privacy(true);
    stage(files);
    open("发送附件");
  }

  const [morePages, pages] = state(false),
    [offline, offlineSet] = state(false),
    [gallery, album] = state([]),
    blank = useRef(),
    olderBusy = useRef(false);
  async function older() {
    if (olderBusy.current || !rows.length) return;
    olderBusy.current = true;
    const el = document.querySelector(".stream"),
      height = el.scrollHeight;
    try {
      const h = await api("history", {
        room: rid,
        page: true,
        before: rows[0].time,
      });
      if (activeRoom.current !== rid) return;
      pages(h.more);
      hist((old) => {
        const ids = new Set(old.map((x) => x._id));
        return h.rows.filter((x) => !ids.has(x._id)).concat(old);
      });
      requestAnimationFrame(() => {
        if (activeRoom.current === rid)
          el.scrollTop += el.scrollHeight - height;
      });
    } finally {
      olderBusy.current = false;
    }
  }
  async function pictures(room, prev = []) {
    const h = await api("album", { room, before: prev.at(-1)?.time });
    album([...prev, ...h.rows]);
    extra({ room, more: h.rows.length === 30 });
    open("共同相册");
  }

  const [s, set] = state(null),
    [rid, select] = state(""),
    [rows, hist] = state([]),
    [modal, setModal] = state(""),
    [found, find] = state(null),
    [tab, contacts] = state(false),
    [scope, setScope] = state(0),
    [q, query] = state(""),
    [text, draft] = state(""),
    [writers, write] = state({}),
    [notice, tell] = state(""),
    [live, online] = state(false),
    [admin, panel] = state(null),
    [editing, edit] = state(null),
    [emoji, pick] = state(false);
  const cursor = useRef(),
    [home, showHome] = state(null);
  const parents = useRef([]);
  function open(next) {
    if (!next || windowsClient) parents.current = [];
    else if (next !== modal) {
      if (["个人设置", "会话设置", "群资料", "个人主页"].includes(modal)) {
        const body = menu.current?.querySelector(".sheet-body") || menu.current;
        parents.current.push({ modal, tools, home, offset: body?.scrollTop || 0 });
      } else parents.current = [];
    }
    setModal(next);
  }
  function goBack() {
    const prev = parents.current.pop();
    if (!prev) return open("");
    extra(prev.tools);
    showHome(prev.home);
    setModal(prev.modal);
    requestAnimationFrame(() => {
      const body = menu.current?.querySelector(".sheet-body") || menu.current;
      if (body) body.scrollTop = prev.offset;
    });
  }
  function visit(uid, pending) {
    run(async () => {
      const profile =
        uid === s.me.uid ? s.me : await api("find", { q: String(uid) });
      if (pending !== undefined && pending !== photoTimer.current) return;
      showHome(profile);
      open("个人主页");
    });
  }
  effect(() => {
    const id = new URLSearchParams(location.search).get("friend");
    if (s && id) {
      history.replaceState(null, "", "/");
      visit(+id);
    }
  }, [!!s]);
  const ws = useRef(),
    timers = useRef({}),
    stream = useRef(),
    recent = useRef(new Map()),
    [arrivals, setArrivals] = state([]),
    follow = useRef(true),
    [away, setAway] = state(false),
    [anchor, setAnchor] = state(null),
    menu = useRef(),
    seq = useRef(0);
  const [opts, options] = state({}),
    [focus, choose] = state(null),
    [tools, extra] = state({}),
    [filter, search] = state({}),
    [hidden, reveal] = state(false),
    [outbox, queue] = state([]),
    [category, groupBy] = state(""),
    [secret, protect] = state(false),
    [shake, nudge] = state(0);
  const privateRef = useRef(false),
    press = useRef(),
    seen = useRef({}),
    activeRoom = useRef("");
  activeRoom.current = rid;
  effect(() => {
    if (modal !== "发送附件" && files.length) stage([]);
    if (modal !== "阅后即焚" && tools.text) extra({});
  }, [modal]);
  const [invitation, invite] = state(
    new URLSearchParams(location.search).get("join") || "",
  );
  effect(() => {
    if (!s) return;
    const count = s.rooms.reduce(
      (a, x) => a + (x.pref?.hidden || x.pref?.quiet ? 0 : x.unread || 0),
      0,
    );
    document.title = (count ? "(" + count + ") " : "") + "PicoChat";
    if (navigator.setAppBadge) navigator.setAppBadge(count).catch(() => {});
    for (const x of s.rooms)
      if (x.lastId && x.unread && seen.current[x.room] !== x.lastId) {
        seen.current[x.room] = x.lastId;
        api("ack", { room: x.room, mid: x.lastId }).catch(
          () => delete seen.current[x.room],
        );
      }
  }, [s]);
  effect(() => {
    const read = () => {
      if (
        document.visibilityState === "visible" &&
        r?.unread &&
        rows.at(-1)?._id === r.lastId
      )
        run(() => api("ack", { room: rid, mid: r.lastId, read: true }));
    };
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [rows, rid]);
  effect(() => {
    if (modal === "群资料" && rid)
      run(async () => extra(await api("groupInfo", { room: rid })));
  }, [s, modal, rid]);
  function toast(m) {
    if (!windowsClient && s) return notify(m);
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
    if (seq.current === n) {
      set(v);
      offlineSet(false);
      cache("state", v);
    }
  }
  effect(() => {
    let stop = false,
      retry,
      refreshTimer,
      failures = 0;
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
        offlineSet(true);
        if (!stop)
          retry = setTimeout(
            connect,
            Math.min(30000, 1000 * 2 ** Math.min(5, failures++)) +
              Math.random() * 400,
          );
      };
      w.onmessage = (e) => {
        failures = 0;
        let v = JSON.parse(e.data);
        if (v.type === "touch") {
          window.dispatchEvent(new CustomEvent("pico-touch", { detail: v }));
          return;
        }
        if (v.type === "widget" && activeRoom.current === v.room)
          return hist((old) =>
            old.map((m) =>
              m._id === v.mid && m.widget?.rev < v.widget.rev
                ? { ...m, widget: v.widget }
                : m,
            ),
          );
        if (v.type === "refresh") {
          refreshTimer ??= setTimeout(() => {
            refreshTimer = undefined;
            if (!stop) run(sync);
          }, 40);
          return;
        }
        if (v.type === "message") {
          if (v.pat) {
            nudge(v.pat);
            navigator.vibrate?.(50);
            setTimeout(() => nudge(0), 650);
          }
          if (
            (document.hidden || v.room !== activeRoom.current) &&
            window.Notification?.permission === "granted"
          ) {
            const note = new Notification("PicoChat", {
              body: v.text,
              icon: "/icon.png",
            });
            note.onclick = () => {
              window.focus();
              go(v.room);
            };
          }
          return;
        }
        let key = v.room + ":" + v.uid;
        clearTimeout(timers.current[key]);
        const update = (text) =>
          write((old) => ({ ...old, [key]: { ...v, text } }));
        if (v.committed) {
          write((old) =>
            old[key]?.text
              ? { ...old, [key]: { ...old[key], committed: v.committed } }
              : old,
          );
          timers.current[key] = setTimeout(() => update(""), 1200);
          return;
        }
        update(v.text);
        timers.current[key] = setTimeout(() => update(""), 5500);
      };
    }
    cache("state").then((v) => {
      if (v && !stop) set((old) => old || v);
    });
    connect();
    run(sync);
    return () => {
      stop = true;
      clearTimeout(refreshTimer);
      clearTimeout(retry);
      ws.current.close();
    };
  }, []);
  effect(() => {
    locate(-1);
  }, [filter]);
  effect(() => {
    if (!rid || windowsClient) return;
    const kind = emoji
      ? "emoji"
      : modal === "编辑消息"
        ? "edit"
        : modal === "发送附件"
          ? "file"
          : "";
    if (!kind) return;
    typing("…", 0, kind);
    return () => typing("");
  }, [rid, emoji, modal]);
  const r = s?.rooms.find((x) => x.room === rid);
  const wall = useWall(rid, windowsClient ? null : r?.wallpaper);
  effect(() => {
    let cancelled = false;
    if (r)
      run(async () => {
        const h = await api("history", {
          room: rid,
          since: filter.show && morePages ? undefined : cursor.current,
          page: !filter.show,
        });
        if (!cancelled && !h.ids) pages(h.more);
        function apply() {
          cursor.current = h.version;
          if (h.ids) setArrivals(h.rows.map((m) => m._id));
          hist((old) => {
            if (
              h.ids?.length === 1 &&
              h.rows.length === 1 &&
              h.rows[0].time > (old.at(-1)?.time || 0)
            )
              return old.concat(h.rows);
            const ids = new Set(h.ids),
              before = new Map(old.map((m) => [m._id, m]));
            const incoming = h.rows.map((m) =>
              m.widget?.rev < before.get(m._id)?.widget?.rev
                ? { ...m, widget: before.get(m._id).widget }
                : m,
            );
            return h.ids
              ? old
                  .filter((m) => !ids.has(m._id))
                  .concat(incoming)
                  .sort((a, b) => a.time - b.time)
              : incoming;
          });
        }
        if (h.ids?.length === 0) return;
        if (!cancelled) {
          const next = h.rows.at(-1);
          const preview = document.querySelector(".bubble.preview");
          if (
            follow.current &&
            preview &&
            next?.from !== s.me.uid &&
            next?.text === preview.firstChild?.textContent
          ) {
            const before = preview.getBoundingClientRect();
            apply();
            requestAnimationFrame(() => {
              const el = document.getElementById(next._id);
              if (el) {
                const after = el.getBoundingClientRect();
                el.animate(
                  [
                    {
                      transform:
                        "translateY(" + (before.top - after.top) + "px)",
                      opacity: 0.68,
                    },
                    { transform: "none", opacity: 1 },
                  ],
                  { duration: 220, easing: "ease-out" },
                );
              }
            });
          } else apply();
        }
      });
    else if (s && rid) go("");
    return () => {
      cancelled = true;
    };
  }, [s, rid, filter.show]);
  // Keep scrolling local to the conversation and finish before the browser paints.
  React.useLayoutEffect(() => {
    const el = stream.current;
    if (el && follow.current && !filter.show) el.scrollTop = el.scrollHeight;
  }, [rows.at(-1)?._id, rid, filter.show]);
  React.useLayoutEffect(() => {
    const el = stream.current;
    if (!el || filter.show) return;
    const observer = new ResizeObserver(() => {
      if (follow.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [rid, filter.show]);
  React.useLayoutEffect(() => {
    const el = menu.current;
    if (modal !== "消息" || !el || !anchor) return;
    if (!windowsClient) return positionMenu(el, anchor);
    const place = (x, w, max) =>
      Math.max(
        8,
        Math.min(
          max - w - 8,
          x + w + 14 <= max || x < max / 2 ? x + 6 : x - w - 6,
        ),
      );
    el.style.left = place(anchor.x, el.offsetWidth, innerWidth) + "px";
    el.style.top = place(anchor.y, el.offsetHeight, innerHeight) + "px";
    el.querySelector("button")?.focus({ preventScroll: true });
    const dismiss = () => open("");
    window.addEventListener("resize", dismiss);
    return () => window.removeEventListener("resize", dismiss);
  }, [modal, anchor]);
  effect(() => {
    if (!rid || !cursor.current) return;
    const last = rows.slice(-40);
    const rooms = recent.current;
    rooms.delete(rid);
    rooms.set(rid, last);
    if (rooms.size > 6) rooms.delete(rooms.keys().next().value);
    cache("room/" + rid, last);
  }, [rid, rows]);
  effect(() => {
    if (rid && !recent.current.has(rid))
      cache("room/" + rid).then((x) => {
        if (x && activeRoom.current === rid && !cursor.current) hist(x);
      });
  }, [rid]);
  effect(() => {
    function keys(e) {
      if (!s || e.isComposing || slide) return;
      if (e.key === "Escape") {
        if (modal) goBack();
        else if (picked.length) pickIDs([]);
        else if (emoji) pick(false);
        else if (filter.show) search({});
        else if (r) go("");
        return;
      }
      if (modal || !(e.metaKey || e.ctrlKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "k") {
        e.preventDefault();
        if (!windowsClient) {
          pick(false);
          open("快捷搜索");
          return;
        }
        if (innerWidth <= 800) go("");
        requestAnimationFrame(() =>
          document.querySelector("aside .search input")?.focus(),
        );
      } else if (k === "/") {
        e.preventDefault();
        open("键盘快捷键");
      } else if (e.shiftKey && k === "f" && r) {
        e.preventDefault();
        cursor.current = undefined;
        search({ show: true });
        requestAnimationFrame(() =>
          document.querySelector(".filters input")?.focus(),
        );
      } else if (e.shiftKey && k === "i" && r) {
        e.preventDefault();
        if (r.title) open("会话设置");
        else visit(peer(r).uid);
      } else if (e.shiftKey && k === "a") {
        e.preventDefault();
        find(null);
        open("添加好友");
      }
    }
    function paste(e) {
      if (
        !r ||
        modal ||
        locked ||
        !e.clipboardData?.files.length ||
        e.target.closest("textarea,.mini")
      )
        return;
      e.preventDefault();
      chooseFiles(e.clipboardData.files);
    }
    function preventFileNavigation(e) {
      if (e.dataTransfer.types.includes("Files")) e.preventDefault();
    }
    window.addEventListener("dragover", preventFileNavigation);
    window.addEventListener("drop", preventFileNavigation);
    window.addEventListener("keydown", keys);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("dragover", preventFileNavigation);
      window.removeEventListener("drop", preventFileNavigation);
      window.removeEventListener("keydown", keys);
      window.removeEventListener("paste", paste);
    };
  });
  if (!s)
    return (
      <main>
        <Logo />
        {notice}
      </main>
    );
  const { me, people, rooms, requests } = s;
  const user = (id) =>
    id === me.uid
      ? me
      : people.find((u) => u.uid === id) || { nick: "用户 " + id, uid: id };
  const name = (u) => me.notes[u.uid] || u.nick,
    peer = (x) => user(x.members.find((v) => v !== me.uid)),
    title = (x) => x.title || name(peer(x));
  const friends = rooms.filter((x) => !x.title).map(peer),
    owner = r?.owner === me.uid,
    can = owner || r?.admins.includes(me.uid);
  const active = (
    r?.title || (me.typewriter !== false && r?.pref?.typing !== false)
      ? Object.values(writers)
      : []
  ).filter(
    (v) =>
      v.room === rid &&
      !rows.some((row) => row._id === v.committed) &&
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
        <AvatarPhoto
          src={group ? null : u.avatar}
          fallback={group ? <Users /> : Array.from(u.nick || u.name || "?")[0]}
        />
      </span>
    );
  }
  function personalSettings() {
    const typewriter = (
      <input
        type="checkbox"
        checked={me.typewriter !== false}
        onChange={(e) =>
          act("typewriter", { enabled: e.target.checked }, "", false)
        }
      />
    );
    const notify = () =>
      run(async () =>
        toast(
          (await Notification.requestPermission()) === "granted"
            ? "通知已开启"
            : "未获通知权限",
        ),
      );
    const toggleHidden = () => {
      reveal(!hidden);
      contacts(false);
      open("");
    };
    const onSave = form(async (d) => {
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
    });
    const archive = (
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
                if (!e.target.files[0]) return;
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
    );
    const logout = (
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
    );
    if (!windowsClient)
      return (
        <Preferences
          {...{
            me,
            avatar,
            visit,
            toast,
            open,
            more,
            onSave,
            moodEditor: <MoodEditor me={me} act={act} />,
            badgeEditor: (
              <BadgePicker
                key={JSON.stringify([me.ownedBadges, me.wornBadges])}
                person={me}
                save={(badges) =>
                  act("wearBadges", { badges }, "佩戴已保存", false)
                }
              />
            ),
            typewriter,
            notify,
            hidden,
            toggleHidden,
            archive,
            logout,
          }}
        />
      );
    return (
      <>
        <Appearance open={open} />
        <button className="link" onClick={() => open("应用锁")}>
          应用锁
        </button>
        <div className="actions">
          <label>{typewriter} 打字机</label>
          <button onClick={notify}>通知</button>
          <button onClick={() => more("devices", "登录设备")}>登录设备</button>
          <a href="/status" target="_blank" rel="noreferrer">
            服务状态
          </a>
          <button onClick={() => open("修改密码")}>修改密码</button>
          <button onClick={() => more("favorites", "收藏")}>收藏</button>
          <button onClick={() => more("scheduled", "待发送")}>待发送</button>
          <button onClick={toggleHidden}>
            {hidden ? "恢复列表" : "显示隐藏会话"}
          </button>
        </div>
        <button className="line" onClick={() => visit(me.uid)}>
          {who(me)} 主页 · 好友码
        </button>
        <p>{me.email}</p>
        <form onSubmit={onSave}>
          <label>
            头像
            <input type="file" name="avatar" accept="image/jpeg,image/png" />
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
        {archive} {logout}{" "}
      </>
    );
  }
  function avatarActions(uid, header = false) {
    if (windowsClient) {
      if (!header) return { onClick: () => visit(uid) };
      return {
        onClick() {
          photoTimer.current = setTimeout(() => visit(uid), 300);
        },
        onDoubleClick() {
          cancelAvatarVisit();
          sendData({ room: rid, pat: uid });
        },
      };
    }
    return {
      title: "单击查看资料，双击拍一拍",
      onPointerDown: cancelAvatarVisit,
      onClick(e) {
        // A browser double-click emits two clicks before dblclick.
        cancelAvatarVisit();
        if (e.detail === 0) return visit(uid);
        if (e.detail > 1) return;
        const pending = setTimeout(() => visit(uid, pending), 400);
        photoTimer.current = pending;
      },
      onDoubleClick(e) {
        e.preventDefault();
        e.stopPropagation();
        cancelAvatarVisit();
        sendData({ room: rid, pat: uid });
      },
    };
  }
  function typingAvatar(uid) {
    const face = avatar(user(uid));
    return windowsClient ? (
      face
    ) : (
      <button
        type="button"
        className="typing-photo"
        aria-label={label(uid) + " 的个人主页"}
        {...avatarActions(uid)}
      >
        {face}
      </button>
    );
  }
  function who(u) {
    return (
      <>
        {avatar(u)}
        <div className="grow">
          <b>
            {name(u)}
            <Badges person={u} />
          </b>
          <small>
            @{u.name} · {u.uid} {u.status}
          </small>
        </div>
      </>
    );
  }
  function typing(value, cursor = value.length, activity, end = cursor) {
    if (
      ws.current?.readyState === 1 &&
      r &&
      (!value ||
        r.title ||
        (me.typewriter !== false &&
          r.pref?.typing !== false &&
          !privateRef.current &&
          (windowsClient || (!opts.due && !opts.spoiler)) &&
          r.shared !== false))
    )
      ws.current.send(
        JSON.stringify({
          room: rid,
          cursor,
          end: r.title ? undefined : end,
          activity,
          text: r.title && value ? "…" : value,
        }),
      );
  }
  function go(id) {
    pickIDs([]);
    showSlide(null);
    locate(-1);
    if (id === rid && id) {
      open("");
      return;
    }
    follow.current = true;
    setAway(false);
    cancelAvatarVisit();
    drag(false);
    typing("");
    privacy(false);
    options({});
    search({});
    pages(false);
    cursor.current = undefined;
    setArrivals([]);
    hist(recent.current.get(id) || []);
    draft("");
    pick(false);
    select(id);
    open("");
  }
  function change(v) {
    typed(v);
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
  function adminCall(cmd, uid) {
    edit(null);
    act("admin", { cmd, uid }, "", false);
    open("管理后台");
  }
  const time = (t) =>
    new Date(t).toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
    });
  const locked = r && (r.muted.includes(me.uid) || (r.silent && !can));
  const label = (uid) => r?.aliases?.[uid] || name(user(uid));
  const preference = (patch) => act("pref", { room: rid, ...patch }, "", false);
  const editGroup = (cmd, params = {}) =>
    act("groupEdit", { room: rid, cmd, ...params }, "已更新", false);
  const msg = (cmd, m = focus, data = {}) =>
    act(
      "message",
      { room: m.room, mid: m._id, cmd, ...data },
      "",
      modal === "消息",
    );
  const more = (key, title) =>
    run(async () => {
      extra(await api(key));
      open(title);
    });
  function privacy(on) {
    privateRef.current = on;
    protect(on);
    if (on) typing("");
  }
  function hold(fn) {
    return {
      onPointerDown: (e) => {
        clearTimeout(press.current);
        if (e.button === 0) press.current = setTimeout(() => fn(e), 480);
      },
      onPointerUp: () => clearTimeout(press.current),
      onPointerCancel: () => clearTimeout(press.current),
      onPointerLeave: () => clearTimeout(press.current),
      onContextMenu: (e) => {
        e.preventDefault();
        clearTimeout(press.current);
        fn(e);
      },
    };
  }
  function actionMenu(m, e) {
    if (m.recalled) return;
    const rect = (
      e.currentTarget || document.getElementById(m._id)
    ).getBoundingClientRect();
    setAnchor(
      e.clientX || e.clientY
        ? { x: e.clientX, y: e.clientY }
        : { x: rect.left, y: rect.bottom },
    );
    choose(m);
    open("消息");
  }
  function receipt(m) {
    if (m.from !== me.uid) return "";
    const others = r.members.filter((x) => x !== me.uid);
    return others.length && others.every((x) => r.read?.[x] >= m.time)
      ? "已读"
      : others.some((x) => r.delivered?.[x] >= m.time)
        ? "已送达"
        : "已发送";
  }
  function sendData(data) {
    const item = {
      ...data,
      id:
        data.id || crypto.randomUUID?.() || String(Date.now() + Math.random()),
      failed: false,
    };
    queue((x) => [...x, item]);
    run(async () => {
      try {
        const sent = await api("send", { ...data, clientId: item.id });
        queue((x) => x.filter((y) => y.id !== item.id));
        if (sent.scheduled) {
          typing("");
          toast("已安排发送");
        }
        await sync();
      } catch (e) {
        queue((x) =>
          x.map((y) => (y.id === item.id ? { ...y, failed: true } : y)),
        );
        throw e;
      }
    });
  }
  function send(e) {
    e.preventDefault();
    if (locked || (!text.trim() && !opts.file)) return;
    sendData({ ...opts, room: rid, text });
    draft("");
    privacy(false);
    options({});
    pick(false);
  }
  function typed(v, pos) {
    if (!r?.title && /验证码|密码|口令|password|otp|(?:\d[ -]?){4}/i.test(v))
      privacy(true);
    draft(v);
    if (!privateRef.current || r.title) typing(v, pos);
  }
  const matches = (m) =>
    (!filter.files || m.file) &&
    (!filter.star || m.star) &&
    (!filter.from || m.from === Number(filter.from)) &&
    (!filter.q || m.text.toLowerCase().includes(filter.q.toLowerCase())) &&
    (!filter.date ||
      new Date(m.time).toDateString() ===
        new Date(filter.date + "T00:00:00").toDateString());
  const shown = filter.show ? rows.filter(matches) : rows;
  function seek(step) {
    const i =
      hit < 0
        ? step > 0
          ? 0
          : shown.length - 1
        : (hit + step + shown.length) % shown.length;
    locate(i);
    document.getElementById(shown[i]?._id)?.scrollIntoView({ block: "center" });
  }
  function toggleID(m) {
    if (m.box || m.recalled || m.burn) return;
    pickIDs((ids) =>
      ids.includes(m._id)
        ? ids.filter((x) => x !== m._id)
        : ids.length < 50
          ? [...ids, m._id]
          : ids,
    );
  }
  const bulk = (cmd) =>
    run(async () => {
      const ids = rows.filter((m) => picked.includes(m._id)).map((m) => m._id);
      if (cmd === "delete" && !confirm("仅从自己的记录中删除所选消息？"))
        return;
      await api("batch", { cmd, ids, room: rid });
      pickIDs([]);
      await sync();
      toast("已完成");
    });
  const toggle = (key, title, defaultOn = false) => (
    <label className={windowsClient ? "line" : "room-switch"}>
      {!windowsClient &&
        {
          pin: <PinMark />,
          quiet: <SilentMark />,
          hidden: <EyeOff />,
          typing: <Keyboard />,
        }[key]}
      <input
        type="checkbox"
        checked={r.pref?.[key] ?? defaultOn}
        onChange={(e) => preference({ [key]: e.target.checked })}
      />
      {title}
    </label>
  );
  const sheet = !windowsClient && (
    ["个人设置", "会话设置", "群资料", "邀请成员", "创建群聊", "登录设备",
     "群文件", "群公告", "邀请链接"].includes(modal) ||
    (modal === "个人主页" && home?.uid === me.uid)
  );
  const SheetBody = sheet ? "div" : React.Fragment;
  const threads = rooms
    .filter(
      (x) =>
        (tab
          ? !x.title && (!category || x.pref?.category === category)
          : !!x.pref?.hidden === hidden) &&
        title(x).toLowerCase().includes(q.toLowerCase()),
    )
    .filter(
      (x) =>
        windowsClient ||
        tab ||
        hidden ||
        !scope ||
        (scope === 1 ? x.unread > 0 : !!x.title),
    );
  return (
    <div className={"layout " + (r ? "selected" : "")}>
      {slide && <Viewer slide={slide} close={() => showSlide(null)} />}
      <nav>
        {!windowsClient && <Logo />}
        {btn(
          MessageCircle,
          "聊天",
          () => {
            contacts(false);
            query("");
            go("");
          },
          !tab,
        )}
        {btn(
          Users,
          "通讯录",
          () => {
            contacts(true);
            query("");
            go("");
          },
          tab,
        )}
        <div className="grow" />
        {me.admin && btn(ShieldCheck, "管理后台", () => adminCall())}
        {btn(Settings, "个人设置", () => open("个人设置"))}
        <button aria-label="我的资料" onClick={() => open("个人设置")}>
          {avatar(me)}
        </button>
      </nav>
      <aside>
        <div className="list-head">
          <header>
            {offline && <small>离线</small>}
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
            {!windowsClient && (
              <button
                className="command-key"
                aria-label="快捷搜索"
                title="快捷搜索"
                onClick={() => open("快捷搜索")}
              >
                {/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K"}
              </button>
            )}
          </div>
          {!windowsClient && !tab && !hidden && (
            <Scopes scope={scope} setScope={setScope} />
          )}
        </div>
        {invitation && (
          <button
            className="link"
            onClick={() =>
              run(async () => {
                await api("join", { code: invitation });
                invite("");
                history.replaceState(null, "", "/");
                toast("入群申请已发送");
              })
            }
          >
            申请加入邀请的群聊
          </button>
        )}
        {hidden && <button onClick={() => reveal(false)}>隐藏会话 ×</button>}
        {tab && (
          <select value={category} onChange={(e) => groupBy(e.target.value)}>
            <option value="">全部分组</option>
            {[
              ...new Set(rooms.map((x) => x.pref?.category).filter(Boolean)),
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        )}
        {!live && <center>正在重新连接…</center>}
        {requests.length > 0 && (
          <button className="row link" onClick={() => open("好友申请")}>
            好友申请 · {requests.length}
          </button>
        )}
        {!windowsClient &&
          !threads.length &&
          rooms.length > 0 &&
          (q || (!tab && scope > 0)) && (
            <EmptyList
              reset={() => {
                query("");
                setScope(0);
                groupBy("");
              }}
            />
          )}
        {threads.map((x) => (
          <button
            key={x.room}
            className={
              "row thread " +
              (x.pref?.pin ? "pinned " : "") +
              (x === r ? "chosen" : "")
            }
            data-online={
              (!windowsClient && !x.title && peer(x).status === "在线") ||
              undefined
            }
            onClick={() => go(x.room)}
          >
            {x.avatar ? (
              <span className="avatar">
                <AvatarPhoto src={x.avatar} fallback={<Users />} />
              </span>
            ) : x.title ? (
              <span className="mosaic">
                {x.members.slice(0, 4).map((id) => (
                  <span key={id}>{avatar(user(id))}</span>
                ))}
              </span>
            ) : (
              avatar(peer(x))
            )}
            <div className="grow">
              <b className="chat-name">
                <span>{title(x)}</span>
                {!x.title && <Badges person={peer(x)} />}
              </b>
              <small>
                {tab
                  ? peer(x).status
                  : x.last
                    ? (x.title && x.lastFrom
                        ? (x.aliases?.[x.lastFrom] || name(user(x.lastFrom))) +
                          "："
                        : "") + x.last
                    : x.title
                      ? x.members.length + " 位成员"
                      : peer(x).status}
              </small>
            </div>
            <small className="thread-info">
              {stamp(x.time, time)}
              <span>
                {x.pref?.pin && <PinMark size={13} />}
                {x.pref?.quiet && <SilentMark size={13} />}
                {x.unread > 0 && (
                  <b className="count" aria-label={x.unread + " 条未读"}>
                    {x.unread > 99 ? (
                      "99+"
                    ) : windowsClient ? (
                      x.unread
                    ) : (
                      <NumberFlow value={x.unread} />
                    )}
                  </b>
                )}
              </span>
            </small>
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
      <Divider />
      <section
        className={"chat " + (dragging ? "dragging" : "")}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          if (r && !locked && !modal) drag(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) drag(false);
        }}
        onDrop={(e) => {
          drag(false);
          if (e.dataTransfer.files.length) {
            e.preventDefault();
            if (r && !modal && !locked) chooseFiles(e.dataTransfer.files);
          }
        }}
      >
        {!r ? (
          windowsClient ? (
            <div className="empty">
              <Logo />
            </div>
          ) : (
            <Welcome
              start={() => {
                if (!friends.length) {
                  find(null);
                  open("添加好友");
                  return;
                }
                contacts(true);
                query("");
                groupBy("");
                document.querySelector("aside .search input")?.focus();
              }}
              group={() => open("创建群聊")}
            />
          )
        ) : (
          <>
            <header>
              {btn(ChevronLeft, "返回", () => go(""))}
              <span
                className={
                  shake &&
                  (windowsClient || (!r.title && shake === peer(r).uid))
                    ? "shake"
                    : ""
                }
                {...(!r.title
                  ? avatarActions(peer(r).uid, true)
                  : windowsClient
                    ? {}
                    : { title: "群资料", onClick: () => open("会话设置") })}
              >
                {r.avatar ? (
                  <span className="avatar">
                    <AvatarPhoto src={r.avatar} fallback={<Users />} />
                  </span>
                ) : (
                  avatar(peer(r), r.title)
                )}
              </span>
              <button
                className="grow details"
                title={r.title ? "群资料" : "好友资料"}
                onClick={() =>
                  r.title ? open("会话设置") : visit(peer(r).uid)
                }
              >
                <b className="chat-name">
                  <span>{title(r)}</span>
                  {!r.title && <Badges person={peer(r)} />}
                </b>
                <small>
                  {r.title ? r.members.length + " 位成员" : peer(r).status}
                  {!r.title && <Mood p={peer(r)} />}
                  {!r.title && r.shared && !secret && (
                    <span title="双方打字机已开启"> · ◉</span>
                  )}
                </small>
              </button>
              {btn(
                Search,
                "查找记录",
                () => (
                  (cursor.current = undefined),
                  search({ show: !filter.show })
                ),
              )}
              {btn(Ellipsis, "会话设置", () => open("会话设置"))}
            </header>
            {!windowsClient && r.wallOffer && r.wallOffer.from !== me.uid && (
              <WallInvite room={r} act={act} />
            )}
            {r.announcement && (windowsClient ? <div className="strip">📢 {r.announcement}</div> :
              <button className="notice-bar" onClick={() => open("群公告")}>
                <Megaphone size={17} /><b>群公告</b><span>{r.announcement}</span><ChevronRight size={16} />
              </button>
            )}
            {rows
              .filter((m) => m.pinned)
              .map((m) => (
                <button
                  className="strip"
                  key={m._id}
                  onClick={() => {
                    search({});
                    setTimeout(
                      () =>
                        document
                          .getElementById(m._id)
                          ?.scrollIntoView({ block: "center" }),
                      60,
                    );
                  }}
                >
                  📌 {m.text.slice(0, 50)}
                </button>
              ))}
            {filter.show && (
              <div className="line filters">
                <input
                  type="search"
                  placeholder="搜索消息"
                  value={filter.q || ""}
                  onChange={(e) => search({ ...filter, q: e.target.value })}
                />
                <input
                  type="date"
                  onChange={(e) => search({ ...filter, date: e.target.value })}
                />
                <select
                  onChange={(e) => search({ ...filter, from: e.target.value })}
                >
                  <option value="">全部成员</option>
                  {r.members.map((x) => (
                    <option key={x} value={x}>
                      {label(x)}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => search({ ...filter, files: !filter.files })}
                >
                  {filter.files ? "全部" : "文件"}
                </button>
                <button onClick={() => search({})}>
                  <X />
                </button>
              </div>
            )}
            {filter.show && (
              <div className="result-nav">
                {hit >= 0 ? hit + 1 + " / " : ""}
                {shown.length} 条
                <button disabled={!shown.length} onClick={() => seek(-1)}>
                  上一条
                </button>
                <button disabled={!shown.length} onClick={() => seek(1)}>
                  下一条
                </button>
              </div>
            )}
            {picked.length > 0 && (
              <div className="bulk">
                <button onClick={() => pickIDs([])}>取消</button>
                {picked.length}/50
                <button onClick={() => bulk("star")}>收藏</button>
                <button onClick={() => open("转发")}>转发</button>
                <button onClick={() => bulk("delete")}>删除</button>
              </div>
            )}
            <div
              className="stream"
              ref={stream}
              onScroll={(e) => {
                const el = e.currentTarget;
                follow.current =
                  el.scrollHeight - el.scrollTop - el.clientHeight < 35;
                setAway(!follow.current);
              }}
              onPointerDown={(e) => {
                const blankArea = !e.target.closest(".bubble,button,a");
                if (blankArea) document.activeElement?.blur();
                if (windowsClient && blankArea && !r.title)
                  blank.current = setTimeout(() => open("碰一碰"), 480);
              }}
              onPointerUp={() => clearTimeout(blank.current)}
              onPointerCancel={() => clearTimeout(blank.current)}
              onPointerLeave={() => clearTimeout(blank.current)}
              style={
                wall?.url
                  ? {
                      backgroundImage: "url(" + wall.url + ")",
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }
                  : windowsClient
                    ? { backgroundColor: r.pref?.background || undefined }
                    : undefined
              }
              data-wall={wall?.url ? "true" : undefined}
            >
              <div className="timeline">
                {morePages && (
                  <center>
                    <button onClick={() => run(older)}>更早消息 ↑</button>
                  </center>
                )}
                {shown.map((m, i, list) => {
                  const prev = list[i - 1];
                  const dayStart =
                    !prev ||
                    new Date(prev.time).toDateString() !==
                      new Date(m.time).toDateString();
                  const notice =
                    (m.pat && !m.recalled) || (!windowsClient && m.recalled);
                  const joined =
                    !dayStart &&
                    !prev.pat &&
                    (windowsClient || !prev.recalled) &&
                    !notice &&
                    prev.from === m.from &&
                    m.time - prev.time < 120000;
                  const sender = user(m.from);
                  return (
                    <React.Fragment key={m._id}>
                      {(dayStart ||
                        (!windowsClient && m.time - prev.time >= 300000)) && (
                        <center className="time-break">
                          <span>
                            {windowsClient
                              ? new Date(m.time).toLocaleDateString()
                              : (dayStart
                                  ? stamp(m.time, time) === time(m.time)
                                    ? ""
                                    : stamp(m.time, time) + " "
                                  : "") + time(m.time)}
                          </span>
                        </center>
                      )}
                      <div
                        className={
                          notice && !picked.length
                            ? "notice-row"
                            : "message-row" +
                              (m.from === me.uid ? " outgoing" : "") +
                              (picked.length ? " picking" : "") +
                              (picked.includes(m._id) ? " picked" : "")
                        }
                        onClick={picked.length ? () => toggleID(m) : undefined}
                      >
                        {!notice && !joined && (
                          <button
                            className={
                              "sender-photo" +
                              (shake === m.from ? " shake" : "")
                            }
                            aria-label={name(sender) + " 的个人主页"}
                            {...avatarActions(m.from)}
                          >
                            {avatar(sender)}
                          </button>
                        )}
                        <div
                          id={m._id}
                          title={
                            windowsClient
                              ? undefined
                              : new Date(m.time).toLocaleString()
                          }
                          className={
                            "bubble " +
                            (filter.show && i === hit ? "located " : "") +
                            (arrivals.includes(m._id) ? "arrival " : "") +
                            layout(m) +
                            (notice ? " pat-notice " : "") +
                            (joined ? "joined " : "") +
                            (m.from === me.uid ? "mine" : "") +
                            (m.mentions?.some((x) => !x || x === me.uid)
                              ? " mentioned"
                              : "")
                          }
                          {...hold((e) => actionMenu(m, e))}
                          {...swipe(m, () =>
                            options({ ...opts, reply: m._id }),
                          )}
                          onDoubleClick={() =>
                            !m.recalled &&
                            !m.burn &&
                            msg("react", m, { emoji: "👍" })
                          }
                        >
                          {!windowsClient && m.recalled ? (
                            <span>
                              {m.recalledBy
                                ? (m.recalledBy === me.uid
                                    ? "我"
                                    : label(m.recalledBy)) + " 撤回了一条消息"
                                : "消息已撤回"}
                            </span>
                          ) : (
                            <>
                              {r.title && !joined && !notice && (
                                <strong
                                  className={shake === m.from ? "shake" : ""}
                                  onClick={
                                    windowsClient && m.from !== me.uid
                                      ? () =>
                                          sendData({ room: rid, pat: m.from })
                                      : undefined
                                  }
                                >
                                  {label(m.from)}
                                  <Badges person={user(m.from)} />
                                </strong>
                              )}
                              {m.reply && (
                                <blockquote>
                                  {rows.find((q) => q._id === m.reply)?.text ||
                                    "原消息不可用"}
                                </blockquote>
                              )}
                              {m.edited && <small>已编辑</small>}
                              {!windowsClient && m.widget?.kind === "note" ? (
                                <span>{m.widget.value || "历史笔记"}</span>
                              ) : m.widget ? (
                                <Card {...{ m, label, run, visit }} />
                              ) : m.spoiler ? (
                                <Spoiler key={m.edited} value={m.spoiler} />
                              ) : null}
                              {windowsClient && m.box && (
                                <button onClick={() => open("密聊")}>
                                  打开密聊
                                </button>
                              )}
                              {m.file && !m.widget && !m.box && (
                                <Attachment
                                  file={m.file}
                                  room={rid}
                                  view={view(rows, rid)}
                                />
                              )}
                              {!windowsClient && (m.burn || m.box) ? (
                                <small>此类消息暂不可用</small>
                              ) : m.burn && !m.consumed ? (
                                <button
                                  onClick={() =>
                                    run(async () => {
                                      const v = await api("message", {
                                        room: rid,
                                        mid: m._id,
                                        cmd: "open",
                                      });
                                      extra(v);
                                      open("阅后即焚");
                                    })
                                  }
                                >
                                  🔥 点击查看
                                </button>
                              ) : (
                                !m.widget &&
                                !m.spoiler &&
                                !m.links?.[0]?.only &&
                                !(
                                  m.file &&
                                  layout(m) &&
                                  m.text === "📎 " + m.file.name
                                ) &&
                                (emojiOnly(m) ? (
                                  <span className="jumbo">{m.text}</span>
                                ) : (
                                  <Highlight text={m.text} q={filter.q} />
                                ))
                              )}
                              {m.links?.map((link, index) => (
                                <LinkCard
                                  key={link.url}
                                  room={rid}
                                  mid={m._id}
                                  index={index}
                                  link={link}
                                />
                              ))}
                              {m.options?.map((o, j) => (
                                <button
                                  className={
                                    m.votes?.[me.uid] === j ? "chosen" : ""
                                  }
                                  key={j}
                                  onClick={() => msg("vote", m, { index: j })}
                                >
                                  {o} ·{" "}
                                  {
                                    Object.values(m.votes || {}).filter(
                                      (x) => x === j,
                                    ).length
                                  }
                                </button>
                              ))}
                              {!m.burn && !m.recalled && (
                                <div
                                  className="quick"
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onDoubleClick={(e) => e.stopPropagation()}
                                >
                                  {btn(Reply, "引用回复", () => {
                                    options({ ...opts, reply: m._id });
                                    document
                                      .querySelector("footer input")
                                      ?.focus();
                                  })}
                                  {btn(
                                    ThumbsUp,
                                    "点赞",
                                    () => msg("react", m, { emoji: "👍" }),
                                    reacted(m, me.uid, "👍"),
                                  )}
                                  {btn(
                                    Star,
                                    m.star ? "取消收藏" : "收藏",
                                    () => msg("star", m),
                                    m.star,
                                  )}
                                </div>
                              )}
                              {windowsClient ? (
                                <>
                                  {" "}
                                  <time>
                                    {m.star ? "★ " : ""}
                                    {time(m.time)} {receipt(m)}
                                  </time>
                                  {!m.recalled && (
                                    <button
                                      className="dots"
                                      aria-label="消息操作"
                                      onClick={(e) => actionMenu(m, e)}
                                    >
                                      ···
                                    </button>
                                  )}
                                  {m.reactions && (
                                    <div>
                                      {Object.values(m.reactions).join(" ")}
                                    </div>
                                  )}
                                </>
                              ) : (
                                <Stamp
                                  receipt={receipt(m)}
                                  star={m.star}
                                  dots={
                                    <button
                                      className="dots"
                                      aria-label="消息操作"
                                      onClick={(e) => actionMenu(m, e)}
                                    >
                                      ···
                                    </button>
                                  }
                                />
                              )}
                            </>
                          )}
                        </div>
                        {!windowsClient && !m.recalled && (
                          <Reactions
                            m={m}
                            uid={me.uid}
                            react={(emoji) => msg("react", m, { emoji })}
                          />
                        )}
                      </div>
                    </React.Fragment>
                  );
                })}
                {outbox
                  .filter((x) => x.room === rid)
                  .map((x) => (
                    <div key={x.id} className="bubble mine">
                      {x.spoiler ? "[剧透]" : x.text}
                      <small>
                        {x.failed ? (
                          <button
                            onClick={() => {
                              queue((old) => old.filter((y) => y.id !== x.id));
                              sendData(x);
                            }}
                          >
                            发送失败 · 重试
                          </button>
                        ) : (
                          "发送中…"
                        )}
                      </small>
                    </div>
                  ))}
              </div>
            </div>
            <footer>
              {away && !filter.show && (
                <button
                  className="jump"
                  aria-label="回到最新消息"
                  onClick={() => {
                    const el = stream.current;
                    el.scrollTop = el.scrollHeight;
                  }}
                >
                  ↓
                </button>
              )}
              {!filter.show &&
                !r.title &&
                active.map((v) => (
                  <div key={v.uid} className="live-dock">
                    {typingAvatar(v.uid)}
                    <div className="bubble preview">
                      <LiveText v={v} />
                      {text.trim() && !secret && !v.committed && (
                        <small className="together">
                          {text.trim() === v.text.trim()
                            ? "♥ 心有灵犀"
                            : "♡ 默契输入"}
                        </small>
                      )}
                    </div>
                  </div>
                ))}

              {r.title && active.length > 0 && (
                <small className="typing">
                  {active.slice(0, 3).map((v) => (
                    <React.Fragment key={v.uid}>
                      {typingAvatar(v.uid)}
                    </React.Fragment>
                  ))}{" "}
                  正在输入…
                </small>
              )}
              {emoji && !windowsClient && (
                <Picker
                  close={() => pick(false)}
                  files={me.stickers}
                  run={run}
                  sync={sync}
                  Attachment={Attachment}
                  locked={locked}
                  send={(file) => sendData({ room: rid, file: file.key })}
                  insert={(symbol) => {
                    const input = composerInput.current;
                    const from = input.selectionStart ?? text.length,
                      to = input.selectionEnd ?? from;
                    const next = text.slice(0, from) + symbol + text.slice(to);
                    if (next.length > 4000) return;
                    const cursor = from + symbol.length;
                    typed(next, cursor);
                    requestAnimationFrame(() => {
                      if (input.isConnected) {
                        input.focus({ preventScroll: true });
                        input.setSelectionRange(cursor, cursor);
                      }
                    });
                  }}
                />
              )}
              {emoji && windowsClient && (
                <div>
                  {[..."😀😂🥰😎🥹😮👍❤️🎉✨🌿"].map((e, i) => (
                    <button key={i} onClick={() => change(text + e)}>
                      {e}
                    </button>
                  ))}
                </div>
              )}
              {Object.keys(opts).length > 0 && (
                <div className="strip">
                  {opts.spoiler ? "剧透 " : ""}
                  {opts.reply ? "引用 " : ""}
                  {opts.file ? "附件 " : ""}
                  {opts.burn ? "🔥 阅后即焚 " : ""}
                  {opts.due ? new Date(opts.due).toLocaleString() : ""}
                  {opts.mentions?.map((x) => " @" + (x ? label(x) : "所有人"))}
                  <button onClick={() => options({})}>
                    <X size={15} />
                  </button>
                </div>
              )}
              <form onSubmit={send}>
                <button
                  type="button"
                  aria-label="更多功能"
                  onClick={() => open("更多功能")}
                >
                  <Plus />
                </button>
                {btnSmile()}
                <input
                  ref={composerInput}
                  disabled={locked}
                  value={text}
                  maxLength={4000}
                  onSelect={(e) => {
                    if (text && !secret && e.target.value === text)
                      typing(
                        text,
                        e.target.selectionStart,
                        undefined,
                        e.target.selectionEnd,
                      );
                  }}
                  onPaste={(e) => {
                    if (!e.clipboardData?.files.length) privacy(true);
                  }}
                  onDrop={(e) => {
                    if (!e.dataTransfer.files.length) privacy(true);
                  }}
                  onChange={(e) => {
                    if (e.nativeEvent.inputType?.includes("Paste"))
                      privacy(true);
                    typed(e.target.value, e.target.selectionStart);
                  }}
                  placeholder={
                    locked ? "已禁言" : secret ? "隐私输入" : "输入消息"
                  }
                />
                {!r.title && (
                  <button
                    type="button"
                    title={secret ? "关闭本次隐私输入" : "长按开启本次隐私输入"}
                    aria-pressed={secret}
                    onPointerDownCapture={() => {
                      held.current = false;
                    }}
                    {...hold(() => {
                      held.current = true;
                      privacy(true);
                    })}
                    onClick={(e) => {
                      if (held.current && e.detail !== 0) {
                        held.current = false;
                        return;
                      }
                      if (windowsClient || !secret) return privacy(true);
                      privacy(false);
                      if (!opts.due && !opts.spoiler)
                        typing(
                          text,
                          composerInput.current?.selectionStart ?? text.length,
                        );
                    }}
                    className={secret ? "chosen" : ""}
                  >
                    {secret ? <EyeOff /> : <Eye />}
                  </button>
                )}
                <button
                  title="发送"
                  className="primary"
                  disabled={locked || (!text.trim() && !opts.file)}
                >
                  <Send />
                </button>
              </form>
            </footer>
          </>
        )}
      </section>
      {modal === "快捷搜索" && (
        <Commands
          rooms={rooms}
          title={title}
          peer={peer}
          open={open}
          add={() => {
            find(null);
            open("添加好友");
          }}
          jump={(id) => {
            setScope(0);
            query("");
            contacts(false);
            reveal(false);
            go(id);
          }}
        />
      )}
      {modal && modal !== "快捷搜索" && (
        <div
          className={
            (modal === "消息" ? "veil menu-layer " : "veil ") +
            (modal === "个人主页" && home?.uid !== me.uid ? "drawer" : "")
          }
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) open("");
          }}
        >
          <div
            className={
              modal === "消息"
                ? "modal message-menu"
                : modal === "个人设置" && !windowsClient
                  ? "modal preferences"
                  : "modal"
            }
            key={modal}
            data-sheet={sheet ? modal : undefined}
            ref={menu}
            role={modal === "消息" ? "group" : undefined}
            aria-label={modal === "消息" ? "消息操作菜单" : undefined}
            onContextMenu={(e) => {
              if (modal === "消息") e.preventDefault();
            }}
          >
            {modal !== "消息" && (
              <header>
                {!!parents.current.length && btn(ChevronLeft, "返回上一级", goBack)}
                <h2>{modal}</h2>
                {btn(X, "关闭", () => open(""))}
              </header>
            )}
            <SheetBody {...(sheet ? { className: "sheet-body" } : {})}>
            {modal === "群文件" && r?.title && <GroupFiles key={rid} room={rid} label={label} run={run} />}
            {modal === "群公告" && r?.title && (
              <article className="notice-detail">
                <strong><Megaphone size={17} />{r.title}</strong>
                <p>{r.announcement || "暂无公告"}</p>
              </article>
            )}
            {modal === "发送附件" && (
              <Files
                files={files}
                send={sendData}
                room={rid}
                close={() => open("")}
              />
            )}
            {modal === "键盘快捷键" && <Keys />}
            {modal === "安装 PicoChat" && (
              <p>
                在浏览器菜单中选择「安装应用」。Safari
                可通过分享菜单添加到主屏幕或程序坞。
              </p>
            )}
            {modal === "阅后即焚" && (
              <Once
                text={tools.text}
                close={() => {
                  extra({});
                  open("");
                }}
              />
            )}
            {modal === "个人主页" && home && (
              <Home
                p={
                  home.uid === me.uid
                    ? me
                    : people.find((x) => x.uid === home.uid) || home
                }
                pictures={(room) => run(() => pictures(room))}
                me={me}
                avatar={avatar}
                label={(id) => name(user(id))}
                room={
                  home.uid !== me.uid &&
                  rooms.find((x) => !x.title && x.members.includes(home.uid))
                }
                add={() => act("request", { uid: home.uid }, "申请已发送")}
                run={run}
              />
            )}
            {modal === "编辑消息" && (
              <form
                onSubmit={form((d) =>
                  act("message", {
                    room: focus.room,
                    mid: focus._id,
                    cmd: "edit",
                    text: d.text,
                    edited: focus.edited,
                  }),
                )}
              >
                <textarea
                  name="text"
                  required
                  maxLength="4000"
                  defaultValue={focus.spoiler || focus.text}
                />
                <button className="primary">保存</button>
              </form>
            )}
            {modal === "消息" && focus && (
              <>
                <div className="actions">
                  {!windowsClient && (
                    <time className="exact-time">
                      {new Date(focus.time).toLocaleString()}
                    </time>
                  )}
                  {!focus.burn && !focus.recalled && (
                    <>
                      {!focus.box && !windowsClient && (
                        <button
                          onClick={() => {
                            toggleID(focus);
                            open("");
                          }}
                        >
                          多选
                        </button>
                      )}
                      {focus.from === me.uid &&
                        !focus.box &&
                        !focus.widget &&
                        !focus.file &&
                        !focus.pat &&
                        !focus.options && (
                          <button onClick={() => open("编辑消息")}>编辑</button>
                        )}
                      {(windowsClient
                        ? ["👍", "❤️", "😂", "🎉", "😮", "😢"]
                        : [
                            "👍",
                            "❤️",
                            "😂",
                            "🎉",
                            "😮",
                            "😢",
                            "🥺",
                            "🤣",
                            "🔥",
                            "🙏",
                            "👏",
                            "🤔",
                          ]
                      ).map((emoji) => (
                        <button
                          className="reaction"
                          aria-pressed={reacted(focus, me.uid, emoji)}
                          key={emoji}
                          onClick={() => msg("react", focus, { emoji })}
                        >
                          {emoji}
                        </button>
                      ))}
                      <button
                        onClick={() =>
                          run(async () => {
                            await navigator.clipboard.writeText(
                              focus.spoiler || focus.text,
                            );
                            open("");
                          })
                        }
                      >
                        复制
                      </button>
                      <button
                        onClick={() => {
                          options({ ...opts, reply: focus._id });
                          open("");
                        }}
                      >
                        引用
                      </button>
                      <button onClick={() => open("转发")}>转发</button>
                      <button onClick={() => msg("star")}>
                        {focus.star ? "取消收藏" : "收藏"}
                      </button>
                      {can && (
                        <button onClick={() => msg("pin")}>
                          {focus.pinned ? "取消置顶" : "置顶"}
                        </button>
                      )}
                    </>
                  )}
                  {!focus.recalled && (focus.from === me.uid || can) && (
                    <button onClick={() => msg("recall")}>撤回</button>
                  )}
                  {!focus.recalled && (
                    <button className="danger" onClick={() => msg("delete")}>
                      删除
                    </button>
                  )}
                </div>
              </>
            )}
            {modal === "转发" &&
              rooms.map((x) => (
                <button
                  key={x.room}
                  onClick={() => {
                    if (picked.length) {
                      rows
                        .filter((m) => picked.includes(m._id))
                        .forEach((m) =>
                          sendData({
                            room: x.room,
                            source: rid,
                            forward: m._id,
                          }),
                        );
                      go(x.room);
                      return;
                    }
                    sendData({
                      room: x.room,
                      source: focus.room,
                      forward: focus._id,
                    });
                    go(x.room);
                  }}
                >
                  {title(x)}
                </button>
              ))}
            {modal === "应用锁" && (
              <LockSettings run={run} close={() => open("")} />
            )}
            {modal === "共同相册" && (
              <>
                <div className="album">
                  {gallery.map((x) => (
                    <Attachment
                      key={x._id}
                      room={tools.room}
                      file={x.file}
                      view={view(gallery, tools.room)}
                    />
                  ))}
                </div>
                {!gallery.length && "暂无图片"}
                {tools.more && (
                  <button
                    onClick={() => run(() => pictures(tools.room, gallery))}
                  >
                    加载更多
                  </button>
                )}
              </>
            )}
            {modal === "碰一碰" && r && <Touch room={rid} ws={ws} />}
            {modal === "密聊" && r && (
              <Secret
                room={rid}
                {...{ rows, me, run, sync }}
                more={morePages}
                older={() => run(older)}
              />
            )}
            {modal === "更多功能" && r && (
              <>
                {windowsClient && (
                  <div className="actions">
                    <button
                      onClick={() => {
                        typing("");
                        open("密聊");
                      }}
                    >
                      🔒 密聊
                    </button>
                    {!r.title && (
                      <button onClick={() => open("碰一碰")}>◎ 碰一碰</button>
                    )}
                  </div>
                )}{" "}
                <Cards
                  allowNotes={windowsClient}
                  activity={(kind) => typing(kind ? "…" : "", 0, kind)}
                  people={[me, ...friends]}
                  who={who}
                  run={run}
                  send={(data) => {
                    sendData({ ...data, room: rid });
                    open("");
                  }}
                />
                <button
                  className="link"
                  onClick={() => {
                    options({
                      ...opts,
                      spoiler: true,
                      burn: false,
                      file: undefined,
                    });
                    privacy(true);
                    open("");
                  }}
                >
                  <EyeOff /> 剧透
                </button>
                <div className="actions">
                  <label className="link">
                    图片 / 视频 / 文件
                    <input
                      onClick={() => typing("…", 0, "photo")}
                      onCancel={() => typing("")}
                      hidden
                      type="file"
                      onChange={(e) =>
                        run(async () => {
                          typing("");
                          typing("…", 0, "upload");
                          const file = await upload(e.target.files[0]).finally(
                            () => typing(""),
                          );
                          options({ ...opts, file: file.key, spoiler: false });
                          open("");
                          toast(file.name);
                        })
                      }
                    />
                  </label>
                  {windowsClient && (
                    <button
                      onClick={() => {
                        options({ ...opts, burn: true, spoiler: false });
                        privacy(true);
                        open("");
                      }}
                    >
                      阅后即焚
                    </button>
                  )}{" "}
                  <button onClick={() => open("定时发送")}>定时发送</button>
                  <button onClick={() => open("拍一拍")}>拍一拍</button>
                  {r.title && (
                    <>
                      <button onClick={() => open("投票")}>投票</button>
                      <button onClick={() => open("提醒")}>@ 成员</button>
                    </>
                  )}
                  {windowsClient && (
                    <label className="link">
                      添加表情
                      <input
                        hidden
                        type="file"
                        accept="image/*"
                        onChange={(e) =>
                          run(async () => {
                            await upload(e.target.files[0], true);
                            await sync();
                          })
                        }
                      />
                    </label>
                  )}{" "}
                </div>
                {windowsClient && (
                  <div className="actions">
                    {me.stickers?.map((file) => (
                      <button
                        key={file.key}
                        onClick={() => {
                          sendData({ room: rid, file: file.key });
                          open("");
                        }}
                      >
                        <Attachment sticker file={file} />
                      </button>
                    ))}
                  </div>
                )}{" "}
              </>
            )}
            {modal === "定时发送" && (
              <form
                onSubmit={form((d) => {
                  privacy(true);
                  options({ ...opts, due: new Date(d.when).getTime() });
                  open("");
                })}
              >
                <input type="datetime-local" required name="when" />
                <button className="primary">应用于下一条</button>
              </form>
            )}
            {modal === "投票" && (
              <form
                onSubmit={form((d) => {
                  sendData({
                    room: rid,
                    text: d.title,
                    options: d.choices.split("\n").filter(Boolean),
                  });
                  open("");
                })}
              >
                <input name="title" required placeholder="问题" />
                <textarea
                  required
                  name="choices"
                  placeholder="每行一个选项（2–10 个）"
                />
                <button className="primary">发起投票</button>
              </form>
            )}
            {["提醒", "拍一拍"].includes(modal) &&
              r &&
              [
                ...(can && modal === "提醒" ? [0] : []),
                ...r.members.filter((x) => x !== me.uid),
              ].map((x) => (
                <button
                  key={x}
                  onClick={() => {
                    if (modal === "提醒") {
                      options({
                        ...opts,
                        mentions: [...new Set([...(opts.mentions || []), x])],
                      });
                      typed(text + "@" + (x ? label(x) : "所有人") + " ");
                    } else sendData({ room: rid, pat: x });
                    open("");
                  }}
                >
                  {x ? label(x) : "所有人"}
                </button>
              ))}
            {!windowsClient && modal === "邀请成员" && can && (
              <GroupPicker
                key={rid}
                {...{ friends, name, who }}
                room={r}
                submit={(members) =>
                  act("manage", { room: rid, cmd: "invite", members }, "已邀请")
                }
              />
            )}
            {windowsClient && modal === "邀请成员" && can && (
              <InvitePicker
                {...{ friends, r, name, who }}
                submit={(members) =>
                  act("manage", { room: rid, cmd: "invite", members }, "已邀请")
                }
              />
            )}
            {modal === "会话设置" && r && (
              <>
                {r.title && (
                  <div className="roster">
                    {r.members.slice(0, can ? 9 : 10).map((id) => (
                      <button key={id} onClick={() => visit(id)}>
                        {avatar(user(id))}
                        <small>{label(id)}</small>
                      </button>
                    ))}
                    {can && (
                      <button
                        aria-label="邀请成员"
                        onClick={() => open("邀请成员")}
                      >
                        <span className="invite-plus">
                          <InviteMark />
                        </span>
                        <small>邀请</small>
                      </button>
                    )}
                  </div>
                )}
                <div className={windowsClient ? "actions" : "room-options"}>
                  {!r.title && (
                    <button onClick={() => visit(peer(r).uid)}>
                      个人主页 · 互动统计
                    </button>
                  )}
                  {toggle("pin", "置顶")}
                  {toggle("quiet", "免打扰")}
                  {toggle("hidden", "隐藏")}
                  {!r.title && toggle("typing", "打字机", true)}
                  {windowsClient && (
                    <>
                      <label>
                        背景
                        <input
                          type="color"
                          defaultValue={r.pref?.background || "#edf4f1"}
                          onBlur={(e) =>
                            preference({ background: e.target.value })
                          }
                        />
                      </label>
                      <button onClick={() => preference({ background: "" })}>
                        重置背景
                      </button>
                    </>
                  )}
                </div>
                {!windowsClient && (
                  <WallEditor
                    room={r}
                    me={me}
                    act={act}
                    run={run}
                    wall={wall}
                    remove={() => preference({ background: "" })}
                  />
                )}
                {r.title ? (
                  <>
                    <button
                      className="link"
                      onClick={() => {
                        extra({});
                        open("群资料");
                      }}
                    >
                      {!windowsClient && <Users />}群资料与管理
                      {(windowsClient || !!r.waiting?.length) && (
                        <> · {r.waiting?.length || 0} 条申请</>
                      )}
                      {!windowsClient && <ChevronRight />}
                    </button>
                    <button
                      onClick={() => {
                        if (!windowsClient) return open("群文件");
                        search({ files: true, show: true });
                        open("");
                      }}
                    >
                      {!windowsClient && <FolderClosed />}群文件
                      {!windowsClient && <ChevronRight />}
                    </button>
                  </>
                ) : (
                  <>
                    <p>
                      相识 {1 + Math.floor((Date.now() - r.created) / 86400000)}{" "}
                      天 · 聊天 {r.days || 0} 天
                    </p>
                    <form
                      className="line"
                      onSubmit={form((d) => preference(d))}
                    >
                      <input
                        name="category"
                        defaultValue={r.pref?.category}
                        placeholder="好友分组"
                      />
                      <button>保存分组</button>
                    </form>
                  </>
                )}
              </>
            )}
            {!windowsClient && modal === "群资料" && r && (
              <GroupProfile
                key={rid}
                {...{
                  r,
                  me,
                  can,
                  owner,
                  editGroup,
                  form,
                  upload,
                  tools,
                  user,
                  avatar,
                  label,
                }}
                invite={() =>
                  run(async () => {
                    extra(
                      await api("inviteLink", {
                        room: rid,
                        base: location.origin,
                      }),
                    );
                    open("邀请链接");
                  })
                }
              />
            )}
            {windowsClient && modal === "群资料" && r && (
              <>
                {r.avatar && <img width="64" src={r.avatar} />}
                <p>{r.intro}</p>
                <p>{r.announcement}</p>
                <form
                  className="line"
                  onSubmit={form((d) => editGroup("alias", d))}
                >
                  <input
                    name="alias"
                    defaultValue={r.aliases?.[me.uid]}
                    placeholder="我的群昵称"
                  />
                  <button>保存</button>
                </form>
                {can && (
                  <>
                    <details>
                      <summary>编辑群资料</summary>
                      <form
                        onSubmit={form(async (d) => {
                          const avatar = d.photo.size
                            ? (await upload(d.photo)).key
                            : "";
                          editGroup("profile", {
                            title: d.title,
                            announcement: d.announcement,
                            intro: d.intro,
                            avatar,
                          });
                        })}
                      >
                        <input name="title" required defaultValue={r.title} />
                        <input
                          name="intro"
                          defaultValue={r.intro}
                          placeholder="群介绍"
                        />
                        <textarea
                          name="announcement"
                          defaultValue={r.announcement}
                          placeholder="群公告"
                        />
                        <input name="photo" type="file" accept="image/*" />
                        <button>保存</button>
                      </form>
                    </details>
                    <div className="actions">
                      <button onClick={() => editGroup("silent")}>
                        {r.silent ? "解除全员禁言" : "全员禁言"}
                      </button>
                      <button
                        onClick={() =>
                          run(async () => {
                            extra(
                              await api("inviteLink", {
                                room: rid,
                                base: location.origin,
                              }),
                            );
                            open("邀请链接");
                          })
                        }
                      >
                        二维码 / 邀请链接
                      </button>
                    </div>
                    {tools.applicants?.map((x) => (
                      <div key={x.uid} className="line">
                        {x.nick} @{x.name}
                        <button
                          onClick={() => editGroup("approve", { uid: x.uid })}
                        >
                          同意
                        </button>
                        <button
                          onClick={() => editGroup("reject", { uid: x.uid })}
                        >
                          拒绝
                        </button>
                      </div>
                    ))}
                    {r.members
                      .filter(
                        (x) =>
                          x !== me.uid &&
                          x !== r.owner &&
                          (owner || !r.admins.includes(x)),
                      )
                      .map((uid) => (
                        <div key={uid} className="line">
                          {label(uid)}
                          <button
                            onClick={() =>
                              editGroup("timed", { uid, minutes: 60 })
                            }
                          >
                            禁言 1 小时
                          </button>
                          {owner && (
                            <button
                              onClick={() =>
                                confirm("确认转让群主？") &&
                                editGroup("transfer", { uid })
                              }
                            >
                              转让群主
                            </button>
                          )}
                        </div>
                      ))}
                    <details>
                      <summary>操作日志</summary>
                      {tools.log
                        ?.slice()
                        .reverse()
                        .map((x, i) => (
                          <p key={i}>
                            {new Date(x.time).toLocaleString()} · {label(x.uid)}{" "}
                            · {x.cmd} {x.target && label(x.target)}
                          </p>
                        ))}
                    </details>
                  </>
                )}
              </>
            )}
            {modal === "邀请链接" && (
              <center>
                <img width="220" src={tools.qr} />
                <input readOnly value={tools.url} />
                <button
                  onClick={() => navigator.clipboard.writeText(tools.url)}
                >
                  复制
                </button>
                <button
                  onClick={() =>
                    run(async () =>
                      extra(
                        await api("inviteLink", {
                          room: rid,
                          base: location.origin,
                          rotate: true,
                        }),
                      ),
                    )
                  }
                >
                  重置链接
                </button>
              </center>
            )}
            {modal === "个人设置" && personalSettings()}
            {!windowsClient && modal === "登录设备" && (
              <DeviceList
                devices={tools.devices}
                revoke={(device) => act("revoke", { device }, "已退出")}
              />
            )}
            {windowsClient &&
              modal === "登录设备" &&
              tools.devices?.map((x) => (
                <div className="line" key={x.id}>
                  <small>
                    {x.name} · {new Date(x.time).toLocaleString()}
                  </small>
                  {x.current ? (
                    "本机"
                  ) : (
                    <button
                      onClick={() => act("revoke", { device: x.id }, "已退出")}
                    >
                      退出
                    </button>
                  )}
                </div>
              ))}
            {modal === "修改密码" && (
              <form
                onSubmit={form((d) =>
                  act("password", d, "密码已修改，其他设备已退出"),
                )}
              >
                <input
                  type="password"
                  name="old"
                  placeholder="当前密码"
                  required
                />
                <input
                  type="password"
                  name="password"
                  minLength={8}
                  placeholder="新密码"
                  required
                />
                <button className="primary">保存</button>
              </form>
            )}
            {modal === "待发送" &&
              tools.jobs?.map((j) => (
                <div className="line" key={j._id}>
                  {j.failed ? "发送失败" : new Date(j.due).toLocaleString()}{" "}
                  {j.msg.text}
                  <button
                    onClick={() => act("cancel", { id: j._id }, "已取消")}
                  >
                    取消
                  </button>
                </div>
              ))}
            {modal === "收藏" &&
              tools.rows?.map((m) => (
                <button key={m._id} onClick={() => go(m.room)}>
                  ★ {m.text}
                </button>
              ))}
            {modal === "添加好友" && (
              <>
                <Scan {...{ visit, run }} />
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
            {!windowsClient && modal === "创建群聊" && (
              <GroupPicker
                {...{ friends, name, who }}
                submit={(members, title) => act("group", { title, members })}
              />
            )}
            {windowsClient && modal === "创建群聊" && (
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
                    <details className="all-members">
                      <summary>全部成员 · {r.members.length}</summary>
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
                    </details>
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
            {modal === "管理后台" && admin && (
              <>
                <p>
                  {admin.people.length} 位用户 · {admin.groups} 个群聊 ·{" "}
                  {admin.messages} 条消息
                </p>
                {admin.people.map((u) => (
                  <React.Fragment key={u.uid}>
                    <div className="line">
                      {who(u)}
                      <button
                        onClick={() => edit(editing === u.uid ? null : u.uid)}
                      >
                        徽章
                      </button>
                      {!u.admin && (
                        <button onClick={() => adminCall("ban", u.uid)}>
                          {u.banned ? "解封" : "停用"}
                        </button>
                      )}
                    </div>
                    {editing === u.uid && (
                      <BadgePicker
                        person={u}
                        admin
                        close={() => edit(null)}
                        save={(badges) =>
                          run(async () => {
                            const result = await api("admin", {
                              cmd: "badges",
                              uid: u.uid,
                              badges,
                            });
                            panel(result);
                            edit(null);
                            toast("徽章已更新");
                            await sync();
                          })
                        }
                      />
                    )}
                  </React.Fragment>
                ))}
              </>
            )}
            </SheetBody>
          </div>
        </div>
      )}
      {/* Keep the live region outside the grid even when there are no toasts. */}
      {!windowsClient &&
        createPortal(
          <Toaster
            position="top-center"
            duration={2700}
            theme={document.documentElement.dataset.theme}
            toastOptions={{ className: "glass-toast" }}
          />,
          document.body,
        )}
      {notice && <div className="toast">{notice}</div>}
    </div>
  );
  function btnSmile() {
    return (
      <button
        type="button"
        aria-label="表情"
        aria-expanded={emoji}
        aria-controls="emoji-panel"
        onClick={() => pick(!emoji)}
      >
        <Smile />
      </button>
    );
  }
}
createRoot(document.querySelector("#root")).render(
  localStorage[tok] ? (
    <Gate>
      <App />
    </Gate>
  ) : (
    <Login />
  ),
);

if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(() => {});

function stamp(t, time) {
  const date = new Date(t),
    today = new Date();
  if (date.toDateString() === today.toDateString()) return time(t);
  today.setDate(today.getDate() - 1);
  return date.toDateString() === today.toDateString()
    ? "昨天"
    : date.toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" });
}
function emojiOnly(m) {
  return (
    !m.file &&
    !m.widget &&
    m.text?.trim() &&
    /^(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}|\p{Emoji_Modifier}|\uFE0F|\u200D|\s)+$/u.test(
      m.text,
    )
  );
}
function layout(m) {
  return !m.box &&
    !m.burn &&
    (/^(image|video)\//.test(m.file?.mime) ||
      m.links?.length ||
      emojiOnly(m) ||
      !!m.widget)
    ? "bare "
    : "";
}
function InvitePicker({ friends, r, name, who, submit }) {
  const [selected, set] = state([]),
    [q, search] = state("");
  const list = friends.filter(
    (p) =>
      !r.members.includes(p.uid) &&
      [name(p), p.nick, p.name, p.uid]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  return (
    <div className="place-form">
      <input
        autoFocus
        placeholder="搜索好友"
        value={q}
        onChange={(e) => search(e.target.value)}
      />
      <div className="candidates">
        {list.map((p) => (
          <label key={p.uid} className="line">
            {who(p)}
            <input
              type="checkbox"
              checked={selected.includes(p.uid)}
              disabled={
                !selected.includes(p.uid) &&
                selected.length + r.members.length >= 200
              }
              onChange={(e) =>
                set(
                  e.target.checked
                    ? [...selected, p.uid]
                    : selected.filter((id) => id !== p.uid),
                )
              }
            />
          </label>
        ))}
        {!list.length && <small>没有可邀请的好友</small>}
      </div>
      <button
        className="primary"
        disabled={!selected.length}
        onClick={() => submit(selected)}
      >
        邀请 · {selected.length}
      </button>
    </div>
  );
}
