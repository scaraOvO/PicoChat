import React, { useState, useRef, useEffect } from "react";
import {
  Check,
  CheckCheck,
  CircleCheck,
  Plus,
  ImagePlus,
  X,
  Smile,
  Sticker,
  Send,
} from "lucide-react";
import { api, upload } from "./api.js";

export function useWall(room, key) {
  const [loaded, set] = useState(null);
  useEffect(() => {
    if (!key) return;
    let stopped = false,
      url;
    api("download", { room, key })
      .then(async (file) => {
        if (stopped) return;
        const bytes = Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0));
        url = URL.createObjectURL(new Blob([bytes], { type: file.mime }));
        const img = new Image();
        img.src = url;
        await img.decode();
        if (!stopped) set({ room, key, url });
      })
      .catch(() => {
        if (!stopped) set({ room, key, error: true });
      });
    return () => {
      stopped = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [room, key]);
  return loaded?.room === room && loaded?.key === key && key ? loaded : null;
}
export function WallInvite({ room, act }) {
  const { wallOffer: offer, room: id } = room;
  const image = useWall(id, offer.key);
  const reply = (cmd) =>
    act(
      "wallpaper",
      { room: id, cmd, offer: offer.id },
      cmd === "accept" ? "已同步背景" : "已拒绝",
      false,
    );
  return (
    <div className="wall-invite">
      {image?.url && (
        <a href={image.url} target="_blank" rel="noreferrer" title="查看背景">
          <img src={image.url} alt="背景预览" />
        </a>
      )}
      <span>{image?.error ? "背景加载失败" : "好友邀请你使用同款背景"}</span>
      <button onClick={() => reply("decline")}>拒绝</button>
      <button
        className="primary"
        disabled={!image?.url}
        onClick={() => reply("accept")}
      >
        接受
      </button>
    </div>
  );
}
export function WallEditor({ room, me, act, run, wall, remove }) {
  const [busy, set] = useState(false);
  const id = room.room,
    offer = room.wallOffer;
  const update = (cmd, key) =>
    act(
      "wallpaper",
      { room: id, cmd, key, offer: offer?.id },
      {
        set: "背景已同步至你的设备",
        offer: "邀请已发送",
        cancel: "邀请已取消",
      }[cmd],
      false,
    );
  const change = (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    run(async () => {
      set(true);
      try {
        if (!["image/jpeg", "image/png"].includes(f.type) || f.size > 8388608)
          throw Error("请选择 8 MiB 以内的 JPEG 或 PNG");
        const image = await createImageBitmap(f);
        const scale = Math.min(1, 2048 / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(scale * image.width));
        canvas.height = Math.max(1, Math.round(scale * image.height));
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        image.close();
        const bytes = await new Promise((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", 0.84),
        );
        if (!bytes) throw Error("图片处理失败");
        const file = await upload(
          new File([bytes], "wallpaper.jpg", { type: "image/jpeg" }),
        );
        await update("set", file.key);
      } finally {
        set(false);
      }
    });
  };
  return (
    <div className="wall-editor">
      {wall?.url && <img alt="当前背景" src={wall.url} />}
      <label>
        <ImagePlus size={18} />
        {busy ? "处理中…" : room.wallpaper ? "更换背景图片" : "上传背景图片"}
        <input
          type="file"
          hidden
          disabled={busy}
          accept="image/jpeg,image/png"
          onChange={change}
        />
      </label>
      {room.wallpaper && (
        <button className="wall-remove" disabled={busy} onClick={remove}>
          移除图片
        </button>
      )}
      {!room.title && room.wallpaper && !offer && (
        <button disabled={busy} onClick={() => update("offer", room.wallpaper)}>
          <Send size={16} />
          邀请好友同步
        </button>
      )}
      {offer?.from === me.uid && (
        <button onClick={() => update("cancel")}>撤回邀请</button>
      )}
    </div>
  );
}
const groups = [
  [
    "常用",
    [
      "😀",
      "😂",
      "🥰",
      "😎",
      "🥹",
      "😮",
      "👍",
      "❤️",
      "🎉",
      "✨",
      "🌿",
      "🙏",
      "🤝",
      "👌",
      "🫡",
      "🥺",
      "😭",
      "🥳",
      "🤔",
      "🫶",
      "🔥",
      "💯",
      "👏",
      "🤗",
    ],
  ],
  [
    "心情",
    [
      "😆",
      "🤣",
      "😇",
      "🙃",
      "😉",
      "😍",
      "🤩",
      "😘",
      "😋",
      "😜",
      "🤪",
      "😏",
      "🫠",
      "😶‍🌫️",
      "🫣",
      "🙄",
      "😌",
      "😴",
      "😷",
      "🤯",
      "😳",
      "😥",
      "🤭",
      "🥶",
      "😡",
      "😤",
      "😵‍💫",
      "🫢",
      "💔",
      "❤️‍🔥",
      "💕",
      "💗",
    ],
  ],
  [
    "日常",
    [
      "🐶",
      "🐱",
      "🐼",
      "🐰",
      "🦊",
      "🐥",
      "🐳",
      "🌷",
      "🌈",
      "🍀",
      "🌙",
      "☀️",
      "🍉",
      "🍰",
      "🧋",
      "🍻",
      "☕",
      "🍕",
      "🍟",
      "🍓",
      "🎁",
      "🎈",
      "💡",
      "🎧",
    ],
  ],
];
export function Picker({
  close,
  insert,
  files,
  send,
  Attachment,
  run,
  sync,
  locked,
}) {
  const [stickers, tab] = useState(false),
    [busy, set] = useState(false);
  const ref = useRef();
  useEffect(() => {
    function outside(e) {
      if (
        !ref.current?.contains(e.target) &&
        !e.target.closest('[aria-controls="emoji-panel"]')
      )
        close();
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [close]);
  return (
    <section
      className="emoji-panel"
      id="emoji-panel"
      ref={ref}
      aria-label="表情面板"
    >
      <div className="emoji-tabs">
        <button aria-pressed={!stickers} onClick={() => tab(false)}>
          <Smile />
          表情
        </button>
        <button aria-pressed={stickers} onClick={() => tab(true)}>
          <Sticker />
          表情包
        </button>
        <label title="添加表情" className="add-sticker">
          <Plus />
          <span>{busy ? "上传中" : "添加表情"}</span>
          <input
            type="file"
            hidden
            disabled={busy}
            accept="image/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              run(async () => {
                set(true);
                try {
                  await upload(f, true);
                  await sync();
                  tab(true);
                } finally {
                  set(false);
                }
              });
            }}
          />
        </label>
        <button aria-label="关闭表情面板" onClick={close}>
          <X />
        </button>
      </div>
      <div className="emoji-body">
        {stickers ? (
          files?.length ? (
            <div className="sticker-grid">
              {files
                .slice()
                .reverse()
                .map((file) => (
                  <button
                    key={file.key}
                    aria-label={file.name}
                    disabled={locked}
                    onClick={() => {
                      send(file);
                      close();
                    }}
                  >
                    <Attachment file={file} sticker />
                  </button>
                ))}
            </div>
          ) : (
            <center>点 ＋ 添加表情</center>
          )
        ) : (
          groups.map(([name, items]) => (
            <React.Fragment key={name}>
              <small>{name}</small>
              <div className="emoji-grid">
                {items.map((symbol) => (
                  <button
                    key={symbol}
                    disabled={locked}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insert(symbol)}
                  >
                    {symbol}
                  </button>
                ))}
              </div>
            </React.Fragment>
          ))
        )}
      </div>
    </section>
  );
}
export function Stamp({ receipt, star, dots }) {
  const Icon =
    receipt === "已读"
      ? CircleCheck
      : receipt === "已送达"
        ? CheckCheck
        : Check;
  return (
    <div className="stamp">
      {dots}
      {star && <span aria-label="已收藏">★</span>}
      {receipt && (
        <span
          title={receipt}
          aria-label={receipt}
          className={receipt === "已读" ? "seen" : ""}
        >
          <Icon size={14} />
          <span className="sr-only">{receipt}</span>
        </span>
      )}
    </div>
  );
}
export function reacted(m, uid, emoji) {
  return (
    m.reactions?.[uid] === emoji || !!m.extraReactions?.[uid]?.includes(emoji)
  );
}
export function Reactions({ m, uid, react }) {
  const counts = new Map();
  for (const emoji of [
    ...Object.values(m.reactions || {}),
    ...Object.values(m.extraReactions || {}).flat(),
  ])
    counts.set(emoji, (counts.get(emoji) || 0) + 1);
  if (!counts.size) return null;
  return (
    <div className="reactions">
      {Array.from(counts, ([emoji, count]) => (
        <button
          key={emoji}
          aria-pressed={reacted(m, uid, emoji)}
          title={reacted(m, uid, emoji) ? "取消回应" : "回应 +1"}
          onClick={() => react(emoji)}
        >
          {emoji}
          {count > 1 && <small>{count}</small>}
        </button>
      ))}
    </div>
  );
}
