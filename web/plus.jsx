import React, { useState, useEffect, useRef } from "react";
import Lightbox from "yet-another-react-lightbox";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import Download from "yet-another-react-lightbox/plugins/download";
import "yet-another-react-lightbox/styles.css";
import "./plus.css";
import { api } from "./api.js";

export function Viewer({ slide, close }) {
  const cache = useRef(new Map());
  useEffect(
    () => () => cache.current.forEach((url) => URL.revokeObjectURL(url)),
    [],
  );
  const [index, move] = useState(slide.i),
    [urls, set] = useState({});
  useEffect(() => {
    const list = slide.files;
    let dead = false;
    const nearby = list.slice(Math.max(0, index - 1), index + 2);
    for (const [key, url] of cache.current) {
      if (nearby.some((f) => f.key === key)) continue;
      URL.revokeObjectURL(url);
      cache.current.delete(key);
    }
    set(Object.fromEntries(cache.current));
    for (const f of nearby) {
      if (f.key === slide.key || cache.current.has(f.key)) continue;
      api("download", { room: slide.room, key: f.key })
        .then((v) => {
          if (dead) return;
          const url = URL.createObjectURL(
            new Blob([Uint8Array.from(atob(v.data), (c) => c.charCodeAt(0))], {
              type: f.mime,
            }),
          );
          const previous = cache.current.get(f.key);
          if (previous) URL.revokeObjectURL(previous);
          cache.current.set(f.key, url);
          set((old) => ({ ...old, [f.key]: url }));
        })
        .catch(() => {});
    }
    return () => {
      dead = true;
    };
  }, [index]);
  return (
    <Lightbox
      open
      close={close}
      index={index}
      on={{ view: ({ index }) => move(index) }}
      plugins={[Zoom, Download]}
      carousel={{ finite: true, preload: 1 }}
      controller={{ closeOnBackdropClick: true, closeOnPullDown: true }}
      slides={slide.files.map((f) => ({
        src: f.key === slide.key ? slide.url : urls[f.key] || "",
        alt: f.name,
        download: {
          url: f.key === slide.key ? slide.url : urls[f.key],
          filename: f.name,
        },
      }))}
    />
  );
}
export function Mood({ p }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (p?.moodUntil > Date.now()) {
      const id = setTimeout(
        () => tick((x) => x + 1),
        p.moodUntil - Date.now() + 50,
      );
      return () => clearTimeout(id);
    }
  }, [p?.moodUntil]);
  return p?.moodUntil > Date.now() ? (
    <span className="mood"> · {p.mood}</span>
  ) : null;
}
export function MoodEditor({ me, act }) {
  const [v, set] = useState(me.moodUntil > Date.now() ? me.mood : ""),
    [minutes, duration] = useState(60);
  return (
    <section className="mood-editor">
      <b>临时状态</b>
      <Mood p={me} />
      <input
        maxLength={48}
        placeholder="自定义状态"
        value={v}
        onChange={(e) => set(e.target.value)}
      />
      <div>
        {["🎧 听歌", "💻 工作", "🌙 休息", "📚 学习"].map((x) => (
          <button key={x} onClick={() => set(x)}>
            {x}
          </button>
        ))}
      </div>
      <section className="duration" role="group" aria-label="持续时间">
        {[30, 60, 240, 1440].map((t) => (
          <button
            type="button"
            key={t}
            aria-pressed={minutes === t}
            onClick={() => duration(t)}
          >
            {t === 30 ? "30 分钟" : t / 60 + " 小时"}
          </button>
        ))}
      </section>
      <div className="mood-actions">
        <button
          onClick={() => {
            set("");
            act("mood", { text: "", minutes }, "已清除", false);
          }}
        >
          清除
        </button>
        <button
          disabled={!v.trim()}
          onClick={() => act("mood", { text: v, minutes }, "状态已更新", false)}
        >
          设置状态
        </button>
      </div>
    </section>
  );
}
export function Space({ room, me, p, run }) {
  const [v, set] = useState(room.memories?.[me.uid] || "");
  return (
    <section className="mood-editor">
      <h3>好友专属空间</h3>
      <p>
        {p.nick} · {room.memories?.[p.uid] || "暂无留言"}
      </p>
      <textarea
        placeholder="给对方留句话"
        maxLength={180}
        value={v}
        onChange={(e) => set(e.target.value)}
      />
      <button
        disabled={v === (room.memories?.[me.uid] || "")}
        onClick={() => run(() => api("space", { room: room.room, text: v }))}
      >
        {v ? "保存留言" : "移除留言"}
      </button>
    </section>
  );
}
export function Highlight({ text, q }) {
  if (!q) return text;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  return i < 0 ? (
    text
  ) : (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}
export function LiveText({ v }) {
  const prev = useRef(""),
    [gone, fade] = useState("");
  const old = prev.current,
    t = v.text;
  let a = 0,
    b = 0;
  while (a < old.length && old[a] === t[a]) a++;
  while (
    b < Math.min(old.length, t.length) - a &&
    old.at(-1 - b) === t.at(-1 - b)
  )
    b++;
  const removed = old.slice(a, old.length - b);
  useEffect(() => {
    prev.current = t;
    fade(removed);
    const id = setTimeout(() => fade(""), 210);
    return () => clearTimeout(id);
  }, [t]);
  if (v.activity)
    return {
      voice: "正在录音…",
      photo: "正在选图…",
      emoji: "正在选表情…",
      upload: "正在上传…",
      file: "正在选文件…",
      edit: "正在编辑…",
    }[v.activity];
  const start = v.cursor ?? t.length,
    end = Math.max(start, v.selectionEnd || start);
  return (
    <span className="live-text">
      <span key={t} className="fresh">
        {t.slice(0, start)}
        {end > start && <mark>{t.slice(start, end)}</mark>}
      </span>{" "}
      <span className="cursor">▏</span>
      {gone && (
        <span aria-hidden className="vanish">
          {gone}
        </span>
      )}
      {t.slice(end)}
    </span>
  );
}
