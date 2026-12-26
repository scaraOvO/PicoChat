import React, { useEffect, useState } from "react";
import {
  Laptop,
  Moon,
  Sun,
  Keyboard,
  Download,
  Paperclip,
  Send,
} from "lucide-react";
import { upload } from "./api.js";
const system = matchMedia("(prefers-color-scheme: dark)");
function paint() {
  const mode = localStorage["pico.appearance"] || "auto";
  document.documentElement.dataset.theme =
    mode === "auto" ? (system.matches ? "dark" : "light") : mode;
}
paint();
system.addEventListener("change", paint);
window.addEventListener("storage", paint);
let promptInstall;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  promptInstall = e;
});
window.addEventListener("appinstalled", () => {
  promptInstall = null;
});
export function Appearance({ open }) {
  const [theme, setTheme] = useState(localStorage["pico.appearance"] || "auto");
  return (
    <>
      <div className="appear">
        {[
          [Laptop, "auto", "跟随系统"],
          [Sun, "light", "浅色"],
          [Moon, "dark", "深色"],
        ].map(([Icon, id, label]) => (
          <button
            key={id}
            className={theme === id ? "chosen" : ""}
            aria-pressed={theme === id}
            onClick={() => {
              localStorage["pico.appearance"] = id;
              paint();
              setTheme(id);
            }}
          >
            <Icon />
            {label}
          </button>
        ))}
      </div>
      <div className="actions">
        <button onClick={() => open("键盘快捷键")}>
          <Keyboard />
          快捷键
        </button>
        {!matchMedia("(display-mode: standalone)").matches && (
          <button
            onClick={async () => {
              if (!promptInstall) return open("安装 PicoChat");
              const prompt = promptInstall;
              promptInstall = null;
              await prompt.prompt();
            }}
          >
            <Download />
            安装到桌面
          </button>
        )}
      </div>
    </>
  );
}
export function Keys() {
  return [
    [
      "K",
      new URLSearchParams(location.search).has("windows")
        ? "搜索会话"
        : "搜索会话与操作",
    ],
    ["Shift F", "查找聊天记录"],
    ["Shift I", "会话资料"],
    ["Shift A", "添加好友"],
    ["/", "快捷键"],
    ["Esc", "关闭当前面板"],
  ].map(([key, title]) => (
    <div className="line" key={key}>
      {title}
      <span className="grow" />
      <kbd>
        {key === "Esc" ? "" : /Mac/.test(navigator.platform) ? "⌘ " : "Ctrl "}
        {key}
      </kbd>
    </div>
  ));
}
export function Divider() {
  const [size, resize] = useState(+localStorage["pico.width"] || 0);
  useEffect(() => {
    const el = document.querySelector(".layout");
    el.style.setProperty("--side", size ? size + "px" : "min(32vw,380px)");
  }, [size]);
  const set = (n) => {
    n = Math.round(Math.max(255, Math.min(530, innerWidth - 490, n)));
    resize(n);
    localStorage["pico.width"] = n;
  };
  return (
    <div
      className="divider"
      role="separator"
      tabIndex={0}
      aria-label="调节会话列表宽度"
      aria-orientation="vertical"
      aria-valuenow={size || Math.min(380, Math.round(innerWidth * 0.32))}
      aria-valuemin={255}
      aria-valuemax={530}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        e.preventDefault();
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          set(e.clientX - document.querySelector("nav").offsetWidth);
      }}
      onDoubleClick={() => {
        delete localStorage["pico.width"];
        resize(0);
      }}
      onKeyDown={(e) => {
        if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
          e.preventDefault();
          set(
            document.querySelector("aside").offsetWidth +
              (e.key === "ArrowLeft" ? -16 : 16),
          );
        }
      }}
    />
  );
}
export function Files({ files, send, room, close }) {
  const [busy, set] = useState(false),
    [error, fail] = useState(""),
    [done, count] = useState(0);
  const [urls, setUrls] = useState([]);
  useEffect(() => {
    const list = files.map((f) =>
      f.type.startsWith("image/") ? URL.createObjectURL(f) : null,
    );
    setUrls(list);
    return () => list.forEach((u) => u && URL.revokeObjectURL(u));
  }, [files]);
  return (
    <>
      <div className="drops">
        {files.map((f, i) => (
          <div key={i} className="line">
            {urls[i] ? <img src={urls[i]} alt="" /> : <Paperclip />}
            <span>{f.name}</span>
            <small>
              {i < done ? "已上传" : Math.ceil(f.size / 1024) + " KB"}
            </small>
          </div>
        ))}
      </div>
      {error && <p className="danger">{error}</p>}
      <button
        disabled={busy}
        className="primary"
        onClick={async () => {
          set(true);
          try {
            for (let i = done; i < files.length; i++) {
              const file = await upload(files[i]);
              send({ room, file: file.key });
              count(i + 1);
            }
            close();
          } catch (e) {
            fail(e.message);
            set(false);
          }
        }}
      >
        <Send />
        {busy ? "上传中…" : "发送附件"}
      </button>
    </>
  );
}
