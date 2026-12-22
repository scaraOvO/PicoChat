import React, { useState as state, useEffect as effect, useRef } from "react";
import { api, upload, tok } from "./api.js";
import { Lock, KeyRound, Paperclip, Send } from "lucide-react";
const enc = new TextEncoder(),
  random = (n) => crypto.getRandomValues(new Uint8Array(n)),
  bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)),
  base = (a) => btoa(String.fromCharCode(...a));
async function crypt(key, data, context, decrypt = false) {
  const k = await crypto.subtle.importKey("raw", bytes(key), "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
  const iv = decrypt ? data.slice(0, 12) : random(12),
    params = { name: "AES-GCM", iv, additionalData: enc.encode(context) };
  if (decrypt) return crypto.subtle.decrypt(params, k, data.slice(12));
  const result = new Uint8Array(await crypto.subtle.encrypt(params, k, data));
  const out = new Uint8Array(result.length + 12);
  out.set(iv);
  out.set(result, 12);
  return out;
}
export function Secret({ rows, room, me, sync, run, older, more }) {
  const [key, set] = state(""),
    [active, unlock] = state(""),
    [messages, show] = state([]),
    [busy, wait] = state(false);
  const context = (uid, type) => "Pico1|" + room + "|" + uid + "|" + type;
  effect(() => {
    if (!active) return;
    let off = false;
    Promise.all(
      rows
        .filter((x) => x.box)
        .map(async (m) => {
          try {
            const raw = await crypt(
              active,
              bytes(m.box),
              context(m.from, m.file?.key || "-"),
              true,
            );
            return { ...m, body: JSON.parse(new TextDecoder().decode(raw)) };
          } catch {
            return m;
          }
        }),
    ).then((list) => {
      if (!off) show(list);
    });
    return () => {
      off = true;
    };
  }, [active, rows]);
  if (!active)
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(() => {
            if (bytes(key).length !== 32) throw Error("密钥无效");
            unlock(key);
          });
        }}
      >
        <p>
          请通过其他可信渠道交换密钥并自行保管。关闭窗口后需要重新输入。只加密此窗口发送的文字和文件。
        </p>
        <input
          placeholder="粘贴 32 字节密钥（Base64）"
          value={key}
          onChange={(e) => set(e.target.value.trim())}
          spellCheck={false}
          autoCapitalize="none"
          autoComplete="off"
          required
        />
        <button type="button" onClick={() => set(base(random(32)))}>
          <KeyRound /> 生成密钥
        </button>
        <button className="primary">进入密聊</button>
      </form>
    );
  return (
    <>
      {more && <button onClick={older}>更早记录</button>}
      {messages.map((m) => (
        <div
          className={"bubble " + (me.uid === m.from ? "mine" : "")}
          key={m._id}
        >
          {m.body?.text || (!m.body ? "密钥不匹配" : "")}
          {m.body?.name && m.file && (
            <button
              onClick={() =>
                run(async () => {
                  const v = await api("download", { room, key: m.file.key });
                  const data = await crypt(
                    m.body.fileKey,
                    bytes(v.data),
                    context(m.from, "file"),
                    true,
                  );
                  const a = document.createElement("a");
                  a.href = URL.createObjectURL(new Blob([data]));
                  a.download = m.body.name;
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
                })
              }
            >
              ↓ {m.body.name}
            </button>
          )}
        </div>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = e.currentTarget;
          run(async () => {
            const text = f.message.value,
              file = f.attachment.files[0];
            if (!text.trim() && !file) return;
            wait(true);
            try {
              if (file?.size > 8388580) throw Error("文件过大");
              const fileKey = file ? base(random(32)) : undefined;
              const key = file
                ? (
                    await upload(
                      new File(
                        [
                          await crypt(
                            fileKey,
                            await file.arrayBuffer(),
                            context(me.uid, "file"),
                          ),
                        ],
                        "sealed.bin",
                      ),
                    )
                  ).key
                : undefined;
              const box = base(
                await crypt(
                  active,
                  enc.encode(
                    JSON.stringify({ text, name: file?.name, fileKey }),
                  ),
                  context(me.uid, key || "-"),
                ),
              );
              await api("send", { room, box, file: key });
              f.reset();
              await sync();
            } finally {
              wait(false);
            }
          });
        }}
      >
        <input
          spellCheck={false}
          name="message"
          maxLength={4000}
          disabled={busy}
          autoComplete="off"
          placeholder="密聊 · 不共享草稿"
        />
        <label>
          <Paperclip />
          <input type="file" name="attachment" disabled={busy} />
        </label>
        <button className="primary" disabled={busy}>
          <Send /> 加密发送
        </button>
      </form>
    </>
  );
}
async function proof(pin, salt) {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(pin),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  return base(
    new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: "PBKDF2",
          salt: bytes(salt),
          iterations: 600000,
          hash: "SHA-256",
        },
        key,
        256,
      ),
    ),
  );
}
export function Gate({ children }) {
  const [locked, set] = state(!!localStorage.picoLock),
    [error, fail] = state("");
  effect(() => {
    const lock = () => {
      if (localStorage.picoLock) set(true);
    };
    const hidden = () => {
      if (document.hidden) lock();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("storage", lock);
    window.addEventListener("picolock", lock);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("storage", lock);
      window.removeEventListener("picolock", lock);
    };
  }, []);
  if (!locked) return children;
  return (
    <main>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const [salt, check] = localStorage.picoLock.split(".");
          if ((await proof(e.target.pin.value, salt)) === check) set(false);
          else fail("口令有误");
        }}
      >
        <Lock />
        <input type="password" placeholder="应用锁口令" name="pin" required />
        <button className="primary">解锁</button>
        {error}
      </form>
    </main>
  );
}
export function LockSettings({ run, close }) {
  const enabled = !!localStorage.picoLock;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const pin = e.target.pin.value;
        run(async () => {
          if (enabled) {
            const [salt, check] = localStorage.picoLock.split(".");
            if ((await proof(pin, salt)) !== check) throw Error("口令有误");
            delete localStorage.picoLock;
          } else {
            const salt = base(random(16));
            localStorage.picoLock = salt + "." + (await proof(pin, salt));
          }
          close();
          window.dispatchEvent(new Event("picolock"));
        });
      }}
    >
      <p>切换标签页后自动锁定，仅遮挡本浏览器界面。</p>
      <input
        type="password"
        name="pin"
        placeholder={enabled ? "当前口令" : "设置至少 8 位口令"}
        minLength={8}
        required
      />
      <button className="primary">
        {enabled ? "解除应用锁" : "开启并锁定"}
      </button>
      {enabled && (
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event("picolock"))}
        >
          立即锁定
        </button>
      )}
    </form>
  );
}
const db = new Promise((resolve, reject) => {
  const d = indexedDB.open("PicoLocal", 1);
  d.onupgradeneeded = () => d.result.createObjectStore("pages");
  d.onsuccess = () => resolve(d.result);
  d.onerror = () => reject(d.error);
});
async function store(key, value) {
  const session = localStorage[tok];
  if (!session) return;
  const digest = async (tag) =>
    base(
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", enc.encode(tag + session)),
      ),
    );
  const id = (await digest("pages/")) + key,
    secret = await digest("cache/");
  const payload = value
    ? await crypt(secret, enc.encode(JSON.stringify(value)), key)
    : null;
  const table = (await db)
    .transaction("pages", value ? "readwrite" : "readonly")
    .objectStore("pages");
  const raw = await new Promise((ok, no) => {
    const req = value ? table.put(payload, id) : table.get(id);
    req.onsuccess = () => ok(req.result);
    req.onerror = () => no(req.error);
  });
  if (!value && raw)
    return JSON.parse(
      new TextDecoder().decode(await crypt(secret, raw, key, true)),
    );
}
export const cache = (key, value) => store(key, value).catch(() => null);
export function swipe(m, reply) {
  return {
    onTouchStart: (e) => {
      e.currentTarget.start = e.touches[0];
    },
    onTouchEnd: (e) => {
      const a = e.currentTarget.start,
        b = e.changedTouches[0];
      if (
        a &&
        !m.burn &&
        !m.recalled &&
        Math.abs(a.clientY - b.clientY) < 36 &&
        Math.abs(a.clientX - b.clientX) > 64
      ) {
        navigator.vibrate?.(12);
        reply();
      }
    },
  };
}
export function Touch({ room, ws }) {
  const [mine, set] = state(),
    [peer, show] = state(),
    ref = useRef({});
  const match =
    mine && peer && Math.hypot(mine.x - peer.x, mine.y - peer.y) < 0.14;
  function send(p) {
    if (ws.current?.readyState === 1)
      ws.current.send(
        JSON.stringify({
          room,
          text: "",
          touch: p ? { ...p, active: true } : { x: 0, y: 0, active: false },
        }),
      );
  }
  effect(() => {
    if (match) navigator.vibrate?.([30, 40, 30]);
  }, [!!match]);
  effect(() => {
    let expiry;
    const receive = (e) => {
      if (e.detail.room === room) {
        show(e.detail.touch);
        clearTimeout(expiry);
        expiry = setTimeout(() => show(null), 2400);
      }
    };
    window.addEventListener("pico-touch", receive);
    const timer = setInterval(() => {
      if (ref.current.pt) send(ref.current.pt);
    }, 1000);
    return () => {
      clearInterval(timer);
      clearTimeout(expiry);
      clearTimeout(ref.current.timer);
      window.removeEventListener("pico-touch", receive);
      send();
    };
  }, [room]);
  function update(e) {
    const box = e.currentTarget.getBoundingClientRect();
    const p = {
      x: Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)),
      y: Math.min(1, Math.max(0, (e.clientY - box.top) / box.height)),
    };
    ref.current.pt = p;
    set(p);
    if (Date.now() - (ref.current.last || 0) > 65) {
      send(p);
      ref.current.last = Date.now();
    }
  }
  function stop() {
    clearTimeout(ref.current.timer);
    ref.current.pt = null;
    set(null);
    send();
  }
  return (
    <div
      className="touchpad"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        const currentTarget = e.currentTarget;
        ref.current.timer = setTimeout(
          () =>
            update({ currentTarget, clientX: e.clientX, clientY: e.clientY }),
          260,
        );
      }}
      onPointerMove={(e) => {
        if (ref.current.pt) update(e);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
    >
      {match ? "♥ 碰到了" : mine ? "等待对方靠近" : "长按并移动光点"}
      {[mine, peer].map(
        (p, i) =>
          p && (
            <i
              className={match ? "hit" : ""}
              key={i}
              style={{
                left: p.x * 100 + "%",
                top: p.y * 100 + "%",
                background: i ? "#ff7796" : "#10af9b",
              }}
            />
          ),
      )}
    </div>
  );
}
