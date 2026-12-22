import React, { useState as state, useEffect as effect, useRef } from "react";
import {
  Mic,
  Music,
  Contact,
  NotebookPen,
  MapPin,
  ListChecks,
  Timer,
  CloudSun,
  Play,
  Pause,
  Users,
  EyeOff,
  QrCode,
} from "lucide-react";
import jsQR from "jsqr";
import { api, upload } from "./api.js";
const kinds = {
  note: ["实时共写", NotebookPen],
  voice: ["语音", Mic],
  music: ["一起听", Music],
  contact: ["好友名片", Contact],
  todo: ["共享待办", ListChecks],
  timer: ["倒计时", Timer],
  location: ["位置", MapPin],
  weather: ["天气", CloudSun],
};
export function Spoiler({ value }) {
  const [visible, set] = state(false);
  return (
    <button className="spoiler-toggle" onClick={() => set(!visible)}>
      {visible ? (
        value
      ) : (
        <>
          <EyeOff size={16} /> 点击查看剧透
        </>
      )}
    </button>
  );
}
export function Cards({ activity, send, people, who, run }) {
  const [kind, set] = state(""),
    [busy, wait] = state(false);
  const go = (body) => send({ widget: { kind, ...body } });
  if (!kind)
    return (
      <div className="tiles">
        {Object.entries(kinds).map(([key, [label, Icon]]) => (
          <button key={key} onClick={() => set(key)}>
            <Icon />
            {label}
          </button>
        ))}
      </div>
    );
  return (
    <section className="creative">
      <button className="link" onClick={() => set("")}>
        ‹ {kinds[kind][0]}
      </button>
      {kind === "contact" ? (
        people.map((p) => (
          <button
            className="line"
            key={p.uid}
            onClick={() => go({ uid: p.uid })}
          >
            {who(p)}
          </button>
        ))
      ) : kind === "voice" ? (
        <Recorder activity={activity} send={send} run={run} />
      ) : kind === "music" ? (
        <label>
          MP3 · M4A · WAV ≤ 8 MiB
          <input
            type="file"
            disabled={busy}
            accept=".mp3,.m4a,.wav"
            onChange={(e) => {
              const f = e.target.files[0];
              if (f)
                run(async () => {
                  wait(true);
                  try {
                    send({ file: (await upload(f)).key, widget: { kind } });
                  } finally {
                    wait(false);
                  }
                });
            }}
          />
        </label>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const d = Object.fromEntries(new FormData(e.target));
            if (kind === "timer") d.end = +new Date(d.end);
            if (kind === "todo")
              d.items = d.value.split("\n").filter((x) => x.trim());
            if (kind === "location") {
              d.lat = +d.lat;
              d.lon = +d.lon;
            }
            go(d);
          }}
        >
          {["todo", "note"].includes(kind) ? (
            <textarea
              name="value"
              maxLength="4000"
              placeholder={kind === "note" ? "一起写点什么…" : "每行一项"}
              required={kind === "todo"}
            />
          ) : (
            <input
              required
              name="title"
              maxLength="80"
              placeholder={kind === "timer" ? "事件名称" : "地点"}
            />
          )}
          {kind === "timer" && (
            <input type="datetime-local" name="end" required />
          )}
          {kind === "weather" && (
            <input
              required
              name="value"
              maxLength="80"
              placeholder="此刻天气，如 晴 · 24°C"
            />
          )}
          {kind === "location" && (
            <>
              <input
                required
                name="lat"
                type="number"
                min="-90"
                max="90"
                step="any"
                placeholder="纬度"
              />
              <input
                required
                name="lon"
                type="number"
                min="-180"
                max="180"
                step="any"
                placeholder="经度"
              />
              <button
                type="button"
                className="link"
                onClick={(e) => {
                  const f = e.currentTarget.form;
                  navigator.geolocation.getCurrentPosition(
                    (x) => {
                      f.lat.value = x.coords.latitude;
                      f.lon.value = x.coords.longitude;
                    },
                    () =>
                      run(() => {
                        throw Error("请允许定位或填写坐标");
                      }),
                  );
                }}
              >
                使用当前位置
              </button>
            </>
          )}
          <button className="primary">发送</button>
        </form>
      )}
    </section>
  );
}
async function wav(blob) {
  const ctx = new AudioContext();
  try {
    const sound = await ctx.decodeAudioData(await blob.arrayBuffer()),
      rate = 16000,
      n = Math.ceil(sound.duration * rate);
    const dest = new OfflineAudioContext(1, n, rate),
      src = dest.createBufferSource();
    src.buffer = sound;
    src.connect(dest.destination);
    src.start();
    const samples = (await dest.startRendering()).getChannelData(0);
    const view = new DataView(new ArrayBuffer(n * 2 + 44));
    const tag = (i, t) =>
      [...t].forEach((c, j) => view.setUint8(i + j, c.charCodeAt(0)));
    tag(0, "RIFF");
    tag(8, "WAVEfmt ");
    tag(36, "data");
    for (const [i, x] of [
      [4, 36 + n * 2],
      [16, 16],
      [24, rate],
      [28, rate * 2],
      [40, n * 2],
    ])
      view.setUint32(i, x, true);
    for (const [i, x] of [
      [20, 1],
      [22, 1],
      [32, 2],
      [34, 16],
    ])
      view.setUint16(i, x, true);
    samples.forEach((v, i) =>
      view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true),
    );
    return new File([view], "voice.wav", { type: "audio/wav" });
  } finally {
    ctx.close();
  }
}
function Recorder({ activity, send, run }) {
  const ref = useRef({}),
    [mode, set] = state("开始录音"),
    [url, show] = state("");
  effect(
    () => () => {
      const x = ref.current;
      x.dead = true;
      activity("");
      clearTimeout(x.timer);
      x.stream?.getTracks().forEach((t) => t.stop());
      if (x.url) URL.revokeObjectURL(x.url);
    },
    [],
  );
  const stop = () => {
    const x = ref.current;
    activity("");
    clearTimeout(x.timer);
    if (x.rec.state === "recording") x.rec.stop();
    x.stream.getTracks().forEach((t) => t.stop());
  };
  return (
    <div>
      {url && <audio src={url} controls />}
      <button
        className="primary"
        disabled={!mode}
        onClick={() =>
          run(async () => {
            const x = ref.current;
            if (url) {
              set("");
              try {
                const file = await upload(x.file);
                if (!x.dead)
                  send({ widget: { kind: "voice" }, file: file.key });
              } finally {
                set("发送语音");
              }
              return;
            }
            if (x.rec?.state === "recording") {
              stop();
              return;
            }
            set("");
            try {
              x.stream = await navigator.mediaDevices.getUserMedia({
                audio: true,
              });
              if (x.dead) return x.stream.getTracks().forEach((t) => t.stop());
              const rec = (x.rec = new MediaRecorder(x.stream)),
                chunks = [];
              rec.ondataavailable = (e) => chunks.push(e.data);
              rec.onstop = () =>
                run(async () => {
                  if (x.dead) return;
                  set("开始录音");
                  x.file = await wav(new Blob(chunks));
                  if (!x.dead) {
                    show((x.url = URL.createObjectURL(x.file)));
                    set("发送语音");
                  }
                });
              rec.start();
              activity("voice");
              set("停止 · 最长 2 分钟");
              x.timer = setTimeout(stop, 120000);
            } catch (e) {
              x.stream?.getTracks().forEach((t) => t.stop());
              set("开始录音");
              throw e;
            }
          })
        }
      >
        {mode || "处理中…"}
      </button>
    </div>
  );
}
function Note({ w, update, label }) {
  const [value, set] = state(w.value),
    [error, fail] = state(""),
    [pending, mark] = state(false);
  const x = useRef({ base: w.value, dirty: false }).current;
  effect(() => {
    x.latest = w;
    if (!x.dirty) {
      set(w.value);
      x.base = w.value;
    }
  }, [w.rev]);
  function save() {
    if (x.busy || !x.dirty) return;
    x.busy = true;
    const target = x.value;
    update({ value: target, base: x.base })
      .then(({ widget }) => {
        x.busy = false;
        if (target === x.value) {
          x.dirty = false;
          mark(false);
          x.base = x.latest?.rev > widget.rev ? x.latest.value : widget.value;
          set(x.base);
        } else {
          x.base = target;
          save();
        }
      })
      .catch((e) => {
        x.busy = false;
        fail(e.message);
      });
  }
  return (
    <>
      <textarea
        maxLength="4000"
        aria-label="实时共写"
        value={value}
        onChange={(e) => {
          set((x.value = e.target.value));
          x.dirty = true;
          mark(true);
          clearTimeout(x.timer);
          if (!error) x.timer = setTimeout(save, 180);
        }}
        onBlur={() => {
          if (!error) save();
        }}
      />
      {error ? (
        <div>
          {error}
          <blockquote>{w.value}</blockquote>
          <button
            onClick={() => {
              x.base = w.value;
              fail("");
              save();
            }}
          >
            使用我的版本
          </button>
          <button
            onClick={() => {
              x.dirty = false;
              mark(false);
              set((x.base = w.value));
              fail("");
            }}
          >
            使用共享版本
          </button>
        </div>
      ) : (
        <small>
          {pending
            ? "同步中…"
            : w.editor
              ? label(w.editor) + " · 已同步"
              : "所有成员可编辑"}
        </small>
      )}
    </>
  );
}
function Countdown({ end }) {
  const [now, set] = state(Date.now());
  effect(() => {
    const i = setInterval(() => set(Date.now()), 1000);
    return () => clearInterval(i);
  }, []);
  const t = Math.ceil((end - now) / 1000);
  return (
    <b>
      {t <= 0
        ? "已到时间"
        : Math.floor(t / 86400) +
          " 天 " +
          [Math.floor(t / 3600) % 24, Math.floor(t / 60) % 60, t % 60]
            .map((x) => String(x).padStart(2, "0"))
            .join(":")}
    </b>
  );
}
function Player({ w, m, update, run }) {
  const [url, set] = state(""),
    [pos, seek] = state(0),
    [max, duration] = state(0),
    [playing, play] = state(false),
    a = useRef(),
    music = w.kind === "music";
  effect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  effect(() => {
    if (!max || !music) return;
    const player = a.current,
      t = w.position + (w.playing ? (Date.now() - w.stamp) / 1000 : 0);
    player.currentTime = Math.max(0, Math.min(t, max));
    if (w.playing && t < max) player.play().catch(() => play(false));
    else player.pause();
  }, [w.rev, max]);
  const control = (playing, position) =>
    run(() => update({ playing, position }));
  return !url ? (
    <button
      onClick={() =>
        run(async () => {
          const d = await api("download", { key: m.file.key, room: m.room });
          set(
            URL.createObjectURL(
              new Blob(
                [Uint8Array.from(atob(d.data), (c) => c.charCodeAt(0))],
                { type: m.file.mime },
              ),
            ),
          );
        })
      }
    >
      <Play size={16} /> {music ? "加入一起听" : "播放语音"}
    </button>
  ) : (
    <>
      <audio
        ref={a}
        src={url}
        autoPlay={!music}
        controls={!music}
        onLoadedMetadata={(e) => duration(e.target.duration)}
        onTimeUpdate={(e) => seek(e.target.currentTime)}
        onPlay={() => play(true)}
        onPause={() => play(false)}
      />
      {music && (
        <div className="line">
          <button
            aria-label="播放或暂停"
            onClick={() => control(!playing, pos >= max ? 0 : pos)}
          >
            {playing ? <Pause /> : <Play />}
          </button>
          <input
            aria-label="共享进度"
            type="range"
            min="0"
            max={max}
            value={pos}
            onChange={(e) => {
              a.current.currentTime = +e.target.value;
            }}
            onPointerUp={() => control(playing, a.current.currentTime)}
            onKeyUp={() => control(playing, a.current.currentTime)}
          />
          <small>{Math.floor(pos)}s</small>
        </div>
      )}
    </>
  );
}
export function Card({ m, label, run, visit }) {
  const w = m.widget,
    [name, Icon] = kinds[w.kind] || ["卡片", Users],
    update = (d) => api("widget", { room: m.room, mid: m._id, ...d });
  return (
    <section
      className="mini"
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <strong>
        <Icon size={16} /> {name}
      </strong>
      {w.kind === "contact" ? (
        <button onClick={() => visit(w.uid)}>
          {w.title} · {w.uid} ›
        </button>
      ) : (
        w.title && <b>{w.title}</b>
      )}
      {w.kind === "note" && <Note {...{ w, update, label }} />}
      {w.kind === "todo" &&
        w.items.map((t, index) => (
          <label key={index}>
            <input
              type="checkbox"
              checked={w.done.includes(index)}
              onChange={(e) =>
                run(() => update({ index, done: e.target.checked }))
              }
            />
            {t}
          </label>
        ))}
      {w.kind === "timer" && <Countdown end={w.end} />}
      {w.kind === "location" && (
        <a
          href={"https://maps.apple.com/?ll=" + w.lat + "," + w.lon}
          target="_blank"
          rel="noreferrer"
        >
          在地图中查看 ↗
        </a>
      )}
      {w.kind === "weather" && <b>{w.value}</b>}
      {w.kind === "music" && m.file.name}
      {m.file && <Player {...{ m, w, update, run }} />}
    </section>
  );
}
export function Scan({ visit, run }) {
  return (
    <label className="link">
      <QrCode /> 识别好友码
      <input
        hidden
        type="file"
        accept="image/*"
        onChange={(e) =>
          run(async () => {
            const img = await createImageBitmap(e.target.files[0]),
              c = document.createElement("canvas"),
              scale = Math.min(1, 1600 / Math.max(img.width, img.height));
            c.width = img.width * scale;
            c.height = img.height * scale;
            const ctx = c.getContext("2d");
            ctx.drawImage(img, 0, 0, c.width, c.height);
            img.close();
            const code = jsQR(
              ctx.getImageData(0, 0, c.width, c.height).data,
              c.width,
              c.height,
            );
            if (!code) throw Error("未识别到二维码");
            const url = new URL(code.data);
            if (
              url.origin !== location.origin ||
              !url.searchParams.get("friend")
            )
              throw Error("不是本站好友码");
            visit(+url.searchParams.get("friend"));
          })
        }
      />
    </label>
  );
}
export function Home({ pictures, p, me, avatar, room, label, add, run }) {
  const [streak, fire] = state(0),
    [qr, set] = state(),
    [counts, stats] = state([]);
  effect(() => {
    if (me.uid === p.uid)
      run(async () => set(await api("friendQR", { base: location.origin })));
    if (room)
      run(async () => {
        const v = await api("stats", { room: room.room });
        stats(v.counts);
        fire(v.streak);
      });
  }, [p.uid]);
  return (
    <center className="home">
      {avatar(p)}
      <h2>
        {p.nick} {p.badge}
      </h2>
      <small>
        @{p.name} · {p.uid}
      </small>
      <p>{p.bio}</p>
      {qr && (
        <a
          href={qr.url}
          onClick={(e) => {
            e.preventDefault();
            run(() => navigator.clipboard.writeText(qr.url));
          }}
        >
          <img width="210" src={qr.qr} alt="好友码" />
          <br />
          复制好友链接
        </a>
      )}
      {!room && me.uid !== p.uid && (
        <button className="primary" onClick={add}>
          申请添加
        </button>
      )}
      {room && (
        <>
          <button className="link" onClick={() => pictures(room.room)}>
            共同相册 ↗
          </button>
          <h3>互动统计</h3>
          <b>🔥 连续互聊 {streak} 天</b>
          <p>
            相识 {Math.floor((Date.now() - room.created) / 86400000) + 1} 天 ·
            聊天 {room.days} 天
          </p>
          {counts.map((x) => (
            <div className="line" key={x._id}>
              {label(x._id)} · {x.count} 条 · {x.voice} 语音 · {x.reactions}{" "}
              回应
            </div>
          ))}
        </>
      )}
    </center>
  );
}
